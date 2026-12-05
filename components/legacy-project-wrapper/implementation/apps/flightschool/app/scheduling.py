"""School-private conditional recurring-record operations; no booking expansion."""
from datetime import datetime, time
import hashlib
import json
import math
import re
from flask import current_app, jsonify, request, render_template, make_response
from flask_login import current_user
from sqlalchemy import delete, exists, select, update, func
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge
from app import db
from app.request_contracts import RECURRING_MAX_JSON_BODY
from app.models import Aircraft, Booking, RecurringBooking, User

_COLUMNS = ('id', 'student_id', 'instructor_id', 'aircraft_id', 'day_of_week',
            'start_time', 'duration_hours', 'start_date', 'end_date', 'status', 'created_at')
_FIELDS = {'aircraft_id', 'instructor_id', 'day_of_week', 'start_time',
           'duration_hours', 'start_date', 'end_date'}
_STATUSES = {'active', 'inactive', 'completed'}

class RecurringError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message



def _available_aircraft(*, by_registration=False):
    """Apply the owning current policy without forecasting dispatch availability."""
    query = Aircraft.query.filter_by(status='available')
    if by_registration:
        query = query.order_by(Aircraft.registration)
    return [aircraft for aircraft in query.all() if aircraft.is_available]


def _bookable_aircraft(aircraft_id, *, require_available=True):
    query = Aircraft.query.filter_by(id=aircraft_id).populate_existing()
    if require_available:
        query = query.filter_by(status='available')
    aircraft = query.first()
    return aircraft if aircraft is not None and (not require_available or aircraft.is_available) else None


def _recurring_rollback():
    try:
        db.session.rollback()
        return True
    except (SQLAlchemyError, RuntimeError):
        return False


def _recurring_reply(payload, status=200, revision=None):
    response = jsonify(payload)
    if len(response.get_data()) > 8192:
        response = jsonify(status='error', message='The schedule response is unavailable.')
        status = 503
    response.status_code = status
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    if revision is not None and status == 200:
        response.set_etag(revision)
    return response


def _recurring_id(value):
    if not re.fullmatch(r'[1-9][0-9]{0,18}', value) or int(value) > 9223372036854775807:
        raise RecurringError(400, 'Invalid recurring schedule ID.')
    return int(value)


def _recurring_values(row):
    return {name: getattr(row, name) for name in _COLUMNS}


def _recurring_wire(values):
    def identity(value):
        return type(value) is int and 0 < value <= 9223372036854775807
    if (not identity(values['id']) or not identity(values['student_id'])
            or not identity(values['aircraft_id'])
            or (values['instructor_id'] is not None and not identity(values['instructor_id']))
            or type(values['day_of_week']) is not int or not 0 <= values['day_of_week'] <= 6
            or values['status'] not in _STATUSES
            or type(values['duration_hours']) not in (int, float)
            or not math.isfinite(values['duration_hours']) or not 0.5 <= values['duration_hours'] <= 8):
        raise RecurringError(409, 'This stored schedule cannot be edited safely.')
    clock = values['start_time']
    if not isinstance(clock, time) or clock.tzinfo is not None or clock.second or clock.microsecond:
        raise RecurringError(409, 'This stored schedule uses an unsupported time format.')
    for name in ['start_date', 'end_date']:
        value = values[name]
        if value is None and name == 'end_date':
            continue
        if not isinstance(value, datetime) or value.tzinfo is not None or value.time() != time(0):
            raise RecurringError(409, 'This stored schedule uses an unsupported date format.')
    if values['end_date'] and values['end_date'] < values['start_date']:
        raise RecurringError(409, 'This stored schedule has an invalid date range.')
    result = {name: values[name] for name in ['id', 'student_id', 'instructor_id', 'aircraft_id', 'day_of_week', 'duration_hours', 'status']}
    for name in ['id', 'student_id', 'instructor_id', 'aircraft_id']:
        result[name] = str(result[name]) if result[name] is not None else None
    result.update(start_time=clock.strftime('%H:%M'), start_date=values['start_date'].date().isoformat(),
                  end_date=values['end_date'].date().isoformat() if values['end_date'] else None)
    if values['created_at'] is not None and not isinstance(values['created_at'], datetime):
        raise RecurringError(409, 'This stored schedule has unsupported creation metadata.')
    result['created_at'] = values['created_at'].isoformat() if values['created_at'] else None
    # All actual columns participate, including immutable identity/creation values.
    canonical = {name: value.isoformat() if hasattr(value, 'isoformat') else value for name, value in values.items()}
    revision = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')).hexdigest()
    return result, revision


def _recurring_body(limit):
    if request.content_length is not None and request.content_length > limit:
        raise RecurringError(413 if limit else 400, 'The schedule request body is too large.' if limit else 'DELETE does not accept a request body.')
    chunks, size = [], 0
    try:
        while size <= limit:
            chunk = request.stream.read(limit + 1 - size)
            if not chunk:
                break
            chunks.append(chunk)
            size += len(chunk)
            if size > limit:
                raise RecurringError(413 if limit else 400, 'The schedule request body is too large.' if limit else 'DELETE does not accept a request body.')
    except RequestEntityTooLarge:
        raise RecurringError(413, 'The schedule request body is too large.') from None
    except BadRequest:
        raise RecurringError(400, 'The schedule request body could not be read.') from None
    return b''.join(chunks)


