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
