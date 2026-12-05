"""Full-base renderer for the private synthetic account fixture only.

No listener, normal factory, provider, credential acquisition or network controls.
Unexecuted navigation builders derive from actual route declarations.
"""

def configure(f, app_dir):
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
    critical={'admin.users','admin.instructors','admin.create_user','admin.edit_user','bounded_forms.admin_account_create','bounded_forms.admin_account_edit','bounded_forms.admin_account_delete','static'}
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
    for name in ['base.html','admin/user_form.html','admin/user_list.html','admin/instructor_list.html','admin/_account_list.html','includes/decision-explanation.html']:
     path=a/'app/templates'/name
     if not path.exists():raise RuntimeError('Missing actual template '+name)
     template=Environment().parse(path.read_text())
     for call in template.find_all(nodes.Call):
      if isinstance(call.node,nodes.Name) and call.node.name=='url_for' and call.args and isinstance(call.args[0],nodes.Const):
       endpoint=call.args[0].value
       if endpoint not in known and endpoint in declared:
        f.app.add_url_rule(actual_paths[endpoint],endpoint=endpoint,build_only=True);known.add(endpoint);builders.append(endpoint)


    f.db.session.get(f.models.User,1).status='historical-status'
    f.db.session.get(f.models.User,1).certificates='Preserved historical pilot certificate'
    f.db.session.get(f.models.User,2).student_id='PRIOR-STUDENT'
    f.db.session.add(f.models.User(id=4,email='long.'+'e'*95+'@example.com',first_name='N'*64,last_name='L'*64,role='student',is_admin=False,is_instructor=False,status='pending'))
