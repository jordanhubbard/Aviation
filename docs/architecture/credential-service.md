# Local credential service (#664)

The common SDK SHALL provide a same-machine authenticated KVS. The service SHALL
bind literal loopback TCP only (default 127.0.0.1:18778), reject non-loopback peers,
Origin/forwarding headers and unexpected HTTP hosts, and have no public gateway,
launcher entry or Docker published port. A protected Unix socket provides local
Docker access; Docker bridge addresses SHALL NOT become TCP listener addresses.

Build/deploy authority supplies a random 32-byte seed in an owner-only file
outside source. An isolated build overlays private identity source and compiler
cache, then removes them. No secret SHALL appear in linker arguments, environment
variables, build logs, public artifacts or tracked files. Unprovisioned builds
SHALL fail closed. The server embeds the seed; each service client embeds only
HMAC-SHA256(seed, "aviation-credentials/identity/v1\n" + service). Interpreted
services invoke a compiled per-service SDK helper through bounded stdin/stdout.
A binary reader can recover its embedded identity; root/build/deploy authority
remain trusted. Rotation rebuilds and switches server/client artifacts together;
the independent state-encryption key and existing data SHALL be preserved.

The HTTP protocol is POST /v1/kv, application/octet-stream encrypted JSON, maximum 65536 request bytes, with
X-Aviation-Service, X-Aviation-Time (integer Unix seconds), X-Aviation-Nonce
(16 random bytes as lowercase hex), and X-Aviation-Signature (HMAC-SHA256 hex).
Wire bodies SHALL use AES-256-GCM with the transport key HMAC-SHA256(serviceKey, "aviation-credentials/transport/v1"). Each body is a random 12-byte nonce followed by sealed JSON. Request AAD is newline-joined request, service, time, requestNonce; response AAD is newline-joined response, requestNonce, HTTP status. A fake local listener must never receive plaintext credentials.

The request MAC input is newline-joined: aviation-credentials/request/v1, POST,
/v1/kv, service, time, nonce, SHA256(body) hex. Server responses to authenticated
requests SHALL be signed over newline-joined aviation-credentials/response/v1,
nonce, decimal HTTP status, SHA256(body) hex. Clients SHALL verify the response
before returning any data. Clock skew is at most 30 seconds; a bounded nonce cache
rejects replay for 61 seconds. Comparison SHALL be constant-time. Clients SHALL
use bounded responses, three-second deadlines, no HTTP proxy, redirects or retries.

An authenticated check-in SHALL return a fresh random server-instance identifier. Every data request SHALL bind that identifier inside its encrypted body; restart SHALL invalidate captured requests even though the in-memory nonce table was lost. SDK helpers check in automatically before a data operation. Native long-lived clients explicitly check in again after service restart, without replaying writes.

Operations: check-in, get, put, delete, keys. A service operates only in its own
namespace; only the credential-admin build may name another namespace. get returns
found/value/revision; put/delete require an exact expectedRevision (0 creates).
Deletes retain versioned tombstones to prevent ABA and resurrection through legacy
fallback. Values SHALL be JSON of at most 16384 bytes. State SHALL remain bounded,
be encrypted with AES-256-GCM using a separate private random key, and be committed
by atomic replacement plus file/directory fsync under a single-instance lock.
The state directory SHALL be private (0700); key, lock and encrypted state SHALL
be owner-only regular files, with symlinks/hardlinks and unsafe ownership rejected.
Corrupt state SHALL fail startup without rewriting it or generating a replacement
key. Loss of a key is an explicit operator recovery, never an empty-store fallback.

SDK adapters SHALL keep process input/output bounded and never put values in
process arguments. Existing loaders may use legacy configuration for never-stored
keys during migration, but SHALL NOT fall back after a central tombstone, failed
authentication, unavailable service or invalid response. Browser bundles SHALL NOT
include the SDK service identity; this mechanism authenticates backend services,
not website users. Flight Tracker SHALL load its provider key and caller bearer
from the service when enrolled, retaining original files/configuration as recovery
copies. Existing privacy, suppression, lookup and caller-access requirements remain.

Qualification SHALL use private synthetic build seeds and real loopback/socket,
process and Docker boundaries. It SHALL cover remote/wildcard binding rejection,
wrong identity, replay, clock skew, tampering, response substitution, namespace
isolation, CAS concurrency, encrypted persistence/restart and fail-closed recovery.
Deployment SHALL prove every declared service can authenticate, real credentials
stay private, and the public/bridge interfaces cannot connect to the store.


## Credential interop qualification ownership

CI resolves the pinned Clojure project's dependencies in a separate bounded setup
step before timed interop, so package-manager failures remain visible. Both
standalone Clojure probes receive explicit stdin EOF, retain their ninety-second
deadline and existing real binding assertions, and do not retry. Each launcher
and its inherited descendants belong to a private POSIX process session. Stop
that owned group on completion/failure, with at most five seconds for cleanup
after the work deadline; no running descendant may escape a timeout. A probe timeout
reports only its fixed phase, captured-output lengths and whether an expected
service JSON envelope was observed. It never echoes child stdout/stderr or the
exception's command/value diagnostics. Failure still aborts qualification and
runs the existing private server/container cleanup. Controlled timeout fixtures
must prove diagnostic containment and preserved deadline/input ownership.
These are test-process rules; normal service credentials, SDK protocol and
provider/runtime behavior remain unchanged.
