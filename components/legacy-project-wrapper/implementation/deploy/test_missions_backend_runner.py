"""Exercise the actual isolated Missions runner with bounded synthetic producers."""
from pathlib import Path
import json
import os
import select
import shutil
import signal
import time
import subprocess
import sys
import tempfile
import unittest

RUNNER = Path(__file__).with_name("run_missions_backend_tests.py")

@unittest.skipUnless(os.name == "posix", "the private CI runner requires POSIX process groups")
class MissionsBackendRunnerTests(unittest.TestCase):
    def run_case(self, source, expected, deadline=10):
        with tempfile.TemporaryDirectory(prefix="aviation-missions-runner-control-") as temporary:
            root = Path(temporary)
            repo = root / "repository"; repo.mkdir()
            scratch = root / "scratch"; scratch.mkdir()
            env = dict(os.environ, AVIATION_CREDENTIAL_CLIENT="must-not-forward",
                       AVIATION_E2E_RUN_ID="must-not-forward", OPENAI_API_KEY="must-not-forward",
                       JAVA_TOOL_OPTIONS="-Dmust-not-forward=must-not-forward")
            result = subprocess.run([sys.executable, "-I", "-B", str(RUNNER),
                                     "--repository", str(repo), "--scratch-parent", str(scratch),
                                     "--deadline-seconds", str(deadline), "--",
                                     sys.executable, "-I", "-S", "-c", source],
                                    env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, expected, result.stderr + result.stdout)
            records = []
            for line in result.stdout.splitlines():
                try: records.append(json.loads(line))
                except json.JSONDecodeError: pass
            record, = [x for x in records if x.get("schema") == "aviation/missions-backend-test@1"]
            self.assertEqual(record["exitCode"], expected)
            self.assertTrue(record["groupEmpty"])
            self.assertTrue(record["scratchRemoved"])
            self.assertEqual(list(scratch.iterdir()), [])
            self.assertNotIn("must-not-forward", result.stdout + result.stderr)
            return record, records

    def test_owned_unavailable_bootstrap_and_startup_state(self):
        source = """import json,os,subprocess
from pathlib import Path
for name in ['AVIATION_CREDENTIAL_CLIENT','AVIATION_E2E_RUN_ID','OPENAI_API_KEY']:
 assert name not in os.environ
assert os.environ['LEIN_OFFLINE']=='true'
assert os.environ['DATABASE_URL'].startswith('mem:')
assert not list(Path(os.environ['KEYSTORE_ROOT']).iterdir())
for key in ['ADMINS_FILE','MISSIONS_JSON_PATH','MISSIONS_TXT_PATH']:
 assert Path(os.environ[key]).is_file()
assert '-Djava.io.tmpdir=' in os.environ['JAVA_TOOL_OPTIONS']
assert 'must-not-forward' not in os.environ['JAVA_TOOL_OPTIONS']
p=subprocess.run(['npm','run','keystore','get','aviation-missions','DATABASE_URL'],capture_output=True)
assert p.returncode==1 and p.stdout==b'' and p.stderr==b''
print(json.dumps({'controlledBootstrap':True}))
"""
        record, records = self.run_case(source, 0)
        self.assertEqual(record["bootstrapUnavailableCalls"], 1)
        self.assertEqual(record["unexpectedBootstrapCalls"], 0)
        self.assertFalse(record["timedOut"])
        self.assertEqual(record["child"]["code"], 0)
        self.assertIsNone(record["child"]["signal"])

    def test_backend_failure_is_not_masked(self):
        record, _ = self.run_case("raise SystemExit(9)", 9)
        self.assertEqual(record["child"]["code"], 9)
        self.assertFalse(record["timedOut"])

    def test_unexpected_bootstrap_cannot_be_success(self):
        record, _ = self.run_case("import subprocess; assert subprocess.run(['npm','install']).returncode==97", 125)
        self.assertEqual(record["child"]["code"], 0)
        self.assertEqual(record["unexpectedBootstrapCalls"], 1)

    def test_deadline_refuses_signalled_producer(self):
        record, _ = self.run_case("import time; time.sleep(30)", 124, deadline=1)
        self.assertTrue(record["timedOut"])
        self.assertIsNone(record["child"]["code"])
        self.assertEqual(record["child"]["signal"], "SIGTERM")


    @unittest.skipUnless(sys.platform.startswith("linux") and hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"), "Linux pidfd ownership control")
    def test_surviving_group_refuses_success_and_retains_scratch(self):
        root = Path(tempfile.mkdtemp(prefix="aviation-missions-descendant-control-"))
        repo = root / "repository"; repo.mkdir()
        scratch = root / "scratch"; scratch.mkdir()
        manifest = root / "descendant.json"
        acknowledgement = root / "acknowledged"
        source = """import json,os,subprocess,sys,time
from pathlib import Path
child=subprocess.Popen([sys.executable,'-I','-S','-c','import time;time.sleep(30)'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
publication=Path(MANIFEST+'.tmp')
publication.write_text(json.dumps({'pid':child.pid,'parent':os.getpid(),'group':os.getpgrp()}))
os.replace(publication,Path(MANIFEST))
until=time.monotonic()+7
while not Path(ACK).exists() and time.monotonic()<until:time.sleep(0.01)
"""
        source = source.replace("MANIFEST", repr(str(manifest))).replace("ACK", repr(str(acknowledgement)))
        process = subprocess.Popen([sys.executable, "-I", "-B", str(RUNNER), "--repository", str(repo),
                                    "--scratch-parent", str(scratch), "--deadline-seconds", "10", "--",
                                    sys.executable, "-I", "-S", "-c", source],
                                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        pidfd = None
        admitted_identity = False
        observed_exit = False
        try:
            until = time.monotonic() + 5
            while not manifest.exists() and process.poll() is None and time.monotonic() < until:
                time.sleep(0.01)
            self.assertTrue(manifest.is_file())
            value = json.loads(manifest.read_text())
            def identity():
                p = Path("/proc") / str(value["pid"])
                fields = (p / "stat").read_text().split(") ", 1)[1].split()
                return (p.stat().st_uid, int(fields[1]), int(fields[2]), fields[19])
            first = identity()
            self.assertEqual(first[:3], (os.getuid(), value["parent"], value["group"]))
            self.assertEqual(value["parent"], value["group"])
            pidfd = os.pidfd_open(value["pid"])
            self.assertEqual(identity(), first)
            admitted_identity = True
            acknowledgement.write_text("owned\n")
            stdout, stderr = process.communicate(timeout=10)
            self.assertEqual(process.returncode, 125, stderr + stdout)
            records = [json.loads(line) for line in stdout.splitlines() if line.startswith("{")]
            record, = [x for x in records if x.get("schema") == "aviation/missions-backend-test@1"]
            self.assertEqual(record["child"]["code"], 0)
            self.assertFalse(record["groupEmpty"])
            self.assertFalse(record["scratchRemoved"])
            self.assertFalse(record["timedOut"])
            self.assertFalse(record["spawnFailed"])
            self.assertFalse(record["escalationRequested"])
            self.assertEqual(Path(record["scratchToken"]).name, record["scratchToken"])
            self.assertTrue((scratch / record["scratchToken"]).is_dir())
        finally:
            if process.poll() is None:
                process.terminate()
                try: process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill(); process.communicate(timeout=5)
            if pidfd is not None:
                if admitted_identity:
                    try: signal.pidfd_send_signal(pidfd, signal.SIGTERM)
                    except ProcessLookupError: pass
                    poll = select.poll(); poll.register(pidfd, select.POLLIN)
                    observed_exit = bool(poll.poll(2000))
                    if not observed_exit:
                        try: signal.pidfd_send_signal(pidfd, signal.SIGKILL)
                        except ProcessLookupError: pass
                        observed_exit = bool(poll.poll(2000))
                os.close(pidfd)
            if admitted_identity and observed_exit and process.returncode is not None:
                shutil.rmtree(root)
        self.assertTrue(observed_exit)
        self.assertFalse(root.exists())

if __name__ == "__main__":
    unittest.main()
