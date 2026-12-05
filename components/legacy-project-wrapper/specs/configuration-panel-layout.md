---
name: Retained configuration panel layout
summary: Readable shared React settings cards at narrow widths.
kind: specification
---
# Retained configuration panel layout (#753)

### Requirement: Preserve complete settings content and existing controls

The retained wrapper's shared React configuration panel SHALL keep complete
service names, categories, descriptions, configuration summaries, field labels,
environment-variable hints, documentation links, badges and existing actions
readable at desktop1280x720 and mobile320x740. Long literal words SHALL wrap
without truncation or clipping inside cards, even when document width fits.
Panel and card headers and input/action rows SHALL wrap within their container.
Inputs SHALL retain a usable width and existing secret masking.

Service cards SHALL expand and collapse by pointer, Enter and Space through
labelled buttons exposing expanded state. Each input SHALL have an associated
label. Reflow SHALL preserve drafts, focus and pending state. Saving SHALL retain
confirmation, masked configured values, sanitized failures, access-token and
read-only requirements. No deletion control or API is introduced by this repair.
The portable aviation-configuration Component continues to exclude React layout.
The maintained G1000 SettingsPage consumes this panel; Meta App consumes only its
registry. This contract does not claim other applications render the React panel.

#### Scenario: Expand a narrow service card and edit its field

- **WHEN** a pilot uses Enter or Space on a service card at 320px
- **THEN** its complete status and labelled fields remain readable and usable
- **AND** reflow preserves the focused field and its masked draft/save behavior

### Requirement: Qualify internal containment at the private fixture boundary

The maintained settings-browser fixture SHALL use the built G1000 consumer and
built shared panel, synthetic settings responses and explicit local writes only.
Its loopback ephemeral server SHALL remain private to the test and close owned
connections on completion. A synthetic long-content panel route and its bundled
script SHALL exist only inside that fixture server, with no public registration,
credential store, provider access or deployment exposure. Browser requests SHALL
be restricted to this server and the exact locally fulfilled Feedback asset.

Tests SHALL inspect text fragments and control geometry against viewport and
clipping ancestors, rather than relying only on document scroll width. Retain
desktop/mobile screenshots and geometry for initial, editing, pending, rejected,
confirmed and read-only states, including long literal names and environment hints.
Preserve existing false-success, token and read-only tests. Actual packaged and
deployed consumer acceptance, review and wider Component gates remain separate.

#### Scenario: Read a configured card at 320px

- **WHEN** a service and field contain long literal names and environment hints
- **THEN** the whole name, summary, hint and configured badge remain readable
- **AND** keyboard expansion, editing and pending save preserve focus and draft
- **AND** only a confirmed synthetic response changes the configured state
