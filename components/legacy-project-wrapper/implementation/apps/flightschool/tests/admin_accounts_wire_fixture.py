"""Private one-parent synthetic account HTTP qualifier; stdin-only controls."""
import hashlib,importlib.util,json,os,sys,threading
from datetime import datetime,timedelta
from pathlib import Path
from unittest.mock import patch
from sqlalchemy import event
from werkzeug.serving import make_server
APP=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('owned_account_http_source',APP/'tests/admin_accounts_source.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);f=m.Fixture()
if os.environ.get("AVIATION_ACCOUNT_FULL_BASE")=="1":
 renderer=m.module("owned_account_full_renderer",APP/"tests/admin_accounts_rendering.py")
 renderer.configure(f,APP)
f.db.session.add(f.models.Booking(id=1,student_id=1,instructor_id=2,aircraft_id=1,start_time=datetime(2030,1,1),end_time=datetime(2030,1,1)+timedelta(hours=1),status='cancelled',notes='Owned account reference'))
f.db.session.commit()
precommit_fault=False;postcommit_fault=False;secure_scheme=False;upstream_rate=False
@event.listens_for(f.db.session,'before_flush')
def fail_before_flush(session,context,instances):
 if precommit_fault and any(isinstance(row,f.models.User)for row in list(session.new)+list(session.dirty)+list(session.deleted)):raise RuntimeError('Owned account flush fault')
original_commit=f.db.session.commit
def controlled_commit():
 original_commit()
 if postcommit_fault:raise RuntimeError('Owned failure after account commit')
f.db.session.commit=controlled_commit

def rows():
 f.db.session.expire_all();result={}
 for name,model in [('users',f.models.User),('bookings',f.models.Booking)]:
  result[name]=[]
  for row in model.query.order_by(model.id):
   item={}
   for column in model.__table__.columns:
    value=getattr(row,column.name)
    if column.name=='password_hash':item['passwordHashSHA256']=hashlib.sha256(value.encode()).hexdigest()if value else None
    elif column.name=='id' or column.name.endswith('_id'):item[column.name]=str(value)if value is not None else None
    else:item[column.name]=value.isoformat()if hasattr(value,'isoformat')else value
   result[name].append(item)
 return result

def identity(actor=3):
 f.login(actor);token=f.get('/fixture-token').get_data(as_text=True)
 return dict(session=f.client.get_cookie('session').value,csrf=token)

def owned_wsgi(environ,start_response):
 # WSGI decodes PATH_INFO; Werkzeug also folds leading slashes when matching.
 if environ.get('PATH_INFO','').lstrip('/')=='fixture-token':
  body=b'Private fixture controls are stdin only.'
  start_response('404 Not Found',[('Content-Type','text/plain'),('Content-Length',str(len(body)))]);return [body]
 if secure_scheme:environ['wsgi.url_scheme']='https'
 if upstream_rate:
  body=b'{"status":"error","message":"Owned upstream rate refusal"}'
  start_response('429 Too Many Requests',[('Content-Type','application/json'),('Content-Length',str(len(body))),('Retry-After','9')]);return [body]
 with patch.dict(sys.modules,f.bindings):return f.app(environ,start_response)

def reply(value):print(json.dumps(value),flush=True)
owner=identity();server=make_server('127.0.0.1',0,owned_wsgi,threaded=False);thread=threading.Thread(target=server.serve_forever);thread.start()
reply(dict(ready=True,syntheticOnly=True,database=f.app.config['SQLALCHEMY_DATABASE_URI'],origin='http://127.0.0.1:'+str(server.server_port),rows=rows(),**owner))
try:
 for line in sys.stdin:
  command=json.loads(line);action=command['action']
  if action=='observe':reply(dict(rows=rows()))
  elif action=='identity':reply(identity(command.get('actor',3)))
  elif action=='fault':precommit_fault=bool(command['enabled']);reply(dict(ok=True))
  elif action=='postcommit':postcommit_fault=bool(command['enabled']);reply(dict(ok=True))
  elif action=='rate':upstream_rate=bool(command['enabled']);reply(dict(ok=True,syntheticUpstreamOnly=True))
  elif action=='secure':secure_scheme=bool(command['enabled']);reply(dict(ok=True,schemeOnly=True,tlsHandshakeQualified=False))
  elif action=='stop':break
  else:raise RuntimeError('Private account fixture command refused')
finally:
 server.shutdown();thread.join(timeout=5);assert not thread.is_alive();server.server_close();final=rows();event.remove(f.db.session,'before_flush',fail_before_flush);f.db.session.commit=original_commit;f.close();reply(dict(listenerClosed=True,rows=final,normalShutdown=True))
