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

Acceptance includes focused service and frontend tests, synthetic upstream
success/refusal/error/revision/rate-limit checks, real gateway HTTP/MCP/schema
discovery, desktop/mobile browser checks and exact-revision deployed DNS/TLS,
health, authorization and record readbacks. Public health is process/UI health,
not an assertion of upstream availability or flight eligibility. A saved
candidate profile remains a candidate; this extraction grants no flight approval.
