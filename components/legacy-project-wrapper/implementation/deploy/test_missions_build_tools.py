"""Fault-inject boundaries around the actual pinned Missions Docker RUN program."""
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
        block = text.split("# Install pinned, verified Leiningen", 1)[1].split("# Install clj-kondo", 1)[0]
        self.assertIn("ENV LEIN_HOME=/opt/lein", block)
        script = block.split("\nRUN ", 1)[1].strip().replace("\\\n", "")
        shell = shutil.which("sh")
        self.assertIsNotNone(shell)
        with tempfile.TemporaryDirectory(prefix="aviation-tool-install-") as temporary:
            root = Path(temporary)
            binary = root / "bin"
            binary.mkdir()
            log = root / "calls"
            tool = "#!" + sys.executable + "\n" + r'''import os, re, sys
from pathlib import Path
name = Path(sys.argv[0]).name
log = Path(os.environ["AVIATION_FAULT_LOG"])
previous = log.read_text().splitlines() if log.exists() else []
count = previous.count(name) + 1
with log.open("a") as output: output.write(name + "\n")
mode = os.environ["AVIATION_FAULT_MODE"]
if name == "curl":
    destination = sys.argv[sys.argv.index("-o") + 1]
    failed = mode == "download-failure" or (mode == "transient" and count == 1)
    failed = failed or (mode == "jar-download-failure" and destination.endswith(".jar"))
    sys.exit(1 if failed else 0)
if name == "sha256sum":
    assert sys.argv[1:] == ["-c", "-"]
    digest, target = sys.stdin.read().split()
    assert re.fullmatch("[0-9a-f]{64}", digest)
    assert target in ("/tmp/aviation-lein-launcher", "/tmp/aviation-lein.jar")
    failed = mode == "transient" and count == 1
    failed = failed or (mode == "launcher-checksum-failure" and target.endswith("launcher"))
    failed = failed or (mode == "jar-checksum-failure" and target.endswith(".jar"))
    sys.exit(1 if failed else 0)
if name == "chmod": sys.exit(1 if mode == "permission-failure" else 0)
if name == "lein":
    assert sys.argv[1:] == ["version"] and os.environ.get("LEIN_ROOT") == "1"
    assert os.environ.get("LEIN_HOME") == "/opt/lein"
    sys.exit(1 if mode == "version-failure" else 0)
if name in ("mkdir", "cp", "rm", "sleep"): sys.exit(0)
raise AssertionError("unexpected tool boundary")
'''
            for name in ("curl", "sha256sum", "cp", "chmod", "lein", "sleep", "mkdir", "rm"):
                path = binary / name
                path.write_text(tool)
                path.chmod(0o700)
            result = subprocess.run([shell, "-c", script], capture_output=True, text=True, timeout=10,
                                    env={"PATH": str(binary), "LEIN_HOME": "/opt/lein",
                                         "AVIATION_FAULT_LOG": str(log), "AVIATION_FAULT_MODE": mode})
            return result.returncode, Counter(log.read_text().splitlines())

    def assert_install(self, mode, succeeds, **expected):
        code, calls = self.run_installer(mode)
        self.assertEqual(code == 0, succeeds)
        self.assertEqual(calls, Counter(mkdir=1, **expected))

    def test_first_verified_attempt_succeeds(self):
        self.assert_install("success", True, curl=2, sha256sum=2, cp=2, chmod=2, lein=1, rm=1)

    def test_transient_download_and_verification_failures_recover(self):
        self.assert_install("transient", True, curl=4, sha256sum=3, cp=2, chmod=2, lein=1, rm=1, sleep=2)

    def test_exhausted_downloads_fail(self):
        self.assert_install("download-failure", False, curl=3, sleep=2)

    def test_exhausted_jar_downloads_fail_before_installation(self):
        self.assert_install("jar-download-failure", False, curl=6, sha256sum=3, sleep=2)

    def test_exhausted_permissions_fail(self):
        self.assert_install("permission-failure", False, curl=6, sha256sum=6, cp=3, chmod=3, sleep=2)

    def test_launcher_verification_failure_prevents_installation(self):
        self.assert_install("launcher-checksum-failure", False, curl=3, sha256sum=3, sleep=2)

    def test_jar_verification_failure_prevents_installation(self):
        self.assert_install("jar-checksum-failure", False, curl=6, sha256sum=6, sleep=2)

    def test_exhausted_version_verification_fails(self):
        self.assert_install("version-failure", False, curl=6, sha256sum=6, cp=6, chmod=6, lein=3, sleep=2)


if __name__ == "__main__":
    unittest.main()
