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
