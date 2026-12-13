#!/usr/bin/env python3
"""Qualify an explicit Node stdin grammar without evaluating target source."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import stat
import subprocess
import sys
import tempfile
import time

TIMEOUT = 10.0
QUALIFICATION_TIMEOUT = 60.0
OUTPUT_LIMIT = 4096
SOURCE_LIMIT = 512 * 1024


class Refusal(Exception):
    def __init__(self, code, status='refused'):
        self.code, self.status = code, status


def identity(path, limit=512 * 1024 * 1024):
    s = path.stat()
    if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1:
        raise Refusal('input_not_regular')
    if s.st_size > limit:
        raise Refusal('input_byte_bound')
    digest = hashlib.sha256()
    size = 0
    with path.open('rb') as f:
        while True:
            chunk = f.read(min(1024 * 1024, limit + 1 - size))
            if not chunk:
                break
            size += len(chunk)
            if size > limit:
                raise Refusal('input_byte_bound')
            digest.update(chunk)
    after = path.stat()
    fields = lambda v: (v.st_dev, v.st_ino, v.st_mode, v.st_size, v.st_mtime_ns, v.st_ctime_ns)
    if fields(s) != fields(after):
        raise Refusal('input_changed')
    if size != after.st_size:
        raise Refusal('input_changed')
    return fields(after), digest.hexdigest()


def remaining_time(deadline, code):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise Refusal(code, 'unavailable')
    return remaining


def child(executable, args, source=b'', *, timeout=TIMEOUT, qualification_deadline=None):
    """Bound combined output while draining both streams; own only this child."""
    deadline = time.monotonic() + timeout
    timeout_code = 'carrier_timeout'
    if qualification_deadline is not None and qualification_deadline <= deadline:
        deadline, timeout_code = qualification_deadline, 'qualification_timeout'
    remaining_time(deadline, timeout_code)
    process = None
    selection = selectors.DefaultSelector()
    out, err = bytearray(), bytearray()
    try:
        with tempfile.TemporaryFile() as input_file:
            input_file.write(source)
            input_file.seek(0)
            remaining_time(deadline, timeout_code)
            process = subprocess.Popen([str(executable), *args], stdin=input_file,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                       env={'PATH': '/usr/bin:/bin'})
            for stream, target in [(process.stdout, out), (process.stderr, err)]:
                os.set_blocking(stream.fileno(), False)
                selection.register(stream, selectors.EVENT_READ, target)
            while selection.get_map():
                remaining = remaining_time(deadline, timeout_code)
                for key, _ in selection.select(min(remaining, 0.1)):
                    data = os.read(key.fd, OUTPUT_LIMIT + 1 - len(out) - len(err))
                    if not data:
                        selection.unregister(key.fileobj)
                    else:
                        key.data.extend(data)
                        if len(out) + len(err) > OUTPUT_LIMIT:
                            raise Refusal('carrier_output_bound', 'unavailable')
            try:
                code = process.wait(timeout=remaining_time(deadline, timeout_code))
            except subprocess.TimeoutExpired:
                raise Refusal(timeout_code, 'unavailable') from None
            remaining_time(deadline, timeout_code)
            if code < 0:
                raise Refusal('carrier_signal', 'unavailable')
            return code, bytes(out), bytes(err)
    except (OSError, ValueError):
        raise Refusal('carrier_unavailable', 'unavailable') from None
    finally:
        selection.close()
        if process is not None:
            if process.poll() is None:
                process.kill()
            try:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                raise Refusal('carrier_cleanup_pending', 'unavailable') from None
            for stream in [process.stdout, process.stderr]:
                if stream is not None:
                    stream.close()


def qualify(node, grammar, sources):
    deadline = time.monotonic() + QUALIFICATION_TIMEOUT
    if grammar not in {'module', 'commonjs'}:
        raise Refusal('grammar_unknown', 'unavailable')
    selected = shutil.which(node)
    if selected is None:
        raise Refusal('node_unavailable', 'unavailable')
    executable = Path(selected).resolve(strict=True)
    before = identity(executable)
    if not 1 <= len(sources) <= 128:
        raise Refusal('source_count_bound')

    def probe(args, raw=b''):
        remaining_time(deadline, 'qualification_timeout')
        return child(executable, args, raw, qualification_deadline=deadline)

    version = probe(['--version'])
    if version[0] != 0 or version[2] or not re.fullmatch(rb'v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?\n', version[1]):
        raise Refusal('carrier_version_unavailable', 'unavailable')
    args = ['--input-type=' + grammar, '--check']
    declaration = b'export const probe = 1;' if grammar == 'module' else b'module.exports = 1; return;'
    if probe(args, b'throw new Error("SYNTAX_PROBE_MUST_NOT_EXECUTE");\n' + declaration) != (0, b'', b''):
        raise Refusal('positive_control_failed', 'unavailable')
    records, pins, total = [], [], 0
    for name in sources:
        path = Path(name)
        if path.is_symlink():
            raise Refusal('source_link')
        path = path.resolve(strict=True)
        if path.stat().st_size > SOURCE_LIMIT:
            raise Refusal('source_byte_bound')
        pin = identity(path, SOURCE_LIMIT)
        with path.open('rb') as f:
            raw = f.read(SOURCE_LIMIT + 1)
        raw.decode('utf-8')
        total += len(raw)
        if len(raw) > SOURCE_LIMIT or total > 8 * 1024 * 1024:
            raise Refusal('source_byte_bound')
        if hashlib.sha256(raw).hexdigest() != pin[1]:
            raise Refusal('input_changed')
        invalid = probe(args, b'const = ;\n' + raw)
        if invalid[0] != 1 or invalid[1] or b'SyntaxError' not in invalid[2]:
            raise Refusal('negative_control_failed', 'unavailable')
        if probe(args, raw) != (0, b'', b''):
            raise Refusal('source_syntax_unavailable', 'unavailable')
        pins.append((Path(name), path, pin))
        records.append({'path': name, 'resolvedPath': str(path), 'sha256': pin[1]})
    if identity(executable) != before or any(selector.is_symlink() or selector.resolve(strict=True) != p or identity(p, SOURCE_LIMIT) != pin for selector, p, pin in pins):
        raise Refusal('input_changed')
    remaining_time(deadline, 'qualification_timeout')
    return {'schema': 'aviation/node-syntax-qualification@1', 'status': 'qualified',
            'grammar': grammar, 'carrier': {'path': str(executable), 'sha256': before[1],
                                          'version': version[1].decode().strip()},
            'sources': records, 'sourceExecuted': False,
            'scope': 'explicit stdin syntax only; imports, compilation and behavior unproved; selected sequential observations, not transitive custody'}


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise Refusal('arguments_invalid')


def main():
    try:
        parser = Parser(description=__doc__, allow_abbrev=False)
        parser.add_argument('--node', default='node')
        parser.add_argument('--grammar', required=True)
        parser.add_argument('sources', nargs='+')
        args = parser.parse_args()
        result = qualify(args.node, args.grammar, args.sources)
    except Refusal as error:
        result = {'schema': 'aviation/node-syntax-qualification@1', 'status': error.status, 'code': error.code}
    except (OSError, UnicodeError, ValueError):
        result = {'schema': 'aviation/node-syntax-qualification@1', 'status': 'unavailable', 'code': 'input_unavailable'}
    print(json.dumps(result))
    return 0 if result['status'] == 'qualified' else 1


if __name__ == '__main__':
    raise SystemExit(main())
