"""Controlled grammar-reader checks. No application imports, rendering or providers."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest

WORKER = Path(__file__).with_name('application_template_ast.py').resolve()
PYTHON = os.environ.get('AVIATION_AUDIT_PYTHON', '')
HOME = Path(os.environ.get('AVIATION_AUDIT_TEMPLATE_HOME', '/nonexistent-template-artifacts'))


class TemplateReaderTests(unittest.TestCase):
    def call(self, text='', wire=None, home=None, flags=None):
        if wire is None:
            raw = text.encode('utf-8') if isinstance(text, str) else text
            wire = json.dumps({'sourceBase64': base64.b64encode(raw).decode('ascii')}).encode()
        self.assertTrue(PYTHON.startswith('/'), 'explicit existing audit Python required')
        result = subprocess.run([PYTHON, *(flags if flags is not None else ['-I', '-S', '-B']), str(WORKER), str(home or HOME)], input=wire, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=5, env={'PATH': '/usr/bin:/bin'})
        self.assertEqual(result.stderr, b'')
        self.assertLessEqual(len(result.stdout), 1024 * 1024)
        value = json.loads(result.stdout)
        if result.returncode:
            self.assertEqual(result.returncode, 1)
            self.assertEqual(set(value), {'schema', 'status', 'reason'})
            self.assertEqual(value['status'], 'refused')
        return result.returncode, value

    def read(self, text):
        code, result = self.call(text)
        self.assertEqual(code, 0, result)
        self.assertEqual(result['schema'], 'aviation/jinja-ast@2')
        self.assertEqual(result['jinjaParserVersion'], '3.1.6')
        self.assertEqual(result['markupSafeVersion'], '3.0.4')
        self.assertEqual(result['pythonParserVersion'], '3.15.2')
        for field in ['templateExecuted', 'contextLoaded', 'referencesResolved', 'generatedExecutableCoverageProved', 'executableFragmentsClassified', 'sourceColumnsEstablished']:
            self.assertIs(result[field], False)
        return result

    def refused(self, text, reason='syntax', **kwargs):
        code, result = self.call(text, **kwargs)
        self.assertEqual(code, 1)
        self.assertEqual(result['reason'], reason)

    def test_macro_output_call_and_filter_are_syntax_only(self):
        text = '{% macro item(x) %}<script>function f(){}</script>{{ canary(x)|unknown }}{% endmacro %}'
        r = self.read(text)
        self.assertEqual(r['sourceSHA256'], hashlib.sha256(text.encode()).hexdigest())
        self.assertEqual([f['name'] for f in r['templateForms'] if f['kind'] == 'Macro'], ['item'])
        self.assertGreater(r['nodeCounts']['Call'], 0)
        self.assertGreater(r['nodeCounts']['Filter'], 0)
        self.assertTrue(r['outputExpressions'])
        self.assertTrue(r['literalFragments'])
        forms = {f['ordinal']: f for f in r['templateForms']}
        fragment = r['literalFragments'][0]
        self.assertEqual(forms[fragment['parentForm']]['kind'], 'Output')
        self.assertEqual(forms[forms[fragment['parentForm']]['parentForm']]['kind'], 'Macro')

    def test_references_stay_unresolved_including_paths_outside_the_project(self):
        text = "{% extends '../../must-not-load.html' %}{% include ['a.html','b.html'] %}{% import dynamic_name as other %}{% from 'macros.html' import f %}"
        r = self.read(text)
        self.assertEqual([v['targets'] for v in r['references']], [['../../must-not-load.html'], ['a.html', 'b.html'], None, ['macros.html']])
        self.assertTrue(all(v['resolved'] is False for v in r['references']))

    def test_target_helpers_and_billion_item_filter_are_not_called(self):
        r = self.read('{{ missing_helper() }}{{ range(1000000000)|list }}{% include "/must/not/open" %}')
        self.assertEqual(len(r['outputExpressions']), 2)
        self.assertEqual(r['references'][0]['targets'], ['/must/not/open'])

    def test_raw_comment_and_string_constants_remain_distinct(self):
        r = self.read('{# {{ discarded() }} #}{% raw %}<script>function raw(){}</script>{% endraw %}{{ "<script>function constant(){}</script>" }}')
        self.assertNotIn('Call', r['nodeCounts'])
        literals = [base64.b64decode(v['textBase64']).decode() for v in r['literalFragments']]
        constants = [base64.b64decode(v['textBase64']).decode() for v in r['stringConstants']]
        self.assertTrue(any('raw()' in v for v in literals))
        self.assertTrue(any('constant()' in v for v in constants))
        self.assertEqual(len(r['outputExpressions']), 1)

    def test_branch_loop_assignment_and_call_block_are_not_rendered(self):
        r = self.read('{% if missing %}{% for x in missing_list %}{% set a %}text{% endset %}{% call missing_macro() %}{{ x }}{% endcall %}{% endfor %}{% endif %}')
        for kind in ['If', 'For', 'AssignBlock', 'CallBlock']:
            self.assertIn(kind, r['nodeCounts'])

    def test_normalized_text_is_not_claimed_verbatim(self):
        r = self.read('first\r\nsecond {{- value -}} tail')
        self.assertIs(r['literalTextNormalized'], True)
        values = [base64.b64decode(v['textBase64']).decode() for v in r['literalFragments']]
        self.assertEqual(values, ['first\nsecond', 'tail'])

    def test_utf8_and_bom_bind_the_exact_raw_hash(self):
        raw = b'\xef\xbb\xbf' + 'é {{ value }}'.encode()
        self.assertEqual(self.read(raw)['sourceSHA256'], hashlib.sha256(raw).hexdigest())

    def test_empty_template_has_no_execution_proof(self):
        r = self.read('')
        self.assertEqual(r['nodeCounts'], {'Template': 1})
        self.assertEqual(r['literalFragments'], [])

    def test_split_script_source_is_retained_as_unclassified_fragments(self):
        r = self.read('<script>function {{ function_name }}(){ return {{ value }}; }</script>')
        self.assertEqual(len(r['outputExpressions']), 2)
        self.assertEqual(len(r['literalFragments']), 3)
        self.assertFalse(r['executableFragmentsClassified'])

    def test_malformed_syntax_never_echoes_source(self):
        self.refused('{% if SYNTHETIC_PRIVATE_BROKEN %}')

    def test_unconfigured_extension_refuses(self):
        self.refused('{% break %}')

    def test_invalid_utf8_refuses(self):
        self.refused(b'\xff')

    def test_source_limit_refuses(self):
        self.refused('x' * (512 * 1024 + 1), 'bound')

    def test_nesting_limit_refuses(self):
        self.refused('{% if a %}' * 300 + 'x' + '{% endif %}' * 300, 'bound')

    def test_form_limit_refuses(self):
        self.refused('{% set x=1 %}' * 4097, 'bound')

    def test_reference_target_limit_refuses(self):
        self.refused('{% include "' + 'x' * 257 + '" %}', 'bound')

    def test_reference_count_limit_refuses(self):
        self.refused('{% include "x" %}' * 1025, 'bound')

    def test_string_constant_limit_refuses(self):
        self.refused('{{ [' + ','.join('"x"' for _ in range(2049)) + '] }}', 'bound')

    def test_long_macro_name_refuses(self):
        self.refused('{% macro ' + 'x' * 257 + '() %}{% endmacro %}', 'bound')

    def test_protocol_refusals(self):
        for wire in [b'{}', b'{"sourceBase64":"","extra":true}', b'{"sourceBase64":"","sourceBase64":""}', b'{"sourceBase64":"%%%"}', b'{"sourceBase64":3}', b'{"sourceBase64":"YQ==\\n"}']:
            with self.subTest(wire=wire):
                self.refused('', wire=wire)

    def test_missing_or_noncanonical_artifacts_refuse(self):
        self.refused('', 'parser', home='/nonexistent-reader-artifacts')
        self.refused('', 'parser', home='relative-reader-artifacts')

    def test_required_isolation_flags(self):
        self.refused('', 'parser', flags=['-I', '-S'])
        self.refused('', 'parser', flags=['-I', '-B'])

    def test_artifact_hash_links_and_permissions_refuse(self):
        with tempfile.TemporaryDirectory(prefix='template-reader-adverse-') as directory:
            root = Path(directory).resolve()
            for kind in ['hash', 'symlink', 'hardlink', 'mode']:
                home = root / kind
                shutil.copytree(HOME, home)
                target = home / 'jinja.whl'
                if kind == 'hash':
                    data = bytearray(target.read_bytes()); data[-1] ^= 1; target.write_bytes(data)
                elif kind == 'symlink':
                    target.unlink(); target.symlink_to(HOME / 'jinja.whl')
                elif kind == 'hardlink':
                    os.link(target, home / 'other.whl')
                else:
                    target.chmod(0o644)
                self.refused('', 'parser', home=home)

    def test_output_limit_refuses_without_partial_success(self):
        self.refused('{{ f("x") }}' * 2048 + '{{ f() }}' * 2047 + 'x' * 450000, 'bound')

    def test_five_second_deadline_kills_and_reaps_controlled_child(self):
        global WORKER
        original = WORKER
        with tempfile.TemporaryDirectory(prefix='template-deadline-control-') as directory:
            home = Path(directory).resolve()
            fake = home/'controlled-worker.py'
            fake.write_text("import os,sys,time\nfrom pathlib import Path\nPath(sys.argv[1]+'/controlled.pid').write_text(str(os.getpid()))\ntime.sleep(30)\n")
            WORKER = fake
            started = time.monotonic()
            try:
                with self.assertRaises(subprocess.TimeoutExpired):
                    self.call('', home=home)
            finally:
                WORKER = original
            self.assertGreaterEqual(time.monotonic()-started, 4)
            pid = int((home/'controlled.pid').read_text())
            with self.assertRaises(ProcessLookupError):
                os.kill(pid, 0)

    def test_output_child_order_does_not_join_literal_and_expression_lists(self):
        r = self.read('A{{ x }}B{{ "C" }}')
        self.assertEqual([v['outputSlot'] for v in r['literalFragments']], [0, 2])
        self.assertEqual([v['outputSlot'] for v in r['outputExpressions']], [1, 3])
        self.assertEqual([v['outputSlot'] for v in r['stringConstants']], [3])
        self.assertEqual(len({v['parentForm'] for v in r['literalFragments'] + r['outputExpressions']}), 1)

    def test_nested_call_constants_do_not_get_output_slots(self):
        r = self.read('{{ outer(inner("x")) }}')
        calls = [v for v in r['templateForms'] if v['kind'] == 'Call']
        self.assertEqual([v['outputSlot'] for v in calls], [0, None])
        self.assertIsNone(r['stringConstants'][0]['outputSlot'])
        self.assertEqual(r['outputExpressions'][0]['outputSlot'], 0)

    def test_output_slots_are_local_to_each_branch(self):
        r = self.read('{% if flag %}a{{ x }}{% else %}b{{ y }}{% endif %}')
        self.assertEqual([v['outputSlot'] for v in r['literalFragments']], [0, 0])
        self.assertEqual([v['outputSlot'] for v in r['outputExpressions']], [1, 1])
        self.assertEqual(len({v['parentForm'] for v in r['literalFragments']}), 2)


if __name__ == '__main__':
    unittest.main()
