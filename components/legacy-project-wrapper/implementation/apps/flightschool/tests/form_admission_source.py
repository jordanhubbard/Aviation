"""Actual private admission module and CSRF; controlled views, no School database/factory."""
import importlib.util
import io
import json
import os
from pathlib import Path
import unittest
from urllib.parse import urlencode
from flask import Flask, Request, jsonify, request
from flask_wtf.csrf import CSRFProtect, generate_csrf
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from werkzeug.test import EnvironBuilder
from werkzeug.wrappers import Response

APP = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('owned_actual_form_admission', APP/'app/form_admission.py')
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)

class CountingInput(io.BytesIO):
    def __init__(self, value):
        super().__init__(value)
        self.consumed = 0
    def read(self, size=-1):
        value = super().read(size)
        self.consumed += len(value)
        return value
    def readinto(self, buffer):
        value = super().readinto(buffer)
        self.consumed += value
        return value

class ParserWitnessRequest(Request):
    def _load_form_data(self):
        self.environ['owned.witness']['native'] += 1
        if self.endpoint in policy._FORM_ENDPOINTS:
            raise AssertionError('The native form parser must not run for a bounded input')
        return super()._load_form_data()

class Fixture:
    def __init__(self):
        self.app = Flask('owned_form_admission', static_folder=None)
        self.app.request_class = ParserWitnessRequest
        self.app.config.update(SECRET_KEY='owned-csrf-only', TESTING=True, PROPAGATE_EXCEPTIONS=True)
        self.app.before_request(policy.bounded_form_request_admission)
        CSRFProtect(self.app)
        self.effects = []
        self.app.add_url_rule('/fixture-token', view_func=generate_csrf)
        def accepted():
            assert not request.files
            values = dict(request.form)
            self.effects.append(values)
            return jsonify(values)
        for path, endpoint in [('/booking', 'bounded_forms.create_booking'), ('/recurring', 'bounded_forms.create_recurring'), ('/waitlist', 'bounded_forms.join_waitlist')]:
            self.app.add_url_rule(path, endpoint=endpoint, view_func=accepted, methods=['POST'])
        self.app.add_url_rule('/legacy', endpoint='legacy', view_func=accepted, methods=['POST'])
        for endpoint in ['booking.create_booking', 'booking.recurring_bookings', 'booking.waitlist']:
            self.app.add_url_rule('/_fixture/'+endpoint, endpoint=endpoint, build_only=True)
        self.app.jinja_loader = ChoiceLoader([DictLoader({'base.html':'<!doctype html><html><body>{% block content %}{% endblock %}</body></html>'}), FileSystemLoader(str(APP/'app/templates'))])
        client = self.app.test_client()
        self.token = client.get('/fixture-token').get_data(as_text=True)
        self.cookie = client.get_cookie('session').value
    def call(self, raw, path='/booking', *, known=True, terminated=True, csrf=True, content_type='application/x-www-form-urlencoded', headers=None):
        headers = {'Cookie':'session='+self.cookie, **(headers or {})}
        if csrf is True:
            headers['X-CSRFToken'] = self.token
        elif csrf:
            headers['X-CSRFToken'] = csrf
        env = EnvironBuilder(path=path, method='POST', headers=headers, content_type=content_type).get_environ()
        counter = CountingInput(raw)
        env['wsgi.input'] = counter
        env['owned.witness'] = {'native':0}
        if known:
            env['CONTENT_LENGTH'] = str(len(raw))
        else:
            env.pop('CONTENT_LENGTH', None)
            if terminated:
                env['wsgi.input_terminated'] = True
        response = Response.from_app(self.app, env, buffered=True)
        return response, counter.consumed, env['owned.witness']['native']

def booking(**changes):
    values = dict(aircraft_id='1', instructor_id='0', start_time='2030-01-01T10:30', duration='60', notes='Owned notes')
    values.update(changes)
    return urlencode(values).encode()

def exact_body(size):
    base = booking(notes='!'*16384) + b'&submit='
    assert len(base) < size <= len(base)+16384
    return base + b'x'*(size-len(base))

