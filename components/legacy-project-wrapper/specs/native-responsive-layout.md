---
name: Native responsive content
summary: Complete literal content and accessible local scrolling in narrow retained views.
kind: specification
---
# Native responsive content (#743, #744, #745)

### Requirement: Preserve complete readable content in narrow application views

The retained Planner Airports forecast, FlightSchool noncalendar pages and
ForeFlight upload page SHALL preserve complete literal values and all existing
controls at desktop1280x720 and mobile320x740. Do not hide document overflow,
truncate content, widen the viewport, change provider behavior or weaken existing
calendar, state, authorization or lifecycle contracts.

Planner forecasts SHALL use a labelled, keyboard-focusable local horizontal
scroll region when all five columns cannot fit. Preserve date, high/low,
precipitation and wind headings, zero values, missing-value marks, loading/error
states, complete literal airport names, airport selection and favorite actions.

FlightSchool booking detail/check-in/status action rows SHALL wrap, including
complete long aircraft/student labels. Profile names/email SHALL wrap literally.
The existing squawks, maintenance types, weather minima and waitlist tables SHALL
use labelled, keyboard-focusable local scroll regions. Keep forms, validation,
links, selected values and every table cell unchanged. Booking dates SHALL stay
readable against their actual header background. Changes SHALL stay scoped
to these pages; booking calendar identity and scrolling retain their own contract.

ForeFlight SHALL wrap the entire selected CSV filename within the upload card,
preserving selection/reselection, CSV validation, processing and existing privacy
wording. It SHALL remain possible to read every filename character.

The maintained private remote E2E adapter SHALL check document width after named
states settle, exercise local table scrolling, verify nonempty forecast values
including zero/missing values, and retain full literal filename/profile content.
Private stdout aviation/responsive-layout@1 contains app/screen/viewport and
numeric document geometry only. No HTTP/MCP operation or runtime API is added.
Actual native acceptance, independent review and deployed delivery remain distinct
from source tests and local browser controls. Retain failed preimages.

#### Scenario: Inspect a complete narrow airport forecast

- **WHEN** a pilot selects an airport with a long name and populated daily forecast
- **THEN** the full name wraps and all five forecast columns remain accessible
- **AND** keyboard scrolling reaches the last column while the document fits320px

#### Scenario: Read a narrow school profile and flight detail

- **WHEN** synthetic signed school pages contain long identities and flight data
- **THEN** profile text and flight actions wrap, header dates remain readable,
  and each wide table has its own labelled keyboard scroll region
- **AND** every value, action, form and calendar contract remains preserved

#### Scenario: Select and replace a long logbook basename

- **WHEN** a pilot selects and then replaces a CSV with an unbroken long basename
- **THEN** every selected filename character remains readable within the card
- **AND** selection, validation, processing and privacy wording stay unchanged
