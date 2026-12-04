"""The native worker cleans EOF; its independent service manager owns hard crashes."""
from pathlib import Path
from textwrap import dedent
import os
import json
import sqlite3
import time
import uuid
import subprocess
import shutil
import select
import sys

import pytest


HELPER = Path(__file__).resolve().parents[2] / 'deploy' / 'e2e_instance.py'
RUN_ID = 'e2e_' + 'c' * 32
REVISION = 'a' * 40
SDK_RUNTIME = Path(os.environ['AVIATION_EXPLANATION_RUNTIME']) if os.environ.get('AVIATION_EXPLANATION_RUNTIME') else (
    Path(__file__).resolve().parents[4] / 'packages/ai-explainer')


def install_broker(runtime: Path):
    node = shutil.which('node')
    assert node and (SDK_RUNTIME / 'dist/run.js').is_file(), 'Build the shared explanation runtime first'
    (runtime / 'node').symlink_to(node)
    (runtime / 'explanation').symlink_to(SDK_RUNTIME, target_is_directory=True)


def run_helper(tmp_path: Path, revision: str, *, lifetime_ms=900000, private=True, child_source=None, stubborn_broker=False) -> subprocess.CompletedProcess:
    runtime = tmp_path / 'runtime'
    (runtime / 'venv' / 'bin').mkdir(parents=True)
    install_broker(runtime)
    if stubborn_broker:
        # Real finite worker-owned process, deliberately not an application broker.
        (runtime / 'node').unlink()
        (runtime / 'node').write_text(f'#!{sys.executable}\nimport signal,time\nsignal.signal(signal.SIGTERM,signal.SIG_IGN)\nprint("fixture-ready",flush=True)\nwhile True:time.sleep(.1)\n')
        (runtime / 'node').chmod(0o700)
    (runtime / 'app').mkdir()
    (runtime / 'venv' / 'bin' / 'python').symlink_to(sys.executable)
    (runtime / 'app' / 'run.py').write_text(child_source or "import time\nprint('fixture-ready',flush=True)\ntime.sleep(60)\n")
    (runtime / 'revision').write_text(REVISION)
    code = '''
import importlib.util
import sys
import os
from pathlib import Path
spec = importlib.util.spec_from_file_location('e2e_instance', sys.argv[1])
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
helper.RUNTIME = Path(sys.argv[2])
helper.TEST_ROOT = Path(sys.argv[3])
run_dir = helper.TEST_ROOT / helper.unit_name(sys.argv[4])
if sys.argv[7] == 'True':
    run_dir.mkdir(parents=True, mode=0o700)
    os.environ['RUNTIME_DIRECTORY'] = str(run_dir)
sys.argv = ['e2e_instance', '--worker', '--run-id', sys.argv[4], '--revision', sys.argv[5], '--port', '29999', '--lifetime-ms', sys.argv[6]]
raise SystemExit(helper.main())
'''
    argv = [sys.executable, '-c', code, str(HELPER), str(runtime), str(tmp_path / 'test-root'),
            RUN_ID, revision, str(lifetime_ms), str(private)]
    if revision != REVISION or not private or not 1 <= lifetime_ms <= 900000:
        return subprocess.run(argv, input='test-secret-at-least-thirty-two-characters\n',
                              capture_output=True, text=True, timeout=12)
    # Observe actual backend readiness before closing caller stdin; a startup race
    # must not be mistaken for a normal requested stop.
    proc = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE)
    prefix = b''
    try:
        proc.stdin.write(b'test-secret-at-least-thirty-two-characters\n'); proc.stdin.flush()
        until = time.monotonic() + 8
        while b'fixture-ready\n' not in prefix and proc.poll() is None:
            if time.monotonic() >= until:
                raise AssertionError('finite backend did not become ready')
            if select.select([proc.stdout], [], [], .05)[0]:
                line = os.read(proc.stdout.fileno(), 65536)
                if not line: break
                prefix += line
                assert len(prefix) <= 65536
        stdout, stderr = proc.communicate(timeout=8)
        return subprocess.CompletedProcess(argv, proc.returncode, (prefix + stdout).decode(), stderr.decode())
    finally:
        if proc.poll() is None:
            proc.kill(); proc.communicate(timeout=5)



def test_native_runner_cleans_run_on_stdin_close(tmp_path: Path):
    result = run_helper(tmp_path, REVISION)
    assert result.returncode == 0, result.stderr
    assert not (tmp_path / 'test-root' / f'aviation-e2e-kmlab-{RUN_ID}').exists()



