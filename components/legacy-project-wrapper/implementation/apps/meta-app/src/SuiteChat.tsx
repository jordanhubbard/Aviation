import { useState } from 'react';
import { ChatPanel } from '@aviation/ui-framework/chat';

type PageChat = Readonly<{ userId: string; apiBaseUrl: string }>;
let pageChat: PageChat | undefined;

// One anonymous scope for this loaded module/page, including adapter remounts.
// This is conversation separation, not authenticated user identity.
function getPageChat(): PageChat | undefined {
  if (pageChat) return pageChat;
  try {
    if (typeof globalThis.crypto?.randomUUID !== 'function') return undefined;
    const apiBaseUrl = new URL('/api/v1/chat', globalThis.location.origin).href;
    pageChat = Object.freeze({ userId: `suite-page-${globalThis.crypto.randomUUID()}`, apiBaseUrl });
    return pageChat;
  } catch { return undefined; }
}

export function SuiteChat() {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<PageChat | undefined>();
  const toggle = () => {
    if (!open) setScope(getPageChat());
    setOpen(value => !value);
  };
  return <aside className="meta-chat" aria-label="Aviation Suite chat">
    <button type="button" className="meta-chat-toggle" aria-expanded={open}
      aria-controls="suite-chat-panel" onClick={toggle}>{open ? 'Close chat' : 'Open chat'}</button>
    <div id="suite-chat-panel" className="meta-chat-content" hidden={!open}>
      {open ? <>
        <h2>Aviation Suite chat</h2>
        <p>Your draft stays here when chat is closed. Reloading or closing this page loses this conversation.</p>
        {scope ? <ChatPanel appId="meta-app" userId={scope.userId} apiBaseUrl={scope.apiBaseUrl}
          conversationId="default" title="Aviation Suite assistant" placeholder="Ask about the Aviation Suite…" />
          : <p role="alert">Chat is unavailable in this browser session. Open this page over HTTPS or localhost in a browser with secure session support.</p>}
      </> : null}
    </div>
  </aside>;
}
