---
name: Gateway request body framing
summary: Preserve application request bytes across existing HTTP and MCP forwarding.
kind: behavioral-contract
---
# Gateway request body framing

The Meta App gateway owns HTTP request framing at its private upstream boundary.
Existing v1 namespaces, request tools, service authorization, cookies, body limits,
timeouts and public exposure remain authoritative. This contract adds no API.

## Requirements

### Requirement: Preserve exact request body framing

The gateway SHALL forward supplied string and binary request bodies with their exact byte length,
including DELETE, empty bodies and multibyte UTF-8. Recompute length after an
adapter replaces a buffered body; never retain a stale length under another header
case. Unknown-length request streams use chunked upstream framing when they carry
an incoming framed body or an adapter supplies a stream. Do not buffer whole HTTP
streams to compute length. Unframed empty GET/HEAD requests remain unframed.
Hop-by-hop incoming transfer encoding is stripped and outgoing framing is derived
locally. Never emit both content length and chunked encoding. Preserve aborts,
deadlines, downstream authorization and response behavior. The application owns
whether a body is allowed: forwarding must not silently erase a rejected payload.

#### Scenario: Buffered DELETE bytes
- **WHEN** an actual MCP client sends UTF-8 or binary DELETE bytes through the existing request tool
- **THEN** a synthetic upstream receives identical bytes with exact length.
#### Scenario: Streamed DELETE bytes
- **WHEN** direct and gateway HTTP clients send chunked DELETE streams
- **THEN** the synthetic upstream receives identical bytes.
#### Scenario: Adapter replacements
- **WHEN** an adapter replaces a body with a buffer or stream and stale mixed-case length headers
- **THEN** locally derived framing preserves replacement bytes without duplicate framing.
#### Scenario: Empty reads
- **WHEN** HTTP clients send unframed empty GET/HEAD requests
- **THEN** the upstream sees no invented body framing.

## Qualification boundary

Tests bind ephemeral loopback synthetic upstreams and MCP servers only. They do
not read accounts, application data or provider credentials, initiate polling, or
claim deployment acceptance. Browser, native packaging and exact deployed revision
qualification remain independent gates. Retain failed preimages and normal cleanup.
