"""Private v2 form admission; importable before application/CSRF initialization."""
import re
from datetime import datetime, timezone
from urllib.parse import unquote_to_bytes
from pathlib import Path
from jinja2 import Environment, TemplateError
from flask import jsonify, make_response, request, url_for
from werkzeug.datastructures import ImmutableMultiDict
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

MAX_FORM_BYTES = 65536
MAX_FORM_FIELDS = 16
MAX_FORM_KEY_BYTES = 64
MAX_FORM_VALUE_BYTES = 16384
_COMMON = frozenset({'csrf_token', 'submit', 'aircraft_id', 'instructor_id'})
_ACCOUNT_FIELDS = frozenset({'csrf_token', 'role', 'email', 'first_name', 'last_name', 'phone', 'status', 'student_id', 'certificates', 'password'})
_MAINTENANCE_FIELDS = frozenset({'csrf_token', 'aircraft_id', 'maintenance_type_id', 'performed_at', 'hobbs_hours', 'notes', 'status'})
_BOOKING_FIELDS = frozenset({'csrf_token', 'student_id', 'instructor_id', 'aircraft_id', 'schedule_action', 'start_time', 'duration', 'status', 'notes_action', 'notes'})
_FORM_ENDPOINTS = {
    'bounded_forms.admin_booking_create': (_BOOKING_FIELDS, frozenset({'student_id', 'aircraft_id', 'schedule_action', 'start_time', 'duration'}), 'admin.bookings'),
    'bounded_forms.admin_booking_edit': (_BOOKING_FIELDS, frozenset(), 'admin.bookings'),
    'bounded_forms.admin_booking_delete': (frozenset({'csrf_token', 'confirm'}), frozenset({'confirm'}), 'admin.bookings'),
    'bounded_forms.admin_maintenance_create': (_MAINTENANCE_FIELDS, frozenset({'aircraft_id', 'maintenance_type_id', 'performed_at'}), 'admin.maintenance_records'),
    'bounded_forms.admin_maintenance_edit': (_MAINTENANCE_FIELDS, frozenset({'aircraft_id', 'maintenance_type_id', 'performed_at'}), 'admin.maintenance_records'),
    'bounded_forms.admin_maintenance_delete': (frozenset({'csrf_token', 'confirm'}), frozenset({'confirm'}), 'admin.maintenance_records'),
    'bounded_forms.admin_aircraft_delete': (frozenset({'csrf_token', 'confirm'}), frozenset({'confirm'}), 'admin.aircraft'),
    'bounded_forms.admin_account_create': (_ACCOUNT_FIELDS, frozenset({'role', 'email', 'first_name', 'last_name', 'status', 'password'}), 'admin.users'),
    'bounded_forms.admin_account_edit': (_ACCOUNT_FIELDS, frozenset({'role', 'email', 'first_name', 'last_name', 'status'}), 'admin.users'),
    'bounded_forms.admin_account_delete': (frozenset({'csrf_token', 'confirm'}), frozenset({'confirm'}), 'admin.users'),
    'bounded_forms.create_booking': (
        _COMMON | {'start_time', 'duration', 'notes', 'calendar_datetime_start', 'calendar_datetime_end'},
        frozenset({'aircraft_id', 'start_time', 'duration'}),
        'booking.create_booking'),
    'bounded_forms.create_recurring': (
        _COMMON | {'day_of_week', 'start_time', 'duration_hours', 'start_date', 'end_date'},
        frozenset({'aircraft_id', 'day_of_week', 'start_time', 'duration_hours', 'start_date'}),
        'booking.recurring_bookings'),
    'bounded_forms.create_recurring_schedule': (
        _COMMON | {'day_of_week', 'start_time', 'duration_hours', 'start_date', 'end_date'},
        frozenset({'aircraft_id', 'day_of_week', 'start_time', 'duration_hours', 'start_date'}),
        'booking.recurring_bookings'),
    'bounded_forms.join_waitlist': (
        _COMMON | {'requested_date', 'duration_hours', 'time_preference'},
        frozenset({'aircraft_id', 'requested_date', 'duration_hours', 'time_preference'}),
        'booking.waitlist'),
}


class FormAdmissionError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def parse_bounded_form(raw, allowed, required, *, max_fields=MAX_FORM_FIELDS):
    """Decode one bounded wire form without evaluating application business rules."""
    if len(raw) > MAX_FORM_BYTES:
        raise FormAdmissionError(413, 'This form is too large. Shorten notes and try again.')
    count = raw.count(b'&') + 1 if raw else 0
    if count > max_fields:
        raise FormAdmissionError(413, 'This form contains too many fields. Reload the form and try again.')
    fields = {}
    for pair in raw.split(b'&') if raw else []:
        if b'=' not in pair:
            raise FormAdmissionError(400, 'The form encoding is invalid. Reload the form and try again.')
        parts = []
        for part, maximum in zip(pair.split(b'=', 1), [MAX_FORM_KEY_BYTES, MAX_FORM_VALUE_BYTES]):
            if re.search(rb'%(?![0-9a-fA-F]{2})', part):
                raise FormAdmissionError(400, 'The form encoding is invalid. Reload the form and try again.')
            decoded = unquote_to_bytes(part.replace(b'+', b' '))
            if len(decoded) > maximum:
                raise FormAdmissionError(413, 'The form contains too much text. Shorten notes and try again.')
            try:
                text = decoded.decode('utf-8', errors='strict')
            except UnicodeDecodeError:
                raise FormAdmissionError(400, 'The form encoding is invalid. Reload the form and try again.') from None
            if '\x00' in text:
                raise FormAdmissionError(400, 'The form encoding is invalid. Reload the form and try again.')
            parts.append(text)
        key, value = parts
        if not key or key in fields or key not in allowed:
            raise FormAdmissionError(400, 'The form fields are invalid. Reload the form and try again.')
        fields[key] = value
    if not required.issubset(fields):
        raise FormAdmissionError(400, 'The form is incomplete. Complete the required fields and try again.')
    return ImmutableMultiDict(fields)


