"""Versioned form boundary; legacy handlers retain business/session ownership."""
from pathlib import Path
from flask import Blueprint, jsonify, make_response, send_file, request
from app.routes import booking as legacy_booking
from app import db
from app.form_admission import bounded_form_outcome
from flask_login import current_user
from sqlalchemy.exc import SQLAlchemyError

bounded_forms_bp = Blueprint('bounded_forms', __name__, url_prefix='/api/v2/forms')
_SCHEMA_PATH = Path(__file__).resolve().parents[2] / 'form-openapi-v2.json'


def _bounded_response(value):
    response = make_response(value)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


@bounded_forms_bp.after_request
def secure_form_responses(response):
    if request.endpoint == 'bounded_forms.aircraft_image':
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response
    return _bounded_response(response)


def _invoke_legacy(callback):
    if not current_user.is_authenticated:
        return bounded_form_outcome(401, 'Sign in again before submitting this form. Your draft has not been saved.')
    try:
        return _bounded_response(callback())
    except (SQLAlchemyError, RuntimeError, ValueError, TypeError):
        try:
            db.session.rollback()
        except (SQLAlchemyError, RuntimeError):
            pass
        return bounded_form_outcome(503, 'The outcome could not be confirmed. Review your requests before trying again.')


@bounded_forms_bp.route('/booking', methods=['POST'])
def create_booking():
    return _invoke_legacy(legacy_booking.create_booking)


@bounded_forms_bp.route('/recurring', methods=['POST'])
def create_recurring():
    return _invoke_legacy(legacy_booking.create_recurring_booking)


@bounded_forms_bp.route('/recurring-schedules', methods=['POST'])
def create_recurring_schedule():
    return _invoke_legacy(legacy_booking.create_recurring_booking)


@bounded_forms_bp.route('/waitlist', methods=['POST'])
def join_waitlist():
    return _invoke_legacy(legacy_booking.join_waitlist)


@bounded_forms_bp.route('/admin/users', methods=['POST'])
def admin_account_create():
    from app.account_management import account_operation
    return account_operation('create')


@bounded_forms_bp.route('/admin/users/<int:account_id>/edit', methods=['POST'])
def admin_account_edit(account_id):
    from app.account_management import account_operation
    return account_operation('edit', account_id)


@bounded_forms_bp.route('/admin/users/<int:account_id>/delete', methods=['POST'])
def admin_account_delete(account_id):
    from app.account_management import account_operation
    return account_operation('delete', account_id)


@bounded_forms_bp.route('/admin/aircraft', methods=['POST'])
def admin_aircraft_create():
    from app.aircraft_management import aircraft_operation
    return aircraft_operation('create')


@bounded_forms_bp.route('/admin/aircraft/<int:aircraft_id>/edit', methods=['POST'])
def admin_aircraft_edit(aircraft_id):
    from app.aircraft_management import aircraft_operation
    return aircraft_operation('edit', aircraft_id)


@bounded_forms_bp.route('/admin/aircraft/<int:aircraft_id>/delete', methods=['POST'])
def admin_aircraft_delete(aircraft_id):
    from app.aircraft_management import aircraft_operation
    return aircraft_operation('delete', aircraft_id)


@bounded_forms_bp.route('/admin/maintenance-records', methods=['POST'])
def admin_maintenance_create():
    from app.maintenance_management import maintenance_operation
    return maintenance_operation('create')


@bounded_forms_bp.route('/admin/maintenance-records/<record_id>/edit', methods=['POST'])
def admin_maintenance_edit(record_id):
    from app.maintenance_management import maintenance_operation
    return maintenance_operation('edit', record_id)


@bounded_forms_bp.route('/admin/maintenance-records/<record_id>/delete', methods=['POST'])
def admin_maintenance_delete(record_id):
    from app.maintenance_management import maintenance_operation
    return maintenance_operation('delete', record_id)


@bounded_forms_bp.route('/aircraft-images/<name>')
def aircraft_image(name):
    from app.aircraft_management import image_response
    return image_response(name)


@bounded_forms_bp.route('/health')
def health():
    # Process/policy availability only, not database or dispatch readiness.
    return _bounded_response(jsonify(status='ok', version='2.3.0'))


@bounded_forms_bp.route('/openapi.json')
def openapi():
    try:
        return _bounded_response(send_file(_SCHEMA_PATH, mimetype='application/json', conditional=False, etag=False, max_age=0))
    except OSError:
        return _bounded_response((jsonify(status='error', message='The form API schema is unavailable.'), 503))


@bounded_forms_bp.route('/admin/bookings', methods=['POST'])
def admin_booking_create():
    from app.booking_management import booking_operation
    return booking_operation('create')


@bounded_forms_bp.route('/admin/bookings/<booking_id>/edit', methods=['POST'])
def admin_booking_edit(booking_id):
    from app.booking_management import booking_operation
    return booking_operation('edit', booking_id)


@bounded_forms_bp.route('/admin/bookings/<booking_id>/delete', methods=['POST'])
def admin_booking_delete(booking_id):
    from app.booking_management import booking_operation
    return booking_operation('delete', booking_id)
