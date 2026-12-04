---
name: Shared browser utility placement
summary: One normal-flow placement owner for explanation and feedback adapters.
kind: specification
---
# Shared browser utilities

The common explanation SDK browser adapter owns one `aviation-utilities` navigation
landmark labelled Aviation tools near the start of the page, in normal document
flow. Reuse the existing explanation host and feedback button; do not duplicate
their clients, state machines or provider operations. Applications retain their
content, roots and scrolling model. Shared tool triggers SHALL not use fixed or
absolute positioning over application content. This applies to all twelve
maintained application consumers, not only the first qualified pages.

### Requirement: Tools occupy their own readable page space

The shared toolbar SHALL reserve its own normal-flow space, contain both tools
when both assets are available, wrap at narrow widths and expose labelled,
keyboard-reachable controls. Shared trigger and dialog-action targets SHALL be
at least44px high. Both modal dialogs SHALL fit within the current viewport,
retain bounded internal scrolling rather than clip edges/actions, and avoid
horizontal content overflow. Application flex layouts SHALL retain their full
content width.

#### Scenario: A pilot reads and edits a long mobile conversation

- **WHEN** the page, chat and saved recovery copies scroll normally
- **THEN** Explain and Feedback occupy separate page space rather than covering
  any conversation text, input or clear/recovery control
- **AND** keyboard focus can reveal either tool and return from its modal dialog

### Requirement: Asset loading preserves original modal state and focus

The explanation browser adapter SHALL mount its original open ShadowRoot host
directly into its owned toolbar, retaining its original DOM references throughout
the page lifetime. The existing feedback asset keeps its original button and
body-owned modal dialog. The SDK may adopt only that original direct-body button
into its toolbar, preserving its focus if it was focused. It SHALL never move or
replace either original modal dialog or an open explanation host. Preserve each
dialog's context, transcript, edited question/feedback, pending request and focus
when the other asset arrives. Do not steal unrelated application focus.

Use one bounded direct-body child-list observer only while awaiting feedback;
disconnect it after original-button adoption. Do not observe application subtrees,
retain mutation payloads, poll or acquire a new network dependency. Existing
feedback assets require no new event/API to join the shared toolbar. If feedback
is absent, the SDK toolbar still exposes Explain. If the SDK is absent, Feedback
remains reachable in normal document flow. Singleton guards prevent duplicates.

#### Scenario: Feedback loads while an explanation is open

- **GIVEN** the explanation dialog contains a selected decision, transcript and
  edited follow-up in its original toolbar-owned host
- **WHEN** the delayed feedback script initializes
- **THEN** only its original button joins that toolbar; the explanation host,
  original modal state, follow-up and focus remain unchanged
- **AND** adoption causes no new provider request

#### Scenario: The SDK loads while Feedback is open

- **GIVEN** the original feedback dialog contains an edited unsubmitted comment
- **WHEN** the SDK mounts its toolbar and adopts the original feedback button
- **THEN** the original feedback dialog, comment and focus remain unchanged
- **AND** explicit close returns focus to the same now-toolbar-owned button

#### Scenario: Either script is first or one is unavailable

- **WHEN** the assets load in either order or either asset is absent
- **THEN** available controls remain usable in normal flow, without duplicate
  toolbar, host, button or client
- **AND** unrelated application focus, content and state remain unchanged

### Requirement: Preserve existing explicit transport and admission

This private DOM integration adds no HTTP/MCP endpoint, service, credential or
public browser method. Existing explanation browser methods, registered service
discovery, direct/gateway/MCP authorization, rate/payload bounds, cancellation and
feedback receipt/confirmation behavior SHALL remain. Initial placement, adoption,
focus and scrolling SHALL not invoke provider or feedback submission operations.

#### Scenario: A pilot closes a submitted feedback form

- **WHEN** an isolated acknowledged submission shows its issue receipt
- **THEN** Close retains that receipt and prevents accidental resubmission
- **AND** a new explicit opening starts the existing fresh form behavior

### Requirement: Qualify shared consumers at the scope claimed