def worker_record(result):
    records = [json.loads(line) for line in result.stdout.splitlines()
               if line.startswith('{') and 'aviation/native-e2e-worker-exit@1' in line]
    assert len(records) == 1
    return records[0]


def test_native_worker_preserves_actual_normal_broker_outcome(tmp_path: Path):
    result = run_helper(tmp_path, REVISION)
    assert result.returncode == 0, result.stderr
    record = worker_record(result)
    assert record['rawBrokerStatus'] == 0 and record['childExitObserved']
    assert record['normal'] and record['stopRequestedBeforeExit']
    assert record['directoryRemoved'] and not record['forced'] and not record['expired']
    assert record['revision'] == REVISION and record['runId'] == RUN_ID
    assert record['brokerPid'] != record['pid']


def test_native_worker_refuses_nonzero_backend_after_requested_stop(tmp_path: Path):
    source = "import signal,time,sys\nsignal.signal(signal.SIGTERM,lambda *_:sys.exit(23))\nprint('fixture-ready',flush=True)\nwhile True:time.sleep(.1)\n"
    result = run_helper(tmp_path, REVISION, child_source=source)
    assert result.returncode != 0
    record = worker_record(result)
    assert record['rawBrokerStatus'] == 23 and not record['normal']
    assert record['directoryRemoved'] and record['childExitObserved']


def test_native_worker_refuses_broker_escalation(tmp_path: Path):
    source = "import signal,time\nsignal.signal(signal.SIGTERM,signal.SIG_IGN)\nprint('fixture-ready',flush=True)\nwhile True:time.sleep(.1)\n"
    result = run_helper(tmp_path, REVISION, child_source=source)
    assert result.returncode != 0
    record = worker_record(result)
    assert record['rawBrokerStatus'] != 0 and not record['normal']
    assert record['directoryRemoved'] and record['childExitObserved']
    broker = [json.loads(line) for line in result.stdout.splitlines()
              if line.startswith('{') and 'aviation/explanation-broker-exit@1' in line]
    assert len(broker) == 1 and broker[0]['escalationRequested']


def test_native_worker_refuses_early_backend_failure(tmp_path: Path):
    result = run_helper(tmp_path, REVISION, child_source='raise SystemExit(29)\n')
    assert result.returncode != 0
    record = worker_record(result)
    assert record['rawBrokerStatus'] != 0 and not record['normal']
    assert not record['stopRequestedBeforeExit'] and record['directoryRemoved']


def test_native_worker_refuses_elapsed_relative_lease(tmp_path: Path):
    source = "import time\ntime.sleep(.3)\nprint('fixture-ready',flush=True)\ntime.sleep(60)\n"
    result = run_helper(tmp_path, REVISION, lifetime_ms=200, child_source=source)
    assert result.returncode != 0
    record = worker_record(result)
    assert record['expired'] and not record['normal'] and record['directoryRemoved']


def test_native_worker_records_own_forced_recovery_as_failure(tmp_path: Path):
    result = run_helper(tmp_path, REVISION, stubborn_broker=True)
    assert result.returncode != 0
    record = worker_record(result)
    assert record['forced'] and record['rawBrokerStatus'] == -9
    assert not record['normal'] and record['directoryRemoved']

def test_native_runner_rejects_wrong_revision_before_creating_data(tmp_path: Path):
    result = run_helper(tmp_path, 'b' * 40, private=False)
    assert result.returncode != 0
    assert 'differs' in result.stderr
    assert not (tmp_path / 'test-root').exists()


@pytest.mark.parametrize('lifetime', [0, -1, 900001])
def test_native_worker_rejects_unbounded_lifetimes(tmp_path: Path, lifetime):
    result = run_helper(tmp_path, REVISION, lifetime_ms=lifetime, private=False)
    assert result.returncode != 0
    assert 'invalid E2E lifetime' in result.stderr
    assert not (tmp_path / 'test-root').exists()


def test_native_worker_requires_manager_owned_private_directory(tmp_path: Path):
    result = run_helper(tmp_path, REVISION, private=False)
    assert result.returncode != 0
    assert 'not private and manager-owned' in result.stderr
    assert not (tmp_path / 'test-root').exists()


