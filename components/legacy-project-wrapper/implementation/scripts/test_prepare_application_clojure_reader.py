import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('reader_setup', Path(__file__).with_name('prepare_application_clojure_reader.py'))
subject = importlib.util.module_from_spec(spec)
spec.loader.exec_module(subject)


class ReaderSetupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='clojure-reader-setup-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.destination = self.root / 'reader'
        self.artifacts = json.loads(subject.LOCK.read_bytes())['artifacts']

    def test_existing_directory_and_symlink_are_preserved_without_network(self):
        self.destination.mkdir()
        keep = self.destination / 'keep'
        keep.write_text('original')
        with self.assertRaises(FileExistsError):
            subject.prepare(self.destination, mock.Mock(side_effect=AssertionError('network')))
        self.assertEqual(keep.read_text(), 'original')
        link = self.root / 'link'
        link.symlink_to(self.destination)
        with self.assertRaises(FileExistsError):
            subject.prepare(link, mock.Mock(side_effect=AssertionError('network')))
        self.assertEqual(keep.read_text(), 'original')

    def test_bad_or_oversized_bytes_never_publish_a_jar_and_keep_private_evidence(self):
        item = self.artifacts[0]
        class Response(io.BytesIO):
            status = 200
            def geturl(self): return item['url']
        for index, data in enumerate([b'wrong', b'x' * item['bytes'], b'x' * (item['bytes'] + 1)]):
            with self.subTest(index=index):
                destination = self.root / ('invalid-' + str(index))
                opener = mock.Mock(return_value=Response(data))
                with self.assertRaises(ValueError):
                    subject.prepare(destination, opener)
                self.assertTrue(destination.is_dir())
                self.assertEqual(list(destination.iterdir()), [])
                opener.assert_called_once_with(item['url'], timeout=20)

    def test_redirect_is_refused_without_reading_its_body(self):
        response = mock.MagicMock()
        response.__enter__.return_value = response
        response.status = 200
        response.geturl.return_value = 'https://never.invalid/redirect'
        with self.assertRaises(ValueError):
            subject.prepare(self.destination, mock.Mock(return_value=response))
        response.read.assert_not_called()

    def test_relative_and_noncanonical_parents_refuse_before_network(self):
        with self.assertRaises(ValueError):
            subject.prepare('relative', mock.Mock(side_effect=AssertionError('network')))
        link = self.root / 'parent'
        link.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            subject.prepare(link / 'new', mock.Mock(side_effect=AssertionError('network')))

    def test_cli_failure_is_fixed_and_does_not_print_input_or_exception(self):
        with mock.patch.object(subject, 'prepare', side_effect=ValueError('SYNTHETIC_PRIVATE')), mock.patch('sys.argv', ['setup', '--directory', '/SYNTHETIC_PRIVATE']), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(subject.main(), 1)
        self.assertNotIn('SYNTHETIC_PRIVATE', output.getvalue())
        self.assertEqual(json.loads(output.getvalue())['code'], 'clojure_artifacts_unavailable')

    def test_invalid_arguments_do_not_echo_custom_values(self):
        with mock.patch('sys.argv', ['setup', '--unknown', 'SYNTHETIC_PRIVATE']), contextlib.redirect_stdout(io.StringIO()) as output, contextlib.redirect_stderr(io.StringIO()) as errors:
            with self.assertRaises(SystemExit) as raised:
                subject.main()
        self.assertEqual(raised.exception.code, 2)
        self.assertNotIn('SYNTHETIC_PRIVATE', output.getvalue() + errors.getvalue())
        self.assertEqual(json.loads(output.getvalue())['code'], 'arguments_invalid')


if __name__ == '__main__':
    unittest.main()