Use actual shared assets and maintained Meta App launcher/tabs and Tracker,
desktop and320px mobile reading/focus/primary flows, then the other affected
maintained consumers. Preserve original failing geometry and load-order/modal
controls, screenshots/accessibility structure, requests/errors and normal owned
cleanup. Synthetic owned local services are the only provider/feedback targets.
The candidate native mobile browser adapter SHALL use320x740 for all twelve
consumers, with desktop1280x720, and record those actual dimensions in its
geometry evidence. Preserve older390px evidence at its original revision; it
does not substitute for the new narrow cell. Two passing apps cannot close the
twelve-consumer obligation. Retain native Mac,
actual provider/account, independent review, protected delivery/deployed readback
and broader native Component acceptance as separate gates.

#### Scenario: A shared asset passes two consumer checks

- **WHEN** Meta App and Tracker qualify but other maintained consumers have no
  current compatible artifact evidence
- **THEN** record that scoped progress and keep shared delivery/acceptance open

## Private qualification boundary

`deploy/utility-layout.mjs` exposes one DOM-read-only
`assertUtilityPlacement(page, contentSelector)` to the maintained and isolated
browser callers. Its caller owns the page and supplies a fixed first-party
content selector. Return bounded toolbar/trigger/visible-content geometry with
no application text, credentials or provider data; refuse missing/duplicate
toolbar or tools, non-flow positioning, undersized targets, horizontal overflow,
visible trigger occlusion and tool/content intersection. It does not focus,
scroll, click, fetch or change the page. Modal transport/focus checks remain the
separate explicit synthetic flows above. This private Node interface has no
HTTP/MCP exposure. Predecessor selection in the browser fixtures is diagnostic
only and cannot qualify the current artifact.

The isolated image controller SHALL additionally read the existing
`/api/explain/widget.js` route and compare the exact bounded candidate SDK asset
bytes. The Meta App image SHALL also serve the exact existing `/feedback-widget.js`
bytes; fulfilling the hosted script from controller source does not establish
image custody. These are safe static reads on caller-owned loopback fixtures,
not provider/credential operations or new application APIs. The private stdout
record `aviation/utility-assets@1` contains app identity, SDK SHA256 and optional
Meta feedback SHA256 only. `aviation/utility-layout@1` contains app identity,
declared viewport and the bounded read-only geometry above. Neither private
record authorizes execution, changes reachability or carries application text.

### Requirement: Application modality retains an explicit decision action

An application-owned modal may cover background utilities according to its modal
semantics. Do not raise the background toolbar over that modal or move the SDK
host. If the selected decision exists only within the modal, provide a labelled,
at-least44px in-modal action through the existing public `explainDecision` API.
Reuse the same bounded current facts/question and existing provider lifecycle;
do not copy a client, retain an independent conversation or send on mount/rerender.
Closing the shared explanation SHALL restore focus to that original in-modal
invoker while leaving the selected event and application modal unchanged. Closing
the application modal restores access to the shared Feedback control. Missions
briefs use the equivalent existing `AviationExplain.open` browser entry and one
shared attribution question; their page-scoped provider remains registered.

The shared trigger remains unavailable when no context provider is registered.
Qualification SHALL distinguish that existing unavailable state from occlusion.
The private read-only geometry helper accepts an optional
`{ explanationAvailable: false }` expectation only for a genuinely hidden SDK
trigger. It still checks the original toolbar/host/Feedback identities, flow,
target size, hit testing, viewport bounds and content separation. Default checks
still require both tools. Never use this option to ignore a visible covered tool.

#### Scenario: Explain the selected Accident Tracker event inside its modal

- **GIVEN** closing a prior event leaves the original shared host and Feedback
  bar, with the explanation trigger hidden after provider disposal
- **WHEN** a pilot selects an event and activates Explain selected event inside
  its detail modal
- **THEN** the original SDK dialog uses that event's unchanged bounded facts and
  attribution question through the existing explicit request/follow-up contract
- **AND** closing it restores focus to the same in-modal action and preserves
  event detail; closing event detail restores background Feedback access

The private native adapter measures background toolbar layout before opening an
application modal: context-free/hidden for Accident Tracker, available for Missions.
It then measures and activates the real first-party in-modal action.
`aviation/utility-invocation@1` records app, viewport, fixed action label, bounded
button geometry, activation kind and confirmed focus return only. It contains no
event facts, provider/credential data or authorization and has no HTTP/MCP surface.