def _recurring_payload(old, admin):
    if request.mimetype != 'application/json':
        raise RecurringError(415, 'Send the schedule as application/json.')
    raw = _recurring_body(RECURRING_MAX_JSON_BODY)
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('duplicate')
            result[key] = value
        return result
    def constant(value):
        raise ValueError('nonfinite')
    try:
        value = json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise RecurringError(400, 'Invalid schedule JSON.') from None
    fields = _FIELDS | ({'status'} if admin else set())
    if not isinstance(value, dict) or set(value) != fields:
        raise RecurringError(422, 'Supply exactly the permitted schedule fields.')
    for name in ['aircraft_id', 'instructor_id']:
        item = value[name]
        if item is None and name == 'instructor_id':
            continue
        if type(item) is int and 0 < item <= 9007199254740991:
            continue
        if isinstance(item, str):
            try:
                value[name] = _recurring_id(item)
                continue
            except RecurringError:
                pass
        raise RecurringError(422, 'Use canonical resource ID strings or safe positive integers.')
    if type(value['day_of_week']) is not int or not 0 <= value['day_of_week'] <= 6:
        raise RecurringError(422, 'Choose a weekday from Monday through Sunday.')
    duration = value['duration_hours']
    if type(duration) not in (int, float) or not math.isfinite(duration) or not 0.5 <= duration <= 8:
        raise RecurringError(422, 'Duration must be finite and between 0.5 and 8 hours.')
    value['duration_hours'] = float(duration)
    try:
        if not isinstance(value['start_time'], str) or not re.fullmatch(r'[0-9]{2}:[0-9]{2}', value['start_time']):
            raise ValueError('clock')
        value['start_time'] = datetime.strptime(value['start_time'], '%H:%M').time()
        for name in ['start_date', 'end_date']:
            item = value[name]
            if item is None and name == 'end_date':
                continue
            if not isinstance(item, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', item):
                raise ValueError('date')
            value[name] = datetime.strptime(item, '%Y-%m-%d')
    except (ValueError, TypeError):
        raise RecurringError(422, 'Use a valid HH:MM clock and YYYY-MM-DD dates.') from None
    if value['start_date'] != old['start_date'] and value['start_date'].date() < datetime.now().date():
        raise RecurringError(422, 'A changed start date cannot be in the past.')
    if value['end_date'] and value['end_date'] < value['start_date']:
        raise RecurringError(422, 'The end date cannot precede the start date.')
    if admin:
        if not isinstance(value['status'], str) or value['status'] not in _STATUSES:
            raise RecurringError(422, 'Choose active, inactive or completed status.')
    else:
        value['status'] = old['status']
    return value


def _recurring_resources(values, old):
    aircraft = _bookable_aircraft(values['aircraft_id'], require_available=values['status'] == 'active')
    if aircraft is None:
        raise RecurringError(422, 'The selected aircraft is currently unavailable.')
    ident = values['instructor_id']
    if ident is not None:
        instructor = db.session.query(User.id, User.is_instructor, User.status).filter(User.id == ident).first()
        if instructor is None or ((values['status'] == 'active' or ident != old['instructor_id'])
                                  and (not instructor.is_instructor or instructor.status != 'active')):
            raise RecurringError(422, 'The selected instructor is currently unavailable.')


def recurring_operation(recurring_id, *, admin=False):
    """Route-owned authority only; the HTTP payload cannot choose admin mode."""
    try:
        ident = _recurring_id(recurring_id)
        query = RecurringBooking.query.populate_existing().filter(RecurringBooking.id == ident)
        if not admin:
            query = query.filter(RecurringBooking.student_id == current_user.id)
        row = query.first()
        if row is None:
            raise RecurringError(404, 'Recurring schedule not found.')
        old = _recurring_values(row)
        state, revision = _recurring_wire(old)
        if request.method in {'GET', 'HEAD'}:
            return _recurring_reply(dict(status='success', booking=state, revision=revision), revision=revision)
        match = request.headers.get('If-Match')
        if match is None:
            raise RecurringError(428, 'Read the schedule before changing it.')
        if not re.fullmatch(r'"[a-f0-9]{64}"', match):
            raise RecurringError(400, 'Supply one exact schedule revision.')
        if match != '"' + revision + '"':
            raise RecurringError(412, 'The schedule changed. Read it again before retrying.')
        condition = [getattr(RecurringBooking, name).is_(None) if value is None
                     else getattr(RecurringBooking, name) == value for name, value in old.items()]
        if not admin:
            condition.append(RecurringBooking.student_id == current_user.id)
        if request.method == 'DELETE':
            _recurring_body(0)
            linked = exists(select(Booking.id).where(Booking.recurring_booking_id == RecurringBooking.id))
            statement = delete(RecurringBooking).where(*condition, ~linked)
            payload = dict(status='success', message='Recurring schedule deleted.')
            next_revision = None
        else:
            values = _recurring_payload(old, admin)
            _recurring_resources(values, old)
            next_state, next_revision = _recurring_wire({**old, **values})
            payload = dict(status='success', booking=next_state, revision=next_revision)
            statement = update(RecurringBooking).where(*condition).values(**values)
        result = db.session.execute(statement.execution_options(synchronize_session=False))
        if result.rowcount != 1:
            if not _recurring_rollback():
                raise RecurringError(503, 'The schedule operation is unavailable. Read it again before retrying.')
            if request.method == 'DELETE' and db.session.query(Booking.id).filter(Booking.recurring_booking_id == ident).first():
                raise RecurringError(409, 'This schedule has linked bookings and cannot be deleted.')
            raise RecurringError(412, 'The schedule changed. Read it again before retrying.')
        db.session.commit()
        return _recurring_reply(payload, revision=next_revision)
    except RecurringError as error:
        if not _recurring_rollback():
            return _recurring_reply(dict(status='error', message='The schedule operation is unavailable. Read it again before retrying.'), 503)
        return _recurring_reply(dict(status='error', message=error.message), error.status)
    except (SQLAlchemyError, ValueError, TypeError, OverflowError, RuntimeError):
        _recurring_rollback()
        return _recurring_reply(dict(status='error', message='The schedule operation is unavailable. Read it again before retrying.'), 503)


def recurring_page(*, admin=False):
    """Read one visible record page; selectors retain their existing admission policy."""
    cursors = request.args.getlist('before')
    try:
        before = _recurring_id(cursors[0]) if len(cursors) == 1 else None
        if len(cursors) > 1:
            raise RecurringError(400, 'Invalid recurring schedule cursor.')
        query = RecurringBooking.query.order_by(RecurringBooking.id.desc())
        if not admin:
            query = query.filter(RecurringBooking.student_id == current_user.id)
        if before is not None:
            query = query.filter(RecurringBooking.id < before)
        rows = query.limit(51).all()
        visible = rows[:50]
        identifiers = {value for row in visible for value in [row.student_id, row.instructor_id] if value is not None}
        people = {row.id: ' '.join(value for value in [row.first_name, row.last_name] if value) or 'Unknown user'
                  for row in db.session.query(User.id, func.substr(User.first_name, 1, 64).label('first_name'),
                                              func.substr(User.last_name, 1, 64).label('last_name')).filter(User.id.in_(identifiers)).all()}
        aircraft_ids = {row.aircraft_id for row in visible}
        planes = {row.id: row.registration or 'Unknown aircraft' for row in db.session.query(
            Aircraft.id, func.substr(Aircraft.registration, 1, 20).label('registration')).filter(Aircraft.id.in_(aircraft_ids)).all()}
        days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
        records = []
        for row in visible:
            try:
                state, _ = _recurring_wire(_recurring_values(row))
                editable = True
            except RecurringError:
                editable = False
            records.append(dict(id=str(row.id), student=people.get(row.student_id, 'Unknown user'),
                                instructor=people.get(row.instructor_id, 'No instructor') if row.instructor_id else 'No instructor',
                                aircraft=planes.get(row.aircraft_id, 'Unknown aircraft'),
                                day=days[row.day_of_week] if type(row.day_of_week) is int and 0 <= row.day_of_week <= 6 else 'Unknown weekday',
                                clock=row.start_time.strftime('%H:%M') if editable and row.start_time else row.start_time.isoformat() if row.start_time else 'Unknown time',
                                duration=str(row.duration_hours) if editable else 'Unavailable',
                                start_date=row.start_date.date().isoformat() if row.start_date else 'Unknown date',
                                end_date=row.end_date.date().isoformat() if row.end_date else 'Ongoing',
                                status=row.status[:20] if isinstance(row.status, str) else 'Unknown', editable=editable))
        instructors = [dict(id=str(row.id), label=' '.join(value for value in [row.first_name, row.last_name] if value) or 'Unknown instructor')
                       for row in db.session.query(User.id, func.substr(User.first_name, 1, 64).label('first_name'),
                                                   func.substr(User.last_name, 1, 64).label('last_name')).filter(User.is_instructor.is_(True), User.status == 'active').all()]
        aircraft = [dict(id=str(row.id), label=(row.registration or 'Unknown aircraft')[:20]) for row in _available_aircraft(by_registration=True)]
        body = render_template('admin/recurring_bookings.html' if admin else 'booking/recurring_bookings.html',
                               records=records, aircraft_choices=aircraft, instructor_choices=instructors,
                               recurring_admin=admin, weekdays=days,
                               next_before=str(visible[-1].id) if len(rows) > 50 else None)
        status = 200
        if len(body.encode('utf-8')) > 131072:
            body, status = 'Recurring schedules are unavailable.', 503
    except RecurringError as error:
        body, status = error.message, error.status
    except (SQLAlchemyError, ValueError, TypeError, OverflowError, RuntimeError):
        _recurring_rollback()
        body, status = 'Recurring schedules are unavailable.', 503
    response = make_response(body, status)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response
