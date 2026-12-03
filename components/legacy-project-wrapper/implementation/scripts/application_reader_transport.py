"""Owned bounded transport for checksum-bound static reader artifacts.

Callers own the exact URL/size/hash lock. No redirects, ambient proxies or target
source execution. The deadline is per artifact and is a requested process bound,
not a hard kernel or arbitrary descendant guarantee.
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

MAX_BYTES = 8 * 1024 * 1024
TOTAL_SECONDS = 30


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        return None


def _read_artifact(url, limit):
    # An explicit empty mapping disables proxy discovery from environment/system.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(url, timeout=20) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError('transport')
        data = response.read(limit + 1)
    if len(data) != limit:
        raise ValueError('transport')
    return data


def fetch_artifact(url, limit, *, total_timeout=TOTAL_SECONDS):
    if (not isinstance(url, str) or len(url) > 4096 or type(limit) is not int
            or not 0 < limit <= MAX_BYTES or not 0 < total_timeout <= TOTAL_SECONDS):
        raise ValueError('transport')
    wire = json.dumps({'url': url, 'limit': limit}).encode('utf-8')
    try:
        result = subprocess.run(
            [sys.executable, '-I', '-S', '-B', str(Path(__file__).resolve())],
            input=wire, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=total_timeout, env={'PATH': '/usr/bin:/bin'}, check=False)
    except (OSError, subprocess.TimeoutExpired):
        # subprocess.run kills and waits for its owned direct child on timeout.
        raise ValueError('transport') from None
    if result.returncode != 0 or result.stderr or len(result.stdout) != limit:
        raise ValueError('transport')
    return result.stdout


def main():
    try:
        raw = sys.stdin.buffer.read(8193)
        if len(raw) > 8192:
            raise ValueError('transport')
        data = json.loads(raw)
        if (set(data) != {'url', 'limit'} or not isinstance(data['url'], str)
                or len(data['url']) > 4096 or type(data['limit']) is not int
                or not 0 < data['limit'] <= MAX_BYTES):
            raise ValueError('transport')
        payload = _read_artifact(data['url'], data['limit'])
        # No partial/unverified response is emitted by this worker.
        sys.stdout.buffer.write(payload)
        return 0
    except Exception:
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
