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
