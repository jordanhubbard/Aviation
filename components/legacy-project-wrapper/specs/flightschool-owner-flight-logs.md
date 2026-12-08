---
name: FlightSchool owner flight-log reads and exports
summary: Actual owner history, honest category values and bounded complete filtered exports.
kind: behavioral-contract
---
# Owner flight-log reads and exports (#764)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Real owner history and deliberate detail reads

GET /auth/flight-logs SHALL display actual FlightLog rows whose user_id matches
the signed-in user, including administrators using this owner URL. GET
/auth/flight-logs/{log_id} SHALL display that owner's stored record and return404
for an absent or other-owner ID. Preserve native login/session enforcement before
record reads; transport identity, query owner IDs and admin status SHALL not bypass
the owner predicate. No request body or mutation is introduced. HEAD shares GET
admission without a body; automatic OPTIONS stays public and does not read logs.

Use FlightLog.user_id/pilot and the actual aircraft relation. Pilot identifies the
stored log subject; PIC/SIC are numeric hours, not additional people. Render
stored dates without browser-local or legal-logbook conversion claims. Null values
are Unknown, invalid/nonfinite/negative/unsupported binary numeric cells are
Unavailable, and actual zero remains zero. Do not sum overlapping categories as
Total Time. Expose individual recorded hour/count categories with honest units;
complete-filtered-history summaries SHALL use the same qualified numeric kernel
as the dashboard rather than duplicate its coercion/invalid-data policy. Missing
category data makes that category unavailable, without inventing a partial total.

The list SHALL project21 newest-ID-first rows and display20 with an exclusive
before cursor; no unbounded offsets or ORM history materialization. IDs are canonical
positive ASCII decimal strings through signed63-bit maximum. Accept only one value
for each recognized query parameter. Invalid/duplicated/oversized IDs or cursors
refuse400 before log reads. Preserve explicit empty, missing, limited and unavailable
states. Every supported owner row stays reachable in an unchanged dataset.

Optional date_from/date_to are canonical YYYY-MM-DD calendar dates, interpreted
against the backend's stored-UTC flight_date. Optional id_from/id_to bound the
inclusive ID range. Empty filter controls mean no filter. Reject inverted or invalid
ranges400; preserve active filters through pagination, detail-return and exports.
Ranges do not infer missing dates or repair stored values. Pagination is not a
DB snapshot: concurrent modifications can affect later reads. A cursor changes
only the visible page; history summaries and exports describe the complete selected
filter set, not just that page. No client-supplied owner or role is authoritative.
Integer category totals SHALL be exact when shown; unsupported aggregate precision
is Unavailable rather than a rounded count. Individual supported stored counts
remain available as full-range decimal strings in detail/exports.

#### Scenario: Owner isolation and complete page traversal
- **WHEN** owned fixtures include more than20 logs, foreign-owner records, full-range IDs, empty data and active date/ID filters
- **THEN** actual signed owner sessions can traverse every supported selected row and its detail while other-owner details remain404 and no record changes.

### Requirement: Share bounded projections without changing frozen candidates

Reuse and consolidate the selected #757 admin viewer into a shared School-private
data/presentation module in this new integration graph. Keep the original #757
and #763 worktrees unchanged and record exactly which donor files/specification
were copied. Preserve admin-role enforcement at admin URLs, while the owner URLs
always filter current user_id. Shared helpers SHALL receive explicit trusted scope;
no query parameter or MCP credential may select an admin scope.

SQL-bound text before Python hydration with a truncation witness: summary route120,
detail route200, airports10, weather/flight conditions50, remarks4096, approach-types
stored text1024, pilot first/last names64 each, aircraft registration20 and make/model100
each. Label displayed truncation. Never evaluate stored approach JSON or record text.
Omit unused bodies/credentials from summary queries and avoid lazy relationship reads.
Numeric eligibility SHALL be checked before casting binary/corrupt values to display
text, retaining the dashboard's NUL/invalid-UTF8 protections. Bounded query results do
not assert constant database scan time or an index. Admin and owner rendered pages
remain at most128KiB UTF8; data/read/conversion/output failure refuses503 with fixed
text and no false empty or zero success. Keep no-store/nosniff on private responses.

