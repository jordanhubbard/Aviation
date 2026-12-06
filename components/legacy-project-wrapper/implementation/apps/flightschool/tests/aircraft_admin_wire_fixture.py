"""Private fleet transport qualifier; owned loopback, stdin-only controls."""
import base64,hashlib,importlib.util,json,os,stat,sys,threading
from datetime import datetime,timedelta
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from PIL import Image
from sqlalchemy import event,select
from werkzeug.serving import make_server
APP=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('owned_fleet_http_source',APP/'tests/aircraft_admin_source.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);f=m.Fixture()
full_base=os.environ.get('AVIATION_FLEET_FULL_BASE')=='1'
if full_base:
 renderer=m.module('owned_fleet_full_renderer',APP/'tests/aircraft_admin_rendering.py')
 renderer.configure(f,APP)
f.db.session.add(f.models.Booking(id=1,student_id=1,instructor_id=2,aircraft_id=1,start_time=datetime(2030,1,1),end_time=datetime(2030,1,1)+timedelta(hours=1),status='cancelled',notes='Owned fleet reference'))
f.db.session.commit()
precommit_fault=False;postcommit_fault=False;secure_scheme=False;upstream_rate=False
@event.listens_for(f.db.session,'before_flush')
def fail_before_flush(session,context,instances):
 if precommit_fault and any(isinstance(row,f.models.Aircraft)for row in list(session.new)+list(session.dirty)+list(session.deleted)):raise RuntimeError('Owned fleet flush fault')
original_commit=f.db.session.commit
def controlled_commit():
 original_commit()
 if postcommit_fault:raise RuntimeError('Owned failure after fleet commit')
f.db.session.commit=controlled_commit

def rows():
 f.db.session.expire_all();result={}
 for table in f.db.metadata.sorted_tables:
  result[table.name]=[]
  for row in f.db.session.execute(select(table).order_by(*table.primary_key.columns)).mappings():
   item={}
   for key,value in row.items():
    if key=='password_hash':item['passwordHashSHA256']=hashlib.sha256(value.encode()).hexdigest()if value else None
    elif key=='id'or key.endswith('_id'):item[key]=str(value)if value is not None else None
    else:item[key]=value.isoformat()if hasattr(value,'isoformat')else value
   result[table.name].append(item)
 return result

def photos():
 return [dict(name=p.name,bytes=p.stat().st_size,mode=stat.S_IMODE(p.stat().st_mode),links=p.stat().st_nlink,sha256=hashlib.sha256(p.read_bytes()).hexdigest())for p in sorted(f.root.iterdir())]if f.root.exists()else []
def observe():return dict(rows=rows(),photos=photos(),photoRootMode=stat.S_IMODE(f.root.stat().st_mode)if f.root.exists()else None)
def identity(actor=3):
 f.login(actor);token=f.get('/fixture-token').get_data(as_text=True)
 return dict(session=f.client.get_cookie('session').value,csrf=token)
def image(kind):
 size={'small':(16,12),'area':(4001,4001),'wide':(8193,1),'response':(1300,1100)}[kind];data=BytesIO()
 if kind=='response':
  from random import Random
  pixels=Image.frombytes('RGB',size,Random(771).randbytes(size[0]*size[1]*3))
 else:pixels=Image.new('RGB',size,'navy')
 with pixels:pixels.save(data,format='PNG')
 return dict(body_base64=base64.b64encode(data.getvalue()).decode(),bytes=len(data.getvalue()),dimensions=size)
def owned_wsgi(environ,start_response):
 if environ.get('PATH_INFO','').lstrip('/')=='fixture-token':
  body=b'Private fixture controls are stdin only.'
  start_response('404 Not Found',[('Content-Type','text/plain'),('Content-Length',str(len(body)))]);return [body]
 if secure_scheme:environ['wsgi.url_scheme']='https'
 if upstream_rate:
  body=b'{"status":"error","message":"Owned upstream rate refusal"}'
  start_response('429 Too Many Requests',[('Content-Type','application/json'),('Content-Length',str(len(body))),('Retry-After','9')]);return [body]
 with patch.dict(sys.modules,f.bindings):return f.app(environ,start_response)
def reply(value):print(json.dumps(value),flush=True)
owner=identity();photo_home=f.photo_home.name
server=make_server('127.0.0.1',0,owned_wsgi,threaded=False);thread=threading.Thread(target=server.serve_forever);thread.start()
reply(dict(ready=True,syntheticOnly=True,database=f.app.config['SQLALCHEMY_DATABASE_URI'],origin='http://127.0.0.1:'+str(server.server_port),**observe(),**owner))
try:
 for line in sys.stdin:
  command=json.loads(line);action=command['action']
  if action=='observe':reply(observe())
  elif action=='identity':reply(identity(command.get('actor',3)))
  elif action=='panels'and full_base:
   kind=command['kind']
   if kind=='empty':
    for table in reversed(f.db.metadata.sorted_tables):
     if table is not f.models.User.__table__:f.db.session.execute(table.delete())
   elif kind in {'mixed','no-match'}:
    fleet=f.models.Aircraft.query.order_by(f.models.Aircraft.id).all();assert fleet
    for row in fleet:row.status='available';row.time_to_next_oil_change=None;row.time_to_next_100hr=None
    if kind=='mixed':fleet[0].status='maintenance';fleet[0].time_to_next_oil_change=0;fleet[0].time_to_next_100hr=-2.5
   else:raise RuntimeError('Private fleet panel mode refused')
   f.db.session.commit();reply(observe())
  elif action=='image':reply(image(command.get('kind','small')))
  elif action=='fault':precommit_fault=bool(command['enabled']);reply(dict(ok=True))
  elif action=='postcommit':postcommit_fault=bool(command['enabled']);reply(dict(ok=True))
  elif action=='rate':upstream_rate=bool(command['enabled']);reply(dict(ok=True,syntheticUpstreamOnly=True))
  elif action=='secure':secure_scheme=bool(command['enabled']);reply(dict(ok=True,schemeOnly=True,tlsHandshakeQualified=False))
  elif action=='stop':break
  else:raise RuntimeError('Private fleet fixture command refused')
finally:
 server.shutdown();thread.join(timeout=5);assert not thread.is_alive();server.server_close();final=observe();event.remove(f.db.session,'before_flush',fail_before_flush);f.db.session.commit=original_commit;f.close();reply(dict(listenerClosed=True,**final,ownedPhotoRootRemoved=not Path(photo_home).exists(),normalShutdown=True))
