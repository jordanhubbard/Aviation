from app.dashboard import read_dashboard, DashboardCursorError
from app.form_admission import bounded_form_outcome, booking_input_datetime
from app.scheduling import _available_aircraft, _bookable_aircraft, recurring_operation, recurring_page
from flask import Blueprint, render_template, flash, redirect, url_for, request, jsonify, make_response
from flask_login import login_required, current_user
from app.models import Booking, Aircraft, User, RecurringBooking, WaitlistEntry, WeatherMinima
from datetime import datetime, timedelta
from app import db
from sqlalchemy.exc import SQLAlchemyError
from functools import wraps
from flask import current_app
from app.forms import BookingForm
from app.utils.datetime_utils import utcnow, to_utc, from_utc, format_datetime, as_stored_utc

booking_bp = Blueprint('booking', __name__)


def instructor_or_admin_required(f):
    """Decorator to require instructor or admin access."""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not current_user.is_instructor and not current_user.is_admin:
            flash('Permission denied. Instructor or admin privileges required.', 'error')
            return redirect(url_for('booking.list_bookings'))
        return f(*args, **kwargs)
    return decorated_function


def booking_access_required(f):
    """Decorator to check if user has access to the booking."""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        booking = Booking.query.get_or_404(kwargs.get('booking_id'))
        if (booking.student_id != current_user.id and 
            booking.instructor_id != current_user.id and 
            not current_user.is_admin):
            flash('Permission denied.', 'error')
            return redirect(url_for('booking.list_bookings'))
        return f(*args, **kwargs)
    return decorated_function






@booking_bp.route('/list')
@login_required
def list_bookings():
    """List all bookings."""
    if current_user.is_admin:
        bookings = Booking.query.order_by(Booking.start_time.desc()).all()
    else:
        bookings = Booking.query.filter_by(student_id=current_user.id).order_by(Booking.start_time.desc()).all()
    
    return render_template('booking/list.html', bookings=bookings)


def _dashboard_response(html, status=200):
    response = make_response(html, status)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def _dashboard_failure(status):
    return _dashboard_response(render_template('booking/dashboard_unavailable.html',
        error_title='Dashboard link expired or invalid' if status == 400 else 'Dashboard unavailable',
        error_message='Open a fresh dashboard page to continue.' if status == 400 else 'Your dashboard could not be read. Try a fresh page later.'), status)


@booking_bp.route('/dashboard')
@login_required
def dashboard():
    """Read actual owner log aggregates and all upcoming bookings in bounded pages."""
    try:
        data = read_dashboard(utcnow())
        available_aircraft = _available_aircraft()
        return _dashboard_response(render_template('booking/dashboard.html',
            available_aircraft=available_aircraft, **data))
    except DashboardCursorError:
        return _dashboard_failure(400)
    except (SQLAlchemyError, RuntimeError, ValueError, TypeError, OverflowError):
        try:
            db.session.rollback()
        except (SQLAlchemyError, RuntimeError):
            pass
        return _dashboard_failure(503)


@booking_bp.route('/weather-minima')
@login_required
def weather_minima():
    """Display weather minima requirements."""
    return render_template('booking/weather_minima.html', minima=WeatherMinima.query.order_by(WeatherMinima.category).all())


@booking_bp.route('/recurring')
@login_required
def recurring_bookings():
    return recurring_page(admin=False)


