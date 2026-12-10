# ChatPanel protected in-page conversation state (#645)

### Requirement: Keep bounded scoped drafts and uncertainty separate from history

The retained ui-framework ChatPanel SHALL keep its public props and ChatMessage
shape. Its application-owned store SHALL key canonical HTTP(S) proxy URL, exact
user/app IDs and the existing omitted/empty/default conversation alias as a JSON
tuple. Reject invalid/nonblank/control-bearing or>256-code-unit identities and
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
controls and status/alert feedback. DOM fixtures do not establish real browser,
physical-device, independent review or actual consumer/provider/runtime acceptance.
