"""Fault-inject tool boundaries around the actual Missions Docker RUN program."""
from collections import Counter
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

DOCKERFILE = Path(__file__).resolve().parents[1] / "apps/aviation-missions-app/Dockerfile"


class MissionsBuildToolTests(unittest.TestCase):
    def run_installer(self, mode):
        text = DOCKERFILE.read_text()
        block = text.split("# Install Leiningen", 1)[1].split("# Install clj-kondo", 1)[0]
        script = block.split("\nRUN ", 1)[1].strip().replace("\\\n", "")
        shell = shutil.which("sh")
        self.assertIsNotNone(shell)
        with tempfile.TemporaryDirectory(prefix="aviation-tool-install-") as temporary:
            root = Path(temporary)
            binary = root / "bin"
            binary.mkdir()
            log = root / "calls"
            tool = "#!" + sys.executable + "\n" + r'''import os, sys
from pathlib import Path
name = Path(sys.argv[0]).name
log = Path(os.environ["AVIATION_FAULT_LOG"])
previous = log.read_text().splitlines() if log.exists() else []
count = previous.count(name) + 1
with log.open("a") as output: output.write(name + "\n")
mode = os.environ["AVIATION_FAULT_MODE"]
if name == "curl":
    sys.exit(1 if mode == "download-failure" or (mode == "transient" and count == 1) else 0)
if name == "chmod": sys.exit(1 if mode == "permission-failure" else 0)
if name == "lein":
    assert sys.argv[1:] == ["version"] and os.environ.get("LEIN_ROOT") == "1"
    if mode == "checksum-failure" or (mode == "transient" and count == 1):
        print("synthetic checksum verification rejected", file=sys.stderr)
        sys.exit(1)
    sys.exit(0)
if name == "sleep": sys.exit(0)
raise AssertionError("unexpected tool boundary")
'''
            for name in ("curl", "chmod", "lein", "sleep"):
                path = binary / name
                path.write_text(tool)
                path.chmod(0o700)
            result = subprocess.run([shell, "-c", script], capture_output=True, text=True, timeout=10,
                                    env={"PATH": str(binary), "AVIATION_FAULT_LOG": str(log),
                                         "AVIATION_FAULT_MODE": mode})
            return result.returncode, Counter(log.read_text().splitlines())

    def test_first_verified_attempt_succeeds(self):
        code, calls = self.run_installer("success")
        self.assertEqual(code, 0)
        self.assertEqual(calls, Counter(curl=1, chmod=1, lein=1))

    def test_transient_download_and_verification_failures_recover(self):
        code, calls = self.run_installer("transient")
        self.assertEqual(code, 0)
        self.assertEqual(calls, Counter(curl=3, chmod=2, lein=2, sleep=2))

    def test_exhausted_downloads_fail(self):
        code, calls = self.run_installer("download-failure")
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, Counter(curl=3, sleep=2))

    def test_exhausted_permissions_fail(self):
        code, calls = self.run_installer("permission-failure")
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, Counter(curl=3, chmod=3, sleep=2))

    def test_exhausted_checksum_verification_fails(self):
        code, calls = self.run_installer("checksum-failure")
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, Counter(curl=3, chmod=3, lein=3, sleep=2))


if __name__ == "__main__":
    unittest.main()
