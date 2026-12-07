"""Disposable normal testing-factory administrator booking login/CSRF/wiring."""
from datetime import datetime
from test_aircraft_factory import csrf


def prepare(app, client, admin_user, monkeypatch):
    from app import models
    app.config['WTF_CSRF_ENABLED'] = True
    effects = []
    def refuse_provider(*args, **kwargs):
        effects.append('provider')
        raise AssertionError('Administrator booking attempted provider acquisition')
    monkeypatch.setattr(models, 'ensure_aircraft_image', refuse_provider)
    parent = app.request_class
    class GuardedRequest(parent):
        def _load_form_data(self):
            if self.method == 'POST' and (self.endpoint or '').startswith('bounded_forms.admin_booking_'):
                raise AssertionError('Administrator booking invoked native form parsing')
            return super()._load_form_data()
    monkeypatch.setattr(app, 'request_class', GuardedRequest)
    def token(path):
        with client.get(path) as response: return csrf(response)
    with client.post('/auth/login', data=dict(email=admin_user.email, password='password123', csrf_token=token('/auth/login'))) as signed_in:
        assert signed_in.status_code == 302
    return token, effects


def snapshot():
    from app import db
    return {table.name: [dict(row._mapping) for row in db.session.execute(table.select().order_by(*table.primary_key.columns))] for table in db.metadata.sorted_tables}


def test_testing_factory_admin_booking_admission_UTC_metadata_and_confirmed_delete(app, client, admin_user, test_user, test_instructor, test_aircraft, monkeypatch):
    from app import db, models
    token, effects = prepare(app, client, admin_user, monkeypatch)
    form_token = token('/admin/booking/create')
    data = dict(student_id=str(test_user.id), instructor_id=str(test_instructor.id), aircraft_id=str(test_aircraft.id), schedule_action='replace', start_time='0001-01-01T00:00', duration='60', notes='Owned factory booking')
    path = '/api/v2/forms/admin/bookings'; before = snapshot()
    with client.post(path, data=data) as refused: assert refused.status_code == 400
    with client.post(path, data={**data, 'csrf_token': form_token, 'unexpected': 'refuse'}) as refused: assert refused.status_code == 400
    assert snapshot() == before
    with client.post(path, data={**data, 'csrf_token': form_token}) as saved:
        assert saved.status_code == 201 and saved.get_json()['outcome'] == 'saved'
        assert saved.get_json()['next'] == '/admin/bookings'
    row=models.Booking.query.one();identifier=row.id
    assert row.start_time == datetime(1,1,1) and row.end_time == datetime(1,1,1,1)
    assert (row.student_id,row.instructor_id,row.aircraft_id,row.status) == (test_user.id,test_instructor.id,test_aircraft.id,'confirmed')
    after=snapshot();unchanged=dict(after);unchanged['booking']=before['booking'];assert unchanged == before
    for page in ['/admin/bookings','/admin/schedule','/admin/booking/create','/admin/booking/'+str(identifier)+'/edit']:
        with client.head(page) as response: assert response.status_code == 200 and response.data == b''
        assert snapshot() == after
    form_token=token('/admin/bookings')
    with client.post(path+'/'+str(identifier)+'/delete',data=dict(csrf_token=form_token)) as refused: assert refused.status_code == 400
    assert snapshot() == after
    with client.post(path+'/'+str(identifier)+'/delete',data=dict(csrf_token=form_token,confirm='delete')) as deleted: assert deleted.status_code == 201
    expected=dict(after);expected['booking']=[];assert snapshot() == expected
    assert effects == []


def test_testing_factory_admin_booking_exact_history_notes_and_reference_guard(app, client, admin_user, test_user, test_instructor, test_aircraft, monkeypatch):
    from app import db, models
    token,effects=prepare(app,client,admin_user,monkeypatch)
    row=models.Booking(student_id=test_user.id,instructor_id=test_instructor.id,aircraft_id=test_aircraft.id,start_time=datetime(2020,1,1,10,30,30,123456),end_time=datetime(2020,1,1,11,31,15,654321),status='imported-state',notes='x'*17000+'\r\n',booking_type='owned-history',google_calendar_event_id='synthetic-no-call',weather_briefing={'owned':'keep'},cancellation_notes='Keep history')
    db.session.add(row);db.session.commit();identifier=row.id
    db.session.add(models.CheckIn(booking_id=identifier,aircraft_id=test_aircraft.id,instructor_id=test_instructor.id,hobbs_start=100,tach_start=90));test_user.status='inactive';db.session.commit()
    form_token=token('/admin/booking/'+str(identifier)+'/edit');before=snapshot();path='/api/v2/forms/admin/bookings/'+str(identifier)
    with client.post(path+'/edit',data=dict(csrf_token=form_token,notes_action='keep',notes='')) as saved: assert saved.status_code == 201
    after=snapshot();expected={k:[dict(r)for r in rows]for k,rows in before.items()};expected['booking'][0]['updated_at']=after['booking'][0]['updated_at'];assert after == expected
    with client.post(path+'/edit',data=dict(csrf_token=form_token,status='cancelled')) as refused: assert refused.status_code == 409
    assert snapshot() == after
    with client.post(path+'/delete',data=dict(csrf_token=form_token,confirm='delete')) as refused: assert refused.status_code == 409
    assert snapshot() == after
    with client.post(path+'/edit',data=dict(csrf_token=form_token,notes_action='replace',notes='Corrected history')) as saved: assert saved.status_code == 201
    final=snapshot();expected={k:[dict(r)for r in rows]for k,rows in after.items()};expected['booking'][0]['notes']='Corrected history';expected['booking'][0]['updated_at']=final['booking'][0]['updated_at'];assert final == expected
    assert effects == []