class Admission(unittest.TestCase):
    def setUp(self):
        self.f = Fixture()
    def refusal(self, raw, status, **kwargs):
        before = len(self.f.effects)
        response, consumed, native = self.f.call(raw, **kwargs)
        self.assertEqual(response.status_code, status)
        self.assertEqual(len(self.f.effects), before)
        self.assertEqual(native, 0)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')
        return response, consumed
    def test_three_owned_endpoint_shapes_use_actual_csrf_without_native_parsing(self):
        for path, values in [('/booking', booking()), ('/recurring', urlencode(dict(aircraft_id='1',day_of_week='2',start_time='10:30',duration_hours='1',start_date='2030-01-01')).encode()), ('/waitlist', urlencode(dict(aircraft_id='1',requested_date='2030-01-01',duration_hours='1',time_preference='morning')).encode())]:
            with self.subTest(path=path):
                response, consumed, native = self.f.call(values, path)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(consumed, len(values))
                self.assertEqual(native, 0)
    def test_exact_encoded_boundary_is_admitted_with_known_and_terminated_unknown_length(self):
        for known in [True, False]:
            with self.subTest(known=known):
                raw = exact_body(65536)
                response, consumed, native = self.f.call(raw, known=known)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(consumed, 65536)
                self.assertEqual(native, 0)
                self.assertEqual(len(response.get_json()['notes'].encode()), 16384)
    def test_known_oversize_refuses_without_reading(self):
        _, consumed = self.refusal(exact_body(65537), 413)
        self.assertEqual(consumed, 0)
    def test_unknown_oversize_reads_only_one_refusal_witness_byte(self):
        for raw in [exact_body(65537), b'x'*(2*1024*1024)]:
            with self.subTest(bytes=len(raw)):
                _, consumed = self.refusal(raw, 413, known=False)
                self.assertEqual(consumed, 65537)
    def test_unknown_unterminated_input_requires_length_without_reading(self):
        _, consumed = self.refusal(booking(), 411, known=False, terminated=False)
        self.assertEqual(consumed, 0)
    def test_unicode_value_bound_counts_decoded_utf8_bytes(self):
        response, _, native = self.f.call(booking(notes='é'*8192))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()['notes'], 'é'*8192)
        self.assertEqual(native, 0)
        self.refusal(booking(notes='é'*8192+'a'), 413)
    def test_unsupported_mime_charset_compression_and_files_refuse_before_body_read(self):
        for content_type, headers in [('application/json', {}), ('multipart/form-data; boundary=owned', {}), ('application/x-www-form-urlencoded; charset=iso-8859-1', {}), ('application/x-www-form-urlencoded', {'Content-Encoding':'gzip'}), ('application/x-www-form-urlencoded', {'Content-Encoding':'identity,gzip'})]:
            with self.subTest(content_type=content_type, headers=headers):
                _, consumed = self.refusal(b'--owned\r\nContent-Disposition: form-data; name="file"; filename="owned.txt"\r\n\r\nOWNED\r\n', 415, content_type=content_type, headers=headers)
                self.assertEqual(consumed, 0)
    def test_strict_percent_utf8_nul_and_pair_syntax(self):
        for suffix in [b'notes=%',b'notes=%X1',b'notes=%0',b'notes=%FF',b'notes=%C0%AF',b'notes=\xff',b'notes=%00',b'%00=x',b'notes',b'=x',b'notes=a&']:
            with self.subTest(suffix=suffix):
                self.refusal(suffix, 400)
    def test_duplicate_unknown_and_missing_fields_are_not_collapsed_or_ignored(self):
        for raw in [booking()+b'&aircraft_id=2', booking()+b'&csrf_token=a&csrf_token=b', booking()+b'&student_id=999', b'notes=only']:
            with self.subTest(raw_bytes=len(raw)):
                self.refusal(raw, 400)
    def test_private_parser_counts_wire_pairs_before_duplicate_collapse(self):
        allowed = {f'k{x}' for x in range(17)}
        raw = urlencode({f'k{x}':'x' for x in range(16)}).encode()
        self.assertEqual(len(policy.parse_bounded_form(raw, allowed, set())), 16)
        with self.assertRaises(policy.FormAdmissionError) as caught:
            policy.parse_bounded_form(raw+b'&k16=x', allowed, set())
        self.assertEqual(caught.exception.status, 413)
        self.refusal(b'a=1&'*16+b'a=1', 413)
    def test_private_decoded_key_boundary_is_independent_of_whitelist(self):
        for length in [64,65]:
            with self.subTest(length=length):
                key='k'*length
                if length==64:
                    self.assertEqual(dict(policy.parse_bounded_form((key+'=x').encode(), {key}, {key})), {key:'x'})
                else:
                    with self.assertRaises(policy.FormAdmissionError) as caught:
                        policy.parse_bounded_form((key+'=x').encode(), {key}, {key})
                    self.assertEqual(caught.exception.status, 413)
    def test_missing_invalid_csrf_never_reaches_controlled_effect(self):
        for csrf in [False, 'owned-invalid']:
            with self.subTest(csrf=csrf):
                before=len(self.f.effects)
                response, consumed, native = self.f.call(booking(), csrf=csrf)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(len(self.f.effects), before)
                self.assertEqual(consumed, len(booking()))
                self.assertEqual(native, 0)
    def test_stricter_inherited_cap_is_preserved(self):
        self.f.app.config['MAX_CONTENT_LENGTH'] = 100
        _, consumed = self.refusal(booking(notes='x'*101), 413)
        self.assertEqual(consumed, 0)
        _, consumed = self.refusal(booking(notes='x'*101), 413, known=False)
        self.assertEqual(consumed, 101)
        raw=booking(notes='')
        raw+=b'x'*(100-len(raw))
        for known in [True,False]:
            with self.subTest(exact_inherited=True,known=known):
                response,consumed,native=self.f.call(raw,known=known)
                self.assertEqual(response.status_code,200)
                self.assertEqual(consumed,100)
                self.assertEqual(native,0)
    def test_unowned_endpoint_keeps_its_existing_parser(self):
        raw=booking(notes='x'*20000)
        response, consumed, native=self.f.call(raw, '/legacy')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(consumed,len(raw))
        self.assertEqual(native,1)
    def test_html_refusal_uses_actual_literal_template_without_reflecting_input(self):
        response,_=self.refusal(booking()+b'&CANARY=%3Cscript%3E',400,headers={'Accept':'text/html'})
        self.assertIn('text/html',response.content_type)
        text=response.get_data(as_text=True)
        self.assertIn('Form could not be submitted',text)
        self.assertNotIn('CANARY',text)
        self.assertNotIn('<script>',text)

if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(Admission)
    result=unittest.TextTestRunner(verbosity=2).run(suite)
    if path:=os.environ.get('AVIATION_FORM_ADMISSION_RESULT'):
        Path(path).open('x').write(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),scope='Actual private parser/hook with real CSRF and controlled view effects; no School database, actual business handlers, normal factory, gateway, browser or public registration qualified.'),indent=2)+'\n')
    raise SystemExit(not result.wasSuccessful())
