"""Seed only an isolated Flight School E2E database, then serve it with create_app('e2e')."""
import base64
import os
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

from sqlalchemy import text

from app import create_app, db
from app.models import Aircraft, AuditLog, Booking, CheckIn, CheckOut, FlightLog, MaintenanceRecord, MaintenanceType, RecurringBooking, Squawk, User
from app.aircraft_management import _store

run = os.environ['AVIATION_E2E_RUN_ID']
app = create_app('e2e')
with app.app_context():
    db.create_all()
    photo_name = '7' * 32 + '.png'
    photo_root = Path(app.config['AIRCRAFT_UPLOAD_ROOT'])
    photo_root.parent.mkdir(mode=0o700, exist_ok=True)
    _store(photo_name, base64.b64decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNo+A8AAgIBgG5WixMAAAAASUVORK5CYII='))
    with db.engine.begin() as connection:
        connection.execute(text('CREATE TABLE IF NOT EXISTS e2e_runs '
                                '(test_run_id TEXT PRIMARY KEY, is_test_data INTEGER NOT NULL CHECK(is_test_data=1))'))
        connection.execute(text('INSERT OR IGNORE INTO e2e_runs VALUES (:run, 1)'), {'run': run})
        for table in db.metadata.tables:
            columns = {row[1] for row in connection.exec_driver_sql(f'PRAGMA table_info("{table}")')}
            if 'is_test_data' not in columns:
                connection.exec_driver_sql(f'ALTER TABLE "{table}" ADD COLUMN is_test_data INTEGER NOT NULL '
                                           'DEFAULT 1 CHECK(is_test_data=1)')
            if 'test_run_id' not in columns:
                connection.exec_driver_sql(f'ALTER TABLE "{table}" ADD COLUMN test_run_id TEXT NOT NULL '
                                           f"DEFAULT '{run}' CHECK(test_run_id='{run}')")

    users = {}
    for role in ('admin', 'instructor', 'student'):
        user = User(email=f'{role}-{run}@example.com', first_name='E2E',
                    last_name=role.title(), role=role, is_admin=(role == 'admin'),
                    is_instructor=(role == 'instructor'), status='active')
        user.set_password(run)
        db.session.add(user)
        db.session.flush()
        users[role] = user
    aircraft = Aircraft(registration='N123ET', make='Cessna', model='172S', year=2020,
                        status='available', category='single_engine_land', engine_type='piston',
                        num_engines=1, ifr_equipped=True, gps=True, autopilot=True,
                        rate_per_hour=150.0, hobbs_time=100.0, tach_time=99.0,
                        image_filename=f'v2:{photo_name}',
                        description=f'Synthetic aircraft {run}',
                        last_maintenance=datetime.now(timezone.utc))
    db.session.add(aircraft)
    db.session.flush()
    now = datetime.now(timezone.utc)
    for offset, status in ((1, 'confirmed'), (2, 'in_progress'), (3, 'completed')):
        booking = Booking(student_id=users['student'].id, instructor_id=users['instructor'].id,
                          aircraft_id=aircraft.id, start_time=now + timedelta(days=offset),
                          end_time=now + timedelta(days=offset, hours=1),
                          status=status, booking_type='training', notes=f'Synthetic booking {run}')
        db.session.add(booking)
        db.session.flush()
        if offset >= 2:
            db.session.add(CheckIn(booking_id=booking.id, aircraft_id=aircraft.id,
                                   instructor_id=users['instructor'].id, check_in_time=now - timedelta(hours=1),
                                   hobbs_start=100.0, tach_start=99.0, weather_conditions_acceptable=True))
        if offset == 3:
            db.session.add(CheckOut(booking_id=booking.id, aircraft_id=aircraft.id,
                                    instructor_id=users['instructor'].id, check_out_time=now,
                                    hobbs_end=101.0, tach_end=100.0, notes=f'Synthetic checkout {run}'))
            db.session.add(FlightLog(id=1, booking_id=booking.id, aircraft_id=aircraft.id,
                                     user_id=users['student'].id, flight_date=now,
                                     route='KPAO KSQL', departure_airport='KPAO',
                                     arrival_airport='KSQL', pic_time=1.0, sic_time=0.0,
                                     remarks=f'Synthetic flight log {run}'))
    recurring_start = (now + timedelta(days=7)).replace(
        hour=0, minute=0, second=0, microsecond=0, tzinfo=None)
    db.session.add(RecurringBooking(
        id=1, student_id=users['student'].id, instructor_id=users['instructor'].id,
        aircraft_id=aircraft.id, day_of_week=recurring_start.weekday(),
        start_time=time(12, 0), duration_hours=1.0, start_date=recurring_start,
        end_date=recurring_start + timedelta(days=28), status='active'))
    maintenance_type = MaintenanceType(name=f'E2E inspection {run}', description='Synthetic maintenance',
                                       created_by_id=users['admin'].id, interval_days=30)
    db.session.add(maintenance_type)
    db.session.flush()
    db.session.add(MaintenanceRecord(aircraft_id=aircraft.id, maintenance_type_id=maintenance_type.id,
                                     performed_at=datetime.now(timezone.utc), performed_by_id=users['admin'].id,
                                     notes=f'Synthetic maintenance {run}', status='completed', hobbs_hours=100.0))
    db.session.add(Squawk(aircraft_id=aircraft.id, reported_by_id=users['student'].id,
                          description=f'Synthetic squawk {run}', status='open'))
    db.session.add(AuditLog(user_id=users['admin'].id, action='updated', table_name='e2e_fixture',
                            record_id=1, changes={'note': f'Synthetic audit {run}',
                                                  'literal': '</script><img src=x onerror=globalThis.auditInjected=1>'}))
    db.session.commit()
    print(f'Seeded isolated Flight School E2E run {run}', flush=True)
