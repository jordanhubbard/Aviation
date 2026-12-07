# W&B reference-candidate packs

The offline maintenance command bootstraps a **pristine W&B catalog** in an
explicitly selected aircraft-library Store. It creates ordinary source, type,
configuration and planning-estimate records. Use the maintained private W&B page
and CRUD APIs to inspect, edit, associate retained originals and record reviews.
It has no HTTP/MCP endpoint, startup hook, provider or network fetch.

From `components/legacy-project-wrapper/implementation/apps/flight-planner`:

~~~sh
python scripts/wb_reference_pack.py plan reference/wb-candidates.json
python scripts/wb_reference_pack.py apply reference/wb-candidates.json \
  --store-dir /absolute/path/to/explicit-library \
  --expected-sha256 <pack_sha256-from-plan>
~~~

Use the project's configured Python environment. Plan opens no Store. Apply checks
the exact supplied bytes before opening the explicitly named Store. The command
never reads a normal Store path from environment settings. The CLI initializes
the existing library/catalog schemas only for that selected path. Existing
aircraft-library documents and unrelated tables are preserved.

The authored pack is
`components/legacy-project-wrapper/specs/data/wb-reference-candidates.json`.
The application `reference/wb-candidates.json` resource is its derived copy.
From the implementation root, `make sync-weight-balance-reference-pack`
regenerates that copy and `make check-weight-balance-reference-pack`
verifies byte identity. Neither target fetches data or runs during app startup.

The representative pack has 61 ordinary candidate records: 33 source/page
records, nine ICAO types, eleven configurations and eight planning references.
Types are C172, DA20, DA40, DA42, DA62, BE36, PA44, SR22 and TBM9. It covers
trainers, touring piston aircraft, twins and a small turbine; individual records
remain incomplete and none is a measured-tail population mean.

| Context | Captured data | Unresolved or deliberately separate |
| --- | --- | --- |
| C172S NAV III KAP 140 Normal | SDK-consistent sample geometry, four seats, baggage group, two main tanks, paired handbook empty example | Training Information Manual and serial ranges; actual load positions and separate zero-fuel applicability |
| SR22 Perspective 3400 lb, four seats | Datum/CG envelope, stations, usable/unusable fuel and imbalance | No 3600 lb substitution or conditional fifth seat; actual empty and other mass-limit applicability |
| DA42 NG Rev. 8 base | Union of forward/aft CG knots, standard baggage group, main tanks and imbalance | Raised-mass modifications, optional baggage/auxiliary/de-icing systems excluded; ramp, density and compatible empty context unresolved |
| PA44-180 VB-860 | Four seats, mass/CG/arm references, dual nacelle tanks | Naturally aspirated context only; blank empty row is not a fabricated empty reference; zero-fuel/convention/crew applicability |
| DA40 NG / XLT | Separate four-seat, empty, takeoff, fuel type and US GPH references | NG and XLT are not pooled; position, topology and remaining limits unknown |
| DA62 | Standard-without-options reference and separate optional seven-seat context; total-aircraft cruise rate | No uncorrected empty transfer to the seven-seat option or invented tank topology |
| TBM 960 PIM | Six-seat initial arrangement, pilot position, station/baggage references, handbook empty example | Seat-removal corrections, complete envelope/fuel and datum/convention context |
| DA20i and G36 | Published without-options/basic empty and mass references | Empty position/geometry missing; original dual-unit conflicts retained |

All sources retain original URL/SHA256, actual retrieval timestamp, physical
page, printed revision/section and shared-original lineage. The C172 and TBM
empty examples remain handbook examples; the DA42 example keeps an explicit
unresolved equipment/datum/convention binding. The DA40 NG and XLT cruise-planning
references retain separate engine/fuel/power conditions. Aggregate brochure fuel
capacities are retained in source notes rather than turned into fabricated tanks.
Missing limits are not changed into zero or not-applicable entries.

The pack does not carry host-local document/index IDs or review receipts. After
import, associate a source with its retained original and exact extraction/page
identity through the existing editor. Review variant, installed seat count,
datum, empty convention, station/table relationships and complete limits before
using the data. The normal calculation gates still refuse to declare a numeric
fit from incomplete or unqualified records. No source admission or flight
eligibility follows from import.

This private command is authorized by the invoking operating-system account's
access to the selected files; it exposes no network listener or transport
credential. New Store directories retain the library's private creation defaults.
There is no HTTP request rate window at this maintenance boundary. The fixed byte,
record, domain and transaction bounds apply per invocation, and existing public
HTTP/MCP authentication, rate and payload rules are unchanged.

The closed JSON format is `aviation/wb-reference-pack@1`: root fields are
`schema_version`, `title`, and `records`; each record has `key`, `kind`, and
`data`. An earlier record is referenced with a sole-key
`{"record_ref":"earlier-key"}` object in the existing record field. At most
128 records and 1 MiB raw UTF-8 JSON are accepted. Ordinary domain validation and
reference/identity rules apply. The bootstrap permits only unreviewed candidates
and published-typical or handbook-example estimates; measured observations,
tails, empty records, missions and manual assumptions are refused.

Plan returns normalized values and deterministic record IDs derived from the
exact pack SHA256 and record key. Apply commits the complete pack atomically only
when the W&B generation, record ledger and review ledger are pristine. Repeated
imports, edited/deleted catalogs, stale pack hashes and conflicting identities
are refused; there is no overwrite or automatic retry. Subsequent changes belong
to the ordinary CRUD API/forms.

A reported `write-unconfirmed` outcome has exit status 3 and includes the
deterministic record IDs. Read them back from the selected Store through the
normal catalog before taking any further action. A generic refusal has exit
status 2 and does not invite blind resubmission. Preserve the exact pack and
plan for that readback.

Qualification uses owned directories and real SQLite transactions, including
mid-import abort and post-commit observation loss. The maintained browser driver
`frontend/e2e/wb-reference-pack-acceptance.mjs` imports into its own loopback
fixture Store using this CLI, reads back all IDs/data through the existing API,
and inspects desktop/narrow record forms and incomplete reverse-search results.
It does not fetch the pack's public source URLs or grant reviews.
