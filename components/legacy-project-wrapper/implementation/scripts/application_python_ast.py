"""Bounded CPython AST census. Target source is data, never imported or executed."""
import ast
import base64
import codecs
import hashlib
import io
import json
import sys
import tokenize

SCHEMA = 'aviation/python-ast@1'
VERSION = '3.15.2'
LIMIT = 512 * 1024


class Bound(Exception):
    pass


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError()
        result[key] = value
    return result


def census(raw):
    if len(raw) > LIMIT:
        raise Bound()
    encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
    if codecs.lookup(encoding).name not in ('utf-8', 'utf-8-sig'):
        raise ValueError()
    tree = ast.parse(raw.decode('utf-8-sig'), filename='<audit>', mode='exec')
    stack, nodes, functions = [(tree, 0)], 0, []
    while stack:
        node, depth = stack.pop()
        nodes += 1
        if nodes > 200000 or depth > 256:
            raise Bound()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            name = '<lambda>' if isinstance(node, ast.Lambda) else node.name
            if len(name.encode('utf-8')) > 256 or len(functions) >= 1024:
                raise Bound()
            functions.append({'kind': type(node).__name__, 'name': name,
                              'line': node.lineno, 'column': node.col_offset + 1,
                              'endLine': node.end_lineno, 'endColumn': node.end_col_offset + 1})
        for child in ast.iter_child_nodes(node):
            if nodes + len(stack) >= 200000:
                raise Bound()
            stack.append((child, depth + 1))
    functions.sort(key=lambda x: (x['line'], x['column'], x['endLine'], x['endColumn'], x['kind']))
    return {'schema': SCHEMA, 'pythonParserVersion': VERSION,
            'sourceSHA256': hashlib.sha256(raw).hexdigest(), 'sourceFunctions': functions,
            'sourceExecuted': False}


def emit(value):
    raw = json.dumps(value, ensure_ascii=True, separators=(',', ':')).encode('ascii') + b'\n'
    if len(raw) > LIMIT:
        raise Bound()
    sys.stdout.buffer.write(raw)


def main():
    reason = 'syntax'
    try:
        if (len(sys.argv) != 1 or sys.implementation.name != 'cpython'
                or '.'.join(map(str, sys.version_info[:3])) != VERSION
                or sys.version_info.releaselevel != 'final' or sys.version_info.serial != 0):
            reason = 'parser'
            raise ValueError()
        wire = sys.stdin.buffer.read(6 * LIMIT + 1025)
        if len(wire) > 6 * LIMIT + 1024:
            raise Bound()
        value = json.loads(wire.decode('utf-8'), object_pairs_hook=unique)
        if type(value) is not dict or set(value) != {'sourceBase64'} or type(value['sourceBase64']) is not str:
            raise ValueError()
        raw = base64.b64decode(value['sourceBase64'], validate=True)
        emit(census(raw))
        return 0
    except Bound:
        reason = 'bound'
    except BaseException:
        pass
    emit({'schema': SCHEMA, 'status': 'refused', 'reason': reason})
    return 1


if __name__ == '__main__':
    sys.exit(main())
