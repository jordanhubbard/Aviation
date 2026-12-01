# Registration tracking through Aviation v1

## Provider research

Official sources reviewed on 2026-11-30. Public maps are human viewing products. The API access, credits and license for software use are separate.

| Provider | Registration and position semantics | Access and reuse |
| --- | --- | --- |
| FlightAware AeroAPI | Query recent flights by registration with `ident_type=registration`, then fetch the latest position by FlightAware flight ID. The flight list may include planned flights. The position includes a timestamp and an update source that can indicate projection. Coverage combines multiple networks and varies by aircraft, area and plan. The blocking endpoint explicitly checks public tracking visibility. [AeroAPI OpenAPI](https://www.flightaware.com/commercial/aeroapi/resources/aeroapi-openapi.yml) | API key and per-result-set prices. Personal lists 10 result sets/minute with no monthly minimum and up to $5 of usage free per month ($10 for feeders). Usage can still be billed. Historical access and space-based data depend on plan. Personal is for individual permitted use. Shared, business or redistributive use requires applicable rights. [Pricing and access](https://www.flightaware.com/commercial/aeroapi/) · [Personal license](https://www.flightaware.com/commercial/aeroapi/AeroAPI_Personal_License_Jan2025.pdf) |
| Flightradar24 API | Live positions describe flights currently tracked. Full results include registration, position timestamp and source. Registration can be used in API filters. Historical positions/summaries are separate products. Receiver geometry, transponder and the provider's restricted-aircraft policies affect visibility. Website and API datasets may differ. [API endpoints](https://fr24api.flightradar24.com/docs/endpoints/overview) · [API FAQ](https://fr24api.flightradar24.com/docs/faq) · [Coverage and restrictions](https://www.flightradar24.com/blog/inside-flightradar24/whats-this-plane-doing-answering-recent-frequently-asked-questions/) | Versioned bearer-token API with paid plans, endpoint credits, plan/rate limits and a separate sandbox. Full live positions cost eight credits per returned flight in the current table. Terms restrict automated website access, caching, attribution and onward use. [Plans](https://fr24api.flightradar24.com/subscriptions-and-credits) · [Credits](https://fr24api.flightradar24.com/docs/credit-overview) · [Terms](https://www.flightradar24.com/terms-of-service) |
| ADS-B Exchange | Direct registration and ICAO hex endpoints. Receiver-based ADS-B/MLAT coverage. `seen` tracks last message and `seen_pos` tracks the age of position data. Historical traces are separate. Documentation exposes PIA/LADD flags, and the operator describes the feed as unfiltered. [API docs](https://www.adsbexchange.com/api/aircraft/v2/docs) · [Coverage and API limits](https://gateway.adsbexchange.com/api/aircraft/v2/docs/swagger/index.html?url=%2Fapi%2Faircraft%2Fv2%2Fdocs%2Fopenapi.json) | Separate community map and API. The developer offering advertises $10/month via RapidAPI, with plan quotas and enterprise licensing for business use. Redistribution requires provider authorization. [Developer Hub](https://www.adsbexchange.com/community/developer-hub/) · [Data use policy](https://support.adsbexchange.com/hc/en-us/articles/37364077703693-What-is-ADS-B-Exchange-s-data-use-policy) |
| OpenSky | Live state vectors filter by ICAO24. Registration needs a separate, potentially stale mapping. The vectors distinguish time of last position from last contact, and coordinates can be null. Anonymous vectors have 10-second resolution. Authenticated resolution is 5 seconds, with up to an hour of past vectors. Historical flight records are derived in a later batch. Coverage varies with contributing receivers. [REST docs](https://openskynetwork.github.io/opensky-api/rest.html) · [FAQ](https://opensky-network.org/about/faq) | Live public viewing and quota-limited API access exist, with OAuth client credentials and separate credit buckets. Current daily quotas per bucket are 400 anonymous, 4,000 standard and 8,000 active feeder credits. Licensed users get 14,400 credits per hour. An operational integration requires a written license, even for nonprofits. Terms also govern onward use and citation. [Terms](https://opensky-network.org/about/terms-of-use) |
| adsb.lol | The live API offers registration and hex queries. Its receiver network publishes live data and a separate daily archive. Radio/MLAT visibility varies, and the service explicitly publishes an unfiltered feed. [API schema](https://api.adsb.lol/docs) · [Network](https://www.adsb.lol/about) | Anonymous quota is 500 requests/day/IP. Free and sponsor tiers have different quotas, and rate-limited calls receive 429. API data is subject to ODbL 1.0, including applicable attribution and database share-alike obligations. [API license and quotas](https://www.adsb.lol/docs/open-data/api) |

FAA LADD limits distribution through the FAA feed or display by participating services. FAA PIA puts an alternate temporary address on eligible broadcasts. Registration tracking uses only the provider's exact public registration match. It does not resolve FAA or temporary hex addresses, correlate callsigns, fill coverage gaps from another feed, or use privileged access to blocked data. [FAA LADD](https://www.faa.gov/pilots/ladd) · [FAA PIA](https://www.faa.gov/air_traffic/technology/equipadsb/privacy)

## Integration and access

AeroAPI is the sole adapter because the blocking check and position source let the lookup fail closed. The feature is off by default. It is for a licensed private deployment and a caller entitled to those results. A public or shared deployment must have rights covering that audience. The current list prices are $0.020 for the blocking check, $0.005 for one flight-list result set and $0.010 for the position. The free usage allowance does not establish permission or a zero-dollar cap. No subscription was opened for this work.

An enrolled service obtains AEROAPI_KEY and AVIATION_TRACKING_BEARER from the
[local credential service](credential-service.md) through its compiled identity.
Central outage/authentication failure never falls back to the provider file.
The deployment retains that file and original configuration for explicit recovery;
the enrolled container mounts only its client and protected service socket.

For legacy unenrolled startup, place the existing authorized key as a single plain line in
`$HOME/.config/aviation/aero_key.txt`. Use the Aviation account's home from the
system account database. On the standard hosted instance this is account `jkh`
on `do-host1`, at `/home/jkh/.config/aviation/aero_key.txt`. Set the
`aviation` directory to owner-only mode 0700 and the regular file to mode 0600,
both owned by that account. The parent `.config` must be owned by the same
account and writable only by its owner. The key never belongs in a source checkout.

The deployer discovers the SSH account and checks path metadata on the target.
When the file is present during deployment, the unit checks the original path
again at each start and mounts only that file read-only as
`/run/aviation/aero_key.txt`. The container SHALL run as the validated deployment-account UID (with an equally numbered private group), retaining `--cap-drop ALL` and `no-new-privileges`. This permits owner-only file access without DAC-override capabilities or relaxed permissions. If the file is absent during deployment, the unit
starts without a key mount. Provisioning after that requires an intentional
redeployment to add the mount. Once mounted, the runtime reads it at startup
when tracking is enabled. A later service start picks up file changes.

Set `AVIATION_TRACKING_ENABLED=1` and a distinct `AVIATION_TRACKING_BEARER` of
32–4096 printable non-space ASCII characters in the Flight Tracker service
environment. Bind only the Aviation bearer in the bridge as `aviation-tracking`
at the Meta App origin. The runtime ignores the retired provider-key variable.
No migration reads or modifies its existing on-disk entry. Configure an
account-side usage limit appropriate to the existing license and authorization.
For native local startup the same path is relative to the effective user's home
from the account database. The container with no configured mount never consults
its own home. The public schema uses no credential.

- HTTP `GET /api/v1/tracking/api/registration/{registration}/position` with the private bearer.
- Discover `GET /api/v1/tracking/api/registration/openapi.json`, MCP resource `aviation://v1/tracking/openapi`, or MCP tool `v1.tracking.describe`.
- MCP `v1.tracking.request` with method `GET`, service-relative path `/api/registration/{registration}/position`, and explicit downstream Authorization header. MCP session authentication is independent.
- The audited bridge binding is `tracking:getRegistrationPosition` through `feature-api` action `request`.

Each request checks suppression, then reads one 48-hour flight page and at most one position. It uses the exact registration, the latest actual departure found, and the provider’s matching top-level flight ID. A nested position ID is nullable by design and must agree when supplied. It returns only one receiver/reported observation, excludes projections and ambiguous oceanic observations, and discards invalid or future observations. It never plots a scheduled location or backfills an older flight. Source, coverage scope, query time and provider position time are distinct. `recent` means the reported point was at most 120 seconds old at lookup. `last_seen` means it was older. Neither asserts current flight or location.

A successful search without an admitted observation is `no_report` within the stated search scope. A denial, restriction, missing configuration or provider error is `unavailable`. Rate limits return HTTP 429. Responses are no-store. The lookup performs no background requests, retries, persisted tracks or writes. A process allows one active lookup and at most three starts in 60 seconds, each with a nine-second total provider budget. Hosted gateways forward the caller credential and do not inject the provider key.

## Qualification on 2026-11-30

Sparky built Flight Tracker and its workspace dependencies with the pinned pnpm. The
Flight Tracker suite passed 66 tests, including 17 registration cases. The full
Meta App suite passed 101 tests using the installed Chromium with
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/snap/bin/chromium`. The Codex iOS companion
candidate passed all 36 Aviation feature and specialist tests on the same worker.

The paired loopback check ran the compiled Flight Tracker and real Meta App HTTP
and MCP handlers, with AeroAPI responses injected at the provider transport. It
verified HTTP, MCP resource and describe schema parity, plus the bridge's retained
operation and schema definitions. The SHA-256 of the compact JSON OpenAPI document
was `78e05b8a1aed59086dd9aa6bb306f1de37d7a2cb74588f0fa3efb60ee99176c1`.
The MCP transport credential alone returned HTTP 401 and made zero fixture
provider calls. Specialist 1.3.0 returned a recent reported point in three fixture
calls. A subsequent explicit MCP request with the service bearer returned
`no_report` in two. The run made zero external aircraft-data requests.

The hosted catalog still listed the tracking namespace without the registration
schema. Its schema URL returned HTTP 200 with the Flight Tracker HTML page,
which does not establish route deployment. No AeroAPI entitlement or credential
was available for live verification. The remaining evidence is a deployed
Flight Tracker and Meta App pair, a reviewed and activated matching bridge
package, and one owner-authorized live read using an existing license, approved
spend and a permitted test registration. [Aviation issue #655](https://github.com/jordanhubbard/Aviation/issues/655)

A later single owner-authorized live lookup on Puck used the local candidate's
file loader and official AeroAPI HTTPS endpoint. The blocking endpoint returned
HTTP 200. The registration flight
list returned HTTP 400, and the candidate returned HTTP 503
`unavailable/upstream_unavailable`. No position request followed, and no
observation, altitude or groundspeed was available. The provider error body was
discarded and the read was not retried. This confirms local authentication and
the suppression gate only. Hosted or bridge acceptance remains pending.

Synthetic qualification passed 73 Flight Tracker tests and 17 deployment tests
(two gated deployment cases skipped). Real local Docker fixtures confirmed that
the key filename is excluded from the supported build contexts, and that the
single-file runtime mount preserves ownership and rejects writes. A synthetic Git
archive also excluded the key. No installed service was changed or restarted.


## Offline follow-up on the flight-list HTTP 400

The smoke test reached the flight-list stage only after the suppression check
returned HTTP 200 with `blocked: false`. The second GET used
`/aeroapi/flights/{registration}`, `ident_type=registration`, `max_pages=1`, and UTC
`start` and `end` bounds 48 hours apart. The validated alphanumeric registration
needed no path escaping. The query encoder percent-encoded the timestamp colons.
The retained smoke receipt records the completion time. The original query clock
value and the provider error body were not retained.

The published contract permits the route, registration identifier, page limit
and optional date window. It applies the inclusive start and exclusive end to
the scheduled departure fields. The application separately filters actual
departure time. The examples use whole seconds, while the candidate sends
fractional seconds. The schema describes ISO 8601 datetime or date inputs and
does not expressly reject fractional seconds. There is no confirmed request
defect or provider rejection reason from this evidence. [FlightAware OpenAPI](https://www.flightaware.com/commercial/aeroapi/resources/aeroapi-openapi.yml)

The maintained regression exercises the two-stage failure with a synthetic
registration and a frozen clock with milliseconds. It verifies the exact
encoded request, two provider calls, discarded error details, and an unavailable
result with no observation. No provider credential or network call is involved.

Outstanding acceptance requires fresh owner authorization for one potentially
billed diagnostic against official AeroAPI, using the owner-only key in process
on the authorized host and an approved registration. The diagnostic would check
suppression, then, only if cleared, send one flight-list GET with the same
registration, identifier type, page limit and 48-hour window, formatted at
whole-second UTC precision. It would stop after the list response and keep only
the HTTP status, provider reason code and any safely redacted validation detail.
That isolates timestamp formatting for the diagnostic. It does not establish the
earlier failure's cause by itself. Position, hosted gateway and bridge acceptance
remain separate. [Aviation issue #655](https://github.com/jordanhubbard/Aviation/issues/655)

## Tail-number SDK and map application (#657)

The shared SDK SHALL expose a browser-safe RegistrationTrackingClient through
aviation/tracking. It SHALL normalize tail numbers, validate response identity,
coordinates and timestamp/age consistency, preserve no_report and unavailable,
bound response bytes, support cancellation, and send no retries.

Flight Tracker SHALL serve a responsive tail-number map at /track. The map SHALL
use the SDK and same-origin registration endpoint, with the existing private
gateway bearer supplied by the entitled operator for the current tab only.
The AeroAPI key SHALL remain server-side. No credentials or aircraft positions
SHALL be placed in URLs, local storage or analytics. Changing input SHALL cancel
the previous read, clear its marker and fence late completions. A lookup without
an admitted position SHALL clear any prior point. The view SHALL display provider,
observation time, age and coverage; age SHALL continue to advance on screen.
The map SHALL distinguish last-seen observations from recent reports and SHALL
never describe either as a guaranteed current location. Refresh SHALL require an
explicit action; there SHALL be no automatic paid polling. Map assets SHALL be
local; basemap tiles SHALL retain OpenStreetMap attribution.

The map response and Leaflet tile layer SHALL use strict-origin referrer policy,
so tile requests identify only the application origin, without route, query,
registration or credentials. Direct HTTPS tile requests SHALL retain normal
browser caching and attribution. Tile failures SHALL show a separate basemap
unavailable message without disabling aircraft reports. Automated browser
qualification SHALL intercept tiles locally and verify the browser-generated
Referer; it SHALL NOT use the volunteer tile service as a CI dependency (#662).

## Follow-up diagnostic and timestamp interoperability (#657)

The owner-authorized diagnostic for N74628 returned HTTP 200 for suppression and
HTTP 200 for the registration flight list (four flights) with whole-second UTC
bounds. It stopped without requesting a position. The adapter now formats its
query bounds at whole-second precision, matching the accepted request and
published examples. This establishes an accepted request format; it does not
prove why the original fractional-second request failed. Provider error replies
still stop the lookup without retries or disclosure of response details.

### SDK and map qualification

On Sparky, both SDK module builds and the Flight Tracker dependency build passed.
All 23 new SDK cases and all 74 Flight Tracker cases passed. The compiled browser
check passed at 1440x1000 and 390x844 with the actual SDK module, HTTP handler,
three-stage synthetic AeroAPI transport and Leaflet map. It covered reported and
last-seen markers (including zero coordinates), no-report, restrictions, rate
limits, selection cancellation, token clearing, overflow and resized tile
coverage. The two expected error-status fixtures were accounted for explicitly;
there were no other browser console or page errors. A second run used real
OpenStreetMap tiles, and desktop/mobile screenshots were visually inspected.
Neither browser run requested external aircraft data.

All five repository inventory/tracking validators passed. The supported framework
checkout passed project validation. Full litai verify passed authority and all
20 current locks; it failed the existing configured test-receipt gate with
project.test_receipt_stale. No receipt was regenerated or relabeled as current.
The installed host CLI is older and reports project.component_migration_required;
that failure is distinct from validation using the supported framework checkout.

Live acceptance is currently the bounded suppression/list diagnostic above.
Integrated SDK position verification, review/CI and deployment remain open in #657.
