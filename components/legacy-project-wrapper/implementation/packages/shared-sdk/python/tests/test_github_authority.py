import json
import logging
import os
import shlex
from types import SimpleNamespace
import urllib.request

import pytest

from aviation.github_issues import GitHubIssueCreator, install_error_log_handler


@pytest.fixture
def authority(tmp_path, monkeypatch):
    service = "reporter-fixture"
    state, counter, incoming, failure = [tmp_path / name for name in ("state", "calls", "input", "failure")]
    executable = tmp_path / "client"
    executable.write_text("#!/bin/sh\n/bin/cat > " + shlex.quote(str(incoming)) +
                          "\nprintf x >> " + shlex.quote(str(counter)) +
                          "\nif [ -e " + shlex.quote(str(failure)) +
                          " ]; then printf synthetic-private-provider >&2; exit 1; fi\n/bin/cat " + shlex.quote(str(state)) + "\n")
    executable.chmod(0o700)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(executable))
    monkeypatch.setenv("AVIATION_APP_ID", service)
    monkeypatch.delenv("AVIATION_E2E_RUN_ID", raising=False)
    monkeypatch.setenv("GITHUB_ISSUES_AUTOREPORT", "1")
    monkeypatch.setenv("GITHUB_ISSUES_AUTOREPORT_FORCE", "1")
    monkeypatch.setenv("GITHUB_ISSUES_TOKEN", "synthetic-stale-environment")
    calls, reply = [], {"status": 201}

    def record(**data):
        full = {"service": service, **data}
        if data.get("revision", 0) > 0 and "key" not in full:
            full["key"] = "GITHUB_ISSUES_TOKEN"
        state.write_text(json.dumps({"schema": "aviation/credential-response@1", "data": full}))

    def creator(**options):
        values = {"service_id": service, "repository": "fixture/repo", "token": "synthetic-stale-explicit"}
        values.update(options)
        return GitHubIssueCreator(**values)

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return json.dumps({"number": 42, "html_url": "https://github.com/fixture/repo/issues/42"}).encode()

    def transport(request, timeout):
        assert request.full_url == "https://api.github.com/repos/fixture/repo/issues"
        calls.append({"authorization": request.get_header("Authorization"), "body": json.loads(request.data)})
        if reply["status"] != 201:
            from urllib.error import HTTPError
            raise HTTPError(request.full_url, reply["status"], "synthetic rejection", {}, None)
        return Response()

    monkeypatch.setattr(urllib.request, "urlopen", transport)
    record(found=True, revision=1, value="synthetic-central-first")
    return SimpleNamespace(record=record, creator=creator, calls=calls, state=state,
                           counter=counter, incoming=incoming, failure=failure, reply=reply)


def issue(creator, title):
    return creator.create_issue(title=title, body="Synthetic report")


def test_existing_instance_observes_rotation_and_revocation(authority):
    a = authority
    creator = a.creator()
    assert issue(creator, "first").created
    a.record(found=True, revision=2, value="synthetic-central-second")
    assert issue(creator, "second").created
    a.record(found=False, revision=3)
    assert not creator.enabled()
    assert not issue(creator, "revoked").created
    assert [c["authorization"] for c in a.calls] == ["Bearer synthetic-central-first", "Bearer synthetic-central-second"]
    assert json.loads(a.incoming.read_text()) == {"operation": "resolve", "keys": ["GITHUB_ISSUES_TOKEN"]}


def test_terminal_newlines_and_malformed_managed_values_never_reach_http(authority):
    a = authority
    creator = a.creator()
    for value in ("", " ", "synthetic\n", "synthetic\r\n", "synthetic\ttoken", "\x00", "a" * 16385, 42, None):
        a.record(found=True, revision=2, value=value)
        assert not issue(creator, "invalid-value").created
    assert not a.calls


