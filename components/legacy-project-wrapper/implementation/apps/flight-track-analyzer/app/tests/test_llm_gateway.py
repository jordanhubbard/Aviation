"""Actual Analyzer/native SDK through direct HTTP, canonical gateway HTTP and MCP."""
import base64
import gzip
import json
import os
from pathlib import Path
import selectors
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time

import httpx
import pytest
import uvicorn
from flightlab import llm
from flightlab.api import create_app
from tests.synth import Sim, foreflight_kml
from tests.test_llm_authority import identities, hub, isolated_environment


def read_startup_frame(process, timeout=10):
    frame = bytearray(); deadline = time.monotonic() + timeout
    os.set_blocking(process.stdout.fileno(), False)
    with selectors.DefaultSelector() as selector:
        selector.register(process.stdout, selectors.EVENT_READ)
        while b"\n" not in frame:
            remaining = deadline - time.monotonic()
            assert remaining > 0 and selector.select(remaining), 'Owned gateway startup deadline exceeded'
            chunk = os.read(process.stdout.fileno(), 1024 - len(frame))
            assert chunk, 'Owned gateway closed before startup frame'
            frame.extend(chunk)
            assert len(frame) < 1024, 'Owned gateway startup frame exceeds limit'
    assert frame.count(b"\n") == 1 and frame.endswith(b"\n"), 'Unexpected startup framing'
    return json.loads(frame)


def test_partial_startup_frame_has_a_total_deadline():
    process = subprocess.Popen([sys.executable, '-c', 'import os,time;os.write(1,b"{");time.sleep(10)'],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ)
            assert selector.select(5), 'Synthetic partial-frame child did not start'
        with pytest.raises(AssertionError, match='startup deadline exceeded'):
            read_startup_frame(process, .1)
        assert process.poll() is None  # Refused despite a live child holding a partial frame.
    finally:
        if process.poll() is None: os.killpg(process.pid, signal.SIGTERM)
        try: process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=2)
        process.stdout.close()


@pytest.fixture
def composed(hub, tmp_path, monkeypatch):
    app = create_app(str(tmp_path / 'analyses'))
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'legacy-fixture')
    monkeypatch.setenv('KMLAB_LLM_MODEL', 'parity-fixture-model')
    hub['call']('put', 'ANTHROPIC_API_KEY', 'central-parity-a')
    data = foreflight_kml(Sim(seed=1, gps_alt=1.5).run_standard())
    fid = app.state.store.ingest(data, 'fixture.kml', 'E2E')[0]['id']
    calls = []; expected = ['central-parity-a']
    def wire(request):
        assert str(request.url) == 'https://api.anthropic.com/v1/messages'
        assert request.headers['x-api-key'] == expected[0]
        calls.append(True)
        return httpx.Response(200, json={'content': [{'text': 'synthetic parity reply'}]})
    listener = socket.socket(); listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, log_level='critical', lifespan='off'))
    thread = threading.Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
    process = None
    with httpx.Client(transport=httpx.MockTransport(wire), trust_env=False) as provider, open(tmp_path / 'gateway.log', 'w') as error:
        monkeypatch.setattr(llm.httpx, 'post', provider.post)
        try:
            thread.start(); deadline = time.monotonic() + 5
            while not server.started and thread.is_alive() and time.monotonic() < deadline: time.sleep(.01)
            assert server.started, 'Owned Analyzer fixture did not start'
            node = os.environ.get('AVIATION_E2E_NODE') or shutil.which('node')
            assert node, 'Node is required for actual analysis gateway qualification'
            process = subprocess.Popen([node, str(Path(__file__).with_name('analysis-gateway.mjs')), f'http://127.0.0.1:{port}'],
                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=error, start_new_session=True)
            metadata = read_startup_frame(process)
            assert type(metadata['port']) is int and 1 <= metadata['port'] <= 65535
            with httpx.Client(base_url=f'http://127.0.0.1:{port}', timeout=10, trust_env=False) as direct, httpx.Client(base_url=f"http://127.0.0.1:{metadata['port']}", timeout=10, trust_env=False) as edge:
                yield hub, direct, edge, fid, calls, expected
        finally:
            try:
                if process is not None:
                    try:
                        if process.poll() is None:
                            try: os.killpg(process.pid, signal.SIGTERM)
                            except ProcessLookupError: pass
                        try: process.wait(timeout=5)
                        except subprocess.TimeoutExpired:
                            try: os.killpg(process.pid, signal.SIGKILL)
                            except ProcessLookupError: pass
                            process.wait(timeout=2)
                            pytest.fail('Owned analysis gateway required forced cleanup')
                        assert process.returncode == 0, 'Owned analysis gateway failed or did not close normally'
                    finally: process.stdout.close()
            finally:
                try:
                    server.should_exit = True
                    if thread.ident is not None:
                        thread.join(5)
                        if thread.is_alive(): server.force_exit = True; thread.join(1)
                    assert not thread.is_alive(), 'Owned Analyzer API thread did not stop'
                finally: listener.close()