@booking_bp.route('/recurring/create', methods=['POST'])
@login_required
def create_recurring_booking():
    try:
        aircraft_id = int(request.form['aircraft_id'])
        instructor_id = int(request.form['instructor_id']) if request.form.get('instructor_id') else None
        weekday = int(request.form['day_of_week'])
        start_time = datetime.strptime(request.form['start_time'], '%H:%M').time()
        duration = float(request.form['duration_hours'])
        start_date = datetime.fromisoformat(request.form['start_date'])
        end_date = datetime.fromisoformat(request.form['end_date']) if request.form.get('end_date') else None
    except (KeyError, TypeError, ValueError):
        outcome = bounded_form_outcome(422, 'Enter a valid recurring booking schedule.')
        if outcome is not None:
            return outcome
        flash('Enter a valid recurring booking schedule.', 'error')
        return redirect(url_for('booking.recurring_bookings'))
    if (not _bookable_aircraft(aircraft_id)
            or (instructor_id and not User.query.filter_by(id=instructor_id, is_instructor=True, status='active').first())
            or not 0 <= weekday <= 6 or not 0.5 <= duration <= 8
            or start_date.date() < datetime.now().date()
            or (end_date and end_date < start_date)):
        outcome = bounded_form_outcome(422, 'The recurring booking schedule is invalid.')
        if outcome is not None:
            return outcome
        flash('The recurring booking schedule is invalid.', 'error')
        return redirect(url_for('booking.recurring_bookings'))
    db.session.add(RecurringBooking(student_id=current_user.id, instructor_id=instructor_id,
                                    aircraft_id=aircraft_id, day_of_week=weekday, start_time=start_time,
                                    duration_hours=duration, start_date=start_date, end_date=end_date))
    db.session.commit()
    outcome = bounded_form_outcome(201, 'Recurring booking request created.', 'booking.recurring_bookings')
    if outcome is not None:
        return outcome
    flash('Recurring booking request created.', 'success')
    return redirect(url_for('booking.recurring_bookings'))


@booking_bp.route('/waitlist')
@login_required
def waitlist():
    """Display and manage waitlist entries."""
    waitlist_entries = WaitlistEntry.query.filter_by(student_id=current_user.id).order_by(WaitlistEntry.created_at).all()
    return render_template('booking/waitlist.html', entries=waitlist_entries,
                           aircraft_list=_available_aircraft(by_registration=True),
                           instructors=User.query.filter_by(is_instructor=True, status='active').all())


@booking_bp.route('/waitlist/join', methods=['POST'])
@login_required
def join_waitlist():
    """Record a pilot's availability request against a real aircraft."""
    try:
        aircraft_id = int(request.form['aircraft_id'])
        instructor_id = int(request.form['instructor_id']) if request.form.get('instructor_id') else None
        requested_date = datetime.fromisoformat(request.form['requested_date'])
        duration = float(request.form['duration_hours'])
        preference = request.form['time_preference']
    except (KeyError, TypeError, ValueError):
        outcome = bounded_form_outcome(422, 'Enter a valid aircraft, date, time preference, and duration.')
        if outcome is not None:
            return outcome
        flash('Enter a valid aircraft, date, time preference, and duration.', 'error')
        return redirect(url_for('booking.waitlist'))
    if (not _bookable_aircraft(aircraft_id)
            or (instructor_id and not User.query.filter_by(id=instructor_id, is_instructor=True, status='active').first())
            or preference not in {'morning', 'afternoon', 'evening'}
            or not 0.5 <= duration <= 8 or requested_date.date() < datetime.now().date()):
        outcome = bounded_form_outcome(422, 'The requested waitlist slot is invalid.')
        if outcome is not None:
            return outcome
        flash('The requested waitlist slot is invalid.', 'error')
        return redirect(url_for('booking.waitlist'))
    db.session.add(WaitlistEntry(student_id=current_user.id, instructor_id=instructor_id,
                                 aircraft_id=aircraft_id, requested_date=requested_date,
                                 duration_hours=duration, time_preference=preference))
    db.session.commit()
    outcome = bounded_form_outcome(201, 'Added to the waitlist.', 'booking.waitlist')
    if outcome is not None:
        return outcome
    flash('Added to the waitlist.', 'success')
    return redirect(url_for('booking.waitlist'))


