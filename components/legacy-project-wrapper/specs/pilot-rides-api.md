---
name: pilot-rides-api
summary: Standalone Pilot Ride Requests discovery and capability authorization
kind: api
---
# Pilot Ride Requests API

### Requirement: Pilot Ride Requests is a gateway-registered public API

Pilot Ride Requests owns the direct same-origin browser service and its
[OpenAPI contract](../implementation/apps/pilot-rides/openapi.json). The retained
server publishes that contract at `GET /api/openapi.json`. The service is deployed
as `pilot-rides` and registered in the Meta App gateway as namespace `rides`:
HTTP `/api/v1/rides`, MCP tools `v1.rides.request` and `v1.rides.describe`, and MCP
resource `aviation://v1/rides/openapi`. The gateway publishes the same document the
service serves and forwards caller Bearer capabilities unchanged. The process
listens on all container interfaces; public ingress is owned by the deployment
manifest.

The service SHALL limit JSON bodies to 16 KiB and recognized write attempts to
30 per peer address over one minute, subject to the process-local budget.
Public request projections include the requester's name and supplied notes.
The management capability grants contact access only for its request. The
volunteer capability grants access only to its offer and reveals requester
contact only after that offer is accepted. Tokens are issued on creation and
the service persists only their digests. The service sends
`Cache-Control: no-store` on discovery and API responses.

#### Scenario: A direct client discovers the service in an isolated fixture

- **WHEN** a client reads `GET /api/openapi.json` on the owned listener
- **THEN** the contract describes both bearer capabilities and the bounded direct operations

### Requirement: Read projections use committed ride state

The service SHALL apply mutations serially and recheck resource state before
committing. In file-backed mode, the atomic file replacement SHALL succeed
before responses or views expose the new state. Storage errors SHALL use the
existing internal-error response, retain the previous record state, and allow
later writes to proceed once storage becomes usable.

#### Scenario: Storage fails while accepting a volunteer's offer

- **WHEN** a requester authorizes acceptance but storage cannot commit the change
- **THEN** the original ride and offer states remain visible
- **AND** the volunteer capability cannot expose requester contact
- **AND** a later valid retry can commit and disclose contact after storage recovers
