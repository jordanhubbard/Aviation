---
name: Exact hosted assets in isolated browser qualification
summary: Candidate static bytes without a normal Meta App dependency.
kind: api
---
# Exact hosted assets in isolated browser qualification

Owner: [#747](https://github.com/jordanhubbard/Aviation/issues/747).

This private browser-fixture API is owned by the retained wrapper. It adds no
application HTTP/MCP operation, provider action or production asset URL. Existing
SDK, origin, authorization, explicit-action and cleanup contracts remain intact.

## Requirement: Isolate the actual hosted scripts

Private browser qualification SHALL serve the current maintained feedback-widget
and performance-reference scripts for their exact canonical Meta App URLs. Reuse
one helper across all applicable consumers and fresh page contexts. Do not depend
on the normal Meta App host, replace a script with empty content, disable a widget
or weaken navigation/actionability deadlines. Existing aviation-data fixture
ownership and request/data behavior SHALL remain unchanged.

### Scenario: A deferred asset cannot reach the normal host

- **GIVEN** normal-host egress is blocked and a page defers the performance script
- **WHEN** private browser qualification installs its exact hosted-asset fixtures
- **THEN** the page completes DOMContentLoaded with the actual reference component
- **AND** canonical asset bodies match the maintained candidate source
- **AND** unrelated normal-host paths and origins are not fulfilled

The private helper accepts a page and a loopback candidate base URL. Packaged
verification is selected only for the owning Meta App candidate. A trusted local
asset-root override is reserved for isolated negative-control fixtures; browser,
HTTP and environment inputs SHALL NOT select it. Only the two fixed filenames and
canonical URLs are supported. Bound each source and packaged body to 1 MiB, reject
missing/nonregular/oversized inputs and packaged-byte drift, and publish only
asset URL, SHA256 and packaged-verification status in the private returned record.

## Requirement: Preserve packaged discovery and provenance

Meta App qualification SHALL compare both served packaged assets with the current
source before admitting them. Keep existing shared explanation SDK and aviation-
data checks. Include the helper and both current source assets in selected native
client-input observations; fixture responses alone do not establish deployment.

### Scenario: Packaged bytes or an owned source are invalid

- **WHEN** an asset is missing, oversized or differs from its packaged response
- **THEN** qualification refuses before a passing browser result
- **AND** original failing evidence remains retained with its actual scope

Keep existing performance-reference source/origin/session validation and literal
provenance browser tests. Use synthetic local test data and normal owned browser
shutdown. Browser fixtures are not native Component or actual-provider acceptance.
