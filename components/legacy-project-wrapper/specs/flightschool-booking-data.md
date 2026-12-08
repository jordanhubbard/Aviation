---
name: FlightSchool booking calendar data
summary: Resource identity and HTML-safe inline booking data for the retained calendar.
kind: api
---
# FlightSchool booking calendar data

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

Owner: [#653](https://github.com/jordanhubbard/Aviation/issues/653), discovered
during the source review under #652/#442.

The booking route SHALL pass structured booking blocks to its template. Each
block retains `type` (`aircraft` or `instructor`), its resource `id`, `start`,
`end` and literal `title`. The calendar SHALL highlight only the selected resource
of the matching type, using half-open interval overlap. Adjacent slots and other
resources SHALL remain unhighlighted. Both resource types can coexist; existing
instructor color precedence remains unchanged.
Changing either resource selection SHALL repaint the current calendar immediately,
without a navigation gesture, provider request or booking mutation.

The template SHALL serialize these values with Jinja's HTML-safe `tojson` filter
at the inline-script boundary. Names containing quotes, ampersands, Unicode or
script-closing markup SHALL remain data with the same decoded value. Plain JSON
marked `safe` SHALL NOT be used for this boundary.

Isolated checks SHALL exercise the actual route's block-building statements,
selected template expression and calendar source with synthetic records and a
controlled DOM. They SHALL NOT import the Flask application, access databases,
create bookings, load external resources or claim real browser/runtime acceptance.
Complete generated/template inventory, independent review, browser/provider,
platform/CI, lifecycle/current receipt and authorized delivery remain open.
