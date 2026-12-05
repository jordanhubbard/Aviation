---
name: Missions narrow-screen administrative layout
summary: Readable signed-in controls and review panels without document overflow.
kind: api
---
# Missions narrow-screen administrative layout

Owner: [#723](https://github.com/jordanhubbard/Aviation/issues/723).
This private browser UI contract changes no HTTP/MCP operation, authorization,
review action, identifier, persistence or provider boundary. The actual page loads
`styles.css`, then `admin-styles.css`; unrelated stylesheets are not substitutes.

## Requirement: Readable header and literal labels

At390x844 and1280x720, unsigned and authenticated headers SHALL keep all current
controls visible and readable within the document width. On narrow screens, header
and administrative action buttons SHALL be at least44 CSS pixels high. Long mission and browser-
local admin display labels SHALL wrap without truncation, text replacement or
executable interpretation. Keep the existing escaped text and authenticated token
semantics; changing a displayed name SHALL NOT change the authenticated identity.

### Scenario: Long labels in each authentication state

Use tagged persisted mission/submission/edit titles and a long browser-local admin
display name containing an unbroken word and literal markup/quote/Unicode bytes.
Verify their literal text, actual rendered text/control bounds, unsigned and signed
headers, and saved/reloaded administrative state. Preserve the actual login/logout
flow and require the current administrative controls in each state.

## Requirement: Contained administrative panels and actions

The mobile admin grid, submission/edit cards, names and action rows SHALL contract
and wrap within their available width. Preserve desktop grouping and every current
approve/reject/create/delete control. Do not hide document overflow or clip labels
and controls to satisfy containment. Deliberate modal/local scrolling MAY remain;
ordinary vertical page scrolling is expected for long review queues.

### Scenario: Pending submissions and edit suggestions

In an actual signed isolated instance at both viewports, capture screenshots and
accessibility structure; assert document, header, panel, text and action geometry.
Exercise existing create, review, approve/reject, delete and logout flows against
tagged H2 records, including long titles and user labels. Assert expected persisted
states, no browser/runtime errors, zero residual rows and normal owned cleanup.

The maintained private browser qualification MAY inspect DOM geometry and select
synthetic browser-local display labels through the existing UI/storage path. It
adds no public interface and SHALL NOT impersonate a new server-side identity,
relax request/authorization guards or touch normal application data. Source, actual
browser, native Component, provider and normal deployment evidence remain distinct.


For accepted layout qualification, select the existing private AVIATION_E2E_TRACE_DIR
artifact root. The Missions browser adapter retains one viewport screenshot and
body ARIA snapshot for each unsigned/signed-in/pending-review/logged-out geometry
check in a run-bound private subdirectory. Bound each PNG to2MiB and each UTF-8
ARIA snapshot to64KiB, create files exclusively with owner-only permissions and
refuse overflow/collision/write failures. Emit only state/viewport/run and byte
counts in aviation/missions-layout-artifacts@1; no token or private path is output.
These explicit artifacts survive successful trace retirement. Inspect actual
screenshots and accessibility structure before admitting the final image. The
failure-only Playwright trace stays separate, with its original failure status.

### Requirement: A long selected mission retains a usable brief

The mission-detail modal SHALL have one bounded vertical scroll surface containing
its complete header and body. A long literal title SHALL NOT collapse the body or
trap a44px Explain selected mission action in a smaller nested scrollport. Keep
the actual loaded styles.css then admin-styles.css cascade, existing selected
context, explicit requests, underlying page and focus return. Scope the repair to
mission detail so administrative forms retain their existing contracts.

#### Scenario: A long mission title precedes its explanation action

- **GIVEN** a selected mission whose complete title and details exceed320x740
- **WHEN** the user scrolls its brief to Explain selected mission
- **THEN** the complete action fits the viewport and its real scroll ancestor
- **AND** scrolling back preserves the complete title and original close control

### Scenario: The explanation action is at the scrollport edge

- **GIVEN** the mission brief is scrolled with its explanation action at the top
  of its bounded scrollport on desktop or narrow mobile
- **WHEN** the pointer enters the action or keyboard focus reaches it
- **THEN** the entire action remains inside the scrollport and viewport
- **AND** ordinary activation sends the original selected context exactly once

Qualification SHALL exercise this edge state with the actual modal implementation
and loaded stylesheet order, in addition to natural browser scrolling. Preserve
strict clipping/actionability checks and rejection of genuinely clipped controls.


## Requirement: The app-owned creation shortcut cannot cover content

The existing Missions Create shortcut (#749) is application-owned and separate
from shared Explain/Feedback utilities. Keep it in its filter panel's normal flow,
with a visible label, at least a 44 px target and keyboard activation through the
existing showNewMissionForm handler. Preserve the primary header creation action,
filters, auth state and every mission value. Do not create another client, hide
the shortcut, overlay a filter/title/navigation/action, or use forced interaction.
Hover and focus SHALL retain the control's occupied layout space.

### Scenario: Read and create in all four authentication states

- **GIVEN** actual styles.css then admin-styles.css and literal long fixture labels
- **WHEN** unsigned, signed-in, pending-review or logged-out content is read and scrolled
- **THEN** the creation shortcut occupies separate flow space and no content/control is covered
- **AND** ordinary pointer or keyboard activation opens the existing creation form
- **AND** no mission submission or provider request occurs merely from layout/opening

Use desktop 1280x720 and narrow 320x740, retaining the existing 390 px layout
controls. The existing modal browser fixture and the separate deploy/missions-creation.test.mjs
fixture may exercise the app's actual
structure/rendering/form methods with explicit synthetic state and blocked egress;
this does not qualify server authentication. AVIATION_CREATION_BROWSER_OUTPUT selects the new fixture's owned local artifact
root; the original AVIATION_MODAL_BROWSER_OUTPUT remains unchanged. Both retain
bounded state screenshots/ARIA and geometry, alongside the unchanged
modal action/negative controls and normal owned browser exit. No new public API,
transport, credential or native Component boundary is introduced.

The maintained aviation/missions-layout@1 private record may additionally report
bounded creation-shortcut geometry, flow position and a fixed accessible action
label. Do not include user text, credentials or provider data. Actual isolated
native qualification still exercises real login/review/logout and original
strict modal/viewport/ancestor/actionability checks at the selected dimensions.


Native qualification also emits aviation/missions-creation@1 once per auth state:
state/viewport, fixed action label, ordinary keyboard activation, bounded button
rectangle, form-open/close and filter-preservation results. Optional screenshot/
ARIA byte counts refer to a separate run-bound missions-creation subdirectory of
the existing private trace root, with the same exclusive owner-only 2 MiB/64 KiB
bounds. Keep the original four layout artifacts and their schema unchanged. No
user text, token, private path or provider data enters this new private record.

The creation fixture intercepts one loopback document navigation at / inside its
browser context and binds no listening HTTP server. All other browser egress is
refused. Fixture-owned data loaders supply explicit UI state; actual structure,
rendering and creation-form methods remain unchanged. This private browser route
does not authorize real API/provider calls or qualify server-side authentication.


## Requirement: Await loaded mission content before layout qualification (#755)

After ordinary navigation or reload, administrative dashboard cards alone SHALL
NOT establish readiness for mission/filter layout checks. The maintained isolated
browser controller SHALL wait for the exact seeded mission card and filter panel
to be visible, with the loading indicator and error display hidden, before any
four-state geometry capture or creation-shortcut activation. Preserve the existing
assertion timeout and all browser/application/lease/shutdown budgets. A failed or
permanently pending mission load SHALL fail rather than bypass layout checks.

The private deploy/missions-readiness.mjs waitForMissionsLayout(page, missionId)
helper owns this qualification-only readiness boundary. It uses browser-visible
state and the caller's seeded mission identity; it changes no application state,
public API, credentials, network policy or provider behavior. Require the mission
grid, filters, loading indicator and error display to exist: missing status DOM
cannot masquerade as hidden loading/error state. Its deterministic
browser fixture deploy/missions-readiness.test.mjs SHALL run the actual app
initialization, data-loading and rendering methods with context-local loopback
HTTP routes. No listening service or real authentication is authorized. Refuse
all unexpected egress and all writes; synthetic admin status and dashboard data
are fixture inputs, not server-authentication evidence.

### Scenario: Dashboard completes before mission loading

- **GIVEN** the actual signed-in initialization and a held mission response
- **WHEN** dashboard cards finish rendering while mission loading remains pending
- **THEN** the readiness check remains pending and the filter panel remains hidden
- **WHEN** the synthetic mission response is released
- **THEN** the unchanged app renders its seeded card and filters before strict
  shortcut geometry and ordinary keyboard open/close checks run
- **AND** missing loading/error status DOM, mission loading failure or permanent
  hold fails within the same existing
  assertion bound, with no retry, deadline increase or hidden-control exception

Exercise desktop 1280x720 and narrow 320x740. The private optional
AVIATION_MISSIONS_READINESS_OUTPUT directory retains bounded screenshots/ARIA,
readiness and negative-control results and normal owned browser closure. Preserve
original failed packaged attempts separately; controlled fixture success alone
cannot establish actual local/native packaged delivery or close #726/#717.
