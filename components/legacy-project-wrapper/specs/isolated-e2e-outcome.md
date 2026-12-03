---
name: Private isolated application qualification outcomes
summary: Observed normal namespace, broker and application exits before fixture removal.
kind: api
---
# Private isolated application qualification outcomes

Owner: [#726](https://github.com/jordanhubbard/Aviation/issues/726), under#717/#442.
The wrapper owns the retained SDK namespace-command adapter and isolated browser
controller. The provider-neutral aviation.testing.e2e Component continues to own
identity/signature/path/tag/lease trust, not adapter cleanup timing or orchestration.
These are private POSIX process/qualification interfaces, with no HTTP/MCP operation,
network listener, credential enrollment, provider request or normal-data exposure.

## Requirement: Namespace expiry remains a failure

Preserve the existing e2eNamespaceDeadlineCommand(command,lifetimeMs,graceMs,
expiresAtMs?) interface, literal argv/input/output and validation/lifetime/grace
bounds. Relative lifetime/grace retain the existing whole-second ceiling; absolute
leases round down conservatively, so a subsecond remainder may refuse early.
Preserve its generic POSIX namespace use without a new product dependency.
Expose a bounded private terminal diagnostic `aviation/e2e-namespace-exit@1` on stderr (typed E2ENamespaceExitRecord)
that retains the actual
observed shell child status, whether exit was observed, requested stop, namespace
expiry, timer retirement and resulting exit status. Diagnostics contain no command,
arguments, input, credentials or environment values and never authorize cleanup.

A lifetime or absolute-lease expiry SHALL NOT become success when the child handles
TERM and exits0. Unknown/forced outcomes, failed timer retirement and missing or
malformed terminal evidence SHALL remain failure. Retire and observe the owned timer
and its sleeper before normal completion; preserve the raw child result even when
an expiry or cleanup failure overrides it. Keep namespace clocks separate from the
broker's authored1000ms monotonic stop/closure budget and external Docker clocks.

### Scenario: Finite child handles a namespace expiry

Use a real finite child whose TERM handler exits0 and whose later fallback exits77.
With no caller stop, expiry SHALL produce a nonzero namespace result and retain the
raw child0 plus expiry. Preserve the preceding actual native AMD64 container witness
that returned0 after its1000ms lifetime. This is not an application acceptance run.

## Requirement: Normal controller success requires observed normal shutdown

The maintained isolated controller SHALL run the browser/data assertions, then
revalidate the exact still-live owned fixture and request normal stop. Capture
bounded terminal namespace and broker/child records before removal. Admit success
only with an unexpired lease, observed namespace0 without expiry/force/unknown state,
the exact producer sequence declared for its process model below, matching raw
identity/result and normal owned closure within the unchanged1000ms owner budget.
Preserve the broker contract's explicitly ordered soft-stop convention and its raw
code/signal; a requested stop or Docker0 alone SHALL NOT establish normal success.
No invented external900ms threshold may replace producer-owned timing.

### Scenario: Browser passed but application needed force

If stop, broker/namespace validation, inspection or normal cleanup fails, preserve
that failure even when browser/data assertions passed. Recovery may remove only a
fully revalidated owned resource and SHALL make the attempt unsuccessful. Unknown
or unavailable terminal evidence, OOM, expiry, escalation and forced termination
cannot be ordinary success. Preserve the original browser failure alongside any
cleanup failure rather than replacing it with resource absence.

## Requirement: Preserve isolation and resource ownership

Bind a resolved immutable image ID, expected revision when requested, full container
name, app/run/owner/lease metadata and actual container ID. Revalidate identity before
stop, inspection and deletion. Foreign or unowned resources SHALL NOT be removed.
Normal removal follows observed exit; forced recovery and expired-resource sweeps
remain separate from normal-current-run evidence. Retire owned SSH tunnel handles
and timers; missing resources or observation timeouts do not invent successful exit.
Preserve signed fixture stores, SDK test tags, existing browser/API assertions,
zero-residual queries, input/authentication limits and absence of normal mounts/data.

### Scenario: Qualify the maintained controller

Run meaningful normal/nonzero/expiry/TERM-handling/unresponsive/unknown/malformed/
duplicate/ownership/recovery controls with real finite subprocesses where applicable.
Then qualify applicable actual packaged applications locally and on the native
deployment target. Capture raw outcomes, expected data cleanup and owned resource
absence separately. Earlier browser/data results and deployed revisions remain
valid at their observed scope; forced fixture removal is never graceful-exit proof.
Native Component generation/acceptance and provider acceptance remain separate.

## Private retained adapters and bounded diagnostics

The SDK `E2ENamespaceExitRecord` fields are schema, pid, childPid (or null),
rawChildStatus (or null), childExitObserved, stopRequested,
stopRequestedBeforeChildExit, rawTimerStatus (or null), timerRetired, expired,
clockValid and exitCode. Raw values are shell statuses; do not reconstruct or invent
signal identities from them. Namespace expiry reports124 even with raw child0.
The owned timer communicates its expiry through its retained wait status before
signalling the child, and is cancelled/observed after actual child exit.

The private `deploy/isolated-outcome.mjs` module exports isolatedRecords,
admitIsolatedShutdown, validateIsolatedContainer and admitIsolatedTunnel for the
maintained controller only. Input is selected owned stdout/stderr and expected
app/resource/run/lease or supervisor-handle identity; output is validated producer
records or the fixed isolated_outcome.refused failure. Bound combined logs to1MiB
and8192lines. Current producer records are compact canonical JSON, with one of each
required schema; reject duplicate/missing/unknown-field/malformed records, duplicate
JSON keys, invalid types and contradictory state. No parser result authorizes
resource deletion; validate complete immutable resource and SDK lease separately.

The controller emits aviation/isolated-e2e-terminal@1 for bounded observed container
state and selected producer frames before removal, aviation/isolated-e2e-shutdown@1
only after successful normal admission, and aviation/isolated-e2e-result@1 with
browser exit, qualificationPerformed, fixtureAttempted, normalShutdown,
containerAbsent, tunnelSettled, recoveryUsed and ok. App/run, immutable image and
container IDs identify these records. The shutdown record keeps raw namespace,
broker and child states plus an explicitly separate Docker observation time.
A sweep-only maintenance invocation can finish without performing qualification;
its result SHALL NOT become browser/application acceptance. Normal qualification
requires browser exit0 without a signal/error, normal shutdown, absent container,
settled tunnel and no recovery, together with the existing browser/data assertions.

The local Node test aggregate and hosted Common Aviation SDK job SHALL run the same
private outcome/ownership controls after building the SDK. Existing SDK supervision
controls remain active. Private fake-record controls are parser/identity tests,
not packaged application or platform acceptance.

## Declared process models, never inferred from missing evidence

The baseline native image/source audit shows different existing ownership models.
The controller SHALL select the declared model from its maintained application
registry, never from absent producer frames or an opt-out environment flag.

| Applications | Required production model |
| --- | --- |
| G1000, ForeFlight, Flight Planner, FlightSchool, Missions | Shared broker with an observed backend child/group |
| Preflight | Shared broker serving static content with no backend child |
| Meta App, Flight Tracker, Weather Briefing, Chat | In-process application and resource ownership |
| Accident Tracker | Observed production foreground application/resource ownership; the existing shell kill-and-exit0 path is insufficient |

For a broker with a backend, require its current ready/start/child-exit/broker-exit
sequence, linked actual child result and all current owner deadline/group/closure
checks. For the static broker, require ready/exit, explicit child:null, no child
start/exit records, and observed normal broker closure; do not invent a child.
An in-process application SHALL emit its own ready/exit sequence with its actual PID,
requested stop and awaited closure of its owned HTTP/service/runtime resources.
Bind that PID to the namespace's actual child. Missing adapter evidence is failure;
namespace0 alone cannot stand in for application/resource closure.

The private Node manageApplicationLifecycle(appId,close) binding SHALL reuse the
existing common superviseApplication childless closure/deadline implementation,
rather than add another broker process or duplicate its timer/race rules. It owns
only the current process's stop handlers and supplied asynchronous closer, emits
aviation/application-ready@1 and aviation/application-exit@1, and preserves the
common1000ms monotonic budget. The exit record contains app identity/PID, stopping,
stopSignalRequested, adapterClosed, adapterCloseFailed, deadlineExpired, elapsedMs,
normal and exitCode. It contains no fabricated backend-child fields or credentials.
The common Node package export and all affected in-process adapters SHALL be
updated together at this private boundary; public HTTP/MCP contracts stay intact.

Accident Tracker's production launcher SHALL not manufacture0 immediately after
signalling an unobserved npm/backend process. Use an observed foreground runtime or
fully observed supervisor, preserving its actual backend arguments and existing
test/development entrypoints. Do not activate its historical debug task reporter.

Retain the first Meta App refusal: the initial validator wrongly demanded broker-
child records universally. That design mismatch is not a normal application
acceptance. Correct the model and producer ownership together; never accept the old
missing-frame run retroactively. The Missions over-bound refusal is separately
tracked in#727 and cannot be waived by process-model handling.

### Private application resource adapters

Flight Tracker retains its DataPublisher and FlightWebSocketServer handles through
shutdown. Its private close():Promise<void> binding requests close1001 on owned
WebSocket peers and observes the listener close callback, preserving rejection.
Stop publishing before closure; await HTTP, service and WebSocket closure together
under the common lifecycle budget. Unresponsive peers cannot become normal success.
Meta App awaits gateway session/socket closure and HTTP closure; Weather awaits its
service and HTTP closure; Chat awaits HTTP and explanation-runtime disposal.
Existing public WebSocket and HTTP operations, authentication and schemas stay
unchanged. Qualify real owned listeners/peers and each packaged process separately.

Accident Tracker privately exports stopScheduler():Promise<void> beside its
existing scheduler entrypoint. Retain its scheduled-task handle, stop/destroy it
and await already-running ingest work before closing the database. The main adapter
also awaits initial ingestion, stops/observes owned periodic fixture sweeps, and
closes its fixture repositories after HTTP requests have drained. The private
AccidentE2EManager.close():Promise<void> closes owned open repositories without
removing data, rejects new repository acquisition and preserves close failures.
These process-local boundaries do not change ingestion exposure, schedules,
fixture authentication, public routes or normal storage policy. Test normal and
rejected closure; packaged isolated acceptance keeps ingestion disabled.
