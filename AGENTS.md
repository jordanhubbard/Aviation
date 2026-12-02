# Literate AI agent entry point

Read and follow `SKILL.md` before changing this framework or any project that uses its
canonical taxonomy. Treat that file as the provider-neutral onboarding authority.

## Engineering issue tracking

GitHub Issues and pull requests in `jordanhubbard/Aviation` are the sole authority
for engineering work, dependencies, review, evidence and closure. Use `gh issue`
and `gh pr` with `--repo jordanhubbard/Aviation`. Do not create tasks in a separate
tracker or invoke retired task-lifecycle commands. This project is not opted into
MAC task runners; optional inherited runner skills do not change its tracker.

For substantive work, create or reuse a GitHub issue before implementation, keep
its acceptance checklist and evidence current, reference it from the PR, and close
it only when its completion evidence is admitted. This project-specific rule
supersedes inherited instructions to maintain local work checkboxes with `litai
work record` or `litai work close`. `docs/roadmap/active-work.md` is a reference
index; design documents and migration archives are not competing task ledgers.

See [the tracking guide](docs/development/issue-tracking.md). Preserve historical
IDs, snapshots and audit records; they are not instructions to contact a retired
tracker.

## Required API registration and discovery

Treat registration as an automatic, required part of implementing any new API or
changing an existing API in this repository. Complete it in the same PR without
waiting for a separate user request. An application handler or direct service URL
alone is incomplete delivery.

First declare ownership and exposure in the owning Component/SDK contract.
Localhost-only, internal and isolated-fixture interfaces must be registered and
documented at their owning private boundary, with contract and isolation tests;
preserve their declared reachability. Apply the common public gateway steps below
to application APIs whose exposure contract permits that gateway. Authenticated
application APIs retain their downstream authorization through the gateway.

- Use Meta App's [gateway contract](components/legacy-project-wrapper/implementation/apps/meta-app/gateway-contract.json)
  as the common service registry. For a new service, register its stable namespace,
  owning application, versioned HTTP prefix, direct URL, health path and MCP request
  tool, and update and qualify the deployment manifest/private-origin bindings,
  including a separate `websocketOrigin` when needed. For an endpoint in an existing
  service, extend that service's operation schema and reuse its namespace.
- Publish or extend the owning service's OpenAPI document with every new operation,
  including methods, service-relative paths, parameters, bodies, response/error
  schemas and security requirements. Declare the service's `openapi` metadata in
  the gateway contract: upstream `path`, gateway `http` path, MCP `resource` URI and
  `describeTool`. Follow the existing planning, tracking and avionics entries.
- Use the manifest-driven gateway registration so the operation is reachable
  through `/api/v1/<namespace>/<service-relative-path>`. Register its namespace
  in `/api/v1/services` and the gateway transport schema `/api/v1/openapi.json`;
  publish full operation schemas through its service OpenAPI document,
  `aviation://v1/<namespace>/openapi` and `v1.<namespace>.describe`. Request/response
  operations must be callable through `v1.<namespace>.request`. Document live or
  large-body operations' HTTP/WebSocket paths and MCP limitations: MCP buffers at
  most 4 MiB and does not relay streaming or WebSocket sessions. Update applicable existing SDK/client adapters
  and exports in the same change. Preserve the existing v1 contract; incompatible
  public changes require a new major namespace.
- Declare and preserve each API's authentication, authorization, rate limits,
  payload bounds and error behavior across direct HTTP, gateway HTTP and MCP.
  Keep credentials server-side or in explicit service authorization headers.
  MCP transport authentication and downstream service authentication are separate.
- Add or update tests proving catalog/schema/resource/tool discovery and equivalent
  HTTP/MCP request/response behavior, including per-operation validation,
  authorization, rate-limit and error cases. Qualify applicable HTTP streaming,
  WebSocket upgrades and deployment bindings separately. Use local synthetic
  upstreams for registration checks. Start from
  [gateway tests](components/legacy-project-wrapper/implementation/apps/meta-app/gateway.test.mjs)
  and [deployment conformance checks](components/legacy-project-wrapper/implementation/deploy/gateway-qualification.mjs).
  Registration checks must not trigger credentialed provider effects or polling.
- Before claiming deployed delivery, verify the exact deployed revision's catalog,
  schemas, MCP resources/tools and routing using safe read-only or isolated
  acceptance checks. Record evidence on the engineering issue and PR. Apply the
  same registration/schema/client updates when changing or removing an operation.

See the [edge API contract](components/legacy-project-wrapper/implementation/apps/meta-app/gateway.md)
for binding, versioning, discovery and qualification details. Companion plugins
outside this repository require their own tracked delivery and acceptance evidence.
