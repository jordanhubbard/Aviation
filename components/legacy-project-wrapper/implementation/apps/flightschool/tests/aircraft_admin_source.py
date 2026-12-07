"""Actual selected fleet routes/models/admission with owned SQLite/photo files only."""
import ast
import importlib.util
from io import BytesIO
from functools import partial
from werkzeug.test import stream_encode_multipart
import json
import os
from pathlib import Path
import sys
import tempfile
from types import ModuleType
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
from flask import render_template, send_file
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy.exc import IntegrityError
from PIL import Image

APP = Path(__file__).resolve().parents[1]
def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value
source = module('owned_aircraft_base_source', APP / 'tests/admin_accounts_source.py')

class Fixture(source.bounded.Fixture):
    def __init__(self):
        super().__init__()
        self.photo_home = tempfile.TemporaryDirectory(prefix='owned-fleet-')
        self.root = Path(self.photo_home.name) / 'photos'
        self.app.config['AIRCRAFT_UPLOAD_ROOT'] = str(self.root)
        self.scope.update(render_template=render_template, send_file=send_file)
        self.app.jinja_loader = ChoiceLoader([DictLoader({'base.html':'<!doctype html><html><head><title>{% block title %}{% endblock %}</title></head><body>{% block content %}{% endblock %}</body></html>'}), FileSystemLoader(str(APP / 'app/templates'))])
        nodes = []
        for n in ast.parse((APP / 'app/routes/admin.py').read_text()).body:
            if isinstance(n, ast.FunctionDef) and n.name in {'admin_required', 'aircraft', 'create_aircraft', 'edit_aircraft', '_audit_response', 'audit_openapi'} or isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'admin_bp' for t in n.targets): nodes.append(n)
        exec(compile(ast.Module(body=nodes, type_ignores=[]), '<actual-school-aircraft-page-routes>', 'exec'), self.scope)
        self.app.root_path = str(APP / 'app')
        self.app.register_blueprint(self.scope['admin_bp'], url_prefix='/admin')
        maintenance=next(n for n in ast.parse((APP/'app/routes/admin.py').read_text()).body if isinstance(n,ast.FunctionDef)and n.name=='maintenance_records')
        maintenance_path=next(d.args[0].value for d in maintenance.decorator_list if isinstance(d,ast.Call)and isinstance(d.func,ast.Attribute)and d.func.attr=='route')
        for endpoint,path in [('main.index','/'),('admin.maintenance_records','/admin'+maintenance_path),('static','/static/<path:filename>')]:
            self.app.add_url_rule(path,endpoint=endpoint,build_only=True)
        app = ModuleType('app'); app.__path__ = [str(APP / 'app')]; app.db = self.db
        models = ModuleType('app.models'); models.User = self.models.User; models.Aircraft = self.models.Aircraft
        self.bindings = {'app':app, 'app.models':models, 'app.form_admission':source.bounded.policy}
        with patch.dict(sys.modules,self.bindings):
            self.policy = module('owned_aircraft_admission_'+str(id(self)), APP / 'app/aircraft_admission.py')
            self.fleet = module('owned_aircraft_management_'+str(id(self)), APP / 'app/aircraft_management.py')
        self.bindings.update({'app.aircraft_management':self.fleet,'app.aircraft_admission':self.policy})
        parent = self.app.request_class; endpoints = self.policy.ENDPOINTS
        class OwnedRequest(parent):
            def _load_form_data(self):
                if self.endpoint in endpoints: raise AssertionError('Aircraft admission invoked native form parsing')
                return super()._load_form_data()
        self.app.request_class = OwnedRequest
        self.app.before_request_funcs.setdefault(None,[]).insert(0,self.policy.aircraft_request_admission)
        def provider_refusal(*args,**kwargs): raise AssertionError('Aircraft fixture attempted provider/cache acquisition')
        self.models.Aircraft.image_url.fget.__globals__['ensure_aircraft_image'] = provider_refusal
        self.login(3)
    def open(self,path,**kwargs):
        with patch.dict(sys.modules,self.bindings),self.app.app_context(): return self.client.open(path,**kwargs)
    def get(self,path):
        if not hasattr(self,'bindings'): return super().get(path)
        return self.open(path,method='GET')
    def post_fleet(self,kind='create',identifier=1,*,multipart=False,upload=None,csrf=True,raw=None,**changes):
        path='/api/v2/forms/admin/aircraft'+(''if kind=='create'else '/'+str(identifier)+'/'+kind)
        values=dict(registration='G-ABCD',make='Owned',model='Fixture',status='available',rate_per_hour='125.5',image_action='preserve') if kind!='delete'else dict(confirm='delete')
        values.update(changes); headers={}
        if csrf: headers['X-CSRFToken']=self.get('/fixture-token').get_data(as_text=True)if csrf is True else csrf
        if upload is not None: values['image']=upload; multipart=True
        # Werkzeug's random default can exceed the declared 70-byte boundary
        # bound. Keep fixture encoding deterministic and in memory; admission's
        # actual boundary limit stays independently tested below.
        with patch('werkzeug.test.stream_encode_multipart',partial(stream_encode_multipart,boundary='owned-aircraft-source-boundary',use_tempfile=False)):
            response=self.open(path,method='POST',data=raw if raw is not None else values if multipart else urlencode(values),content_type='multipart/form-data'if multipart else'application/x-www-form-urlencoded',headers=headers)
        self.db.session.expire_all()
        return response
    def rows(self):
        self.db.session.expire_all()
        return [{c.name:getattr(r,c.name)for c in r.__table__.columns}for r in self.models.Aircraft.query.order_by(self.models.Aircraft.id)]
    def close(self):
        try: super().close()
        finally: self.photo_home.cleanup()

