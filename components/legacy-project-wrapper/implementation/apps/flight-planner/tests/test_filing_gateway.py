"""Actual private guard through the canonical HTTP/MCP planning gateway."""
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
import threading
import time

import httpx
import pytest
import uvicorn

from .test_filing_authority import authority, A, B


@pytest.fixture
def composed(authority,tmp_path):
    a=authority
    @a.app.get('/api/openapi.json')
    def schema():return a.app.openapi()
    listener=socket.socket();listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
    config=uvicorn.Config(a.app,log_level='critical',lifespan='off')
    server=uvicorn.Server(config)
    thread=threading.Thread(target=server.run,kwargs={'sockets':[listener]},daemon=True)
    process=None
    with open(tmp_path/'gateway.log','w') as error:
        try:
            thread.start();deadline=time.monotonic()+5
            while not server.started and thread.is_alive() and time.monotonic()<deadline:time.sleep(.01)
            assert server.started,'Owned fixture API did not start'
            node=os.environ.get('AVIATION_E2E_NODE') or shutil.which('node')
            assert node,'Node is required for actual gateway qualification'
            process=subprocess.Popen([node,str(Path(__file__).with_name('filing-gateway.mjs')),f'http://127.0.0.1:{port}'],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=error,start_new_session=True)
            with selectors.DefaultSelector() as selector:
                selector.register(process.stdout,selectors.EVENT_READ)
                assert selector.select(10),'Owned gateway startup deadline exceeded'
                frame=process.stdout.readline(1024)
            metadata=json.loads(frame);assert type(metadata['port']) is int
            with httpx.Client(base_url=f"http://127.0.0.1:{metadata['port']}",timeout=5,trust_env=False) as client:
                yield a,client
        finally:
            try:
                if process is not None:
                    try:
                        if process.poll() is None:
                            try:os.killpg(process.pid,signal.SIGTERM)
                            except ProcessLookupError:pass
                        try:process.wait(timeout=5)
                        except subprocess.TimeoutExpired:
                            try:os.killpg(process.pid,signal.SIGKILL)
                            except ProcessLookupError:pass
                            process.wait(timeout=2)
                    finally:process.stdout.close()
            finally:
                try:
                    server.should_exit=True
                    if thread.ident is not None:
                        thread.join(5)
                        if thread.is_alive():server.force_exit=True;thread.join(1)
                    assert not thread.is_alive(),'Owned fixture API did not stop'
                finally:listener.close()



class MCP:
    def __init__(self,client):
        self.client=client;self.serial=0;self.headers={'accept':'application/json, text/event-stream'}
        initialized=self.call('initialize',{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'filing-credential-fixture','version':'1.0'}})
        self.headers['MCP-Protocol-Version']=initialized['protocolVersion']
        response=self.client.post('/mcp',headers=self.headers,json={'jsonrpc':'2.0','method':'notifications/initialized'})
        assert response.status_code in (200,202)
    def call(self,method,params):
        self.serial+=1
        response=self.client.post('/mcp',headers=self.headers,json={'jsonrpc':'2.0','id':self.serial,'method':method,'params':params})
        assert response.status_code==200
        session=response.headers.get('mcp-session-id')
        if session:self.headers['Mcp-Session-Id']=session
        raw=response.text
        if not raw.lstrip().startswith('{'):
            raw='\n'.join(line[6:] for line in raw.splitlines() if line.startswith('data: '))
        result=json.loads(raw);assert result['id']==self.serial and 'error' not in result
        return result['result']
    def request(self,path,headers):
        result=self.call('tools/call',{'name':'v1.planning.request','arguments':{'method':'GET','path':path,'headers':headers}})
        value=result.get('structuredContent') or json.loads(result['content'][0]['text'])
        raw=value['body'].encode() if value['bodyEncoding']=='utf8' else base64.b64decode(value['body'])
        if value['headers'].get('content-encoding')=='gzip':raw=gzip.decompress(raw)
        return value['status'],json.loads(raw),value['headers']


def test_current_private_authority_and_discovery_agree_over_direct_http_gateway_and_mcp(composed):
    a,edge=composed;mcp=MCP(edge)
    service=edge.get('/api/v1/services').json()['services'][0]
    assert service['namespace']=='planning'
    schema=a.client.get('/api/openapi.json').json()
    assert edge.get(service['openapi']['http']).json()==schema
    resource=mcp.call('resources/read',{'uri':service['openapi']['resource']})
    assert json.loads(resource['contents'][0]['text'])==schema
    describe=mcp.call('tools/call',{'name':'v1.planning.describe','arguments':{}})
    assert json.loads(describe['content'][0]['text'])==schema
    assert not a.calls() and not a.effects
    path='/api/filing/drafts'
    def compare(token,status,body):
        headers={'authorization':'Bearer '+token}
        direct=a.client.get(path,headers=headers);via=edge.get('/api/v1/planning'+path,headers=headers)
        actual=mcp.request(path,headers)
        assert direct.status_code==via.status_code==actual[0]==status
        assert direct.json()==via.json()==actual[1]==body
        assert direct.headers['cache-control']==via.headers['cache-control']==actual[2]['cache-control']=='private, no-store'
        if status==401:assert direct.headers['www-authenticate']==via.headers['www-authenticate']==actual[2]['www-authenticate']=='Bearer'
    compare(A,200,[])
    a.put(found=True,revision=2,value=B)
    compare(A,401,{'detail':'Flight Service credential required'})
    compare(B,200,[])
    a.put(found=False,revision=3)
    compare(B,503,{'detail':'Private Flight Service access is not configured'})
    a.put(error=True)
    compare(B,503,{'detail':'Private Flight Service access is not configured'})
    assert len(a.calls())==15 and a.effects==['workflow']*6
