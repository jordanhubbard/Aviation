# Aviation Chat (OpenClaw proxy)

> Part of the [Aviation Monorepo](../../README.md)

Proxy service for OpenClaw in-app chat. Receives requests from app UIs, loads each app's **CLAUDE.md** (or **AI_CONTEXT.md**) as context, and forwards to the OpenClaw Gateway with user and app identity. Keeps conversation history in memory per (userId, appId, conversationId) so multi-turn works.

The public root URL is an informational page. Chat is an API-only integration through `POST /chat`; it has no standalone browser conversation interface.

Configuration is resolved per request through the common credential SDK. Enrolled services use their compiled local identity; current central values, revocations and authority failures take precedence. See [credential authority](../../../../../docs/architecture/credential-authority.md).

## Quick start

```bash
cd apps/aviation-chat
make build
make start
```

Default port: **31416**. Override with `PORT`. Point OpenClaw Gateway URL with `OPENCLAW_BASE_URL` (default `http://localhost:31415`).

## API

### POST /chat

Request body:

```json
{
  "userId": "string (required)",
  "appId": "string (required, e.g. flight-planner)",
  "message": "string (required)",
  "conversationId": "string (optional)"
}
```

The body must be a JSON object. `userId` and `appId` are actual nonblank
strings of at most 256 UTF-16 code units, without ASCII control or DEL characters.
`conversationId`, when supplied, follows the same rule and may also be the empty
string. Decoded identity values are preserved exactly. `message` is an actual
string with non-whitespace content and at most 32768 UTF-16 code units; multiline
messages are supported. The decoded JSON body is limited to 100 KiB. Unknown fields
are ignored. These bounds do not authenticate the caller or bound global memory.

A successful response contains the current provider's `content`, `model` and
`finishReason` fields when present. Those values remain opaque JSON; strict
provider-response validation is tracked separately under #644.

Invalid requests return fixed JSON 400 errors before context, history or gateway
effects. Malformed JSON returns400, decoded-body overflow 413 and unsupported
JSON encoding/charset 415. Caught dependency failures return fixed 500 JSON without
private exception text or automatic replay. Existing gateway-unconfigured 503
and signed isolated-mode 403 responses remain.

### GET /api/chat/openapi.json

Publishes the request and response/error contract without resolving credentials
or loading context/history. The canonical Meta App registry exposes it through
`/api/v1/chat/api/chat/openapi.json`, `aviation://v1/chat/openapi` and
`v1.chat.describe`. Operations use `/api/v1/chat/chat` and `v1.chat.request`.
HTTP and MCP preserve request admission, statuses and JSON response bodies.

### GET /health

Returns `{ "status": "ok", "service": "aviation-chat" }`.

## Configuration

The service resolves endpoint and token groups on each request. A central managed
value overrides legacy configuration. Managed absence, revocation or an authority
error prevents legacy fallback. Only an entirely never-managed group uses the
existing local keystore/environment compatibility path. Credential values stay
server-side; caller-supplied chat IDs are not service authentication.

### OpenClaw Gateway URL

The endpoint group accepts `OPENCLAW_BASE_URL`, `OPENCLAW_GATEWAY_URL` or
`OPENCLAW_GATEWAY_HOST`. A hostname uses `OPENCLAW_GATEWAY_SCHEME` (default
`https`). The never-managed compatibility path defaults to
`http://localhost:31415` if no endpoint is configured. See
`src/gateway-configuration.ts` for the exact alias-group boundary.

### OpenClaw API key / password

The token group accepts `OPENCLAW_API_KEY`, `OPENCLAW_GATEWAY_TOKEN` or
`OPENCLAW_GATEWAY_PASSWORD`, scoped to service `aviation-chat`. Missing or revoked
tokens return 503; unavailable authority refuses gateway transport.

### App context files

By default the proxy selects `apps/<appId>/CLAUDE.md` before `AI_CONTEXT.md`
under `process.cwd()/apps`; `APPS_ROOT` selects another root. Non-path app IDs
retain optional empty context. An operator-selected root alias may resolve once.
Descendant directory/file symlinks, hardlinks, non-regular files, invalid UTF-8,
files above65536 bytes and observed metadata/binding changes refuse. Missing
context is optional only after absence/publication checks; an empty primary
retains priority and a primary appearing during fallback reading refuses.

The visible Python>=3.9 standard-library helper uses held directory descriptors,
no-follow opens and bounded reads. The Node adapter waits asynchronously, supplies
stdin EOF, limits each output stream to512KiB and requests SIGKILL after2s.
It supplies only PATH to the isolated/no-site helper, never gateway credentials.
At most four helper processes run concurrently, with no queue; busy admission
returns the same fixed refusal. This is not global chat/history/provider rate
limiting. Context text is inert. These are sequential observations, not an atomic snapshot
or arbitrary kernel/descendant-settlement proof. Unsafe/unavailable reads return
fixed500 `App context unavailable` before history/gateway effects, without
fallback, private diagnostics or replay. The existing API/MCP schema declares
this error alongside other fixed request failures.

`pnpm run build` copies the helper beside `dist/context.js`. Default tests build
that artifact, verify its bytes and run the Node/Python controls before Vitest.
Python is an explicit Docker and CI runtime requirement; unavailable capability
never falls back to the old unrestricted reader. Whole-language function-audit
and original native/owner/runtime acceptance remain separate; historical
unpublished packets do not describe current source.

## Memory

Conversation history is kept in memory per (userId, appId, conversationId). At most 20 individual turns are retained and supplied as `history`. User and assistant turns are appended separately after a provider reply; pair-atomic writes and concurrent request reservations are not implemented (#643). No persistence across restarts. Tuple fields are encoded separately, so separator characters in an ID cannot select another tuple. Omitted, empty and literal `default` conversation IDs retain the same default conversation. Caller-supplied IDs are routing data, not authentication.

From the workspace root, run the isolated memory controls with `pnpm --filter @aviation/aviation-chat run test --maxWorkers=1`. The request tests start only owned ephemeral loopback Chat and Meta gateway listeners with synthetic dependencies. They cover direct HTTP, gateway HTTP and actual MCP discovery/request composition without reading normal credentials or calling OpenClaw. The memory controls use the actual in-process store.

## CORS

CORS is enabled for all origins so app frontends can call the proxy. Restrict in production (e.g. specific app origins) if needed.

## Remaining boundaries

Context-file confinement/publication is implemented under #642 with retained
synthetic and image qualification; broader audit/native/runtime acceptance
remains tracked there. Global/expiring
history limits and concurrent reservations remain under #643; SDK response and
transport admission remain under #644; UI uncertainty remains under #645.
Synthetic local composition does not prove real consumer/provider compatibility.
