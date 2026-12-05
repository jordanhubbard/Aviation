"""School-private bounded projections with trusted owner/admin scope."""
from datetime import datetime, timedelta
import math
import re
from flask import request
from sqlalchemy import Text, Float, BigInteger, cast, case, func
from app import db
from app.models import FlightLog, User, Aircraft
from app.flight_log_numbers import HOUR_FIELDS, COUNT_FIELDS

MAX_ID = 9223372036854775807
TEXT_LIMITS = dict(departure_airport=10, arrival_airport=10, alternate_airport=10,
                   remarks=4096, weather_conditions=50, flight_conditions=50, approach_types=1024)


def flight_log_id(value):
    if not isinstance(value, str) or not re.fullmatch(r'[1-9][0-9]{0,18}', value) or int(value) > MAX_ID:
        raise ValueError('Invalid flight-log ID')
    return int(value)


def flight_log_scope(owner_id, *, admin=False):
    # Only protected in-process callers choose this argument, never request input.
    if admin is True and owner_id is None:
        return []
    if admin is not False or type(owner_id) is not int or not 0 < owner_id <= MAX_ID:
        raise ValueError('Invalid private flight-log scope')
    return [FlightLog.user_id == owner_id]


def flight_log_filters(*, owner_id, admin=False, detail=False, export=False):
    allowed = {'before'} if admin else {'before', 'date_from', 'date_to', 'id_from', 'id_to'}
    if export:
        allowed.add('format')
    if detail:
        allowed.discard('before')
    # Unrecognized parameters have no authority, but duplicate recognized values fail.
    selected = {}
    for name in allowed:
        values = request.args.getlist(name)
        if len(values) > 1 or (values and len(values[0]) > 64):
            raise ValueError('Invalid flight-log filter')
        if values:
            selected[name] = values[0]
    predicates = flight_log_scope(owner_id, admin=admin)
    filters = {}
    for name in ['id_from', 'id_to']:
        if selected.get(name):
            filters[name] = str(flight_log_id(selected[name]))
    if filters.get('id_from') and filters.get('id_to') and int(filters['id_from']) > int(filters['id_to']):
        raise ValueError('Inverted ID range')
    if 'id_from' in filters: predicates.append(FlightLog.id >= int(filters['id_from']))
    if 'id_to' in filters: predicates.append(FlightLog.id <= int(filters['id_to']))
    dates = {}
    for name in ['date_from', 'date_to']:
        value = selected.get(name)
        if value:
            if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
                raise ValueError('Invalid date range')
            parsed = datetime.strptime(value, '%Y-%m-%d')
            if parsed.date().isoformat() != value:
                raise ValueError('Invalid date range')
            dates[name] = parsed
            filters[name] = value
    if dates.get('date_from') and dates.get('date_to') and dates['date_from'] > dates['date_to']:
        raise ValueError('Inverted date range')
    if 'date_from' in dates: predicates.append(FlightLog.flight_date >= dates['date_from'])
    if 'date_to' in dates:
        # Exclusive next-day boundary, including the maximum supported calendar date.
        if dates['date_to'].year == 9999 and dates['date_to'].month == 12 and dates['date_to'].day == 31:
            predicates.append(FlightLog.flight_date <= datetime.max)
        else:
            predicates.append(FlightLog.flight_date < dates['date_to'] + timedelta(days=1))
    before = flight_log_id(selected['before']) if 'before' in selected else None
    return predicates, filters, before


