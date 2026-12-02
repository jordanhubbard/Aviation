---
name: Server-side OpenClaw transport admission
summary: Bounded SDK request/response streams, safe schema refusal and uncertain operation lifetime.
kind: api
---
# Server-side OpenClaw transport admission (#644)

### Requirement: Bound request and response admission at the owned SDK adapter

The retained shared-sdk OpenClaw adapter SHALL remain server-only and compose
system/context/history/user messages in the existing order without environment or
credential-store reads. Only configured HTTP(S) base URLs without userinfo/query/
fragment are admitted, bounded to2048 code units; API keys SHALL be nonempty
strings<=8192 code units without control/DEL.
Preserve a configured base path and default model. Model
and required identities SHALL be nonblank strings<=256 UTF-16 units without ASCII
control/DEL; optional conversation accepts the existing empty alias. Context SHALL
be a string<=64KiB UTF8; message and each user/assistant history content string
<=128KiB UTF8, history at most20 turns. Before fetch, bound serialized JSON to4MiB.
These are finite input/serialization rules, not a hard heap limit.

Disable redirect following for credentialed requests. Responses SHALL admit only
successful, unredirected application/json or application/*+json, with optional
UTF-8 charset. Refuse a declared length beyond256KiB before reading, and cap actual
decoded bytes delivered by the stream at256KiB independently of length headers.
Read through an owned reader with at most8192 read attempts into one fixed-size
buffer, never response.text/json/arrayBuffer or error bodies. Empty chunks cannot
grow an unbounded chunk array or bypass the read-attempt limit.
Strict UTF8 and JSON decoding precede consumed-field schema checks: object root,
exactly one choice object, message object and actual content string<=64KiB UTF8;
optional role must be assistant. Missing content is refusal, not empty success;
an actual empty string remains valid. Optional model and finish_reason SHALL be
nonblank actual strings<=256/64 UTF-16 units respectively, without control/DEL.
Unknown fields are ignored within the body cap, never returned or diagnosed.
Return only content and admitted optional model/finishReason.

HTTP failure SHALL not read or embed the provider body. SDK error messages SHALL contain
only fixed categories (configuration, input, capacity, request/response), with an
optional safe numeric HTTP status, never raw thrown values, response text, URLs,
credentials or stacks from a dependency. No retries, fallback or automatic replay.
Existing Chat catches retain fixed HTTP failure diagnostics; invalid SDK results
must not publish history. Full actual provider compatibility remains unverified.

#### Scenario: A missing or malformed completion is returned

- **WHEN** consumed schema fields or bytes are invalid, oversized or incomplete
- **THEN** the SDK refuses with fixed diagnostics and Chat publishes no new pair
- **AND** the response is never substituted with an empty successful completion

### Requirement: Bound active lifetimes without abandoning uncertain transports

At most32 active sends SHALL be admitted module-wide, including distinct client
instances. Reserve synchronously before transport work and refuse excess without
fetch/queue. Each send requests AbortController cancellation after30 seconds;
optional configuration timeoutMs may shorten this within integer1..30000ms.
Keep that deadline active through fetch and stream consumption. Check the abort
signal after awaits and before publication, so an abort-ignoring late response
cannot become success. Clear the owned timer and release the reader lock.
On refusal/abort, request stream cancellation with fixed reason and await its
settlement before releasing the active slot. Keep the slot while fetch/read/cancel
remains unsettled; do not use detached Promise.race settlement to free capacity.
Deadline cancellation is not a hard wall-clock or remote-side quiescence guarantee.
A noncooperative transport may hold bounded slots until settlement/process restart.
Chat's history token remains active until the SDK promise settles; no client
transport error authorizes replay or proves the remote provider did no work.

#### Scenario: Cancellation is ignored while other clients arrive

- **WHEN** the deadline requests abort but a fetch/read/cancel promise stays pending
- **THEN** its global slot stays charged and excess sends cannot call fetch
- **AND** a late response after cancellation cannot be published or replayed
