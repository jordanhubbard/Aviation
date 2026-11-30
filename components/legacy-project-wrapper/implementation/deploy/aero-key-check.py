"""Validate the deployment account's AeroAPI key by metadata only."""
import json
import os
import pwd
import re
import stat
import sys
from pathlib import Path


def discover(uid):
    home = pwd.getpwuid(uid).pw_dir
    if not re.fullmatch(r"/(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+", home) or str(Path(home).resolve()) != home:
        raise ValueError("Unsafe account home")
    config = Path(home) / ".config"
    private = config / "aviation"
    try:
        for directory, mode in ((config, None), (private, 0o700)):
            info = directory.lstat()
            actual_mode = stat.S_IMODE(info.st_mode)
            if not stat.S_ISDIR(info.st_mode) or info.st_uid != uid:
                raise ValueError("Unsafe configuration directory")
            if (mode is None and actual_mode & 0o022) or (mode is not None and actual_mode != mode):
                raise ValueError("Unsafe permissions")
        info = (private / "aero_key.txt").lstat()
    except FileNotFoundError:
        return {"home": home, "uid": uid, "present": False}
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_nlink != 1
            or stat.S_IMODE(info.st_mode) != 0o600):
        raise ValueError("Unsafe key file")
    return {"home": home, "uid": uid, "present": True}


if __name__ == "__main__":
    try:
        if len(sys.argv) == 1:
            print(json.dumps(discover(os.geteuid())))
        elif len(sys.argv) == 3:
            state = discover(int(sys.argv[2]))
            if state["home"] != sys.argv[1] or not state["present"]:
                raise ValueError("Credential location changed")
        else:
            raise ValueError("Invalid invocation")
    except (KeyError, OSError, ValueError):
        sys.exit("AeroAPI key path or permissions are invalid for the deployment account.")