@booking_bp.route('/create', methods=['GET', 'POST'])
@login_required
def create_booking():
    """Create a new booking."""
    form = BookingForm()
    
    # Populate aircraft choices
    form.aircraft_id.choices = [
        (a.id, f"{a.registration} - {a.make} {a.model}")
        for a in _available_aircraft()
    ]
    
    # Populate instructor choices
    form.instructor_id.choices = [
        (0, 'No Instructor (Solo Flight)')
    ] + [
        (i.id, f"{i.first_name} {i.last_name}")
        for i in User.query.filter_by(role='instructor', status='active').all()
    ]

    valid_form = form.validate_on_submit()
    if valid_form and _bookable_aircraft(form.aircraft_id.data) is None:
        form.aircraft_id.errors.append('This aircraft is currently unavailable. Choose another aircraft.')
        form.aircraft_id.choices = [
            (a.id, f"{a.registration} - {a.make} {a.model}")
            for a in _available_aircraft()
        ]
        valid_form = False
    if valid_form:
        try:
            end_time = to_utc(booking_input_datetime(form.start_time.data)) + timedelta(minutes=form.duration.data)
            
            booking = Booking(
                student_id=current_user.id,
                aircraft_id=form.aircraft_id.data,
                instructor_id=form.instructor_id.data if form.instructor_id.data != 0 else None,
                start_time=to_utc(booking_input_datetime(form.start_time.data)),
                end_time=end_time,
                status='pending',
                notes=form.notes.data
            )
            db.session.add(booking)
            db.session.commit()
            outcome = bounded_form_outcome(201, 'Booking created successfully.', 'booking.dashboard')
            if outcome is not None:
                return outcome
            flash('Booking created successfully.', 'success')
            return redirect(url_for('booking.dashboard'))
        except Exception as e:
            db.session.rollback()
            outcome = bounded_form_outcome(503, 'The outcome could not be confirmed. Review your requests before trying again.')
            if outcome is not None:
                return outcome
            flash('Error creating booking.', 'error')
            current_app.logger.error(f'Booking creation error: {str(e)}')
    
    outcome = bounded_form_outcome(422, 'Check the booking fields and aircraft availability, then submit again.')
    if outcome is not None:
        return outcome

    # Get existing bookings for the calendar UI
    now = utcnow()
    start_of_week = now - timedelta(days=now.weekday())
    end_of_week = start_of_week + timedelta(days=14)  # Show 2 weeks
    
    # Get aircraft bookings
    aircraft_bookings = Booking.query.filter(
        Booking.start_time >= start_of_week,
        Booking.start_time <= end_of_week,
        Booking.status != 'cancelled'
    ).all()
    
    # Get instructor bookings
    instructor_bookings = Booking.query.filter(
        Booking.instructor_id.isnot(None),
        Booking.start_time >= start_of_week,
        Booking.start_time <= end_of_week,
        Booking.status != 'cancelled'
    ).all()
    
    # Format booking blocks for the calendar
    booking_blocks = []
    
    # Add aircraft bookings
    for booking in aircraft_bookings:
        booking_blocks.append({
            'type': 'aircraft',
            'id': booking.aircraft_id,
            'start': format_datetime(booking.start_time),
            'end': format_datetime(booking.end_time),
            'title': f"{booking.aircraft.registration} - Booked"
        })
    
    # Add instructor bookings
    for booking in instructor_bookings:
        booking_blocks.append({
            'type': 'instructor',
            'id': booking.instructor_id,
            'start': format_datetime(booking.start_time),
            'end': format_datetime(booking.end_time),
            'title': f"{booking.instructor.full_name} - Booked"
        })
    
    return render_template(
        'booking/book.html', 
        form=form, 
        current_time=format_datetime(now),
        current_time_utc=now.isoformat(),
        booking_blocks=booking_blocks
    )


@booking_bp.route('/<int:booking_id>/cancel', methods=['POST'])
@login_required
@booking_access_required
def cancel_booking(booking_id):
    """Cancel a booking."""
    booking = Booking.query.get_or_404(booking_id)
    booking.status = 'cancelled'
    db.session.commit()
    flash('Booking cancelled successfully.', 'success')
    return redirect(url_for('booking.dashboard'))


@booking_bp.route('/<int:booking_id>')
@login_required
@booking_access_required
def view_booking(booking_id):
    """View a specific booking."""
    booking = Booking.query.get_or_404(booking_id)
    return render_template('booking/view.html', booking=booking)


@booking_bp.route('/recurring-bookings/<recurring_id>', methods=['GET', 'PUT', 'DELETE'])
@login_required
def recurring_booking_record(recurring_id):
    return recurring_operation(recurring_id, admin=False)
