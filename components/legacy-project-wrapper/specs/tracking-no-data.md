---
name: Registration lookup missing-position responses
summary: Distinguish explicit provider NO_DATA from service failure without changing observation authority.
kind: api
---
# Registration lookup missing-position responses

Owner: Flight Tracker within the retained wrapper, issue #705. Preserve existing
public tracking namespace, parameters, schema shapes, authorization and rate limits.

### Requirement: Admit only an explicit selected-position missing-data result

After suppression is clear and the latest exact-registration flight is selected,
the selected flight's position request may report HTTP400 with an explicit JSON
NO_DATA problem. Require the exact application/json media type (parameters
permitted). Read at most8192bytes with strict UTF-8 under the existing overall
request deadline. Accept only an object with exact reason NO_DATA, status400 or
string400, string title/detail, and optional string type/instance fields. Other
fields, including contradictory restriction or observation data, fail closed.
Return the existing HTTP200 no_report/no_observed_position with null observation.
Never classify from human-readable error wording or expose upstream error details.

#### Scenario: A matching flight exists but its position is unavailable

- **WHEN** only the selected exact-flight position step returns the admitted NO_DATA problem
- **THEN** direct HTTP, gateway HTTP and MCP retain the same no-report result
- **AND** the public map shows no observed position, rather than a provider outage or invented marker
- **AND** the lookup stops within the existing three-call ceiling

### Requirement: Preserve genuine failures, privacy and discovery

Generic400, malformed/non-JSON/oversized bodies, wrong problem status/reason,
authorization failures, rate limits, transport errors and NO_DATA at suppression
or flight-list steps retain their declared failure behavior. Preserve exact flight
identity and observation validation, suppression refusal, bounded bodies, public
rate limits and no automatic retries, polling, alternate-flight or cross-source
backfill. Preserve the already sufficient public operation/schema and its existing
catalog/resource/tool identities; qualify client behavior and document this case
in the owning contract. Do not add a namespace or expose the private store.

#### Scenario: An unrecognized provider failure resembles missing position data

- **WHEN** its stage, HTTP status or bounded problem structure differs from the admitted response
- **THEN** it cannot become a successful no-report lookup
- **AND** no error details, provider credentials or inferred position reach callers
- **AND** synthetic direct/gateway/MCP controls prove these distinctions before exact-revision delivery
