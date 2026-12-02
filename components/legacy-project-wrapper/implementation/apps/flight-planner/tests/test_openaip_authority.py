"""Mounted OpenAIP routes exercise common loader and native executable boundary."""
import builtins
import json
import sys
from types import SimpleNamespace

import pytest

from app.config import Settings, settings
from app.services import aviation_sources as sources, ga_data
from app.utils.paths import add_package_path

add_package_path('keystore/python')
import keystore

URL = '/api/aviation-data/openaip/airports?country=DE&limit=1'
CATALOG = '/api/aviation-data/sources'


@pytest.fixture
def authority(tmp_path, monkeypatch):
    state, counter = tmp_path / 'state.json', tmp_path / 'calls.jsonl'
    executable = tmp_path / 'client'
    executable.write_text(f'#!{sys.executable}\n' + r'''
import sys,json
from pathlib import Path
request=json.load(sys.stdin)
assert request=={'operation':'resolve','keys':['OPENAIP_API_KEY']}
with open(COUNTER,'a') as f:f.write('resolve\n')
state=json.loads(Path(STATE).read_text())
if state.get('error'):
 print('synthetic-private-provider',file=sys.stderr);sys.exit(1)
data={'service':'flight-planner',**state}
if data.get('revision',0)>0:data.setdefault('key','OPENAIP_API_KEY')
print(json.dumps({'schema':'aviation/credential-response@1','data':data}))
'''.replace('COUNTER', repr(str(counter))).replace('STATE', repr(str(state))))
    executable.chmod(0o700)
    def put(**record):
        state.write_text(json.dumps(record))
    put(found=True, revision=1, value='synthetic-central-one')
    for name in ('AVIATION_E2E_RUN_ID', 'AVIATION_KEYSTORE_BRIDGE', 'AVIATION_CREDENTIAL_ENDPOINT', 'AVIATION_CREDENTIAL_SOCKET'):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv('AVIATION_APP_ID', 'flight-planner')
    monkeypatch.setenv('AVIATION_CREDENTIAL_CLIENT', str(executable))
    monkeypatch.setenv('OPENAIP_API_KEY', 'synthetic-stale-env')
    monkeypatch.setattr(settings, 'openaip_api_key', 'synthetic-stale-settings')
    monkeypatch.setattr(keystore.SecretLoader, '_get_from_keystore', lambda self, key: 'synthetic-legacy-store')
    ga_data._CACHE.clear()
    headers, licenses = [], []
    def fetch(url, params=None, **kwargs):
        if url.endswith('schema.json'):
            licenses.append(url)
            return {'info': {'license': {'name': sources.LICENSE, 'url': sources.LICENSE_URL}}}
        key = kwargs['headers']['x-openaip-api-key']
        assert key not in url and 'apiKey' not in params
        headers.append(key)
        return {'items': [{'call': len(headers)}], 'totalCount': 1, 'totalPages': 1, 'page': 1}
    monkeypatch.setattr(ga_data, 'fetch', fetch)
    def calls():
        return counter.read_text().splitlines() if counter.exists() else []
    yield SimpleNamespace(put=put, headers=headers, licenses=licenses, calls=calls)
    ga_data._CACHE.clear()


def configured(client):
    response = client.get(CATALOG)
    assert response.status_code == 200, response.text
    return next(s['configured'] for s in response.json()['sources'] if s['id'] == 'openaip')


def test_routes_rotate_revoke_and_reauthorize_cached_identity(client, authority):
    a = authority
    assert client.get(URL).status_code == 200
    assert client.get(URL).status_code == 200
    assert a.headers == ['synthetic-central-one'] and len(a.calls()) == 2
    a.put(found=True, revision=2, value='synthetic-central-two')
    response = client.get(URL)
    assert response.status_code == 200 and response.json()['records'] == [{'call': 2}]
    assert configured(client)
    assert a.headers == ['synthetic-central-one', 'synthetic-central-two']
    a.put(found=False, revision=3)
    assert client.get(URL).status_code == 503
    assert not configured(client)
    assert len(a.headers) == 2 and len(a.licenses) == 1
    # Same currently authorized value may reuse its identity after a fresh check.
    a.put(found=True, revision=4, value='synthetic-central-two')
    assert client.get(URL).json()['records'] == [{'call': 2}]
    assert len(a.calls()) == 7 and len(a.headers) == 2
    assert all(secret not in response.text for secret in a.headers)


