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

The Meta App private helper accepts a page and a loopback candidate base URL. Packaged
verification is selected only for the owning Meta App candidate. A trusted local
asset-root override is reserved for isolated negative-control fixtures; browser,
HTTP and environment inputs SHALL NOT select it. Only the two fixed Meta App filenames and
canonical URLs are supported by that entry point. Bound each source and packaged body to 1 MiB, reject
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


## Requirement: Pin School browser dependency bytes in isolated consumers

Owner: [#750](https://github.com/jordanhubbard/Aviation/issues/750). The existing
`deploy/hosted-assets.mjs` private fixture boundary SHALL additionally own a
School-only fixed dependency registry. Reuse this boundary for all three School
role pages; do not add a second browser, application route, provider client or
production asset URL. The Meta App helper and its two-asset returned record remain
unchanged. This requirement changes isolated qualification, not normal CDN delivery.

The School entry point `installSchoolAssetFixtures(page, { candidateBaseUrl,
assetRoot })` SHALL accept only an isolated HTTP loopback candidate. `assetRoot`
is an optional trusted local negative-fixture root, never selected by browser,
HTTP or environment input. Its default is `deploy/fixtures/school-assets/`.
The fixed registry SHALL retain the observed Font Awesome 6.0.0, Bootstrap 5.3.0,
Flatpickr and Inter dependency bytes, including required CSS font references.
Record exact resolved versions/URLs, SHA256, byte counts, source package integrity
or captured-response comparisons and upstream notices. Unversioned source URLs
are fixed aliases to reviewed bytes, not permission to refresh at runtime.
Only an explicit source/provenance review may change those pins.

Use actual upstream CSS, JavaScript and complete binary fonts. Preserve notices
and upstream licenses. Package-manager lifecycle hooks SHALL NOT run when collecting
these static inputs. Discovery of other legacy template references does not admit
unobserved assets: unsupported URLs refuse and require an intentional registry
update; no empty stylesheets, font stubs or substitute widgets may hide failures.

Bound the manifest to 64 KiB and 32 fixed records, each nonempty regular nonsymlink
file to 1 MiB and the aggregate bodies to 8 MiB. Validate flat local filenames, exact
HTTPS URLs at the four declared CDN origins, unique URL/file identities, declared
MIME, actual byte count and SHA256 before registering handlers. Fonts remain binary;
CSS/JavaScript retain their actual UTF-8 bytes. Font responses preserve anonymous
cross-origin use. No credential, app authorization, rate, payload, polling or
normal-service behavior changes.

In School isolated pages, deny unregistered requests to cdnjs.cloudflare.com,
cdn.jsdelivr.net, fonts.googleapis.com and fonts.gstatic.com; fulfill only exact
registered URLs. Unrelated application/provider origins retain their existing
owners and are not fulfilled by this fixture. Return only URL, SHA256, MIME and
byte count. The private `aviation/school-hosted-assets@1` observation has that bounded
asset array and no credentials, user text, response bodies or filesystem paths.
Meta App observations keep their existing schema and cardinality.

### Scenario: A valid fallback does not erase an original font failure

- **GIVEN** the actual pinned Font Awesome stylesheet and real font faces
- **WHEN** the required solid WOFF2 request is deterministically connection-closed
- **THEN** the original browser error remains a failed preimage even if TTF fallback loads
- **WHEN** the School asset fixture supplies the verified original font bytes offline
- **THEN** solid, regular and brands faces load and render at desktop and 320px
- **AND** there are no browser errors or external network requests
- **AND** original native errors, case deadlines and cleanup requirements remain intact

### Scenario: Invalid or unreviewed fixture input refuses

- **WHEN** a body is missing, nonregular, linked, oversized, changed or mismatched
- **OR** a candidate, manifest URL/MIME/path, cardinality or byte bound is invalid
- **THEN** qualification refuses before a success artifact
- **AND** unknown same-CDN paths are denied rather than fulfilled with placeholders

Register `deploy/school-hosted-assets.test.mjs` as a deployment test harness.
The optional private `AVIATION_SCHOOL_ASSET_OUTPUT` artifact directory SHALL retain
bounded PNG(2MiB)/ARIA(64KiB) per viewport plus result/lifecycle records. A success
artifact requires complete positive and negative controls and normal owned browser
closure. Test the real CSS/fonts and dependency entry points, not copied fake APIs.
The test-only `AVIATION_SCHOOL_ASSET_PREIMAGE_ONLY=1` control SHALL run only the
original font-failure preimage, record unqualified status and exit nonzero; native
callers and ordinary CI SHALL NOT select it.
Hosted CI SHALL run this fixture and retain its artifacts. Native client-input
observations SHALL include the registry and every runtime body, preserving current
source/package custody checks and all original application cases. Source fixtures
are not normal-CDN, deployed, provider/account or native Component acceptance.
