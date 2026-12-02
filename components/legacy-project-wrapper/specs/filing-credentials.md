---
name: Flight Service private bearer authority
summary: Current service-scoped private request authentication without provider effects.
kind: api
---
# Flight Service private bearer authority

### Requirement: Resolve current private bearer authority before request effects

The mounted Planner Flight Service guard SHALL use current common public Python
credential resolution under literal `flight-planner` identity before request
body/dependency/storage/provider operations, as specified by the
[credential contract](../../../docs/architecture/credential-authority.md#planner-private-flight-service-request-authority).
Managed rotation, absence and errors SHALL fence stale environment values;
never-managed compatibility, fixed private errors and minimum token length
remain. Public capabilities SHALL expose only current redacted readiness.
Blocking credential IPC SHALL run off the async request event loop under its
existing client deadlines. Existing provider, confirmation and operation-receipt
behavior SHALL remain.

#### Scenario: A token is rotated or revoked while the service remains running

- **WHEN** a new private request uses a prior token after current authority changes
- **THEN** the current token alone may authenticate, and revocation/errors refuse before request effects
- **AND** no existing operation is cancelled, replayed or reinterpreted

#### Scenario: A caller reads configuration readiness

- **WHEN** capabilities are requested without a bearer
- **THEN** current configured/absent status is redacted and authority failures are fixed unavailable errors
- **AND** readiness performs no provider operation
