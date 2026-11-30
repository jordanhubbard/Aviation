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

Set `AVIATION_TRACKING_ENABLED=1`, `AVIATION_TRACKING_AEROAPI_KEY` with an existing authorized AeroAPI key, and `AVIATION_TRACKING_BEARER` with a distinct private bearer of at least 32 printable non-space ASCII characters, in the Flight Tracker service environment. Configure an account-side usage limit appropriate to the existing authorization. Give only the private Aviation bearer to the caller as `aviation-tracking`, scoped to the Meta App origin. The provider key stays at Flight Tracker. The public schema requires no credential and exposes no data or service activation status.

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
