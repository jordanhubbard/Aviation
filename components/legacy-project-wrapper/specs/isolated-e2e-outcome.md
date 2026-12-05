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

Flight Tracker's service stop must retire its periodic producers and observe polls
already admitted before clearing their owned state and returning. A cancelled timer
alone does not settle an in-flight promise. Use synthetic delayed success/rejection
controls through the actual scheduled callback; no real provider calls are needed.
An unresolved operation must keep the closer incomplete and fail the existing
common deadline rather than emit normal closure early. Preserve polling admission,
provider policy, interval values, error handling and public API behavior.

## Preserve independent removal when the controller is lost

Retain Docker automatic removal for every ordinary isolated container, including
held fixtures. SIGKILL of the controller must leave active fixture data intact
until the independent namespace lease expires, then remove the container and its
private data without a surviving controller or an explicit sweep. Retaining a
stopped container for later inspection violates that existing guarantee. Preserve
the real controller-loss/lease and foreign-resource sweep/collision controls.

Observe bounded stdout/stderr through an attached start before readiness. Reuse the
SDK host-deadline owner for the attachment and browser processes, preserving the
browser's180000ms bound, lease ceiling and independent grace/forced-outcome checks.
Use asynchronous child observation so the main loop continues to collect bounded
application output and leased tunnel records during browser qualification. Bound
each child capture to the existing combined1MiB limit; overflow or missing producer
frames is failure, never accepted truncation. Retire all owned observers normally.

Before normal stop, revalidate full actual immutable container/image/lease ownership.
After automatic removal, inspect the authenticated Docker daemon's bounded event
history from that container's daemon-authored Created time through a subsequent
daemon SystemTime. Require a complete ordered create/start/die/destroy sequence for
the exact ID, image, full name and ownership/lease labels, one zero die result, no
OOM and no SIGKILL event. Missing/duplicate/out-of-order/foreign or over-bound events
fail. Requiring the start/create events also refuses a history truncated before the
fixture interval. These are Docker's native JSON events, with evolving extra fields;
validate their required identity/state fields and never use their clocks as owner
elapsed-time evidence. Do not invent a post-removal inspect result or infer success
from absence alone. Actual namespace/application records and normal attachment
completion remain independently required, with the unchanged1000ms owner limit.

The private outcome adapter additionally exports admitIsolatedCompletion for a
known owned host-supervisor PID/run with natural child0/no signal and no expiry,
forced stop or spawn failure, and admitIsolatedDaemonExit for the bounded event
window plus the already established immutable expected resource. They are private
qualification interfaces; no HTTP/MCP API or Docker authority is exported. The
terminal record may expose selected actual producer records and validated daemon
exit/OOM/removal state; unknown state stays unknown. Raw daemon attributes, child
commands, environment and credentials are not diagnostic output.

Check exact-name collisions before attempting creation. A caller-supplied run ID
cannot authorize another controller's fixture. Preserve the fixed diagnostic
`another controller owner`, collect no foreign logs, and leave the protected resource
untouched. Recovery may remove only a still-present, fully revalidated resource and
remains failed qualification. An already automatically removed resource does not
turn a failed or unknown attempt into normal success.

Retain the initial draft CI failure:47211176501/job144628669464 found both the lost
independent removal and missing collision diagnostic. Do not weaken those acceptance
assertions to accommodate stopped containers or missing evidence. The separate
finite native daemon-event witness proves actual create/attach/start/die0/destroy
records and matching identity labels after automatic removal; it starts no app and
is not namespace, broker or application acceptance.

The same private adapter exposes observeIsolatedHostExit(stdout,stderr,pid,runId)
to retain a validated known supervisor's raw E2EHostExitRecord, including failure
or unknown child state. Observation alone never admits success. Completion and
tunnel admission apply their separate natural-exit/requested-stop predicates to
that record. Browser diagnostics preserve the actual Node child's code/signal when
observed; missing host evidence stays unknown and unsuccessful.

