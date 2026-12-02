---
name: Aviation Chat bounded context selection
summary: Explicit packaged helper, descriptor confinement and fixed context refusals.
kind: api
---
# Aviation Chat context selection

### Requirement: Confine and bound optional context publication

Preserve APPS_ROOT or cwd/apps selection and CLAUDE.md-before-AI_CONTEXT.md
priority. Non-path app identities retain empty context without context-file
access. Operator root aliases may resolve once at selection; descendant links
SHALL NOT be followed. The reader SHALL hold root/app directory descriptors and
use descriptor-relative no-follow opens, admitting only single-link regular
files at most65536 bytes with strict UTF-8. Reads SHALL retain at most65537 bytes
and refuse growth, shrink or identity/stamp/binding changes before publication.
These are sequential per-operation observations, not atomic concurrent snapshots.
All descriptors SHALL close on success/refusal/error.

Confirmed ENOENT root/app/primary/fallback absence is optional empty context;
valid empty primary files retain priority. Re-observe primary absence before
publishing fallback content. Fence missing publications and current applicable
bindings. Any non-ENOENT failure, unsafe link/type, invalid encoding, missing
capability or oversized/changed file SHALL refuse without selecting fallback.

#### Scenario: Selected content changes or a primary appears during fallback read

- **WHEN** a selected binding changes or a primary appears before fallback publication
- **THEN** the reader refuses and publishes neither selected content nor successful absence
- **AND** all held descriptors close

#### Scenario: Context is confirmed missing or a primary is empty

- **WHEN** absence is confirmed through the publication checks, or a valid primary is empty
- **THEN** optional absence returns empty and an empty primary prevents fallback

### Requirement: Package and asynchronously execute the bounded helper

A visible fixed Python>=3.9 standard-library helper SHALL use isolated/no-site
mode, fixed argv without a shell and minimal environment. Context text is inert
data. The Node adapter SHALL wait asynchronously with stdin EOF, a2s SIGKILL
request and512KiB limit per output stream; it SHALL admit only exact
loaded/missing/refused JSON shape with strict content encoding and byte limits.
At most four helper processes SHALL be active with no queue; exhausted admission
returns the same fixed refusal and slots release only after helper settlement.
This does not establish global chat/history/provider admission.
Spawn, protocol, capability and timeout failures SHALL refuse with no alternate
reader. Timeout requests do not prove arbitrary kernel/descendant settlement.
Build SHALL copy the helper beside emitted context.js; default tests SHALL
exercise that packaged copy. Docker and CI SHALL declare supported Python.

Context refusal SHALL return fixed500 JSON `App context unavailable` with a
fixed diagnostic before history/gateway effects, with no private path/content/
exception text or replay. Preserve per-request credentials, tuple history,
signed isolation and current API discovery. Publish the changed error contract
through existing service/gateway OpenAPI and MCP resource/describe/request.
Executable Python SHALL remain visible in retained source admission. Historical
unpublished function-audit packets do not establish current static/native admission.

#### Scenario: A helper blocks, fails or emits an invalid protocol

- **WHEN** the helper cannot supply an admitted bounded result
- **THEN** async request handling remains responsive and the request receives fixed refusal
- **AND** no context publication or history/gateway effect or automatic replay follows that refusal
