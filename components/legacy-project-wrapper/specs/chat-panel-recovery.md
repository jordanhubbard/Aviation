---
name: ChatPanel protected page conversation state
summary: Bounded scoped drafts, uncertainty recovery and browser response admission.
kind: api
---
# ChatPanel protected in-page conversation state (#645)

### Requirement: Keep bounded scoped drafts and uncertainty separate from history

The retained ui-framework ChatPanel SHALL keep its public props and ChatMessage
shape. Its application-owned store SHALL key canonical HTTP(S) proxy URL, exact
user/app IDs and the existing omitted/empty/default conversation alias as a JSON
tuple. Reject invalid/blank/control-bearing or>256-code-unit identities and
proxy URLs with credentials/query/fragment or>2048 code units before network use.
This is caller-supplied identity separation, not authenticated ownership.

Retain at most32 scopes and8MiB deterministic UTF8 charges in a loaded store.
Charge256+key bytes per scope, draft/uncertain bytes,64+content bytes per visible
turn, plus active sent bytes+64KiB+128 for worst-case settlement. Drafts SHALL be
actual strings<=32768 UTF16 code units. Visible messages SHALL retain at most20
turns/512KiB, trimming only oldest history with visible notice. History trimming
SHALL NOT erase drafts, active messages or the separately protected uncertain
copy. Refuse capacity/input growth atomically; do not evict another scope or
silently truncate new input. Clear empty unused scopes. Snapshots SHALL be
immutable/detached. These are accounting bounds, not hard browser heap limits.

Default storage SHALL survive ChatPanel remounts/prop switches within the loaded
page, without localStorage/sessionStorage/disk writes. Show the page-lifetime
limit/reload loss and finite local history clearly. Provide exact current-scope
clear controls and a bounded same-proxy/user/app saved-conversation recovery list
with selectable read-only draft/uncertain copies and explicit clear controls.
Never list another supplied user's/app's/proxy's contents or identities. Each UI clear confirmation SHALL bind the exact observed entry version; a newer
draft/operation/settlement requires fresh review. Active work cannot be cleared
until settlement. No capacity overflow authorizes discard.

#### Scenario: A page switches conversations or refuses draft growth

- **WHEN** the panel switches identity or remounts, or new input exceeds admission limits
- **THEN** the original draft remains recoverable in its exact page scope
- **AND** refused input preserves the complete previous draft with visible feedback
- **AND** a stale clear confirmation cannot erase a newer entry version

### Requirement: Preserve explicit sends and fence every completion to its origin

Keep the draft while sending; one current operation per scope SHALL reserve the
worst-case success/failure charge before fetch. Disable overlapping sends/edits
for that scope, including other mounted instances. A successful current token
publishes the exact user text and validated reply together, then clears only its
draft. Failure SHALL keep draft and sent-text uncertainty separately, with fixed
safe feedback; never remove a different pending/visible message. Block further
sends while uncertainty remains. Provide explicit restore/discard of the uncertain
copy, never overwrite a different nonempty draft on restore, and warn that a new
send may duplicate delivery. Never automatically replay any send.

Unmount/identity switch SHALL unsubscribe the old view and request abort only
for operations owned by that view. Keep origin state active until fetch/read/
cancel settlement; do not release it by a detached timeout race. Late completions
may settle only their exact original token and cannot render into or modify a
new user/app/conversation/proxy scope. Explicit stop requests abort but does not
claim provider quiescence or rollback. A30s cancellation request remains active
through fetch/read. Abort-ignoring late results SHALL refuse; uncooperative
transport can hold bounded active slots until settlement/reload. No unmount
warning is a guarantee that browser/tab/process termination preserves memory.

#### Scenario: A failed or late operation settles after a panel switch

- **WHEN** a send fails, is stopped or remains uncertain across unmount or identity change
- **THEN** only its original token may settle and its sent copy remains recoverable
- **AND** no completion enters the new scope and no operation is automatically replayed

### Requirement: Bound and validate browser transport and expose context status

Bound serialized request JSON to100KiB before admitting a send, retaining the
draft with explicit known-local refusal rather than delivery uncertainty.
POST only the selected scope/message to proxy /chat; no API key or prior local
history is sent from the browser. Disable redirects. Refuse HTTP errors without
reading/rendering provider error text. Fixed feedback distinguishes busy,
unavailable and other refusal/transport failure, with delivery uncertainty.
Use an owned stream reader, at most256KiB delivered bytes and8192 reads into one
fixed buffer, strict UTF8/JSON and object/own-content-field<=64KiB plus optional bounded
model256/finishReason64 string admission. No raw thrown values or error fields
are displayed/logged. Cancel unread/error streams, await cancellation settlement,
release the reader lock and clear the owned timer. No hard deadline/heap/remote-
quiescence guarantee is added.

Visible context status SHALL distinguish recognized server empty/retained input
history and missing/unknown policy headers. Explain recognized ephemeral30-minute
idle policy and that local visible messages are not automatically replayed into
server memory. Empty history cannot establish whether absence/expiry/restart
occurred. Render all content/draft/identity labels as text with wrapping, labelled
controls and status/alert feedback. Interactive panel controls SHALL offer at
least44 CSS pixels of target height, with readable inherited input text. Expose conversation messages as a labelled live log. DOM fixtures do not establish real browser,
physical-device, independent review or actual consumer/provider/runtime acceptance.

#### Scenario: Browser response admission and visible memory state remain bounded

- **WHEN** a response is malformed, oversized or refused, or exposes recognized memory headers
- **THEN** only admitted text and fixed feedback render, with the draft protected
- **AND** recognized empty/retained state is distinguished from unknown policy without replay

#### Scenario: A desktop or narrow mobile consumer recovers an uncertain draft

- **WHEN** the rendered panel sends, refuses, restores or switches a conversation
- **THEN** labelled controls and status feedback expose the actual protected state
- **AND** content and selectable recovery copies wrap within available width without horizontal document overflow
- **AND** remaining content stays reachable through normal scrolling

### Requirement: Qualify the emitted panel in an owned browser fixture

Controlled retained-browser qualification SHALL use only the emitted public chat
entry, disposable synthetic state and owned loopback traffic at desktop and narrow
mobile viewports. Preserve screenshots, accessibility-visible structure, observed
requests/errors and primary recovery/clear/switch/input-refusal interactions.
A declared abort-ignoring fixture carrier may test late fences without claiming
native cancellation guarantees. Expected refusal/abort observations SHALL remain
explicitly bounded; unexpected errors or requests refuse acceptance.

Observe selected source/artifact and launcher/executable content, identity,
metadata, symlink bindings and security attribute names before/after the run.
Content, metadata-only and symlink drift controls SHALL prove refusal without
modifying browser binaries. Require normal owned root and child close with code0,
no signal, complete manager close and no forced/recovered shutdown. Keep existing
manager deadlines and ownership. Acquired pre-handoff handles SHALL remain owned
and receive awaited cleanup if observation fails; retain synthetic failure controls. This controlled Linux carrier qualification
neither reruns nor admits the separate native Mac #625/#636 holds, continuous or
transitive custody, physical devices or actual consumer/provider compatibility.

#### Scenario: A browser run finishes or a selected observation changes

- **WHEN** desktop/mobile recovery cases finish or selected input/executable observations drift
- **THEN** acceptance requires passed interactions, stable observations and complete normal owned cleanup
- **AND** drift, unexpected traffic/errors or recovered cleanup remain failed evidence