def png(size=(16,12)):
    value=BytesIO()
    with Image.new('RGB',size,color='navy')as image:image.save(value,format='PNG')
    return value.getvalue()

def multipart(fields, file=None, boundary='owned-aircraft-boundary'):
    data=bytearray()
    for key,value in fields:
        data.extend(('--'+boundary+'\r\nContent-Disposition: form-data; name="'+key+'"\r\n\r\n').encode());data.extend(value if isinstance(value,bytes)else value.encode());data.extend(b'\r\n')
    if file is not None:
        data.extend(('--'+boundary+'\r\nContent-Disposition: form-data; name="image"; filename="../../not-a-path.png"\r\nContent-Type: image/png\r\n\r\n').encode());data.extend(file);data.extend(b'\r\n')
    data.extend(('--'+boundary+'--\r\n').encode());return bytes(data)

class AircraftAdministration(unittest.TestCase):
    def fixture(self): f=Fixture(); self.addCleanup(f.close); return f
    def refuse(self,f,expected_status,**kwargs):
        before=f.rows();r=f.post_fleet(**kwargs);self.assertEqual(r.status_code,expected_status,r.get_data(as_text=True)[:300]);self.assertEqual(f.rows(),before);return r
    def test_all_visible_fields_round_trip_with_zero_negative_and_dates(self):
        f=self.fixture();r=f.post_fleet(year='1900',description='Owned\r\nPhoto fleet',category='multi_engine_land',engine_type='turboprop',num_engines='2',ifr_equipped='on',gps='on',autopilot='on',hobbs_time='0',tach_time='12.5',time_to_next_oil_change='0',time_to_next_100hr='-2.5',last_maintenance='2024-02-29',date_of_next_annual='2027-03-01');self.assertEqual(r.status_code,201)
        row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();self.assertEqual((row.year,row.hobbs_time,row.tach_time,row.time_to_next_oil_change,row.time_to_next_100hr),(1900,0,12.5,0,-2.5));self.assertEqual(row.last_maintenance.isoformat(),'2024-02-29T00:00:00');self.assertEqual(row.date_of_next_annual.isoformat(),'2027-03-01');self.assertTrue(row.ifr_equipped and row.gps and row.autopilot);self.assertEqual(row.image_filename,'v2:none');self.assertEqual(r.get_json()['next'],'/admin/aircraft')
    def test_us_suffix_and_hyphenated_registrations_preserve_case(self):
        for registration in ['N123AB','9V-ABC','VH-ABC','g-abcd']:
            f=self.fixture();self.assertEqual(f.post_fleet(registration=registration).status_code,201);self.assertIsNotNone(f.models.Aircraft.query.filter_by(registration=registration).one())
    def test_invalid_registration_and_names_refuse(self):
        f=self.fixture()
        for values in [dict(registration='../cache'),dict(registration='-GABC'),dict(registration='GABC-'),dict(registration='A'*11),dict(make=''),dict(model='x'*51),dict(make='Bad\x01name')]:self.refuse(f,422,**values)
    def test_current_next_and_historical_years_are_supported(self):
        from datetime import datetime,timezone
        for year in [1,1880,2024,datetime.now(timezone.utc).year+1]:
            f=self.fixture();self.assertEqual(f.post_fleet(year=str(year)).status_code,201)
    def test_changed_invalid_years_refuse(self):
        from datetime import datetime,timezone
        f=self.fixture()
        for year in ['0','-1','2024.0','02024',str(datetime.now(timezone.utc).year+2),'9'*100]:self.refuse(f,422,year=year)
    def test_optional_absence_preserves_and_empty_clears(self):
        from datetime import datetime,date
        f=self.fixture();row=f.db.session.get(f.models.Aircraft,1);row.hobbs_time=12;row.tach_time=15;row.time_to_next_oil_change=8;row.last_maintenance=datetime(2020,1,1,13,45);row.date_of_next_annual=date(2027,1,1);row.year=1980;f.db.session.commit()
        self.assertEqual(f.post_fleet('edit',registration=row.registration).status_code,201);self.assertEqual((row.hobbs_time,row.last_maintenance.hour,row.year),(12,13,1980))
        self.assertEqual(f.post_fleet('edit',registration=row.registration,year='',hobbs_time='',tach_time='',time_to_next_oil_change='',last_maintenance='',date_of_next_annual='').status_code,201);self.assertEqual((row.year,row.hobbs_time,row.tach_time,row.time_to_next_oil_change,row.last_maintenance,row.date_of_next_annual),(None,None,None,None,None,None))
    def test_unchanged_maintenance_calendar_date_preserves_time(self):
        from datetime import datetime
        f=self.fixture();row=f.db.session.get(f.models.Aircraft,1);row.last_maintenance=datetime(2020,2,29,15,45,30);f.db.session.commit();self.assertEqual(f.post_fleet('edit',last_maintenance='2020-02-29').status_code,201);self.assertEqual(row.last_maintenance.hour,15)
    def test_short_year_dates_render_and_survive_an_unrelated_edit(self):
        from datetime import date, datetime
        from html.parser import HTMLParser
        class Inputs(HTMLParser):
            def __init__(self): super().__init__(); self.values={}
            def handle_starttag(self,tag,attrs):
                attrs=dict(attrs)
                if tag=='input': self.values[attrs.get('name')]=attrs.get('value')
        f=self.fixture();row=f.db.session.get(f.models.Aircraft,1)
        row.last_maintenance=datetime(1,2,28,15,45,30);row.date_of_next_annual=date(999,3,1);f.db.session.commit()
        response=f.get('/admin/aircraft/1/edit');self.assertEqual(response.status_code,200)
        inputs=Inputs();inputs.feed(response.get_data(as_text=True))
        self.assertEqual(inputs.values['last_maintenance'],'0001-02-28')
        self.assertEqual(inputs.values['date_of_next_annual'],'0999-03-01')
        response=f.post_fleet('edit',description='Unrelated edit',last_maintenance=inputs.values['last_maintenance'],date_of_next_annual=inputs.values['date_of_next_annual'])
        self.assertEqual(response.status_code,201)
        self.assertEqual(row.last_maintenance,datetime(1,2,28,15,45,30));self.assertEqual(row.date_of_next_annual,date(999,3,1))
        self.assertEqual(row.description,'Unrelated edit')
    def test_unknown_imported_choices_and_year_are_not_migrated(self):
        f=self.fixture();row=f.db.session.get(f.models.Aircraft,1);row.status='legacy-state';row.category='legacy-category';row.engine_type='electric';row.num_engines=7;row.year=2099;f.db.session.commit();self.assertEqual(f.post_fleet('edit',status='legacy-state',category='legacy-category',engine_type='electric',num_engines='7',year='2099').status_code,201);self.assertEqual((row.status,row.category,row.engine_type,row.num_engines,row.year),('legacy-state','legacy-category','electric',7,2099))
    def test_invalid_new_choices_and_checkbox_values_refuse(self):
        f=self.fixture()
        for values in [dict(status='unknown'),dict(category='unknown'),dict(engine_type='electric'),dict(num_engines='7'),dict(gps='false')]:self.refuse(f,422,**values)
    def test_nonfinite_overflow_negative_and_invalid_dates_refuse(self):
        f=self.fixture()
        for values in [dict(rate_per_hour='NaN'),dict(rate_per_hour='inf'),dict(rate_per_hour='1e9999'),dict(rate_per_hour='1e-9999'),dict(rate_per_hour='-1'),dict(hobbs_time='-1'),dict(tach_time='1000000001'),dict(time_to_next_100hr='-1000000001'),dict(last_maintenance='2024-02-30'),dict(date_of_next_annual='2024-01-01T00:00')]:self.refuse(f,422,**values)
    def test_duplicate_exact_registration_refuses_before_file_creation(self):
        f=self.fixture();self.assertEqual(f.post_fleet().status_code,201);self.refuse(f,409,image_action='upload',upload=(BytesIO(png()),'photo.png'));self.assertFalse(f.root.exists())
    def test_signed_nonadmin_and_guest_refuse(self):
        f=self.fixture()
        for actor,status in [(1,403),(2,403),(0,401)]:f.login(actor);self.refuse(f,status)
    def test_inactive_admin_and_csrf_refuse(self):
        f=self.fixture();self.refuse(f,400,csrf=False);self.refuse(f,400,csrf='invalid');row=f.db.session.get(f.models.User,3);row.status='inactive';f.db.session.commit();self.refuse(f,401)
    def test_private_parser_never_invokes_native_spooling(self):
        f=self.fixture();self.assertEqual(f.post_fleet(multipart=True).status_code,201);self.assertFalse(f.root.exists())
    def test_invalid_multipart_utf8_duplicate_and_unknown_fields_refuse(self):
        f=self.fixture();base=[('registration','G-ABCD'),('make','Owned'),('model','Fixture'),('status','available'),('rate_per_hour','1')]
        for fields in [base+[('make','dup')],base+[('unknown','x')],[(k,b'\xff'if k=='make'else v)for k,v in base]]:
            with self.assertRaises(f.policy.FormAdmissionError)as e:f.policy.parse_aircraft_multipart(multipart(fields),'owned-aircraft-boundary')
            self.assertEqual(e.exception.status,400)
    def test_multipart_boundary_70_accepts_and_71_refuses(self):
        f=self.fixture();fields=[('registration','G-ABCD'),('make','Owned'),('model','Fixture'),('status','available'),('rate_per_hour','1')]
        boundary='b'*70;values,files=f.policy.parse_aircraft_multipart(multipart(fields,boundary=boundary),boundary);self.assertEqual(values['registration'],'G-ABCD');self.assertEqual(len(files),0)
        boundary='b'*71
        with self.assertRaises(f.policy.FormAdmissionError)as error:f.policy.parse_aircraft_multipart(multipart(fields,boundary=boundary),boundary)
        self.assertEqual(error.exception.status,400)
    def test_truncated_boundary_and_transfer_encoding_refuse(self):
        f=self.fixture();raw=multipart([('registration','G-ABCD')]);
        for body in [raw[:-10],raw.replace(b'Content-Disposition:',b'Content-Transfer-Encoding: base64\r\nContent-Disposition:')]:
            with self.assertRaises(f.policy.FormAdmissionError):f.policy.parse_aircraft_multipart(body,'owned-aircraft-boundary')
    def test_part_header_field_and_file_limits_refuse(self):
        f=self.fixture()
        for body in [multipart([('description','x'*16385)]),multipart([('description','x')]*33),multipart([],b'x'*(5*1024*1024+1)),b'--owned-aircraft-boundary\r\nX-Long: '+b'x'*65536]:
            with self.assertRaises(f.policy.FormAdmissionError)as e:f.policy.parse_aircraft_multipart(body,'owned-aircraft-boundary')
            self.assertIn(e.exception.status,[400,413])
    def test_urlencoded_aircraft_pairs_do_not_expand_account_limits(self):
        f=self.fixture();self.assertEqual(source.bounded.policy.MAX_FORM_FIELDS,16);self.assertEqual(f.policy.MAX_PARTS,32);self.refuse(f,400,raw='registration=GABC&registration=DUP')
    def test_upload_is_decoded_canonical_and_public_read_matches_file(self):
        f=self.fixture();self.assertEqual(f.post_fleet(image_action='upload',upload=(BytesIO(png()),'../../cache.png')).status_code,201);row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();name=row.image_filename[3:];self.assertRegex(name,r'^[a-f0-9]{32}\.png$');stored=(f.root/name).read_bytes();f.login(0);r=f.get('/api/v2/forms/aircraft-images/'+name);self.assertEqual(r.status_code,200);self.assertEqual(r.data,stored);self.assertEqual(r.mimetype,'image/png');self.assertEqual(r.headers['X-Content-Type-Options'],'nosniff');self.assertIn('immutable',r.headers['Cache-Control'])
    def test_photo_metadata_is_removed_and_exif_orientation_applied(self):
        from PIL.PngImagePlugin import PngInfo
        f=self.fixture();data=BytesIO();metadata=PngInfo();metadata.add_text('private-owned-description','owned-do-not-retain')
        with Image.new('RGB',(2,3),'navy')as image:image.save(data,format='PNG',pnginfo=metadata,icc_profile=b'owned-do-not-retain')
        self.assertEqual(f.post_fleet(image_action='upload',upload=(BytesIO(data.getvalue()),'photo.png')).status_code,201);row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();self.assertNotIn(b'owned-do-not-retain',(f.root/row.image_filename[3:]).read_bytes())
        with Image.open(f.root/row.image_filename[3:])as decoded:self.assertNotIn('icc_profile',decoded.info);self.assertNotIn('private-owned-description',decoded.info)
        data=BytesIO();exif=Image.Exif();exif[274]=6;exif[270]='owned-do-not-retain'
        with Image.new('RGB',(2,3),'navy')as image:image.save(data,format='JPEG',exif=exif)
        self.assertEqual(f.post_fleet('edit',row.id,image_action='upload',upload=(BytesIO(data.getvalue()),'photo.jpg')).status_code,201)
        with Image.open(f.root/row.image_filename[3:])as decoded:self.assertEqual(decoded.size,(3,2));self.assertFalse(decoded.getexif())
    def test_owned_marker_never_invokes_legacy_provider(self):
        f=self.fixture();row=f.db.session.get(f.models.Aircraft,1);row.image_filename='v2:'+'a'*32+'.png'
        with patch.dict(sys.modules,f.bindings),f.app.test_request_context():self.assertEqual(row.image_url,'/api/v2/forms/aircraft-images/'+'a'*32+'.png');row.image_filename='v2:none';self.assertEqual(row.image_url,'/static/images/aircraft/default.jpg')
    def test_removal_and_replacement_retain_previous_file_bytes(self):
        f=self.fixture();self.assertEqual(f.post_fleet(image_action='upload',upload=(BytesIO(png()),'photo.png')).status_code,201);row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();old=f.root/row.image_filename[3:];data=old.read_bytes();self.assertEqual(f.post_fleet('edit',row.id,image_action='remove').status_code,201);self.assertEqual(row.image_filename,'v2:none');self.assertEqual(old.read_bytes(),data)
        self.assertEqual(f.post_fleet('edit',row.id,image_action='upload',upload=(BytesIO(png((10,10))),'new.png')).status_code,201);self.assertNotEqual(f.root/row.image_filename[3:],old);self.assertEqual(old.read_bytes(),data)
    def test_inconsistent_photo_selection_and_invalid_content_refuse(self):
        f=self.fixture();self.refuse(f,422,image_action='upload');self.refuse(f,422,image_action='remove',upload=(BytesIO(png()),'photo.png'));self.refuse(f,422,image_action='upload',upload=(BytesIO(b'not an image'),'photo.png'));self.refuse(f,415,image_action='upload',upload=(BytesIO(b'<svg/>'),'photo.svg','image/svg+xml'));self.assertFalse(f.root.exists())
    def test_oversize_dimensions_and_animation_refuse(self):
        f=self.fixture();self.refuse(f,413,image_action='upload',upload=(BytesIO(png((8193,1))),'wide.png'));data=BytesIO()
        with Image.new('RGB',(2,2),'red')as first,Image.new('RGB',(2,2),'blue')as second:first.save(data,format='PNG',save_all=True,append_images=[second],duration=100,loop=0)
        self.refuse(f,422,image_action='upload',upload=(BytesIO(data.getvalue()),'animated.png'))
    def test_flush_conflict_refuses_before_creating_photo(self):
        f=self.fixture()
        with patch.object(f.db.session,'flush',side_effect=IntegrityError('owned-private',{},Exception('hidden'))):self.refuse(f,409,image_action='upload',upload=(BytesIO(png()),'photo.png'))
        self.assertFalse(f.root.exists())
    def test_file_failure_is_unconfirmed_with_unchanged_rows(self):
        f=self.fixture()
        with patch.object(f.fleet,'_store',side_effect=OSError('owned-private-path')):r=self.refuse(f,503,image_action='upload',upload=(BytesIO(png()),'photo.png'))
        self.assertNotIn(b'owned-private',r.data)
    def test_partial_write_stays_private_and_cannot_be_served(self):
        f=self.fixture();real_fdopen=os.fdopen
        class PartialWriter:
            def __init__(self,fd,mode):self.stream=real_fdopen(fd,mode)
            def __enter__(self):return self
            def __exit__(self,*args):self.stream.close()
            def write(self,data):self.stream.write(data[:len(data)//2]);self.stream.flush();raise OSError('owned-private-partial-write')
        with patch.object(f.fleet.os,'fdopen',side_effect=PartialWriter):r=self.refuse(f,503,image_action='upload',upload=(BytesIO(png()),'photo.png'))
        names=list(f.root.iterdir());self.assertEqual(len(names),1);self.assertTrue(names[0].name.startswith('.pending-'));self.assertEqual(f.get('/api/v2/forms/aircraft-images/'+names[0].name).status_code,404);self.assertEqual(f.get('/api/v2/forms/aircraft-images/'+names[0].name.removeprefix('.pending-')).status_code,404);self.assertNotIn(b'owned-private',r.data)
    def test_partial_file_is_retained_after_storage_failure(self):
        f=self.fixture();store=f.fleet._store
        def fail(name,data):store(name,data);raise OSError('owned-partial-file')
        with patch.object(f.fleet,'_store',side_effect=fail):self.refuse(f,503,image_action='upload',upload=(BytesIO(png()),'photo.png'))
        self.assertEqual(len(list(f.root.iterdir())),1)
    def test_postcommit_failure_preserves_committed_photo_without_replay(self):
        f=self.fixture();commit=f.db.session.commit;calls=[]
        def fail():calls.append(1);commit();raise IntegrityError('owned-postcommit',{},Exception('hidden'))
        with patch.object(f.db.session,'commit',side_effect=fail):r=f.post_fleet(image_action='upload',upload=(BytesIO(png()),'photo.png'))
        self.assertEqual(r.status_code,503);self.assertEqual(calls,[1]);row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();self.assertTrue((f.root/row.image_filename[3:]).is_file());self.assertNotIn(b'owned-postcommit',r.data)
    def test_photo_head_success_missing_and_storage_errors_are_bodyless(self):
        f=self.fixture();self.assertEqual(f.post_fleet(image_action='upload',upload=(BytesIO(png()),'owned.png')).status_code,201)
        row=f.models.Aircraft.query.filter_by(registration='G-ABCD').one();path='/api/v2/forms/aircraft-images/'+row.image_filename[3:];before=f.rows();stored=(f.root/row.image_filename[3:]).read_bytes()
        f.login(0)
        for target,status in [(path,200),('/api/v2/forms/aircraft-images/not-a-name.png',404)]:
            response=f.open(target,method='HEAD');self.assertEqual(response.status_code,status);self.assertEqual(response.data,b'')
        f.root.chmod(0o777)
        try:
            response=f.open(path,method='HEAD');self.assertEqual(response.status_code,503);self.assertEqual(response.data,b'')
        finally:f.root.chmod(0o700)
        self.assertEqual(f.rows(),before);self.assertEqual((f.root/row.image_filename[3:]).read_bytes(),stored)
    def test_public_photo_name_link_and_missing_file_refusals(self):
        f=self.fixture();self.assertEqual(f.get('/api/v2/forms/aircraft-images/not-a-token').status_code,404);self.assertEqual(f.get('/api/v2/forms/aircraft-images/'+'a'*32+'.png').status_code,404);f.root.mkdir(mode=0o700);other=Path(f.photo_home.name)/'other';other.write_bytes(b'private-owned-canary');name='b'*32+'.png';(f.root/name).symlink_to(other);r=f.get('/api/v2/forms/aircraft-images/'+name);self.assertEqual(r.status_code,503);self.assertNotIn(b'private-owned-canary',r.data)
    def test_hard_link_photo_and_unsafe_directory_refuse(self):
        f=self.fixture();f.root.mkdir(mode=0o700);name='b'*32+'.png';other=Path(f.photo_home.name)/'other';other.write_bytes(png());os.link(other,f.root/name);self.assertEqual(f.get('/api/v2/forms/aircraft-images/'+name).status_code,503);f.root.chmod(0o755);self.assertEqual(f.get('/api/v2/forms/aircraft-images/'+'a'*32+'.png').status_code,503)
    def test_deletion_requires_confirmation_and_preserves_referenced_fleet(self):
        from datetime import datetime,timedelta
        f=self.fixture();self.refuse(f,422,kind='delete',confirm='no');f.db.session.add(f.models.Booking(student_id=1,aircraft_id=1,start_time=datetime(2030,1,1),end_time=datetime(2030,1,1)+timedelta(hours=1),status='cancelled'));f.db.session.commit();self.refuse(f,409,kind='delete')
    def test_squawk_and_other_mapped_references_refuse_deletion(self):
        f=self.fixture();f.db.session.add(f.models.Squawk(aircraft_id=1,reported_by_id=1,description='Owned reference',status='resolved',ground_airplane=False));f.db.session.commit();self.refuse(f,409,kind='delete')
    def test_unreferenced_delete_commits_and_repeat_or_bad_id_refuses(self):
        f=self.fixture();self.assertEqual(f.post_fleet('delete').status_code,201);self.refuse(f,404,kind='delete');self.refuse(f,404,kind='edit',identifier=0);self.refuse(f,404,kind='edit',identifier=9223372036854775808)
    def test_identity_storage_failure_is_fixed_unconfirmed(self):
        f=self.fixture()
        class FailedIdentity:
            @property
            def is_authenticated(self):raise RuntimeError('owned-private-identity-storage')
        with patch.object(f.fleet,'current_user',FailedIdentity()):r=self.refuse(f,503)
        self.assertNotIn(b'owned-private',r.data)
    def test_canonical_expansion_output_limit_refuses_before_storage(self):
        import random
        f=self.fixture();randomness=random.Random(771);data=BytesIO()
        with Image.frombytes('P',(2048,2048),randomness.randbytes(2048*2048))as image:
            image.putpalette(randomness.randbytes(768));image.save(data,format='PNG',compress_level=9)
        self.assertLess(len(data.getvalue()),5*1024*1024);self.refuse(f,413,image_action='upload',upload=(BytesIO(data.getvalue()),'indexed.png'));self.assertFalse(f.root.exists())
    def test_active_fields_and_actions_use_actual_v2_and_honest_labels(self):
        f=self.fixture();html=f.get('/admin/aircraft/create').get_data(as_text=True)
        for value in ['Add Aircraft','multipart/form-data','/api/v2/forms/admin/aircraft','name="last_maintenance"','name="image_action"','existing file copies are retained','Do not repeat an unconfirmed']:self.assertIn(value,html)
        for value in ['max="2023"','min="1903"','tailNumberRegex','Log Maintenance','name="delete_image"']:self.assertNotIn(value,html)
        html=f.get('/admin/aircraft/1/edit').get_data(as_text=True);self.assertIn('/api/v2/forms/admin/aircraft/1/edit',html);self.assertIn('View Maintenance Records',html);self.assertNotIn('value="None"',html)
        html=f.get('/admin/aircraft').get_data(as_text=True);self.assertIn('/api/v2/forms/admin/aircraft/1/delete',html);self.assertIn('name="confirm" value="delete"',html);self.assertIn('tabindex="0"',html);self.assertNotIn('onclick=',html)
    def test_maintenance_panels_empty_nonmatching_and_mixed(self):
        f=self.fixture();html=f.get('/admin/aircraft').get_data(as_text=True);self.assertIn('No aircraft currently marked in maintenance.',html);self.assertIn('No recorded oil-change or 100-hour interval below 10 hours.',html)
        f.db.session.add(f.models.Aircraft(registration='N123AB',make='Owned',model='Fixture',status='maintenance',rate_per_hour=10,time_to_next_oil_change=0,time_to_next_100hr=-2,image_filename='v2:none'));f.db.session.commit();html=f.get('/admin/aircraft').get_data(as_text=True);self.assertIn('due now (0 hours)',html);self.assertIn('exceeded by 2.0 hours',html);self.assertNotIn('No aircraft currently marked in maintenance.',html);self.assertNotIn('No recorded oil-change or 100-hour interval below 10 hours.',html)
        f.models.Aircraft.query.delete();f.db.session.commit();html=f.get('/admin/aircraft').get_data(as_text=True);self.assertIn('No aircraft found.',html);self.assertIn('No aircraft currently marked in maintenance.',html);self.assertIn('No recorded oil-change or 100-hour interval below 10 hours.',html)
    def test_changed_page_reads_keep_legacy_auth_and_public_schema(self):
        f=self.fixture();schema=f.get('/admin/audit-openapi.json').get_json();self.assertEqual(schema['info']['version'],'1.11.0')
        for pattern,path in [('/admin/aircraft','/admin/aircraft'),('/admin/aircraft/create','/admin/aircraft/create'),('/admin/aircraft/{id}/edit','/admin/aircraft/1/edit')]:
            self.assertIn('get',schema['paths'][pattern]);self.assertIn('head',schema['paths'][pattern]);self.assertEqual(f.get(path).status_code,200);self.assertEqual(f.open(path,method='HEAD').status_code,200);self.assertEqual(f.open(path,method='OPTIONS').status_code,200)
        for actor in [0,1,2]:
            f.login(actor)
            for path in ['/admin/aircraft','/admin/aircraft/create','/admin/aircraft/1/edit']:self.assertEqual(f.get(path).status_code,302)
    def test_post_only_options_and_public_schema_are_registered(self):
        f=self.fixture();schema=f.get('/api/v2/forms/openapi.json').get_json()
        for path in ['/admin/aircraft','/admin/aircraft/{aircraft_id}/edit','/admin/aircraft/{aircraft_id}/delete']:self.assertIn('post',schema['paths'][path]);self.assertTrue(schema['paths'][path]['post']['x-csrf-required'])
        self.assertEqual(schema['paths']['/aircraft-images/{name}']['get']['security'],[])
        before=f.rows()
        for path in ['/api/v2/forms/admin/aircraft','/api/v2/forms/admin/aircraft/1/edit','/api/v2/forms/admin/aircraft/1/delete']:
            self.assertEqual(f.open(path,method='GET').status_code,405);self.assertEqual(f.open(path,method='OPTIONS').status_code,200)
        self.assertEqual(f.rows(),before)

if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(AircraftAdministration))
    if os.environ.get('AVIATION_AIRCRAFT_RESULT'):Path(os.environ['AVIATION_AIRCRAFT_RESULT']).write_text(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),qualified=result.wasSuccessful(),scope='Selected actual fleet routes/models/admission with owned SQLite/photos; no listener, normal factory/provider/cache operation, browser, wire, native/deployed or concurrency proof.'),indent=2)+'\n')
    raise SystemExit(0 if result.wasSuccessful()else 1)
