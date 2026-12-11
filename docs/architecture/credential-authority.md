# Credential authority in service adapters

> Lifecycle note: School is retired under #792. School-specific storage and credential entries below document retained historical state, not an active service or permission to delete its data.

Owning issue: [#672](https://github.com/jordanhubbard/Aviation/issues/672).
This contract extends the local credential service to the existing application
configuration adapters. It does not introduce browser credentials or change
provider entitlements.

An enrolled normal service must resolve a logical credential through its own
compiled-client namespace before opening a legacy store or consulting environment
values. A logical credential can have an ordered canonical key and explicitly
registered legacy aliases. A present central record or tombstone is authoritative:
the first managed key in that order selects the value or revocation. A central
transport, protocol, authentication or revision failure must propagate as failure.
Only a group for which every central key has never been managed may consult the
legacy canonical store, registered aliases and permitted environment fallback.
Alias selection is one authenticated `resolve` operation over at most seventeen
ordered keys, including the canonical key. The store reads the group under one
shared lock; separate per-alias reads do not establish this snapshot. A managed
resolution returns its selected key, including for tombstones; an unknown group
omits it. The typed Node and Python bindings reject selection outside the requested group. Endpoint
alternatives that need different composition (URL versus host) must use this
selection before any legacy fallback.
Alias groups must be bounded and contain explicit names; they are not a search
across services or provider accounts.

Configuration adapters must retain whether resolution was managed, so a revoked
endpoint cannot accidentally activate a legacy host-derived endpoint. Raw empty
strings remain values; only explicit absence enables an allowed default. A
credential loader's cache must not hide central rotation or revocation.

Normal settings writes and deletes must use the same authenticated namespace as
reads. They fetch the current revision and perform one compare-and-swap operation;
a conflict is reported and never silently retried or redirected to the legacy
store. Deleting a never-managed key creates an authoritative tombstone. Central
metadata enumeration must omit values and must not invent creation/update times.
An isolated E2E run continues to use its explicitly selected, run-owned fixture
provider; enrollment must never redirect those fixture mutations to production.

Each service composition must remove direct environment-first credential paths.
Nonsecret paths, ports, build metadata and feature switches remain ordinary
configuration. Source-only enrollment of a normal app does not establish enrollment
of separately rendered workers or a native service with another environment file.
Those actual deployment paths require their own source and hosted qualification.

Acceptance uses disposable credentials, aliases, stores and service compositions.
It covers central rotation, tombstones, unknown keys, malformed replies, denied and
unavailable service outcomes, stale legacy inputs, CAS conflicts and isolated-run
separation. No provider request or real account-data mutation is needed.


## Delivery boundary

The initial adapter change covers the native atomic alias/metadata operations,
Node/Python/Clojure bindings, the Node and Python keystore adapters, Python
AviationConfig, shared RCC explanation configuration and the Chat gateway reader.
This is a staged delivery under #672. Direct credentials in the other application
adapters, worker enrollment, native environment migration and hosted qualification
remain separate acceptance items on that issue; passing these shared checks does
not establish those application paths.


## Administrator credential consumers

Privileged authentication requires an explicit nonempty configured credential;
never-managed absence does not authorize a published password/token or an empty
comparison. Credential resolution occurs for each authentication attempt, so
rotation and revocation apply to subsequent decisions without rebuilding callers.
Malformed or missing authentication input is rejected before any operator effect.
Authority failures deny authorization and reveal no supplied or stored values.

Missions' mounted simple-admin login uses this policy while preserving its
independent email-admin path and existing database session semantics. Revoking a
simple-login password prevents new simple logins; session revocation is a separate
policy. Isolated test runs refuse normal administrator login before consulting a normal
credential provider. Their existing synthetic administrator flow is permitted
only for valid signed traffic supplying `E2E Admin` and that run's ID, with the
process database bound to the canonical isolated H2 path. It creates a disposable
session in that run's database. Invalid signatures, fixture inputs or database
bindings deny before session creation; this path never reads normal credentials
or email accounts.

Accident Tracker's mounted ingestion trigger requires the same authoritative
administrator token used by its retained admin helper. Authentication precedes
calling ingestion. Signed isolated-test traffic cannot invoke this operator effect.
Its GraphQL factory and ForeFlight's JWT helpers are currently retained, unmounted
code; helper qualification must not activate them or claim a hosted login path.
JWT helper rotation, when qualified, uses only the current configured signing key
and refuses revoked, missing or unavailable keys.


## GitHub reporting credential consumers

Shared Node and Python issue reporters, and Meta's manual feedback transport,
resolve `GITHUB_ISSUES_TOKEN` for each effect using the actual application's
service identity. A centrally managed value supersedes explicit constructor and
environment values. Managed absence, empty or malformed values, identity/schema
errors and unavailable helpers deny the effect without a legacy fallback.
Only unenrolled or centrally never-managed credentials allow existing explicit
constructor/current environment compatibility. Resolved central tokens are not
retained on reporter instances. Token values are nonempty printable ASCII without
whitespace, bounded to16KiB.

Isolated E2E mode refuses credential access and GitHub HTTP effects before either
occurs, including when automatic-reporting FORCE is enabled. Automatic reporting
retains its opt-in/debug, five-attempt HTTP budget, deduplication and no-retry policies.
Manual feedback retains its origin, payload and per-address limits. Repository
and API URL options keep their existing construction-time configuration API.

Process/log hook registration retains its existing startup installation policy.
Installed hooks use current tokens for each event. A hook skipped for missing
startup credentials requires a normal restart after initial configuration;
existing reporter instances and manual feedback can observe newly configured
tokens without reconstruction. Credential errors return generic unavailable
results without exposing supplied/provider values or escaping into error hooks.

## Credentialed OpenWeather response caches

The Python OpenWeather adapter resolves the ordered logical group
`OPENWEATHERMAP_API_KEY`, `OPENWEATHER_API_KEY` once per invocation, before any
fresh or stale response-cache access. An enrolled caller uses its compiled client
and validated expected service identity. A managed tombstone, empty/malformed
value, denied access, malformed authority or store error prevents cache access and
provider transport; conflicting explicit or environment credentials cannot revive
it. Explicit credentials and the existing canonical/alias environment precedence
remain compatible only for unenrolled or atomically never-managed authority.
Signed isolated runs refuse before normal-client access or provider transport.

Cache entries are partitioned by a nonpublic digest of credential namespace,
selected key/revision and value (or permitted legacy identity); raw credentials
never appear in cache keys. Recheck authority on every invocation, including warm
cache hits. Five-minute caching and stale fallback remain permitted only within
the same currently authorized identity after a provider refresh failure. Rotation
cannot reuse another identity's cached/stale response. The fixed OpenWeather URL,
imperial provider fields, twenty-second request and no retry remain unchanged.
Credential/transport failures expose only generic errors, without credential values,
request URLs or private exception context.
An already admitted in-flight request retains its credential snapshot; revocation
controls subsequent invocations rather than cancelling an outbound request.

Flight Planner's compatibility adapter supplies its literal `flight-planner`
identity for its actual weather route. Acceptance exercises this application
composition and the native-client boundary with disposable records and mocked
HTTP, including rotation and revocation after warming the cache. Uncredentialed
Open-Meteo/METAR behavior, normalization, other Planner providers/settings and
Foreflight library/CSV paths are outside this delivery slice.

## Legacy HTTP credential writes during migration

Normal Planner, Foreflight and FlightSchool settings are explicitly read-only until the common authenticated
settings adapter and its field compatibility are admitted. Each GET retains its current
status shape and declares `write_access.enabled=false` and `requires_token=false`,
which the existing shared panel uses to disable edits. POST refuses every payload
with fixed HTTP503 before body validation, subprocess execution or credential-store mutation;
no supplied value is passed in process arguments or echoed in an error. Environment
flags and arbitrary Bearer headers cannot silently enable this legacy route.

This bounded #682 repair removes the three unauthenticated legacy writers. The old
CLI targets legacy storage, not native-client bindings; successful hosted mutation
has not been established. It does not
activate a new operator token or central mutation endpoint. The existing signed
Planner isolation middleware and the common SDK's separately qualified isolated
settings adapter retain their boundaries. Planner currently mounts no separate
settings-write fixture flow. The complete authenticated/CAS settings migration and
current status/provider resolution remain tracked under #672.

## FlightSchool provider bootstrap and private fixtures

The production image includes the existing Python keystore loader beside the shared
SDK. If its provider cannot initialize while a compiled client is configured, or
while an isolated run is selected, neither the secrets wrapper nor configuration
import may choose environment/development defaults. Failure is fixed and redacted.
Later wrapper reads and HTTP settings status retain the same refusal; status returns
fixed503 on authority errors, not conflicting environment flags. Unenrolled or
atomically never-managed records retain the existing legacy/.env compatibility.
Defaulted credentials continue through the common loader's managed-absence fence.

Optional Google redirect configuration applies its localhost default only to
never-managed/unenrolled absence. Managed absence or blank remains unavailable;
calendar auth is not constructed with incomplete startup configuration. This does
not initiate an OAuth flow or change existing account grants.

The already packaged Node bridge remains the provider for sealed fixture state.
Before either seeding or importing Config, the isolated launcher supplies
`/tmp/aviation-e2e/<run>/settings.keystore` and a synthetic run-specific encryption
key, overriding `/data/.keystore`. Existing common explicit-store selection, record/run validation and
signatures apply; no normal credential-client or environment fallback is allowed.
Fixture reads/writes are tagged; untagged or wrong-run records are rejected.
The launcher selects its private tmpfs path; the common library does not impose a
general normal-directory denylist on every explicit store path.
FlightSchool CI builds the existing common Node bridge before application tests;
its actual tagged-provider checks are required rather than skipped when unbuilt.

Existing Flask Config/session/CSRF, database engine, SMTP and Google configuration
remain process-start snapshots. A fresh process reads current central values;
live session rekey, connection rebinding and operation-time OAuth refresh remain
separate #672 work. No credential import/rotation or normal HTTP writer activation
is part of this slice.


## Planner OpenAIP operation authority

Planner OpenAIP collection operations and source discovery resolve the current
`OPENAIP_API_KEY` through the public common loader before license checks,
provider transport or response-cache access. The service is literally
`flight-planner`; conflicting application identity refuses. Isolated E2E mode
reports unconfigured and refuses collection access before consulting normal
credentials. Provider/bootstrap/schema errors produce fixed unavailable errors.
A managed tombstone or empty value reports unconfigured and refuses collections;
managed malformed values refuse. No environment or explicit Settings value can
replace managed absence or failure.

The Settings field retains only raw explicit/environment/dotenv compatibility;
it is not populated from a startup keystore snapshot. Unenrolled explicit values
remain compatible without requiring the loader. Otherwise, resolve the loader
with its local value cache disabled once per invocation. Only never-managed
results permit raw Settings precedence (including an explicit blank), followed
by the permitted legacy encrypted-store/current-environment result. No current
central credential is cached on Settings or the application client.

Response entries retain fifteen-minute caching partitioned by a private digest
of service, credential key, managed state and value. Every invocation rechecks
authority, including warm hits. Same-value authorized revisions may reuse that
value-identity entry; different values cannot. An admitted in-flight operation
retains its captured key. Fixed origin, header-only credentials, license review,
pagination, sanitization and no retry remain unchanged. Source discovery reports
configuration only, without provider transport. Both operations publish their
HTTP 503 detail schema in the existing planning OpenAPI document and inherited
HTTP/MCP discovery. Other Planner readers and worker
or process-start credential lifetimes remain outside this slice.


## Planner private Flight Service request authority

The mounted Flight Service guard resolves `FLIGHT_SERVICE_TOKEN` on each new
request using the common public Python loader, `use_cache=False` and literal
`flight-planner` identity. A managed value overrides the environment; managed
absence, an empty/short value or unavailable/malformed authority refuses access.
Only a never-managed record preserves the existing environment-token path.
Unenrolled compatibility also retains that path. Isolated runs never consult
normal authority. Existing minimum32-character validation remains.

Blocking local credential IPC runs off the async request event loop under the
existing client deadlines. Resolution and bearer comparison precede body consumption, workflow/dependency
construction, storage and provider operations. Refusals retain fixed401/503 JSON
and private/no-store headers. Public capabilities report current redacted bearer
readiness; missing/revoked/short tokens report false, while authority failures
return fixed503 without provider access. No existing admitted operation is
cancelled or replayed when a token changes. Vendor credentials, confirmation,
action fingerprints, idempotency and operational approval gates are unchanged.

## Aircraft Library and chart operator authorization

The Aircraft Library, equipment inventory, W&B, and sourced performance use the
current `AIRCRAFT_LIBRARY_TOKEN` from the enrolled `flight-planner` credential
namespace. An explicit bearer remains mandatory. Missing or revoked credentials,
unavailable authority, a conflicting client identity and isolated runs refuse
private operations before reading protected data. Normal services have no
environment or legacy-file fallback for this credential.

Chart management resolves `AVIATION_CHARTS_TOKEN` followed by
`AIRCRAFT_LIBRARY_TOKEN` in one atomic lookup. Only a never-managed chart key
lets selection proceed to the library alias. Public chart reads are unchanged.
Library model and Brave Search credentials resolve before their provider effects.
Optional explicitly configured keyless providers remain compatible with
never-managed absence. Managed revocation and store errors prevent outbound
requests rather than activating a keyless or alternate provider. Isolated runs
refuse access to normal credentials. The operator uses the existing private
credential administration channel with no public credential read endpoint.