class MCP:
    def __init__(self, client):
        self.client = client; self.serial = 0; self.headers = {'accept': 'application/json, text/event-stream'}
        initialized = self.call('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'analysis-credential-fixture', 'version': '1.0'}})
        self.headers['MCP-Protocol-Version'] = initialized['protocolVersion']
        response = client.post('/mcp', headers=self.headers, json={'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        assert response.status_code in (200, 202)
    def call(self, method, params):
        self.serial += 1
        response = self.client.post('/mcp', headers=self.headers, json={'jsonrpc': '2.0', 'id': self.serial, 'method': method, 'params': params})
        assert response.status_code == 200
        if response.headers.get('mcp-session-id'): self.headers['Mcp-Session-Id'] = response.headers['mcp-session-id']
        raw = response.text
        if not raw.lstrip().startswith('{'): raw = '\n'.join(line[6:] for line in raw.splitlines() if line.startswith('data: '))
        result = json.loads(raw); assert result['id'] == self.serial and 'error' not in result
        return result['result']
    def request(self, method, path, body):
        arguments = {'method': method, 'path': path}
        if body is not None: arguments.update(body=json.dumps(body), headers={'content-type': 'application/json'})
        result = self.call('tools/call', {'name': 'v1.analysis.request', 'arguments': arguments})
        value = result.get('structuredContent') or json.loads(result['content'][0]['text'])
        raw = value['body'].encode() if value['bodyEncoding'] == 'utf8' else base64.b64decode(value['body'])
        if value['headers'].get('content-encoding') == 'gzip': raw = gzip.decompress(raw)
        return value['status'], json.loads(raw)


def test_current_analyzer_authority_and_discovery_agree_over_http_gateway_and_mcp(composed):
    hub, direct, edge, fid, calls, expected = composed
    mcp = MCP(edge)
    service = edge.get('/api/v1/services').json()['services'][0]
    assert service['namespace'] == 'analysis'
    schema = direct.get('/api/openapi.json').json()
    assert edge.get(service['openapi']['http']).json() == schema
    resources = mcp.call('resources/list', {})
    assert service['openapi']['resource'] in [item['uri'] for item in resources['resources']]
    tools = mcp.call('tools/list', {})
    assert {'v1.analysis.request', 'v1.analysis.describe'} <= {item['name'] for item in tools['tools']}
    assert json.loads(mcp.call('resources/read', {'uri': service['openapi']['resource']})['contents'][0]['text']) == schema
    assert json.loads(mcp.call('tools/call', {'name': 'v1.analysis.describe', 'arguments': {}})['content'][0]['text']) == schema
    assert not calls
    def compare(method, path, body, status, expected_body):
        native = direct.request(method, path, json=body)
        via = edge.request(method, '/api/v1/analysis' + path, json=body)
        rpc = mcp.request(method, path, body)
        assert native.status_code == via.status_code == rpc[0] == status
        assert native.json() == via.json() == rpc[1] == expected_body
    enabled = {'llm': True, 'provider': 'anthropic', 'model': 'parity-fixture-model'}
    reply = {'text': 'synthetic parity reply', 'model': 'parity-fixture-model'}
    compare('GET', '/api/capabilities', None, 200, enabled)
    compare('POST', f'/api/flights/{fid}/debrief', {}, 200, reply)
    compare('POST', '/api/ask', {'question': 'synthetic question', 'flight_ids': [fid]}, 200, reply)
    expected[0] = 'central-parity-b'; hub['call']('put', 'ANTHROPIC_API_KEY', expected[0])
    compare('POST', f'/api/flights/{fid}/debrief', {}, 200, reply)
    hub['call']('delete', 'ANTHROPIC_API_KEY')
    refused = {'error': 'LLM credential authority unavailable'}
    compare('GET', '/api/capabilities', None, 503, refused)
    compare('POST', f'/api/flights/{fid}/debrief', {}, 503, refused)
    compare('POST', '/api/ask', {'question': 'synthetic question'}, 503, refused)
    hub['process'].terminate(); hub['process'].wait(timeout=5)
    compare('GET', '/api/capabilities', None, 503, refused)
    assert len(calls) == 9
