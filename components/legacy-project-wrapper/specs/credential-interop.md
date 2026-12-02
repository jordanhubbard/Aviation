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
