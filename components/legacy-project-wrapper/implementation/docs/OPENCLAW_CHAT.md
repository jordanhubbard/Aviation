# OpenClaw in-app chat

Apps in the Aviation monorepo can offer an in-app chat so users can ask OpenClaw for advice in the context of that application. Identity (user and app) and app-specific context are sent with each request so OpenClaw can give relevant answers and keep conversation memory.

## Architecture

- **Frontend:** An app can embed the shared `ChatPanel` component from `@aviation/ui-framework` (or `@aviation/ui-framework/chat`). The component sends messages to the aviation-chat proxy; no API key is exposed in the browser.
- **Proxy:** The `apps/aviation-chat` service receives `POST /chat` with `{ userId, appId, message, conversationId? }`, loads the app's **CLAUDE.md** (or **AI_CONTEXT.md**), and calls the OpenClaw Gateway via the shared-sdk client. Conversation history is kept in memory per (userId, appId, conversationId).
- **Context:** Per-app **CLAUDE.md** (or **AI_CONTEXT.md**) at the app root describes what the app does, main features, and key concepts so OpenClaw can give app-specific advice without reading the repo.

## Adding chat to an app

1. **Add a CLAUDE.md** (or AI_CONTEXT.md) at the app root, e.g. `apps/my-app/CLAUDE.md`. Keep it to 1–2 screens: what the app does, main features, key terms, and brief data shapes. See `apps/flight-planner/CLAUDE.md` for an example.
2. **Embed ChatPanel** in your UI:
   ```tsx
   import { ChatPanel } from '@aviation/ui-framework/chat';

   <ChatPanel
     appId="my-app"
     userId={user?.id ?? anonymousId}
     apiBaseUrl="http://localhost:31416"
     title="Chat"
     placeholder="Ask OpenClaw..."
   />
   ```
3. **Point users at the proxy:** Ensure the aviation-chat proxy is running (default port 31416) and set `apiBaseUrl` to its URL (e.g. from env `VITE_AVIATION_CHAT_URL`).

## Configuring the proxy

Chat resolves gateway endpoint and token groups on each request through the
[Aviation credential authority](../../../../docs/architecture/credential-authority.md).
Managed values take precedence. Managed absence, revocation or a lookup error
blocks compatibility fallback. An entirely never-managed group can still use
the local keystore and environment settings. The
[proxy configuration reference](../apps/aviation-chat/README.md#configuration)
lists the endpoint and token aliases used on local and hosted deployments.
Keep the credentials in the server-side service scope.

By default the proxy selects `apps/<appId>/CLAUDE.md` before
`AI_CONTEXT.md` under `process.cwd()/apps`. Operators can set `APPS_ROOT`
to select another context root. The [context contract](../apps/aviation-chat/README.md#app-context-files)
covers file priority, refusal and reader limits.

## Conversation state and recovery

The proxy keeps bounded ephemeral history for the supplied user, app and
conversation tuple. Inactive history expires after 30 minutes. The
[server history contract](../apps/aviation-chat/README.md#memory)
defines capacity, reservation, and reply semantics.

ChatPanel keeps drafts and uncertain messages in the loaded page. A failed
send may have reached the gateway. Restore or discard the uncertain copy
explicitly before sending again. A restore preserves any different draft you
already have. Saved conversations in the same connection expose selectable
copies. Clearing a local conversation leaves server history untouched. Closing
or reloading the page loses its local state. See
[ChatPanel recovery and page lifetime](../packages/ui-framework/README.md#chatpanel-recovery-and-page-lifetime).

## File convention

- **CLAUDE.md** (recommended) or **AI_CONTEXT.md** at each app root.
- Same content format; the proxy checks both names. Use one consistently per app.
