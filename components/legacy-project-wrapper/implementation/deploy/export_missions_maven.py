#!/usr/bin/env python3
"""Export verified public Maven artifacts into an isolated Docker build context."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile

MAX_FILE = 64 * 1024 * 1024
MAX_TOTAL = 1024 * 1024 * 1024
MAX_ENTRIES = 16384
PUBLIC_REPOSITORIES = {'central', 'clojars'}


class Refused(Exception):
    pass


def read_regular(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or before.st_size > limit:
            raise Refused('input_invalid')
        with os.fdopen(fd, 'rb', closefd=False) as stream:
            data = stream.read(limit + 1)
        after = os.fstat(fd)
        observed = lambda s: (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
        if len(data) > limit or observed(before) != observed(after):
            raise Refused('input_changed')
        return data
    finally:
        os.close(fd)


def export(repository, destination):
    repository, destination = Path(repository), Path(destination)
    if repository.is_symlink() or not repository.is_dir() or destination.exists() or destination.is_symlink():
        raise Refused('boundary_invalid')
    # No settings, home, application state, local installs or failed-download
    # markers are copied. Origin tags select the public cache boundary; they
    # are not a cryptographic assertion about a hostile cache's provenance.
    artifacts, visited, total = [], 0, 0
    for directory, dirs, files in os.walk(repository, followlinks=False):
        for name in dirs + files:
            visited += 1
            if visited > MAX_ENTRIES:
                raise Refused('input_bound')
            if (Path(directory) / name).is_symlink():
                raise Refused('symlink_refused')
        for name in sorted(files):
            path = Path(directory) / name
            if path.suffix not in ('.jar', '.pom'):
                continue
            relative = path.relative_to(repository)
            if len(relative.parts) < 4 or any(not re.fullmatch(r'[A-Za-z0-9_.+\-]+', part) for part in relative.parts):
                raise Refused('artifact_path_invalid')
            if any('SNAPSHOT' in part.upper() for part in relative.parts):
                continue
            origin = path.parent / '_remote.repositories'
            if not origin.exists():
                continue
            tags = read_regular(origin, 65536).decode('utf-8').splitlines()
            providers = {line[len(name) + 1:-1] for line in tags
                         if line.startswith(name + '>') and line.endswith('=')}
            if not providers or not providers <= PUBLIC_REPOSITORIES:
                continue
            data = read_regular(path, MAX_FILE)
            checksum = read_regular(Path(str(path) + '.sha1'), 128).decode('ascii').strip().lower()
            if not re.fullmatch('[0-9a-f]{40}', checksum) or hashlib.sha1(data).hexdigest() != checksum:
                raise Refused('checksum_mismatch')
            total += len(data)
            if total > MAX_TOTAL:
                raise Refused('input_bound')
            artifacts.append((relative, data, checksum, sorted(providers)))
    if not artifacts:
        raise Refused('empty_public_closure')
    # Construct outside the destination, then reserve the new destination. Failure never removes
    # the source repository or a caller's pre-existing destination.
    stage = Path(tempfile.mkdtemp(prefix='missions-maven-', dir=destination.parent))
    try:
        records, origins = [], {}
        for relative, data, checksum, providers in artifacts:
            target = stage / 'repository' / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            Path(str(target) + '.sha1').write_text(checksum + '\n')
            origins.setdefault(relative.parent, []).extend(relative.name + '>' + provider + '=' for provider in providers)
            records.append({'path': relative.as_posix(), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
        for relative, tags in origins.items():
            (stage / 'repository' / relative / '_remote.repositories').write_text('\n'.join(sorted(tags)) + '\n')
        (stage / 'manifest.json').write_text(json.dumps({'schema': 'aviation/public-maven-context@1', 'artifacts': records}, indent=2) + '\n')
        # mkdir is the exclusive reservation: rename alone could replace an
        # empty destination that appeared after the initial admission check.
        destination.mkdir(mode=0o700)
        try:
            (stage / 'repository').rename(destination / 'repository')
            (stage / 'manifest.json').rename(destination / 'manifest.json')
        except OSError:
            # Preserve the owned partial context for diagnosis; never remove a
            # caller path to recover publication. Its missing manifest refuses use.
            raise Refused('publication_incomplete')
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    return {'schema': 'aviation/public-maven-export@1', 'ok': True, 'artifacts': len(artifacts), 'bytes': total}


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise Refused('arguments_invalid')


def main():
    parser = Parser()
    parser.add_argument('--repository', required=True)
    parser.add_argument('--destination', required=True)
    try:
        args = parser.parse_args()
        result = export(args.repository, args.destination)
    except (Refused, OSError, UnicodeError) as error:
        result = {'schema': 'aviation/public-maven-export@1', 'ok': False,
                  'reason': str(error) if isinstance(error, Refused) else 'input_or_output_refused'}
    print(json.dumps(result))
    return 0 if result['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