No Copy, edit or delete operation is admitted by this record-visibility repair.
Remove unconnected copy/modal/save scaffolding rather than fabricate historical
flights or mutate via GET. This does not settle future correction/retention policy.
The reachable CSV/PDF promises SHALL be implemented under the explicit export
contract below, rather than silently relabelled as working or deleted as a shortcut.

#### Scenario: Actual stored values stay literal and scoped
- **WHEN** selected records contain markup-looking names/notes, oversized fields, missing relations or malformed numeric storage
- **THEN** bounded literal values and explicit Unknown/Unavailable/Truncated states are shown without extra pilot identities, data mutation, script execution or credential hydration.

### Requirement: Export complete selected sets with explicit refusal limits

GET /auth/flight-logs/export?format=csv|pdf SHALL export the complete owner/date/ID
filtered set in newest-ID order, independently of the visible before cursor.
Default csv is allowed; reject unsupported/duplicated formats400. The first version
admits at most1000 selected entries and512KiB encoded output. A row-count witness,
field/total budget or rendering failure SHALL refuse the complete export with a
fixed400/413/422/503 response as appropriate, never silently sample or send a
partial file labelled complete. Filter controls allow smaller date/ID ranges so
all supported records remain reachable/exportable; the UI states these limits.

Export queries SHALL stream bounded projected rows with a running budget rather
than hydrate1000 unbounded ORM records at once. Preserve full admitted field text;
viewer truncation prefixes SHALL not be exported as if they were complete stored
values. Oversized/unsupported data refuses explicitly. No date/status/person or
combined-hours inference is introduced. Exports are readonly, never poll providers
or change a record. Do not promise an atomic snapshot across unrelated page reads;
record the export selection/time boundary and qualify its consistency behavior.

CSV SHALL be UTF8, structurally escaped, with fixed labelled columns and explicit
unknown/unavailable values. Spreadsheet-sensitive text SHALL be rendered safely,
with a declared reversible guard marker instead of executable formula cells or
undisclosed data replacement. PDF SHALL be a genuine application/pdf attachment
with readable paginated layout, embedded qualified fonts and literal text. Detect
unsupported glyphs/layout/budget before sending a successful file; never replace
text with unrelated glyphs, boxes or an incomplete report silently. Pin renderer
and font identities and qualify accented/non-ASCII text, extraction and rendered
pages. Unqualified font coverage remains an explicit acceptance gap, not a success.

#### Scenario: Complete bounded export or honest refusal
- **WHEN** a signed owner deliberately requests CSV/PDF for a selected set
- **THEN** every admitted selected row is exported with its actual field/unit/owner semantics, or the complete download is refused visibly without partial success; foreign-owner rows never enter the artifact.

### Requirement: Register, retain evidence and complete delivery gates

Extend the existing school v1 OpenAPI GET/HEAD/OPTIONS operations for owner list,
detail and export, plus the consolidated admin reads. Declare query/ID/range/schema,
auth/ownership, no-body, limits, fixed error, attachment and MIME behavior. Preserve
catalog/resource/describe/request discovery, private-origin binding, explicit service
credentials and namespace cookies. MCP transport credentials do not grant a School
account. No new per-operation rate limiter is introduced; preserve ingress behavior
and upstream429/Retry-After. MCP buffers at most4MiB and does not relay streaming/WebSocket; qualify
binary PDF/base64 and CSV envelopes separately from direct/gateway HTTP. Do not
promise raw-body capacity equal to an outer serialized MCP envelope limit.

