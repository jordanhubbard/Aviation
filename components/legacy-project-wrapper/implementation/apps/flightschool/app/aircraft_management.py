"""School-owned v2 fleet mutations and immutable public photo reads."""
from datetime import date, datetime, timezone
from decimal import Decimal
from io import BytesIO
import math
import os
from pathlib import Path
import re
import stat
import unicodedata
from uuid import uuid4
from flask import current_app, jsonify, make_response, request, url_for
from flask_login import current_user
from sqlalchemy import literal, or_, select
from sqlalchemy.exc import IntegrityError
from app import db
from app.models import Aircraft

IMAGE_LIMIT = 5 * 1024 * 1024
IMAGE_NAME = re.compile(r'[a-f0-9]{32}\.(?:png|jpg)')
MAX_ID = 9223372036854775807
STATUSES = ('available', 'maintenance', 'reserved', 'inactive', 'retired', 'out_of_service')
CATEGORIES = ('single_engine_land', 'multi_engine_land', 'single_engine', 'multi_engine')
ENGINES = ('piston', 'turboprop', 'jet')


class AircraftInputError(ValueError):
    def __init__(self, status=422):
        super().__init__('Invalid aircraft input')
        self.status = status


def _response(code, message):
    value = dict(status='success' if code == 201 else 'error',
        outcome='saved' if code == 201 else 'unconfirmed' if code == 503 else 'refused', message=message)
    if code == 201:
        value['next'] = url_for('admin.aircraft')
    response = make_response(jsonify(value), code)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def aircraft_image_url(aircraft):
    """Pure mapping for admin previews; never ensure/download a cache member."""
    name = aircraft.image_filename or ''
    if name.startswith('v2:'):
        token = name[3:]
        if IMAGE_NAME.fullmatch(token):
            return url_for('bounded_forms.aircraft_image', name=token)
    elif re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,254}', name) and '..' not in name:
        return url_for('static', filename='images/aircraft/' + name)
    return url_for('static', filename='images/aircraft/default.jpg')


def aircraft_form_context(aircraft=None):
    return dict(year_limit=datetime.now(timezone.utc).year + 1, aircraft_statuses=STATUSES,
        aircraft_categories=CATEGORIES, aircraft_engines=ENGINES,
        aircraft_preview_url=aircraft_image_url(aircraft) if aircraft else None)


def _text(raw, maximum, required=False, multiline=False, old=None):
    if old is not None and raw == old:
        return old
    if len(raw) > maximum or any(unicodedata.category(c) == 'Cc' and not(multiline and c in '\t\r\n') for c in raw):
        raise AircraftInputError()
    value = raw if multiline else raw.strip()
    if required and not value:
        raise AircraftInputError()
    return value


def _choice(raw, choices, target, name):
    old = getattr(target, name) if target is not None else None
    if target is not None and raw == (str(old) if old is not None else ''):
        return old
    if raw not in choices:
        raise AircraftInputError()
    return raw


def _number(raw, old=None, minimum=0, nullable=True):
    if raw == '' and nullable:
        return None
    if len(raw) > 64 or not re.fullmatch(r'[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]{1,4})?', raw):
        raise AircraftInputError()
    value = float(raw)
    if not math.isfinite(value) or (value == 0 and Decimal(raw) != 0):
        raise AircraftInputError()
    if not minimum <= value <= 1000000000 and not(old is not None and math.isfinite(old) and raw == str(old)):
        raise AircraftInputError()
    return value


def _date(raw, old=None, timestamp=False):
    if raw == '':
        return None
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', raw):
        raise AircraftInputError()
    try:
        value = date.fromisoformat(raw)
    except ValueError:
        raise AircraftInputError() from None
    if old is not None and (old.date() if isinstance(old, datetime) else old) == value:
        return old
    return datetime.combine(value, datetime.min.time()) if timestamp else value


