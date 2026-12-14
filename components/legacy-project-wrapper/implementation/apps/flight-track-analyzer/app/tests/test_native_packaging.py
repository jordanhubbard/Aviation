"""Exercise the actual native packager in an isolated Git tree; SSH is a sink."""
from pathlib import Path
import os
import hashlib
import signal
import shutil
import subprocess
import tarfile
import time
import sys
import re
import json

import pytest


IMPLEMENTATION = Path(__file__).resolve().parents[4]
DEPLOY = IMPLEMENTATION / 'apps/flight-track-analyzer/deploy/deploy.sh'


def command(args, cwd, env, timeout=180):
    process = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               start_new_session=True)
    try:
        output, _ = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        # The shell and its pnpm/build descendants belong to this invocation.
        # Give EXIT/TERM traps a bounded opportunity, then fail even if they exit0.
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        # Observe launcher exit without reaping it: keeping its PID reserved
        # prevents signaling a reused process group during final descendant kill.
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if hasattr(os, 'waitid') and hasattr(os, 'WNOWAIT'):
                if os.waitid(os.P_PID, process.pid,
                             os.WEXITED | os.WNOHANG | os.WNOWAIT) is not None:
                    break
            time.sleep(.02)
        # EOF/launcher exit alone cannot settle a TERM-ignoring, redirected child.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.communicate(timeout=5)
        raise
    assert process.returncode == 0, output.decode(errors='replace')[-12000:]
    return output


def executable(path, body):
    path.write_text(body)
    path.chmod(0o700)



@pytest.mark.parametrize('detached_output', [False, True])
def test_packaging_command_timeout_settles_owned_descendant(tmp_path, detached_output):
    pidfile = tmp_path / 'child.pid'
    program = r"""
import os,signal,subprocess,sys,time
from pathlib import Path
base=Path(sys.argv[1]); detached=sys.argv[2]=='True'
child_code="import signal,time;from pathlib import Path;import sys;"+(
    "signal.signal(signal.SIGTERM,signal.SIG_IGN);" if detached else ""
)+"Path(sys.argv[1]).write_text('ready');time.sleep(15)"
child=subprocess.Popen([sys.executable,'-c',child_code,str(base)+'.ready'],
    stdout=subprocess.DEVNULL if detached else None,
    stderr=subprocess.DEVNULL if detached else None)
def stop(*_):
    if not detached: child.wait(timeout=2)
    raise SystemExit(0)
signal.signal(signal.SIGTERM,stop)
while not Path(str(base)+'.ready').exists(): time.sleep(.01)
base.write_text(str(child.pid)+' '+str(os.getpgid(child.pid)))
time.sleep(15)
child.wait()
"""
    started = time.monotonic()
    try:
        with pytest.raises(subprocess.TimeoutExpired):
            command([sys.executable, '-c', program, str(pidfile), str(detached_output)],
                    tmp_path, {'PATH': os.environ['PATH']}, timeout=3)
        assert time.monotonic() - started < 12, 'Timeout cleanup was not bounded'
        pid, group = map(int, pidfile.read_text().split())
        # An orphan can briefly await the OS reaper as a zombie. It must have
        # stopped executing; only command()'s direct launcher is ours to reap.
        status = subprocess.run(['ps', '-o', 'stat=', '-p', str(pid)],
                                capture_output=True, text=True, timeout=3)
        assert status.returncode in (0, 1), status.stderr
        if status.returncode == 0:
            assert status.stdout.strip().startswith('Z')
        else:
            assert not status.stdout.strip()
    finally:
        # Preserve a failed control while settling only its still-owned group.
        # The synthetic child also has its own finite 15-second lease.
        if pidfile.exists():
            pid, group = map(int, pidfile.read_text().split())
            try:
                if os.getpgid(pid) == group:
                    os.killpg(group, signal.SIGKILL)
            except ProcessLookupError:
                pass