Use actual selected models/controllers/session/CSRF/templates in owned SQLite and
real loopback transports/browser/PDF artifacts. Preserve missing-route/data/UI
preimages and failed preparations honestly. No normal app/config/database/account,
aviation-provider credential, paid retry, calendar, phone/RF or production activation
is part of those fixtures. Current source/state/harness/authority, independent code review and explicit caller narrative
review, full retained/current receipt, exact hosted CI, native/protected delivery and
#652/#442 acceptance remain separate gates. Do not close #764 after only list/detail
while the advertised export or summary contract remains unimplemented/unqualified.

#### Scenario: Discover actual owner operations and preserve roles
- **WHEN** owned consumers discover School schemas/resources/tools and call actual HTTP/MCP reads/exports
- **THEN** operation schemas and equivalent data/auth/error/download behavior are observed without real-provider or mutation effects, while independent/native/deployed acceptance remains unproved.

### Requirement: First PDF renderer and CSV wire policy

Pin ReportLab5.1.3 with its Pillow>=13.0.0 floor and bundle unchanged DejaVuSans
and AR PL UMing fonts with complete distribution notices and SHA256 identities.
PDF SHALL use character-coverage checks and literal left-to-right horizontal text
for supported Latin, Greek, Cyrillic, Han and Kana. Combining marks, bidi controls,
complex-script shaping, missing glyphs and unsupported control characters refuse422;
this first renderer does not claim arbitrary Unicode shaping. CSV preserves supported
UTF8 without that PDF glyph restriction. Invalid UTF8 and unsupported C0 controls
refuse422. Refusal is visible, not a blank, replacement-glyph or sampled success.

Each full exported text field is limited to8192 UTF8 bytes and the complete decoded
selection to512KiB, in addition to the final512KiB wire limit and1000-row witness.
PDF also caps200 pages, with readable wrapping and repeated headings/page numbers.
The single export SELECT is streamed in bounded batches; page and export requests
are independent observations, not a cross-request database snapshot. Include export
UTC time and active filters. CSV has fixed metadata columns unknown_fields,
unavailable_fields and guarded_fields. Prefix spreadsheet-sensitive text (leading
apostrophe, whitespace/control or =,+,-,@ after leading whitespace) with one ASCII
apostrophe; guarded_fields names exactly the affected columns, so removing that one
prefix from those columns recovers their original text. Leading whitespace includes
supported Unicode spaces, including U+00A0 and U+2003,
even before ordinary text. Guarding and formula-prefix detection SHALL use the same
Unicode whitespace classification; the empty string SHALL remain unguarded.
Admitted stored empty text SHALL remain empty and absent from unknown_fields;
only SQL NULL is Unknown. A database substring result SHALL not collapse these states.
Missing/unsupported numeric cells use Unknown/Unavailable with explicit metadata; no partial category sum or
field truncation is exported. CSV delimiters, quotes and line breaks use standard
quoted fields. Owner IDs, foreign keys and supported integer counts remain decimal
strings, without browser-number conversion. PDF text is a readable report, not a
byte-for-byte substitute for CSV, and states its wrapping/control presentation.

Vendored font payloads and their full licenses/manifest SHALL live at the owning
School application's vendor/flight-log-fonts boundary, separate from app/ function
source selectors. Retained-source/package custody SHALL still include every font,
license and manifest file; pin their hashes and qualify actual embedded subsets.
Do not weaken the function-source census's existing512KiB per-file or8MiB aggregate
limits to treat a21MiB TTC as analyzable application functions. The Docker application
copy includes vendor/. Function-census consistency never proves font, renderer,
semantic or whole-application acceptance.

#### Scenario: Qualified font coverage and complete literal export
- **WHEN** owned selected records contain supported accented, Greek, Cyrillic, Han and Kana text, long wrapped records, spreadsheet-sensitive cells, malformed UTF8 or unsupported PDF shaping
- **THEN** complete admitted CSV/PDF downloads preserve the declared field semantics and guards, PDF embeds the identified licensed fonts with readable pages/continuation identity, and unsupported or over-budget selections refuse wholly without replacement text or a partial file.
