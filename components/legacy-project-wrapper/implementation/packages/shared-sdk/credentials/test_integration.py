"""Fault-injected metadata and actual descendant ownership for private probes."""
import importlib.util
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import traceback
import unittest
from unittest.mock import Mock,patch

spec=importlib.util.spec_from_file_location('credential_interop_under_test',Path(__file__).with_name('integration.py'))
integration=importlib.util.module_from_spec(spec);spec.loader.exec_module(integration)


def fake_process(output=b'synthetic reply',diagnostic=b'',code=0):
    process=Mock(pid=987654321,returncode=code,stdout=io.BytesIO(),stderr=io.BytesIO())
    process.communicate.return_value=(output,diagnostic)
    process.wait.return_value=code
    return process


def running(pid):
    result=subprocess.run(['ps','-p',str(pid),'-o','stat='],capture_output=True,text=True,timeout=2)
    if result.returncode==1:return False
    if result.returncode!=0:raise AssertionError('Could not verify owned process state')
    state=result.stdout.strip()
    return bool(state) and not state.startswith('Z')


class ClojureProbeTests(unittest.TestCase):
    def test_probe_owns_input_session_and_preserves_deadline_and_result(self):
        process=fake_process();environment={'SYNTHETIC':'test'}
        with patch.object(integration.subprocess,'Popen',return_value=process) as launch,patch.object(integration.os,'killpg') as kill:
            result=integration.clojure_probe('synthetic expression',environment,'get-record')
        launch.assert_called_once()
        options=launch.call_args.kwargs
        self.assertEqual(options['stdin'],subprocess.DEVNULL)
        self.assertTrue(options['start_new_session'])
        self.assertIs(options['env'],environment)
        process.communicate.assert_called_once_with(timeout=90)
        self.assertEqual(result.stdout,'synthetic reply')
        self.assertEqual(result.returncode,0)
        kill.assert_called_once_with(process.pid,signal.SIGKILL)
        self.assertTrue(process.stdout.closed and process.stderr.closed)

    def test_timeout_reports_only_safe_metadata_for_bytes_text_or_absence(self):
        secret='SYNTHETIC_PRIVATE_OUTPUT_DO_NOT_ECHO'
        envelope=json.dumps({'schema':'aviation/credential-response@1','data':{'service':'aviation-missions-app','value':secret}})
        for raw,observed in [(envelope.encode(),True),(envelope,True),(None,False)]:
            with self.subTest(kind=type(raw).__name__):
                failure=subprocess.TimeoutExpired([secret],90,output=raw,stderr=secret)
                process=fake_process();process.communicate.side_effect=[failure,failure]
                with patch.object(integration.subprocess,'Popen',return_value=process) as launch,patch.object(integration.os,'killpg'):
                    try:
                        integration.clojure_probe(secret,{},'get-record')
                    except RuntimeError as error:
                        rendered=''.join(traceback.format_exception(error));message=str(error)
                        self.assertTrue(error.__suppress_context__)
                    else:self.fail('Timeout was swallowed')
                launch.assert_called_once()
                self.assertEqual(process.communicate.call_count,2)
                self.assertNotIn(secret,rendered)
                evidence=json.loads(message.split(': ',1)[1])
                self.assertEqual(evidence,{'phase':'get-record','timeoutSeconds':90,'stdoutLength':len(raw or b''),'stderrLength':len(secret),'serviceReplyObserved':observed})

    def test_timeout_decoder_cannot_replace_fixed_diagnostic_or_echo_output(self):
        for output in [b'\xff\x00PRIVATE',b'['*2000+b'0'+b']'*2000,b'x'*262145,
                       b'{"schema":"wrong","data":{"service":"aviation-missions-app","value":"PRIVATE"}}']:
            with self.subTest(length=len(output)):
                failure=subprocess.TimeoutExpired(['lein'],90,output=output,stderr=b'PRIVATE')
                process=fake_process();process.communicate.side_effect=[failure,(output,b'PRIVATE')]
                with patch.object(integration.subprocess,'Popen',return_value=process),patch.object(integration.os,'killpg'):
                    with self.assertRaisesRegex(RuntimeError,'Clojure credential probe timed out: ') as result:
                        integration.clojure_probe('synthetic',{},'aliases-and-metadata')
                message=str(result.exception);self.assertNotIn('PRIVATE',message)
                self.assertFalse(json.loads(message.split(': ',1)[1])['serviceReplyObserved'])

    def test_unknown_phase_cannot_be_logged_or_execute_a_child(self):
        with patch.object(integration.subprocess,'Popen') as launch:
            with self.assertRaises(ValueError) as result:
                integration.clojure_probe('synthetic',{},'PRIVATE_UNKNOWN_PHASE')
        self.assertEqual(str(result.exception),'Invalid Clojure probe phase');launch.assert_not_called()

    def test_nonzero_result_is_preserved_for_the_existing_binding_assertion(self):
        process=fake_process(b'',b'synthetic failure',7)
        with patch.object(integration.subprocess,'Popen',return_value=process),patch.object(integration.os,'killpg'):
            result=integration.clojure_probe('synthetic',{},'aliases-and-metadata')
        self.assertEqual(result.returncode,7)

    def test_actual_timeout_stops_launcher_and_inherited_descendant_without_echo(self):
        with tempfile.TemporaryDirectory(prefix='clj-probe-owned-') as temp:
            root=Path(temp);pidfile=root/'pids.json';launcher=root/'lein'
            program=(f'#!{sys.executable}\nimport subprocess,sys,json,os,time\n'
                     f'p=subprocess.Popen([sys.executable,"-c","import time;time.sleep(60)"])\n'
                     f'open({str(pidfile)!r},"w").write(json.dumps([os.getpid(),p.pid]))\n'
                     'print(json.dumps({"schema":"aviation/credential-response@1","data":{"service":"aviation-missions-app","value":"PRIVATE"}}),flush=True)\n'
                     'print("PRIVATE",file=sys.stderr,flush=True)\ntime.sleep(60)\n')
            launcher.write_text(program);launcher.chmod(0o700)
            env={'PATH':str(root)+os.pathsep+os.environ.get('PATH','')}
            if 'LD_LIBRARY_PATH' in os.environ:env['LD_LIBRARY_PATH']=os.environ['LD_LIBRARY_PATH']
            try:
                started=time.monotonic()
                with patch.object(integration,'CLOJURE_PROBE_TIMEOUT',1):
                    with self.assertRaisesRegex(RuntimeError,'Clojure credential probe timed out: ') as result:
                        integration.clojure_probe('synthetic',env,'get-record')
                self.assertLess(time.monotonic()-started,8)
                message=str(result.exception);self.assertNotIn('PRIVATE',message)
                self.assertTrue(json.loads(message.split(': ',1)[1])['serviceReplyObserved'])
                pids=json.loads(pidfile.read_text())
                deadline=time.monotonic()+3
                while any(running(pid) for pid in pids) and time.monotonic()<deadline:time.sleep(.05)
                self.assertFalse(any(running(pid) for pid in pids),'An owned descendant remains running')
            finally:
                if pidfile.exists():
                    # Only PIDs emitted by this private fixture; never signal the test runner's group.
                    for pid in json.loads(pidfile.read_text()):
                        try:
                            if os.getpgid(pid)==json.loads(pidfile.read_text())[0]:os.kill(pid,signal.SIGKILL)
                        except ProcessLookupError:pass


if __name__=='__main__':unittest.main()
