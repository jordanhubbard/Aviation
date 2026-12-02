---
name: Analyzer optional LLM credential authority
summary: Current provider authority, isolated-run refusal and analysis discovery.
kind: api
---
# Analyzer optional LLM credential authority

### Requirement: Optional LLM operations honor current credential authority

Analyzer SHALL use the packaged common Python credential SDK with literal
`flight-track-analyzer` identity for enrolled LLM credential reads. Explicit
`KMLAB_LLM_DISABLE=1` SHALL disable optional LLM work before credential access.
A configured `KMLAB_LLM_BASE_URL` SHALL retain OpenAI-compatible provider precedence;
otherwise the service SHALL resolve `ANTHROPIC_API_KEY`. The distinct
`KMLAB_LLM_API_KEY` and `ANTHROPIC_API_KEY` SHALL NOT become aliases or automatic
failover choices. Endpoint/model environment settings remain nonsecret deployment
configuration, not request-selected routing or authentication namespaces.

Each admitted operation SHALL resolve the selected key afresh. A managed string
value SHALL supersede legacy environment credentials. A managed provider key SHALL
contain 1 to 16,384 ASCII characters in the visible range 0x21 through 0x7e; empty,
whitespace/control/non-ASCII and non-string values SHALL refuse. Managed
absence/tombstones, invalid values, wrong compiled identity and unavailable/invalid
central responses SHALL refuse with fixed HTTP 503
`{"error":"LLM credential authority unavailable"}` before analysis-record reads or
provider effects. Never-managed absence may retain the selected provider's legacy
environment value; only that compatibility path may retain an explicitly configured
keyless OpenAI-compatible endpoint. Unenrolled compatibility SHALL remain available;
a present but invalid/empty client enrollment SHALL fail closed. No operation SHALL
catch a central failure and continue with a stale environment credential.

Debrief and ask SHALL capture one provider configuration before reading analyses and
use that same snapshot for the completion and returned model metadata. Completion
SHALL NOT re-resolve or replay midway through the effect. Later operations SHALL
observe current authority; this does not cancel an already admitted provider call.
Capabilities SHALL make no provider request. Existing no-configuration HTTP 404,
numeric digest privacy, explicit-only LLM use and fixed provider HTTP 502 behavior
SHALL remain. No raw coordinates or track timestamps SHALL enter an LLM request.

Verified isolated E2E runs SHALL report optional LLM capability disabled and refuse
LLM effects before normal credential access, analysis-record reads or normal
flight-store access. Existing private run-store metadata/fixture initialization in
the isolation middleware remains permitted; it is not an LLM effect. Isolation
SHALL depend on the verified request run, never header presence or an environment
flag alone; invalid/foreign signatures retain HTTP 403. An isolated run SHALL NOT
borrow the normal service's provider identity. Shared explanation endpoints
retain their separately owned isolation and credential contract.

#### Scenario: Central key rotates while the process remains alive

- **GIVEN** a legacy environment key and an enrolled synthetic service identity
- **WHEN** the selected provider key changes centrally between completions
- **THEN** the next completion uses the new key without restarting
- **AND** each response reports the model captured for its own admitted completion

#### Scenario: Managed refusal cannot become another provider or anonymous access

- **WHEN** the selected key is revoked, blank, invalid or cannot be authenticated/read
- **THEN** capabilities, debrief and ask return fixed 503 with no secret diagnostics
- **AND** no flight-store or provider effect, alternate provider, legacy fallback or replay occurs

#### Scenario: Explicit off and never-managed compatibility remain distinct

- **WHEN** LLM use is explicitly disabled or a verified isolated run invokes an LLM route
- **THEN** no normal credential or provider access occurs
- **AND** capabilities reports disabled and completion routes retain fixed 404
- **WHEN** a selected key is genuinely never managed
- **THEN** existing legacy configuration and explicit keyless-endpoint behavior remain available

### Requirement: Analyzer operation changes remain discoverable

Analyzer SHALL retain the existing `analysis` gateway namespace and register its
`/api/openapi.json` document in the manifest-driven HTTP/MCP discovery contract.
Capabilities, debrief and ask SHALL document their response/error behavior,
including the new fixed 503 authority refusal. Direct HTTP, gateway HTTP and MCP
request/response behavior SHALL agree without exposing the private credential store.
Qualification SHALL use synthetic upstreams, private fixture identities and disposable
analysis state, with no real credential provisioning, account data or provider calls.
Retained-source delivery does not admit native component generation or a real provider.

#### Scenario: A client discovers and invokes current refusal behavior

- **WHEN** a client reads the catalog, service schema, MCP resource or describe tool
- **THEN** the existing analysis namespace exposes its current operation contract
- **AND** synthetic direct/gateway/MCP checks agree on admitted responses and fixed refusals