def test_malformed_authority_and_outage_never_use_stale_values(authority):
    a = authority
    creator = a.creator()
    for data in (
        {"service": "foreign", "found": True, "revision": 1, "value": "synthetic-private-provider"},
        {"found": False, "revision": 0, "value": "synthetic-private-provider"},
        {"found": False, "revision": 0, "key": "GITHUB_ISSUES_TOKEN"},
        {"found": False, "revision": 1, "key": "FOREIGN"},
        {"found": False, "revision": 1, "value": "synthetic-private-provider"},
        {"found": True, "revision": 1, "value": "synthetic-private-provider", "error": False},
        {"found": True, "revision": -1, "value": "synthetic-private-provider"},
    ):
        a.record(**data)
        result = issue(creator, "invalid-authority")
        assert not result.created
        assert "synthetic-private-provider" not in repr(result)
    a.failure.write_text("fail")
    assert not creator.enabled()
    assert not issue(creator, "outage").created
    assert not a.calls


def test_never_managed_compatibility_uses_current_environment(authority, monkeypatch):
    a = authority
    a.record(found=False, revision=0)
    assert issue(a.creator(), "explicit").created
    creator = a.creator(token=None)
    assert issue(creator, "environment-first").created
    monkeypatch.setenv("GITHUB_ISSUES_TOKEN", "synthetic-current-environment")
    assert issue(creator, "environment-second").created
    assert [c["authorization"] for c in a.calls] == ["Bearer synthetic-stale-explicit", "Bearer synthetic-stale-environment", "Bearer synthetic-current-environment"]
    a.record(found=False, revision=1)
    assert not issue(creator, "managed-absence").created
    assert len(a.calls) == 3


def test_unconfigured_instance_observes_first_central_value(authority, monkeypatch):
    a = authority
    a.record(found=False, revision=0)
    monkeypatch.delenv("GITHUB_ISSUES_TOKEN")
    creator = a.creator(token=None)
    assert not creator.enabled()
    a.record(found=True, revision=1, value="synthetic-created-later")
    assert issue(creator, "created-later").created
    assert a.calls[0]["authorization"] == "Bearer synthetic-created-later"


def test_e2e_force_flags_and_invalid_identity_deny_before_helper(authority, monkeypatch):
    a = authority
    for run in ("", "e2e_" + "a" * 32):
        monkeypatch.setenv("AVIATION_E2E_RUN_ID", run)
        assert not issue(a.creator(), "isolated").created
    monkeypatch.delenv("AVIATION_E2E_RUN_ID")
    monkeypatch.setenv("GITHUB_ISSUES_AUTOREPORT", "0")
    assert not issue(a.creator(), "disabled").created
    monkeypatch.setenv("GITHUB_ISSUES_AUTOREPORT", "1")
    assert not issue(a.creator(require_debug=True, debug=False), "no-debug").created
    assert not issue(a.creator(service_id="reporter-fixture\n"), "invalid-service").created
    assert not a.counter.exists()
    assert not a.calls


def test_http_dedupe_budget_and_no_retry(authority):
    a = authority
    creator = a.creator()
    assert issue(creator, "duplicate").created
    assert issue(creator, "duplicate").reason == "deduped"
    for index in range(1, 5):
        assert issue(creator, f"unique-{index}").created
    assert "rate limited" in issue(creator, "limited").reason
    assert len(a.calls) == 5
    a.reply["status"] = 503
    assert not issue(a.creator(), "upstream-error").created
    assert len(a.calls) == 6


def test_log_hook_startup_policy_and_current_authority(authority, monkeypatch):
    a = authority
    a.record(found=False, revision=0)
    monkeypatch.delenv("GITHUB_ISSUES_TOKEN")
    creator = a.creator(token=None)
    installed = []
    monkeypatch.setattr(logging.getLogger(), "addHandler", installed.append)
    assert install_error_log_handler(creator) is None
    assert not installed
    a.record(found=True, revision=1, value="synthetic-first-hook-token")
    handler = install_error_log_handler(creator)
    assert handler is installed[0]
    event = logging.LogRecord("fixture-app", logging.ERROR, __file__, 1, "Synthetic event", (),
                              (RuntimeError, RuntimeError("synthetic event"), None))
    a.record(found=False, revision=2)
    handler.emit(event)
    assert not a.calls
    a.record(found=True, revision=3, value="synthetic-current-hook-token")
    handler.emit(event)
    assert [c["authorization"] for c in a.calls] == ["Bearer synthetic-current-hook-token"]
