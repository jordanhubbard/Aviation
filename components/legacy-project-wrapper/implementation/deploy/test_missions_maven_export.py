import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

SCRIPT = Path(__file__).with_name('export_missions_maven.py')
spec = importlib.util.spec_from_file_location('missions_maven_export', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PublicMavenExport(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.repository = self.root / 'repository'
        self.repository.mkdir()
        self.destination = self.root / 'context'

    def artifact(self, provider='central', version='1.0', checksum=None):
        p = self.repository / 'org/example/sample' / version / ('sample-' + version + '.jar')
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b'public fixture bytes')
        Path(str(p) + '.sha1').write_text(checksum or hashlib.sha1(p.read_bytes()).hexdigest())
        (p.parent / '_remote.repositories').write_text(p.name + '>' + provider + '=\n')
        return p

    def test_verified_copy_excludes_private_state_and_failures(self):
        artifact = self.artifact()
        private = self.repository / 'settings.xml'
        private.write_text('synthetic-private-marker')
        (artifact.parent / 'sample-1.0.jar.lastUpdated').write_text('failed retrieval')
        self.artifact(provider='private', version='2.0')
        self.artifact(version='3.0-SNAPSHOT')
        before = {str(p): p.read_bytes() for p in self.repository.rglob('*') if p.is_file()}
        result = module.export(self.repository, self.destination)
        self.assertEqual(result['artifacts'], 1)
        copied = self.destination / 'repository' / artifact.relative_to(self.repository)
        self.assertEqual(copied.read_bytes(), artifact.read_bytes())
        self.assertFalse((self.destination / 'repository/settings.xml').exists())
        self.assertEqual(sorted(p.suffix for p in (self.destination/'repository').rglob('*') if p.is_file()), ['.jar', '.repositories', '.sha1'])
        manifest = json.loads((self.destination / 'manifest.json').read_text())
        self.assertEqual(manifest['artifacts'][0]['sha256'], hashlib.sha256(artifact.read_bytes()).hexdigest())
        self.assertEqual(before, {str(p): p.read_bytes() for p in self.repository.rglob('*') if p.is_file()})

    def test_corrupt_checksum_refuses_before_publishing(self):
        self.artifact(checksum='0' * 40)
        with self.assertRaisesRegex(module.Refused, 'checksum_mismatch'):
            module.export(self.repository, self.destination)
        self.assertFalse(self.destination.exists())

    def test_missing_checksum_refuses_before_publishing(self):
        artifact = self.artifact()
        Path(str(artifact) + '.sha1').unlink()
        with self.assertRaises(OSError):
            module.export(self.repository, self.destination)
        self.assertFalse(self.destination.exists())

    def test_symlink_input_and_source_boundary_refused(self):
        artifact = self.artifact()
        (self.repository / 'escape').symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(module.Refused, 'symlink_refused'):
            module.export(self.repository, self.destination)
        (self.repository / 'escape').unlink()
        alias = self.root / 'alias'
        alias.symlink_to(self.repository, target_is_directory=True)
        with self.assertRaisesRegex(module.Refused, 'boundary_invalid'):
            module.export(alias, self.destination)
        self.assertTrue(artifact.is_file())

    def test_existing_destination_is_preserved(self):
        self.artifact()
        self.destination.mkdir()
        sentinel = self.destination / 'preserve'
        sentinel.write_text('original')
        with self.assertRaisesRegex(module.Refused, 'boundary_invalid'):
            module.export(self.repository, self.destination)
        self.assertEqual(sentinel.read_text(), 'original')

    def test_destination_appearing_during_staging_is_preserved(self):
        self.artifact()
        original = module.tempfile.mkdtemp
        observed = []
        def competing_destination(*args, **kwargs):
            stage = original(*args, **kwargs)
            self.destination.mkdir()
            observed.append(self.destination.stat().st_ino)
            return stage
        with mock.patch.object(module.tempfile, 'mkdtemp', competing_destination):
            with self.assertRaises(FileExistsError):
                module.export(self.repository, self.destination)
        self.assertEqual(self.destination.stat().st_ino, observed[0])
        self.assertEqual(list(self.destination.iterdir()), [])

    def test_unadmitted_local_build_cannot_form_public_closure(self):
        self.artifact(provider='private')
        with self.assertRaisesRegex(module.Refused, 'empty_public_closure'):
            module.export(self.repository, self.destination)
        self.assertFalse(self.destination.exists())

    def test_excess_artifact_bytes_refused(self):
        self.artifact()
        old = module.MAX_TOTAL
        try:
            module.MAX_TOTAL = 1
            with self.assertRaisesRegex(module.Refused, 'input_bound'):
                module.export(self.repository, self.destination)
        finally:
            module.MAX_TOTAL = old
        self.assertFalse(self.destination.exists())

    def test_argument_errors_do_not_echo_caller_input(self):
        refused = subprocess.run([sys.executable, '-I', '-B', str(SCRIPT),
                                  '--unexpected', 'synthetic-private-input'],
                                 stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5)
        self.assertEqual(refused.returncode, 1)
        self.assertEqual(json.loads(refused.stdout)['reason'], 'arguments_invalid')
        self.assertNotIn('synthetic-private-input', refused.stdout + refused.stderr)

    def test_actual_cli_records_and_redacted_refusal(self):
        self.artifact()
        args = [sys.executable, '-I', '-B', str(SCRIPT), '--repository', str(self.repository), '--destination', str(self.destination)]
        passed = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5)
        self.assertEqual(passed.returncode, 0, passed.stderr)
        self.assertEqual(json.loads(passed.stdout)['artifacts'], 1)
        refused = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5)
        self.assertEqual(refused.returncode, 1)
        self.assertEqual(json.loads(refused.stdout)['reason'], 'boundary_invalid')
        self.assertNotIn(str(self.root), refused.stdout + refused.stderr)


if __name__ == '__main__':
    unittest.main()
