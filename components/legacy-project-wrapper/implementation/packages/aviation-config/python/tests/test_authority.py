"""Credential authority must precede legacy caches and default values."""
from aviation_config import AviationConfig


def test_enrolled_unknown_group_does_not_probe_aliases_in_a_second_snapshot(monkeypatch):
    monkeypatch.setenv('AVIATION_CREDENTIAL_CLIENT', '/synthetic/helper')
    monkeypatch.setenv('RCC_API_TOKEN', 'synthetic-legacy-env')
    calls = []
    class Canonical:
        def resolve(self, key, aliases, **options):
            calls.append((key, aliases))
            return {'managed': False}
    class ForbiddenLegacy:
        def resolve(self, *args, **kwargs):
            raise AssertionError('alias-only central snapshot')
    config = AviationConfig('g1000-simulator')
    config._loaders['rcc'] = Canonical()
    config._legacy_loader = ForbiddenLegacy()
    assert config.get('rcc', 'api_token') == 'synthetic-legacy-env'
    assert calls == [('api_token', ('RCC_API_TOKEN',))]


def test_managed_absence_and_empty_string_survive_config_defaults(monkeypatch):
    monkeypatch.setenv('AVIATION_CREDENTIAL_CLIENT', '/synthetic/helper')
    monkeypatch.setenv('RCC_API_TOKEN', 'synthetic-stale-env')
    class Canonical:
        result = {'managed': True}
        def resolve(self, *args, **kwargs):
            return self.result
    loader = Canonical()
    config = AviationConfig('g1000-simulator')
    config._loaders['rcc'] = loader
    assert config.get('rcc', 'api_token', 'unsafe-default') is None
    loader.result = {'managed': True, 'value': ''}
    assert config.get('rcc', 'api_token', 'unsafe-default') == ''


def test_central_rotation_and_revocation_override_a_warm_legacy_cache(monkeypatch):
    from keystore import SecretLoader
    loader = SecretLoader('rcc')
    loader._cache['api_token'] = 'synthetic-stale-cached-value'
    class Client:
        record = {'found': False, 'revision': 0}
        def resolve(self, keys):
            assert keys == ['rcc.api_token', 'RCC_API_TOKEN']
            return self.record
    client = Client()
    monkeypatch.setenv('AVIATION_APP_ID', 'aviation-chat')
    monkeypatch.setattr(loader, '_central_client', lambda: client)
    assert loader.resolve('api_token', ['RCC_API_TOKEN'])['value'] == 'synthetic-stale-cached-value'
    client.record = {'found': True, 'revision': 1, 'value': 'synthetic-rotated'}
    assert loader.resolve('api_token', ['RCC_API_TOKEN']) == {'managed': True, 'value': 'synthetic-rotated'}
    client.record = {'found': False, 'revision': 2}
    assert loader.resolve('api_token', ['RCC_API_TOKEN']) == {'managed': True}
