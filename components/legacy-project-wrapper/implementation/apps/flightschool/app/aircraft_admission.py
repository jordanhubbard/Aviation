"""School aircraft multipart/text admission before CSRF; no app/store imports."""
from io import BytesIO
import re
from flask import request
from werkzeug.datastructures import FileStorage, ImmutableMultiDict
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge
from werkzeug.http import parse_options_header
from werkzeug.sansio.multipart import MultipartDecoder, NeedData, Preamble, Epilogue, Field, File, Data
from app.form_admission import FormAdmissionError, _form_admission_response, parse_bounded_form

MAX_MULTIPART = 6 * 1024 * 1024
MAX_IMAGE = 5 * 1024 * 1024
MAX_PARTS = 32
FIELDS = frozenset({'csrf_token', 'submit', 'registration', 'make', 'model', 'year',
    'description', 'status', 'category', 'engine_type', 'num_engines', 'ifr_equipped',
    'gps', 'autopilot', 'rate_per_hour', 'hobbs_time', 'tach_time', 'last_maintenance',
    'time_to_next_oil_change', 'time_to_next_100hr', 'date_of_next_annual', 'image_action'})
REQUIRED = frozenset({'registration', 'make', 'model', 'status', 'rate_per_hour'})
ENDPOINTS = frozenset({'bounded_forms.admin_aircraft_create', 'bounded_forms.admin_aircraft_edit'})


def _error(status=400):
    return FormAdmissionError(status, 'The aircraft form could not be verified. Review its fields and upload limits.')


def parse_aircraft_multipart(raw, boundary):
    """Stream bounded decoder events from a capped body, without native spooling."""
    if len(raw) > MAX_MULTIPART:
        raise _error(413)
    if not re.fullmatch(r"[0-9A-Za-z'()+_,./:=?-]{1,70}", boundary):
        raise _error()
    decoder = MultipartDecoder(boundary.encode('ascii'), max_form_memory_size=65536, max_parts=MAX_PARTS)
    fields, files, active, finished = {}, {}, None, False
    try:
        for offset in range(0, len(raw) + 8192, 8192):
            chunk = raw[offset:offset + 8192] if offset < len(raw) else None
            decoder.receive_data(chunk)
            while True:
                event = decoder.next_event()
                if isinstance(event, NeedData):
                    break
                if isinstance(event, Preamble):
                    if event.data.strip(b'\r\n'):
                        raise _error()
                elif isinstance(event, Epilogue):
                    if event.data.strip(b'\r\n'):
                        raise _error()
                    finished = True
                    break
                elif isinstance(event, (Field, File)):
                    if active is not None:
                        raise _error()
                    name = event.name
                    if len(name.encode('utf-8')) > 64:
                        raise _error(413)
                    if name in fields or name in files or (isinstance(event, Field) and name not in FIELDS) or (isinstance(event, File) and name != 'image'):
                        raise _error()
                    for key in event.headers.keys():
                        if key.lower() not in {'content-disposition', 'content-type'} or len(event.headers.getlist(key)) != 1:
                            raise _error()
                    if any(ord(c) < 32 for _, v in event.headers for c in v):
                        raise _error()
                    disposition, attributes = parse_options_header(event.headers.get('Content-Disposition', ''))
                    if disposition != 'form-data' or set(attributes) - {'name', 'filename'}:
                        raise _error()
                    if isinstance(event, File):
                        if len(event.filename.encode('utf-8')) > 255:
                            raise _error(413)
                    else:
                        mime, options = parse_options_header(event.headers.get('Content-Type', 'text/plain; charset=utf-8'))
                        if mime != 'text/plain' or options.get('charset', 'utf-8').lower() != 'utf-8' or set(options) - {'charset'}:
                            raise _error(415)
                    active = (event, bytearray())
                elif isinstance(event, Data):
                    if active is None:
                        raise _error()
                    part, data = active
                    maximum = MAX_IMAGE if isinstance(part, File) else 16384
                    if len(data) + len(event.data) > maximum:
                        raise _error(413)
                    data.extend(event.data)
                    if not event.more_data:
                        if isinstance(part, File):
                            files[part.name] = FileStorage(stream=BytesIO(data), filename=part.filename,
                                content_type=part.headers.get('Content-Type', 'application/octet-stream'))
                        else:
                            value = data.decode('utf-8', errors='strict')
                            if '\x00' in value:
                                raise _error()
                            fields[part.name] = value
                        active = None
                else:
                    raise _error()
            if finished:
                break
        if not finished or active is not None or not REQUIRED.issubset(fields):
            raise _error()
        return ImmutableMultiDict(fields), ImmutableMultiDict(files)
    except RequestEntityTooLarge:
        raise _error(413) from None
    except (ValueError, UnicodeError):
        raise _error() from None


def aircraft_request_admission():
    if request.endpoint not in ENDPOINTS or request.method != 'POST':
        return None
    try:
        if request.headers.get('Content-Encoding', 'identity').strip().lower() != 'identity':
            raise _error(415)
        mime, options = request.mimetype, request.mimetype_params
        if mime == 'application/x-www-form-urlencoded':
            if options.get('charset', 'utf-8').lower() != 'utf-8' or set(options) - {'charset'}:
                raise _error(415)
            cap = 65536
        elif mime == 'multipart/form-data':
            if set(options) != {'boundary'}:
                raise _error()
            cap = MAX_MULTIPART
        else:
            raise _error(415)
        length = request.content_length
        if length is None and not request.environ.get('wsgi.input_terminated'):
            raise _error(411)
        inherited = request.max_content_length
        limit = min(cap, inherited) if inherited is not None else cap
        if length is not None and length > limit:
            raise _error(413)
        request.max_content_length = limit + 1
        raw = request.get_data(cache=True, parse_form_data=False)
        if len(raw) > limit:
            raise _error(413)
        if mime == 'multipart/form-data':
            request.form, request.files = parse_aircraft_multipart(raw, options['boundary'])
        else:
            request.form = parse_bounded_form(raw, FIELDS, REQUIRED, max_fields=MAX_PARTS)
            request.files = ImmutableMultiDict()
    except FormAdmissionError as error:
        return _form_admission_response(error, 'admin.aircraft')
    except RequestEntityTooLarge:
        return _form_admission_response(_error(413), 'admin.aircraft')
    except BadRequest:
        return _form_admission_response(_error(), 'admin.aircraft')
    return None
