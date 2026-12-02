# Local credential service

This is the common SDK's same-machine credential and JSON KVS service. The
normative [contract](../../../../../../docs/architecture/credential-service.md)
defines local transport, private builds, authenticated check-in, namespace access,
encrypted storage and migration behavior. Existing website user authorization is
separate: no browser bundle receives a service identity.

## Identity and transport

A build authority supplies a 32-byte random seed as 64 lowercase hex digits in an
owner-only file outside the source checkout. `build.py` uses a private Go overlay
and disposable private compiler cache. The server embeds that seed; each compiled
SDK helper embeds only its derived service key. Ordinary source/CI builds contain
no deployment identity and fail closed. Binaries containing identities are private
deployment artifacts; never publish them to GHCR, npm or public build archives.
Someone able to read a binary can extract its identity. Root and build/deploy
authority are trusted; ordinary service helpers cannot derive another identity.

The server binds `127.0.0.1:18778`; wildcard, hostnames and remote IPs are rejected.
A protected `/run/aviation-credentials/store.sock` provides Docker access through a
read-only directory mount. Containers get only their own helper directory plus
the socket, with distinct client groups. The server binary, build seed and state
are private to the operator/store account. No public port, launcher, gateway or
MCP endpoint is registered.

Each operation authenticates and encrypts its request and response. An automatic
check-in binds data requests to the current server instance, invalidating captured
requests after restart. Freshness/nonces, exact CAS revisions, no redirects/proxy/
retries, 3-second total deadlines and bounded I/O prevent replay and ambiguous
write retries. An application can explicitly read again after a failed operation;
never blindly replay a write. Long-lived native Go clients explicitly CheckIn
after server restart. Helpers do that automatically for each invocation.

## SDK bindings

Node backend:

```ts
import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
const credentials = new CredentialStoreClient({ expectedService: 'weather-briefing' });
const key = credentials.getSecret('OPENWEATHERMAP_API_KEY');
const record = credentials.get('settings');
credentials.put('settings', { units: 'metric' }, record.revision);
```

Python backend: `from aviation.credentials import CredentialStoreClient`; use
`check_in()`, `get_secret(key)`, `get(key)`, `put(key, value, expected_revision)`,
`delete(key, expected_revision)` and `keys()`.

Native Go: import `aviation/packages/shared-sdk/credentials`; `NewClient` uses the
build identity, with `CheckIn`, `Get`, `Put`, `Delete` and `Do` methods. An existing
Go service may be compiled with the same private identity overlay instead of
spawning a helper. `NewAuthenticatedClient` is an explicit-key native integration
and test constructor; it has no built-in key or unsafe default.

Clojure: `aviation.credentials/request-json` sends bounded JSON through the helper
and returns JSON for the application's existing JSON parser. `check-in` and
`get-record` are convenience functions. The helper performs all cryptography.

The common helper accepts one JSON request on stdin and emits the versioned
`aviation/credential-response@1` envelope. Values never enter argv. Only the
operator's private credential-admin helper may specify another namespace.

## Deploy

From a clean committed checkout with normal SSH/sudo deployment authority:

```sh
python3 deploy/credentials.py --ssh-host do-host1 \
  --output "$HOME/.local/state/aviation/private-credential-build"
python3 deploy/deploy.py deploy --ssh-host do-host1
```

The output must not exist, and its parent must exist. It is mode 0700 and contains
private executables. Provisioning preserves an existing root-owned build seed at
`/etc/aviation/credentials/build-seed` or creates one with the OS CSPRNG. The script
captures it over SSH into private temporary input, builds for linux/amd64, installs
verified artifact hashes and a dedicated unprivileged systemd service, imports
recognized existing credential settings without overwriting central values, and
publishes non-secret enrollment metadata. Original files/configuration are retained.
The daemon uses the socket group as its primary group because systemd reapplies
runtime-directory ownership for each command. Its private binary uses a separate
supplementary group; state remains owner-only. Installation checks authenticated
IPC after dropping root privileges to an ordinary client identity. The runtime
directory persists across stops/restarts so container directory mounts continue
to see a newly created socket; only the socket file is replaced.
Normal per-application deployment mounts the right helper/socket. The native
analyzer receives an equivalent unit drop-in. Deployment health/browser/E2E gates
still apply to every application; clients are not added to public image layers.

For another deployment layout, run build.py directly with `--secret-file`,
`--output`, `--platform` and the desired services. `--allow-dirty` is for isolated
qualification only: the production installer rejects development bundles.

## Storage and recovery

The store owns `/var/lib/aviation-credentials/state` (0700), with an independent
random `master.key`, encrypted `store.enc`, and single-writer lock (all 0600).
Backups containing both the encryption key and database are secret backups and
must receive the same protection. Missing/corrupt ciphertext or key fails closed;
startup never silently replaces established state. Writes use atomic replacement
and fsync; no default encryption password is accepted. Limits are 16 KiB per JSON
value, 8 MiB state, 512 records per namespace and 4096 total, including tombstones.
Authenticated nonce caches are bounded (512 per identity/8192 total for 61 seconds);
capacity exhaustion returns an explicit error, without retry or weakening replay.

Only enrolled services activate remote lookup. Shared keystore loaders consult
the central service first. Never-managed keys may still use legacy configuration
while migrating. A versioned tombstone revokes that fallback; unavailable/invalid/
unauthenticated central access never falls back. Logical configuration service IDs
become `<logical-service>.<key>` within the authenticated app's namespace. Existing
application caching of a previously read provider value may require restarting
that consumer after changing it; this API cannot erase copies a consumer holds.

For build-seed rotation, rebuild a complete generation using the new private seed,
install server and all per-service helpers together, and verify check-in for every
consumer. The state encryption key/data stay unchanged. Preserve the previous
private generation for rollback. Re-enrollment is an explicit operator action;
never import legacy values over existing central values or tombstones. Remove a
service from the protected server allowlist and restart to revoke its identity.

## Qualification

`go test -race ./packages/shared-sdk/credentials` covers state, filesystem,
transport, replay, restart, concurrency and namespace controls. After building the
Node SDK/keystore, run `python3 packages/shared-sdk/credentials/integration.py
--docker --clojure` for real private builds, Node/Python/Clojure/native client access,
network-isolated container/socket access, tombstones and fail-closed outage. It
creates fresh private fixture identities, removes its build cache/fixtures and
owned scratch image, and makes no external provider or aircraft requests.


### CI public dependency reuse

The SDK JVM and credential jobs share a dependency cache keyed by runner platform,
the committed Clojure project and workflow tool setup. Only the public Maven
repository is selected; negative download markers are excluded. JDK caching is
explicitly disabled and PRs restore read-only. Maven publishing settings, private
identity builds, compiler caches, credential state and probe outputs are not cache
inputs. Main may save successful dependency caches.

Both jobs resolve the pinned project before testing and run `lein -o deps` to
prove offline reuse. Actual JVM policy/broker and private credential tests still
run; no retry loop or relaxed setup/probe deadline is introduced. A cold miss may
still encounter upstream rate limits. Hosted cache-hit output is evidence of
restoration, not provider or native Component acceptance.
