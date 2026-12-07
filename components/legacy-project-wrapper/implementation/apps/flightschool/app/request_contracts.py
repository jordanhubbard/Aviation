"""Data-free admission before Flask-WTF can parse recurring mutation bodies."""
from flask import jsonify, request
RECURRING_MAX_JSON_BODY = 8192
_RECURRING_RECORD_ENDPOINTS = frozenset({'booking.recurring_booking_record', 'admin.recurring_booking_record'})

def _recurring_admission_error(status, message):
    response = jsonify(status='error', message=message)
    response.status_code = status
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def recurring_request_admission():
    if request.endpoint not in _RECURRING_RECORD_ENDPOINTS or request.method not in {'PUT', 'DELETE'}:
        return None
    length = request.content_length
    if request.method == 'PUT':
        if request.mimetype != 'application/json':
            return _recurring_admission_error(415, 'Send the schedule as application/json.')
        if length is not None and length > RECURRING_MAX_JSON_BODY:
            return _recurring_admission_error(413, 'The schedule request body is too large.')
        # One byte is a rejection witness, never an admitted JSON byte. This
        # also preserves the exact8192-byte unknown-length EOF boundary.
        ceiling = RECURRING_MAX_JSON_BODY + 1
    else:
        if ((length is not None and length > 0)
                or request.mimetype in {'application/x-www-form-urlencoded', 'multipart/form-data'}):
            return _recurring_admission_error(400, 'DELETE does not accept a request body.')
        ceiling = 1
    inherited = request.max_content_length
    request.max_content_length = min(inherited, ceiling) if inherited is not None else ceiling
    return None
