"""Actual imports/native binding and real private bridge qualify startup authority."""
import json
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace

import pytest

APP = Path(__file__).resolve().parents[1]
WORKSPACE = next(parent for parent in APP.parents
                 if (parent / "packages/keystore/python").is_dir())
BUILT_BRIDGE = WORKSPACE / "packages/keystore/dist/bridge.js"
BRIDGE = BUILT_BRIDGE if BUILT_BRIDGE.is_file() else Path(os.environ.get("AVIATION_KEYSTORE_BRIDGE", "/missing/credential-bridge"))


@pytest.fixture
def bootstrap(tmp_path):
    assert BRIDGE.is_file(), "Build @aviation/keystore and its SDK before application tests"
    state, counter = tmp_path / "state.json", tmp_path / "calls.jsonl"
    executable = tmp_path / "client"
    executable.write_text(f"#!{sys.executable}\n" + r'''
import json,sys
from pathlib import Path
request=json.load(sys.stdin)
assert request['operation']=='resolve' and len(request['keys'])==1
key=request['keys'][0]
state=json.loads(Path(STATE).read_text())
with open(COUNTER,'a') as output:output.write(json.dumps(request['keys'])+'\n')
if state.get('mode')=='error':
 print('synthetic-private-provider',file=sys.stderr);sys.exit(1)
record=state.get('records',{}).get(key,{'found':False,'revision':0})
data={'service':state.get('service','flightschool'),**record}
if data['revision']>0:data['key']=key
print(json.dumps({'schema':'aviation/credential-response@1','data':data}))
'''.replace('STATE', repr(str(state))).replace('COUNTER', repr(str(counter))))
    executable.chmod(0o700)
    def record(**overrides):
        records = {
            "SECRET_KEY": {"found": True, "revision": 1, "value": "synthetic-central-session"},
            "WTF_CSRF_SECRET_KEY": {"found": True, "revision": 1, "value": "synthetic-central-csrf"},
            "DATABASE_URL": {"found": True, "revision": 1, "value": "sqlite:///" + str(tmp_path / "app.db")},
            "GOOGLE_CLIENT_ID": {"found": True, "revision": 1, "value": "synthetic-client-id"},
            "GOOGLE_CLIENT_SECRET": {"found": True, "revision": 1, "value": "synthetic-client-secret"},
        }
        records.update(overrides)
        state.write_text(json.dumps({"records": records}))
    record()
    env = dict(os.environ)
    for name in list(env):
        if name.startswith("AVIATION_CREDENTIAL_") or name in ("AVIATION_APP_ID", "AVIATION_E2E_RUN_ID", "AVIATION_KEYSTORE_BRIDGE", "DATABASE_URL") or name.endswith(("_KEY", "_TOKEN", "_SECRET", "_PASSWORD")):
            env.pop(name, None)
    env.update(PYTHONPATH=os.pathsep.join([str(APP), str(WORKSPACE / "packages/shared-sdk/python"), str(WORKSPACE / "packages/keystore/python")]),
               AVIATION_CREDENTIAL_CLIENT=str(executable), AVIATION_APP_ID="flightschool",
               AVIATION_KEYSTORE_BRIDGE=str(BRIDGE), KEYSTORE_PATH=str(tmp_path / "legacy.keystore"),
               KEYSTORE_ENCRYPTION_KEY="synthetic-test-store-encryption-key-at-least-32-bytes",
               SECRET_KEY="synthetic-stale-environment", WTF_CSRF_SECRET_KEY="synthetic-stale-csrf",
               DATABASE_URL="sqlite:///" + str(tmp_path / "stale.db"), GITHUB_ISSUES_AUTOREPORT="0")
    def run(code, **changes):
        selected = {**env, **changes}
        selected = {k: v for k, v in selected.items() if v is not None}
        return subprocess.run([sys.executable, "-c", code], cwd=APP, env=selected,
                              capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    return SimpleNamespace(record=record, env=env, run=run, state=state,
                           counter=counter, executable=executable, root=tmp_path)


def passed(result):
    assert result.returncode == 0, result.stdout + result.stderr


def test_bootstrap_reads_current_central_values_but_existing_config_is_startup_scoped(bootstrap):
    b = bootstrap
    passed(b.run("import config,app_secrets,json;from pathlib import Path;"
                 "assert config.Config.SECRET_KEY=='synthetic-central-session';"
                 "assert config.Config.WTF_CSRF_SECRET_KEY=='synthetic-central-csrf';"
                 + f"p=Path({str(b.state)!r});s=json.loads(p.read_text());"
                 "s['records']['SECRET_KEY']={'found':True,'revision':2,'value':'synthetic-central-second'};p.write_text(json.dumps(s));"
                 "assert app_secrets.get_secret_key()=='synthetic-central-second';"
                 "assert config.Config.SECRET_KEY=='synthetic-central-session'"))


@pytest.mark.parametrize("module", ["keystore", "app_secrets"])
@pytest.mark.parametrize("isolated", [False, True])
def test_protected_bootstrap_import_failures_never_select_stale_environment(bootstrap, module, isolated):
    b = bootstrap
    code = ("import builtins;original=builtins.__import__\n"
            "def guarded(name,*args,**kwargs):\n"
            f" if name=={module!r}:raise ImportError('synthetic-private-provider')\n"
            " return original(name,*args,**kwargs)\n"
            "builtins.__import__=guarded\nimport config\n")
    result = b.run(code, AVIATION_E2E_RUN_ID=("e2e_" + "a" * 32) if isolated else None,
                   AVIATION_CREDENTIAL_CLIENT=None if isolated else str(b.executable))
    assert result.returncode != 0 and "Credential provider is unavailable" in result.stderr
    assert "synthetic-private-provider" not in result.stderr
    assert "synthetic-stale-environment" not in result.stdout + result.stderr
    assert not b.counter.exists()


@pytest.mark.parametrize("mode", ["revoked", "error", "foreign"])
def test_managed_absence_or_authority_failure_refuses_configuration_defaults(bootstrap, mode):
    b = bootstrap
    if mode == "revoked":b.record(SECRET_KEY={"found": False, "revision": 2})
    else:
        state = json.loads(b.state.read_text())
        state["mode" if mode == "error" else "service"] = "error" if mode == "error" else "foreign"
        b.state.write_text(json.dumps(state))
    result = b.run("import config")
    assert result.returncode != 0
    assert "synthetic-stale-environment" not in result.stdout + result.stderr
    assert "synthetic-private-provider" not in result.stderr


def test_never_managed_and_unenrolled_environment_compatibility(bootstrap):
    b = bootstrap
    b.state.write_text(json.dumps({"records": {}}))
    passed(b.run("import config;assert config.Config.SECRET_KEY=='synthetic-stale-environment'"))
    passed(b.run("import config;assert config.Config.SECRET_KEY=='synthetic-stale-environment'",
                 AVIATION_CREDENTIAL_CLIENT=None))


@pytest.mark.parametrize("record", [{"found": False, "revision": 2}, {"found": True, "revision": 2, "value": ""}])
def test_redirect_tombstone_or_blank_cannot_restore_default_or_construct_oauth(bootstrap, record):
    b = bootstrap;b.record(GOOGLE_REDIRECT_URI=record)
    passed(b.run("import config;assert not config.Config.GOOGLE_REDIRECT_URI;"
                 "from flask import Flask;from app import calendar_service as calendar\n"
                 "def forbidden(**kwargs):raise AssertionError('OAuth configuration must not be constructed')\n"
                 "calendar.GoogleOAuthConfig=forbidden\n"
                 "app=Flask('fixture');app.config.from_object(config.Config)\n"
                 "with app.app_context():\n"
                 " service=calendar.GoogleCalendarService();assert service.auth is None and service.client is None\n"))


def test_real_tagged_bridge_bootstrap_ignores_normal_client_and_environment(bootstrap):
    b = bootstrap;run = "e2e_" + "c" * 32;store = b.root / run / "settings.keystore"
    code = ("from keystore import SecretLoader\n"
            f"owner=SecretLoader('flightschool',bridge_path={str(BRIDGE)!r},fallback_to_env=False)\n"
            "owner.set('SECRET_KEY','synthetic-tagged-session')\n"
            "owner.set('WTF_CSRF_SECRET_KEY','synthetic-tagged-csrf')\n"
            "import config,app_secrets\n"
            "assert config.Config.SECRET_KEY=='synthetic-tagged-session'\n"
            "assert config.Config.WTF_CSRF_SECRET_KEY=='synthetic-tagged-csrf'\n"
            "assert app_secrets.get_mail_password() is None\n"
            "assert config.Config.GOOGLE_REDIRECT_URI=='http://localhost:5000/booking/google-callback'\n"
            "entries=owner.entries();assert len(entries)==2\n"
            f"assert all(e['is_test_data'] and e['test_run_id']=={run!r} for e in entries)\n")
    passed(b.run(code, AVIATION_E2E_RUN_ID=run, KEYSTORE_PATH=str(store),
                 MAIL_PASSWORD="synthetic-normal-mail-secret", GOOGLE_REDIRECT_URI="https://synthetic-normal.example/callback"))
    assert not b.counter.exists()
    assert "synthetic-tagged-session" not in store.read_text()


def test_isolated_bootstrap_rejects_untagged_store_without_modifying_it(bootstrap):
    b = bootstrap;store = b.root / "normal.keystore"
    code = ("import os;from pathlib import Path;from keystore import SecretLoader\n"
            f"owner=SecretLoader('flightschool',bridge_path={str(BRIDGE)!r},fallback_to_env=False)\n"
            "owner.set('SECRET_KEY','synthetic-ordinary-store')\n"
            f"p=Path({str(store)!r});before=p.read_bytes()\n"
            "os.environ['AVIATION_E2E_RUN_ID']='e2e_'+'d'*32\n"
            "try:\n import config\nexcept Exception:\n pass\nelse:\n raise AssertionError('Untagged configuration was admitted')\n"
            "assert p.read_bytes()==before\n")
    passed(b.run(code, AVIATION_CREDENTIAL_CLIENT=None, KEYSTORE_PATH=str(store)))


@pytest.mark.parametrize("mode", ["missing", "outage", "revoked"])
def test_actual_settings_status_refuses_error_or_preserves_tombstone(bootstrap, client, monkeypatch, mode):
    import app_secrets
    b = bootstrap
    for key in ("AVIATION_CREDENTIAL_CLIENT", "AVIATION_APP_ID"):
        monkeypatch.setenv(key, b.env[key])
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "synthetic-stale-environment")
    if mode == "missing":
        monkeypatch.setattr(app_secrets, "KEYSTORE_AVAILABLE", False)
        monkeypatch.setattr(app_secrets, "_secrets", None)
    elif mode == "outage":
        b.state.write_text(json.dumps({"mode": "error"}))
    else:
        b.record(GOOGLE_CLIENT_ID={"found": False, "revision": 2})
    response = client.get("/api/settings")
    if mode == "revoked":
        assert response.status_code == 200
        service = next(s for s in response.get_json()["services"] if s["id"] == "google-oauth")
        field = next(f for f in service["fields"] if f["key"] == "GOOGLE_CLIENT_ID")
        assert field["configured"] is False
    else:
        assert response.status_code == 503 and response.get_json() == {"error": "Settings could not be loaded"}
    assert "synthetic-stale-environment" not in response.get_data(as_text=True)
