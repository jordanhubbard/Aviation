"""Disposable normal testing-factory maintenance wiring, login, CSRF and metadata."""
from datetime import datetime
from test_aircraft_factory import csrf


def test_testing_factory_maintenance_metadata_and_admission(app, client, admin_user, test_aircraft, monkeypatch):
    from app import db, models
    app.config['WTF_CSRF_ENABLED'] = True
    test_maintenance_type = models.MaintenanceType(name='Owned factory type', created_by_id=admin_user.id)
    db.session.add(test_maintenance_type)
    db.session.commit()
    effects = []
    def refuse_provider(*args, **kwargs):
        effects.append('image-provider')
        raise AssertionError('Maintenance attempted provider acquisition')
    monkeypatch.setattr(models, 'ensure_aircraft_image', refuse_provider)
    parent = app.request_class
    class GuardedRequest(parent):
        def _load_form_data(self):
            if self.method == 'POST' and (self.endpoint or '').startswith('bounded_forms.admin_maintenance_'):
                raise AssertionError('Maintenance invoked native form parsing')
            return super()._load_form_data()
    monkeypatch.setattr(app, 'request_class', GuardedRequest)
    def token(path):
        response = client.get(path)
        try:
            return csrf(response)
        finally:
            response.close()
    def snapshot():
        return {table.name: [dict(row._mapping) for row in db.session.execute(table.select().order_by(*table.primary_key.columns))] for table in db.metadata.sorted_tables}
    signed_in = client.post('/auth/login', data=dict(email=admin_user.email, password='password123', csrf_token=token('/auth/login')))
    assert signed_in.status_code == 302
    signed_in.close()
    form_token = token('/admin/maintenance/add')
    before = snapshot()
    data = dict(aircraft_id=str(test_aircraft.id), maintenance_type_id=str(test_maintenance_type.id), performed_at='0001-01-01', hobbs_hours='0', status='due', notes='Owned factory metadata')
    path = '/api/v2/forms/admin/maintenance-records'
    with client.post(path, data=data) as refused:
        assert refused.status_code == 400
    assert snapshot() == before
    with client.post(path, data={**data, 'csrf_token': form_token, 'unexpected': 'refuse'}) as refused:
        assert refused.status_code == 400
    assert snapshot() == before
    with client.post(path, data={**data, 'csrf_token': form_token}) as saved:
        assert saved.status_code == 201 and saved.get_json()['outcome'] == 'saved'
        assert saved.get_json()['next'] == '/admin/maintenance/records'
    after = snapshot()
    row = models.MaintenanceRecord.query.one(); identifier = row.id
    assert (row.performed_at, row.hobbs_hours, row.performed_by_id, row.status, row.equipment_id) == (datetime(1, 1, 1), 0, admin_user.id, 'due', None)
    unchanged = dict(after); unchanged['maintenance_record'] = before['maintenance_record']
    assert unchanged == before
    # Seed historical, unowned columns explicitly; form edits must retain them.
    row.tach_hours = 42.5; row.parts_replaced = ['owned historical part']; row.labor_hours = 1.25; row.cost = 19.5; row.next_due_hours = 88; row.next_due_date = datetime(2030, 2, 1); row.performed_at = datetime(2024, 2, 29, 12, 34, 56); row.status = 'imported-state'; row.hobbs_hours = -12.5
    db.session.commit()
    before = snapshot()
    form_token = token('/admin/maintenance/edit/' + str(identifier))
    with client.post(path + '/' + str(identifier) + '/edit', data=dict(csrf_token=form_token, aircraft_id=str(test_aircraft.id), maintenance_type_id=str(test_maintenance_type.id), performed_at='2024-02-29', hobbs_hours='-12.5', status='imported-state', notes='')) as edited:
        assert edited.status_code == 201
    after = snapshot(); expected = {name: [dict(r) for r in rows] for name, rows in before.items()}; expected['maintenance_record'][0]['notes'] = None
    assert after == expected
    # Real factory HEAD renders no body and performs no writes.
    for page in ['/admin/maintenance/records', '/admin/maintenance/add', '/admin/maintenance/edit/' + str(identifier)]:
        with client.head(page) as head:
            assert head.status_code == 200 and head.data == b''
        assert snapshot() == after
    form_token = token('/admin/maintenance/records')
    with client.post(path + '/' + str(identifier) + '/delete', data=dict(csrf_token=form_token)) as refused:
        assert refused.status_code == 400
    assert snapshot() == after
    with client.post(path + '/' + str(identifier) + '/delete', data=dict(csrf_token=form_token, confirm='delete')) as deleted:
        assert deleted.status_code == 201
    final = snapshot(); expected = dict(after); expected['maintenance_record'] = []
    assert final == expected
    assert effects == []
