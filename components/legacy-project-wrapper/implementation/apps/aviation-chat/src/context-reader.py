"""Read optional app context as inert UTF-8 data through held directories."""
import contextlib
import json
import os
import re
import stat
import sys

LIMIT = 65536
NAMES = ('CLAUDE.md', 'AI_CONTEXT.md')


class Refused(Exception):
    pass


def identity(info):
    return info.st_dev, info.st_ino, info.st_mode


def stamp(info):
    return identity(info) + (info.st_nlink, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def read_context(root, app_id):
    if (sys.version_info < (3, 9) or os.open not in os.supports_dir_fd
            or os.stat not in os.supports_dir_fd or os.stat not in os.supports_follow_symlinks
            or not all(hasattr(os, name) for name in ('O_NOFOLLOW', 'O_DIRECTORY', 'O_NONBLOCK'))):
        raise Refused()
    if (not isinstance(root, str) or not root or len(os.fsencode(root)) > 4096
            or not isinstance(app_id, str) or re.fullmatch(r'[a-z0-9-]{1,256}', app_id) is None):
        raise Refused()
    def absent(name, parent=None):
        try:
            os.stat(name, dir_fd=parent, follow_symlinks=False)
        except FileNotFoundError:
            return
        raise Refused()

    def bound(fd, info, name, parent=None):
        try:
            if (identity(os.fstat(fd)) != identity(info)
                    or identity(os.stat(name, dir_fd=parent, follow_symlinks=False)) != identity(info)):
                raise Refused()
        except OSError:
            raise Refused() from None

    root = os.path.realpath(root)  # Operator-selected root aliases are allowed once.
    with contextlib.ExitStack() as stack:
        def opened(name, flags, parent=None):
            fd = os.open(name, flags, dir_fd=parent)
            stack.callback(os.close, fd)
            return fd

        try:
            root_fd = opened(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        except FileNotFoundError:
            absent(root)
            return {'status': 'missing'}
        root_info = os.fstat(root_fd)
        try:
            app_fd = opened(app_id, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, root_fd)
        except FileNotFoundError:
            bound(root_fd, root_info, root)
            absent(app_id, root_fd)
            bound(root_fd, root_info, root)
            return {'status': 'missing'}
        app_info = os.fstat(app_fd)
        for name in NAMES:
            try:
                fd = opened(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, app_fd)
            except FileNotFoundError:
                continue
            before = os.fstat(fd)
            if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size > LIMIT:
                raise Refused()
            chunks, size = [], 0
            while True:
                chunk = os.read(fd, min(8192, LIMIT + 1 - size))
                if not chunk:
                    break
                size += len(chunk)
                if size > LIMIT:
                    raise Refused()
                chunks.append(chunk)
            if name != NAMES[0]:
                absent(NAMES[0], app_fd)
            if (size != before.st_size or stamp(os.fstat(fd)) != stamp(before)
                    or stamp(os.stat(name, dir_fd=app_fd, follow_symlinks=False)) != stamp(before)
                    or identity(os.fstat(app_fd)) != identity(app_info)
                    or identity(os.stat(app_id, dir_fd=root_fd, follow_symlinks=False)) != identity(app_info)
                    or identity(os.fstat(root_fd)) != identity(root_info)
                    or identity(os.stat(root, follow_symlinks=False)) != identity(root_info)):
                raise Refused()
            content = b''.join(chunks).decode('utf-8', errors='strict')
            return {'status': 'loaded', 'source': name, 'content': content}
        # Absence is a publication too: fence held directories and re-observe
        # missing names before optional context can be omitted.
        bound(app_fd, app_info, app_id, root_fd)
        bound(root_fd, root_info, root)
        for name in NAMES:
            absent(name, app_fd)
        bound(app_fd, app_info, app_id, root_fd)
        bound(root_fd, root_info, root)
        return {'status': 'missing'}


def main():
    try:
        if len(sys.argv) != 3:
            raise Refused()
        result = read_context(sys.argv[1], sys.argv[2])
        # ASCII JSON bounds escaping to six bytes per source byte, independent of locale.
        sys.stdout.write(json.dumps(result, ensure_ascii=True, separators=(',', ':')) + '\n')
        return 0
    except BaseException:
        sys.stdout.write('{"status":"refused"}\n')
        return 2


if __name__ == '__main__':
    sys.exit(main())
