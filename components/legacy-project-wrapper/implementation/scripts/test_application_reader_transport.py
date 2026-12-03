"""Actual loopback transport controls; no external resources or app imports."""
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import threading
import tempfile
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('reader_transport', Path(__file__).with_name('application_reader_transport.py'))
transport = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(transport)


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.counts = {}
        counts = self.counts

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                counts[self.path] = counts.get(self.path, 0) + 1
                if self.path == '/redirect':
                    self.send_response(302)
                    self.send_header('Location', '/target')
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                try:
                    if self.path == '/trickle':
                        for _ in range(40):
                            self.wfile.write(b'x')
                            self.wfile.flush()
                            time.sleep(0.08)
                    elif self.path == '/oversize':
                        self.wfile.write(b'abcd')
                    else:
                        self.wfile.write(b'abc')
                except (BrokenPipeError, ConnectionResetError):
                    pass

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()
        self.base = 'http://127.0.0.1:' + str(self.server.server_port)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)
        self.assertFalse(self.thread.is_alive())

    def test_owned_worker_returns_exact_successful_bytes(self):
        self.assertEqual(transport.fetch_artifact(self.base + '/ok', 3), b'abc')
        self.assertEqual(self.counts, {'/ok': 1})

    def test_redirect_refuses_before_contacting_target(self):
        refused = False
        try:
            transport.fetch_artifact(self.base + '/redirect', 3)
        except ValueError as error:
            self.assertEqual(str(error), 'transport')
            refused = True
        self.assertEqual(self.counts, {'/redirect': 1})
        self.assertTrue(refused)

    def test_explicit_opener_ignores_ambient_proxy(self):
        with patch.dict(os.environ, {'http_proxy': 'http://127.0.0.1:1', 'HTTP_PROXY': 'http://127.0.0.1:1', 'no_proxy': '', 'NO_PROXY': ''}):
            self.assertEqual(transport._read_artifact(self.base + '/ok', 3), b'abc')
        self.assertEqual(self.counts, {'/ok': 1})

    def test_trickle_hits_total_deadline_and_owned_child_is_settled(self):
        children = []
        original = subprocess.Popen

        def record(*args, **kwargs):
            child = original(*args, **kwargs)
            children.append(child)
            return child

        start = time.monotonic()
        with patch.object(transport.subprocess, 'Popen', record):
            with self.assertRaisesRegex(ValueError, '^transport$'):
                transport.fetch_artifact(self.base + '/trickle', 40, total_timeout=0.6)
        elapsed = time.monotonic() - start
        self.assertGreaterEqual(elapsed, 0.6)
        self.assertLess(elapsed, 3)
        self.assertEqual(self.counts, {'/trickle': 1})
        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].returncode)
        self.assertNotEqual(children[0].returncode, 0)

    def test_short_or_oversized_responses_are_refused(self):
        for path, limit in [('/ok', 4), ('/oversize', 3)]:
            with self.subTest(path=path):
                with self.assertRaisesRegex(ValueError, '^transport$'):
                    transport.fetch_artifact(self.base + path, limit)

    def test_actual_timeout_publishes_no_artifact_in_either_preparer(self):
        for name in ['prepare_application_clojure_reader.py', 'prepare_application_template_reader.py']:
            with self.subTest(preparer=name), tempfile.TemporaryDirectory() as directory:
                spec = importlib.util.spec_from_file_location('preparer', Path(__file__).with_name(name))
                preparer = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(preparer)
                target = Path(directory).resolve() / 'reader'

                def slow(_url, limit):
                    return transport.fetch_artifact(self.base + '/trickle', limit, total_timeout=0.6)

                # Production default branch; only selected network endpoint/deadline
                # are controlled. No external artifact URL is contacted.
                with patch.object(preparer, 'fetch_artifact', slow):
                    with self.assertRaisesRegex(ValueError, '^transport$'):
                        preparer.prepare(str(target))
                self.assertTrue(target.is_dir())
                self.assertEqual(list(target.iterdir()), [])
                self.assertEqual(target.stat().st_mode & 0o777, 0o700)

    def test_protocol_and_limits_refuse_without_network(self):
        for url, limit in [('', 0), ('x' * 4097, 1), ('invalid', True), ('invalid', transport.MAX_BYTES + 1)]:
            with self.assertRaisesRegex(ValueError, '^transport$'):
                transport.fetch_artifact(url, limit)
        result = subprocess.run([sys.executable, '-I', '-S', '-B', transport.__file__], input=b'not-json', capture_output=True, timeout=3)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (1, b'', b''))
        self.assertEqual(self.counts, {})


if __name__ == '__main__':
    unittest.main()
