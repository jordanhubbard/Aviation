# Aviation Chat request boundary

### Requirement: Admit bounded explicit request identities before application effects

POST /chat SHALL accept only a JSON object with userId/appId as actual nonblank
strings of at most256 UTF-16 code units, without ASCII control or DEL characters.
An optional conversationId SHALL be an actual string under the same bound/control
rule; the empty string remains compatible with the existing default conversation.
An omitted conversationId remains omitted. Accepted decoded strings SHALL retain their
exact code units, including leading/trailing spacing, punctuation and Unicode;
validation SHALL NOT coerce or merge distinct identities. A nonempty message SHALL
be a string with non-whitespace content and at most32768 UTF-16 code units; natural
multiline messages remain valid. Unknown fields remain ignored, not forwarded.
The JSON parser's existing100KiB decoded-body bound SHALL be explicit. These are
application resource/input rules, not authenticated ownership or global memory bounds.

Invalid root/field types, blank required values and field limits SHALL return a
fixed400 JSON error before context loading, history access, gateway construction
or history writes, including the signed synthetic path. Malformed JSON, decoded
body overflow and unsupported parser encoding/charset SHALL produce fixed JSON
errors (400,413 or415 respectively) with no raw body, exception message or stack.
Existing E2E signature/run/route gates and synthetic no-gateway/no-history behavior
SHALL remain. Real gateways, accounts and private context SHALL not be probed by tests.

### Requirement: Keep caught request failures fixed and never replay them

Caught context/history/client/gateway failures SHALL return a fixed500 JSON error
and a fixed diagnostic category without inspecting/stringifying the thrown value
or echoing user inputs, provider response text, credentials, private paths or stacks.
Existing unconfigured-gateway503 behavior and valid request/response shape remain.
No automatic replay is added. The separate context and ephemeral-history
requirements define filesystem confinement and atomic local pair publication;
full response schema and provider/runtime acceptance remain separate obligations.

#### Scenario: A supplied identity is truthy but not a string

- **WHEN** a caller submits numeric, boolean, object or array identity data
- **THEN** the request returns fixed400 JSON before any context/history/gateway effects
- **AND** no coercion creates a different conversation key

#### Scenario: An upstream failure contains private diagnostics

- **WHEN** the gateway or another request dependency throws any value
- **THEN** the caller receives only fixed500 JSON and the diagnostic contains no thrown value
- **AND** the uncertain operation is never automatically replayed
