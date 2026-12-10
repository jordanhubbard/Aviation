# FlightSchool audit-record visibility

Owner: [#654](https://github.com/jordanhubbard/Aviation/issues/654), under #652/#442.

Both the listing and individual change read SHALL retain login and admin-role
enforcement. Listing SHALL read at most51 summary rows, display at most50 in
descending record-ID order and offer deliberate older navigation using the last
displayed ID as an exclusive cursor. A cursor is one canonical positive decimal
integer no larger than signed64-bit maximum; malformed/duplicate cursors refuse
before database access. There is no full-table count or unbounded offset.
Concurrent insertion/deletion does not imply a snapshot or complete historical
retention. Summary queries SHALL omit changes and unrelated user/credential data.

Display the actual `created_at` field, with explicit unknown timestamp/user
fallbacks. Distinguish an empty admitted page from an unavailable read. Read
failures SHALL use fixed diagnostics without publishing dependency exceptions.
Responses containing audit data SHALL use `Cache-Control: no-store`.

An explicit View Changes gesture SHALL read only its authenticated record's
separate JSON endpoint. The database projection SHALL bound the JSON text before
loading it into Python, using at most16385 characters as a limit witness. The
viewer admits at most16384 characters/65536 UTF8 bytes and128KiB serialized
response bytes,8192 value nodes and depth64. Oversized or malformed/nonfinite JSON remains stored unchanged
and visibly unavailable to this viewer; it SHALL NOT be silently truncated.

Changes SHALL never be embedded in executable HTML attributes. Bind each button
to its separately escaped same-origin record URL and display decoded changes
through `textContent`. Keep record identity, loading, missing, limit and failure
states visible. Closing or selecting another record SHALL fence late reads.
Permit only one unsettled fetch/read/cleanup operation; an intervening gesture
can abort/fence it but must request another explicit gesture after settlement.
No mutation or automatic replay is involved. Bound browser response reads to
128KiB and1024 chunks; cancellation/cleanup does not establish remote settlement.

Checks SHALL compose selected actual route/decorator/model source with a fresh
in-memory database and controlled template/DOM fixtures. No existing database,
Flask application/configuration, credentials or providers may be loaded. This
qualification is separate from independent review, real browser/full consumer,
database/runtime/platform/hosted CI, lifecycle/current receipt and delivery.
