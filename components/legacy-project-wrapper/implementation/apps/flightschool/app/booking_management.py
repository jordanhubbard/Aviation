"""School administrator booking metadata; no calendar or flight-history effects."""
from datetime import datetime, timedelta, timezone
import re
from flask import jsonify, make_response, render_template, request, url_for
from flask_login import current_user
from sqlalchemy import literal, or_, select
from sqlalchemy.exc import IntegrityError
from app import db
from app.models import Aircraft, Booking, User
from app.scheduling import _bookable_aircraft

MAX_ID = 9223372036854775807
EDIT_STATUSES = frozenset({'pending', 'confirmed', 'cancelled'})
OCCUPYING = frozenset({'confirmed', 'in_progress'})
LIVE = OCCUPYING | {'pending'}
FLIGHT_HISTORY = frozenset({'in_progress', 'completed'})
SLOT_FIELDS = ('student_id', 'instructor_id', 'aircraft_id', 'start_time', 'end_time')
OWNED_FIELDS = SLOT_FIELDS + ('status', 'notes')
_MISSING = object()


class BookingInputError(ValueError):
    def __init__(self, status=422, message='Check booking fields, UTC times and eligible resources.'):
        super().__init__('Invalid administrator booking input')
        self.status, self.message = status, message


def _response(code, message):
    payload = dict(status='success' if code == 201 else 'error',
                   outcome='saved' if code == 201 else 'unconfirmed' if code == 503 else 'refused',
                   message=message)
    if code == 201:
        payload['next'] = url_for('admin.bookings')
    response = make_response(jsonify(payload), code)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def _identifier(raw):
    if not isinstance(raw, str) or not re.fullmatch(r'[1-9][0-9]{0,18}', raw):
        return None
    value = int(raw)
    return value if value <= MAX_ID else None


def _utc(value):
    if not isinstance(value, datetime):
        raise BookingInputError()
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo else value


def _valid_interval(start, end):
    delta = _utc(end) - _utc(start)
    micros = (delta.days * 86400 + delta.seconds) * 1000000 + delta.microseconds
    return 1800000000 <= micros <= 28800000000 and micros % 900000000 == 0


def _interval(form, target):
    action = form.get('schedule_action', 'keep' if target is not None else '')
    if action == 'keep' and target is not None:
        if form.get('start_time', '') or form.get('duration', ''):
            raise BookingInputError(message='Choose replace interval before entering a replacement start or duration.')
        return target.start_time, target.end_time
    raw, duration = form.get('start_time', ''), form.get('duration', '')
    if (action != 'replace' or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}', raw)
            or not re.fullmatch(r'[0-9]{1,3}', duration)):
        raise BookingInputError(message='Choose a valid UTC start and a 30–480 minute duration in 15-minute steps.')
    minutes = int(duration)
    if not 30 <= minutes <= 480 or minutes % 15:
        raise BookingInputError(message='Choose a 30–480 minute duration in 15-minute steps.')
    try:
        start = datetime.strptime(raw, '%Y-%m-%dT%H:%M')
        return start, start + timedelta(minutes=minutes)
    except (ValueError, OverflowError):
        raise BookingInputError(message='Choose a valid UTC interval within years 0001–9999.') from None


def _eligible_user(user, field):
    if user is None or user.status != 'active':
        return False
    if field == 'student_id':
        return user.is_admin is False and user.is_instructor is False
    return user.is_instructor is True


def _resource(form, field, target):
    old = getattr(target, field) if target is not None else _MISSING
    raw = form.get(field, _MISSING)
    if target is not None and (raw is _MISSING or raw == 'keep'):
        return old
    if field == 'instructor_id' and (raw is _MISSING or raw == ''):
        return None
    identifier = _identifier(raw)
    if identifier is None:
        raise BookingInputError()
    if old is not _MISSING and identifier == old:
        return old
    if field == 'aircraft_id':
        if db.session.get(Aircraft, identifier) is None:
            raise BookingInputError()
    elif not _eligible_user(db.session.get(User, identifier), field):
        raise BookingInputError(message='Choose an active student or instructor with the required role.')
    return identifier


