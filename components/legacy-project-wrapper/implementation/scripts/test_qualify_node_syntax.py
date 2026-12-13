"""Controlled parser admission, never application execution or historical replay."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('syntax', Path(__file__).with_name('qualify_node_syntax.py'))
syntax = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(syntax)


class SyntaxTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='aviation syntax ')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.node = shutil.which('node')
        self.assertIsNotNone(self.node, 'Actual Node is required; unavailable is not a passing parser test')
        self.source = self.root / 'selected source.js'
        self.source.write_text('export const selected = 1;\n')

    def fake(self, body, name='carrier.py'):
        p = self.root / name
        p.write_text('#!' + sys.executable + '\nimport sys, os, time\n'
                     'if "--version" in sys.argv:\n print("v24.0.0"); raise SystemExit(0)\n' + body)
        p.chmod(0o700)
        return str(p)

    def refuses(self, code, node=None, grammar='module', sources=None):
        with self.assertRaises(syntax.Refusal) as caught:
            syntax.qualify(node or self.node, grammar, sources or [str(self.source)])
        self.assertEqual(caught.exception.code, code)

    def test_real_module_and_actual_source_are_parse_only(self):
        marker = self.root / 'must-not-exist'
        self.source.write_text('import fs from "node:fs"; fs.writeFileSync(' + json.dumps(str(marker)) + ', "BAD"); export const x=1; throw new Error("MUST_NOT_EXECUTE");\n')
        (self.root / 'package.json').write_text('{"type":"commonjs"}')
        r = syntax.qualify(self.node, 'module', [str(self.source)])
        self.assertEqual((r['status'], r['grammar'], r['sourceExecuted']), ('qualified', 'module', False))
        self.assertFalse(marker.exists())
        self.assertEqual(r['sources'][0]['sha256'], syntax.identity(self.source)[1])

    def test_real_commonjs_is_explicit_and_parse_only(self):
        marker = self.root / 'must-not-exist'
        self.source.write_text('require("node:fs").writeFileSync(' + json.dumps(str(marker)) + ', "BAD"); module.exports=1; throw new Error("MUST_NOT_EXECUTE");\n')
        (self.root / 'package.json').write_text('{"type":"module"}')
        r = syntax.qualify(self.node, 'commonjs', [str(self.source)])
        self.assertEqual(r['grammar'], 'commonjs')
        self.assertFalse(marker.exists())

    def test_actual_analyzer_static_module_inputs(self):
        implementation = Path(__file__).resolve().parent.parent
        paths = sorted((implementation / 'apps/flight-track-analyzer/app/static').glob('*.js'))
        self.assertTrue(paths)
        r = syntax.qualify(self.node, 'module', [str(p) for p in paths])
        self.assertEqual(len(r['sources']), len(paths))
        self.assertFalse(r['sourceExecuted'])

    def test_unknown_grammar_and_missing_node_are_unavailable(self):
        self.refuses('grammar_unknown', grammar='inferred-from-filename')
        self.refuses('node_unavailable', node=str(self.root / 'absent'))

    def test_invalid_actual_source_is_not_accepted(self):
        self.source.write_text('export const = ;\n')
        self.refuses('source_syntax_unavailable')

    def test_wrong_explicit_grammar_refuses_module_source(self):
        self.refuses('source_syntax_unavailable', grammar='commonjs')

    def test_always_success_carrier_fails_negative_actual_source_control(self):
        self.refuses('negative_control_failed', node=self.fake('raise SystemExit(0)\n'))

    def test_carrier_ignoring_commonjs_grammar_fails_positive_control(self):
        body = 'args=[x.replace("--input-type=commonjs", "--input-type=module") for x in sys.argv[1:]]\nos.execv(' + repr(self.node) + ', [' + repr(self.node) + ', *args])\n'
        self.refuses('positive_control_failed', grammar='commonjs', node=self.fake(body, 'forces-module.py'))

    def test_always_error_or_noisy_carriers_fail_positive_control(self):
        for body in ['sys.stderr.write("SyntaxError: fake\\n"); raise SystemExit(1)\n', 'print("not-empty")\n']:
            self.refuses('positive_control_failed', node=self.fake(body))

    def test_signal_is_unavailable(self):
        self.refuses('carrier_signal', node=self.fake('import signal\nos.kill(os.getpid(), signal.SIGTERM)\n'))

    def test_output_bound_and_timeout_settle_owned_direct_child(self):
        for label, body, timeout, expected in [
            ('output', 'sys.stdout.buffer.write(b"x" * 5000)\n', 2, 'carrier_output_bound'),
            ('combined', 'sys.stdout.buffer.write(b"x" * 3000); sys.stdout.flush(); sys.stderr.buffer.write(b"y" * 3000)\n', 2, 'carrier_output_bound'),
            ('timeout', 'open(' + repr(str(self.root / 'started')) + ', "w").close(); time.sleep(60)\n', 0.5, 'carrier_timeout')]:
            with self.subTest(label=label):
                exe = self.fake(body, label + '.py')
                children = []
                original = subprocess.Popen

                def record(*args, **kwargs):
                    p = original(*args, **kwargs)
                    children.append(p)
                    return p

                start = time.monotonic()
                with patch.object(syntax.subprocess, 'Popen', record):
                    with self.assertRaises(syntax.Refusal) as caught:
                        syntax.child(exe, ['controlled-probe'], timeout=timeout)
                self.assertEqual(caught.exception.code, expected)
                self.assertLess(time.monotonic() - start, 3)
                self.assertEqual(len(children), 1)
                self.assertIsNotNone(children[0].returncode)
                if label == 'timeout':
                    self.assertTrue((self.root / 'started').exists())

    def test_batch_budget_prevents_another_parser_probe(self):
        elapsed = 0
        calls = []

        def probe(executable, args, source=b'', **kwargs):
            nonlocal elapsed
            calls.append((source, kwargs))
            elapsed += 2
            if args == ['--version']:
                return 0, b'v24.0.0\n', b''
            if source.startswith(b'const = ;'):
                return 1, b'', b'SyntaxError: controlled'
            return 0, b'', b''

        with patch.object(syntax, 'QUALIFICATION_TIMEOUT', 7, create=True), \
             patch.object(syntax.time, 'monotonic', lambda: elapsed), \
             patch.object(syntax, 'child', probe):
            self.refuses('qualification_timeout', sources=[str(self.source)] * 2)
        self.assertEqual(len(calls), 4)
        self.assertTrue(all(kwargs['qualification_deadline'] == 7 for _, kwargs in calls))

    def test_shared_deadline_stops_and_reaps_a_running_direct_child(self):
        exe = self.fake('time.sleep(60)\n')
        children = []
        original = subprocess.Popen

        def record(*args, **kwargs):
            process = original(*args, **kwargs)
            children.append(process)
            return process

        with patch.object(syntax.subprocess, 'Popen', record):
            with self.assertRaises(syntax.Refusal) as caught:
                syntax.child(exe, ['controlled-probe'], qualification_deadline=time.monotonic() + 0.5)
        self.assertEqual((caught.exception.code, caught.exception.status),
                         ('qualification_timeout', 'unavailable'))
        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].returncode)

    def test_batch_budget_covers_final_source_readback(self):
        readbacks = 0
        elapsed = 0
        original = syntax.identity
        selected = self.source.resolve()

        def advance(path, *args):
            nonlocal readbacks, elapsed
            result = original(path, *args)
            if path == selected:
                readbacks += 1
                if readbacks == 2:
                    elapsed = 8
            return result

        with patch.object(syntax, 'QUALIFICATION_TIMEOUT', 7, create=True), \
             patch.object(syntax.time, 'monotonic', lambda: elapsed), \
             patch.object(syntax, 'identity', advance):
            self.refuses('qualification_timeout')
        self.assertEqual(readbacks, 2)

    def test_source_changes_during_actual_probe_refuse(self):
        original = syntax.child
        raw = self.source.read_bytes()

        def change(executable, args, source=b'', **kwargs):
            result = original(executable, args, source, **kwargs)
            if source == raw:
                self.source.write_bytes(raw + b'\n// concurrent owner change\n')
            return result

        with patch.object(syntax, 'child', change):
            self.refuses('input_changed')

    def test_selected_carrier_changes_refuse(self):
        carrier = self.fake('data=sys.stdin.buffer.read()\nif data.startswith(b"const = ;"):\n sys.stderr.write("SyntaxError: controlled\\n"); raise SystemExit(1)\n')
        original = syntax.child
        raw = self.source.read_bytes()

        def change(executable, args, source=b'', **kwargs):
            result = original(executable, args, source, **kwargs)
            if source == raw:
                with open(carrier, 'a') as f:
                    f.write('\n# controlled carrier drift\n')
            return result

        with patch.object(syntax, 'child', change):
            self.refuses('input_changed', node=carrier)

    def test_source_parent_retarget_refuses_even_when_old_file_stays_stable(self):
        first, second = self.root / 'first', self.root / 'second'
        first.mkdir(); second.mkdir()
        raw = self.source.read_bytes()
        (first / 'source.js').write_bytes(raw)
        (second / 'source.js').write_bytes(raw)
        link = self.root / 'selected-parent'
        link.symlink_to(first, target_is_directory=True)
        original = syntax.child

        def change(executable, args, source=b'', **kwargs):
            result = original(executable, args, source, **kwargs)
            if source == raw:
                link.unlink(); link.symlink_to(second, target_is_directory=True)
            return result

        with patch.object(syntax, 'child', change):
            self.refuses('input_changed', sources=[str(link / 'source.js')])

    def test_source_count_and_carrier_byte_bounds(self):
        with self.assertRaises(syntax.Refusal) as caught:
            syntax.qualify(self.node, 'module', [str(self.source)] * 129)
        self.assertEqual(caught.exception.code, 'source_count_bound')
        carrier = self.root / 'oversized-carrier'
        with carrier.open('wb') as f:
            f.truncate(512 * 1024 * 1024 + 1)
        carrier.chmod(0o700)
        self.refuses('input_byte_bound', node=str(carrier))

    def test_source_links_and_byte_bound_refuse(self):
        alias = self.root / 'alias.js'
        alias.symlink_to(self.source)
        self.refuses('source_link', sources=[str(alias)])
        self.source.write_bytes(b'x' * (syntax.SOURCE_LIMIT + 1))
        self.refuses('source_byte_bound')

    def test_cli_failure_does_not_echo_arguments_or_source_diagnostics(self):
        marker = 'SYNTHETIC_PRIVATE_DIAGNOSTIC'
        fake = self.fake('sys.stderr.write(' + repr(marker) + '); raise SystemExit(1)\n')
        r = subprocess.run([sys.executable, '-I', '-S', '-B', syntax.__file__, '--grammar', 'module', '--node', fake, str(self.source)], capture_output=True, timeout=5)
        self.assertEqual(r.returncode, 1)
        self.assertEqual(json.loads(r.stdout)['code'], 'positive_control_failed')
        self.assertEqual(r.stderr, b'')
        self.assertNotIn(marker.encode(), r.stdout)

    def test_preload_environment_is_not_forwarded(self):
        with patch.dict(os.environ, {'NODE_OPTIONS': '--require /nonexistent/synthetic-preload.cjs'}):
            r = syntax.qualify(self.node, 'module', [str(self.source)])
        self.assertEqual(r['status'], 'qualified')


if __name__ == '__main__':
    unittest.main()
