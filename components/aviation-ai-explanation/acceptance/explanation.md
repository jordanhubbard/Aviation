# Acceptance: `aviation.ai.explanation`

Execute every case in [vectors.json](vectors.json) independently of a live model provider.

1. Preserve every valid input, supply defaults and reject malformed inputs with the
   specified stable code. Exercise byte and history limits at their boundaries.
2. Accept only the authored queued responses; an immediate result is not queue
   acceptance. Construct messages and callback metadata without provider credentials.
3. Correlate callbacks to the exact app, nonce and provider ID. Reject malformed
   results, timestamps and optional model identities without exposing input values.
4. Use a real local HTTP RCC fixture to verify authenticated submission, 202 handling
   and callback completion, including a callback arriving before queue acceptance.
   Bind owned HTTP fixtures explicitly to the same loopback address used by their
   clients; wildcard IPv6 listeners cannot establish IPv4 fixture ownership on
   platforms that allow separate listeners at one port. Close owned listeners and
   connections after both successful and failed assertions.
5. Prove request access-token isolation, duplicate callback rejection, timeout,
   bounded capacity, submission failure and removal of all owned state on shutdown.
6. Exercise the shared browser UI with explanations and follow-ups at desktop and
   mobile widths. Use SDK mocks for external calls, SDK ownership tags for test
   state, and verify cleanup after both success and injected failure.
   Verify nested decision registration, restoration of a previous context, closure
   of the replaced transcript, and noninterference when an inactive scope is removed.

SDK implementation tests remain retained-source evidence until qualified through
the project's declared lifecycle; their existence is not native generation or
native Component acceptance evidence.

7. Qualify the private SDK process adapter with actual synthetic backend processes:
   graceful stop, nonzero/signaled exit, stop followed by backend failure,
   TERM-ignoring backend, surviving descendants, repeat stop and concurrent exit.
   Distinguish expected requested SIGTERM/POSIX143 from spontaneous143, unrelated
   signal/code, SIGKILL and a stop received only after failure was observed.
   Assert fixed lifecycle records, exact observed code/signal or explicit unknown
   state, one non-resetting 1000ms deadline, truthful escalation/cleanup failure
   and closure of the owned listener. Use no normal credentials or live provider.

8. Execute the actual native packager against isolated public tracked inputs and
   verify the relocated runtime loads, its external production package identities
   match the source lockfile, workspace exports exist and no symlink escapes.
   Preserve failure/termination cleanup controls. Qualify affected image packaging
   separately; a native artifact alone does not prove image or deployed acceptance.


### In-process application lifecycle

Execute real finite Node/HTTP controls for normal requested closure, a rejected
closer, an overdue closer and normal closure after a preexisting process failure. Confirm exact process identity, unchanged1000ms budget,
truthful compact records, no backend-child fiction and nonzero failure. Retain the
existing supervision race/group controls. Then qualify the actual in-process
application adapters and their native packaged images; missing-frame or forced
cleanup attempts are not accepted by changing a role declaration alone.

## Browser adapter placement acceptance

Use actual browser assets with owned synthetic services. Qualify both script
orders, no-feedback normal-flow access, no duplicate controls, late feedback
arrival during an open explanation, SDK arrival during open Feedback and original-trigger focus preservation. Original
decision/transcript/follow-up/request state must remain unchanged while the dialog
is open. Verify readable narrow/desktop content,44px triggers/actions and existing
modal/explicit transport/cleanup behavior. These adapter checks do not alter the
portable protocol vectors or establish native generated-Component acceptance.

### Scenario: Modal decision invocation preserves explicit requests and focus

Actual Accident Tracker event detail exposes a labelled44px explicit action
through the existing browser API, using current bounded selected-event facts and
the existing attribution question. Mount/rerender produces no explanation call.
The registered provider remains single and disposes when event detail closes.
Real isolated desktop/320px mobile flows retain the original SDK dialog, two
expected synthetic request/follow-up operations, zero residual records, selected
event detail and focus return to the in-modal invoker. Background Feedback is
usable after event detail closes. Context-free toolbar checks require the SDK
trigger to be hidden; default visible-tool occlusion checks remain strict.


### Scenario: Mission brief invokes the original shared decision dialog

The maintained Missions brief contains an explicit44px Explain selected mission
action using the existing AviationExplain.open entry. Registration and this
action share one attribution question and the existing explanationContext getter.
Opening the brief sends no provider request. Native desktop/320px mobile verifies
the selected title in the unchanged bounded context, two synthetic explanation
requests/follow-up, zero residual records and focus return to the original brief
button. The page-scoped provider remains registered after closing the brief;
normal background Feedback access returns when application modality closes.
