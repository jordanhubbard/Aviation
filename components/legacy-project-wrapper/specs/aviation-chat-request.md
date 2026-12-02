---
name: Aviation Chat request boundary
summary: Bounded explicit request strings, fixed failures and common operation discovery.
kind: api
---
# Aviation Chat request boundary

### Requirement: Admit bounded explicit request identities before application effects

POST /chat SHALL accept only a JSON object with userId/appId as actual nonblank
strings of at most 256 UTF-16 code units, without ASCII control or DEL characters.
An optional conversationId SHALL be an actual string under the same bound/control
rule; the empty string remains compatible with the existing default conversation.
An omitted conversationId remains omitted. Accepted decoded strings SHALL retain their
exact code units, including leading/trailing spacing, punctuation and Unicode;
validation SHALL NOT coerce or merge distinct identities. A nonempty message SHALL
be a string with non-whitespace content and at most 32768 UTF-16 code units; natural
multiline messages remain valid. Unknown fields remain ignored, not forwarded.
The JSON parser's existing 100 KiB decoded-body bound SHALL be explicit. These are
application resource/input rules, not authenticated ownership or global memory bounds.

Invalid root/field types, blank required values and field limits SHALL return a
fixed 400 JSON error before context loading, history access, gateway construction
or history writes, including the signed synthetic path. Malformed JSON, decoded
body overflow and unsupported parser encoding/charset SHALL produce fixed JSON
errors (400,413 or415 respectively) with no raw body, exception message or stack.
Existing E2E signature/run/route gates and synthetic no-gateway/no-history behavior
SHALL remain. Real gateways, accounts and private context SHALL not be probed by tests.

#### Scenario: A supplied identity is truthy but not a string

- **WHEN** a caller submits numeric, boolean, object or array identity data
- **THEN** the request returns fixed 400 JSON before any context/history/gateway effects
- **AND** no coercion creates a different conversation key

### Requirement: Keep caught request failures fixed and never replay them

Caught context/history/client/gateway failures SHALL return a fixed 500 JSON error
and a fixed diagnostic category without inspecting/stringifying the thrown value
or echoing user inputs, provider response text, credentials, private paths or stacks.
Existing unconfigured-gateway 503 behavior and valid request/response shape remain.
No automatic replay is added. Context-file confinement, history concurrency and transport/response admission
remain tracked under #642–#644. This request change retains current memory and
per-request central gateway configuration. Provider/runtime acceptance remains
an explicit separate completion gate.

#### Scenario: An upstream failure contains private diagnostics

- **WHEN** the gateway or another request dependency throws any value
- **THEN** the caller receives only fixed 500 JSON and the diagnostic contains no thrown value
- **AND** the uncertain operation is never automatically replayed


### Requirement: Register the changed Chat operation for common discovery

Publish the Chat request and fixed error contract at `/api/chat/openapi.json`,
registered under the existing `chat` namespace in the canonical gateway manifest.
The service OpenAPI document, versioned HTTP route, `aviation://v1/chat/openapi`,
`v1.chat.describe` and existing `v1.chat.request` SHALL share that operation
contract. Document UTF-16 unit bounds explicitly, including their distinction
from JSON Schema Unicode-character length. Caller-supplied IDs are not
credentials or authenticated ownership. Preserve current downstream exposure,
CORS and signed isolated-mode gates. Metadata discovery SHALL use no normal
credential, context, history or provider effect. The success schema SHALL state
current opaque provider-field behavior rather than promise #644 response
validation that has not landed.

#### Scenario: A client discovers the registered Chat request contract

- **WHEN** a client reads service/gateway OpenAPI or the MCP resource/describe tool
- **THEN** it discovers POST /chat request limits and all fixed error response shapes
- **AND** HTTP/MCP request admission retains the same actual statuses and JSON bodies
- **AND** discovery alone performs no normal credential or provider operation

### Requirement: Admit bounded Chat requests and register their error contract

Aviation Chat SHALL validate actual bounded request strings before application
operations and contain caught diagnostics without replay, as specified by the
[request contract](aviation-chat-request.md). The same change SHALL publish
its operation/error schemas through the common HTTP/MCP discovery registry while
preserving current service-scoped credential authority, history and context
boundaries.

#### Scenario: An invalid Chat request is sent through the common gateway

- **WHEN** a caller submits malformed JSON or an invalid request identity
- **THEN** it receives the documented fixed JSON validation error before application effects
- **AND** the current service and MCP operation schemas advertise that contract
