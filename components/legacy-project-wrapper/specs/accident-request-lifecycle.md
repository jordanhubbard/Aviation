---
name: Accident Tracker browser read ownership
summary: Current request and presentation ownership across list, suggestions, citations, detail and polling.
kind: api
---
# Accident Tracker asynchronous read ownership

Owner: Accident Tracker retained UI, #647 under #442. This private browser-state
contract adds no HTTP/MCP operation or public service API.

### Requirement: Publish only for the current read owner and target

Each browser list, airport suggestion, citation expansion, selected-detail,
filter-options and sync-status read SHALL own its component/effect lifetime.
Supersession, filter reset/clear, target change/collapse and unmount SHALL revoke
that owner's publication before later fetch/body success, rejection or cleanup
can affect rows, suggestions, selection, loading, errors or reporting. Signal
owned transport cancellation and cancel owned debounce/poll timers; no abort or
timeout establishes network/remote settlement and no request is replayed.

A new event-list filter request SHALL clear prior errors and old rows/selection/
citation state while its visible loading state belongs to that new request.
Only that request may publish its result or stop loading. Late old failures SHALL
not report against the newer query. Airport input changes SHALL immediately
invalidate old suggestions and pending debounce work, including the blank/Clear
case. No older suggestion may repopulate a cleared or newer input.

Opening either citation expansion or modal detail SHALL revoke the other
presentation's hydration owner, so two active read lanes cannot overwrite the
same row after ownership moves between them. The detail row SHALL handle Enter
or Space only when the row itself is the event target. Descendant citation
buttons and links retain their own keyboard activation and SHALL NOT open the
row modal through a bubbling key event.

Citation expansion and modal hydration SHALL bind the exact requested event ID
and original read owner. A different target, collapse/close, list filter change,
unmount or A-to-B-to-A selection SHALL not admit an older completion, even when
transport ignores abort. A mismatched detail response ID SHALL fail the current
hydration without modifying any row. Cached current citations remain usable;
these rules do not add provider schema admission or persistent state.

Sync polling SHALL revoke the preceding poll's publication when a new poll
starts and stop its timer/transport on unmount. Initial filter-options reads
SHALL also revoke publication on unmount. Preserve the existing poll/debounce
cadences and all domain calculations, source provenance and persistence rules.

#### Scenario: An old filter response arrives after a newer response

- **WHEN** query B replaces A and A later succeeds, rejects or finishes its body
- **THEN** only B controls rows/loading/error state; A cannot publish or report

#### Scenario: Cleared airport or closed event work finishes late

- **WHEN** suggestions/citations/detail work ignores cancellation
- **THEN** it cannot restore stale options, overwrite another event or end that
  event's loading state; only a fresh explicit target may start another read


#### Scenario: Keyboard activation belongs to the focused citation button

- **WHEN** Enter or Space activates a citation button inside a detail row
- **THEN** citation expansion owns the resulting read and the detail modal stays closed
- **AND** keyboard activation on the row itself still opens the detail modal
