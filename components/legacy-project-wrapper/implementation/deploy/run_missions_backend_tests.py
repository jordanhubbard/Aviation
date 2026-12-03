#!/usr/bin/env python3
"""Run the full Missions suite offline behind a test-only bootstrap boundary."""
import argparse
import errno
import json
import os
from pathlib import Path
import shlex
import shutil
import signal
import stat
import subprocess
import sys
import tempfile

class Refusal(Exception):
    pass

class StopRequested(BaseException):
    pass

class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise Refusal()

def group_empty(pid):
    try:
        os.killpg(pid, 0)
    except ProcessLookupError:
        return True
    except OSError:
        return False
    return False

def execute(command, repository, deadline, scratch_parent):
    if os.name != "posix" or not command or not 1 <= deadline <= 590:
        raise Refusal()
    repository = repository.resolve(strict=True)
    if not repository.is_dir():
        raise Refusal()
    root = Path(tempfile.mkdtemp(prefix="aviation-missions-test-", dir=scratch_parent))
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    identity = os.fstat(fd)
    process = None
    phase = "setup"
    stopped = False
    timed_out = False
    escalated = False
    spawn_failed = False
    raw = None
    empty = True
    unavailable = unexpected = 0
    removed = False
    previous = {}
    def stop(signum, frame):
        nonlocal stopped
        stopped = True
        if phase == "waiting":
            raise StopRequested()
    try:
        binary = root / "bin"
        data = root / "data"
        user = root / "java-user"
        lein = root / "lein-home"
        temporary = root / "tmp"
        keystore = root / "unavailable-keystore"
        for directory in [binary, data, user, lein, temporary, keystore]:
            directory.mkdir(mode=0o700)
        marker = root / "bootstrap-calls"
        shim = binary / "npm"
        shim.write_text("#!/bin/sh\nif [ \"$#\" -eq 5 ] && [ \"$1\" = run ] && [ \"$2\" = keystore ] && [ \"$3\" = get ] && [ \"$4\" = aviation-missions ] && [ \"$5\" = DATABASE_URL ]; then\n  printf 'unavailable\\n' >> " + shlex.quote(str(marker)) + "\n  exit 1\nfi\nprintf 'unexpected\\n' >> " + shlex.quote(str(marker)) + "\nexit 97\n")
        shim.chmod(0o700)
        for name, body in [("admins.json", "[]\n"), ("missions.json", "[]\n"), ("missions.txt", "")]:
            (data / name).write_text(body)
        (lein / "profiles.clj").write_text("{:user {:local-repo " + json.dumps(str(repository)) + "}}\n")
        env = {name: os.environ[name] for name in ["PATH", "JAVA_HOME", "LANG", "LC_ALL", "TZ"] if name in os.environ}
        env.update(PATH=str(binary) + os.pathsep + env.get("PATH", os.defpath),
                   LEIN_HOME=str(lein), LEIN_OFFLINE="true", TMPDIR=str(temporary),
                   KEYSTORE_ROOT=str(keystore), DATA_DIR=str(data),
                   DATABASE_URL="mem:aviation_missions_bootstrap;DB_CLOSE_DELAY=-1",
                   ADMINS_FILE=str(data / "admins.json"),
                   MISSIONS_JSON_PATH=str(data / "missions.json"),
                   MISSIONS_TXT_PATH=str(data / "missions.txt"))
        options = "-Xmx2g"
        for name, value in [("user.home", user), ("java.io.tmpdir", temporary), ("maven.repo.local", repository)]:
            options += " " + shlex.quote("-D" + name + "=" + str(value))
        env["JAVA_TOOL_OPTIONS"] = options.strip()
        for sig in [signal.SIGTERM, signal.SIGINT]:
            previous[sig] = signal.signal(sig, stop)
        if stopped:
            raise Refusal()
        try:
            process = subprocess.Popen(command, env=env, stdin=subprocess.DEVNULL, start_new_session=True)
            phase = "waiting"
            if stopped:
                raise StopRequested()
            try:
                process.wait(timeout=deadline)
            except subprocess.TimeoutExpired:
                timed_out = True
                raise StopRequested()
        except StopRequested:
            phase = "stopping"
            if process is not None and process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    escalated = True
                    os.killpg(process.pid, signal.SIGKILL)
                    process.wait(timeout=2)
        except OSError:
            if process is not None:
                raise
            spawn_failed = True
        phase = "settled"
        if process is not None:
            code = process.returncode
            raw = {"pid": process.pid, "code": code if code is not None and code >= 0 else None,
                   "signal": signal.Signals(-code).name if code is not None and code < 0 else None}
            empty = group_empty(process.pid)
        if marker.exists():
            mfd = os.open(marker, os.O_RDONLY | os.O_NOFOLLOW)
            try:
                ms = os.fstat(mfd)
                if not stat.S_ISREG(ms.st_mode) or ms.st_uid != os.getuid() or ms.st_nlink != 1 or ms.st_size > 65536:
                    raise Refusal()
                lines = os.read(mfd, 65537).decode().splitlines()
                if sum(len(line) + 1 for line in lines) > 65536:
                    raise Refusal()
                unavailable = lines.count("unavailable")
                unexpected = sum(line != "unavailable" for line in lines)
            finally:
                os.close(mfd)
        if spawn_failed or not empty or unexpected or raw is None:
            result = 125
        elif timed_out:
            result = 124
        elif stopped or escalated or raw["code"] is None:
            result = 125
        else:
            result = raw["code"]
        return result, {"schema": "aviation/missions-backend-test@1", "child": raw,
                        "timedOut": timed_out, "stopRequested": stopped,
                        "escalationRequested": escalated, "spawnFailed": spawn_failed,
                        "groupEmpty": empty, "bootstrapUnavailableCalls": unavailable,
                        "unexpectedBootstrapCalls": unexpected, "exitCode": result}
    finally:
        phase = "cleanup"
        if process is not None and process.returncode is None:
            # A setup/reporting exception must not leave the known unreaped root.
            try:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=2)
            except ProcessLookupError:
                process.wait(timeout=2)
            empty = group_empty(process.pid)
        try:
            current = root.lstat()
            if empty and (current.st_dev, current.st_ino, current.st_uid) == (identity.st_dev, identity.st_ino, identity.st_uid) and stat.S_ISDIR(current.st_mode):
                shutil.rmtree(root)
                removed = not root.exists()
        finally:
            os.close(fd)
            for sig, handler in previous.items():
                signal.signal(sig, handler)
        if not removed:
            print(json.dumps({"schema": "aviation/missions-backend-test@1",
                              "child": raw, "exitCode": 125,
                              "timedOut": timed_out, "stopRequested": stopped,
                              "escalationRequested": escalated, "spawnFailed": spawn_failed,
                              "bootstrapUnavailableCalls": unavailable,
                              "unexpectedBootstrapCalls": unexpected,
                              "groupEmpty": empty, "scratchRemoved": False,
                              "scratchToken": root.name}), flush=True)
            raise Refusal()

def main():
    parser = Parser()
    parser.add_argument("--repository", required=True, type=Path)
    parser.add_argument("--deadline-seconds", type=int, default=590)
    parser.add_argument("--scratch-parent", type=Path, default=Path(tempfile.gettempdir()))
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    code, record = execute(command, args.repository, args.deadline_seconds, args.scratch_parent)
    record["scratchRemoved"] = True
    print(json.dumps(record), flush=True)
    return code

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print("Isolated Missions backend test refused", file=sys.stderr)
        raise SystemExit(125)
