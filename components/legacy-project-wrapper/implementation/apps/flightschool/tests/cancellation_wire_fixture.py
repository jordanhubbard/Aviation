"""Private synthetic cancellation HTTP fixture; parent-owned stdin control only.

Actual selected source, ephemeral loopback and in-memory SQLite. No normal
application factory, credential loader, real records or provider acquisition.
"""
from pathlib import Path
import ast,importlib.util,json,os,sys,threading,hashlib
from flask import send_from_directory
from jinja2 import ChoiceLoader,FileSystemLoader
from werkzeug.serving import make_server
a=Path(__file__).resolve().parents[1];selected=a;mode='current';server_zone=sys.argv[1] if len(sys.argv)==2 else 'UTC';assert server_zone in {'UTC','America/Los_Angeles','Pacific/Auckland'};os.environ['FLIGHTSCHOOL_TIMEZONE']=server_zone
def module(name,path):
 spec=importlib.util.spec_from_file_location(name,path);value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
m=module('owned_full_v2_source',a/'tests/bounded_forms_source.py');f=m.Fixture();runtime=module('owned_actual_school_datetime',selected/'app/utils/datetime_utils.py')
for name in ['utcnow','to_utc','from_utc','format_datetime','as_stored_utc']:
 if hasattr(runtime,name):f.scope[name]=getattr(runtime,name)
loaders=[FileSystemLoader(str(selected/'app/templates'))]
if selected!=a:loaders.append(FileSystemLoader(str(a/'app/templates')))
f.app.jinja_loader=ChoiceLoader(loaders)
f.scope['render_template']=__import__('flask',fromlist=['render_template']).render_template
image_inputs={}
def retained_image(filename,make=None,model=None):
 root=a/'app/static/images/aircraft';name=filename if filename and Path(filename).name==filename and (root/filename).is_file() else 'default.jpg';path=root/name
 if not path.is_file() or path.is_symlink():raise RuntimeError('Owned retained image is missing or unsafe')
 image_inputs[name]=hashlib.sha256(path.read_bytes()).hexdigest();return 'images/aircraft/'+name
# Image acquisition is outside the clock/form scope. Resolve retained assets
# read-only instead of running the model's download/write-capable provider helper.
f.scope['ensure_aircraft_image']=retained_image

