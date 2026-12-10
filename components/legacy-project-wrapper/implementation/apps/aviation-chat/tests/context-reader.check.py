import errno
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('context_reader', Path(__file__).resolve().parents[1] / 'dist/context-reader.py')
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class ContextRead(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='chat-context-race-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root = self.base / 'apps'
        self.app = self.root / 'fixture-app'
        self.app.mkdir(parents=True)
        self.file = self.app / 'CLAUDE.md'
        self.file.write_bytes(b'a' * 16384)

    def checked(self, action):
        opened = []
        original = os.open
        def capture(*args, **kwargs):
            fd = original(*args, **kwargs)
            opened.append(fd)
            return fd
        try:
            # The interposed open implements the native dir_fd contract for this fixture.
            with patch.object(reader.os, 'open', capture), patch.object(reader.os, 'supports_dir_fd', os.supports_dir_fd | {capture}):
                return action()
        finally:
            for fd in opened:
                with self.assertRaises(OSError) as caught:
                    os.fstat(fd)
                self.assertEqual(caught.exception.errno, errno.EBADF)

    def test_success_closes_descriptors_and_preserves_content(self):
        result = self.checked(lambda: reader.read_context(str(self.root), 'fixture-app'))
        self.assertEqual(result, {'status': 'loaded', 'source': 'CLAUDE.md', 'content': 'a' * 16384})

    def mutation(self, kind):
        original, changed = os.read, False
        def read(fd, size):
            nonlocal changed
            result = original(fd, size)
            if result and not changed:
                changed = True
                if kind == 'grow':
                    with self.file.open('ab') as stream:
                        stream.write(b'b')
                elif kind == 'shrink':
                    self.file.write_bytes(b'x')
                elif kind == 'file':
                    self.file.rename(self.base / 'old-file')
                    self.file.write_bytes(b'new')
                elif kind == 'app':
                    self.app.rename(self.base / 'old-app')
                    self.app.symlink_to(self.base / 'old-app', target_is_directory=True)
                else:
                    self.root.rename(self.base / 'old-root')
                    self.root.mkdir()
            return result
        with patch.object(reader.os, 'read', read):
            with self.assertRaises(reader.Refused):
                self.checked(lambda: reader.read_context(str(self.root), 'fixture-app'))
        self.assertTrue(changed)

    def test_read_error_does_not_fall_back_and_closes_descriptors(self):
        (self.app / 'AI_CONTEXT.md').write_text('must not be selected')
        with patch.object(reader.os, 'read', side_effect=OSError(errno.EIO, 'SYNTHETIC_PRIVATE_IO')):
            with self.assertRaises(OSError):
                self.checked(lambda: reader.read_context(str(self.root), 'fixture-app'))

    def test_permission_error_is_not_missing_or_fallback(self):
        (self.app / 'AI_CONTEXT.md').write_text('must not be selected')
        original = os.open
        def refused(name, *args, **kwargs):
            if name == 'CLAUDE.md':
                raise PermissionError(errno.EACCES, 'SYNTHETIC_PRIVATE_PERMISSION')
            return original(name, *args, **kwargs)
        with patch.object(reader.os, 'open', refused):
            with self.assertRaises(PermissionError):
                self.checked(lambda: reader.read_context(str(self.root), 'fixture-app'))

    def test_missing_directory_capability_refuses_without_downgrade(self):
        with patch.object(reader.os, 'supports_dir_fd', set()):
            with self.assertRaises(reader.Refused):
                self.checked(lambda: reader.read_context(str(self.root), 'fixture-app'))


def mutation_case(kind):
    def case(self):
        self.mutation(kind)
    return case


for kind in ['grow', 'shrink', 'file', 'app', 'root']:
    setattr(ContextRead, 'test_during_read_' + kind, mutation_case(kind))

if __name__ == '__main__':
    unittest.main()
