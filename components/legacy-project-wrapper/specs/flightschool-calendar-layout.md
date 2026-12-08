---
name: FlightSchool calendar layout and selection
summary: Readable seven-day navigation and selection in a contained mobile calendar.
kind: api
---
# FlightSchool calendar layout and selection

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

Owner: [#716](https://github.com/jordanhubbard/Aviation/issues/716).
This private browser UI contract adds no HTTP/MCP operation. Preserve the
[booking data contract](flightschool-booking-data.md), including typed identity,
safe inline JSON, instructor precedence and half-open booking overlap.

## Requirement: Readable contained week

The calendar SHALL keep all seven days and readable, unbroken day/time labels.
On narrow screens, only a labelled, keyboard-focusable calendar region SHALL
scroll horizontally; the document SHALL fit the viewport. Navigation controls
SHALL remain legible and explicitly non-submitting. Do not shrink text or hide
days to claim containment.

### Scenario: Narrow calendar navigation

At390x844 and desktop width, inspect actual label/cell geometry, screenshots and
accessibility. Reach every day, including Saturday, through the scroll region.
Keyboard scrolling SHALL work without clipping labels or losing focus.

## Requirement: Stable interaction and draft

Redraws during selection, week navigation and resource changes SHALL preserve
horizontal scroll and relevant focus. Keep the inclusive selection endpoints and
existing duration calculation. Resource and week changes SHALL preserve draft
resources, notes and start/end/duration fields. Selected and booked states SHALL
remain distinguishable together, without changing booking color precedence or
restricting selection of booked cells.

### Scenario: Last-day selection and repaint

Scroll to Saturday, select a range and change resources. Assert no scroll jump,
unchanged draft fields, correct occupied colors and a visible selection cue.
Navigation SHALL NOT submit a booking or modify database rows.

## Requirement: Mouse and touch selection

Preserve desktop mouse dragging. Touch SHALL support tap-start/tap-end range
selection while allowing ordinary horizontal panning. A pan/cancel SHALL NOT
select a range; compatibility mouse events after touch SHALL NOT replace it.

### Scenario: Touch range and pan

Use actual touch input on a narrow viewport to select start/end slots and pan to
another day. Verify range/duration, draft preservation and absent booking POSTs.
Use mouse input independently to verify drag selection.

Maintained synthetic-DOM tests cover state and event rules, not layout or real
touch/browser acceptance. Actual browser geometry, traffic and unchanged tagged
SQLite rows remain separate evidence. Qualify cleanup through the current common
broker; preserve prior refused runs and do not relax shutdown guards.

## Requirement: Complete selected interval summary

Follow-up owner: [#734](https://github.com/jordanhubbard/Aviation/issues/734).
The visible selection summary SHALL display the exclusive end of the complete
selected duration, in the same browser-local date/time format as its start.
One inclusive half-hour slot therefore displays a thirty-minute interval.
Multiple and reverse selections SHALL include the final slot, including date
rollover and offset-normalized instants. Preserve the existing inclusive calendar
callback/hidden endpoints, duration calculation, form submission and draft fields.
This presentation correction adds no HTTP/MCP operation or new callback API.

### Scenario: Inclusive slots and exclusive displayed end

Select one slot, multiple slots and the same range in reverse using actual browser
input. Assert the rendered summary and duration, inclusive hidden endpoints,
unchanged notes/resources and absent booking POSTs/database changes. Exercise the
actual rendered callback separately with explicit offset-bearing instants at a
date boundary; that synthetic callback case does not imply pointer access outside
the calendar's rendered operating hours.
