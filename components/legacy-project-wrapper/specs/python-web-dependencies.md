---
name: Compatible retained Python web installations
summary: One private compatibility declaration for supported Python HTTP and WebSocket environments.
kind: api
---
# Compatible retained Python web installations

Owner: [#746](https://github.com/jordanhubbard/Aviation/issues/746).

This is a private dependency-installation contract for the retained applications,
SDK adapter tests and container builders. The common pip constraint file is
`implementation/deploy/python-web-constraints.txt`; it declares compatibility,
adds no dependency by itself and exposes no HTTP, MCP, credentials or provider
operation. Public SDK imports and package dependency APIs remain unchanged.

## Requirement: Fresh supported installations retain working requests

Repository-owned Python web installation paths SHALL share the common constraint
file when selecting FastAPI and its transitive runtime dependencies. This includes
SDK/configuration test environments, Planner, G1000 and ForeFlight requirement
graphs, flight-dynamics requirements, Analyzer install front doors and applicable
container builds. The native Analyzer installer keeps its compatibility input
inside its existing application prefix; it does not create a host-global path.
Keep existing application pins, especially ForeFlight's distinct FastAPI pin.
Container relocation SHALL preserve the relative requirement-file references.

### Scenario: A fresh resolver selects an incompatible telemetry API

- **GIVEN** FastAPI0.165.1 with OpenTelemetryAPI1.46 fails ordinary HTTP and
  WebSocket requests because its logger call uses the preceding positional API
- **WHEN** a supported fresh environment resolves its dependencies
- **THEN** the common compatibility declaration excludes the incompatible1.46 API
- **AND** real SDK settings, Planner, G1000 HTTP/WebSocket and Analyzer fixture
  requests run without that telemetry failure
- **AND** dependency consistency and the resolved versions are recorded

The initial bound is `opentelemetry-api<1.46`; FastAPI retains its own minimum.
Reconsider it through fresh request/transport evidence when upstream compatibility
is qualified. Do not disable telemetry, patch installed third-party code, weaken
application errors/auth/cleanup, skip failing tests or increase execution bounds.

## Requirement: Retain isolation and honest qualification scope

Dependency probes SHALL use fresh owned environments and synthetic local inputs.
Keep the original incompatible environment and failures. Minimal in-process ASGI
probes SHALL NOT stand in for full applications, real socket transports, native
Component acceptance or deployed qualification. Normal application environments,
provider configuration, persistent data and service processes SHALL remain intact.

### Scenario: The dependency repair joins a qualified application candidate

- **WHEN** the compatibility declaration or an installation binding changes
- **THEN** check actual fresh SDK/application requests and applicable live sockets,
  full current source/CI and packaged/native checks before claiming delivery
- **AND** retain original failed outcomes and separate source, native, provider,
  independent-review and deployment acceptance

Analyzer native qualification source archives SHALL include the common constraint
file at its declared implementation-relative path. This adds a private artifact
input and does not authorize normal deployment or native SDK profile activation.
