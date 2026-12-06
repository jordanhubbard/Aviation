"""School-owned v2 maintenance metadata; no fleet/dispatch/provider effects."""
from datetime import date, datetime
from decimal import Decimal
import math
import re
import unicodedata
from flask import jsonify, make_response, request, url_for
from flask_login import current_user
from sqlalchemy import literal, or_, select
from sqlalchemy.exc import IntegrityError
from app import db
from app.models import Aircraft, EquipmentStatus, MaintenanceRecord, MaintenanceType

MAX_ID = 9223372036854775807
STATUSES = ('pending', 'in_progress', 'completed', 'due')
_MISSING = object()


class MaintenanceInputError(ValueError):
    def __init__(self, status=422):
        super().__init__('Invalid maintenance record input')
        self.status = status


def _response(code, message):
    payload = dict(status='success' if code == 201 else 'error',
        outcome='saved' if code == 201 else 'unconfirmed' if code == 503 else 'refused',
        message=message)
    if code == 201:
        payload['next'] = url_for('admin.maintenance_records')
    response = make_response(jsonify(payload), code)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def _identifier(raw):
    if not isinstance(raw, str) or not re.fullmatch(r'[1-9][0-9]{0,18}', raw):
        return None
    value = int(raw)
    return value if value <= MAX_ID else None


def _hours(raw, old=_MISSING):
    # Preserve a literal imported representation without coercing or migrating it.
    if old is not _MISSING and old is not None and raw == str(old):
        return old
    raw = raw.strip()
    if raw == '':
        return None
    if len(raw) > 64 or not re.fullmatch(r'[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]{1,4})?', raw):
        raise MaintenanceInputError()
    value = float(raw)
    if not math.isfinite(value) or not 0 <= value <= 1000000000 or (value == 0 and Decimal(raw) != 0):
        raise MaintenanceInputError()
    return value


def _record_date(raw, old=None):
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', raw):
        raise MaintenanceInputError()
    try:
        value = date.fromisoformat(raw)
    except ValueError:
        raise MaintenanceInputError() from None
    if old is not None and old.date() == value:
        return old
    return datetime.combine(value, datetime.min.time())


def maintenance_form_context(record=None):
    """Pure stored presentation; never resolve providers or alter maintenance state."""
    old = record.hobbs_hours if record is not None else None
    return dict(maintenance_statuses=STATUSES,
        maintenance_date_value=record.performed_at.date().isoformat() if record is not None else '',
        maintenance_hours_value=str(old) if old is not None else '',
        maintenance_hours_outlier=old is not None and (not math.isfinite(old) or not 0 <= old <= 1000000000))


def _fields(form, target):
    aircraft_id = _identifier(form['aircraft_id'])
    type_id = _identifier(form['maintenance_type_id'])
    if aircraft_id is None or type_id is None:
        raise MaintenanceInputError()
    if db.session.get(Aircraft, aircraft_id) is None or db.session.get(MaintenanceType, type_id) is None:
        raise MaintenanceInputError()
    if target is not None and target.equipment_id is not None:
        equipment = db.session.get(EquipmentStatus, target.equipment_id)
        if equipment is None or equipment.aircraft_id != aircraft_id:
            raise MaintenanceInputError(409)
    values = dict(aircraft_id=aircraft_id, maintenance_type_id=type_id,
        performed_at=_record_date(form['performed_at'], target.performed_at if target is not None else None))
    if 'hobbs_hours' in form:
        values['hobbs_hours'] = _hours(form['hobbs_hours'], target.hobbs_hours if target is not None else _MISSING)
    elif target is None:
        values['hobbs_hours'] = None
    if 'notes' in form:
        text = form['notes']
        if len(text.encode('utf-8')) > 16384 or any(unicodedata.category(c) == 'Cc' and c not in '\t\r\n' for c in text):
            raise MaintenanceInputError()
        values['notes'] = text if text else None
    elif target is None:
        values['notes'] = None
    if 'status' in form:
        raw = form['status']
        if target is not None and raw == (target.status if target.status is not None else ''):
            values['status'] = target.status
        elif raw in STATUSES:
            values['status'] = raw
        else:
            raise MaintenanceInputError()
    elif target is None:
        values['status'] = 'completed'
    return values


def _referenced(identifier):
    for table in db.metadata.sorted_tables:
        columns = [column for column in table.columns if any(key.column.table is MaintenanceRecord.__table__ and key.column.name == 'id' for key in column.foreign_keys)]
        if columns and db.session.execute(select(literal(1)).select_from(table)
                .where(or_(*(column == identifier for column in columns))).limit(1)).first() is not None:
            return True
    return False


def maintenance_operation(operation, record_id=None):
    try:
        if not current_user.is_authenticated or not current_user.is_active:
            return _response(401, 'Sign in again before submitting. No maintenance record change was made.')
        if not current_user.is_admin:
            return _response(403, 'An active administrator account is required. No maintenance record change was made.')
        target = None
        if operation != 'create':
            identifier = _identifier(record_id)
            if identifier is None:
                return _response(404, 'The maintenance record was not found. Review the current record list.')
            target = db.session.get(MaintenanceRecord, identifier)
            if target is None:
                return _response(404, 'The maintenance record was not found. Review the current record list.')
        if operation == 'delete':
            if request.form.get('confirm') != 'delete':
                return _response(422, 'Confirm permanent maintenance record deletion before submitting.')
            if _referenced(target.id):
                return _response(409, 'This maintenance record has stored references and cannot be deleted.')
            db.session.delete(target)
        elif operation in ('create', 'edit'):
            try:
                values = _fields(request.form, target)
            except MaintenanceInputError as error:
                return _response(error.status, 'Check maintenance record fields, dates, hours, status and related aircraft/type/equipment.')
            if target is None:
                target = MaintenanceRecord(performed_by_id=current_user.id, **values)
                db.session.add(target)
            else:
                for name, value in values.items():
                    setattr(target, name, value)
        else:
            return _response(422, 'This maintenance record operation is unavailable.')
        try:
            db.session.flush()
        except IntegrityError:
            db.session.rollback()
            return _response(409, 'The maintenance record change conflicts with stored records.')
        # An exception after entering commit cannot prove that nothing persisted.
        db.session.commit()
        return _response(201, 'Maintenance record change saved. Review the current record list.')
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
        return _response(503, 'The outcome could not be confirmed. Review maintenance records before trying again.')