def _fields(form, target):
    registration = form['registration']
    if target is not None and registration == target.registration:
        registration = target.registration
    else:
        registration = registration.strip()
        if not re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9-]{0,8}[A-Za-z0-9])?', registration):
            raise AircraftInputError()
    values = dict(registration=registration)
    for name in ('make', 'model'):
        values[name] = _text(form[name], 50, True, old=getattr(target, name) if target else None)
    defaults = dict(description='', category='single_engine_land', engine_type='piston', num_engines=1)
    for name, choices in [('status', STATUSES), ('category', CATEGORIES), ('engine_type', ENGINES)]:
        if name in form:
            values[name] = _choice(form[name], choices, target, name)
        elif target is None:
            values[name] = defaults.get(name, 'available')
    if 'description' in form:
        values['description'] = _text(form['description'], 4000, multiline=True,
            old=target.description if target else None)
    elif target is None:
        values['description'] = ''
    for name in ('year', 'num_engines'):
        if name not in form:
            if target is None:
                values[name] = None if name == 'year' else 1
            continue
        raw, old = form[name], getattr(target, name) if target else None
        if target is not None and raw == (str(old) if old is not None else ''):
            values[name] = old
        elif name == 'year' and raw == '':
            values[name] = None
        elif re.fullmatch(r'[1-9][0-9]{0,8}', raw):
            value = int(raw)
            ceiling = datetime.now(timezone.utc).year + 1 if name == 'year' else 4
            if not 1 <= value <= ceiling:
                raise AircraftInputError()
            values[name] = value
        else:
            raise AircraftInputError()
    for name in ('ifr_equipped', 'gps', 'autopilot'):
        if name in form and form[name] != 'on':
            raise AircraftInputError()
        values[name] = name in form
    for name in ('rate_per_hour', 'hobbs_time', 'tach_time', 'time_to_next_oil_change', 'time_to_next_100hr'):
        if name in form:
            values[name] = _number(form[name], getattr(target, name) if target else None,
                minimum=-1000000000 if name.startswith('time_to_next_') else 0,
                nullable=name != 'rate_per_hour')
        elif target is None:
            values[name] = 0.0 if name == 'rate_per_hour' else None
    for name in ('last_maintenance', 'date_of_next_annual'):
        if name in form:
            values[name] = _date(form[name], getattr(target, name) if target else None,
                timestamp=name == 'last_maintenance')
        elif target is None:
            values[name] = None
    return values


class _BoundedOutput(BytesIO):
    def write(self, data):
        if self.tell() + len(data) > IMAGE_LIMIT:
            raise AircraftInputError(413)
        return super().write(data)


def _photo(upload):
    if upload.mimetype not in ('image/png', 'image/jpeg', 'application/octet-stream'):
        raise AircraftInputError(415)
    raw = upload.stream.read(IMAGE_LIMIT + 1)
    if len(raw) > IMAGE_LIMIT:
        raise AircraftInputError(413)
    if not raw:
        raise AircraftInputError()
    from PIL import Image, ImageOps, UnidentifiedImageError
    try:
        with Image.open(BytesIO(raw), formats=('PNG', 'JPEG')) as image:
            if not 1 <= image.width <= 8192 or not 1 <= image.height <= 8192 or image.width * image.height > 16000000:
                raise AircraftInputError(413)
            if getattr(image, 'n_frames', 1) != 1:
                raise AircraftInputError()
            image.load()
            with ImageOps.exif_transpose(image) as oriented:
                with oriented.convert('RGBA' if image.format == 'PNG' else 'RGB') as pixels:
                    pixels.info.clear()
                    output = _BoundedOutput()
                    pixels.save(output, format='PNG' if image.format == 'PNG' else 'JPEG')
                    return ('png' if image.format == 'PNG' else 'jpg'), output.getvalue()
    except AircraftInputError:
        raise
    except Image.DecompressionBombError:
        raise AircraftInputError(413) from None
    except (UnidentifiedImageError, OSError, ValueError):
        raise AircraftInputError() from None


def _storage_root(create=False):
    if not hasattr(os, 'getuid'):
        raise OSError('File ownership checks unavailable')
    configured = current_app.config.get('AIRCRAFT_UPLOAD_ROOT')
    try:
        root = Path(configured) if configured else Path(current_app.instance_path) / 'aircraft-images-v2'
        resolved = root.resolve()
    except (OSError, RuntimeError, TypeError, ValueError):
        raise OSError('Unsafe image root') from None
    if not root.is_absolute() or root.absolute() != resolved:
        raise OSError('Unsafe image root')
    parent = root.parent.stat()
    if parent.st_uid != os.getuid() or parent.st_mode & 0o022 or not root.parent.is_dir():
        raise OSError('Unsafe image parent')
    if create:
        try:
            root.mkdir(mode=0o700)
        except FileExistsError:
            pass
    info = root.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise OSError('Unsafe image root')
    return root


def _store(name, data):
    if not IMAGE_NAME.fullmatch(name):
        raise OSError('Unsafe image name')
    root = _storage_root(create=True)
    path = root / name
    pending = root / ('.pending-' + name)
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, 'O_NOFOLLOW', 0)
    fd = os.open(pending, flags, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        if stream.write(data) != len(data):
            raise OSError('Incomplete image write')
        stream.flush()
        os.fsync(stream.fileno())
    # link is exclusive: never replace an existing public name. A partial
    # pending file cannot match the public route, and two links refuse reads.
    os.link(pending, path)
    os.unlink(pending)
    directory = os.open(root, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0))
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
    # Never delete a public name on error: a later commit may be uncertain.


