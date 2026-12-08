---
name: Flight School retirement
summary: Remove the unused School experiment from active Aviation delivery.
kind: behavioral-contract
---
# Retire Flight School (#792)

The project owner has retired the Flight School experiment and attested that it
has no users. This explicitly disposes of legacy School consumer migration and
supersedes the proposed six-method transition under #760/#770. Retirement does
not claim those abandoned legacy behaviors were repaired.

### Requirement: Remove active application and discovery

The suite SHALL omit School from launcher/navigation, app/build/deployment and
qualification catalogs, dependency automation, feedback application choices and
configuration service catalogs. Remove the School implementation and its private
fixtures from active source. Preserve shared SDK/calendar/credential capabilities
used by remaining applications. Keep Git history, immutable adoption baselines
and retained qualification/failure evidence.

Remove school and school-forms-v2 from active gateway service catalogs, transport
OpenAPI operations, MCP request/describe tools and schema resources. Retired
HTTP prefixes and the old native hostname SHALL refuse with fixed410/no-store,
without parsing application bodies, proxying, redirects, mutation replay or
provider effects. MCP calls/resources for absent School registrations SHALL fail
using the existing unknown-tool/resource contract. Unknown neighboring prefixes
must retain their usual behavior. Remove obsolete client/catalog exports in the
same change. Other services retain their discovery, authentication, rate/payload
bounds, routing and error behavior.

#### Scenario: A client uses an old School mutation or schema URL
- **WHEN** a client sends headers for a retired HTTP prefix or the old School hostname, including a mutation whose body has not arrived
- **THEN** return fixed410/no-store without waiting for the body or calling an upstream; old MCP tools/resources are absent and other namespaces retain their existing behavior.

### Requirement: Decommission service without destroying data

After reviewed source delivery, the deployment workflow SHALL install a static
retirement response on the exact old School hostname and stop/disable only its
owned systemd service. Verify the old listener/container cannot serve School and
that the new gateway does not publish or route School. Preserve persistent data,
uploads, environment/credentials, backups and historical images/evidence; never
invoke the School clean target, delete volumes/data or expose their contents.
Preserve unrelated units/containers, gateway routes and deployments. Any eventual
data deletion requires its own retention disposition.

#### Scenario: Retirement ingress does not validate
- **WHEN** the exact School retirement operator cannot validate its replacement Caddy configuration
- **THEN** restore the prior site when present, leave the service unstopped and refuse success without touching persistent data or credentials.

#### Scenario: The reviewed retirement operation completes
- **WHEN** the operator retires the declared School service after affected source delivery
- **THEN** observe the unit inactive and disabled, no listener on its old port and no running School container; preserve persistent data and unrelated services.

### Requirement: Admit retirement through normal gates

Qualify exact catalog/schema/tool/resource absence, HTTP refusal before upstream
or body effects and preserved other-service routing with owned synthetic fixtures.
Qualify active manifest/build/test census agreement and frontend launcher removal.
Update current retained membership/receipt through supported workflows; do not
rewrite historical inventories to pretend School never existed. Complete required
security, lifecycle/CI, consolidated independent review, protected delivery and
exact deployed readback. Close remaining School issues only as superseded by
accepted retirement. Non-School native SDK and product acceptance gates remain.

#### Scenario: Software removal has not yet been deployed
- **WHEN** source checks pass but protected retirement or required independent acceptance remains unfinished
- **THEN** keep the retirement issue open and preserve earlier evidence at its original scope; do not claim the abandoned School behavior was repaired or broader native acceptance completed.
