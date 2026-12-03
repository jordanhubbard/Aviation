#!/usr/bin/env python3
"""Fetch only the reviewed static-reader artifacts into a new private directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import urllib.request
import importlib.util

_TRANSPORT_SPEC = importlib.util.spec_from_file_location("reader_transport", Path(__file__).with_name("application_reader_transport.py"))
_TRANSPORT = importlib.util.module_from_spec(_TRANSPORT_SPEC)
_TRANSPORT_SPEC.loader.exec_module(_TRANSPORT)
fetch_artifact = _TRANSPORT.fetch_artifact

LIMIT = 8 * 1024 * 1024
LOCK = Path(__file__).with_name('application_clojure_reader.lock.json')


def prepare(directory, opener=None):
    # Injected openers are controlled test fixtures, outside production transport bounds.
    lock = json.loads(LOCK.read_bytes())
    if lock['schema'] != 'aviation/clojure-reader-artifacts@1' or lock['clojureVersion'] != '1.11.1' or len(lock['artifacts']) != 3:
        raise ValueError('lock')
    items = lock['artifacts']
    for item in items:
        name = item['file']
        if not isinstance(name, str) or Path(name).name != name or not name.endswith('.jar') or name in {'.', '..'}:
            raise ValueError('lock')
        if not item['url'].startswith('https://repo.maven.apache.org/maven2/org/clojure/') or not item['url'].endswith('/' + name):
            raise ValueError('lock')
        if type(item['bytes']) is not int or not 0 < item['bytes'] <= LIMIT or len(item['sha256']) != 64:
            raise ValueError('lock')
    destination = Path(directory)
    if not destination.is_absolute() or str(destination) != os.path.abspath(destination) or str(destination.parent.resolve(strict=True)) != str(destination.parent):
        raise ValueError('directory')
    parent = os.open(destination.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    output = None
    try:
        info = os.fstat(parent)
        if info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise ValueError('directory')
        # Exclusive creation: never replace an existing cache, file, link or source.
        os.mkdir(destination.name, 0o700, dir_fd=parent)
        output = os.open(destination.name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent)
        identity = os.fstat(output)
        result = []
        for item in items:
            if opener is None:
                data = fetch_artifact(item['url'], item['bytes'])
            else:
                with opener(item['url'], timeout=20) as response:
                    if response.status != 200 or response.geturl() != item['url']:
                        raise ValueError('transport')
                    data = response.read(item['bytes'] + 1)
            if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
                raise ValueError('artifact')
            fd = os.open(item['file'], os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600, dir_fd=output)
            with os.fdopen(fd, 'wb') as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            result.append({'file': item['file'], 'sha256': item['sha256']})
        actual = os.stat(destination.name, dir_fd=parent, follow_symlinks=False)
        current_parent = destination.parent.stat()
        if not stat.S_ISDIR(actual.st_mode) or (identity.st_dev, identity.st_ino) != (actual.st_dev, actual.st_ino) or (info.st_dev, info.st_ino) != (current_parent.st_dev, current_parent.st_ino):
            raise ValueError('directory')
        os.fsync(output)
        os.fsync(parent)
        return result
    finally:
        if output is not None:
            os.close(output)
        os.close(parent)


class FixedParser(argparse.ArgumentParser):
    def error(self, message):
        print(json.dumps({'status': 'refused', 'code': 'arguments_invalid'}))
        raise SystemExit(2)


def main():
    parser = FixedParser(prog='prepare_application_clojure_reader', description=__doc__, allow_abbrev=False)
    parser.add_argument('--directory', required=True)
    args = parser.parse_args()
    try:
        result = prepare(args.directory)
    except Exception:
        print(json.dumps({'status': 'refused', 'code': 'clojure_artifacts_unavailable'}))
        return 1
    print(json.dumps({'status': 'prepared', 'artifacts': result}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