def _fields(form, target):
    values = {field: _resource(form, field, target)
              for field in ('student_id', 'instructor_id', 'aircraft_id')}
    values['start_time'], values['end_time'] = _interval(form, target)
    status = form.get('status', 'keep' if target is not None else 'confirmed')
    if target is not None and status == 'keep':
        values['status'] = target.status
    elif status in EDIT_STATUSES and (target is not None or status == 'confirmed'):
        values['status'] = status
    else:
        raise BookingInputError(message='Choose a supported booking status or keep its stored status.')
    notes_action = form.get('notes_action', 'keep' if target is not None and 'notes' not in form else 'replace')
    if notes_action == 'keep' and target is not None:
        if form.get('notes', ''):
            raise BookingInputError(message='Choose replace notes before entering replacement text.')
        values['notes'] = target.notes
    elif notes_action == 'replace':
        notes = form.get('notes', '')
        if not isinstance(notes, str) or len(notes.encode('utf-8')) > 16384 or any(
                (ord(c) < 32 and c not in '\t\r\n') or ord(c) == 127 for c in notes):
            raise BookingInputError(message='Use notes up to 16 KiB without control characters.')
        values['notes'] = notes
    else:
        raise BookingInputError(message='Choose keep stored notes or replace notes.')
    return values


def _referenced(identifier):
    for table in db.metadata.sorted_tables:
        columns = [column for column in table.columns if any(
            key.column.table is Booking.__table__ and key.column.name == 'id'
            for key in column.foreign_keys)]
        if columns and db.session.execute(select(literal(1)).select_from(table)
                .where(or_(*(column == identifier for column in columns))).limit(1)).first() is not None:
            return True
    return False


def _admit_reservation(values, target):
    slot_changed = target is None or any(values[field] != getattr(target, field) for field in SLOT_FIELDS)
    old_status = target.status if target is not None else None
    new_occupancy = values['status'] in OCCUPYING and old_status not in OCCUPYING
    needs_check = values['status'] in LIVE and (slot_changed or old_status not in LIVE or new_occupancy)
    if not needs_check:
        return
    if not _valid_interval(values['start_time'], values['end_time']):
        raise BookingInputError(message='Replace the stored interval before admitting a new reservation.')
    for field in ('student_id', 'instructor_id'):
        identifier = values[field]
        if field == 'instructor_id' and identifier is None:
            continue
        if not _eligible_user(db.session.get(User, identifier, populate_existing=True), field):
            raise BookingInputError(message='Choose currently active users with the required booking roles.')
    if _bookable_aircraft(values['aircraft_id']) is None:
        raise BookingInputError(message='This aircraft is currently unavailable. No administrator override is available.')
    if values['status'] not in OCCUPYING:
        return
    people = {values['student_id']}
    if values['instructor_id'] is not None:
        people.add(values['instructor_id'])
    query = db.session.query(Booking.id).filter(
        Booking.status.in_(OCCUPYING), Booking.start_time < _utc(values['end_time']),
        Booking.end_time > _utc(values['start_time']),
        or_(Booking.aircraft_id == values['aircraft_id'],
            Booking.student_id.in_(people), Booking.instructor_id.in_(people)))
    if target is not None:
        query = query.filter(Booking.id != target.id)
    if query.first() is not None:
        raise BookingInputError(409, 'An aircraft, student or instructor already has an overlapping reservation.')


