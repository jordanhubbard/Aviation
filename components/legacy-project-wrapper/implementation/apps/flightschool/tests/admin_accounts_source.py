"""Actual v2 account module/routes/models/admission with synthetic in-memory SQLite.
No normal factory, listener, account store, provider or credential acquisition.
Model startup imports use the existing selected-source fixture; actual account
module imports receive that owned db/User, with temporary import bindings only.
Templates use their real source with an explicitly minimal base, not whole-page proof.
"""
import ast
import importlib.util
import json
import os
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
from flask import render_template, send_file
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import event
from werkzeug.security import check_password_hash, generate_password_hash
from wtforms import StringField, PasswordField, BooleanField
from wtforms.validators import Email
from flask_login import login_user

APP=Path(__file__).resolve().parents[1]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
bounded=module('owned_admin_v2_source',APP/'tests/bounded_forms_source.py')

class Fixture(bounded.Fixture):
    def __init__(self):
        super().__init__()
        self.scope.update(render_template=render_template,check_password_hash=check_password_hash,generate_password_hash=generate_password_hash,send_file=send_file)
        self.app.jinja_loader=ChoiceLoader([DictLoader({'base.html':'<!doctype html><html><head><title>{% block title %}{% endblock %}</title></head><body>{% block content %}{% endblock %}</body></html>'}),FileSystemLoader(str(APP/'app/templates'))])
        source=APP/'app/routes/admin.py';names={'admin_required','users','instructors','create_user','edit_user','_audit_response','audit_openapi'}
        nodes=[n for n in ast.parse(source.read_text()).body if isinstance(n,ast.FunctionDef)and n.name in names or isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='admin_bp'for t in n.targets)]
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-admin-account-page-routes>','exec'),self.scope)
        self.app.root_path=str(APP/'app')
        self.app.register_blueprint(self.scope['admin_bp'],url_prefix='/admin')
        self.app.add_url_rule('/',endpoint='main.index',build_only=True)
        self.app.add_url_rule('/admin/dashboard',endpoint='admin.dashboard',build_only=True)
        app=ModuleType('app');app.__path__=[str(APP/'app')];app.db=self.db
        models=ModuleType('app.models');models.User=self.models.User
        self.bindings={'app':app,'app.models':models}
        with patch.dict(sys.modules,self.bindings):
            spec=importlib.util.spec_from_file_location('app.account_management',APP/'app/account_management.py')
            self.accounts=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.accounts)
        self.bindings['app.account_management']=self.accounts
        # Replace the inherited fixture-only login URL with the actual retained
        # LoginForm and login Blueprint declaration/function, before first request.
        self.scope.update(StringField=StringField,PasswordField=PasswordField,BooleanField=BooleanField,Email=Email,login_user=login_user)
        login_form=next(n for n in ast.parse((APP/'app/forms.py').read_text()).body if isinstance(n,ast.ClassDef)and n.name=='LoginForm')
        exec(compile(ast.Module(body=[login_form],type_ignores=[]),'<actual-school-login-form>','exec'),self.scope)
        # Retain the inherited GET rule as an alias to the actual login view.
        # Register the actual Blueprint GET/POST declaration without cloning
        # unrelated Flask Rules or losing provide_automatic_options metadata.
        self.app.view_functions.pop('auth.login')
        auth_nodes=[n for n in ast.parse((APP/'app/routes/auth.py').read_text()).body if isinstance(n,ast.FunctionDef)and n.name=='login' or isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='auth_bp'for t in n.targets)]
        exec(compile(ast.Module(body=auth_nodes,type_ignores=[]),'<actual-school-login-route>','exec'),self.scope)
        self.app.register_blueprint(self.scope['auth_bp'],url_prefix='/auth')
        self.app.add_url_rule('/auth/register',endpoint='auth.register',build_only=True)
        self.login(3)
    def open(self,path,**kwargs):
        with patch.dict(sys.modules,self.bindings),self.app.app_context():return self.client.open(path,**kwargs)
    def get(self,path):
        if not hasattr(self,'bindings'):return super().get(path)
        return self.open(path,method='GET')
    def post_account(self,kind='create',identifier=1,*,raw=None,csrf=True,**changes):
        path='/api/v2/forms/admin/users'+(''if kind=='create'else '/'+str(identifier)+'/'+kind)
        values=dict(role='student',email='owned-new@example.com',first_name='Owned',last_name='Account',phone='+000',status='active',student_id='OWNED-1',password='owned-account-password-123') if kind!='delete'else dict(confirm='delete')
        values.update(changes)
        headers={}
        if csrf:headers['X-CSRFToken']=self.get('/fixture-token').get_data(as_text=True)if csrf is True else csrf
        return self.open(path,method='POST',data=urlencode(values)if raw is None else raw,headers=headers,content_type='application/x-www-form-urlencoded')
    def users(self):
        self.db.session.expire_all()
        return [{column.name:getattr(row,column.name)for column in row.__table__.columns}for row in self.models.User.query.order_by(self.models.User.id)]