def _form_admission_response(error, return_endpoint):
    accept = request.headers.get('Accept', '')
    if 'text/html' in accept.lower() and request.accept_mimetypes['text/html'] >= request.accept_mimetypes['application/json']:
        try:
            source = (Path(__file__).resolve().parent / 'templates/booking/form_refusal.html').read_text(encoding='utf-8')
            # Do not invoke Flask context processors, user loading or app filters
            # while refusing an input before authentication/form processing.
            html = Environment(autoescape=True).from_string(source).render(message=error.message, return_url=url_for(return_endpoint))
            response = make_response(html, error.status)
        except (OSError, UnicodeError, TemplateError):
            response = make_response(error.message, error.status)
            response.mimetype = 'text/plain'
    else:
        response = jsonify(status='error', message=error.message)
        response.status_code = error.status
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def bounded_form_request_admission():
    """Own only the v2 POST form inputs, before Flask-WTF accesses request.form."""
    contract = _FORM_ENDPOINTS.get(request.endpoint)
    if contract is None or request.method != 'POST':
        return None
    allowed, required, return_endpoint = contract
    try:
        if (request.mimetype != 'application/x-www-form-urlencoded'
                or request.mimetype_params.get('charset', 'utf-8').lower() != 'utf-8'
                or request.headers.get('Content-Encoding', 'identity').strip().lower() != 'identity'):
            raise FormAdmissionError(415, 'Use the standard text form. File uploads are not supported here.')
        length = request.content_length
        if length is None and not request.environ.get('wsgi.input_terminated'):
            raise FormAdmissionError(411, 'The form length could not be verified. Reload the form and try again.')
        inherited = request.max_content_length
        limit = min(inherited, MAX_FORM_BYTES) if inherited is not None else MAX_FORM_BYTES
        if length is not None and length > limit:
            raise FormAdmissionError(413, 'This form is too large. Shorten notes and try again.')
        # LimitedStream can stop silently at its ceiling. Read one witness byte
        # beyond the effective policy, including a stricter inherited limit;
        # explicitly refuse excess bytes before parsing any potentially truncated
        # form. The witness never increases the admitted request size.
        request.max_content_length = limit + 1
        raw = request.get_data(cache=True, parse_form_data=False)
        if len(raw) > limit:
            raise FormAdmissionError(413, 'This form is too large. Shorten notes and try again.')
        form = parse_bounded_form(raw, allowed, required)
        if request.endpoint == 'bounded_forms.create_booking':
            start = form['start_time']
            if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}', start):
                raise FormAdmissionError(422, 'Choose a valid calendar start time.')
            try:
                datetime.strptime(start, '%Y-%m-%dT%H:%M')
            except ValueError:
                raise FormAdmissionError(422, 'Choose a valid calendar start time.') from None

        if request.endpoint == 'bounded_forms.create_recurring_schedule':
            for name in ('start_date', 'end_date', 'start_time'):
                value = form.get(name, '')
                if name == 'end_date' and not value:
                    continue
                clock = name == 'start_time'
                pattern = r'[0-9]{2}:[0-9]{2}' if clock else r'[0-9]{4}-[0-9]{2}-[0-9]{2}'
                if not re.fullmatch(pattern, value):
                    raise FormAdmissionError(422, 'Use valid YYYY-MM-DD dates and an HH:MM weekly clock.')
                try:
                    datetime.strptime(value, '%H:%M' if clock else '%Y-%m-%d')
                except ValueError:
                    raise FormAdmissionError(422, 'Use valid YYYY-MM-DD dates and an HH:MM weekly clock.') from None

        # Both cached properties are populated before CSRF/WTForms, so neither
        # can invoke the framework's multipart or URL-encoded parser afterward.
        request.form = form
        request.files = ImmutableMultiDict()
    except RequestEntityTooLarge:
        return _form_admission_response(FormAdmissionError(413, 'This form is too large. Shorten notes and try again.'), return_endpoint)
    except BadRequest:
        return _form_admission_response(FormAdmissionError(400, 'The form body could not be read. Reload the form and try again.'), return_endpoint)
    except FormAdmissionError as error:
        return _form_admission_response(error, return_endpoint)
    return None


def bounded_form_outcome(status, message, return_endpoint=None):
    """Report a v2 outcome at the existing handler's actual decision point."""
    if request.endpoint not in _FORM_ENDPOINTS or request.method != 'POST':
        return None
    payload = dict(status='success' if status == 201 else 'error',
                   outcome='saved' if status == 201 else 'unknown' if status >= 500 else 'refused',
                   message=message[:256])
    if status == 201:
        destination = url_for(return_endpoint)
        if len(destination) > 1024:
            return bounded_form_outcome(503, 'The outcome could not be confirmed. Review your requests before trying again.')
        payload['next'] = destination
    response = jsonify(payload)
    response.status_code = status
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def booking_input_datetime(value):
    """V2 wire minutes are UTC; preserve the legacy local-input interpretation."""
    if request.endpoint == 'bounded_forms.create_booking' and isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value