def test_native_packaging_closure_and_owned_cleanup(tmp_path):
    # Preserve the real nested workspace and root manifest symlinks. Copy public
    # tracked inputs only, then commit the current candidate deploy script so its
    # ordinary clean-tree gate and git archive both execute without bypasses.
    env = {key: os.environ[key] for key in ('PATH', 'PNPM_HOME', 'SYSTEMROOT')
           if key in os.environ}
    # Exercise the actual frozen installation and lock-derived deployment from
    # a fresh public cache,
    # without reading the operator's npm/pnpm configuration or credentials.
    home, config, cache = (tmp_path / name for name in ('home', 'config', 'cache'))
    for directory in (home, config, cache):
        directory.mkdir(mode=0o700)
    user_config, global_config = config / 'user.npmrc', config / 'global.npmrc'
    for file in (user_config, global_config):
        file.write_text('')
        file.chmod(0o600)
    env.update(HOME=str(home), XDG_CONFIG_HOME=str(config),
               XDG_CACHE_HOME=str(cache),
               npm_config_userconfig=str(user_config),
               npm_config_globalconfig=str(global_config),
               npm_config_registry='https://registry.npmjs.org/',
               npm_config_fetch_retries='0', npm_config_fetch_timeout='20000',
               npm_config_network_concurrency='4',
               GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull)
    prefix = 'components/legacy-project-wrapper/implementation/'
    paths = [
        '.gitignore', '.npmrc', 'package.json', 'pnpm-lock.yaml',
        'pnpm-workspace.yaml', 'tsconfig.json', 'patches', 'deploy/apps.json',
        'packages/ai-explainer', 'packages/shared-sdk', 'packages/keystore',
        'packages/flight-dynamics', 'apps/flight-track-analyzer/app',
        'apps/flight-track-analyzer/deploy']
    # Remaining workspace manifests retain the locked importer graph without
    # copying unrelated application data or installing their dependencies.
    # Read the actual tracked implementation scope, which is also valid in the
    # retained runner's flattened Git copy. Do not assume its Git root has the
    # authoring repository's components/ prefix or archive an older HEAD payload.
    paths += ['**/package.json']
    names = command(['git', 'ls-files', '-z', '--', *paths], IMPLEMENTATION,
                    env).decode().split('\0')
    fixture = tmp_path / 'source'
    fixture.mkdir()
    fixture_impl = fixture / prefix
    fixture_impl.mkdir(parents=True)
    for name in filter(None, names):
        relative = Path(name)
        assert not relative.is_absolute() and '..' not in relative.parts
        src, dst = IMPLEMENTATION / relative, fixture_impl / relative
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_symlink():
            dst.symlink_to(os.readlink(src))
        else:
            shutil.copy2(src, dst)
    # Recreate the canonical authoring topology even when this test's public
    # inputs came from the retained flat scope. These symlinks are essential to
    # the reproduced pnpm boundary, rather than optional fixture shortcuts.
    for name in ('.npmrc', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'):
        assert (fixture_impl / name).is_file()
        (fixture / name).symlink_to(prefix + name)
    shutil.copy2(IMPLEMENTATION / '.gitignore', fixture / '.gitignore')
    fixture_deploy = fixture_impl / 'apps/flight-track-analyzer/deploy/deploy.sh'
    fixture_deploy.write_bytes(DEPLOY.read_bytes())
    fixture_deploy.chmod(0o755)
    template = tmp_path / 'empty-template'
    template.mkdir()
    command(['git', 'init', '--template=' + str(template)], fixture, env)
    command(['git', 'add', '--force', '.'], fixture, env)
    command(['git', '-c', 'user.name=Packaging fixture', '-c',
             'user.email=fixture@invalid', 'commit', '-qm', 'Public packaging fixture'],
            fixture, env)
    revision = command(['git', 'rev-parse', 'HEAD'], fixture, env).decode().strip()
    lock_identity = hashlib.sha256((fixture_impl / 'pnpm-lock.yaml').read_bytes()).digest()

    roots = [fixture / '_build', fixture / 'components/legacy-project-wrapper/_build',
             fixture_impl / '_build']
    for root in roots:
        root.mkdir(exist_ok=True)
        (root / 'unrelated-sentinel').write_text('preserve me\n')
    before = {root: (root / 'unrelated-sentinel').stat() for root in roots}

    def check_cleanup():
        assert hashlib.sha256((fixture_impl / 'pnpm-lock.yaml').read_bytes()).digest() == lock_identity
        for root in roots:
            assert sorted(p.name for p in root.iterdir()) == ['unrelated-sentinel']
            sentinel = root / 'unrelated-sentinel'
            assert sentinel.read_text() == 'preserve me\n'
            assert (sentinel.stat().st_ino, sentinel.stat().st_mtime_ns,
                    sentinel.stat().st_mode) == (before[root].st_ino,
                    before[root].st_mtime_ns, before[root].st_mode)

    sinks = tmp_path / 'sinks'
    sinks.mkdir()
    capture = tmp_path / 'sdk.tgz'
    executable(sinks / 'ssh', '''#!/usr/bin/env python3
import os,sys,shutil
from pathlib import Path
assert sys.argv[1]=='packaging.invalid'
capture=Path(os.environ['PACKAGING_CAPTURE'])
if not capture.exists():
    with capture.open('xb') as out:shutil.copyfileobj(sys.stdin.buffer,out)
else:
    with open(os.devnull,'wb') as out:shutil.copyfileobj(sys.stdin.buffer,out)
''')
    env.update(PATH=str(sinks) + os.pathsep + env['PATH'],
               PACKAGING_CAPTURE=str(capture))
    command(['sh', str(fixture_deploy), 'packaging.invalid'], fixture, env)
    check_cleanup()
    # Relocation must preserve a usable actual pure-JS dependency closure. The
    # sink never executes remote commands or reaches a real host/provider.
    relocated = tmp_path / 'relocated-runtime'
    relocated.mkdir()
    with tarfile.open(capture) as package:
        package.extractall(relocated, filter='data')
    assert (relocated / 'source-revision').read_text().strip() == revision
    assert (relocated / 'public.env').is_file()
    built_distance = fixture_impl / 'packages/shared-sdk/dist-esm/aviation/navigation/distance.js'
    assert (relocated / 'navigation-distance.js').read_bytes() == built_distance.read_bytes()
    assert (relocated / 'node_modules/.bin/mime').is_symlink()
    for directory, dirs, files in os.walk(relocated):
        for name in dirs + files:
            path = Path(directory) / name
            if path.is_symlink():
                assert path.resolve(strict=True).is_relative_to(relocated)
            assert path.suffix != '.node'
    # Compare the actual deployment lock, including every external integrity and
    # dependency snapshot. Workspace file identities are private staging paths;
    # their compiled exports are tested by the relocated require below.
    def lock_entries(text, section):
        body = text.split('\n' + section + ':\n', 1)[1]
        body = re.split(r'\n[^ \n][^\n]*:\n', body, maxsplit=1)[0]
        entries = list(re.finditer(r'^  (\S.*?):(?:[ \t]+(.*))?$', body, re.MULTILINE))
        return {entry.group(1).strip("'\""): ((entry.group(2) or '') + body[entry.end():
                entries[i + 1].start() if i + 1 < len(entries) else len(body)]).strip()
                for i, entry in enumerate(entries)}

    source_lock = (fixture_impl / 'pnpm-lock.yaml').read_text()
    deployment_lock = (relocated / 'pnpm-lock.yaml').read_text()
    workspace_manifests = [fixture_impl / 'package.json'] + [manifest for pattern in (
        'packages/*/package.json', 'apps/*/package.json',
        'apps/*/frontend/package.json', 'apps/*/backend/package.json')
        for manifest in fixture_impl.glob(pattern)]
    workspace_names = {json.loads(manifest.read_text())['name']
                       for manifest in workspace_manifests}
    workspace_keys = {json.loads(manifest.read_text())['name'] + '@file://' +
                      str(manifest.parent.resolve()) for manifest in workspace_manifests}
    for section in ('packages', 'snapshots'):
        original = lock_entries(source_lock, section)
        deployed = lock_entries(deployment_lock, section)
        # Workspace snapshots can append pnpm's resolved peer context.
        workspace_entries = workspace_keys
        if section == 'snapshots':
            workspace_entries = workspace_keys | {
                key for key in deployed
                if any(key.startswith(identity + '(') for identity in workspace_keys)
            }
        external = {key: value for key, value in deployed.items()
                    if key not in workspace_entries}
        assert external, 'No external deployment lock entries'
        for key, value in external.items():
            assert key in original and value == original[key], key
    locked_packages = lock_entries(source_lock, 'packages')
    installed = []
    for manifest in (relocated / 'node_modules').rglob('package.json'):
        if manifest.parent.is_symlink():
            continue
        try:
            data = json.loads(manifest.read_text())
        except (ValueError, UnicodeError):
            continue
        name, version = data.get('name'), data.get('version')
        if not name or not version or name in workspace_names:
            continue
        # Nested data/example manifests are not installed dependency roots.
        parent = manifest.parent
        if parent.parent.name != 'node_modules' and not (
                parent.parent.name.startswith('@') and parent.parent.parent.name == 'node_modules'):
            continue
        identity = name + '@' + version
        assert identity in locked_packages, identity
        installed.append(identity)
    assert any(identity.startswith('redis@') for identity in installed)
    assert len(installed) >= 10
    command(['node', '-e', "require(require('path').resolve(process.argv[1], 'dist/index.js'))",
             str(relocated)], relocated, env)

    # Fault injection exercises only cleanup, after the real success path above.
    executable(sinks / 'pnpm', '#!/bin/sh\nexit 42\n')
    failed = subprocess.run(['sh', str(fixture_deploy), 'packaging.invalid'],
                            cwd=fixture, env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            timeout=15)
    assert failed.returncode == 42, failed.stdout.decode(errors='replace')
    check_cleanup()
    ready = tmp_path / 'ready'
    env['PACKAGING_READY'] = str(ready)
    executable(sinks / 'pnpm', '''#!/usr/bin/env python3
import os,signal
from pathlib import Path
Path(os.environ['PACKAGING_READY']).write_text('ready')
signal.pause()
''')
    process = subprocess.Popen(['sh', str(fixture_deploy), 'packaging.invalid'],
                               cwd=fixture, env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               start_new_session=True)
    try:
        deadline = time.monotonic() + 10
        while not ready.exists():
            assert process.poll() is None, 'packager exited before signal fixture'
            assert time.monotonic() < deadline, 'signal fixture startup deadline'
            time.sleep(.02)
        assert any((roots[2]).glob('kmlab-explanation.*'))
        os.killpg(process.pid, signal.SIGTERM)
        process.communicate(timeout=10)
        assert process.returncode != 0
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGKILL)
            process.communicate(timeout=5)
    check_cleanup()