### Requirement: Long source provenance fits narrow readable content

The existing Meta-hosted aviation-data-panel owns its source/provenance text
wrapping (#742). Long literal provider identifiers and attributions SHALL wrap
within their existing panels at320px, including paragraphs outside record
articles. Preserve every character, source relationship, inner table scrolling
and existing API/auth/rate/payload semantics. Do not hide document overflow,
truncate metadata or change application container widths to mask the defect.

#### Scenario: A narrow route review includes long source provenance

- **WHEN** the actual shared widget renders route/reference/source results with
  a long unbroken literal provider identifier at320px
- **THEN** the complete identifier remains available and the document fits the
  viewport, with data tables retaining their own internal scrolling
- **AND** original source values, explicit requests and synthetic fixture-only
  isolation remain unchanged

Extend the existing aviation-data.test.mjs browser acceptance rather than create
a parallel renderer. Its private optional AVIATION_DATA_BROWSER_OUTPUT selects an
exclusive operator artifact directory; AVIATION_DATA_ASSET_PREDECESSOR_PATH selects
one retained local script only for diagnostic reproduction and cannot qualify the
current asset. Capture the actual mobile geometry, PNG and AX before asserting
containment. All provider operations in this test remain intercepted synthetic
routes. The current Meta image SHALL additionally serve byte-exact existing
/aviation-data.js; aviation/utility-assets@1 adds aviationDataSha256, non-null for
that hosted Meta asset and null for other applications. No route is introduced.

The Missions adapter owns the private same-page configuration interface AviationMissionApp.explanationQuestion(): string. The original HTML registration and explicit brief action share its fixed attribution question. It has no parameters, mutation, network/credential effect, HTTP/MCP exposure or new public SDK export; existing synthetic startup/native invocation checks qualify this private boundary.

### Requirement: Measure normal in-modal actionability

Before measuring an in-modal action, qualification SHALL perform ordinary browser
actionability with natural scrolling and no activation. Preserve44px minimums,
viewport bounds and ancestor clipping checks after actionability settles; then
activate the original action exactly through the existing request/focus contract.
Do not force clicks, bypass hidden/disabled/covered controls, increase timeouts or
skip genuinely unavailable context. A scrollable long title is valid only when
its action can become fully visible in its real ancestor scrollports.

The private deploy/modal-action.mjs `assertModalAction(action, viewport)` helper
returns the measured rectangle or rejects on standard actionability, undersizing,
viewport escape or ancestor clipping. It has no runtime service exposure or
credential effects. Its browser controls use the real Missions script and loaded
CSS cascade, plus hidden, disabled, covered and undersized negative controls.

#### Scenario: Natural scrolling reveals the original modal action

- **GIVEN** a long selected mission brief at320x740
- **WHEN** standard trial actionability scrolls its Explain action into view
- **THEN** no explanation request is sent, and size/viewport/ancestor checks pass
- **AND** hidden, disabled, covered, undersized or ancestor-clipped actions refuse


### Requirement: Shared aviation-data tables own a readable palette

The existing Meta-hosted aviation-data-panel owns its light table presentation
(#748), including readable table headers and values when an embedding document
uses a dark body palette or legacy quirks mode. Every ordinary table-text color
SHALL have at least 4.5:1 contrast against its painted background, following
[the W3C normal-text contrast criterion](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).
Retain every column, literal source relationship, unit, zero/missing distinction,
and the existing bounded keyboard-scrollable table region. Do not change a host's
document mode, hide records or disable the widget to satisfy the check. This is an
existing rendering boundary, with no new HTTP/MCP or public browser operation.

#### Scenario: A dark quirks host embeds the shared table

- **GIVEN** the actual widget and the maintained Weather host's dark CSS
- **WHEN** modeled-wind data renders at desktop and 320 px, in standards or quirks mode
- **THEN** all headers and values remain present with readable foreground/background contrast
- **AND** light-host controls, literal data and explicit request ownership remain intact

Use the existing aviation-data browser suite, fixture routing and artifact option.
Record actual document modes and computed colors, complete table content and
bounded viewport screenshots/accessibility structure. A controlled preceding source
must expose the failing dark-host case; unchanged native cases are not retried.