def booking_operation(operation, booking_id=None):
    try:
        if not current_user.is_authenticated or not current_user.is_active:
            return _response(401, 'Sign in again before submitting. No booking change was made.')
        if not current_user.is_admin:
            return _response(403, 'An active administrator account is required. No booking change was made.')
        if operation not in {'create', 'edit', 'delete'}:
            raise BookingInputError()
        target = None
        if operation != 'create':
            identifier = _identifier(booking_id)
            if identifier is None:
                return _response(404, 'The booking was not found. Review the current booking list.')
            target = db.session.get(Booking, identifier)
            if target is None:
                return _response(404, 'The booking was not found. Review the current booking list.')
        if operation == 'delete':
            if request.form.get('confirm') != 'delete':
                raise BookingInputError(message='Confirm permanent booking deletion before submitting.')
            if target.status in FLIGHT_HISTORY or _referenced(target.id):
                raise BookingInputError(409, 'This booking has protected flight status or stored history and cannot be deleted here.')
            db.session.delete(target)
        else:
            values = _fields(request.form, target)
            changed = target is not None and any(values[field] != getattr(target, field)
                for field in SLOT_FIELDS + ('status',))
            if changed and (target.status in FLIGHT_HISTORY or _referenced(target.id)):
                raise BookingInputError(409, 'Stored flight/history bookings allow notes-only changes here.')
            _admit_reservation(values, target)
            if target is None:
                target = Booking(**values)
                db.session.add(target)
            else:
                for field, value in values.items():
                    setattr(target, field, value)
        try:
            db.session.flush()
        except IntegrityError:
            db.session.rollback()
            return _response(409, 'The booking change conflicts with stored records.')
        db.session.commit()
        return _response(201, 'Booking change saved. Review the current booking list.')
    except BookingInputError as error:
        return _response(error.status, error.message)
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
        return _response(503, 'The outcome could not be confirmed. Review bookings before trying again.')


def _stamp(value):
    return _utc(value).isoformat(timespec='microseconds') + 'Z' if isinstance(value, datetime) else 'Not recorded'


def _person(user, identifier):
    return f'{user.first_name} {user.last_name} (ID {identifier})' if user is not None else f'Missing user (ID {identifier})' if identifier is not None else 'Not assigned'


def _aircraft(aircraft, identifier):
    return f'{aircraft.registration} ({aircraft.make} {aircraft.model}; ID {identifier})' if aircraft is not None else f'Missing aircraft (ID {identifier})'


def _row(booking):
    return dict(id=str(booking.id), actionable=_identifier(str(booking.id)) is not None,
        student=_person(booking.student, booking.student_id),
        instructor=_person(booking.instructor, booking.instructor_id),
        aircraft=_aircraft(booking.aircraft, booking.aircraft_id),
        start=_stamp(booking.start_time), end=_stamp(booking.end_time),
        status=booking.status if booking.status is not None else 'Not recorded')


def booking_page(page, booking_id=None):
    """Read stored admin metadata under the native route's login/role decorators."""
    try:
        context = dict(page=page)
        if page in {'list', 'schedule'}:
            query = Booking.query
            if page == 'schedule':
                start = datetime.now(timezone.utc).replace(tzinfo=None)
                end = start + timedelta(days=30)
                query = query.filter(Booking.start_time < end, Booking.end_time > start)
                query = query.order_by(Booking.start_time, Booking.id)
                context.update(window_start=_stamp(start), window_end=_stamp(end))
            else:
                query = query.order_by(Booking.start_time.desc(), Booking.id.desc())
            context['booking_rows'] = [_row(row) for row in query.all()]
            template = 'admin/bookings.html' if page == 'list' else 'admin/schedule.html'
        elif page in {'create', 'edit'}:
            target = None
            if page == 'edit':
                identifier = _identifier(str(booking_id))
                target = db.session.get(Booking, identifier) if identifier is not None else None
                if target is None:
                    response = make_response('The booking was not found. Review the booking list.', 404)
                    response.mimetype = 'text/plain'
                    response.headers['Cache-Control'] = 'no-store'
                    response.headers['X-Content-Type-Options'] = 'nosniff'
                    return response
            context.update(booking=target, stored=_row(target) if target is not None else None,
                students=User.query.filter_by(status='active', is_admin=False, is_instructor=False).order_by(User.id).all(),
                instructors=User.query.filter_by(status='active', is_instructor=True).order_by(User.id).all(),
                aircraft_list=Aircraft.query.order_by(Aircraft.id).all())
            template = 'admin/booking_form.html'
        else:
            raise BookingInputError()
        response = make_response(render_template(template, **context))
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
        response = make_response('Booking records are unavailable. Try the booking list again later.', 503)
        response.mimetype = 'text/plain'
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response