The controller-loss control also writes a fixed synthetic marker to the owned
container's stdout after killing the controller, then reads its four signed real
fixture records again while the lease is active. A disconnected log consumer must
not shorten the namespace lease through signal forwarding. This is an isolated
Linux fixture probe, not normal service output or provider work. Preserve actual
resource removal at independent expiry and the protected-resource assertions.


## Native Analyzer process qualification (#730)

The private native Analyzer helper and controller own a separate systemd-managed
process fixture. They SHALL preserve revision-pinned runtime selection, private
manager-owned directories, signed fixture state, server-side credentials isolation,
manager-owned independent expiry and removal after controller/helper loss. Container
matrix acceptance does not establish this native process outcome.

The worker SHALL retain its actual PID, launched broker PID, app/run/revision and
absolute lease. On ordinary caller EOF, request broker TERM only while it is still
observed live, await actual exit and preserve the raw return status. A broker that
already exited, unknown exit, expired lease, exceptional cleanup, forced stop or
nonzero result SHALL fail the worker even if removal succeeds. An outer bounded
wait may recover a stuck process, but cannot replace the common broker's unchanged
1000ms monotonic normal-stop budget or turn recovery into success. Preserve raw
backend child code/signal and the common explicitly ordered soft-stop convention.

Publish compact private `aviation/native-e2e-worker-exit@1` evidence containing
app/run/revision, expiresAtMs, worker PID, broker PID, stopRequestedBeforeExit, rawBrokerStatus,
childExitObserved, forced, expired, directoryRemoved, normal and exitCode. No
credentials, environment or private data are included. Emit evidence after observed
closure and owned cleanup. Missing or duplicate evidence remains failure. Externally
killed workers may leave no terminal record; independent systemd expiry/removal must
still work, and such a run cannot be normal acceptance.

The maintained native controller SHALL retain bounded complete stdout/stderr
(combined 1MiB, at most8192 lines), never a success-bearing truncated tail. Require
one complete current broker ready/child-start/child-exit/broker-exit sequence and one
worker terminal record, actual linked raw broker/worker results, a valid unexpired
lease, normal broker/group/adapter closure under1000ms and successful signed browser
assertions. The private outcome adapter exports admitNativeIsolatedShutdown(stdout,stderr,expected)
for this controller only; expected binds appId/runId/revision/expiresAtMs, and output
contains admitted worker/broker/child records or isolated_outcome.refused. It SHALL validate
these explicit records without fabricating a container namespace or Docker event.
Register this process-local interface here; no public HTTP/MCP operation is added.

Retire and observe the owned browser and SSH processes through SDK host-deadline
ownership. Preserve the180000ms browser bound, lease ceiling and real raw status;
spawn failure, forced retirement, expiry and unknown exit remain failure. Manager,
SSH and worker observation times are distinct from the broker owner clock.

After closing caller stdin, require natural successful SSH/manager completion and
verify the exact private runtime directory and unit are absent/inactive. Absence
alone cannot replace terminal evidence. Recovery stays unsuccessful and may act
only on the exact validated owned fixture; never read foreign logs or delete foreign
resources. Preserve original browser failure alongside cleanup failures.

Qualify real finite ordinary/nonzero/early-exit/expiry/stubborn-child and malformed/
duplicate/ownership controls, including independent manager cleanup after controller
loss. Then qualify the actual packaged revision on the native deployment target
with signed browser/data cleanup, strict terminal admission, runtime identity
preservation and unaffected normal applications. Native Component generation and
acceptance remain separate. Retain the old return0-in-finally observation as a
refused shutdown proof while preserving its browser/data cleanup scope.

The native controller publishes aviation/native-isolated-e2e-shutdown@1 with admitted
worker/broker/child/host-owner records only after normal admission. Its separate
aviation/native-isolated-e2e-result@1 retains app/run/revision, browserExit,
qualificationPerformed, normalShutdown, fixtureAbsent, remoteSettled, recoveryUsed
and ok. Browser failure cannot be erased by successful closure or absence.
