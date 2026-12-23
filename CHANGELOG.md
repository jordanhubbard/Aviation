# Changelog

## Unreleased

- Weight & Balance: add a private live-loading workspace with shared-SDK station capacities, fuel units, interactive aircraft/cabin visualization and a responsive takeoff CG plot. Aircraft data stays in the existing catalog; live edits remain in memory (#969).

- Pilot Ride Requests: deploy as `pilot-rides` (loopback port 18780, host `pilot-rides.jordanhubbard.net`) with the shared explanation/feedback wrapper, and register it in the Meta App gateway as namespace `rides` (HTTP `/api/v1/rides`, MCP `v1.rides.request`/`v1.rides.describe`, resource `aviation://v1/rides/openapi`). DNS creation still needs `make deploy-dns APP=pilot-rides` with the operator's scoped DigitalOcean token.
- Pilot Ride Requests: new dependency-free service and browser UI (`apps/pilot-rides`) where pilots ask fellow pilots to volunteer time and/or an aircraft for aircraft chores (maintenance pickup/drop-off, ferry, repositioning). Requests record the aircraft type and tail number, whether the volunteer should fly it, and whether the requester pays expenses; volunteers who bring their own aircraft must give its type and tail number. Not a commercial service.
- Navigation: sample the minor great-circle arc at equal intervals in the shared TypeScript SDK (#880).
- G1000 flight-plan adapters: use shared navigation for route geometry and altitude conversion, and reject invalid complete coordinates (#442).

- Flight Tracker: validate and bound legacy serialized envelopes, keeping payloads opaque unless a caller supplies a validator (#806).

- Release workflow: inventory gates and historical findings, remove dummy/duplicate CI and the competing legacy publisher, and reuse exact-revision hosted CI instead of rerunning the release test suite locally.

- Aviation suite: retire the unused Flight School experiment, including launcher, service discovery and deployment targets; preserve its stored data and historical evidence (#792).

- Flight School qualification: supply real synthetic flight-log, recurring and isolated photo records; verify JSON/image responses, owner CSV/PDF downloads and saved waitlist requests in the complete packaged route sweep, preserving missing-record refusals and normal cleanup (#757).

- Flight School: reversibly guard supported Unicode leading whitespace in CSV exports and name the affected columns in export metadata. Preserve empty stored text separately from missing values in bounded exports.

- Architecture: record owner approval of ADRs 0002 and 0003 while preserving independent, human-review, native and delivery acceptance gates.

- Add a date-only School recurring-creation operation and route the existing form through it, with visible refusals and preserved drafts. Preserve prior creation API inputs and historical records; review and delivery remain pending (#758).
- Flight Planner: add GA weight-and-balance planning by ICAO type, specific tail or mission for up to eight total seats, with sourced reference/sample estimates, complete data CRUD, optional fuel-rate planning and bounded source discovery. Flight-mode calculations require fresh actual-tail evidence and entered individual loading; a numeric fit is not flight approval. Review and delivery remain pending (#780).

- Refresh the locked Playwright browser carrier for no-store streamed responses and add gated completion, truncation, size-limit and explicit-abort controls. Preserve the bounded form client and strict School browser checks; hosted qualification, review and delivery remain pending (#774).
- Repair School administrator booking forms with exact stored-value preservation, explicit UTC/notes replacement, current availability and reservation conflicts, history-aware confirmed deletion, retained drafts and discoverable v2 operations. Show an honest UTC30-day schedule with readable narrow tables; v1 retirement, independent/native review and delivery remain pending (#774).

- Add bounded School maintenance-record forms with explicit field preservation, reference-aware deletion, retained refusal drafts, uncertain-save locking and HTTP/MCP discovery. Keep fleet clocks, inspection and dispatch state independent; legacy v1, review and delivery remain pending (#775).

- Add versioned School aircraft forms with preserved maintenance fields, validated photos in separate storage, confirmed reference-aware deletion and accurate maintenance panels (#771).

- Add explicit-password v2 School admin account forms, field-preserving student/instructor and administrator-profile edits, confirmed reference-aware deletion and HTTP/MCP discovery. Preserve pasted Unicode passwords and show native-response guidance; legacy v1 retirement, review and delivery remain pending (#770).

- Restore the School dashboard cancellation POST/CSRF action with confirmation, duplicate-submission locking, uncertain-outcome guidance and existing v1 API discovery (#765); keep the cutoff caption clear of View All on narrow screens (#763). Review and delivery remain pending.

- Restore owner flight-log history, shared admin record reads and complete bounded CSV/PDF exports with literal values, explicit refusal limits and existing School API discovery (#764).

- Replace invented School dashboard totals with actual owner PIC hours/log-entry counts and complete paginated upcoming-booking reads, retaining explicit unavailable states (#763; review and delivery pending).

- Add the separate bounded v2 School form candidate with explicit saved/refused/unknown outcomes and preserved drafts (#760); preserve selected UTC booking instants through refusal, storage and dashboard display (#762). Review and delivery gates remain open.

- Preserve DELETE request bytes and adapter replacement framing through the existing v1 gateway (#761).

- Restore recurring owner/admin management with literal weekly clocks, conditional record writes, CSRF, full-range string IDs and existing School API discovery (#758); include unlanded School grounding/admission dependency sources without applying their pending approvals.
- Missions isolated browser checks wait for the seeded mission and visible filters after reload before testing layout or opening creation. Failed or pending loads still fail within the existing deadline (#755).
- Preflight Check preserves unreadable saved profiles/reviews, shows storage failures beside editable inputs and requires explicit loading values. Aircraft/loading changes revoke stale results until Calculate is used again (#637/#638).

- Settings: keep complete service status, field labels and environment hints readable at 320px, with keyboard card expansion and preserved masked saves (#753).

- Retained UI: keep long mission briefs scrollable, preserve mobile forecast and flight-school table access, and wrap complete profile identities and selected logbook filenames.

- Restore bounded admin audit pages and literal change viewing with visible results, keyboard focus recovery, authenticated school API discovery and preserved v1 sessions (#654).

- Show the complete selected FlightSchool interval through its exclusive ending time while preserving inclusive booking fields (#734).

- Qualification: preserve native Analyzer worker/broker/SSH results, refuse expired or forced cleanup, and require bounded linked shutdown evidence (#730).

- Preserve namespace expiry as failure and require observed normal broker/application shutdown before isolated E2E success (#726).

- Keep Missions signed-in controls, long labels and administrative review panels readable within narrow screens (#723).

- Give Missions ordinary startup an INFO logging default while preserving explicit native Logback configuration and WARN/ERROR diagnostics (#727).

- Carry verified public Maven inputs into Missions image builds with separate offline reuse and AOT gates (#719).

- Keep FlightSchool calendar labels readable in a contained seven-day scroller, preserve scroll/focus and drafts, and support touch endpoint selection alongside mouse dragging (#716).

- Preserve FlightSchool booking resource identity, repaint selected resources and serialize inline booking data as HTML-safe JSON (#653).
- Bind native and container explanation packaging to the shared dependency lockfile (#721).

- Resolve Missions dependencies from strict official Central, reuse public Maven artifacts and separate bounded resolution, offline reuse and backend test phases (#719).

- Preserve shared explanation-broker child exit and escalation outcomes without treating requested stop as success (#717).

- Start Analyzer delayed-read browser qualification from a distinct settled view, preserving duplicate-route drafts and the existing race assertions (#651).

- Reconcile Analyzer fragment history and per-flight target-altitude ownership while preserving duplicate-route edits and fencing late bootstrap/fleet responses (#651).
- Fence superseded Accident Tracker reads, citation/modal handover and nested-control keyboard dispatch (#647).

- Document reproducible Node caller-search membership, inspected launcher contexts and historical review limits (#640).

- Qualify the Analyzer JavaScript parser with explicit grammar, valid/invalid controls, bounded child output and visible unavailable results (#640).

- Refresh all twelve declared application source unions against current accepted code, with complete bounded membership and explicit pending template/generated coverage (#650, #652, #442).

- Bootstrap bounded static application source readers with explicit pending coverage, controlled parser fixtures and a fresh Weather Briefing source packet (#639, #646, #648, #649, #650, #652).

- Bind Analyzer data selection to each Request so reused HTTP connections cannot inherit a signed fixture Store (#703).

- Qualify native Analyzer packaging from isolated cold public metadata rather than assuming an offline pnpm cache (#700).

- Keep native Analyzer SDK packaging inside its retained workspace and qualify actual artifact relocation and owned cleanup without reaching a deployment target (#700).

- Distinguish explicit AeroAPI missing-position results from provider outages in registration lookups (#705).

- Reuse public Maven dependencies across SDK Java jobs, exclude failed-download markers, and verify offline reuse before actual qualification without caching private builds or relaxing probes (#693).

- Analyzer: resolve current provider credentials through the common local SDK, preserve per-completion configuration and refuse revocation/isolation errors with discoverable HTTP/MCP contracts (#672).

- Align retained agent credential instructions with the common local store, private identity builds, current authority and required same-PR API registration (#672).

- Shared browser utilities: place Explain and Feedback in normal page flow, preserve late-loaded modal state and focus, and provide44px shared actions (#739). Accident Tracker modal decisions reuse an explicit in-modal action through the existing SDK, preserving context availability and focus return.
- Meta App: offer shared chat in launcher and tabs views with a temporary browser page scope, protected local draft recovery and explicit sends through the registered gateway (#645). Maintained and packaged local-only checks share a request-blocking qualifier.
- ChatPanel: protect scoped drafts and uncertain sends across page remounts, bound local state and transport, and require explicit recovery without replay or stale-response mixing (#645).

- OpenClaw SDK: bound streamed replies and active sends, validate consumed fields, refuse credentialed redirects, and preserve uncertain capacity through cancellation settlement without exposing provider diagnostics (#644).

- Use the official Maven Central HTTPS endpoint with strict checksums for pinned Clojure SDK dependency setup, preserving existing bounded credential probes (#693).

- Aviation Chat: bound ephemeral history by scope count, charged UTF-8 bytes and idle expiry, return detached snapshots, and reserve one operation per conversation for atomic reply pairs with discoverable HTTP/MCP errors and history headers.

- Aviation Chat: read optional context through a packaged bounded async helper, refuse unsafe/publication races with fixed errors, and declare the Python runtime in images and CI.

- Flight Planner: authenticate new private Flight Service requests against current common credential authority, preserve refusal before request effects, and expose matching HTTP/MCP error contracts.

- Aviation Chat: validate bounded request strings before application effects, return fixed parse/dependency errors without replay, and publish the operation contract through common HTTP/MCP discovery.

- Separate Clojure interop dependency setup from timed credential probes, close their input and retain safe timeout phase evidence (#688).

- Require agents to register new or changed APIs, schemas and HTTP/MCP discovery in the same PR, preserving each interface’s exposure and transport limits (#685).

- Recheck Planner OpenAIP credential authority before collection caches and source discovery; preserve central revocation and never-managed legacy compatibility.

- Package FlightSchool’s common credential loader, refuse enrolled bootstrap/status fallback, and bind its existing bridge to private run-owned fixture storage (#672).

- Close Planner, Foreflight and FlightSchool anonymous credential-write handlers, remove secret-bearing process arguments and declare settings read-only pending the common authenticated adapter (#682).

- Resolve OpenWeather credential authority before fresh/stale cache access, preserving atomic aliases and service-bound Planner requests (#672).

- Resolve current central GitHub reporting credentials for each effect, including manual feedback, with revocation and isolated-test fences (#672).
- Fail the Missions image build when all bounded Leiningen installation attempts fail, preserving artifact verification (#678).

- Preserve signed run-scoped Missions administrator login with an explicit isolated-database fence, without consulting normal credentials (#672).

- Isolate Missions backend test files per fixture and clean them after failures, preserving production storage paths and complete CI coverage (#676).

- Resolve current central credentials for Missions administrator login and Accident manual ingestion, remove implicit administrator defaults, and preserve revocation and isolated-test boundaries (#672).

- Add a local authenticated credential/KVS service and common SDK clients with private build-time identities, encrypted state/transport and per-service namespaces (#664).

- Flight Tracker map: identify tile requests with only the application origin, retain OSM attribution and normal browser caching, and show a separate tile-failure message (#662).

- Patch the locked React Router and cross-spawn security dependencies while preserving the full workspace audit (#661).

- Flight Tracker deployment: run the credential-mounted container as the key owner while retaining dropped capabilities and strict private-file permissions (#659).

- Flight Tracker: add a shared registration-tracking SDK client and a responsive tail-number map at /track, with report age, source, manual refresh and cancellation. Live-provider acceptance remains pending (#657).

- Flight Tracker: add an on-demand registration lookup through Aviation v1, with private AeroAPI access, observation age and explicit coverage and availability (#655).

- Aviation Chat: preserve exact user/app/conversation history tuples when IDs contain separators; retain default-conversation compatibility and twenty-message history (#442).

- Aircraft library: distinguish redacted transport, invalid JSON and oversized model responses while preserving HTTP/timeout diagnostics, the response cap and no-retry behavior (#560).

- Aircraft library: recognize independently paired figure/sheet dates in coordinated sentences under a new validation generation, retaining historical policies and source-bound repairs (#612).

- Keep owned Chromium recovery available after native SIGTERM and honor the explicit worker browser path consistently (#625).

- Aircraft library: continue distillation after embedding-provider failures, retain independent model-stage outcomes, and preserve known failures across indexing-job recovery (#623).

- Weather: flag suspicious METARs with original nearby observations, exclusion reasons and explicit uncertainty across HTTP/MCP, SDK and shared application views (#621).
- Weather classification: treat exactly 5 SM visibility or 3,000 ft ceiling as MVFR.

- Direct NMS worker SQLite temporary files to the private cache volume so full-snapshot publication can complete within the container limits (#503).

- NOTAMs: activate owner-authorized working access with an archived AIXM initial-load bootstrap, coordinated deltas and source-aware downloads (#503).

- Browser qualification: use regular Chromium and observed native orderly termination on macOS; reject nonzero process exits while preserving bounded owned recovery (#607).

- Aircraft library: reject complete catalog titles copied into factual claims without selected original-manual support; preserve supported source text and explicit historical validation policies (#614).

- Aircraft library: reject unsupported date-conflict wording for distinct figure sheets, retain original sheet/date bindings through bounded repairs, and preserve historical policies (#612).

- Browser runner: retain an isolated Chromium startup target so owned servers exit gracefully after client disconnection, with bounded preparation and unchanged shutdown recovery (#607).

- Aircraft library: require selected same-page quotations for asserted source-provided flap range and speed pairs, preserving original pairs through bounded repairs (#610).

- Aircraft library: require selected same-page table wording on pages with verified original-image-only restrictions, retain repair scope and preserve exact historical policies (#608).

- Flight Planner tests: cap frontend workers at two to bound JSDOM/import contention during retained qualification (#605).

- Aircraft library: require selected quotations to retain literal supplied definition subjects through bounded repairs (#604).

- Aircraft library: reject optional-status wording, including option/options noun forms, without selected supplied quotation support, and allow removing unsupported status within the existing bounded correction cycle (#600).

- Aircraft library: detect missing selected support for bounded supplied source phrases, preserve existing aliases and semantic repairs, and retain exact historical behavior under a fresh generation policy.

- Aircraft library: require selected original-page support for asserted flap-indicator colors, retain those labels through bounded repairs, and preserve recorded v11 validation under a fresh generation policy.

- Aircraft library: require selected source support for asserted chart-sheet/date associations, retain those associations through bounded repairs, and preserve recorded validation under a fresh generation policy.

- Aircraft library: require selected BHP and weight-conversion unit support, preserve recognized source concepts through bounded repairs, and retain exact predecessor validation with a fresh versioned generation.

- Aircraft library: require quoted support for recognized airspeed glossary entries, retain asserted concepts through bounded repairs, and preserve recorded validation under a new generation policy.

- Aircraft library: retain recognized procedure phase and remediation constraints, require complete supporting excerpts and fraction support, and version the new validation while preserving recorded predecessor behavior and fresh-generation boundaries.

- Aircraft library: review bold emphasis separately from literal page text, retain its image-bound provenance, and expose it through private APIs, SDKs, desktop/mobile review and cited model evidence without treating annotation offsets as source facts.

- Aircraft library: identify missing operating-scope components and supporting excerpts in bounded repairs, retain as-delivered equipment scope, and require its citation coverage under a new versioned policy.

- Aircraft library: recognize "varying" in equipment-dependent example qualifications under a new generation policy, retaining negation checks and exact historical validation.

- Aircraft library: retain explicit equipment-dependent example and original-certificate conditions in flight-operation certification claims, with bounded correction obligations and a fresh versioned generation.

- Aircraft library: require truncation splits to reduce supplied page context, choose a smaller complete partition when possible, and stop explicitly when required context prevents a useful split.

- Aircraft library: explain signed source amounts in versioned correction feedback, exclude Unicode identifier references, and preserve strict validation and exact predecessor replay.

- Aircraft library: allow unsupported rejected assertions to be repaired against the same evidence without freezing their text because unrelated numbers occur elsewhere; preserve validated claims and version the correction generation.

- Aircraft library: let image reviewers explicitly restrict inaccurate native text, preserving original evidence and exposing the reason through API, SDK and page-review controls.

- Aircraft library: keep complete short-page evidence in bounded distillation requests and explicitly retain partial coverage for oversized page context, with versioned generations and exact historical replay.

- Cockpit: decode bounded FIS-B text weather from local GDL90 receivers, retaining source and receipt provenance, explicit product-validity limits, private desktop/mobile display and typed HTTP/MCP access.

- Aircraft library: compare matching explicitly marked page references across horizontal PDF layout spacing without borrowing their components as measurement evidence.

- Aircraft library: recognize complete printed leading-decimal measurements attached to physical units during numeric comparison, preserving exact quotes and source-layout review requirements.

- Aircraft library: supply verified same-page review context in bounded distillation requests, retain unique primary coverage and explicit generation policies, and recover only unchanged historical request scopes.

- Aircraft library: include verified same-page OCR and transcription context in bounded question retrieval, retaining filters, provenance and explicit evidence-limit warnings.

- Aircraft library: preserve signed temperature thresholds joined to condition words during numeric comparison, without rewriting source quotations or admitting identifier suffixes as measurements.

- Aircraft library: retain image-reviewed source-use restrictions without editing originals, exclude unsuitable native diagram text from generated claims, keep unresolved coverage visible, and expose explicit review/release history through private API/MCP, SDK and page-review controls.

- Aircraft library: retain explicitly reviewed page transcriptions with image/source pins and distinct operator provenance, provide private HTTP/MCP, SDK and desktop/mobile controls, and recover only unchanged scopes after additive reviews.

- Aircraft library: recognize complete printed conversion coefficients and delimited leading decimals without changing source quotations, reject corrupted values, and clarify that retained historical claims may fail current evidence checks.

- Aircraft library: recognize explicitly printed leading-decimal mass conversion coefficients during numeric comparison while preserving exact quotations, signs and identifier exclusions.

- Aircraft library: review individual recognized OCR words and explicitly recover fully revalidated unchanged batch scopes after approved source additions, preserving historical generations and unresolved new evidence.

- Aircraft library: add an explicit table OCR preview mode that suppresses long grid rules for recognition while retaining the untouched page image for fragment review.

- Aircraft library: compare explicit Unicode and ASCII half percentages with their decimal value while retaining exact original quotations and signs.

- Aircraft library: recognize complete frequency measurements joined to ordinary PDF prose while preserving original quotations, signs, units and identifier exclusions.

- Aircraft library: preserve signed ISA temperature offsets when horizontal PDF spacing separates the sign from the measured value, without changing original quotations or model inputs.

- Aircraft library: recognize measured decimals split by horizontal PDF spacing while preserving original quotations, signs, precision and identifier exclusions.

- Aircraft library: give failed citation repairs bounded request-scoped excerpt-availability hints without changing accepted claims, source evidence or validation rules.

- Aircraft library: recognize quoted quantities joined to ordinary prose when explicit physical-unit context is present, preserving exact source text, negative signs, ranges and identifier exclusions.

- Aircraft library: preview selected PDF pages with bounded OCR, compare fragments with retained page images, and explicitly apply reviewed text with source provenance, resumable semantic indexing and separately attributed citations while preserving native evidence and history.

- Aircraft library: retain negative values written with definite unary en dashes during comparison, while preserving numeric ranges and exact source quotations.

- Aircraft library: identify bounded possible excerpt locations for rejected numbers during correction; preserve exact claim text during citation-only repairs so supported ranges and qualifiers cannot silently shrink.

- Aircraft library: compare matching printed reference codes independently of PDF spacing; the fallback removes the same references from claim and quote comparisons so their signed components cannot support separate measurements.

- Aircraft library: constrain structured correction responses to the required replacement count while retaining full evidence validation and per-request schema isolation.

- Aircraft library: preserve complete signed thousands values when PDF extraction inserts horizontal spaces before grouping commas, without joining comma-space lists or rewriting source quotations.

- Aircraft library: recognize attached footnote delay values when the same cited excerpt contains their matching numeric reference, preserving exact quotes and signed limits.

- Aircraft library: keep PDF page locators in verified citations instead of model evidence, preserving source text and historical generations while reducing uncited page-number assertions.

- Add opt-in private bounded diagnostics for rejected manual claims and correction attempts without changing evidence admission or model generation identities.

- Flight Planner: add private ICAO filing drafts and explicit provider lifecycle review, confirmation, receipts and uncertain-outcome handling; vendor access and operational acceptance remain separately required.

- Aircraft library: recognize PDF dotted leaders during numeric evidence checks, retaining exact quotations and negative signs so valid cited figures do not stall distillation.

- Aircraft library: distinguish strictly rendered blank pages from unreadable content and support explicit, audited blank-scan review without replacing originals, passages, embeddings or saved summaries.

- Synchronize shared aviation-data panels and source discovery with cache-backed FAA NMS status, snapshot-pinned notices and source detail.


- Preserve and inspect historical manual distillations when model generation, source metadata or extraction changes; successful append checkpoints retain their existing progress.


- Aircraft performance: add original-pinned, explicitly reviewed table datasets
  and a private workspace for source inspection, draft import, review, exact
  scenario inputs and cited numerical results. Preserve correction coverage and
  no-extrapolation limits; source summaries do not become planning figures. Add
  explicit private reference handoffs to Planner, Preflight and Analyzer, with
  scenario matching, measured uncertainty and separate operator assertions (#494).

- Explanation tests: bind owned HTTP fixtures to the IPv4 loopback used by Supertest,
  preserving authentication assertions and closing connections/listeners after failure (#507).

- Flight Planner: serve offline-package and cockpit workspaces on cold direct
  loads and reloads from the packaged application (#493).

- Offline flight packages: prepare sourced route/airport/METAR/TAF snapshots and hash-pinned FAA PDF/GeoTIFF assets; retain verified browser packages with explicit coverage, revision, expiry, cancellation and deletion controls, including reopening after a browser restart without a network (#493).

- Cockpit receiver profiles: decode ForeFlight device identity and altitude-datum declarations in both SDKs; scope interpretation to the sender/session, preserve unknown datum after gaps, and keep pressure altitude distinct (#493).

- Cockpit connectivity: add shared GDL90 decoding and independent conformance vectors, plus an explicitly started, source-filtered local UDP bridge with typed HTTP/MCP controls, per-sender validity/age and bounded history. Offline packages and physical-receiver qualification remain in progress (#493).
- Aircraft library: resume interrupted index jobs from atomic extraction checkpoints,
  retain provider-identified embeddings and validated summary prefixes, fence stale
  workers, and partition first-candidate output truncations without dropping source
  coverage. Add validated, inference-free recovery from private snapshots (#489).
- Deployment checks: distinguish the preflight References heading from the charts
  heading, initialize chart tiles at the selected chart bounds, and document private
  cache ownership checks in the actual container (#490).

- G1000: expose sourced FAA procedure browsing through the shipped factory and
  dashboard, preserve raw constraints/unknowns and cycle verification, and replace
  implicit samples with explicit unavailable states. Planning/preflight chart
  handoffs preserve user inputs and known airport associations (#490).

- Charts and navigation: add sourced FAA terminal, VFR/IFR chart catalogs, retained originals, PDF previews, projected map tiles and real CIFP navigation records. Show edition dates separately from catalog verification, preserve cached files after source failures, and share exclusive cycle boundaries through both navigation SDK bindings (#490).

- Aircraft library: restore durable processing jobs on reopen, paginate lightweight
  summaries, load detailed results explicitly and reuse repeated active document
  operations. Keep refresh user-controlled and clear private state on lock (#489).

- Aircraft-library answers can correct a rejected citation once against the same
  evidence, retaining strict source/numeric checks and failing explicitly after
  two completions; distillation retains its three-call bound (#489).

- Aircraft library: preserve the actual hybrid retrieval mode when a retrieved
  document has incomplete extraction; keep its independent coverage warning (#489).

- Aircraft library: correct rejected model claims with focused citation feedback
  while preserving accepted claims. Revalidate the combined answer, retain the
  three-call bound, and reject corrections that silently drop failed assertions
  instead of claiming complete POH/AFM distillation (#489).

- Aircraft document research: add a private POH/AFM/maintenance PDF library with original retention, page indexes/OCR, ICAO and registration associations, public-source acquisition, configured search/model adapters and source-cited questions. Generated distillations remain separate from planning performance data (#489).
- FAA NMS: add a separately owned ingestion worker, durable shared cache and
  source-preserving read API. Flight Planner's NOTAM workspace, the shared SDK
  and Weather Briefing retain source text, timing, incomplete coverage and
  staging warnings through HTTP/MCP. Staging is verified; production access and
  hosted acceptance remain pending (#503).
  Deployment provides a read-only web cache mount and explicit, environment-bound
  worker install/start/stop/status commands with separate private credentials.
  Leaf worker imports defer web-router initialization so the read-only worker
  filesystem does not need unrelated flight-plan storage.
  The NOTAM workspace releases completed fetch controllers, preventing canceled
  request failures when a pilot changes location after reading a source notice.
  Bounded SDK reads count bytes before consuming a native response clone, and
  cancel both branches on incomplete reads to preserve browser request completion.

- Common service health: reject inherited JavaScript object names as statuses, preserving declared aliases and shared TypeScript/Python error contracts (#442).

- Common weather: share complete AWC station-catalog validation across TypeScript and Python, including explicit unknown-location accounting. Planner retains bounded gzip decoding, its cache and existing discovery/source responses (#486).

- Weather: share modeled pressure-level forecast planning and acquisition in both SDK bindings, preserve raw data/cache semantics, and reject unexpected provider units rather than relabeling them (#484).

- Weather: share fixed-product AWC JSON acquisition across TypeScript and Python; Flight Planner retains complete raw METAR/TAF/advisory reports, provider attribution, bounded cache and explicit partial failures (#482).

- Flight Track Analyzer: reuse the shared shortest-heading separation for wind-leg clustering while retaining sorted greedy selection and measured-flight confidence policy (#442).

- Navigation: share nearest great-circle segment projection across TypeScript and Python and use it for route-weather station matching; preserve route selection and explicitly reject ambiguous antipodal legs (#442).

- Dependency automation: remove an unused captured virtualenv freeze with an unreachable sandbox path that blocked Python updates; retain the actual requirements and project manifests as authority (#441).
- Native service-health: rebind the registered child to the released Standard toolchain and refresh two-clean-run regenerative qualification, retaining prior authority history. Record current evidence for all 18 promoted retained Components; importer cutover and wrapper retirement remain open.

- Dependency security: remove the unpatched Jest/deepmerge test chain by moving the remaining 128 service/model tests to Vitest, update affected transitive packages, and point Dependabot at actual retained workspace manifests (#441).

- Flight Planner: save browser-local aircraft registrations and reusable cruise/fuel planning values with explicit units, protected concurrent edits and visible persistence failures (#422). Shared feedback dialogs show Close after a successful issue submission and prevent duplicate submissions (#423).

- Legacy weather station, regional and text briefing endpoints include TAF forecasts alongside METAR observations, explicit per-product availability and UTC source/validity times. Weather cards, map popups and middleware share the same payloads; obsolete multi-day forecast controls are removed and stale selections no longer overwrite current results (#459).

- Application data review: Flight Planner, Weather Briefing, Preflight Check, Flight School dispatch/booking views and mission briefs now carry route/station context into TAF/METAR corridor reports, modeled winds, NWS alerts/forecasts, FAA NAS events, center advisories and openAIP reference lookup through the public gateway. The shared data view loads asynchronously so asset delays cannot block the existing application interface. Source times, missing data, licensing and partial failures remain visible; preflight decisions remain user-controlled (#453).

- Aviation API/MCP: add route-wide TAF/METAR briefings with nearby station discovery,
  spherical route distances, forecast validity selection and explicit partial results.
  Expose registered openAIP reference data, NWS alerts/forecasts, FAA NAS airport
  events, NOAA center advisories and modeled pressure-level winds, plus a
  source/readiness catalog. Extend isolated route-weather verification to cover
  full TAF text, UTC timing and provenance for both route airports.

- Flight Planner: show complete TAFs with UTC issue/validity times and NOAA source
  details alongside METARs for all airports in the planned route.

- General aviation API/MCP: expose sourced airport runways, frequencies and dated
  fuel/service records; aircraft reference profiles; wind, fuel, density-altitude
  and weight/balance calculations; multi-leg navigation logs; GeoJSON map layers;
  NOAA aviation weather products and FAA TFR summaries. Add full operation schemas
  through HTTP, an MCP resource and `v1.planning.describe`.
- Weather: accept NOAA METAR/SPECI report prefixes and stop presenting cloud-cover
  ceiling estimates as observed flight conditions. Validate terrain input bounds
  and report the actual terrain provider, including fallbacks.

- Repository: use GitHub Issues and PRs for all engineering work and review;
  migrate outstanding records, preserve historical task references, and replace
  the retired tracker contracts, CI gates and runtime reporters with GitHub adapters.

- Meta App: route all deployed application hosts through the shared HTTP/MCP
  registry, preserve native sessions and URLs, and support live WebSocket upgrades.
  Add preflighted ingress updates with Caddy validation and rollback.
- G1000 Simulator: install the production WebSocket transport and qualify the
  actual Uvicorn handshake and telemetry channel.

- Meta App: add a versioned HTTP edge gateway, service catalog, OpenAPI and MCP
  tools over the service namespaces. Keep public routing independent of upstream
  addresses and versions through reviewed bindings and compatibility adapters.
  The HTML launcher and direct service URLs remain available.

- Hosted Flight Planner: enable current weather and all four map overlays, deploy
  the airport/terrain repairs, and verify live planning and weather on desktop and
  mobile. NOTAM integration still awaits provider access.

- Flight Planner: provide the frontend build-metadata endpoint and a self-contained
  aviation favicon, removing missing-resource errors from live planning.

- Flight Planner: load weather map overlay configuration from the hosted runtime,
  keeping server credentials private and browser configuration uncached. Align the
  deployed browser inventory with the VFR form without instrument procedures.

- Aviation airport SDK: prefer exact airport codes over prefix aliases and keep
  cached aliases from selecting a different airport on a later lookup.

- Flight Planner: remove instrument-procedure selection from VFR planning and split
  large terrain profiles into bounded Open-Meteo elevation requests, preserving
  sample order and unknown elevations.

- Release engineering: record verified 1.0 publication, advance the development
  version to 1.1.0, and end the completed release lockdown.

## 1.0.0 - 2026-11-02

[README.md](https://github.com/jordanhubbard/Aviation/blob/v1.0.0/README.md)

Aviation 1.0 brings the applications onto shared aviation SDK contracts and
implementations, with dedicated SDK tests and thin application adapters. All
47 original tracker contributions are resolved. All twelve deployed application
builds have qualified explanation/follow-up flows and isolated remote inventories,
including mobile and injected-failure cleanup with zero residual test state.
Retained application integrations remain the release authority; native Component
acceptance and application cutover are tracked separately.

- Qualified planning IAS/TAS and ISA Mach conversions across the TypeScript and Python
  SDK bindings, with shared valid and fail-closed Component vectors.
- Qualified shared wind components and wind-triangle calculations across TypeScript
  and Python, and migrated Flight Planner's private wind arithmetic to the SDK.
- Removed unused G1000 and Flight Planner private geodesy service scaffolds now that
  realized route calculations are owned by the common Aviation navigation SDK.

- Release engineering: use the repository owner's strict authorization and the
  current monorepo CI workflow for versioned releases.

- Probe Preflight at its declared root health endpoint when launching a private deployment test instance; allow the common SDK CI matrix to be run explicitly for an exact release revision.

- KMLab keeps the latest selected view when an older page request finishes or
  fails, including a Performance refresh after saving a reference table.

- Added the common queued RCC explanation SDK, worker-safe Python/Ring bindings,
  managed broker and shared decision/follow-up UI. Applications provide their own
  decision facts and access policies; provider configuration and request lifecycle
  remain in the SDK. Common SDK CI includes independent JVM broker tests.
- Extended the remote deployment gate to private instances for every service,
  including shared explanation fixtures, follow-up checks and teardown alongside
  each application's tagged data. KMLab's native launcher supervises the same broker.
  Its native deployment also installs the shared Python flight-dynamics package.
- The launcher Settings page shows the shared service catalog and links to each
  application's settings without opening an editor against a missing API.

- G1000 settings now use the shared Python configuration and authenticated HTTP
  adapters with the compiled encrypted keystore provider packaged in the runtime
  image. Normal writes require operator authorization; isolated tests use SDK
  credentials and run-owned stores. Real image HTTP and desktop/mobile browser
  checks cover persistence, fresh reads, deletion and failure cleanup. The shared
  panel counts configured fields consistently with its service cards.

- Preserved the SDK root declaration alongside its public subpath type mappings
  for legacy TypeScript consumers, with a required consumer build in SDK CI.
- Patched the full workspace's existing test, lint, browser and documentation
  dependency chains within their current major versions. The complete pnpm
  audit now reports zero high or critical findings, including development tools.
  Dependency CI audits that full graph, and the monorepo build gate compiles
  every Node workspace consumer.

- Added a bounded compiled keystore bridge for Python SDK consumers, with
  cross-process encrypted-store tests, E2E ownership checks, serialized writes
  and atomic publication. Shared settings now require explicit successful save
  confirmation before showing a configured key; desktop/mobile browser checks
  run in SDK CI. Browser consumers use pure SDK leaf modules so G1000 starts
  without importing server-side Redis code. G1000 backend persistence, runtime
  image qualification and exact published-build acceptance pass, including zero
  residual state after success and injected failure.
- Patched the SQLite build dependency `tar` to 7.5.22 after the production audit
  identified high and critical archive-processing advisories.

- Remote E2E now verifies Preflight profile reload/clear and KMLab browser
  upload/read/delete against real isolated state, including fresh-context reads
  and injected-failure cleanup. Native HTTP tests use common SDK signing/tagging
  and check persisted row ownership and production/test separation.

- Native KMLab E2E now runs in a bounded transient user service with a private
  runtime directory and process group. The service manager removes tagged data
  and child processes after helper or controller loss; hard-crash regression
  tests are required in native CI.

- Isolated E2E instances and dedicated SSH forwards now have independent bounded
  lifetimes, so controller loss cannot leave them running indefinitely. Cleanup
  removes only expired resources with matching SDK lease, application, run and
  container identities, and protects active resources and controller collisions.
  Shared request credentials leave clock headroom below the verifier ceiling.

- Flight Tracker remote E2E now exercises its real track/remove APIs in a
  separate signed service process, preserves SDK tags through tracking history,
  verifies state from a fresh browser context, and proves zero-residual cleanup.
  Its service and HTTP isolation tests now run in blocking application CI.

- Patched the shared Vitest/mocker toolchain and Vite dependencies, including
  their vulnerable PostCSS and nanoid resolutions. Apps using React plugin 6
  retain Vite 8; G1000 receives the compatible Vite 6 patch.

- Missions BRIEF now displays the actual mission detail response and description;
  browser writes return valid CORS headers, and mobile controls and long modal
  text remain reachable. Its SDK-backed E2E traversal now uses real isolated H2
  reads and writes for review, completion, feedback and admin flows, with
  nine-table ownership checks and zero-residual cleanup on success and failure.

- Strengthened remote E2E checks: Planner loads saved plans from its isolated
  server store, tags imported plans across restart, and exercises route results
  and the import dialog. Map transitions avoid stale Leaflet animations and use
  SDK airport viewport bounds. Flight School uses booking-state fixtures and the proper
  role for each screen, rejects unexpected redirects and HTTP/console errors, and
  loads existing stylesheet and image resources. Screen adapters emit individual
  results and support mobile viewports and retained captures.

- Added Component-owned COM/NAV tuning, PTT, auxiliary audio, and marker-input
  controls with shared TypeScript/Python conformance vectors. Flight Planner now
  composes the common controls, and its Python CI gate is blocking. Accident Tracker
  now reconciles adjacent-day or missing-registration reports against persisted
  events while preserving provenance and rejecting ambiguous or conflicting matches.
  Unidentified reports stay distinct through batch processing and persistence;
  provider record IDs handle shared archive URLs and repeat imports. The legacy
  database constraint migration preserves IDs and dependent records and rolls back
  if it encounters unrecognized schema.
- Consolidated the 1.0 dependency requests into the retained workspace, including
  current CI actions, TypeScript and Node declarations, Vitest, Vite, Redis,
  UUID, MSW, and Python application requirements. Kept the Flight Planner ESLint
  parser and plugin on matching versions.
- Reconciled fourteen historical branches and four worktrees for 1.0, preserving
  local edits on recovery refs. Recovered router and classification tests, the
  AI explanation timeout and Accident Tracker control, and missing Makefile help;
  added persisted-filter and Weather Briefing NOTAM regression coverage.
- Qualified and registered the first source-free native Aviation SDK library,
  `aviation.service.health`, with TypeScript declarations, two clean regeneration
  runs, independent package acceptance, 19 parity cases, and retained evidence.
  Application compatibility cutover and Python authority transfer remain pending.
- Corrected release validation to run the Aviation monorepo suite and publish a
  GitHub release instead of testing the framework starter sample.

- Added an independently locked, Component-owned TypeScript qualification candidate
  for `aviation.service.health`, with a dedicated build and 20 verifier-vector tests
  in Common Aviation SDK CI. The application-facing TypeScript and Python realizations
  remain retained release authority until regenerative qualification and consumer
  parity authorize their transfer.
- Classified every remaining retained-wrapper top-level path in a machine-checked
  ownership inventory. Removed six stale nested GitHub metadata files plus obsolete
  Cursor, Loom, responsible-vibe, and Claude-template bootstrap artifacts; retained
  conformance vectors, application state, build configuration, documentation, plans,
  and historical records now have explicit non-Component boundaries.
- Classified every retained deployment, monitoring, repository-script, and integration
  harness path in a machine-checked inventory; removed three dead conversion/validation
  residues and repaired the documented, tested root keystore operator commands.
- Added a machine-checked workspace package/build graph covering every shared and
  application package plus all twelve application build authorities. Common SDK CI
  now validates the graph and independently runs the Aviation Config test suite.
- Removed Accident Tracker's fabricated feed fallbacks, dead fixture files,
  ineffective in-memory seed command, and obsolete private airport sample. ASN and
  AVHerald failures now yield no records, parser behavior remains covered by synthetic
  unit inputs, and airport enrichment continues through the common Aviation SDK.
- Classified persistence and credential acquisition across all 12 applications in a
  machine-checked retained-runtime inventory. Application databases, JSON files,
  browser state, caches, and provider credentials remain adapter-owned rather than
  being misrepresented as aviation SDK Components. Common SDK CI now runs the shared
  keystore's TypeScript tests, and its Python binding has independent fallback,
  required-value, caching, listing, and explicit-store tests.
- Classified the common SDK's bundled OurAirports catalog as a public-domain derived
  snapshot with unknown freshness, and Flight Planner's openAIP/mixed airspace caches
  as separately licensed retained app data with unresolved historical provenance.
  Exact digest/count manifests, cross-language SDK tests, a fail-closed refresh path,
  and visible openAIP attribution now enforce those boundaries.
- Added an independently specified and cross-language tested
  `aviation.testing.e2e` Component for run and application identities, short-lived
  HMAC credentials, isolated paths, and immutable test-record tagging. Aviation
  Accident Tracker, Aviation Chat, Flight Planner, and Flight Track Analyzer consume
  the qualified SDK contract while HTTP routing, database creation, fixture formats,
  cleanup timing, browser orchestration, and deployment remain application policy.
- Added an independently specified and cross-language tested
  `aviation.service.lifecycle` Component for deterministic start, stop, failure, and
  reset transitions. The shared TypeScript `BackgroundService` now exposes in-progress
  and failed states, rejects concurrent transitions, captures hook errors, and prevents
  disabled startup; Weather Briefing consumes that common base instead of maintaining
  private lifecycle methods.
- Added an independently specified and tested `aviation.service.health` Component
  with shared TypeScript/Python status normalization and report-construction vectors.
  Aviation Chat, Flight Tracker, Weather Briefing, G1000, and Flight Planner health
  endpoints now delegate their common payload semantics to the SDK while retaining
  HTTP routing and application-specific operational detail policy.
- Added an independently specified and tested `aviation.ui.panes` Component for
  deterministic pane ordering, default selection, navigation, reordering, closeability,
  and close-state transitions. Meta App now delegates initial selection to the common
  UI capability while G1000 continues to publish the shared pane contract; rendering,
  URLs, icons, styling, persistence, and layout remain application policy.
- Added an independently specified and tested `aviation.alerts` Component with
  shared TypeScript, Python, and Go severity normalization, stable ordering,
  acknowledgement reconciliation, and highest-active-severity vectors. G1000's alert
  service and live Zustand store, the UI framework, and Flight Planner's live alert
  manager now consume the portable core. Flight Planner retains its extended
  critical-before-warning tie-break, while applications retain thresholds, messages,
  timestamps, persistence, events, sounds, visibility limits, and rendering policy.
- Added an independently specified and tested `aviation.notam` Component with
  shared TypeScript/Python normalization, classification, effective-window and route
  filtering, stable severity ordering, and text-formatting vectors. Weather Briefing
  continues to consume the common SDK while FAA HTTP/authentication, development
  fallback, and application presentation remain outside the portable authority.
- Added an independently specified and tested `aviation.logbook` Component with
  cross-language validation for common flight-time accounting, student restrictions,
  role normalization, flight-condition totals, and landing consistency. ForeFlight
  Dashboard now delegates that portable policy to the SDK while retaining provider
  CSV repair, registration and route heuristics, certificate advice, persistence,
  accounts, and presentation as application behavior.
- Promoted ForeFlight Dashboard's private 170-code aircraft type-designator support
  snapshot into cross-language `aviation.aircraft` APIs with Component-owned vectors,
  deterministic lookup/suggestions, and independent SDK tests. ForeFlight now keeps
  only compatibility response shapes and logbook-specific validation policy.
- Added fail-closed manufacturer/model matching to both `aviation.aircraft`
  bindings and migrated Flight School's fleet page to qualified SDK reference
  identity, weight, fuel, and performance data. Fleet registration, rates,
  equipment, availability, bookings, and maintenance scheduling remain application
  policy; two unused invalid maintenance helpers were removed.
- Migrated Flight Planner's retained ADF bearing, DME ground range, VOR/HSI angle,
  and GPS track normalization to the independently tested `aviation.avionics`
  realization. Random GPS error injection, approach orchestration, CDI sensitivity,
  TO/FROM selection, and instrument presentation remain application policy.
- Migrated G1000 backend heading normalization, shortest-turn error, and geodesic
  position stepping to `aviation.navigation`. Flight Planner now delegates its
  retained dynamics heading semantics to the same SDK while preserving the legacy
  `+180` compatibility response and application-owned controller/alert policy.
- Qualified coordinated-turn bank and deterministic synthetic piston-engine
  instrumentation across Python and TypeScript `aviation.flight-dynamics` bindings.
  Flight Track Analyzer now delegates common turn physics while retaining measured
  inference, and G1000 delegates engine state plus MFD geodesy while retaining session,
  alert, gauge, and pixel policy.
- Qualified shortest heading differences, circular heading means, runway designators,
  and reversible local tangent-plane projection across both `aviation.navigation`
  bindings. Flight Track Analyzer now retains only vectorized track adaptation, and
  G1000 HSI retains only display scaling and styling instead of private navigation
  formulas.
- Qualified east/north wind-vector decomposition in both `aviation.navigation`
  bindings and migrated Flight Track Analyzer's fitted-wind, reported-wind, and
  airport-distance calculations to the common SDK while retaining its spatial index
  and measured-track policy.
- Added cross-language C182T and SR22 Perspective 3600 operating profiles and linked
  their flight-dynamics models to the common aircraft authority, removing duplicated
  limits, fuel, weight, dimensions, and reference-performance data from model files.
- Link the common C172S flight-dynamics model directly to `aviation.aircraft` and remove
  its duplicate serialized operating limits, dimensions, fuel capacity, and reference
  performance while retaining physics-specific model data and calculations.
- Qualified a cross-language C172S sample loading profile in
  `aviation.weight-balance`, explicitly linked it to `aviation.aircraft`, and migrated
  G1000 Trip Planning away from its mismatched C172N record while retaining entered
  occupant, baggage, and fuel values as application state.
- Expanded `aviation.aircraft` into a cross-language identity and reference-profile
  authority with ICAO lookup, fuel/weight limits, dimensions, and cited C172S
  performance data. Flight Planner's contradictory private YAML profile was removed;
  Flight Planner and G1000 now derive bundled C172 selectors and defaults from the SDK.
- Added an independently tested `aviation.aircraft` Component with a portable C172S
  operating profile shared by TypeScript and Python; G1000's airspeed tape now derives
  its color arcs and never-exceed marker from the SDK instead of private V-speed data.
- Added Component-owned pressure-altitude, ISA-temperature, and density-altitude
  vectors to both Aviation SDK language bindings; Flight Track Analyzer now delegates
  atmospheric normalization to the Python SDK while retaining entered-POH interpolation
  and measured-track comparison as application policy.
- Replaced G1000 Trip Planning's private flight-time, reserve-fuel, density-altitude,
  station-moment, and CG formulas with the TypeScript Aviation SDK and its shared C172
  profile; the application now retains only interactive state and presentation.
- Replaced G1000's private route-distance and initial-course formulas with the Python
  `aviation.navigation` realization while preserving route presentation and rounding.
- Removed five independent Flight Planner haversine implementations; route sampling,
  A* routing, local-airport planning, approach waypoints, and navigation helpers now
  delegate great-circle distance to the Python `aviation.navigation` realization.
- Promoted weight-and-balance loading and envelope interpolation into a tested
  `aviation.weight-balance` Component; Preflight Check now loads the built browser SDK
  realization instead of maintaining its own calculation module.
- Added configurable fuel-reserve vectors to `aviation.navigation`; Flight Planner now
  delegates route time, fuel consumption, reserve, and range arithmetic to the common
  SDK while retaining route selection, refueling stops, and response construction.
- Extended `aviation.flight-dynamics` with independently tested active/armed mode,
  capture, target-vertical-speed, and disconnect transitions; G1000 now delegates its
  flight-director state machine to the SDK while retaining simulator-specific capture
  thresholds, PID reset timing, limit annunciation, and stepping.
- Moved axis-controller, mode-transition, autotrim, and envelope-protection
  qualification into the independently tested `aviation.flight-dynamics` Component;
  Flight Planner now instantiates those common controllers directly instead of
  maintaining an app-local compatibility implementation.
- Added cross-language marker-beacon, audio-panel, and transponder models to
  `aviation.avionics`, including explicit site catalogs, bounded levels, octal squawk
  normalization, and deterministic IDENT timing; G1000 now delegates those models to
  the common SDK while retaining its simulator-specific catalog and orchestration.
- Added cross-language ADF and DME receiver models to `aviation.avionics`, including
  deterministic station selection, bearing/range geometry, service-volume behavior,
  and unavailable-signal handling; G1000 now delegates to the common models and shared
  navigation-data catalog instead of returning fixed-zero radio placeholders.
- Added cross-language, independently tested AHRS, ADC, and GPS models to
  `aviation.avionics`; G1000 and Flight Planner now delegate to the common Python
  realization, and the former zero/`None` placeholder APIs were removed.
- Promoted telemetry/command schemas, flight-plan exchange, display layout, render
  pipelines, and functional canvas primitives into an `aviation.avionics` Component
  with independent protocol/rendering tests; G1000 now consumes the shared telemetry
  types and runtime guards instead of maintaining its own full-snapshot schema.
- Promoted atmosphere, deterministic wind, aircraft performance/model validation,
  rigid-body integration, scalar physics, and autopilot PID primitives into an
  `aviation.flight-dynamics` Component with independently runnable acceptance
  vectors; Flight Planner delegates its duplicate formulas and PID state, while
  G1000 delegates bounded PID behavior and common C172 model data to the package.
- Promoted navaids, procedures, airspace ingestion, provenance, and freshness into an
  `aviation.nav-data` Component with shared TypeScript/Python acceptance vectors;
  Flight Planner and G1000 now delegate their common navigation-data catalogs to the
  SDK. The retained `@aviation/nav-data` package now contains only provider adapters
  for OurAirports, openAIP, and FAA CIFP; duplicate database, cache, search, distance,
  and procedure-selection implementations were removed.
- Promoted METAR parsing, flight categories, provider normalization, forecast access,
  and departure-window scoring into an `aviation.weather` Component with shared
  TypeScript/Python acceptance vectors; Flight Planner now delegates its common
  weather services to the SDK.
- Promoted airport identity, normalization, lookup, search, proximity, and field
  elevation into an `aviation.airports` Component with shared TypeScript/Python
  acceptance vectors; Flight Track Analyzer now consumes SDK-normalized airport data.
- Began the common Aviation SDK migration with a native `aviation.navigation`
  Component, shared TypeScript/Python conformance vectors, independently runnable
  SDK tests, and a dedicated common-SDK CI workflow.
- Flight Planner no longer crashes when procedure data is unavailable or malformed; mission planning keeps the procedure selector usable and shows a nonfatal unavailable state.
- Accident Tracker now shows source citations and last successful sync, classifies NTSB operations, offers readable filters, and turns plain-language searches into supported filters without an external token.
- Aviation Missions now stores written feedback on individual completed missions and shows comments under each completion.
- Every Aviation application now has a feedback button that files a contextual issue in the Aviation repository; the button is included in deployed browser checks.
- Preflight Check adds aircraft-specific weight and balance calculations for takeoff and landing, plus a local PAVE risk checklist and a Meta App launch link.
- Meta App now lists only pilot-facing applications; the Aviation Chat API remains available to applications without appearing as a launcher card.
- Flight Planner opens on its planning form and empty state without unrelated G1000 demo controls or a sample canvas.
- Meta App links to all ten other deployed Aviation applications, with a manifest-based browser check for missing destinations.
- Accident Tracker labels explicit accident mechanisms from NTSB probable-cause data and matched reports, shows Unknown when no cause is supported, and links each classification to its source.
- Accident Tracker discovers matching publisher headlines during ingestion, stores citation titles and links, and expands citations beneath each event row.
- Flight Planner loads saved plans from its deployed API route and rejects invalid responses; Aviation Chat explains its API-only role at its root URL.
- Deployment verification now renders all eleven public application roots in Chromium and checks key Accident Tracker, Flight Planner, and Chat interactions.
- ForeFlight Dashboard accepts solo time that overlaps PIC time and verifies a synthetic logbook upload in the post-deployment browser gate.
- ForeFlight Dashboard no longer rejects rapid pattern-work landing counts based on a fixed four-minute-per-landing assumption; post-deployment browser checks cover eight landings in half an hour.
- ForeFlight Dashboard invalid aircraft type guidance now points to ICAO's current Doc 8643 search page instead of obsolete references.

- Restored the Aviation deployment workflow after source relocation: all four image builds and the staging dry run pass on main.

- Adopted the Aviation monorepo into Literate AI with retained application entrypoints, current locks, and retained test evidence.
- Integrated Flight Track Analyzer with bundled airport MSL elevations to support calibrated touchdown detection, plus API, UI, tests, and CI.
- Updated retained dependencies to resolve Trivy findings reported during the conversion.

- Initialized the project with Literate AI's specification-led lifecycle and durable
  user-directed work queue.
