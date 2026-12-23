---
name: Standalone weight and balance web application
summary: Define the standalone planning workspace, its private record boundary, and deployment acceptance.
kind: behavioral-contract
---
# Standalone weight-and-balance web application

Owner request: Aviation #803. Serve the maintained W&B workspace as an independent
application at `https://weight-balance.jordanhubbard.net/`, with its own image,
loopback service, health response, gateway namespace and browser entry point.
The owning implementation remains this Component; its SDK boundary is the shared
aircraft-library record client and Aviation's manifest-driven gateway client.

The application reuses Flight Planner's maintained W&B page, calculator, source
discovery and record/review forms. It must not fork the algorithms or create a
second data store. A bounded HTTP facade reuses Meta App's existing gateway
transport to call the canonical Flight Planner W&B API. The provider origin is
fixed by the deployment, never selected by browser input. Only declared W&B
operations are relayed; unsupported paths and methods are refused.

The facade forwards the caller's explicit library Bearer token and preserves
upstream status, response data, authentication challenge and retry/error behavior.
It never injects credentials, retries mutations, accepts cookies as authorization,
or writes request/response bodies to disk. Existing upstream authorization,
revision checks, source review, data bounds and rate limits remain authoritative.
Keep the existing planning HTTP, MCP, SDK and direct-service APIs unchanged.

Register `v1.weight-balance.request`, `v1.weight-balance.describe`, the service
OpenAPI resource and `/api/v1/weight-balance`. Publish full operation schemas,
including downstream security, using the actual provider's current OpenAPI
definitions restricted to this application's operations. Refuse unavailable or
incomplete schemas. Add discovery, routing, privacy and authorization tests.

The UI starts at `/` and supports direct loading of `/weight-balance`. It retains
keys only in memory and marks the whole workspace private. Private records,
loading values and credentials must not enter explanations, feedback diagnostics,
public static files, logs, offline storage or browser service-worker caches.
Shared explanation and feedback controls retain the suite's placement and
privacy contracts. Aircraft-document navigation opens the existing library.

Deploy through the application's manifest, exact image revision, systemd,
loopback publication, Meta App ingress and Caddy HTTPS. Register DNS through the
existing DigitalOcean workflow, refusing a conflicting record. Preserve the
canonical database and both owner-provided aircraft profiles without alteration.
For a first install, start the private provider before requiring its gateway health
route, and prove that route before public Caddy cutover. Preserve the early ingress
guard for existing services and rollback on a failed post-start routing check.

Acceptance includes focused service and frontend tests, synthetic upstream
success/refusal/error/revision/rate-limit checks, real gateway HTTP/MCP/schema
discovery, desktop/mobile browser checks and exact-revision deployed DNS/TLS,
health, authorization and record readbacks. Public health is process/UI health,
not an assertion of upstream availability or flight eligibility. A saved
candidate profile remains a candidate; this extraction grants no flight approval.


## Shared explanation and isolated fixture boundary

The existing broker-child launcher injects `AVIATION_EXPLAIN_BROKER_URL` into the
child. Accept only an explicit HTTP loopback origin with a port and no userinfo,
path, query or fragment. Delegate `/api/explain` and its descendants through the
same bounded/cancelled gateway transport. Keep library Bearer credentials and
cookies out of that broker channel. Forward only content negotiation, the shared
application/capability headers and the existing run/expiry/HMAC fixture headers.
The shared SDK retains request, nonce, application, body, rate and lifetime policy.

Publish the public shared-interface operations and their request/response/security
schemas in the service OpenAPI document and gateway operation catalog. Their
schema owner is `@aviation/ai-explainer` (`protocol.ts`, `explainerRoute.ts`).
`/api/explain/__e2e/fixtures` POST, `/api/explain/__e2e/status` GET and
`/api/explain/__e2e/runs/{run_id}` GET/DELETE belong only to the existing isolated
SDK fixture profile: a fixed app/run, unexpired HMAC headers, fixture tagging and
zero-residual cleanup are required. They are not public production operations.
The SDK does not install them without the isolated run configuration. Validate
unsigned refusal and signed seed/cleanup through the real shared runtime before
repeating packaged browser acceptance. Never add fixture flags to deployed units.

## Live loading and aircraft visualization (#969)

Add a private **Live loading** view alongside the maintained mission planner,
record editor and source discovery. Read tails, their exact configuration revision
and current empty records through the existing catalog session. Revalidate record
kinds and identity/revision bindings before displaying results. Missing arms,
empty conventions, usable-fuel geometry or envelope rows remain explicit unknowns;
do not substitute aircraft profiles or copy owner-provided data into public assets.

Live station inputs include each declared seat, baggage/equipment and each explicit
usable tank quantity. Multiple seats at one station share its station limit. Keep
per-aircraft drafts only in memory; disconnect unmounts the workspace. This view
makes no catalog writes, polling, offline cache, telemetry or credential changes.
Use the existing shared loading capability for all station moments, CG, envelopes,
group limits and fuel geometry. No browser-owned copy of aircraft arithmetic.

Show conservative one-station-at-a-time W&B capacity ranges for supported constant
arm loads. Hold every other load fixed and include applicable station/group/tank
and takeoff-weight bounds. Unknown limits stay labeled; W&B bounds are not seat
ratings or flight approval. Unsupported coupled tank constraints or curved-tank
capacity searches remain unavailable, not zero capacity. Numeric uncertainty must
not produce a passing range. This is a static takeoff planning preview; no fuel
burn, landing, source-admission or flight eligibility is inferred.

Provide an accessible scalable vector aircraft view with distinguishable tandem,
side-by-side and generic cabin layouts, filled/empty seats, baggage and explicit
fuel quantities. Decorative geometry is not aircraft measurement authority.
Keyboard and pointer selection connect drawn stations with their input fields.
Use only presentation metadata derived from fetched aircraft identity to choose a
silhouette; unsupported identities use a clearly labeled generic layout. Never
infer arms, tank placement, fuel balance or seating approval from the drawing.

The CG envelope and takeoff point update on valid edits. Clear old output when
inputs/context become invalid or a different aircraft is being loaded. Provide
loading, unavailable and request-error states. Preserve the existing private
workspace boundary and shared explanation/feedback protections. Qualify live
updates, stale-request refusal, shared-station limits, source gaps, disconnect,
keyboard interaction, responsive desktop/mobile rendering and browser errors.