context=dict(f.scope,app=f.app)
factory=next(n for n in ast.parse((selected/'app/__init__.py').read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='create_app')
functions=[n for n in factory.body if isinstance(n,ast.FunctionDef) and n.name in {'inject_datetime','format_datetime','format_utc_iso'}]
exec(compile(ast.Module(body=functions,type_ignores=[]),'<actual-pure-context-and-format-filters>','exec'),context)
static_endpoint='static' if not any(rule.endpoint=='static' for rule in f.app.url_map.iter_rules()) else 'fixture_static'
f.app.add_url_rule('/static/<path:filename>',endpoint=static_endpoint,view_func=lambda filename:send_from_directory(a/'app/static',filename))
# Derive unexecuted navigation paths from actual Blueprint/registration literals.
registration_prefixes={}
for node in ast.walk(factory):
 if isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr=='register_blueprint' and node.args and isinstance(node.args[0],ast.Attribute):
  for keyword in node.keywords:
   if keyword.arg=='url_prefix' and isinstance(keyword.value,ast.Constant):registration_prefixes[node.args[0].attr]=keyword.value.value
actual_paths={}
for source in sorted((a/'app/routes').glob('*.py')):
 tree=ast.parse(source.read_text());blueprints={}
 for node in tree.body:
  if isinstance(node,ast.Assign) and isinstance(node.value,ast.Call) and isinstance(node.value.func,ast.Name) and node.value.func.id=='Blueprint' and node.value.args and isinstance(node.value.args[0],ast.Constant):
   for target in node.targets:
    if isinstance(target,ast.Name):
     prefix=next((keyword.value.value for keyword in node.value.keywords if keyword.arg=='url_prefix' and isinstance(keyword.value,ast.Constant)),'')
     blueprints[target.id]=(node.value.args[0].value,registration_prefixes.get(target.id,prefix))
 for node in tree.body:
  if isinstance(node,ast.FunctionDef):
   for decorator in node.decorator_list:
    if isinstance(decorator,ast.Call) and isinstance(decorator.func,ast.Attribute) and decorator.func.attr=='route' and isinstance(decorator.func.value,ast.Name) and decorator.func.value.id in blueprints and decorator.args and isinstance(decorator.args[0],ast.Constant):
     bp,prefix=blueprints[decorator.func.value.id];endpoint=next((keyword.value.value for keyword in decorator.keywords if keyword.arg=='endpoint' and isinstance(keyword.value,ast.Constant)),node.name)
     actual_paths.setdefault(bp+'.'+endpoint,prefix.rstrip('/')+'/'+decorator.args[0].value.lstrip('/'))
known={rule.endpoint for rule in f.app.url_map.iter_rules()}
for endpoint in ['main.index','auth.account_settings','auth.documents','auth.flight_logs','auth.logout','admin.dashboard','admin.users','admin.aircraft','admin.bookings','admin.maintenance_records','admin.squawks','admin.endorsements','admin.documents','admin.weather_minima','admin.audit_logs','instructor.dashboard','instructor.students']:
 if endpoint not in known:f.app.add_url_rule(actual_paths[endpoint],endpoint=endpoint,build_only=True)
if 'booking.recurring_booking_record' not in known:f.app.add_url_rule('/recurring-bookings/<recurring_id>',endpoint='booking.recurring_booking_record',build_only=True)
# Resolve only unexecuted URL builders whose Blueprint/function owner is
# statically declared. Never invent or stub any route exercised by this fixture.
critical={'booking.create_booking','booking.dashboard','booking.recurring_bookings','booking.waitlist','bounded_forms.create_booking','bounded_forms.create_recurring','bounded_forms.create_recurring_schedule','bounded_forms.join_waitlist','booking.cancel_booking','static'}
assert all(any(rule.endpoint==endpoint and not rule.build_only for rule in f.app.url_map.iter_rules()) for endpoint in critical)
declared=set()
for source in sorted((a/'app/routes').glob('*.py')):
 tree=ast.parse(source.read_text());blueprints={}
 for node in tree.body:
  if isinstance(node,ast.Assign) and isinstance(node.value,ast.Call) and isinstance(node.value.func,ast.Name) and node.value.func.id=='Blueprint' and node.value.args and isinstance(node.value.args[0],ast.Constant):
   for target in node.targets:
    if isinstance(target,ast.Name):blueprints[target.id]=node.value.args[0].value
 for node in tree.body:
  if isinstance(node,ast.FunctionDef):
   for decorator in node.decorator_list:
    if isinstance(decorator,ast.Call) and isinstance(decorator.func,ast.Attribute) and decorator.func.attr=='route' and isinstance(decorator.func.value,ast.Name) and decorator.func.value.id in blueprints:
     endpoint=next((keyword.value.value for keyword in decorator.keywords if keyword.arg=='endpoint' and isinstance(keyword.value,ast.Constant)),node.name)
     declared.add(blueprints[decorator.func.value.id]+'.'+endpoint)
from jinja2 import Environment,nodes
builders=[];known={rule.endpoint for rule in f.app.url_map.iter_rules()}
for name in ['base.html','booking/book.html','booking/dashboard.html','booking/recurring_bookings.html','_recurring_manager.html','booking/waitlist.html','includes/decision-explanation.html','errors/500.html']:
 path=selected/'app/templates'/name
 if not path.exists():path=a/'app/templates'/name
 template=Environment().parse(path.read_text())
 for call in template.find_all(nodes.Call):
  if isinstance(call.node,nodes.Name) and call.node.name=='url_for' and call.args and isinstance(call.args[0],nodes.Const):
   endpoint=call.args[0].value
   if endpoint not in known and endpoint in declared:
    f.app.add_url_rule(actual_paths[endpoint],endpoint=endpoint,build_only=True);known.add(endpoint);builders.append(endpoint)
def snapshot():
 saved=f.read_fault;f.read_fault=False
 try:
  value=f.snapshot()
  value['flight_log']=[{column.name:(item.isoformat() if hasattr(item,'isoformat') else dict(binarySHA256=hashlib.sha256(item).hexdigest(),binaryBytes=len(item)) if isinstance(item,bytes) else item)for column in f.models.FlightLog.__table__.columns for item in [getattr(row,column.name)]}for row in f.models.FlightLog.query.order_by(f.models.FlightLog.id)]
  value['display_inputs']={'aircraft':[{'id':row.id,'make':row.make,'model':row.model,'status':row.status}for row in f.models.Aircraft.query.order_by(f.models.Aircraft.id)],'users':[{'id':row.id,'first_name':row.first_name,'last_name':row.last_name,'email':row.email}for row in f.models.User.query.order_by(f.models.User.id)]}
  return value
 finally:f.read_fault=saved
def digest():return hashlib.sha256(json.dumps(snapshot(),sort_keys=True,default=str).encode()).hexdigest()
def identity(actor=1):
 f.login(actor);token=f.get('/fixture-token').get_data(as_text=True);return dict(session=f.client.get_cookie('session').value,csrf=token)
dashboard_now=runtime.utcnow().replace(microsecond=0);f.scope['utcnow']=lambda:dashboard_now
dashboard_read_fault=False
from sqlalchemy import event
@event.listens_for(f.db.engine,'before_cursor_execute')
def fail_dashboard(connection,cursor,statement,parameters,context,executemany):
 if dashboard_read_fault and __import__('flask').has_request_context() and __import__('re').search(r'FROM\s+flight_log',statement,__import__('re').I):raise RuntimeError('Owned dashboard log read refusal')
# Register the actual data-free School schema controller for transport discovery.
f.app.root_path=str(a/'app')
admin_tree=ast.parse((a/'app/routes/admin.py').read_text())
selected_admin=[node for node in admin_tree.body if isinstance(node,ast.FunctionDef) and node.name in {'_audit_response','audit_openapi'} or isinstance(node,ast.Assign) and any(isinstance(target,ast.Name) and target.id=='admin_bp' for target in node.targets)]
admin_scope=dict(f.scope,Path=Path,send_file=__import__('flask').send_file)
exec(compile(ast.Module(body=selected_admin,type_ignores=[]),'<actual-public-school-schema>','exec'),admin_scope)
f.app.register_blueprint(admin_scope['admin_bp'],url_prefix='/admin')

assert all(rule.endpoint in declared for rule in f.app.url_map.iter_rules() if rule.build_only), 'Undeclared unexecuted navigation builder'
cancel_fault=False
@event.listens_for(f.db.session,'before_flush')
def refuse_cancel(session,context,instances):
 if cancel_fault and any(isinstance(row,f.models.Booking)for row in session.dirty):raise RuntimeError('Owned cancellation storage failure')
for ident in range(1,8):
 f.db.session.add(f.models.Booking(id=ident,student_id=2 if ident==6 else 1,instructor_id=2 if ident==2 else None,aircraft_id=1,start_time=dashboard_now.replace(tzinfo=None)+__import__('datetime').timedelta(days=ident),end_time=dashboard_now.replace(tzinfo=None)+__import__('datetime').timedelta(days=ident,hours=1),status='confirmed' if ident==7 else 'pending',notes='Synthetic private booking '+str(ident)))
f.db.session.commit()
secure_scheme=False
def owned_wsgi(environ,start_response):
 if secure_scheme:environ['wsgi.url_scheme']='https'
 return f.app(environ,start_response)
before=digest();owner=identity();server=make_server('127.0.0.1',0,owned_wsgi,threaded=True);thread=threading.Thread(target=server.serve_forever);thread.start()
def reply(value):print(json.dumps(value),flush=True)
reply(dict(ready=True,syntheticOnly=True,database=f.app.config['SQLALCHEMY_DATABASE_URI'],origin='http://127.0.0.1:'+str(server.server_port),**owner,recordSHA256=before,rows=snapshot(),scope='Actual selected routes/decorators/models/full base/static, pure runtime clock, owned SQLite/session/CSRF and read-only image adapter. No normal factory/provider/deployed claim.'))
try:
 for line in sys.stdin:
  command=json.loads(line);action=command['action']
  if action=='observe':reply(dict(recordSHA256=digest(),rows=snapshot()))
  elif action=='identity':reply(identity(command.get('actor',1)))
  elif action=='fault':cancel_fault=command['enabled'];reply(dict(ok=True))
  elif action=='secure':secure_scheme=command['enabled'];reply(dict(ok=True,schemeOnly=True,tlsHandshakeQualified=False))
  elif action=='stop':break
  else:raise RuntimeError('Private fixture command refused')
finally:
 server.shutdown();thread.join(timeout=5);assert not thread.is_alive();server.server_close();final=digest();rows=snapshot();f.close();reply(dict(listenerClosed=True,recordSHA256=final,rows=rows,retainedImageInputs=image_inputs,imageProviderHelperExercised=False))
