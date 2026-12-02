"""Mounted private guard and common public credential client, with synthetic IPC only."""
import asyncio
import json
import sys
from types import SimpleNamespace

from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
import pytest

from app.routers import filing
from app.utils.paths import add_package_path

add_package_path('keystore/python')
import keystore

A = 'synthetic-current-one-32-characters-minimum'
B = 'synthetic-current-two-32-characters-minimum'
LEGACY = 'synthetic-legacy-token-32-characters-minimum'
PATH = '/api/filing/drafts'


@pytest.fixture
def authority(tmp_path, monkeypatch):
    state, counter = tmp_path / 'authority.json', tmp_path / 'calls.jsonl'
    executable = tmp_path / 'client'
    executable.write_text(f'#!{sys.executable}\n' + r'''
import sys,json
from pathlib import Path
request=json.load(sys.stdin)
assert request=={'operation':'resolve','keys':['FLIGHT_SERVICE_TOKEN']}
with open(COUNTER,'a') as f:f.write('resolve\n')
state=json.loads(Path(STATE).read_text())
if state.get('error'):
 print('synthetic-private-authority-detail',file=sys.stderr);sys.exit(1)
data={'service':'flight-planner',**state}
if data.get('revision',0)>0:data.setdefault('key','FLIGHT_SERVICE_TOKEN')
print(json.dumps({'schema':'aviation/credential-response@1','data':data}))
'''.replace('COUNTER', repr(str(counter))).replace('STATE', repr(str(state))))
    executable.chmod(0o700)
    def put(**record): state.write_text(json.dumps(record))
    put(found=True, revision=1, value=A)
    for name in ('AVIATION_E2E_RUN_ID', 'AVIATION_KEYSTORE_BRIDGE', 'AVIATION_CREDENTIAL_ENDPOINT', 'AVIATION_CREDENTIAL_SOCKET'):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv('AVIATION_APP_ID', 'flight-planner')
    monkeypatch.setenv('AVIATION_CREDENTIAL_CLIENT', str(executable))
    monkeypatch.setenv('FLIGHT_SERVICE_TOKEN', LEGACY)
    monkeypatch.setenv('KEYSTORE_PATH', str(tmp_path/'private-legacy.json'))
    monkeypatch.setattr(keystore.SecretLoader, '_get_from_keystore', lambda self, key: None)
    app = FastAPI(); filing.install(app)
    effects=[]
    def workflow():
        effects.append('workflow')
        return SimpleNamespace(store=SimpleNamespace(listing=lambda *args,**kwargs: []))
    app.dependency_overrides[filing.workflow] = workflow
    def calls(): return counter.read_text().splitlines() if counter.exists() else []
    with TestClient(app) as client:
        yield SimpleNamespace(client=client, app=app, put=put, effects=effects, calls=calls)


def request(a,token): return a.client.get(PATH,headers={'Authorization':'Bearer '+token})


def test_current_token_rotates_without_reconstructing_guard(authority):
    a=authority
    assert request(a,A).status_code==200
    assert request(a,LEGACY).status_code==401
    a.put(found=True,revision=2,value=B)
    assert request(a,A).status_code==401
    assert request(a,B).status_code==200
    assert len(a.calls())==4 and a.effects==['workflow','workflow']
    a.put(found=False,revision=3)
    assert request(a,B).status_code==503
    assert a.client.get('/api/filing/capabilities').json()['private_api_configured'] is False
    assert len(a.calls())==6 and a.effects==['workflow','workflow']


@pytest.mark.parametrize('record',[
    {'found':False,'revision':2},
    {'found':True,'revision':2,'value':''},
    {'found':True,'revision':2,'value':'short'},
    {'found':True,'revision':2,'value':{}},
    {'found':True,'revision':2,'value':A,'service':'foreign'},
    {'found':True,'revision':2,'value':A,'key':'foreign'},
    {'error':True},
])
def test_current_refusal_fences_legacy_before_body_and_dependencies(authority,record):
    a=authority;a.put(**record)
    result=a.client.post('/api/filing/actions/execute',content=b'{private-fixture',headers={'Authorization':'Bearer '+LEGACY,'Content-Type':'application/json'})
    assert result.status_code==503
    assert result.json()=={'detail':filing.UNAVAILABLE}
    assert result.headers['cache-control']=='private, no-store'
    assert not a.effects and len(a.calls())==1
    assert all(value not in result.text for value in (A,LEGACY,'synthetic-private-authority-detail','foreign'))


@pytest.mark.parametrize('value',[A,'','short'])
def test_never_managed_preserves_only_existing_environment_path(authority,monkeypatch,value):
    a=authority;a.put(found=False,revision=0);monkeypatch.setenv('FLIGHT_SERVICE_TOKEN',value)
    assert request(a,value).status_code==(200 if len(value)>=32 else 503)
    assert len(a.calls())==1