def image_response(name):
    if not IMAGE_NAME.fullmatch(name):
        return _response(404, 'The aircraft photo was not found.')
    try:
        root = _storage_root()
        path = root / name
        before = path.lstat()
        fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
        with os.fdopen(fd, 'rb') as stream:
            opened = os.fstat(stream.fileno())
            if not stat.S_ISREG(opened.st_mode) or opened.st_nlink != 1 or opened.st_uid != os.getuid() or (before.st_dev, before.st_ino) != (opened.st_dev, opened.st_ino) or opened.st_size > IMAGE_LIMIT:
                raise OSError('Unsafe image file')
            data = stream.read(IMAGE_LIMIT + 1)
            after = os.fstat(stream.fileno())
            current = path.lstat()
            if len(data) != opened.st_size or len(data) > IMAGE_LIMIT or (after.st_size, after.st_mtime_ns, after.st_ctime_ns) != (opened.st_size, opened.st_mtime_ns, opened.st_ctime_ns) or (current.st_dev, current.st_ino) != (opened.st_dev, opened.st_ino):
                raise OSError('Changed image file')
        response = make_response(data)
        response.mimetype = 'image/png' if name.endswith('.png') else 'image/jpeg'
        response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response
    except FileNotFoundError:
        return _response(404, 'The aircraft photo was not found.')
    except OSError:
        return _response(503, 'The aircraft photo is unavailable.')


def _referenced(identifier):
    for table in db.metadata.sorted_tables:
        columns = [column for column in table.columns if any(key.column.table is Aircraft.__table__ and key.column.name == 'id' for key in column.foreign_keys)]
        if columns and db.session.execute(select(literal(1)).select_from(table)
                .where(or_(*(column == identifier for column in columns))).limit(1)).first() is not None:
            return True
    return False


def aircraft_operation(operation, aircraft_id=None):
    try:
        if not current_user.is_authenticated:
            return _response(401, 'Sign in again before submitting. No fleet change was made.')
        if not current_user.is_admin or not current_user.is_active:
            return _response(403, 'An active administrator account is required. No fleet change was made.')
        target = None
        if operation != 'create':
            identifier = request.path.rsplit('/', 2)[-2]
            if aircraft_id is None or not 1 <= aircraft_id <= MAX_ID or identifier != str(aircraft_id):
                return _response(404, 'The aircraft was not found. Review the current fleet list.')
            target = db.session.get(Aircraft, aircraft_id)
            if target is None:
                return _response(404, 'The aircraft was not found. Review the current fleet list.')
        photo = None
        if operation == 'delete':
            if request.form.get('confirm') != 'delete':
                return _response(422, 'Confirm aircraft deletion before submitting.')
            if _referenced(target.id):
                return _response(409, 'This aircraft has stored references and cannot be deleted. Review its availability instead.')
            db.session.delete(target)
        elif operation in ('create', 'edit'):
            try:
                values = _fields(request.form, target)
                action = request.form.get('image_action', 'preserve')
                upload = request.files.get('image')
                nonempty = False
                if upload is not None:
                    position = upload.stream.tell()
                    upload.stream.seek(0, os.SEEK_END)
                    nonempty = bool(upload.filename) or upload.stream.tell() > 0
                    upload.stream.seek(position)
                if action not in ('preserve', 'upload', 'remove') or (action == 'upload') != nonempty:
                    raise AircraftInputError()
                if action == 'upload':
                    extension, data = _photo(upload)
                    name = uuid4().hex + '.' + extension
                    photo = (name, data)
                    values['image_filename'] = 'v2:' + name
                elif action == 'remove' or target is None:
                    values['image_filename'] = 'v2:none'
            except AircraftInputError as error:
                return _response(error.status, 'Check aircraft fields, dates, photo selection and the published size/format limits.')
            duplicate = Aircraft.query.filter(Aircraft.registration == values['registration'])
            if target is not None:
                duplicate = duplicate.filter(Aircraft.id != target.id)
            if duplicate.first() is not None:
                return _response(409, 'The registration conflicts with a stored aircraft.')
            if target is None:
                target = Aircraft(**values)
                db.session.add(target)
            else:
                for name, value in values.items():
                    setattr(target, name, value)
        else:
            return _response(422, 'This aircraft operation is unavailable.')
        try:
            db.session.flush()
        except IntegrityError:
            db.session.rollback()
            return _response(409, 'The aircraft change conflicts with stored records.')
        if photo:
            _store(*photo)
        # Any exception after entering commit is uncertain, including an
        # exception raised after the database already committed successfully.
        db.session.commit()
        return _response(201, 'Aircraft change saved. Review the current fleet list.')
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass
        return _response(503, 'The outcome could not be confirmed. Review aircraft before trying again.')
