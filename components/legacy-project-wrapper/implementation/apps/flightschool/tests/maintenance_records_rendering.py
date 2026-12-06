"""Actual base/static shell for the private synthetic maintenance child only."""

def configure(f, app_dir):
    from importlib.util import spec_from_file_location, module_from_spec
    path = app_dir / 'tests/aircraft_admin_rendering.py'
    spec = spec_from_file_location('owned_maintenance_school_shell', path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    critical = {'admin.maintenance_records', 'admin.maintenance_add', 'admin.maintenance_edit',
        'bounded_forms.admin_maintenance_create', 'bounded_forms.admin_maintenance_edit',
        'bounded_forms.admin_maintenance_delete', 'fixture_static'}
    templates = ['base.html', 'admin/maintenance_form.html', 'admin/maintenance_list.html',
        '_bounded_form_status.html', 'includes/decision-explanation.html']
    f.render_shell = module.configure_shell(f, app_dir, critical, templates)
    # Long stored labels exercise the real table/form; no public mutation is implied.
    f.db.session.get(f.models.Aircraft, 1).make = 'M' * 50
    f.db.session.get(f.models.Aircraft, 1).model = 'L' * 50
    f.db.session.get(f.models.MaintenanceType, 1).name = 'T' * 100
    f.db.session.get(f.models.MaintenanceType, 2).description = 'Owned metadata only'
    f.db.session.commit()
