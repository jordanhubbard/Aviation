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

A successful response contains string `content` and optional string `model`
and `finishReason` fields. The server-side SDK bounds and validates the
provider response before the proxy commits it to local history. See
[OpenClaw transport](../../../specs/openclaw-transport.md) for the consumed
fields and stream limits.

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

Conversation history is kept in memory per exact (userId, appId, conversationId) tuple. No persistence across restarts. Omitted, empty and literal `default` conversation IDs share the default conversation; other admitted strings remain distinct. Caller-supplied IDs are routing data, not authentication.

The store admits at most128 scopes, twenty turns per scope,3MiB per scope and8MiB globally including active reservations. Charges are128 bytes per scope plus the UTF-8 JSON tuple key, and64 bytes per turn plus UTF-8 content; direct turns are limited to128KiB. These are deterministic accounting limits, not JavaScript heap or provider transport bounds. Inactive scopes expire after30 minutes on the next history operation, with monotonic inactivity renewed by successful reads, appends, admission or settlement. Capacity refuses growth without evicting unexpired history. Snapshots copy both arrays and turn objects.

Before gateway construction, reserve capacity for a user turn and up to64KiB UTF-8 reply content. Same-conversation overlap returns409 `Chat conversation busy`; exhausted capacity returns503 `Chat history capacity unavailable`. A current operation synchronously commits both turns together. Invalid/oversized reply content returns502 `Invalid chat response`. Failure preserves prior history and releases the reservation without replay. Active work cannot expire or release on client disconnect while its gateway promise is uncertain; a hung operation can hold bounded capacity until settlement or process restart. The server-side SDK now bounds transport and validates consumed fields as described below; neither layer promises remote settlement or a hard JS heap bound.

Successful normal replies expose `X-Aviation-History-Policy: ephemeral; idle-seconds=1800` and `X-Aviation-History-State: empty|retained`, including CORS exposure. Empty describes input state without identifying expiry, restart or never-existing history. HTTP delivery can fail after a pair commits; there is no automatic replay. Signed synthetic replies avoid history and omit these headers.

From the workspace root, run the isolated memory controls with `pnpm --filter @aviation/aviation-chat run test --maxWorkers=1`. The request tests start only owned ephemeral loopback Chat and Meta gateway listeners with synthetic dependencies. They cover direct HTTP, gateway HTTP and actual MCP discovery/request composition without reading normal credentials or calling OpenClaw. The memory controls use the actual in-process store.

## CORS

CORS is enabled for all origins so app frontends can call the proxy. Restrict in production (e.g. specific app origins) if needed.

## Remaining boundaries

Context-file confinement/publication is implemented under #642 with retained
synthetic and image qualification; broader audit/native/runtime acceptance
remains tracked there. History limits and concurrent reservations are specified
under #643; full runtime/consumer admission remains pending. SDK response and
transport admission are specified under #644; original real-provider/consumer
and audit/native acceptance remains pending. UI uncertainty remains under #645.
Synthetic local composition does not prove real consumer/provider compatibility.

## Server-side SDK transport

The OpenClaw SDK preserves system/context/history/user request order and reads no
credentials or environment itself. Configured URL/key/model and request identity,
context and history fields are bounded before a serialized4MiB request is sent.
Only HTTP(S) base URLs without userinfo, query or fragment are admitted; configured
base paths are preserved. Credentialed requests refuse redirects and never retry.

The SDK admits at most32 active sends across client instances in each loaded SDK
module, with no queue. It requests cancellation by30 seconds (a direct server-side
client may choose a shorter integer `timeoutMs`); fetch/read/cancel promises retain
capacity until they settle. Chat retains its history token for the same lifetime.
A hung transport can hold bounded capacity until settlement/restart. Cancellation
is not a hard deadline or proof of remote quiescence.

A fixed256KiB buffer and8192 reads bound decoded provider responses independently
of headers. JSON media with optional UTF-8 charset, strict UTF-8 and exactly one
completion are required. Actual string content is limited to64KiB UTF-8, optional
model/finish strings to256/64 UTF-16 units without ASCII controls/DEL. Missing
content is refused; actual empty text remains valid. Unknown fields are ignored
within the body cap. Error bodies are canceled unread; fixed SDK errors contain
no provider text or dependency diagnostics. SDK failures produce fixed500
`Chat request failed`, preserving prior history; the handler's defensive502
content guard remains. No failure authorizes replay.
