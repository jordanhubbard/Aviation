# Aviation Chat (OpenClaw proxy)

> Part of the [Aviation Monorepo](../../README.md)

Proxy service for OpenClaw in-app chat. Receives requests from app UIs, loads each app's **CLAUDE.md** (or **AI_CONTEXT.md**) as context, and forwards to the OpenClaw Gateway with user and app identity. Keeps conversation history in memory per (userId, appId, conversationId) so multi-turn works.

The public root URL is an informational page. Chat is an API-only integration through `POST /chat`; it has no standalone browser conversation interface.

**Railway (and other platforms):** Config is read from **environment variables first**, then keystore. Set `OPENCLAW_GATEWAY_HOST` (or `OPENCLAW_BASE_URL`) and `OPENCLAW_API_KEY` (or `OPENCLAW_GATEWAY_TOKEN` / `OPENCLAW_GATEWAY_PASSWORD`) in the Railway service so the proxy can reach OpenClaw without a local key vault.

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

Required identities are nonblank strings, at most256 UTF-16 code units and without
ASCII control/DEL characters. An optional conversation is also a string under that
bound; empty remains the default alias. Values are not coerced or canonicalized.
Messages require non-whitespace content, allow multiline text and are limited to
32768 UTF-16 code units. The decoded JSON body limit is100KiB; unknown fields are
ignored. These are resource/input rules, not authenticated ownership.

Invalid fields/malformed JSON return fixed400 JSON, parser overflow413 and
unsupported encoding/charset415. Caught dependency failures return fixed500 JSON
and a fixed diagnostic category, without exposing the exception or retrying an
uncertain operation. The existing unconfigured-gateway503 response remains.

Response:

```json
{
  "content": "Assistant reply text",
  "model": "optional model id",
  "finishReason": "optional"
}
```

### GET /health

Returns `{ "status": "ok", "service": "aviation-chat" }`.

## Configuration

Configuration is resolved **environment variables first** (for Railway and other platforms without a local keystore), **then keystore** (for local/dev). This makes the proxy deployable on Railway by setting env vars only.

### OpenClaw Gateway URL

- **`OPENCLAW_BASE_URL`** – Full Gateway URL (e.g. `https://openclaw.example.com`). Preferred when you have the full URL.
- **`OPENCLAW_GATEWAY_HOST`** – Gateway hostname only; URL is built as `OPENCLAW_GATEWAY_SCHEME://OPENCLAW_GATEWAY_HOST` (e.g. `openclaw.up.railway.app`).
- **`OPENCLAW_GATEWAY_SCHEME`** – Optional; used with `OPENCLAW_GATEWAY_HOST` (default `https`).
- Keystore fallback: `OPENCLAW_BASE_URL` or `OPENCLAW_GATEWAY_URL` for service `aviation-chat`.
- Default when unset: `http://localhost:31415`.

### OpenClaw API key / password

- **`OPENCLAW_API_KEY`** or **`OPENCLAW_GATEWAY_TOKEN`** or **`OPENCLAW_GATEWAY_PASSWORD`** – Gateway auth (env vars; use on Railway).
- Keystore fallback: same key names for service `aviation-chat`.

### App context files

The reader selects `<APPS_ROOT>/<appId>/CLAUDE.md`, then `AI_CONTEXT.md`; the
default root is `process.cwd()/apps`. Set **`APPS_ROOT`** explicitly when starting
from another working directory (Docker uses `/app/apps`). The root itself may be
an operator-selected alias. Descendant app/file symlinks, hardlinked or nonregular
files, invalid UTF-8 and files over65536 bytes are refused. A valid empty primary
keeps priority. Confirmed absence is optional; other failures produce fixed500 JSON `App context unavailable` and a fixed
context diagnostic instead of silently choosing fallback context.

**Runtime prerequisite:** Python3.9+ on a platform with descriptor-relative and
no-follow filesystem operations. The Docker recipe declares python3. The build
copies the fixed standard-library reader beside the emitted context module.
Node invokes it without a shell, in isolated/no-site mode with a minimal environment,
a2s timeout/SIGKILL request and512KiB cap per output stream. Missing prerequisites,
protocol errors and changed input refuse without an alternate reader. Context is
inert data, never Python code. Timeout requests do not prove arbitrary kernel or
descendant settlement; actual installed-container/runtime acceptance remains open.

