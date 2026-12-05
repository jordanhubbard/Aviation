# `aviation.ai.explanation`

## Input

An input contains `context`, optional `question`, and optional `history`.
Context is a nonblank string of at most 16,384 UTF-8 bytes. A supplied question is
a nonblank string of at most 2,048 bytes; omission uses `Explain this decision using
the supplied facts.` History defaults to an empty array and contains at most twelve
ordered `{role, content}` messages. Roles are exactly `user` or `assistant`; content
is a nonblank string of at most 4,096 bytes. Context, question and history together
must not exceed 32,768 bytes. Valid text is preserved without trimming or mutation.
Invalid input fails with `explanation-input-invalid`.

The SDK constructs a system instruction to reason from supplied facts, followed by
the decision context, history and current question. Provider credentials are HTTP
authorization only and never enter messages, callback metadata or browser output.

## RCC queue adapter

The authoritative integration is RCC's
[request route](https://github.com/jordanhubbard/rocky-and-friends/blob/11f5e2a125ee94bffde6f6eaeea9c40c1fef8ae8/rcc/api/index.mjs)
and [brain callback](https://github.com/jordanhubbard/rocky-and-friends/blob/11f5e2a125ee94bffde6f6eaeea9c40c1fef8ae8/rcc/brain/index.mjs).
Submit `messages`, `maxTokens`, `priority: normal`, `callbackUrl` and `metadata` to
`POST /api/brain/request` with the operator's configured Bearer token.
Only HTTP 202 and `{ok: true, status: queued, requestId: nonblank-id}` are valid
acceptance. A request ID has no whitespace/control characters and at most 128 bytes.
An invalid response fails with `explanation-queue-invalid`.

The callback URL is the application's `/api/explain/callback`. Metadata contains
`aviation_app_id` and an independent 64-character lowercase hexadecimal
`aviation_callback_nonce`. RCC echoes that metadata. The nonce is carried in the
body rather than the callback URL. Other metadata may carry SDK E2E ownership tags.

## Callback

The callback contains `requestId`, `result`, `completedAt`, optional `model`, and
`metadata`. It must match the pending request's app ID, nonce and accepted provider
ID. Result is a nonblank string of at most 65,536 bytes. Completion time is a valid
canonical UTC ISO timestamp with millisecond precision. A supplied model is a
nonblank string of at most 128 bytes. It is optional because RCC may omit it after
an earlier exhausted fallback round. Valid output preserves result text and returns
`{explanation, completedAt, model?}`. Invalid callbacks fail with
`explanation-callback-invalid`. Provider timestamps never extend local expiry.

## Application HTTP adapters

`POST /api/explain` accepts the input and returns HTTP 202 with an opaque local
`requestId`, separate `accessToken`, `status: queued`, `expiresAt` and polling delay.
`GET /api/explain/requests/{requestId}` requires `X-Aviation-Explain-Token` and
returns queued or completed state; completed state contains the explanation.
`DELETE` of the same resource with the same credential removes owned state.
Unknown, deleted, expired and wrong-token tickets return the same 404 response.
`POST /api/explain/callback` validates the provider callback. A callback received
before submission acceptance is buffered until its provider ID can be checked.
At most one valid result can complete a request. Errors expose stable generic
messages and never provider response bodies or credentials.

Public HTTP body limits, authorization policy, rate limits, callback origin,
deadlines and storage are SDK/application adapter policy. The common deployment
uses one SDK broker per application instance; Python/JVM workers proxy these routes
to that broker so callbacks do not depend on which application worker receives them.

## Browser decision scopes

The common browser control uses the most recently registered decision-context getter.
Closing that registration restores the previous active getter, so a selected record
can temporarily specialize an application's page context. Registering or removing
the active scope closes its transcript and releases owned tickets before another
decision can be explained. Removing an inactive scope does not disturb the active
decision. Getter output is captured when the pilot opens the explanation; follow-ups
stay bound to that captured decision until close or a scope change.

## Private shared browser placement

The common SDK browser rendering adapter owns one normal-flow Aviation tools
landmark. It mounts its original `aviation-explanation` open ShadowRoot host
directly there and retains the existing public methods. It may adopt the original
direct-body `aviation-feedback-button` into that toolbar, preserving its focus
when necessary. Neither original modal dialog nor an open explanation host moves
or resets. Both late-loading directions preserve the original modal's decision,
transcript, follow-up/feedback draft, pending request and focus. Unrelated focus
must not be stolen. One direct-body child-list observer waits for feedback and
disconnects after original-button adoption; no subtree observation, retained
mutation payload, polling, new event/API or network acquisition is permitted.
Without feedback, the SDK toolbar still exposes Explain; without the SDK,
Feedback remains reachable in normal flow. Triggers and dialog actions retain
labelled keyboard access and44px minimum target height. Placement, adoption,
scrolling and focus cause no provider or feedback submission. This private DOM
boundary adds no HTTP/MCP operation or public browser method. The retained
adapter qualification and twelve-consumer layout obligation are specified in
`components/legacy-project-wrapper/specs/shared-utility-layout.md`.

## Private application-process lifecycle

The common SDK broker owns one backend process, with its process group on POSIX.
This private runtime protocol adds no HTTP/MCP operation or browser API. Its fixed
stdout records contain only application identity, process identifiers, exit
code/signal and lifecycle status; never command text, environment, credentials,
request input or provider diagnostics.

Publish broker readiness only after stop handlers and direct-child observers are
installed. Readiness is not backend application-health acceptance.
An actual backend spawn emits
`aviation/explanation-child-started@1` with `app_id` and `pid`.
Each observed backend exit emits
`aviation/explanation-child-exit@1` with `app_id`, `pid`, `code` and
`signal`. The broker's outcome is `aviation/explanation-broker-exit@1`:
`stopping`, `stopRequestedBeforeChildExit`, `stopSignalRequested`,
`forwardedSignal`, `acceptedSoftStop`, `child` (the observed exit or null), `childExitObserved`,
`spawnFailed`, `escalationRequested`, `deadlineExpired`,
`groupRemaining`, `groupCheckFailed`, `groupTermRequested`,
`adapterClosed`, `adapterCloseFailed`, `elapsedMs`, `normal` and
`exitCode`, plus `app_id`. A child reaping event may follow an expired
outcome; that outcome must explicitly retain its then-unknown child result.

Stop or observed backend termination starts one non-resetting monotonic 1000ms
deadline, including signal-delivery and diagnostic-callback time. Every terminal
path checks that deadline even when a blocked event loop delays timer dispatch. Termination
requests target only the owned backend/group. Repeat stop requests do not extend
the deadline. Once the direct child exits, no stale child-escalation timer may
remain; a surviving owned group still requires bounded cleanup. At the deadline,
a remaining group receives SIGKILL and the outcome fails. Incomplete adapter
closure, an unobserved exit, group-check failure, remaining descendants, unrelated
child failure, or any requested escalation cannot be ordinary success.

Successful requested shutdown is distinct from the raw child outcome. A zero
unsignaled child exit can succeed. After the broker observes a stop request and
before it observes child exit on POSIX, the expected SIGTERM result (or exit143
convention) can also succeed, but only with all the same cleanup/deadline guards.
That category is explicitly `acceptedSoftStop: true`; it does not rewrite the
child's code/signal or imply the child exited0. A stop arriving after observed
failure cannot reclassify it. Spontaneous143, unrelated nonzero codes/signals,
SIGKILL and forced/incomplete shutdown remain unsuccessful. Preserve the child's
nonzero code on failures; use a nonzero broker code for other failure outcomes.

Both broker SIGTERM and SIGINT requests forward only SIGTERM. Record the first
received `stopSignalRequested` and the successfully requested `forwardedSignal`
separately. A service manager may signal broker and backend together, so observed
request/exit ordering, rather than successful broker forwarding alone, determines
eligibility. This is an observed convention, not proof of signal causality.
The broker-only mode can finish normally after explicit stop and completed closure.

### Private packaged runtime dependency custody

Native and container application adapters SHALL package the common explanation
runtime from the admitted shared workspace lockfile. Production dependency versions
and integrity identities SHALL remain bound to that closure, including transitive
dependencies and workspace packages. Packaging SHALL derive a frozen deployment
lockfile; successful frozen source installation followed by unlocked resolution is
insufficient. Built workspace exports SHALL be present in the relocated artifact.
No runtime credential or provider access is needed to qualify this private boundary.


## Private in-process application lifecycle

The retained Node binding exposes manageApplicationLifecycle(appId,close), where
appId is an application identifier and close returns Promise<void> after all owned
HTTP/service/runtime resources close. This is a private process-local SDK adapter,
not an HTTP/MCP or browser API. It adds no listener, provider request or credential
surface. Realize it through the existing childless superviseApplication owner and
its1000ms monotonic budget; do not create a second broker or another deadline model.

Emit one compact local aviation/application-ready@1 record with app_id and pid when
the lifecycle owner is installed. On requested SIGTERM/SIGINT, await the closer and
emit aviation/application-exit@1 with app_id,pid,stopping,stopSignalRequested,
adapterClosed,adapterCloseFailed,deadlineExpired,elapsedMs,normal,exitCode. Keep raw
normal/failure state truthful and set the process exit status accordingly. A thrown,
unknown or overdue closer cannot become normal. Include no command, arguments,
environment, request or credential values. These records never authorize cleanup.
The outer namespace independently observes the actual process exit. HTTP readiness
and all application/data assertions remain separate from lifecycle readiness.

Successful resource closure must preserve a nonzero process exit status already
recorded by the application. The local owner outcome describes closure; the outer
namespace still observes and refuses the actual nonzero process result.

## Private modal invocation and context availability

Application adapters may invoke the existing public `explainDecision(context,
question)` or equivalent `AviationExplain.open(context, question)` from an explicitly activated in-modal button. Reuse the same current
bounded context as `registerDecisionContext`; no new public export or transport
operation is introduced. Original SDK host/dialog and application modal remain
owned by their existing lifecycles. Background controls respect application
modality; close returns focus to the original application invoker.

The private DOM geometry qualifier's optional `explanationAvailable` boolean
defaults true. False requires the actual SDK trigger to be hidden after context
disposal, and checks Feedback normally; it cannot exempt a visible covered tool.
Private `aviation/utility-invocation@1` stdout reports app/viewport, static action
label, button rectangle, activation kind and focus-return result only. No public
HTTP/MCP discovery, auth, rate/payload bound or browser API signature changes.
