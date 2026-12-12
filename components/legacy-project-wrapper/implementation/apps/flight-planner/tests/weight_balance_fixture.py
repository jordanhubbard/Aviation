"""Owned loopback-only W&B fixture; never a normal application entrypoint.

Private controls use a separate per-process capability and are absent from public
OpenAPI. Source contract: aircraft-weight-balance-planning.md, fixture boundary.
"""
from __future__ import annotations

import asyncio
import importlib
import hashlib
import json
import math
import os
from pathlib import Path
import secrets
import socket
import stat
import sys
import types

from fastapi import Request


async def main():
    root=Path(sys.argv[1])
    if not root.is_absolute() or root.is_symlink() or not root.is_dir() or list(root.iterdir()) or stat.S_IMODE(root.stat().st_mode)!=0o700:
        raise RuntimeError('A new empty owned 0700 fixture directory is required')
    app_root=Path(__file__).resolve().parents[1]/'backend/app'
    implementation=Path(__file__).resolve().parents[3]
    sys.path.insert(0,str(implementation/'packages/shared-sdk/python'))
    for name,path in [('owned_wb_wire',app_root),('owned_wb_wire.routers',app_root/'routers'),('owned_wb_wire.services',app_root/'services')]:
        package=types.ModuleType(name);package.__path__=[str(path)];sys.modules[name]=package
    from fastapi import FastAPI, Request, HTTPException
    import uvicorn
    library=importlib.import_module('owned_wb_wire.routers.aircraft_library')
    wb=importlib.import_module('owned_wb_wire.routers.weight_balance')
    actual_store=library.Store
    token='owned-wb-live-fixture-not-a-real-780-key'
    capability=secrets.token_hex(24)
    library.credentials.operator_token=lambda *keys: token
    os.environ['AIRCRAFT_LIBRARY_DIR']=str(root/'library')
    state=dict(store_acquisitions=0,forbidden_effects=0,clock=100.0,unconfirm_next=False,committed_uncertainties=0)
    holder=dict(store=None,seeded=False,flight_seeded=False,unavailable_calculation=False,unavailable_search=False,unavailable_candidates=False,exhaust_candidates=False)
    def store(path):
        if Path(path)!=root/'library':raise AssertionError('Forbidden nonfixture store')
        state['store_acquisitions']+=1
        holder["store"]=actual_store(path)
        return holder["store"]
    def forbidden(*args,**kwargs):
        state['forbidden_effects']+=1
        raise AssertionError('Forbidden model, worker or outbound provider effect')
    library.Store=store;library.Models=forbidden;library.Worker=forbidden
    # No provider/search network may be reached even if a refusal is caught.
    socket.create_connection=forbidden
    socket.socket.connect=forbidden
    socket.socket.connect_ex=forbidden
    socket.getaddrinfo=forbidden
    import httpx
    httpx.Client.send=forbidden
    httpx.AsyncClient.send=forbidden
    state['calculator_availability_refusals']=0
    calculate=wb.calculate_mission
    def calculation(*args,**kwargs):
        if holder['unavailable_calculation']:
            holder['unavailable_calculation']=False
            state['calculator_availability_refusals']+=1
            raise wb.storage.CatalogUnavailable('Owned calculator availability refusal')
        return calculate(*args,**kwargs)
    wb.calculate_mission=calculation
    state['search_availability_refusals']=0
    search=wb.search_mission
    def mission_search(*args,**kwargs):
        if holder['unavailable_search']:
            holder['unavailable_search']=False;state['search_availability_refusals']+=1
            raise wb.storage.CatalogUnavailable('Owned search availability refusal')
        return search(*args,**kwargs)
    wb.search_mission=mission_search
    state.update(candidate_availability_refusals=0,candidate_verification_exhaustions=0)
    candidate_preview=wb.candidates.preview
    def candidates(*args,**kwargs):
        if holder['unavailable_candidates']:
            holder['unavailable_candidates']=False;state['candidate_availability_refusals']+=1
            raise wb.storage.CatalogUnavailable('Owned numeric candidate availability refusal')
        if holder['exhaust_candidates']:
            holder['exhaust_candidates']=False;state['candidate_verification_exhaustions']+=1
            kwargs['read_limits']=wb.ReadLimits(rows=1)
        return candidate_preview(*args,**kwargs)
    wb.candidates.preview=candidates
    # Explicit synthetic source ports; normal outbound and model guards remain.
    discovery_jobs=wb.discovery_jobs
    discovery_core=importlib.import_module('owned_wb_wire.services.aircraft_library.weight_balance_discovery')
    actual_worker=importlib.import_module('owned_wb_wire.services.aircraft_library.worker').Worker
    state.update(discovery_configured=False,discovery_queries=0,discovery_source_requests=0,
        discovery_worker_steps=0,committed_discovery_uncertainties=0,discovery_unconfirm_next=False)
    class DiscoveryProvider:
        key=''
        endpoint='https://owned-discovery-search.example'
        def __init__(self,**options):
            if options!={'maximum_response_bytes':1048576,'maximum_results':20}:forbidden()
        def capabilities(self):
            return dict(configured=state['discovery_configured'],provider='SearXNG' if state['discovery_configured'] else None)
        def query(self,query):
            if not state['discovery_configured']:forbidden()
            state['discovery_queries']+=1
            return [dict(url='https://owned-discovery.example/manual.pdf',title='Owned synthetic source',provider='SearXNG')]
    discovery_jobs.Search=DiscoveryProvider
    from io import BytesIO
    from pypdf import PdfWriter
    pdf_writer=PdfWriter();pdf_writer.add_blank_page(width=100,height=100)
    from pypdf.generic import NameObject,DictionaryObject,DecodedStreamObject
    page=pdf_writer.pages[0]
    page.mediabox.upper_right=(400,220)
    font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
    page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
    lines=['Owned synthetic GA W&B candidate; no real aircraft data','Basic empty weight: 1000 lb',
        'Empty arm: -2 in','Fuel consumption: 9 US gal/h','Installed seats: 4','Maximum takeoff weight: 2500 lb']
    stream=DecodedStreamObject()
    stream.set_data(('BT /F1 10 Tf 20 190 Td '+' 0 -16 Td '.join('('+line+') Tj' for line in lines)+' ET').encode('ascii'))
    page[NameObject('/Contents')]=pdf_writer._add_object(stream)
    pdf_stream=BytesIO();pdf_writer.write(pdf_stream);discovery_pdf=pdf_stream.getvalue()
    class DiscoveryWeb(discovery_core.PublicWeb):
        def _request(self,url,*,max_bytes):
            if url not in {'https://owned-discovery.example/robots.txt','https://owned-discovery.example/manual.pdf'}:forbidden()
            self.budget.before_request(url);state['discovery_source_requests']+=1
            if url.endswith('/robots.txt'):return 404,{},b''
            headers={'content-type':'application/pdf'};bound=self.budget.response_limit(max_bytes,headers)
            if len(discovery_pdf)>bound:raise discovery_core.AcquisitionError('Owned synthetic source bound')
            self.budget.consume_bytes(len(discovery_pdf))
            return 200,headers,discovery_pdf
    discovery=discovery_jobs.discover_weight_balance
    def discover_owned(selected,*args,**kwargs):
        if selected is not holder['store']:forbidden()
        elapsed=[0.0]
        return discovery(selected,*args,**kwargs,clock=lambda:elapsed[0],
            sleeper=lambda seconds:elapsed.__setitem__(0,elapsed[0]+seconds),
            web_factory=lambda budget:DiscoveryWeb(budget=budget))
    discovery_jobs.discover_weight_balance=discover_owned
    queue=discovery_jobs.create
    def queue_discovery(*args,**kwargs):
        result=queue(*args,**kwargs)
        if state['discovery_unconfirm_next']:
            state['discovery_unconfirm_next']=False;state['committed_discovery_uncertainties']+=1
            raise wb.storage.UnconfirmedWrite('Owned postcommit discovery queue uncertainty')
        return result
    discovery_jobs.create=queue_discovery
    actual=wb.storage.Catalog
    class Catalog(actual):
        def _result(self,result):
            if state['unconfirm_next']:
                state['unconfirm_next']=False;state['committed_uncertainties']+=1
                raise wb.storage.UnconfirmedWrite('Owned postcommit transport uncertainty')
            return result
        def create(self,*args,**kwargs):return self._result(super().create(*args,**kwargs))
        def update(self,*args,**kwargs):return self._result(super().update(*args,**kwargs))
        def delete(self,*args,**kwargs):return self._result(super().delete(*args,**kwargs))
        def review(self,*args,**kwargs):return self._result(super().review(*args,**kwargs))
    wb.storage.Catalog=Catalog
    # Library install owns the real Store closure; override only the limiter's
    # clock in this private module, retaining its normal 240/60 request budgets.
    limits=wb.RateLimits(clock=lambda:state['clock'])
    wb.RateLimits=lambda:limits
    app=FastAPI(openapi_url='/api/openapi.json')
    installed=library.install(app,worker_enabled=False)

    @app.middleware('http')
    async def private_control_headers(request,call_next):
        response=await call_next(request)
        if request.url.path.startswith('/__wb_fixture/'):
            response.headers['Cache-Control']='private, no-store'
            response.headers['X-Content-Type-Options']='nosniff'
        return response

    def authorized(request):
        supplied=request.headers.get('x-wb-fixture','')
        if not secrets.compare_digest(supplied.encode(),capability.encode()):
            raise HTTPException(404,'Private fixture capability required')

    @app.get('/__wb_fixture/status',include_in_schema=False)
    async def status(request:Request):
        authorized(request)
        return dict(**state,models_initialized=installed['models'] is not None,
                    worker_started=installed['worker'] is not None)

    @app.post('/__wb_fixture/control',include_in_schema=False)
    async def control(request:Request):
        authorized(request)
        body=bytearray()
        async for chunk in request.stream():
            if len(body)+len(chunk)>1024:raise HTTPException(413,'Private fixture control limit')
            body.extend(chunk)
        try:
            value=json.loads(body)
            if type(value) is not dict or set(value)-{'action','seconds'}:raise ValueError()
            action=value.get('action')
            if action=='advance':
                seconds=value.get('seconds')
                if type(seconds) not in (int,float) or not math.isfinite(seconds) or not 0<seconds<=120:raise ValueError()
                state['clock']+=seconds
            elif action=='unavailable-next-calculation' and set(value)=={'action'}:
                if holder['store'] is None or holder['unavailable_calculation']:raise ValueError()
                holder['unavailable_calculation']=True
            elif action=='unavailable-next-search' and set(value)=={'action'}:
                if holder['store'] is None or holder['unavailable_search']:raise ValueError()
                holder['unavailable_search']=True
            elif action in {'unavailable-next-candidates','exhaust-next-candidates'} and set(value)=={'action'}:
                flag='unavailable_candidates' if action=='unavailable-next-candidates' else 'exhaust_candidates'
                if holder['store'] is None or holder[flag]:raise ValueError()
                holder[flag]=True
            elif action in {'configure-discovery','disable-discovery','unconfirm-next-discovery-job','run-next-discovery-job'} and set(value)=={'action'}:
                if holder['store'] is None:raise ValueError()
                if action=='configure-discovery':state['discovery_configured']=True
                elif action=='disable-discovery':state['discovery_configured']=False
                elif action=='unconfirm-next-discovery-job':
                    if state['discovery_unconfirm_next']:raise ValueError()
                    state['discovery_unconfirm_next']=True
                else:
                    with holder['store'].connection() as connection:
                        pending=connection.execute("SELECT kind FROM jobs WHERE state='queued' ORDER BY created_at LIMIT 1").fetchone()
                    if pending is None or pending[0]!='wb_discover':raise ValueError()
                    class NoModels:
                        def __getattr__(self,_name):return forbidden()
                    if not actual_worker(holder['store'],NoModels()).run_one():raise ValueError()
                    state['discovery_worker_steps']+=1
            elif action=='seed-flight-documents' and set(value)=={'action'}:
                selected=holder['store']
                if selected is None or holder['flight_seeded']:raise ValueError()
                holder['flight_seeded']=True
                documents=[]
                for index in range(2):
                    identifier='doc_'+('d' if index==0 else 'e')*32
                    registration='OWN-FLT-D' if index==0 else 'OWN-FLT-M'
                    serial='owned-flight-'+str(index)
                    writer=PdfWriter();page=writer.add_blank_page(width=500,height=300)
                    page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
                    lines=['Owned synthetic aircraft evidence; no real aircraft data',
                        'Registration '+registration+'; serial '+serial,
                        'Basic empty weight: 1000 lb; empty arm: 10 in',
                        'Synthetic datum: owned-flight; unusable fuel included',
                        'Seats: 2; front arm: 0 in; baggage arm: 30 in; maximum baggage: 100 lb',
                        'Envelope: 1000 to 3000 lb; CG 0 to 30 in',
                        'Ramp, takeoff, landing maximum: 3000 lb',
                        'Synthetic fixture has no separate zero-fuel maximum',
                        'Main tank: 40 US gal usable; density 6 lb/US gal; arm 20 in']
                    content=DecodedStreamObject()
                    content.set_data(('BT /F1 10 Tf 15 275 Td '+' 0 -22 Td '.join('('+line+') Tj' for line in lines)+' ET').encode('ascii'))
                    page[NameObject('/Contents')]=writer._add_object(content)
                    output=BytesIO();writer.write(output);data=output.getvalue()
                    digest=hashlib.sha256(data).hexdigest()
                    with (selected.objects/(digest+'.pdf')).open('xb') as file:file.write(data)
                    metadata=library.metadata(dict(icao='Z8GW',title='Owned synthetic flight source',
                        variant='Owned wire',revision='F1',scope='aircraft',tails=[registration],
                        serial_applicability=serial))
                    with selected.connection() as connection:
                        connection.execute("INSERT INTO documents VALUES (?,?,?,?,?,'queued',NULL,NULL)",
                            (identifier,digest,'Z8GW',json.dumps(metadata),'2026-01-01T00:00:00Z'))
                    selected.index(identifier,ocr=False)
                    document=selected.get(identifier)
                    if document['status']!='indexed':raise ValueError()
                    documents.append(dict(document_id=identifier,document_sha256=digest,
                        document_index_identity=selected.index_identity(identifier),registration=registration,
                        serial_number=serial))
                state['flight_documents_seeded']=len(documents)
                return dict(accepted=True,documents=documents)
            elif action=='seed-cohort-documents' and set(value)=={'action'}:
                selected=holder['store']
                if selected is None or holder['seeded']:raise ValueError()
                documents=[]
                for index in range(2):
                    identifier='doc_'+('a' if index==0 else 'b')*32
                    data=('%PDF-1.7\nOwned synthetic wire source '+str(index)).encode()
                    digest=hashlib.sha256(data).hexdigest()
                    with (selected.objects/(digest+'.pdf')).open('xb') as output:output.write(data)
                    metadata=dict(icao='Z8GW',variant='Owned wire',revision='A',scope='type',tails=[])
                    with selected.connection() as connection:
                        connection.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                            (identifier,digest,'Z8GW',json.dumps(metadata),'2026-01-01T00:00:00Z',json.dumps(dict(page_count=1))))
                        connection.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                            (identifier,'Owned synthetic loading data '+str(index)+'\nBasic empty weight: '+str(1000+200*index)+' lb\nEmpty moment: '+str(10000+14000*index)+' lb-in\nFuel consumption: '+str(9+2*index)+' US gal/h\nInstalled seats: 2'))
                    documents.append(dict(document_id=identifier,document_sha256=digest,
                        document_index_identity=selected.index_identity(identifier)))
                holder['seeded']=True
                return dict(accepted=True,documents=documents)
            elif action in {'unconfirm-next-write','stop'} and set(value)=={'action'}:
                if action=='stop':server.should_exit=True
                else:state['unconfirm_next']=True
            else:raise ValueError()
        except (ValueError,TypeError):raise HTTPException(422,'Invalid private fixture control')
        return {'accepted':True}

    # A literal loopback listener is allocated by this process; no supplied URL,
    # normal factory or deployment binding controls its address.
    listener=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
    listener.bind(('127.0.0.1',0));listener.listen(128);listener.setblocking(False)
    server=uvicorn.Server(uvicorn.Config(app,log_level='error',access_log=False,lifespan='off',timeout_graceful_shutdown=3))
    task=asyncio.create_task(server.serve(sockets=[listener]))
    for _ in range(1000):
        if server.started:break
        if task.done():await task
        await asyncio.sleep(.01)
    if not server.started:raise RuntimeError('Owned fixture did not become ready')
    print(json.dumps(dict(origin='http://127.0.0.1:'+str(listener.getsockname()[1]),capability=capability,token=token)),flush=True)
    await task
    (root/'terminal.json').write_text(json.dumps(dict(**state,models_initialized=installed['models'] is not None,worker_started=installed['worker'] is not None),indent=2)+'\n')
    if state['forbidden_effects'] or installed['models'] is not None or installed['worker'] is not None:
        raise RuntimeError('Private W&B fixture attempted forbidden effects')


if __name__=='__main__':asyncio.run(main())
