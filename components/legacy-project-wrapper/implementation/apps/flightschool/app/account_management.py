"""School-owned v2 administrator account mutations; no normal startup or providers."""
import unicodedata
from types import SimpleNamespace
from wtforms.validators import Email, ValidationError
from flask import jsonify, make_response, request, url_for
from flask_login import current_user
from sqlalchemy import literal, or_, select
from sqlalchemy.exc import IntegrityError
from werkzeug.security import generate_password_hash
from app import db
from app.models import User

_ROLES = frozenset({'student', 'instructor'})
_STATUSES = frozenset({'active', 'inactive', 'on_leave', 'pending', 'unavailable'})
_MAX_ID = 9223372036854775807


def _response(code, message):
    value = dict(status='success' if code == 201 else 'error',
                 outcome='saved' if code == 201 else 'unconfirmed' if code == 503 else 'refused',
                 message=message)
    if code == 201:
        value['next'] = url_for('admin.users')
    response = make_response(jsonify(value), code)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def _text(form, name, maximum, required=False):
    value = form.get(name, '')
    if len(value) > maximum or any(unicodedata.category(c) == 'Cc' for c in value):
        raise ValueError('Invalid account field')
    value = value.strip()
    if required and not value:
        raise ValueError('Invalid account field')
    return value


def _fields(form, target):
    role = form.get('role', '')
    administrator = target is not None and bool(target.is_admin)
    if administrator:
        valid_role = role in _ROLES | {'admin'} and role == target.role
    else:
        valid_role = role in _ROLES and (target is None or
                (role == target.role and bool(target.is_instructor) == (role == 'instructor')))
    if not valid_role:
        raise ValueError('Invalid account role')
    status = form.get('status', '')
    if status not in _STATUSES:
        raise ValueError('Invalid account status')
    email = _text(form, 'email', 120, True)
    try:
        # Same syntax policy as LoginForm.Email; no DNS or mailbox lookup. A
        # fixed message keeps validator diagnostics out of account responses.
        Email(message='Invalid email address.')(None, SimpleNamespace(data=email))
    except ValidationError:
        raise ValueError('Invalid account email') from None
    values = dict(email=email, first_name=_text(form, 'first_name', 64, True),
                  last_name=_text(form, 'last_name', 64, True), phone=_text(form, 'phone', 20),
                  status=status)
    student_id = _text(form, 'student_id', 20)
    certificates = _text(form, 'certificates', 200)
    if (administrator and (student_id or certificates)) or (role == 'student' and certificates) or (role == 'instructor' and student_id):
        raise ValueError('Field does not belong to this role')
    if not administrator:
        if role == 'student':
            values['student_id'] = student_id or None
        else:
            values['certificates'] = certificates
    password = form.get('password', '')
    if password or target is None:
        if not 12 <= len(password) <= 128 or len(password.encode('utf-8')) > 512 or '\x00' in password:
            raise ValueError('Invalid account password')
        # Explicit format fits the retained128-character column. Existing hashes
        # and the shared verifier are untouched; this is not a schema migration.
        values['password'] = password
    return role, values


def _referenced(identifier):
    """Selected mapped FKs only; do not trigger ORM cascade/delete to discover use."""
    for table in db.metadata.sorted_tables:
        columns = [column for column in table.columns
                   if any(key.column.table is User.__table__ and key.column.name == 'id'
                          for key in column.foreign_keys)]
        if columns and db.session.execute(select(literal(1)).select_from(table)
                .where(or_(*(column == identifier for column in columns))).limit(1)).first() is not None:
            return True
    return False


def account_operation(operation, account_id=None):
    """Called only by registered bounded_forms routes after admission and CSRF."""
    if not current_user.is_authenticated:
        return _response(401, 'Sign in again before submitting. No account change was made.')
    if not current_user.is_admin or not current_user.is_active:
        return _response(403, 'An active administrator account is required. No account change was made.')
    try:
        target = None
        if operation != 'create':
            identifier = request.path.rsplit('/', 2)[-2]
            if account_id is None or not 1 <= account_id <= _MAX_ID or identifier != str(account_id):
                return _response(404, 'The account was not found. Review the current user list.')
            target = db.session.get(User, account_id)
            if target is None:
                return _response(404, 'The account was not found. Review the current user list.')
            if operation == 'delete' and (target.is_admin or target.role == 'admin'):
                return _response(403, 'Administrator accounts cannot be deleted here.')
        if operation == 'delete':
            if target.id == current_user.id:
                return _response(403, 'You cannot delete your signed-in account.')
            if request.form.get('confirm') != 'delete':
                return _response(422, 'Confirm account deletion before submitting.')
            if _referenced(target.id):
                return _response(409, 'This account has stored references and cannot be deleted. Consider making it inactive.')
            db.session.delete(target)
        elif operation in ('create', 'edit'):
            try:
                role, values = _fields(request.form, target)
            except ValueError:
                return _response(422, 'Check the role, required fields, field lengths, status and explicit password policy.')
            if 'password' in values:
                values['password_hash'] = generate_password_hash(values.pop('password'), method='pbkdf2:sha256:1000000')
            if target is None:
                target = User(role=role, is_instructor=role == 'instructor', is_admin=False, **values)
                db.session.add(target)
            else:
                for name, value in values.items():
                    setattr(target, name, value)
        else:
            return _response(422, 'This account operation is unavailable.')
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            return _response(409, 'The account change conflicts with stored records. Review email, student ID and references.')
        return _response(201, 'Account change saved. Review the current user list.')
    except Exception:
        # Never expose exception text or submitted credentials, and never guess
        # whether a failing commit/transport left an account mutation committed.
        try:
            db.session.rollback()
        except Exception:
            pass
        return _response(503, 'The outcome could not be confirmed. Review users before trying again.')
