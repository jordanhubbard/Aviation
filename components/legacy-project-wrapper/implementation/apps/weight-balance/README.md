# Aviation Weight & Balance

Dedicated application: <https://weight-balance.jordanhubbard.net/>.
Owner: [Aviation #803](https://github.com/jordanhubbard/Aviation/issues/803).

The separate browser entry reuses the maintained W&B workspace in
`../flight-planner/frontend/src/pages/WeightBalancePage.tsx`. Build configuration
`vite.weight-balance.config.ts` excludes the Flight Planner shell and its offline
service worker. This app has no aircraft database or record migration.

`server.mjs` serves the browser assets and relays only manifest-declared W&B
operations using Meta App's bounded gateway transport. Production's provider is
the existing HTTPS Flight Planner service. Explicit caller Bearer authorization
is forwarded; no administrative credential is stored in this image or injected
into requests. The existing private-library key remains required in the UI.
The canonical service enforces record revisions, review, payload bounds and its
existing per-process read/write rate limits. HTTP errors and `Retry-After` remain
visible; no mutation is retried automatically. Responses are private/no-store.

The application exposes `/api/health`, filtered `/api/openapi.json`, and the
existing service-relative `/api/aircraft-library/weight-balance/*` operations.
The new gateway namespace is `/api/v1/weight-balance`, with corresponding
`v1.weight-balance.request`, `v1.weight-balance.describe` and
`aviation://v1/weight-balance/openapi`. The facade uses the gateway's 4 MiB
response bound, which contains the catalog's existing 2 MiB maximum; it exposes
no large-body, streaming or WebSocket operations. The old planning namespace and
the caller-supplied `/api/performance/weight-balance` API remain unchanged.

Deploy through `deploy/deploy.py`, `deploy/apps.json` and the existing DNS/TLS
workflow. The app uses loopback port 18779; 18778 is reserved for credentials.
Only the new application and updated Meta App need deployment. No Flight
Planner restart or aircraft-data migration is required. Public health checks
identify the exact image revision but do not assert upstream availability.

The normal suite explanation/feedback wrapper remains in use. All W&B content
is private and excluded from the general explanation context; keys and records
are not persisted in browser/offline storage or emitted in application logs.


The child forwards the shared `/api/explain` interface to the existing launcher's
in-container HTTP loopback broker. It preserves the SDK's application, capability
and signed test headers while excluding the private-library Authorization header.
The service document publishes the common public operations. Signed fixture
endpoints stay owned by the SDK's isolated test profile and are absent in
production. No provider or library credential is embedded in public assets.
