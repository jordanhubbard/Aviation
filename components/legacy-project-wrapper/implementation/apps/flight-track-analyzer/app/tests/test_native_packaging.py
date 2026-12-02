"""Exercise the actual native packager in an isolated Git tree; SSH is a sink."""
from pathlib import Path
import os
import signal
import shutil
import subprocess
import tarfile
import time


IMPLEMENTATION = Path(__file__).resolve().parents[4]
DEPLOY = IMPLEMENTATION / 'apps/flight-track-analyzer/deploy/deploy.sh'


def command(args, cwd, env, timeout=180):
    result = subprocess.run(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            timeout=timeout)
    assert result.returncode == 0, result.stdout.decode(errors='replace')[-12000:]
    return result.stdout


def executable(path, body):
    path.write_text(body)
    path.chmod(0o700)


def test_native_packaging_closure_and_owned_cleanup(tmp_path):
    # Preserve the real nested workspace and root manifest symlinks. Copy public
    # tracked inputs only, then commit the current candidate deploy script so its
    # ordinary clean-tree gate and git archive both execute without bypasses.
    env = {key: os.environ[key] for key in ('PATH', 'PNPM_HOME', 'SYSTEMROOT')
           if key in os.environ}
    env.update(npm_config_offline='true', GIT_CONFIG_NOSYSTEM='1',
               GIT_CONFIG_GLOBAL=os.devnull)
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

    roots = [fixture / '_build', fixture / 'components/legacy-project-wrapper/_build',
             fixture_impl / '_build']
    for root in roots:
        root.mkdir(exist_ok=True)
        (root / 'unrelated-sentinel').write_text('preserve me\n')
    before = {root: (root / 'unrelated-sentinel').stat() for root in roots}

    def check_cleanup():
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
    assert (relocated / 'node_modules/.bin/mime').is_symlink()
    for directory, dirs, files in os.walk(relocated):
        for name in dirs + files:
            path = Path(directory) / name
            if path.is_symlink():
                assert path.resolve(strict=True).is_relative_to(relocated)
            assert path.suffix != '.node'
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
