"""Read template grammar only; never render, compile or resolve application source."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

SCHEMA = 'aviation/jinja-ast@2'
PYTHON = '3.15.2'
LIMIT = 512 * 1024
OUTPUT_LIMIT = 1024 * 1024


class Bound(Exception):
    pass


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError()
        result[key] = value
    return result


def stamp(s):
    return (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns, s.st_mode, s.st_nlink)


def artifact_pins(home, lock):
    if not home.is_absolute() or str(home.resolve(strict=True)) != str(home):
        raise ValueError()
    root = home.lstat()
    if not stat.S_ISDIR(root.st_mode) or root.st_uid != os.getuid() or root.st_mode & 0o077:
        raise ValueError()
    pins = [stamp(root)]
    for item in lock['artifacts']:
        path = home / item['file']
        before = path.lstat()
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_uid != os.getuid() or before.st_mode & 0o077 or before.st_size != item['bytes']:
            raise ValueError()
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
        with os.fdopen(fd, 'rb') as stream:
            if stamp(os.fstat(stream.fileno())) != stamp(before):
                raise ValueError()
            data = stream.read(item['bytes'] + 1)
            if stamp(os.fstat(stream.fileno())) != stamp(before):
                raise ValueError()
        if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256'] or stamp(path.lstat()) != stamp(before):
            raise ValueError()
        pins.append(stamp(before))
    return pins


def load_parser(home):
    raw = Path(__file__).with_name('application_template_reader.lock.json').read_bytes()
    if len(raw) > 32768:
        raise ValueError()
    lock = json.loads(raw, object_pairs_hook=unique)
    if (set(lock) != {'schema', 'jinjaVersion', 'markupSafeVersion', 'artifacts'}
            or lock['schema'] != 'aviation/template-reader-artifacts@1'
            or lock['jinjaVersion'] != '3.1.6' or lock['markupSafeVersion'] != '3.0.4'
            or [x['file'] for x in lock['artifacts']] != ['jinja.whl', 'markup.whl']
            or [x['version'] for x in lock['artifacts']] != ['3.1.6', '3.0.4']):
        raise ValueError()
    for item in lock['artifacts']:
        if (set(item) != {'file', 'version', 'url', 'bytes', 'sha256'}
                or type(item['bytes']) is not int or not 0 < item['bytes'] <= OUTPUT_LIMIT
                or type(item['sha256']) is not str or not re.fullmatch('[0-9a-f]{64}', item['sha256'])):
            raise ValueError()
    pins = artifact_pins(home, lock)
    sys.path.extend(str(home / x['file']) for x in lock['artifacts'])
    import importlib.metadata
    import jinja2
    from jinja2 import nodes
    import markupsafe
    if (importlib.metadata.version('Jinja2') != '3.1.6'
            or importlib.metadata.version('MarkupSafe') != '3.0.4'
            or jinja2.__file__ != str(home / 'jinja.whl') + '/jinja2/__init__.py'
            or markupsafe.__file__ != str(home / 'markup.whl') + '/markupsafe/__init__.py'
            or markupsafe._escape_inner.__module__ != 'markupsafe._native'):
        raise ValueError()
    if artifact_pins(home, lock) != pins:
        raise ValueError()
    return jinja2.Environment(loader=None, extensions=()), nodes, lock, pins


def census(raw, environment, nodes):
    if len(raw) > LIMIT:
        raise Bound()
    text = raw.decode('utf-8-sig', errors='strict')
    tree = environment.parse(text)
    counts, forms, fragments, expressions, constants, references = {}, [], [], [], [], []
    stack, seen, literal_bytes, targets_seen = [(tree, 0, None, None)], 0, 0, 0
    form_kinds = {'Call', 'Filter', 'Test', 'Macro', 'CallBlock', 'Block', 'If', 'For', 'Assign', 'AssignBlock',
                  'FilterBlock', 'With', 'Scope', 'EvalContextModifier', 'ScopedEvalContextModifier',
                  'Extends', 'Include', 'Import', 'FromImport', 'Output'}

    def entry(node, ordinal):
        line = node.lineno
        if type(line) is not int or not 1 <= line <= LIMIT + 1:
            raise ValueError()
        return {'ordinal': ordinal, 'kind': type(node).__name__, 'line': line}

    def encoded(value):
        nonlocal literal_bytes
        data = value.encode('utf-8')
        literal_bytes += len(data)
        if len(data) > LIMIT or literal_bytes > 2 * LIMIT:
            raise Bound()
        return base64.b64encode(data).decode('ascii')

    while stack:
        node, depth, parent_form, output_slot = stack.pop()
        seen += 1
        if seen > 200000 or depth > 256:
            raise Bound()
        kind = type(node).__name__
        counts[kind] = counts.get(kind, 0) + 1
        nearest_form = parent_form
        if kind in form_kinds:
            if len(forms) >= 4096:
                raise Bound()
            form = {**entry(node, len(forms) + 1), 'parentForm': parent_form, 'outputSlot': output_slot}
            nearest_form = form['ordinal']
            if isinstance(node, (nodes.Macro, nodes.Block)):
                if len(node.name.encode('utf-8')) > 256:
                    raise Bound()
                form['name'] = node.name
            forms.append(form)
        if isinstance(node, nodes.TemplateData):
            if len(fragments) >= 4096:
                raise Bound()
            fragments.append({**entry(node, len(fragments) + 1), 'textBase64': encoded(node.data), 'parentForm': parent_form, 'outputSlot': output_slot})
        elif isinstance(node, nodes.Const) and type(node.value) is str:
            if len(constants) >= 2048:
                raise Bound()
            constants.append({**entry(node, len(constants) + 1), 'textBase64': encoded(node.value), 'parentForm': parent_form, 'outputSlot': output_slot})
        if isinstance(node, nodes.Output):
            for slot, child in enumerate(node.nodes):
                if not isinstance(child, nodes.TemplateData):
                    if len(expressions) >= 4096:
                        raise Bound()
                    expressions.append({**entry(child, len(expressions) + 1), 'parentForm': nearest_form, 'outputSlot': slot})
        if isinstance(node, (nodes.Extends, nodes.Include, nodes.Import, nodes.FromImport)):
            if len(references) >= 1024:
                raise Bound()
            target = node.template
            values = [target.value] if isinstance(target, nodes.Const) and type(target.value) is str else [v.value for v in target.items] if isinstance(target, (nodes.List, nodes.Tuple)) and all(isinstance(v, nodes.Const) and type(v.value) is str for v in target.items) else None
            if values is not None:
                targets_seen += len(values)
                if targets_seen > 1024 or any(len(v.encode('utf-8')) > 256 for v in values):
                    raise Bound()
            references.append({**entry(node, len(references) + 1), 'targets': values, 'resolved': False, 'formOrdinal': nearest_form})
        children = list(node.iter_child_nodes())
        if seen + len(stack) + len(children) > 200000:
            raise Bound()
        stack.extend((child, depth + 1, nearest_form, index if isinstance(node, nodes.Output) else None) for index, child in reversed(list(enumerate(children))))
    return {'schema': SCHEMA, 'pythonParserVersion': PYTHON, 'jinjaParserVersion': '3.1.6',
            'markupSafeVersion': '3.0.4', 'sourceSHA256': hashlib.sha256(raw).hexdigest(),
            'nodeCounts': counts, 'templateForms': forms, 'literalFragments': fragments,
            'outputExpressions': expressions, 'stringConstants': constants, 'references': references,
            'literalTextNormalized': True, 'sourceColumnsEstablished': False,
            'templateExecuted': False, 'contextLoaded': False, 'referencesResolved': False,
            'generatedExecutableCoverageProved': False, 'executableFragmentsClassified': False}


def emit(value):
    raw = json.dumps(value, ensure_ascii=True, separators=(',', ':')).encode('ascii') + b'\n'
    if len(raw) > OUTPUT_LIMIT:
        raise Bound()
    sys.stdout.buffer.write(raw)


def main():
    reason = 'parser'
    try:
        if (len(sys.argv) != 2 or sys.implementation.name != 'cpython'
                or '.'.join(map(str, sys.version_info[:3])) != PYTHON
                or sys.version_info.releaselevel != 'final' or sys.version_info.serial != 0
                or not sys.flags.isolated or not sys.flags.no_site or not sys.flags.dont_write_bytecode):
            raise ValueError()
        home = Path(sys.argv[1])
        environment, nodes, lock, pins = load_parser(home)
        reason = 'syntax'
        wire = sys.stdin.buffer.read(6 * LIMIT + 1025)
        if len(wire) > 6 * LIMIT + 1024:
            raise Bound()
        value = json.loads(wire.decode('utf-8'), object_pairs_hook=unique)
        if type(value) is not dict or set(value) != {'sourceBase64'} or type(value['sourceBase64']) is not str:
            raise ValueError()
        raw = base64.b64decode(value['sourceBase64'], validate=True)
        if base64.b64encode(raw).decode('ascii') != value['sourceBase64']:
            raise ValueError()
        result = census(raw, environment, nodes)
        reason = 'parser'
        if artifact_pins(home, lock) != pins:
            raise ValueError()
        emit(result)
        return 0
    except (Bound, RecursionError):
        reason = 'bound'
    except BaseException:
        pass
    emit({'schema': SCHEMA, 'status': 'refused', 'reason': reason})
    return 1


if __name__ == '__main__':
    sys.exit(main())
