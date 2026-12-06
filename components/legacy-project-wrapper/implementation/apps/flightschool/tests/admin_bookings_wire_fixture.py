"""Private admin_booking qualifier: synthetic SQLite, owned loopback, stdin controls."""
import importlib.util
import json
import hashlib
from datetime import date, datetime
import os
from pathlib import Path
import sys
import threading
from unittest.mock import patch
from sqlalchemy import Column, ForeignKey, Integer, Table, event
from werkzeug.serving import make_server

APP = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('owned_admin_booking_http_source', APP / 'tests/admin_bookings_source.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
f = m.Fixture()
server = thread = None
listener_installed = patched_commit = ready_sent = False
precommit_fault = postcommit_fault = secure_scheme = upstream_rate = False
original_commit = f.db.session.commit


def observe():
    def normalized(value):
        if isinstance(value, (date, datetime)): return value.isoformat()
        if isinstance(value, dict): return {k: normalized(v) for k,v in value.items()}
        if isinstance(value, (tuple,list)): return [normalized(v) for v in value]
        return value
    rows = normalized(f.snapshot())
    for records in rows.values():
        for record in records:
            for key, value in record.items():
                if value is not None and any(marker in key.lower() for marker in ['password','secret','token','api_key']):
                    record[key] = {'sha256': hashlib.sha256(str(value).encode()).hexdigest()}
                elif key == 'id' or key.endswith('_id'):
                    record[key] = str(value) if value is not None else None
    return dict(rows=rows)


def identity(actor=3):
    if type(actor) is not int or actor not in {0, 1, 2, 3, 4}:
        raise RuntimeError('Private admin_booking actor refused')
    f.login(actor)
    token = f.get('/fixture-token').get_data(as_text=True)
    return dict(session=f.client.get_cookie('session').value, csrf=token)


def fail_before_flush(session, context, instances):
    if precommit_fault and any(isinstance(row, f.models.Booking) for row in list(session.new) + list(session.dirty) + list(session.deleted)):
        raise RuntimeError('Owned admin_booking flush fault')


def controlled_commit():
    original_commit()
    if postcommit_fault:
        raise RuntimeError('Owned failure after admin_booking commit')


def owned_wsgi(environ, start_response):
    if environ.get('PATH_INFO', '').lstrip('/') == 'fixture-token':
        body = b'Private fixture controls are stdin only.'
        start_response('404 Not Found', [('Content-Type', 'text/plain'), ('Content-Length', str(len(body)))])
        return [body]
    if secure_scheme:
        environ['wsgi.url_scheme'] = 'https'
    if upstream_rate:
        body = b'{"status":"error","message":"Owned upstream rate refusal"}'
        start_response('429 Too Many Requests', [('Content-Type', 'application/json'), ('Content-Length', str(len(body))), ('Retry-After', '9')])
        return [body]
    with patch.dict(sys.modules, f.bindings):
        return f.app(environ, start_response)


def reply(value):
    print(json.dumps(value), flush=True)


try:
    f.db.session.add(f.models.User(id=4, email='owned-inactive@example.invalid', first_name='Owned', last_name='Inactive', role='admin', status='inactive', is_admin=True, is_instructor=False))
    f.db.session.commit()
    f.seed(id=0, status='legacy-readonly')
    f.seed(id=1)
    f.seed(id=2, aircraft_id=2, status='legacy-state', notes='Imported\r\nnotes')
    f.seed(id=3, status='completed')
    f.seed(id=9007199254740993)
    table = Table('owned_booking_reference', f.db.metadata, Column('id', Integer, primary_key=True), Column('booking_id', Integer, ForeignKey('booking.id'), nullable=True))
    table.create(f.db.engine)
    f.db.session.execute(table.insert().values(id=1, booking_id=1))
    f.db.session.commit()
    full_base = os.environ.get('AVIATION_ADMIN_BOOKING_FULL_BASE') == '1'
    if full_base:
        renderer = m.module('owned_admin_booking_full_renderer', APP / 'tests/admin_bookings_rendering.py')
        renderer.configure(f, APP)
    event.listen(f.db.session, 'before_flush', fail_before_flush)
    listener_installed = True
    f.db.session.commit = controlled_commit
    patched_commit = True
    owner = identity()
    server = make_server('127.0.0.1', 0, owned_wsgi, threaded=False)
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    reply(dict(ready=True, syntheticOnly=True, database=f.app.config['SQLALCHEMY_DATABASE_URI'], origin='http://127.0.0.1:' + str(server.server_port), fullBase=full_base, renderShell=getattr(f, 'render_shell', None), **observe(), **owner))
    ready_sent = True
    for line in sys.stdin:
        command = json.loads(line)
        action = command['action']
        if action == 'observe':
            reply(observe())
        elif action == 'identity':
            reply(identity(command.get('actor', 3)))
        elif action in {'fault', 'postcommit', 'rate', 'secure'}:
            enabled = command['enabled']
            if type(enabled) is not bool:
                raise RuntimeError('Private admin_booking control requires a Boolean')
            if action == 'fault': precommit_fault = enabled
            elif action == 'postcommit': postcommit_fault = enabled
            elif action == 'rate': upstream_rate = enabled
            else: secure_scheme = enabled
            reply(dict(ok=True, syntheticOnly=True, schemeOnly=action == 'secure', tlsHandshakeQualified=False))
        elif action == 'empty' and full_base:
            if precommit_fault or postcommit_fault or secure_scheme or upstream_rate:
                raise RuntimeError('Private empty-state transform requires clear fault modes')
            f.db.session.execute(table.delete())
            f.db.session.execute(f.models.Booking.__table__.delete())
            f.db.session.commit()
            reply(dict(syntheticTransform='booking-only-empty', **observe()))
        elif action == 'stop':
            break
        else:
            raise RuntimeError('Private admin_booking fixture command refused')
finally:
    if thread is not None:
        if thread.is_alive(): server.shutdown()
        thread.join(timeout=5)
        assert not thread.is_alive()
    if server is not None: server.server_close()
    if listener_installed: event.remove(f.db.session, 'before_flush', fail_before_flush)
    if patched_commit: f.db.session.commit = original_commit
    try:
        final = observe()
    finally:
        f.close()
    if ready_sent:
        reply(dict(listenerClosed=True, normalShutdown=True, forbiddenEffects=f.unexpected_effects, **final))