def test_never_managed_does_not_enable_previously_unused_legacy_store(authority,monkeypatch):
    a=authority;a.put(found=False,revision=0);monkeypatch.delenv('FLIGHT_SERVICE_TOKEN')
    monkeypatch.setattr(keystore.SecretLoader,'_get_from_keystore',lambda self,key:A)
    assert request(a,A).status_code==503
    assert not a.effects


def test_unenrolled_environment_compatibility_needs_no_loader(authority,monkeypatch):
    a=authority;monkeypatch.delenv('AVIATION_CREDENTIAL_CLIENT')
    monkeypatch.setattr(filing,'_private_token_record',lambda:pytest.fail('Unenrolled guard loaded a provider'))
    assert request(a,LEGACY).status_code==200
    assert not a.calls()


@pytest.mark.parametrize('mode',['isolated','wrong-service','loader-error','malformed-record'])
def test_refusal_does_not_consume_actual_request_stream(authority,monkeypatch,mode):
    a=authority
    if mode=='isolated':monkeypatch.setenv('AVIATION_E2E_RUN_ID','')
    elif mode=='wrong-service':monkeypatch.setenv('AVIATION_APP_ID','foreign')
    elif mode=='loader-error':
        def broken():raise RuntimeError('synthetic-private-loader-detail')
        monkeypatch.setattr(filing,'_private_token_record',broken)
    else:monkeypatch.setattr(filing,'_private_token_record',lambda:{'managed':'yes','value':LEGACY})
    reads=[]
    async def receive():reads.append(True);raise AssertionError('Request body consumed before admission')
    route=next(route for route in filing.router.routes if route.path==PATH and 'GET' in route.methods)
    incoming=Request({'type':'http','method':'GET','path':PATH,'query_string':b'','headers':[(b'authorization',('Bearer '+LEGACY).encode())]},receive=receive)
    with pytest.raises(HTTPException) as error:asyncio.run(route.get_route_handler()(incoming))
    assert error.value.status_code==503 and error.value.detail==filing.UNAVAILABLE
    assert not reads and not a.effects and not a.calls()


@pytest.mark.parametrize('record,status,configured',[
    ({'found':True,'revision':1,'value':A},200,True),
    ({'found':False,'revision':2},200,False),
    ({'found':True,'revision':2,'value':'short'},200,False),
    ({'error':True},503,None),
])
def test_public_readiness_is_current_redacted_and_provider_free(authority,record,status,configured):
    a=authority;a.put(**record)
    result=a.client.get('/api/filing/capabilities')
    assert result.status_code==status
    if status==200:
        assert result.json()['private_api_configured'] is configured
        assert result.json()['provider_access_verified'] is False
    else:assert result.json()=={'detail':filing.UNAVAILABLE}
    assert not a.effects and len(a.calls())==1
    assert all(value not in result.text for value in (A,B,LEGACY,'synthetic-private-authority-detail'))


def test_discovery_advertises_private_auth_and_fixed_failures_without_authority_reads(authority):
    a=authority;schema=a.client.get('/openapi.json').json()
    for path,methods in schema['paths'].items():
        if path.startswith('/api/filing/') and path!='/api/filing/capabilities':
            for operation in methods.values():
                assert operation['security']==[{'FlightServiceBearer':[]}]
                for status in ('401','503'):
                    assert operation['responses'][status]['content']['application/json']['schema']['$ref'].endswith('/PrivateAccessError')
    assert '503' in schema['paths']['/api/filing/capabilities']['get']['responses']
    assert not a.calls() and not a.effects


def test_guard_does_not_block_event_loop_while_authority_waits(authority,monkeypatch):
    import threading
    a=authority;entered=threading.Event();release=threading.Event();observed=[]
    def waiting_token():
        entered.set();observed.append(release.wait(2));return None
    monkeypatch.setattr(filing,'private_token',waiting_token)
    async def receive():raise AssertionError('Refused request body consumed')
    route=next(route for route in filing.router.routes if route.path==PATH and 'GET' in route.methods)
    incoming=Request({'type':'http','method':'GET','path':PATH,'query_string':b'','headers':[]},receive=receive)
    async def exercise():
        task=asyncio.create_task(route.get_route_handler()(incoming))
        try:
            assert await asyncio.to_thread(entered.wait,2)
            # This callback must execute while the resolver is still waiting.
            assert not task.done()
            release.set()
            with pytest.raises(HTTPException) as error:await task
            assert error.value.status_code==503
        finally:
            release.set()
            try:await task
            except HTTPException:pass
    asyncio.run(exercise())
    assert observed==[True] and not a.effects and not a.calls()
