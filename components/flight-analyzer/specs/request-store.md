---
name: Analyzer request-owned normal and signed stores
summary: Explicit request authority across real HTTP connection reuse and isolated cleanup.
kind: api
---
# Analyzer request-owned normal and signed stores

Owner: Flight Track Analyzer, issue #703. Existing analysis operations retain their
HTTP/MCP namespace, validation, authorization and public schemas. This contract
owns internal data selection for each operation and the existing private signed
fixture boundary.

### Requirement: Select storage explicitly for the current Request

Every request starts with the application's normal Store selected on its own
Request state. Only a verified signed run may replace that selection with its
isolated Store. Every data-using handler/helper SHALL receive the current Request
explicitly. Store authority SHALL NOT depend on inherited task ContextVars or an
ambient fallback, including under HTTP keepalive, large-body backpressure,
concurrent requests and supported server/runtime implementations.

#### Scenario: An unsigned request follows a large signed request on one socket

- **WHEN** a verified large fixture body is processed on a persistent HTTP connection
- **THEN** subsequent unsigned operations use only the normal Store
- **AND** valid signed requests use only their run-owned Store
- **AND** invalid or foreign authorization retains its declared rejection behavior
- **AND** unsigned reads and writes cannot acquire a prior signed Store

### Requirement: Preserve ownership through cleanup and transport composition

Signed cleanup removes only its owned run state and reports zero residual data.
The normal Store remains usable on reused and fresh connections afterward.
Preserve existing operation/schema, validation and authorization behavior through
direct HTTP, gateway HTTP and MCP; update or qualify their existing discovery
surfaces as applicable without publishing a private credential interface.

#### Scenario: A signed run is deleted before an unsigned operation

- **WHEN** signed cleanup completes and its residual status is zero
- **THEN** unsigned operations remain bound to normal storage and do not reference the deleted Store
- **AND** normal/signed ownership and errors agree across applicable transports
- **AND** public operation and authorization schemas retain their declared contract

### Requirement: Qualify actual transport and own all fixture resources

Retain the actual preceding-source same-socket failure and independent fresh-socket
control. Exercise the real managed app/server with generated data and signed SDK
fixtures; record runtime/protocol identities, large-body and socket observations.
Use a private data root, allowlisted environment, disabled provider work, SDK
foreground deadlines and bounded leases. Register cleanup before seeding; verify
zero residuals while the app is alive, then settle its observed owned processes.
TestClient/module checks alone cannot admit this real-transport regression.

#### Scenario: A private transport fixture succeeds or fails

- **WHEN** the fixture runs actual request, read/write refusal and cleanup controls
- **THEN** source, runtime, transport and owned-process evidence remain bound
- **AND** only generated fixture data may be seeded or removed
- **AND** normal credentials, provider accounts and service data are outside the fixture
- **AND** native Component/platform/owner acceptance retains its separate gates
