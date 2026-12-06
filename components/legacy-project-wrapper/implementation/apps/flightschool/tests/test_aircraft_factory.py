"""Owned testing-factory fleet wiring, real login/CSRF and public image reads."""
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from PIL import Image
from werkzeug.datastructures import FileStorage
from werkzeug.test import encode_multipart


def csrf(response):
    assert response.status_code == 200
    class Tokens(HTMLParser):
        values = []
        def handle_starttag(self, tag, attrs):
            attributes = dict(attrs)
            if tag == 'input' and attributes.get('name') == 'csrf_token':
                self.values.append(attributes['value'])
    parser = Tokens(); parser.feed(response.get_data(as_text=True))
    values = set(parser.values); assert len(values) == 1
    return values.pop()


def test_testing_factory_fleet_admission_precedes_csrf_and_native_parsing(app, client, admin_user, tmp_path, monkeypatch):
    from app import db
    from app import models
    root = tmp_path / 'photos'
    app.config.update(WTF_CSRF_ENABLED=True, AIRCRAFT_UPLOAD_ROOT=str(root))
    def refuse_provider(*args, **kwargs):
        raise AssertionError('Factory witness attempted legacy image/provider acquisition')
    monkeypatch.setattr(models, 'ensure_aircraft_image', refuse_provider)
    parent = app.request_class
    class GuardedRequest(parent):
        def _load_form_data(self):
            if self.method == 'POST' and (self.endpoint or '').startswith('bounded_forms.admin_aircraft_'):
                raise AssertionError('Factory fleet boundary invoked native form parsing')
            return super()._load_form_data()
    monkeypatch.setattr(app, 'request_class', GuardedRequest)
    token = csrf(client.get('/auth/login'))
    signed_in = client.post('/auth/login', data=dict(email=admin_user.email, password='password123', csrf_token=token))
    assert signed_in.status_code == 302
    token = csrf(client.get('/admin/aircraft/create'))
    image = BytesIO()
    with Image.new('RGB', (16, 12), 'navy') as pixels:
        pixels.save(image, format='PNG')
    def upload(include_csrf=True):
        values = dict(registration='9V-ABC', make='Owned', model='Factory', year='1900', status='available', rate_per_hour='0', hobbs_time='0', time_to_next_oil_change='0', time_to_next_100hr='-2.5', last_maintenance='2024-02-29', image_action='upload')
        if include_csrf: values['csrf_token'] = token
        values['image'] = FileStorage(BytesIO(image.getvalue()), filename='../../owned.png', content_type='image/png')
        boundary, body = encode_multipart(values, boundary='owned-fleet-factory-boundary')
        return client.post('/api/v2/forms/admin/aircraft', data=body, content_type='multipart/form-data; boundary=' + boundary)
    assert upload(False).status_code == 400
    assert models.Aircraft.query.count() == 0 and not root.exists()
    saved = upload()
    assert saved.status_code == 201 and saved.get_json()['outcome'] == 'saved'
    row = models.Aircraft.query.one(); identifier = row.id
    assert (row.registration, row.year, row.rate_per_hour, row.hobbs_time, row.time_to_next_oil_change, row.time_to_next_100hr) == ('9V-ABC', 1900, 0, 0, 0, -2.5)
    assert row.last_maintenance.isoformat() == '2024-02-29T00:00:00'
    name = row.image_filename.removeprefix('v2:'); path = root / name
    assert path.is_file() and len(list(root.iterdir())) == 1
    original = path.read_bytes()
    assert root.stat().st_mode & 0o777 == 0o700 and path.stat().st_mode & 0o777 == 0o600
    guest = app.test_client()
    asset = guest.get('/api/v2/forms/aircraft-images/' + name)
    assert asset.status_code == 200 and asset.data == original and asset.mimetype == 'image/png'
    assert 'immutable' in asset.headers['Cache-Control'] and asset.headers['X-Content-Type-Options'] == 'nosniff'
    head = guest.head('/api/v2/forms/aircraft-images/' + name)
    assert head.status_code == 200 and head.data == b''
    token = csrf(client.get('/admin/aircraft/' + str(identifier) + '/edit'))
    edited = client.post('/api/v2/forms/admin/aircraft/' + str(identifier) + '/edit', data=dict(csrf_token=token, registration='9V-ABC', make='Owned', model='Factory', status='available', rate_per_hour='0', hobbs_time='', last_maintenance='', image_action='remove'))
    assert edited.status_code == 201
    db.session.expire_all(); row = db.session.get(models.Aircraft, identifier)
    assert row.hobbs_time is None and row.last_maintenance is None and row.image_filename == 'v2:none'
    assert row.year == 1900 and row.time_to_next_oil_change == 0 and row.time_to_next_100hr == -2.5
    token = csrf(client.get('/admin/aircraft'))
    deleted = client.post('/api/v2/forms/admin/aircraft/' + str(identifier) + '/delete', data=dict(csrf_token=token, confirm='delete'))
    assert deleted.status_code == 201 and models.Aircraft.query.count() == 0
    assert path.read_bytes() == original
