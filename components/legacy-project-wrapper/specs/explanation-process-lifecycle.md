---
name: Private explanation broker process lifecycle
summary: Truthful bounded supervision of the shared broker's backend process.
kind: specification
---
# Private explanation broker process lifecycle

The retained `packages/ai-explainer/src/run.ts` adapter SHALL realize the private
process contract in the [decision-explanation interface](../../aviation-ai-explanation/interfaces/explanation.md#private-application-process-lifecycle)
and its [acceptance](../../aviation-ai-explanation/acceptance/explanation.md).
The internal supervisor is not exported as a public SDK capability. Its stdout
records are a private local process interface; no HTTP/MCP route, OpenAPI operation
or browser credential surface is added. All application entrypoint consumers
remain attached to the existing common package.

Preserve the existing 1000ms deadline and owned process/group identity. Settle
timer and listener ownership once across stop/exit races. Actual child code and
signal, group cleanup and escalation SHALL remain visible; requested stop alone
does not establish success. Tests SHALL execute synthetic processes through the
compiled launcher with isolated SDK E2E environment, no provider requests and
owned cleanup after both success and assertion failure.

While the leader's exit is unobserved, the broker SHALL wait on the child event
and the original deadline rather than periodically test group settlement. The
initial stop check and deadline recovery retain their group and signal checks.
After the child exits, require observed group absence and adapter closure before
normal completion. Required probe and signal failures remain unsuccessful.

Preserve actual backend results while classifying only the interface's explicitly
ordered expected soft-stop convention as successful. A manager-delivered SIGTERM
can satisfy that convention; it never waives force/deadline/group/closure checks.

## Private SDK host foreground-command adapter

The SDK binding exports the existing
e2eHostDeadlineCommand(command, lifetimeMs, graceMs, expiresAtMs?) operation and the
typed E2EHostExitRecord diagnostic. This is a private local-process interface:
literal argv and stdin/stdout remain unchanged, and no HTTP/MCP route, browser
surface or network listener is added. Namespace-shell behavior is separate.

A started foreground attempt emits one fixed stderr JSON record with schema
aviation/e2e-host-exit@1, pid, child (observed pid/code/signal or null),
childExitObserved, stopRequestedBeforeExit, expired, graceExpired,
escalationRequested, spawnFailed, acceptedSoftStop and exitCode. A valid ambient
SDK run identity adds both is_test_data:true and test_run_id; otherwise neither is
emitted. Records contain no command, arguments, environment, input or credential
values. These diagnostics never authorize resource cleanup.

The helper observes exit(code, signal) immediately, records request/exit ordering,
and cancels child escalation at that event rather than delayed stdio close.
Expected POSIX SIGTERM or exit143 can succeed only after a stop request observed
before child exit, with no expiry, overdue grace, escalation, spawn failure or
unknown exit. The record retains the raw child result and explicitly marks the
accepted convention. A late stop cannot reclassify an observed failure.

Expiry remains124; spawn/unknown/signaled-unexpected/forced/overdue-grace failure
remains125, and other actual nonzero exit codes remain unchanged. In particular,
125 is never an ordinary-success allowlist entry. Preserve existing lifetime,
absolute-lease and caller-supplied grace limits. Check monotonic lifetime/grace
and absolute lease at observed exit even if timer dispatch was delayed. Actual
foreground exit retires its timers; later close must not retrofit request ordering
or send a stale termination request. This adapter owns its direct process handle;
the outer broker owns its process group and adapter closure separately.

Qualify real synthetic subprocesses and separately declared controlled-script
races, then exercise the actual composed Analyzer HTTP consumer. Keep stdout
literal-input compatibility and expired-controller controls. No fixture result is
a live-provider, normal deployment or native Component acceptance claim.