@pytest.mark.parametrize('record, catalog_status', [
    ({'found': False, 'revision': 2}, 200),
    ({'found': True, 'revision': 2, 'value': ''}, 200),
    ({'found': True, 'revision': 2, 'value': 'invalid\nkey'}, 503),
    ({'found': True, 'revision': 2, 'value': {'invalid': True}}, 503),
    ({'found': True, 'revision': 2, 'value': 'x' * 16385}, 503),
    ({'found': True, 'revision': 2, 'value': 'valid', 'service': 'foreign'}, 503),
    ({'found': True, 'revision': 2, 'value': 'valid', 'key': 'foreign'}, 503),
    ({'error': True}, 503),
])
def test_warm_cache_never_bypasses_current_refusal(client, authority, record, catalog_status):
    a = authority
    assert client.get(URL).status_code == 200
    a.put(**record)
    response = client.get(URL)
    catalog = client.get(CATALOG)
    assert response.status_code == 503 and catalog.status_code == catalog_status
    if catalog_status == 200:
        assert not next(s['configured'] for s in catalog.json()['sources'] if s['id'] == 'openaip')
    else:
        assert catalog.json() == {'detail': 'OpenAIP credentials unavailable'}
    assert a.headers == ['synthetic-central-one'] and len(a.licenses) == 1
    assert len(a.calls()) == 3
    assert all(s not in response.text + catalog.text for s in ['synthetic-stale', 'synthetic-central', 'synthetic-private-provider', 'invalid\nkey'])


@pytest.mark.parametrize('raw, expected', [('synthetic-explicit', 'synthetic-explicit'), ('', None), (None, 'synthetic-legacy-store')])
def test_never_managed_preserves_raw_precedence_then_legacy_store(client, authority, monkeypatch, raw, expected):
    authority.put(found=False, revision=0)
    monkeypatch.setattr(settings, 'openaip_api_key', raw)
    assert configured(client) is (expected is not None)
    assert client.get(URL).status_code == (200 if expected else 503)
    assert authority.headers == ([expected] if expected else [])
    assert len(authority.calls()) == 2


def test_unenrolled_explicit_value_does_not_require_provider(client, authority, monkeypatch):
    monkeypatch.delenv('AVIATION_CREDENTIAL_CLIENT')
    monkeypatch.setattr(sources, '_openaip_record', lambda: pytest.fail('Explicit unenrolled settings need no provider'))
    assert configured(client) and client.get(URL).status_code == 200
    assert authority.headers == ['synthetic-stale-settings'] and not authority.calls()


@pytest.mark.parametrize('mode', ['isolated', 'foreign-app', 'import-failure'])
def test_role_fixture_and_bootstrap_fences_before_normal_provider(client, authority, monkeypatch, mode):
    if mode == 'isolated':
        monkeypatch.setenv('AVIATION_E2E_RUN_ID', '')
    elif mode == 'foreign-app':
        monkeypatch.setenv('AVIATION_APP_ID', 'foreign')
    else:
        original = builtins.__import__
        def guarded(name, *args, **kwargs):
            if name == 'keystore':
                raise ImportError('synthetic-private-provider')
            return original(name, *args, **kwargs)
        monkeypatch.setattr(builtins, '__import__', guarded)
    response = client.get(URL)
    catalog = client.get(CATALOG)
    assert response.status_code == 503
    assert catalog.status_code == (200 if mode == 'isolated' else 503)
    assert not authority.calls() and not authority.headers and not authority.licenses
    assert 'synthetic-private-provider' not in response.text + catalog.text


def test_settings_openaip_field_retains_raw_provenance(monkeypatch):
    monkeypatch.setenv('OPENWEATHERMAP_API_KEY', 'synthetic-other')
    monkeypatch.setenv('OPENTOPOGRAPHY_API_KEY', 'synthetic-other')
    monkeypatch.delenv('OPENAIP_API_KEY', raising=False)
    from app import secrets
    monkeypatch.setattr(secrets, 'get_secret', lambda key: pytest.fail('No startup credential snapshot'))
    assert Settings(_env_file=None).openaip_api_key is None
    assert Settings(_env_file=None, openaip_api_key='').openaip_api_key == ''


def test_never_managed_does_not_swallow_legacy_provider_failure(client, authority, monkeypatch):
    authority.put(found=False, revision=0)
    def unavailable(self, key):
        raise keystore.KeystoreError('synthetic-private-provider')
    monkeypatch.setattr(keystore.SecretLoader, '_get_from_keystore', unavailable)
    assert client.get(URL).json() == {'detail': 'OpenAIP credentials unavailable'}
    assert client.get(CATALOG).json() == {'detail': 'OpenAIP credentials unavailable'}
    assert len(authority.calls()) == 2 and not authority.headers and not authority.licenses



def test_discovery_schemas_declare_credential_unavailability(client):
    response = client.get('/api/openapi.json')
    assert response.status_code == 200
    schema = response.json()
    for path in ['/api/aviation-data/openaip/{resource}', CATALOG]:
        unavailable = schema['paths'][path]['get']['responses']['503']
        assert unavailable['content']['application/json']['schema'] == {
            '$ref': '#/components/schemas/SourceUnavailableResponse'
        }
    detail = schema['components']['schemas']['SourceUnavailableResponse']
    assert detail['properties']['detail']['type'] == 'string' and detail['required'] == ['detail']
