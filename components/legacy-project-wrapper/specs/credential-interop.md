---
name: Credential interoperability qualification
summary: Explicit dependency setup, owned probe processes and safe failure evidence.
kind: qualification
---
# Credential interoperability qualification

### Requirement: Keep credential interop setup and timeout evidence explicit

Private credential qualification SHALL separate bounded dependency setup from
its existing timed Clojure binding probes, give those probes stdin EOF and an
owned process group, and retain
fixed safe timeout phase evidence as defined by the
[credential service contract](../../../docs/architecture/credential-service.md#credential-interop-qualification-ownership).

#### Scenario: A standalone Clojure probe exceeds its existing deadline

- **WHEN** the private test process times out
- **THEN** qualification fails with fixed phase, output lengths and reply-observation metadata
- **AND** it emits no child output/exception values and performs no retry
- **AND** normal private qualification cleanup remains owned

### Requirement: Resolve pinned Clojure dependencies through official Central

The retained Clojure SDK project SHALL select Maven's official HTTPS Central
endpoint `https://repo.maven.apache.org/maven2/` for its named central repository,
with snapshots disabled and checksum failures refused. Preserve exact dependency
versions and inherited Clojars; do not alter operator-global repository settings.
Existing bounded setup, probe/cleanup deadlines and stdin EOF remain mandatory.
Endpoint selection does not guarantee availability or eliminate all rate limits;
resolution failures remain visible and SHALL NOT trigger an unbounded retry loop.

#### Scenario: A clean worker resolves the pinned interop dependencies

- **WHEN** dependency setup runs with a disposable home and empty local repository
- **THEN** the effective named central repository uses the declared HTTPS endpoint
- **AND** exact release dependencies resolve with checksum failures refused
- **AND** the existing cross-language credential qualification remains required


### Requirement: Reuse public dependency artifacts without caching private qualification

Both SDK Java jobs SHALL restore the same OS/architecture/pinned-project/tool-setup
keyed public Maven dependency cache. Cache scope SHALL be the Maven repository,
excluding negative `*.lastUpdated` download markers; settings/authentication,
private identities/compiler caches, service state and probe outputs SHALL remain
outside it. Additional JDK caching SHALL remain disabled. Pull requests SHALL
consume caches read-only; protected main may save successful dependency caches.

Resolve dependencies in a bounded setup phase before actual JVM/credential tests,
then prove offline dependency reuse. Preserve official origins, exact versions,
checksum refusal, the existing credential setup/probe/cleanup deadlines and stdin
EOF. Do not add an automatic retry loop or treat a cache hit as qualification.
Cold misses can still fail; cache reuse reduces repeated downloads rather than
guaranteeing upstream availability.

#### Scenario: A later SDK run restores its public dependency cache

- **WHEN** the pinned project and Java setup inputs match a successful main cache
- **THEN** both Java jobs use the same dependency key and report actual cache status
- **AND** resolved pinned dependencies are usable offline before actual tests
- **AND** private credential qualification still executes with fresh isolated state
- **AND** failed dependency resolution remains a visible failure without test retries

### Requirement: Admit JVM credential resolve replies at the SDK boundary

The private JVM credential binding SHALL validate decoded resolve replies against
the expected credential service, the requested keys and the credential response
schema. An unmanaged reply has revision zero, is not found and has neither
a selected key nor a value. A managed reply has a safe positive integer revision
and selects a requested key. The presence of a value SHALL agree with the found
flag. Invalid replies fail with a fixed diagnostic. The existing raw client
functions continue to return bounded JSON. Each caller owns value types and any
legacy fallback. This helper has no network or gateway exposure.

#### Scenario: Missions consumes a managed tombstone

- **WHEN** a resolve reply for Missions selects the requested field at a positive
  revision and reports the field absent
- **THEN** SDK validation admits the tombstone
- **AND** Missions treats that field as absent without using a legacy value
