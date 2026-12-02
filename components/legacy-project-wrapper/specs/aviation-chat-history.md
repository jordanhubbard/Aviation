---
name: Aviation Chat ephemeral history
summary: Bounded history, detached snapshots and reserved atomic conversation operations.
kind: api
---
# Aviation Chat ephemeral history (#643)

### Requirement: Bound all retained scopes and return detached snapshots

Application-owned history SHALL retain at most128 complete user/app/conversation
scopes and8MiB charged UTF-8 bytes per process, including active reservations.
Each scope SHALL retain at most twenty turns and3MiB charged bytes. Charge each
scope128 bytes plus its JSON tuple key's UTF-8 bytes, and each turn64 bytes plus
its UTF-8 content bytes. A direct turn SHALL be an actual user/assistant role and
string of at most128KiB UTF-8. Identity admission preserves the request boundary's
256-code-unit bound, exact strings and existing omitted/empty/default alias.
These deterministic accounting bounds do not claim a hard JavaScript heap bound.

Inactive scopes expire after1800 seconds without a successful read, append, begin
or settlement, using a monotonic clock. Sweep on history operations; no timer or
unbounded tombstones. At capacity, refuse new growth rather than evict unexpired
history. No caller-supplied identity establishes authenticated ownership. Reads
and operation snapshots SHALL copy both arrays and turn objects; caller mutation
cannot alter retained data. Storage is ephemeral across expiry/process restart.
Successful normal HTTP replies SHALL expose fixed ephemeral/idle-expiry policy and
empty/retained input-history state headers, exposed to CORS consumers; empty does not assert never-existing
history. Do not silently imply durable memory or an exact reason for absent data.

#### Scenario: A returned history array or turn is changed

- **WHEN** a consumer mutates an operation snapshot or getHistory result
- **THEN** subsequent reads and atomic commits retain the original stored turns

#### Scenario: Inactive history expires and full storage refuses growth

- **WHEN** a scope reaches the monotonic inactivity boundary or capacity is exhausted
- **THEN** inactive history expires on the next operation and active reservations remain
- **AND** growth beyond the declared scope or charged-byte limits is refused without eviction

### Requirement: Reserve and settle one operation per scope without replay

Before constructing/calling the gateway, begin SHALL atomically reserve one scope
and sufficient charged bytes for its retained history plus the admitted user turn
and a maximum64KiB UTF-8 assistant reply, after the twenty-turn rolling limit.
Reserve at least the existing stored charge until settlement. Same-scope overlap
SHALL return fixed409 JSON Chat conversation busy; insufficient global capacity
SHALL return fixed503 JSON Chat history capacity unavailable, without a gateway
call, eviction or queue. Independent scopes remain independent. Active scopes
SHALL neither expire nor lose their reservation while an operation is uncertain,
even beyond the idle TTL; a hung gateway can consume bounded capacity until its
promise settles or the process restarts. No timeout or transport-abort guarantee
is added. Do not release on client disconnect and admit overlapping uncertain work.

Only a successful current reservation may synchronously publish both user and
assistant turns together. A non-string or beyond64KiB UTF-8 returned content
SHALL produce fixed502 JSON Invalid chat response, with no history commit. This
content bound is not a full provider schema/transport-response limit. Failure
before commit SHALL preserve prior turns and release the reservation in finally.
HTTP delivery may fail after a pair commits; no rollback or automatic replay is
implied. No failure SHALL trigger replay.
Settled tokens cannot commit/cancel newer operations; direct append during active
work SHALL refuse. Failed empty reservations SHALL not retain empty scopes.
The E2E synthetic path and invalid/context/unconfigured failures remain isolated.

#### Scenario: A gateway operation remains pending beyond the idle limit

- **WHEN** another request addresses its tuple after1800 seconds
- **THEN** it receives409 and cannot call the gateway or expire the first operation
- **AND** a later successful first reply commits one pair, without replay

#### Scenario: Bounded admission refuses or the gateway fails

- **WHEN** capacity is exhausted, a reply is oversized, or a dependency throws
- **THEN** the fixed HTTP category reveals no identities, content or diagnostics
- **AND** prior history remains intact and no uncertain provider call is replayed
