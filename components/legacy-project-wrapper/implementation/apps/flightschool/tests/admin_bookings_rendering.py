"""Actual base/static shell for the private administrator-booking child only."""

def configure(f, app_dir):
    from importlib.util import spec_from_file_location, module_from_spec
    from datetime import datetime, timedelta, timezone
    path = app_dir / 'tests/aircraft_admin_rendering.py'
    spec = spec_from_file_location('owned_admin_booking_school_shell', path)
    module = module_from_spec(spec); spec.loader.exec_module(module)
    critical = {'admin.bookings', 'admin.schedule', 'admin.create_booking', 'admin.edit_booking',
        'bounded_forms.admin_booking_create', 'bounded_forms.admin_booking_edit',
        'bounded_forms.admin_booking_delete', 'fixture_static'}
    templates = ['base.html', 'admin/booking_form.html', 'admin/bookings.html',
        'admin/schedule.html', 'admin/_booking_table.html', '_bounded_form_status.html',
        'includes/decision-explanation.html']
    f.render_shell = module.configure_shell(f, app_dir, critical, templates)
    f.db.session.get(f.models.Aircraft,1).make = 'M' * 50
    f.db.session.get(f.models.Aircraft,1).model = 'L' * 50
    f.db.session.get(f.models.User,1).last_name = 'S' * 100
    f.db.session.commit()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    f.seed(id=11, start_time=now-timedelta(hours=1), end_time=now+timedelta(hours=1), status='in_progress')
    f.seed(id=12, start_time=now+timedelta(days=2), end_time=now+timedelta(days=2,hours=1), status='cancelled')
