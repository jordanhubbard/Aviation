# Static application source audit

Status: partial. The owning issues are [#650](https://github.com/jordanhubbard/Aviation/issues/650) and [#442](https://github.com/jordanhubbard/Aviation/issues/442); the reader contracts also retain #639, #646, #648, #649 and #652. Artifact transport is tracked in #708.

The [maintained packet](../../components/legacy-project-wrapper/implementation/scripts/application-function-audit.json) admits the complete declared source unions of all twelve applications: 708 authored files and 5,076,170 bytes. This is current membership, byte identity and bounded syntax/reader evidence. A declared union is not a discovered whole-product dependency graph, and static counts are not semantic, domain, generated-code or runtime proof. Historical unpublished packets remain historical. The #774 refresh adds the owned administrator-booking module and shared booking table, updates seven existing School entries, and preserves the accumulated maintenance, aircraft, account, scheduling, log and cancellation witnesses. The other eleven application entries remain unchanged from parent `78e27dbcbaaff03fb2426deaf08ff171f167935a`; #647 records the earlier Accident Tracker ownership and keyboard refresh.

FlightSchool remains in `pendingTemplateApplications`: its 90 templates and 27 opaque image identities are included, but generated function/execution coverage remains unproved. Current template observations include 472 unparsed candidates and 3,330 unclassified fragments; these do not become zero executable coverage. All repository-wide, semantic, behavioral and generated-completeness flags remain false.

The packet records 5,896 ordinary source bodies, 63 literal inline bodies and 156 Clojure reader function forms as separate categories. Counts are syntax observations, not numbers of behaviors. Zero opaque cache observations describes the qualified checkout only; it does not establish that other checkouts contain no caches.

| Application | Authored files |
| --- | ---: |
| aviation-accident-tracker | 57 |
| aviation-chat | 6 |
| aviation-missions-app | 15 |
| flight-planner | 263 |
| flight-track-analyzer | 23 |
| flight-tracker | 12 |
| flightschool | 164 |
| foreflight-dashboard | 27 |
| g1000-simulator | 120 |
| meta-app | 13 |
| preflight-check | 4 |
| weather-briefing | 4 |

Exact selectors and per-file kinds/hashes/counts are declared in the packet. CSS, SQL/GraphQL/YAML contracts, image identities, external resources, macro expansion and template context retain their explicitly unproved boundaries.

From `components/legacy-project-wrapper/implementation`, select the exact CPython 3.15.2 executable and an existing Java runtime. Prepare the locked Clojure jars and Jinja/MarkupSafe wheels into new directories beneath an existing canonical, operator-owned private parent:

```sh
python3 scripts/prepare_application_clojure_reader.py --directory /absolute/private/new-clojure-reader
python3 scripts/prepare_application_template_reader.py --directory /absolute/private/new-template-reader
AVIATION_AUDIT_PYTHON=/absolute/python3.15 \
AVIATION_AUDIT_JAVA=/absolute/jdk/bin/java \
AVIATION_AUDIT_CLOJURE_HOME=/absolute/private/new-clojure-reader \
AVIATION_AUDIT_TEMPLATE_HOME=/absolute/private/new-template-reader \
make test-function-audit
```

The canonical packet is `scripts/application-function-audit.json` inside the retained implementation. The CLI roots both its packet containment and application catalog in that implementation directory, so the same checks work in a disposable retained workspace. An explicit `--packet` path must remain inside that boundary; there is no ancestor-checkout fallback.

`test-function-audit-fixtures` qualifies the readers and transport with controlled inputs. `test-function-audit-packet` checks the current application packet. The combined target requires both. It is an explicit developer/native-admission diagnostic; the [release gate policy](release-gates.md) removes it from the core test command and release CI. The checker never downloads artifacts, imports application modules, loads databases or external scripts, renders templates or evaluates target expressions.

The parser identities are TypeScript 5.9.3, parse5 7.3.0, CPython 3.15.2, Clojure 1.11.1, Jinja 3.1.6 and MarkupSafe 3.0.4. The two artifact locks bind public URLs, exact sizes and SHA-256 hashes. Preparation refuses collisions and preserves partial results. Production transport disables redirects and ambient proxies; each artifact uses an owned standard-library worker with a thirty-second total deadline. Failure or timeout publishes no unverified artifact. That deadline applies per artifact, not to the entire command or hard kernel operations; injected-opener unit fixtures are separate from production transport proof.

The checker retains v1–v7 compatibility and complete declared membership. It rejects unsupported source rather than omitting it. Each file, packet, aggregate byte set, root, part, path/link, syntax count and final read remains bounded. Opaque CSS, SQL/GraphQL/YAML contracts, image identities and paired cache observations are explicitly unanalyzed. Their hashes do not establish non-executability, origin, derivation or zero hidden code. External resources remain unloaded.

Clojure observations are unevaluated reader forms, with quoted forms and macro uncertainty separate. Jinja observations are grammar and independently normalized literal syntax candidates; output branches/fragments are never joined into invented rendered source. Complete membership can coexist with pending template function and generated execution coverage. All-pending packets deliberately refuse as an empty reviewed scope.

Sequential final rereads are not atomic snapshots or continuous custody. Fresh whole-current application recensus, independent review, platform/hosted CI, lifecycle/current receipt, consumer/browser/provider/runtime evidence and native Component acceptance retain their own gates. No source-audit result closes #442 or releases the Mac #625/#636 holds.


The #770 candidate was derived with the unchanged maintained analyzer exports from
exact frozen working-tree hashes plus the parent Git baseline. School gains only
`app/account_management.py` and `app/templates/admin/_account_list.html` in its
existing declared roots; nine existing School entries change and none is removed.
Private test files remain outside these production source selectors. The observed
source union is still a static slice: all semantic, behavioral, repository-wide,
template-function and generated-execution completeness flags stay false. The
selected account source/HTTP/MCP/browser cases have their own evidence and scope.

The earlier retained run correctly refused `function_audit.source_changed` before
any receipt update. Its refusal remains preserved. This recensus updates the
current packet without changing the checker, parser versions, roots, exclusions,
bounds or refusal controls. Sequential rereads establish the recorded current
identities; they do not establish continuous, atomic or transitive custody. Broader
#652/#442 acceptance, independent review, current receipt/CI and protected/native
readback remain separate gates.


The administrator-profile increment to #770 recensuses four existing School
production entries from published candidate `28f63279101a13794f533620962755fce4dd3c94`:
`app/account_management.py`, `app/routes/admin.py`, `app/templates/admin/user_form.html`
and `app/templates/admin/_account_list.html`. No source member is added or removed;
the other eleven application entries remain byte-identical. The owning contract
and maintained selected-route/HTTP/MCP/browser cases cover common administrator
profile fields with immutable stored role/privilege flags and preserved historical
role-specific fields. Administrator creation/deletion and privilege editing remain
unavailable. Self-inactivation retains its existing authentication effect; this is
not last-active-administrator or concurrent-writer protection. These focused cases
do not establish whole-template, native, deployed or independent review acceptance.


The #771 aircraft increment uses the unchanged maintained analyzer exports and
frozen current hashes against parent `947789996f210d4389d1cfc7529adcd28c3d985f`.
School adds `app/aircraft_admission.py` and `app/aircraft_management.py`, updates nine
existing entries, and removes none. Its active forms/list, imported-value handling,
optional date/hour semantics, independent multipart admission, immutable owned
photo storage and v2 operations have selected source/HTTP/MCP/browser witnesses.
The private qualifier files remain outside production selectors. The dormant
`admin/aircraft_list.html` remains retained without a registered literal render
caller; its unresolved generated/semantic behavior is not erased or admitted.

Current membership remains 89 templates and 27 opaque image identities. The
literal candidate counts changed with the active template repair; they remain
uncertainty observations, not generated executable coverage. The default bundled
JPEG's separate owned read/decode witness does not qualify every opaque image or
its provenance. All broad completeness flags remain false. Normal-factory,
independent review, current receipt/CI, legacy v1 retirement, native/protected and
deployed persistence evidence retain their distinct scope and gates.


The #775 maintenance increment uses the unchanged maintained analyzer and exact
selected production hashes against parent `cbecc347356a52b24fb820d4007b1fde46696095`.
School adds `app/maintenance_management.py`, changes six existing admission,
route/client/list/form entries, and removes none. The other eleven application
entries, roots, parser versions, bounds and refusal controls are unchanged.
Private qualifiers remain outside production selectors. The dormant maintenance
detail alternative stays retained with its unresolved endpoints/field shapes and
no literal render caller; the separately working read-only type list is unchanged.

Selected maintenance source/wire/full-base browser witnesses and a separate actual
testing-factory witness qualify metadata operations at their declared scopes.
At the #775 checkpoint the School normal testing suite passed 88 cases with 25 declared legacy
skips. Browser carriers/fixtures have separate custody and normal cleanup evidence.
These observations do not complete template function inventory, generated/context,
semantic/domain or repository-wide behavioral coverage. At that #775 checkpoint source membership
was 706 files, including 162 School files, 89 templates and 27 opaque images; all
broad completeness flags remain false. Current receipt, independent review,
exact-head hosted CI, protected/native/deployed delivery, v1 retirement and
framework/cutover/release acceptance retain their separate gates.


The #774 administrator-booking increment uses the unchanged maintained analyzer
and exact selected production hashes against parent
`78e27dbcbaaff03fb2426deaf08ff171f167935a`. School adds
`app/booking_management.py` and `app/templates/admin/_booking_table.html`, changes
seven existing admission/route/client/list/form/schedule entries and removes none.
Other eleven application entries, roots, parser identities, bounds and refusal
controls remain unchanged; private qualifiers stay outside production selectors.
Current membership is708 files /5,076,170 bytes, including164 School files,
90 templates and27 opaque images. Source bodies total5,896; template unresolved
counts remain472 unparsed candidates and3,330 unclassified fragments. Every broad
semantic/behavioral/generated/repository-completeness flag remains false.

The selected repair has29 mounted source tests,472 wire checks through direct/
HTTP/MCP/native-host routing,42 full-base desktop/320px browser cases and separate
normal testing-factory90pass/25existing-skip evidence. Visual review found a
narrow-table defect despite passing interactions; the retained corrected browser
run enforces readable columns and normal source/carrier custody and shutdown.
Historical qualifier failures and the exact audit-schema path-set correction stay
retained. These scopes do not admit independent review, concurrent reservations,
normal credentials/data/providers, native/deployed delivery, v1 mutation retirement
or broader #652/#442/cutover/release completion. Current authority/receipt and
exact-head hosted CI/protected delivery remain separate gates.