def flight_log_query(predicates, *, detail=False):
    """SQL-bounded display projections; no credentials or lazy relationships."""
    text_limits = dict(route=200 if detail else 120)
    if detail: text_limits.update(TEXT_LIMITS)
    def bounded(column, limit):
        value = func.substr(cast(column, Text), 1, limit + 1)
        if db.engine.dialect.name == 'sqlite':
            # SQLite text substr stops at NUL. Retain a bounded refusal witness,
            # rather than presenting the prefix as the whole stored label.
            value = case((func.instr(cast(column, Text), '\x00') > 0, '\x00'), else_=value)
        return value
    columns = [FlightLog.id, case((FlightLog.booking_id.is_(None), None), (FlightLog.booking_id == cast(FlightLog.booking_id, BigInteger), bounded(FlightLog.booking_id, 32)), else_='Unavailable').label('booking_id'),
               bounded(FlightLog.flight_date, 64).label('stored_date')]
    columns.extend(bounded(getattr(FlightLog, name), limit).label(name) for name, limit in text_limits.items())
    for name, column, limit in [('first_name', User.first_name, 64), ('last_name', User.last_name, 64),
                                ('registration', Aircraft.registration, 20), ('make', Aircraft.make, 100), ('model', Aircraft.model, 100)]:
        columns.append(bounded(column, limit).label(name))
    if detail:
        for name, _ in HOUR_FIELDS + COUNT_FIELDS:
            column = getattr(FlightLog, name)
            columns.append(case((column.is_(None), None),
                (column == cast(column, BigInteger if name in {field for field, _ in COUNT_FIELDS} else Float), bounded(column, 64)), else_='Unavailable').label(name))
    return (db.session.query(*columns).select_from(FlightLog)
            .outerjoin(User, FlightLog.user_id == User.id)
            .outerjoin(Aircraft, FlightLog.aircraft_id == Aircraft.id).filter(*predicates))


def flight_log_record(row, detail=False):
    values = row._mapping
    if type(values['id']) is not int or not 0 < values['id'] <= MAX_ID:
        raise ValueError('Unsupported stored flight-log ID')
    if any(isinstance(value, str) and '\x00' in value for value in values.values()):
        raise ValueError('Unsupported stored flight-log text')
    def bounded(name, limit):
        value = values[name]
        return {'value': value[:limit] if value else 'Unknown',
                'limited': bool(value and len(value) > limit)}
    def name_label(names, limits, fallback):
        selected = [bounded(name, limit) for name, limit in zip(names, limits)]
        present = [item['value'] for name, item in zip(names, selected) if values[name]]
        return {'value': ' '.join(present) if present else fallback,
                'limited': any(item['limited'] for item in selected)}
    def number(name, integer=False):
        value = values[name]
        if value is None:
            return 'Unknown'
        if integer:
            return value if re.fullmatch(r'(0|[1-9][0-9]{0,18})', value) and int(value) <= 9223372036854775807 else 'Unavailable'
        try:
            numeric = float(value)
            return value if len(value) <= 64 and math.isfinite(numeric) and numeric >= 0 else 'Unavailable'
        except (ValueError, OverflowError):
            return 'Unavailable'
    raw_date = values['stored_date']
    if raw_date is not None and len(raw_date) > 64:
        raise ValueError('Stored date exceeds viewer capability')
    stored_date = datetime.fromisoformat(raw_date) if raw_date else None
    result = dict(id=values['id'], booking_id=number('booking_id', True),
                  date=stored_date.strftime('%Y-%m-%d') if stored_date else 'Unknown',
                  stored_date=stored_date.isoformat(sep=' ') if stored_date else 'Unknown',
                  route=bounded('route', 200 if detail else 120),
                  pilot=name_label(['first_name', 'last_name'], [64, 64], 'Unknown pilot'),
                  aircraft=name_label(['registration', 'make', 'model'], [20, 100, 100], 'Unknown aircraft'))
    if detail:
        fields = []
        for name, label, limit in [('departure_airport', 'Departure', 10),
                                   ('arrival_airport', 'Arrival', 10),
                                   ('alternate_airport', 'Alternate', 10),
                                   ('remarks', 'Remarks', 4096),
                                   ('weather_conditions', 'Weather conditions', 50),
                                   ('flight_conditions', 'Flight conditions', 50),
                                   ('approach_types', 'Stored approach types', 1024)]:
            fields.append(dict(label=label, **bounded(name, limit)))
        for name, label in [('ground_instruction', 'Ground instruction hours'),
                            ('dual_received', 'Dual received hours'), ('pic_time', 'PIC hours'),
                            ('sic_time', 'SIC hours'), ('cross_country', 'Cross-country hours'),
                            ('night', 'Night hours'), ('actual_instrument', 'Actual instrument hours'),
                            ('simulated_instrument', 'Simulated instrument hours'),
                            ('hood_time', 'Hood hours'), ('landings_day', 'Day landings'),
                            ('landings_night', 'Night landings'), ('approaches', 'Approaches'),
                            ('holds', 'Holds')]:
            fields.append(dict(label=label, value=number(name, name in {'landings_day', 'landings_night', 'approaches', 'holds'}), limited=False))
        result['fields'] = fields
    return result