class Accounts(unittest.TestCase):
    def fixture(self):f=Fixture();self.addCleanup(f.close);return f
    def assert_refused(self,f,expected_code,**kwargs):
        before=f.users();response=f.post_account(**kwargs);self.assertEqual(response.status_code,expected_code);self.assertEqual(f.users(),before);return response
    def test_explicit_student_fields_and_password_round_trip(self):
        f=self.fixture();response=f.post_account(status='on_leave');self.assertEqual(response.status_code,201)
        row=f.models.User.query.filter_by(email='owned-new@example.com').one()
        self.assertEqual((row.role,row.is_instructor,row.is_admin,row.status,row.student_id,row.phone),('student',False,False,'on_leave','OWNED-1','+000'))
        self.assertFalse(row.is_active);self.assertTrue(row.check_password('owned-account-password-123'));self.assertLessEqual(len(row.password_hash),128)
        self.assertEqual(response.get_json(),dict(status='success',outcome='saved',message='Account change saved. Review the current user list.',next='/admin/users'))
        self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
    def test_instructor_role_certificates_and_blank_unique_student_id(self):
        f=self.fixture()
        self.assertEqual(f.post_account(role='instructor',student_id='',certificates='CFI').status_code,201)
        row=f.models.User.query.filter_by(email='owned-new@example.com').one();self.assertEqual((row.role,row.is_instructor,row.is_admin,row.certificates,row.student_id),('instructor',True,False,'CFI',None))
        self.assertEqual(f.post_account(email='second@example.com',student_id='').status_code,201)
    def test_edit_persists_owned_fields_and_preserves_empty_password(self):
        f=self.fixture();row=f.db.session.get(f.models.User,1);row.password_hash=generate_password_hash('owned-original-password',method='pbkdf2:sha256:1000000');f.db.session.commit();old=row.password_hash
        self.assertEqual(f.post_account('edit',password='',status='inactive',phone='New',student_id='CHANGED').status_code,201)
        f.db.session.expire_all();row=f.db.session.get(f.models.User,1);self.assertEqual((row.status,row.phone,row.student_id,row.password_hash),('inactive','New','CHANGED',old))
    def test_edit_explicit_password_replaces_verifier_compatible_hash(self):
        f=self.fixture();self.assertEqual(f.post_account('edit').status_code,201);row=f.db.session.get(f.models.User,1);self.assertTrue(row.check_password('owned-account-password-123'));self.assertLessEqual(len(row.password_hash),128)
    def test_missing_short_long_and_nul_password_refuse_without_shared_fallback(self):
        f=self.fixture()
        for password in ['', 'short', 'x'*129]:
            with self.subTest(length=len(password)):self.assert_refused(f,422,password=password)
        self.assert_refused(f,400,raw='role=student&email=owned%40example.com&first_name=Owned&last_name=Test&status=active')
        self.assert_refused(f,400,password='owned-password-\x00-refused')
    def test_role_privilege_and_inconsistent_legacy_identity_refuse(self):
        f=self.fixture()
        for role in ['admin','', 'INSTRUCTOR']:
            self.assert_refused(f,422,role=role)
        self.assert_refused(f,400,is_admin='true')
        self.assert_refused(f,422,kind='edit',role='instructor',student_id='')
        row=f.db.session.get(f.models.User,1);row.is_instructor=True;f.db.session.commit();self.assert_refused(f,422,kind='edit')
    def test_cross_role_fields_and_invalid_status_refuse(self):
        f=self.fixture()
        for values in [dict(certificates='CFI'),dict(role='instructor'),dict(status='unknown-status'),dict(status='ACTIVE')]:self.assert_refused(f,422,**values)
    def test_field_lengths_controls_and_email_shape_refuse(self):
        f=self.fixture()
        for values in [dict(first_name='x'*65),dict(last_name=''),dict(phone='x'*21),dict(student_id='x'*21),dict(email='bad@@email'),dict(email='@domain'),dict(email='local@'),dict(email='has space@example.com'),dict(first_name='Owned\x01Control'),dict(role='instructor',student_id='',certificates='x'*201)]:
            with self.subTest(field=next(iter(values))):self.assert_refused(f,422,**values)
    def test_exact_duplicate_email_and_student_id_conflicts_rollback(self):
        f=self.fixture();self.assertEqual(f.post_account().status_code,201)
        self.assert_refused(f,409,student_id='OTHER');self.assert_refused(f,409,email='other@example.com')
        self.assertEqual(f.post_account(email='OTHER@example.com',student_id='').status_code,201)
    def test_signed_student_and_guest_cannot_mutate(self):
        f=self.fixture()
        for user,status in [(1,403),(2,403),(0,401)]:
            f.login(user)
            for kind in ['create','edit','delete']:self.assert_refused(f,status,kind=kind)
    def test_csrf_missing_invalid_and_foreign_session_refuse(self):
        f=self.fixture();old=f.get('/fixture-token').get_data(as_text=True);f.login(3)
        for value in [False,'owned-bad-csrf',old]:
            for kind in ['create','edit','delete']:self.assert_refused(f,400,csrf=value,kind=kind)
    def test_admin_target_and_missing_or_out_of_range_target_refuse(self):
        f=self.fixture()
        self.assert_refused(f,403,kind='delete',identifier=3)
        for kind in ['edit','delete']:
            for ident in [0,999,9223372036854775808]:self.assert_refused(f,404,kind=kind,identifier=ident)
    def test_admin_profile_self_edit_preserves_authority_and_unowned_fields(self):
        f=self.fixture();row=f.db.session.get(f.models.User,3);row.role='admin';row.student_id='Historic admin';row.certificates='Historic CFI';row.password_hash=generate_password_hash('old-admin-password',method='pbkdf2:sha256:1000000');f.db.session.commit();before=f.users();old=row.password_hash
        response=f.post_account('edit',3,role='admin',student_id='',certificates='',email='profile@example.com',phone='Profile phone',password='')
        self.assertEqual(response.status_code,201);expected=before;expected[2].update(email='profile@example.com',first_name='Owned',last_name='Account',phone='Profile phone');self.assertEqual(f.users(),expected);self.assertEqual(row.password_hash,old)
        html=f.get('/admin/user/3/edit').get_data(as_text=True);self.assertIn('Edit Administrator',html);self.assertNotIn('name="student_id"',html);self.assertNotIn('name="certificates"',html);self.assertIn('inactive prevents further',html)
        self.assertIn('Edit profile',f.get('/admin/users').get_data(as_text=True));self.assert_refused(f,403,kind='delete',identifier=3)
    def test_admin_profile_dual_flags_and_second_admin_are_preserved(self):
        f=self.fixture();other=f.models.User(id=4,email='other-admin@example.com',first_name='Other',last_name='Admin',role='instructor',is_admin=True,is_instructor=True,status='active',certificates='Historical CFI',student_id='Prior ID');f.db.session.add(other);f.db.session.commit();before=f.users()
        self.assertEqual(f.post_account('edit',4,role='instructor',student_id='',certificates='',email='other-admin@example.com',phone='Updated',password='new-admin-password').status_code,201);after=f.users();expected=before;expected[3].update(first_name='Owned',last_name='Account',phone='Updated',password_hash=after[3]['password_hash']);self.assertEqual(after,expected);self.assertTrue(other.check_password('new-admin-password'))
        for changes in [dict(role='admin'),dict(student_id='NEW'),dict(certificates='NEW')]:self.assert_refused(f,422,kind='edit',identifier=4,**changes)
        self.assert_refused(f,400,kind='edit',identifier=4,is_admin='false')
    def test_inconsistent_admin_identity_is_not_promoted_or_repaired(self):
        f=self.fixture();row=f.db.session.get(f.models.User,1);row.role='admin';f.db.session.commit();self.assert_refused(f,422,kind='edit',identifier=1,role='admin',student_id='');self.assert_refused(f,403,kind='delete',identifier=1)
    def test_admin_self_inactivation_prevents_subsequent_mutation(self):
        f=self.fixture();role=f.db.session.get(f.models.User,3).role
        self.assertEqual(f.post_account('edit',3,role=role,student_id='',certificates='',status='inactive',email='inactive-admin@example.com',password='').status_code,201)
        self.assert_refused(f,401)
    def test_no_reference_delete_requires_explicit_confirmation(self):
        f=self.fixture();self.assert_refused(f,422,kind='delete',identifier=2,confirm='no')
        self.assertEqual(f.post_account('delete',2).status_code,201);self.assertIsNone(f.db.session.get(f.models.User,2));self.assert_refused(f,404,kind='delete',identifier=2)
    def test_both_booking_foreign_key_roles_prevent_deletion(self):
        from datetime import datetime,timedelta
        for field in ['student_id','instructor_id']:
            with self.subTest(role=field):
                f=self.fixture();values=dict(id=1,student_id=1,aircraft_id=1,start_time=datetime(2030,1,1),end_time=datetime(2030,1,1)+timedelta(hours=1),status='cancelled');values[field]=2
                f.db.session.add(f.models.Booking(**values));f.db.session.commit();self.assert_refused(f,409,kind='delete',identifier=2);self.assertEqual(f.models.Booking.query.count(),1)
    def test_other_mapped_reference_prevents_deletion(self):
        f=self.fixture();f.db.session.add(f.models.Squawk(aircraft_id=1,reported_by_id=2,description='Owned reference',status='open',ground_airplane=False));f.db.session.commit();self.assert_refused(f,409,kind='delete',identifier=2)
    def test_precommit_fault_is_unconfirmed_fixed_and_rolled_back(self):
        f=self.fixture();before=f.users()
        def fail(session,context,instances):
            if any(isinstance(row,f.models.User)for row in session.new):raise RuntimeError('owned-private-fault-do-not-echo')
        event.listen(f.db.session,'before_flush',fail)
        try:response=f.post_account()
        finally:event.remove(f.db.session,'before_flush',fail)
        self.assertEqual(response.status_code,503);self.assertEqual(response.get_json()['outcome'],'unconfirmed');self.assertNotIn(b'owned-private-fault',response.data);self.assertEqual(f.users(),before)
    def test_after_commit_failure_is_unconfirmed_without_replay(self):
        f=self.fixture();commit=f.db.session.commit
        def fail_after_commit():commit();raise RuntimeError('owned-post-commit-fault')
        with patch.object(f.db.session,'commit',fail_after_commit):response=f.post_account()
        self.assertEqual(response.status_code,503);self.assertEqual(response.get_json()['outcome'],'unconfirmed');self.assertEqual(f.models.User.query.filter_by(email='owned-new@example.com').count(),1);self.assertNotIn(b'owned-post-commit-fault',response.data)
    def test_hash_provider_failure_is_unconfirmed_not_validation_refusal(self):
        f=self.fixture()
        with patch.object(f.accounts,'generate_password_hash',side_effect=ValueError('owned-hash-fault')):response=f.post_account()
        self.assertEqual(response.status_code,503);self.assertNotIn(b'owned-hash-fault',response.data);self.assertEqual(f.models.User.query.count(),3)
    def test_admission_rejects_unknown_duplicate_mime_encoding_and_size(self):
        f=self.fixture()
        for raw,status in [('x='+('a'*65537),413),('role=student&role=instructor',400),('role=%FF',400)]:self.assert_refused(f,status,raw=raw)
        before=f.users();response=f.open('/api/v2/forms/admin/users',method='POST',data='owned',content_type='multipart/form-data; boundary=owned');self.assertEqual(response.status_code,415);self.assertEqual(f.users(),before)
    def test_post_only_and_public_options_do_not_mutate(self):
        f=self.fixture();before=f.users()
        for path in ['/api/v2/forms/admin/users','/api/v2/forms/admin/users/1/edit','/api/v2/forms/admin/users/1/delete']:
            for method in ['GET','HEAD','PUT','DELETE']:self.assertEqual(f.open(path,method=method).status_code,405)
            response=f.open(path,method='OPTIONS');self.assertEqual(response.status_code,200);self.assertIn('POST',response.headers['Allow'])
        self.assertEqual(f.users(),before)
    def test_active_forms_keep_selected_role_password_policy_and_named_action(self):
        f=self.fixture();response=f.get('/admin/user/create?type=instructor');self.assertEqual(response.status_code,200);html=response.get_data(as_text=True)
        for text in ['Add Instructor','name="role" value="instructor"','/api/v2/forms/admin/users','name="password"','autocomplete="new-password"','name="certificates"','name="status"']:self.assertIn(text,html)
        self.assertNotIn('changeme',html);self.assertNotIn('name="student_id"',html)
        html=f.get('/admin/user/1/edit').get_data(as_text=True);self.assertIn('/api/v2/forms/admin/users/1/edit',html);self.assertIn('Leave empty to keep',html);self.assertNotIn('value="None"',html)
    def test_user_and_instructor_lists_use_confirmed_v2_post_without_prototypes(self):
        f=self.fixture();instructor=f.db.session.get(f.models.User,2);instructor.phone='Owned phone';instructor.certificates='Owned CFI';f.db.session.commit()
        for path in ['/admin/users','/admin/instructors']:
            response=f.get(path);self.assertEqual(response.status_code,200);html=response.get_data(as_text=True);self.assertIn('/api/v2/forms/admin/users/2/delete',html);self.assertIn('name="confirm" value="delete"',html);self.assertIn('required',html);self.assertNotIn('Export as',html);self.assertNotIn('filterModal',html);self.assertIn('Owned phone',html);self.assertIn('Owned CFI',html);self.assertNotIn('pagination',html.replace('pagination are unavailable',''))
        html=f.get('/admin/users').get_data(as_text=True);self.assertNotIn('/api/v2/forms/admin/users/3/delete',html)
    def test_signed64_id_remains_decimal_text_in_actual_form(self):
        f=self.fixture();ident=9223372036854775807;f.db.session.add(f.models.User(id=ident,email='owned-large@example.com',role='student',first_name='Owned',last_name='Large',status='inactive',is_admin=False,is_instructor=False));f.db.session.commit()
        self.assertIn('/api/v2/forms/admin/users/'+str(ident)+'/delete',f.get('/admin/users').get_data(as_text=True));self.assertEqual(f.post_account('delete',ident).status_code,201)
    def test_canonical_id_spelling_refuses_without_changing_existing_target(self):
        f=self.fixture();before=f.users()
        for identifier in ['01','００１','+1']:
            response=f.post_account('delete',identifier);self.assertEqual(response.status_code,404);self.assertEqual(f.users(),before)
    def test_password_and_owned_field_exact_boundaries_are_admitted(self):
        for index,password in enumerate(['x'*12,'x'*128,'😀'*128]):
            with self.subTest(characters=len(password),bytes=len(password.encode('utf8'))):
                f=self.fixture();response=f.post_account(password=password,first_name='x'*64,last_name='x'*64,phone='x'*20,student_id='x'*20);self.assertEqual(response.status_code,201)
                row=f.models.User.query.filter_by(email='owned-new@example.com').one();self.assertTrue(row.check_password(password));self.assertLessEqual(len(row.password_hash),128)
    def test_edit_and_delete_precommit_faults_preserve_existing_rows(self):
        for kind in ['edit','delete']:
            with self.subTest(kind=kind):
                f=self.fixture();before=f.users()
                def fail(session,context,instances):
                    if any(isinstance(row,f.models.User)for row in list(session.dirty)+list(session.deleted)):raise RuntimeError('owned-mutation-flush-fault')
                event.listen(f.db.session,'before_flush',fail)
                try:response=f.post_account(kind,2,**(dict(role='instructor',student_id='')if kind=='edit'else {}))
                finally:event.remove(f.db.session,'before_flush',fail)
                self.assertEqual(response.status_code,503);self.assertEqual(response.get_json()['outcome'],'unconfirmed');self.assertEqual(f.users(),before);self.assertNotIn(b'owned-mutation-flush-fault',response.data)
    def test_created_active_student_and_instructor_authenticate_through_actual_login(self):
        for role in ['student','instructor']:
            with self.subTest(role=role):
                f=self.fixture();response=f.post_account(role=role,student_id='');self.assertEqual(response.status_code,201);row=f.models.User.query.filter_by(email='owned-new@example.com').one();identifier=row.id;before=f.users()
                f.login(0);token=f.get('/fixture-token').get_data(as_text=True)
                response=f.open('/auth/login',method='POST',data=dict(email='owned-new@example.com',password='owned-account-password-123',csrf_token=token),content_type='application/x-www-form-urlencoded')
                self.assertEqual(response.status_code,302);self.assertEqual(response.headers['Location'],'/dashboard')
                with f.client.session_transaction()as session:self.assertEqual(session['_user_id'],str(identifier))
                self.assertEqual(f.users(),before)
    def test_account_email_syntax_agrees_with_actual_login_form_without_dns(self):
        import socket
        import dns.resolver
        cases=['owned+tag@example.com','first.last@example.com','owned@example.invalid','owned@domain','bad..dots@example.com','.leading@example.com','trailing.@example.com','local@']
        f=self.fixture()
        with patch.object(socket,'getaddrinfo',side_effect=AssertionError('No DNS in account qualifier')),patch.object(dns.resolver.Resolver,'resolve',side_effect=AssertionError('No resolver in account qualifier')):
            for email in cases:
                with f.app.test_request_context():
                    form=f.scope['LoginForm'](data=dict(email=email,password='owned-account-password-123'),meta=dict(csrf=False));valid=form.email.validate(form)
                response=f.post_account(email=email,student_id='');self.assertEqual(response.status_code,201 if valid else 422,email)
    def test_inactive_administrator_session_cannot_mutate_accounts(self):
        for status in ['inactive','on_leave','pending','unavailable']:
            f=self.fixture();f.db.session.get(f.models.User,3).status=status;f.db.session.commit();self.assert_refused(f,401)
    def test_inactive_created_accounts_do_not_authenticate_through_actual_login(self):
        for status in ['inactive','on_leave','pending','unavailable']:
            f=self.fixture();self.assertEqual(f.post_account(status=status).status_code,201);before=f.users();f.login(0);token=f.get('/fixture-token').get_data(as_text=True)
            response=f.open('/auth/login',method='POST',data=dict(email='owned-new@example.com',password='owned-account-password-123',csrf_token=token),content_type='application/x-www-form-urlencoded')
            self.assertEqual(response.status_code,200)
            with f.client.session_transaction()as session:self.assertNotIn('_user_id',session)
            self.assertNotIn(b'owned-account-password-123',response.data);self.assertEqual(f.users(),before)
    def test_edit_preserves_stored_fields_not_owned_by_submitted_role(self):
        f=self.fixture();f.db.session.get(f.models.User,1).certificates='Retained pilot certificate';f.db.session.get(f.models.User,2).student_id='Prior-student';f.db.session.commit()
        self.assertEqual(f.post_account('edit',1,password='').status_code,201);self.assertEqual(f.db.session.get(f.models.User,1).certificates,'Retained pilot certificate')
        self.assertEqual(f.post_account('edit',2,role='instructor',email='owned-instructor@example.com',student_id='',certificates='Updated CFI',password='').status_code,201);self.assertEqual(f.db.session.get(f.models.User,2).student_id,'Prior-student')
    def test_pending_and_unrecognized_status_forms_never_default_to_active(self):
        f=self.fixture();row=f.db.session.get(f.models.User,1);row.status='pending';f.db.session.commit();html=f.get('/admin/user/1/edit').get_data(as_text=True);self.assertIn('value="pending" selected',html);self.assertNotIn('value="active" selected',html)
        row.status='legacy-review';f.db.session.commit();html=f.get('/admin/user/1/edit').get_data(as_text=True);self.assertIn('value="" selected disabled',html);self.assertIn('Current status: legacy-review',html);self.assertNotIn('value="active" selected',html);self.assert_refused(f,422,kind='edit',status='legacy-review')
    def test_changed_admin_page_reads_are_registered_and_preserve_authorization(self):
        f=self.fixture();schema=f.get('/admin/audit-openapi.json').get_json();self.assertEqual(schema['info']['version'],'1.11.0')
        pairs=[('/admin/users','/admin/users'),('/admin/instructors','/admin/instructors'),('/admin/user/create','/admin/user/create?type=instructor'),('/admin/user/{id}/edit','/admin/user/1/edit')]
        before=f.users()
        for pattern,path in pairs:
            self.assertTrue(schema['paths'][pattern]['get']['x-read-only']);self.assertIsNone(schema['paths'][pattern]['get']['x-maximum-database-rows'])
            for actor,status in [(3,200),(1,302),(2,302),(0,302)]:
                f.login(actor);self.assertEqual(f.get(path).status_code,status)
            self.assertEqual(f.open(path,method='OPTIONS').status_code,200)
        self.assertEqual(f.users(),before)
    def test_public_page_schema_uses_real_controller_without_account_reads(self):
        f=self.fixture();f.login(0);queries=[]
        def capture(connection,cursor,statement,parameters,context,executemany):queries.append(statement)
        event.listen(f.db.engine,'before_cursor_execute',capture)
        try:
            for method in ['GET','HEAD','OPTIONS']:
                response=f.open('/admin/audit-openapi.json',method=method);self.assertEqual(response.status_code,200)
                if method=='HEAD':self.assertEqual(response.data,b'')
            self.assertEqual(queries,[])
        finally:event.remove(f.db.engine,'before_cursor_execute',capture)
    def test_schema_registers_actual_account_operations_and_limits(self):
        f=self.fixture();schema=f.get('/api/v2/forms/openapi.json').get_json()
        for path in ['/admin/users','/admin/users/{account_id}/edit','/admin/users/{account_id}/delete']:
            operation=schema['paths'][path]['post'];self.assertTrue(operation['x-csrf-required']);self.assertEqual(operation['x-application-maximum-request-body-bytes'],65536);self.assertIn('409',operation['responses']);self.assertIn('503',operation['responses'])
        self.assertTrue(schema['paths']['/admin/users']['post']['requestBody']['content']['application/x-www-form-urlencoded']['schema']['properties']['password']['writeOnly'])

if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Accounts))
    output=os.environ.get('AVIATION_ACCOUNTS_RESULT')
    if output:Path(output).write_text(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),qualified=result.wasSuccessful(),scope='Actual selected v2 account module, route functions, models, admission, CSRF/session, actual selected LoginForm/login and SQLite; native template body with minimal base. No normal factory, browser, wire, provider, native/deployed or concurrent-writer claim.'),indent=2)+'\n')
    raise SystemExit(0 if result.wasSuccessful()else 1)