# Linux-manager qualification is selected explicitly; it is not a portable test.
if os.environ.get('AVIATION_E2E_NATIVE_MANAGER_TESTS') == '1':
    @pytest.mark.parametrize('mode', ['eof', 'helper-sigkill', 'controller-sigkill'])
    def test_independent_manager_removes_children_and_tagged_sqlite(tmp_path: Path, mode):
        run_id = 'e2e_' + uuid.uuid4().hex
        unit = 'aviation-e2e-kmlab-' + run_id
        runtime = tmp_path / 'runtime'
        (runtime / 'venv/bin').mkdir(parents=True)
        install_broker(runtime)
        (runtime / 'venv/bin/python').symlink_to(sys.executable)
        (runtime / 'revision').write_text(REVISION)
        (runtime / 'app').mkdir()
        # An actual child process with actual tagged SQLite state, stubborn on TERM.
        (runtime / 'app/run.py').write_text(dedent("""
    import json,signal,sqlite3,sys,time
    from pathlib import Path
    root=Path(sys.argv[sys.argv.index('--data-dir')+1])
    run=root.name.split('kmlab-',1)[1]
    with sqlite3.connect(root/'fixture.sqlite3') as db:
        db.execute('CREATE TABLE flights (is_test_data INTEGER, test_run_id TEXT)')
        db.execute('INSERT INTO flights VALUES (1, ?)', (run,))
    (root/'child.json').write_text(json.dumps({'pid':__import__('os').getpid()}))
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    while True: time.sleep(.1)
    """))
        wrapper = tmp_path / 'helper.py'
        wrapper.write_text(dedent(f"""
    import importlib.util,signal,sys
    from pathlib import Path
    spec=importlib.util.spec_from_file_location('helper', {str(HELPER)!r})
    helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
    helper.RUNTIME=Path({str(runtime)!r})
    helper.__file__=__file__
    signal.signal(signal.SIGTERM,lambda *_:sys.exit(143))
    raise SystemExit(helper.main())
    """))
        root = Path('/run/user') / str(os.getuid()) / unit
        proc = subprocess.Popen([sys.executable, str(wrapper), '--run-id', run_id,
            '--revision', REVISION, '--port', '29999', '--lifetime-ms', '8000'],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        def systemctl(*args, check=True):
            return subprocess.run(['systemctl', '--user', *args], text=True,
                capture_output=True, check=check, timeout=5)
        def process_exists(pid):
            try: os.kill(pid, 0); return True
            except ProcessLookupError: return False
        try:
            proc.stdin.write('test-secret-at-least-thirty-two-characters\n'); proc.stdin.flush()
            for _ in range(60):
                if (root/'child.json').exists(): break
                if proc.poll() is not None: pytest.fail(proc.stderr.read())
                time.sleep(.05)
            else: pytest.fail('test child did not start')
            pid = json.loads((root/'child.json').read_text())['pid']
            if mode == 'controller-sigkill':
                original = systemctl('show', unit+'.service', '-p', 'MainPID').stdout
                collision = subprocess.run([sys.executable, str(wrapper), '--run-id', run_id,
                    '--revision', REVISION, '--port', '29999', '--lifetime-ms', '8000'],
                    input='different-secret-at-least-thirty-two-characters\n',
                    text=True, capture_output=True, timeout=5)
                assert collision.returncode != 0
                assert systemctl('show', unit+'.service', '-p', 'MainPID').stdout == original
                assert root.exists()
            with sqlite3.connect(root/'fixture.sqlite3') as db:
                assert db.execute('SELECT * FROM flights').fetchall() == [(1, run_id)]
            properties = systemctl('show', unit+'.service', '-p', 'Transient', '-p', 'KillMode',
                                   '-p', 'RuntimeDirectoryPreserve').stdout
            assert 'Transient=yes' in properties
            assert 'KillMode=control-group' in properties
            assert 'RuntimeDirectoryPreserve=no' in properties
            if mode == 'eof': proc.stdin.close(); proc.stdin = None
            elif mode == 'helper-sigkill':
                systemctl('kill', '--kill-whom=main', '--signal=KILL', unit+'.service')
            else:
                proc.kill(); proc.wait(timeout=5)
                assert root.exists()
                assert systemctl('is-active', '--quiet', unit+'.service', check=False).returncode == 0
            for _ in range(240):
                if not root.exists() and not process_exists(pid): break
                time.sleep(.05)
            else: pytest.fail('manager leaked native data or child process')
            if proc.poll() is None: proc.wait(timeout=5)
            if mode == 'eof':
                stdout, stderr = proc.communicate(timeout=5)
                assert proc.returncode != 0, (stdout, stderr)
                records = [json.loads(line) for line in stdout.splitlines()
                           if line.startswith('{') and 'aviation/native-e2e-worker-exit@1' in line]
                assert len(records) == 1 and not records[0]['normal']
                assert records[0]['rawBrokerStatus'] != 0
        finally:
            systemctl('stop', unit+'.service', check=False)
            if proc.stdin: proc.stdin.close()
            if proc.poll() is None: proc.terminate(); proc.wait(timeout=5)
