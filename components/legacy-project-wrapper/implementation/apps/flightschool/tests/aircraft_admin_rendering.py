"""Private School template/static/navigation shell and synthetic fleet renderer.

No normal factory/provider or HTTP controls. Critical exercised views are actual;
unexecuted navigation builders derive from literal source declarations.
"""

def configure_shell(f, app_dir, critical, template_names):
    import ast
    from flask import send_from_directory
    from jinja2 import ChoiceLoader,FileSystemLoader
    a=app_dir
    f.app.jinja_loader=FileSystemLoader(str(a/'app/templates'))
    context=dict(f.scope,app=f.app)
    factory=next(n for n in ast.parse((a/'app/__init__.py').read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='create_app')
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
    for name in template_names:
     path=a/'app/templates'/name
     if not path.exists():raise RuntimeError('Missing actual template '+name)
     template=Environment().parse(path.read_text())
     for call in template.find_all(nodes.Call):
      if isinstance(call.node,nodes.Name) and call.node.name=='url_for' and call.args and isinstance(call.args[0],nodes.Const):
       endpoint=call.args[0].value
       if endpoint not in known and endpoint in declared:
        f.app.add_url_rule(actual_paths[endpoint],endpoint=endpoint,build_only=True);known.add(endpoint);builders.append(endpoint)


    return dict(criticalRoutes=sorted(critical), staticEndpoint=static_endpoint, unexecutedBuilders=builders)


def configure(f, app_dir):
    configure_shell(f, app_dir, {'admin.aircraft','admin.create_aircraft','admin.edit_aircraft','bounded_forms.admin_aircraft_create','bounded_forms.admin_aircraft_edit','bounded_forms.admin_aircraft_delete','fixture_static'}, ['base.html','admin/aircraft_form.html','admin/aircraft.html','_bounded_form_status.html','includes/decision-explanation.html'])
    from datetime import date, datetime
    first=f.db.session.get(f.models.Aircraft,1)
    first.make='M'*50;first.model='L'*50;first.year=2099
    first.status='maintenance';first.category='imported-category';first.engine_type='electric';first.num_engines=7
    first.time_to_next_oil_change=0;first.time_to_next_100hr=-2.5
    first.last_maintenance=datetime(1,2,28,15,45,30)
    first.date_of_next_annual=date(999,3,1)
    first.image_filename='v2:none'
    second=f.db.session.get(f.models.Aircraft,2)
    second.status='available';second.time_to_next_oil_change=None;second.time_to_next_100hr=None
    second.image_filename='v2:none'
