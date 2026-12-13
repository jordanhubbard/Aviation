#!/usr/bin/env python3
"""Isolation and honest failure behavior of the private strict build driver."""
import importlib.util
import json
import os
import subprocess
import socket
import signal
import select
from stat import S_IMODE
from pathlib import Path
import sys
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('strict_build', Path(__file__).with_name('strict_build.py'))
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class StrictBuildTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.base = Path(self.temporary.name)
        self.root = self.base/'source'
        self.root.mkdir()
        (self.root/'main.py').write_text('print(1)\n')

    def tearDown(self):
        self.temporary.cleanup()

    def builder(self):
        return build.Builder(self.root, self.base/'result', self.base/'cache', 'b'*40)

    def test_snapshot_binds_bytes_and_mode(self):
        (self.root/'main.py').chmod(0o755)
        records = build.inventory(self.root)
        copy = self.base/'copy'
        build.copy_source(self.root, copy, records)
        self.assertEqual(build.inventory(copy), records)
        self.assertTrue(os.access(copy/'main.py',os.X_OK))

    def test_staged_directories_are_readable_under_restrictive_umask(self):
        app = self.root / 'app' / 'flightlab'
        app.mkdir(parents=True)
        (app / 'api.py').write_text('value = 1\n')
        records = build.inventory(self.root)
        staged = self.base / 'staged'

        previous_umask = os.umask(0o077)
        try:
            build.copy_source(self.root, staged, records)
        finally:
            os.umask(previous_umask)

        self.assertEqual(S_IMODE(staged.stat().st_mode), 0o700)
        self.assertEqual(S_IMODE((staged / 'app').stat().st_mode), 0o755)
        self.assertEqual(S_IMODE((staged / 'app' / 'flightlab').stat().st_mode), 0o755)
        self.assertEqual(build.inventory(staged), records)

    def test_snapshot_excludes_generated_and_dependency_directories(self):
        for name in ('node_modules','_build','dist','__pycache__'):
            (self.root/name).mkdir()
            (self.root/name/'foreign').write_text('not source')
        self.assertEqual(set(build.inventory(self.root)),{'main.py'})

    def test_source_drift_refuses_copy(self):
        records = build.inventory(self.root)
        (self.root/'main.py').write_text('different')
        with self.assertRaisesRegex(build.graph.Refused,'main.py'):
            build.copy_source(self.root,self.base/'copy',records)

    def test_source_drift_after_execution_refuses(self):
        records = build.inventory(self.root)
        (self.root/'main.py').unlink()
        with self.assertRaises(build.graph.Refused):
            build.verify_selected(self.root,records)

    def test_new_generated_files_do_not_replace_selected_source(self):
        records = build.inventory(self.root)
        (self.root/'generated.js').write_text('output')
        build.verify_selected(self.root,records)

    def test_private_data_refused(self):
        for name in ('aero_key.txt','.env','test.db','settings.xml','.npmrc'):
            with self.subTest(name=name):
                path = self.root/name
                path.write_text('synthetic')
                with self.assertRaises(build.graph.Refused):
                    build.inventory(self.root)
                path.unlink()

    def test_public_project_npm_configuration_is_not_a_credential(self):
        (self.root/'.npmrc').write_text('trust-lockfile=true\nprefer-offline=true\n')
        self.assertIn('.npmrc',build.inventory(self.root))

    def test_unhydrated_lfs_refused(self):
        (self.root/'asset').write_text('version https://git-lfs.github.com/spec/v1\noid sha256:fake\n')
        with self.assertRaises(build.graph.Refused):
            build.inventory(self.root)

    def test_source_link_refused(self):
        (self.root/'alias').symlink_to(self.root/'main.py')
        with self.assertRaises(build.graph.Refused):
            build.inventory(self.root)

    def test_output_collision_preserves_old_report(self):
        instance = self.builder()
        instance.output.mkdir()
        old = instance.output/'report.json'
        old.write_text('original')
        with self.assertRaises(build.graph.Refused):
            instance.prepare()
        self.assertFalse(instance.reserved)
        self.assertEqual(old.read_text(),'original')

    def test_cli_collision_does_not_rewrite_previous_report(self):
        instance = self.builder()
        instance.output.mkdir()
        old = instance.output/'report.json'
        old.write_text('original')
        process = subprocess.run([sys.executable,'-I','-B',build.__file__,
                                  '--root',str(self.root),'--output',str(instance.output),
                                  '--cache',str(instance.cache),'--revision','b'*40],
                                 capture_output=True,text=True)
        self.assertEqual(process.returncode,1)
        self.assertEqual(json.loads(process.stdout)['error']['code'],'output_collision')
        self.assertEqual(old.read_text(),'original')

    def test_output_cannot_be_nested_in_source(self):
        instance = build.Builder(self.root,self.root/'reports',self.base/'cache','b'*40)
        with self.assertRaises(build.graph.Refused):
            instance.prepare()
        self.assertFalse(instance.reserved)

    def test_missing_empty_and_external_witnesses_refused(self):
        empty = self.root/'empty'
        empty.write_bytes(b'')
        for path in (self.root/'missing',empty,self.base):
            with self.subTest(path=path),self.assertRaises(build.graph.Refused):
                build.witnesses(self.root,[path])

    def test_witness_binds_actual_output(self):
        self.assertEqual(build.witnesses(self.root,[self.root/'main.py']),[
            dict(path='main.py',bytes=9,sha256=build.digest(b'print(1)\n'))])

    def test_python_source_distribution_contains_modules_and_empty_initializers(self):
        package = self.root/'packages/example'
        (package/'module').mkdir(parents=True)
        (package/'api.py').write_text('from module import value\n')
        (package/'module/__init__.py').write_text('')
        (package/'module/utility.py').write_text('value = 1\n')
        (package/'package.json').write_text('{"name":"example","main":"api.py"}')
        instance = self.builder()
        instance.output.mkdir()
        instance.report['sourceSelection'] = build.inventory(self.root)
        build.copy_source(self.root,instance.work,instance.report['sourceSelection'])
        observed = instance.package(dict(path='packages/example',kind='source-python',outputs=['api.py']),0)
        self.assertFalse(observed['compilationPerformed'])
        with build.tarfile.open(instance.output/observed['package']['path']) as archive:
            self.assertIn('packages/example/module/utility.py',archive.getnames())
            self.assertIn('packages/example/module/__init__.py',archive.getnames())

    def test_native_source_git_is_isolated_and_tracks_selected_bytes(self):
        instance = self.builder()
        instance.output.mkdir()
        instance.env = dict(PATH=os.environ['PATH'],HOME=str(instance.output),
                            GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL=os.devnull)
        records = build.inventory(self.root)
        build.copy_source(self.root,instance.work,records)
        instance.seed_git()
        self.assertFalse(instance.report['snapshotGit']['authoringRevision'])
        self.assertFalse(instance.report['snapshotGit']['remoteConfigured'])
        tracked = subprocess.check_output(['git','ls-files'],cwd=instance.work,text=True)
        self.assertEqual(tracked.splitlines(),sorted(records))
        self.assertEqual(subprocess.check_output(['git','remote'],cwd=instance.work),b'')
        build.verify_selected(instance.work,records)

    def test_owned_scratch_keeps_nested_native_socket_paths_usable(self):
        instance = self.builder()
        instance.output.mkdir()
        scratch = instance.scratch_directory()
        self.addCleanup(build.shutil.rmtree,scratch)
        self.assertEqual(scratch.parent.resolve(),Path('/var/tmp').resolve())
        self.assertEqual(scratch.stat().st_mode & 0o777,0o700)
        state = scratch/'analyzer-state-fixture-12345678/state'
        state.mkdir(parents=True)
        with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as server:
            server.bind(str(state/'admin.sock'))
        recorded = json.loads((instance.output/'report.json').read_text())
        self.assertEqual(recorded['scratch']['path'],str(scratch))
        self.assertTrue(recorded['scratch']['owned'])

    @unittest.skipUnless(sys.platform == 'linux' and hasattr(os,'pidfd_open') and
                         hasattr(signal,'pidfd_send_signal'),'Linux pidfd process control')
    def test_timeout_settles_child_when_launcher_exits_zero_on_term(self):
        instance = self.builder()
        instance.output.mkdir()
        instance.env = {'PATH':os.environ['PATH']}
        identity = self.base/'child.json'
        ready = self.base/'child-ready'
        child = ("import signal,time;from pathlib import Path;"
                 "signal.signal(signal.SIGTERM,signal.SIG_IGN);"
                 f"Path({str(ready)!r}).write_text('ready');time.sleep(30)")
        launcher = ("import subprocess,sys,signal,json,time;from pathlib import Path;"
                    "signal.signal(signal.SIGTERM,lambda *args:sys.exit(0));"
                    f"p=subprocess.Popen([sys.executable,'-c',{child!r}],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);"
                    "start=Path('/proc/'+str(p.pid)+'/stat').read_text().rpartition(') ')[2].split()[19];"
                    f"Path({str(identity)!r}).write_text(json.dumps(dict(pid=p.pid,start=start)));"
                    "time.sleep(30)")
        with self.assertRaises(build.graph.Refused):
            instance.run([sys.executable,'-c',launcher],self.root,timeout=1)
        owner = json.loads(identity.read_text())
        try:
            handle = os.pidfd_open(owner['pid'])
        except ProcessLookupError:
            handle = None
        same_process = False
        running = False
        try:
            if handle is not None:
                select.select([handle],[],[],1)
            try:
                fields = Path('/proc/'+str(owner['pid'])+'/stat').read_text().rpartition(') ')[2].split()
                same_process = fields[19] == owner['start']
                running = same_process and fields[0] not in {'Z','X'}
            except FileNotFoundError:
                pass
            self.assertTrue(ready.exists(),'descendant must install its TERM refusal before timeout')
            report = json.loads((instance.output/'report.json').read_text())
            self.assertTrue(report['commands'][0]['timedOut'])
            self.assertFalse(report['complete'])
            self.assertEqual(report['commands'][0]['exitCode'],0)
            self.assertFalse(running,'TERM-ignoring child survived launcher completion')
        finally:
            # pidfd and recorded start time restrict negative-control cleanup to
            # this fixture's child, even if its numeric PID was later reused.
            if handle is not None:
                try:
                    if running and same_process:
                        signal.pidfd_send_signal(handle,signal.SIGKILL)
                        self.assertTrue(select.select([handle],[],[],5)[0],'owned child did not settle')
                finally:
                    os.close(handle)

    def test_failed_producer_is_incomplete_and_logged(self):
        instance = self.builder()
        instance.output.mkdir()
        instance.env = {'PATH':os.environ['PATH']}
        with self.assertRaises(build.graph.Refused):
            instance.run([sys.executable,'-c','print("producer failed");raise SystemExit(7)'],self.root)
        report = json.loads((instance.output/'report.json').read_text())
        self.assertFalse(report['complete'])
        self.assertEqual(report['commands'][0]['exitCode'],7)
        self.assertIn('producer failed',(instance.output/'command-000.log').read_text())

    def test_timed_out_producer_is_incomplete(self):
        instance = self.builder()
        instance.output.mkdir()
        instance.env = {'PATH':os.environ['PATH']}
        with self.assertRaises(build.graph.Refused):
            instance.run([sys.executable,'-c','import time;time.sleep(30)'],self.root,timeout=.05)
        report = json.loads((instance.output/'report.json').read_text())
        self.assertFalse(report['complete'])
        self.assertTrue(report['commands'][0]['timedOut'])


if __name__ == '__main__':
    unittest.main()
