---
name: pilot-rides-api
summary: Standalone Pilot Ride Requests discovery and capability authorization
kind: api
---
# Pilot Ride Requests API

### Requirement: Pilot Ride Requests has a standalone private API boundary

Pilot Ride Requests owns the direct same-origin browser service and its
[OpenAPI contract](../implementation/apps/pilot-rides/openapi.json). The retained
server publishes that contract at `GET /api/openapi.json` on the
operator-managed standalone origin. The process listens on all container
interfaces. Operators control host port exposure. The private boundary has no
Meta App HTTP or MCP namespace and no public deployment binding.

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
