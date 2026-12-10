# Flight Track Analyzer browser routes

Owner: #651 under #442. Source and controlled fixtures are distinct from actual
browser/provider/runtime and lifecycle acceptance.

Initial load, navigation buttons and browser hash history SHALL select the same
Flights, Summary, Performance or flight-detail route. Hash input is bounded to
128 characters. Detail IDs follow the retained store's twelve lowercase hex
characters, hyphen and decimal track index. Unknown, malformed or oversized
routes select Flights and replace the fragment without adding a history entry.
Known explicit navigation adds a history entry only when its fragment changes.

Selecting a different flight or leaving detail SHALL clear the previous flight's
target pattern altitude. Duplicate route notifications SHALL retain that flight's
target and editable content without another render. Summary/performance aircraft
filters remain independent of flight-detail ownership. Delayed fleet reads SHALL
check their originating render generation before changing either selection or
starting a dependent performance/summary read. Existing render-generation
fences SHALL reject late views and errors after navigation.

Capability bootstrap SHALL not replay routing or repaint an already selected
view after the user navigates. Route transitions SHALL NOT replay upload, delete,
condition, POH or AI mutations. This contract does not claim remote cancellation,
complete request-lifetime/schema coverage or a real-browser acceptance result.

Scenarios: history returns from detail to each top-level view; history changes
detail A to B; a duplicate detail hash retains A's target; invalid hashes recover
to Flights; delayed capability, list or error responses cannot overwrite a newer
selected view or its editable content.
