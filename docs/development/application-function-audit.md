# Static application source audit

Status: partial. The owning issues are [#650](https://github.com/jordanhubbard/Aviation/issues/650) and [#442](https://github.com/jordanhubbard/Aviation/issues/442); the reader contracts also retain #639, #646, #648, #649 and #652. Artifact transport is tracked in #708.

The [maintained packet](../../components/legacy-project-wrapper/implementation/scripts/application-function-audit.json) admits the complete declared source unions of all twelve applications: 682 authored files and 4,948,761 bytes. This is current membership, byte identity and bounded syntax/reader evidence. A declared union is not a discovered whole-product dependency graph, and static counts are not semantic, domain, generated-code or runtime proof. Historical unpublished packets remain historical. The #647 refresh includes the current Accident Tracker ownership and keyboard regressions; all other eleven application packet entries remain unchanged.

FlightSchool remains in `pendingTemplateApplications`: its 82 templates and 27 opaque image identities are included, but generated function/execution coverage remains unproved. Current template observations include 491 unparsed candidates and 3,114 unclassified fragments; these do not become zero executable coverage. All repository-wide, semantic, behavioral and generated-completeness flags remain false.

The packet records 5,659 ordinary source bodies, 63 literal inline bodies and 155 Clojure reader function forms as separate categories. Counts are syntax observations, not numbers of behaviors. Zero opaque cache observations describes the qualified checkout only; it does not establish that other checkouts contain no caches.

| Application | Authored files |
| --- | ---: |
| aviation-accident-tracker | 57 |
| aviation-chat | 6 |
| aviation-missions-app | 15 |
| flight-planner | 263 |
| flight-track-analyzer | 23 |
| flight-tracker | 12 |
| flightschool | 139 |
| foreflight-dashboard | 27 |
| g1000-simulator | 120 |
| meta-app | 12 |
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

`test-function-audit-fixtures` qualifies the readers and transport with controlled inputs. `test-function-audit-packet` checks the current application packet. The combined target requires both, and the normal retained test command invokes it. The checker never downloads artifacts, imports application modules, loads databases or external scripts, renders templates or evaluates target expressions.

The parser identities are TypeScript 5.9.3, parse5 7.3.0, CPython 3.15.2, Clojure 1.11.1, Jinja 3.1.6 and MarkupSafe 3.0.4. The two artifact locks bind public URLs, exact sizes and SHA-256 hashes. Preparation refuses collisions and preserves partial results. Production transport disables redirects and ambient proxies; each artifact uses an owned standard-library worker with a thirty-second total deadline. Failure or timeout publishes no unverified artifact. That deadline applies per artifact, not to the entire command or hard kernel operations; injected-opener unit fixtures are separate from production transport proof.

The checker retains v1–v7 compatibility and complete declared membership. It rejects unsupported source rather than omitting it. Each file, packet, aggregate byte set, root, part, path/link, syntax count and final read remains bounded. Opaque CSS, SQL/GraphQL/YAML contracts, image identities and paired cache observations are explicitly unanalyzed. Their hashes do not establish non-executability, origin, derivation or zero hidden code. External resources remain unloaded.

Clojure observations are unevaluated reader forms, with quoted forms and macro uncertainty separate. Jinja observations are grammar and independently normalized literal syntax candidates; output branches/fragments are never joined into invented rendered source. Complete membership can coexist with pending template function and generated execution coverage. All-pending packets deliberately refuse as an empty reviewed scope.

Sequential final rereads are not atomic snapshots or continuous custody. Fresh whole-current application recensus, independent review, platform/hosted CI, lifecycle/current receipt, consumer/browser/provider/runtime evidence and native Component acceptance retain their own gates. No source-audit result closes #442 or releases the Mac #625/#636 holds.