The helper stays under src as executable Python. The v3 function-audit packet
admits the complete four-file source root using the exact CPython3.15.2 AST parser,
with21 explicit source bodies (five Python) and one inline browser body. This is
static inventory, not runtime validity, semantic/behavioral proof or independent
review (#642). The auditor requires python3.15 or the trusted absolute
AVIATION_AUDIT_PYTHON selection; that tool prerequisite does not change the reader's
Python3.9+ runtime contract.

## Memory

Conversation history is kept in memory per (userId, appId, conversationId). At most twenty prior turns are sent to OpenClaw as `history`. No persistence across restarts. Inactive scopes expire after30 minutes; operations sweep expired entries without a background timer.

Scope identifiers use an unambiguous tuple key; colons, quotes and Unicode cannot
move text between user, application and conversation components. Omitted, empty
and literal `default` conversation IDs intentionally share the default history.
The proxy's caller-supplied IDs are not authentication credentials.

A process admits at most128 scopes and8MiB charged UTF-8 bytes, including in-flight
reservations; each scope admits at most3MiB and twenty turns. Accounting includes
128 bytes plus tuple-key bytes per scope and64 bytes plus content bytes per turn;
these are deterministic resource charges, not a hard JavaScript heap bound. Direct
turns are limited to128KiB UTF-8; gateway replies to64KiB. Returned history is a
detached snapshot. Unexpired entries are preserved at capacity: new growth returns
fixed503 `Chat history capacity unavailable` without a gateway call.

Only one gateway operation per tuple is admitted. Overlap returns fixed409
`Chat conversation busy`, without queueing or retrying. A reservation covers the
maximum reply before gateway admission; successful replies publish one pair
atomically. Non-string/oversized reply content gives fixed502 `Invalid chat response`
with prior history intact. Failure releases the reservation without replay; a
client disconnect does not release an uncertain gateway operation. Active work
never expires: a hung gateway can hold bounded capacity until settlement or
process restart. The store's content bound is independent of the SDK transport admission below.

Normal replies expose `X-Aviation-History-Policy: ephemeral; idle-seconds=1800`
and `X-Aviation-History-State: empty|retained` for CORS consumers. Empty input
history can reflect absence, expiry or restart; no unbounded reset tombstones are
kept. Applications must not present this as durable memory.

Run `npm test` after building the workspace dependencies. It builds this app and
checks scope separation/retention plus real-Express HTTP admission with controlled
context/memory/gateway/credential dependencies. The service listener is intercepted;
the tests own disposable loopback listeners and do not contact OpenClaw or open a
secret store. Independent review and real consumer/runtime acceptance remain open.
Context-reader fixtures cover selection, links, byte/encoding bounds, read races,
protocol/prerequisite failures and descriptor cleanup. Maintained history/HTTP
fixtures cover global capacity, exact UTF-8 charging, expiry, detached snapshots,
atomic pairs, overlap, stale tokens and disconnected clients. Independent review,
actual consumer/installed-runtime and full lifecycle/CI/delivery remain open.

## Gateway admission

The shared SDK now applies #644's bounded request/stream/schema contract before
returning a result:4MiB serialized request,256KiB streamed UTF8 JSON, one completion
choice,64KiB content and bounded model/finish metadata, with redirects disabled.
HTTP errors cancel their body without reading it. The SDK requests cancellation
after30s and keeps its module-wide32-send capacity charged until underlying
fetch/read/cancel settlement; abort-ignoring late responses cannot publish. This
is not a hard wall-clock or remote provider quiescence guarantee. A failed SDK
operation reaches the existing fixed500 Chat boundary without committing a pair
or replaying the request. Real provider compatibility remains unverified.

The shared ChatPanel now has #645's bounded in-page draft/uncertain-send recovery,
prop/unmount fences and explicit server-memory status in source. Its102 UI tests
and emitted ESM static-render checks pass. Browser rendering, independent review,
real consumers/runtime and delivery remain open; reload/close loses local drafts.

## CORS

CORS is enabled for all origins so app frontends can call the proxy. Restrict in production (e.g. specific app origins) if needed.
