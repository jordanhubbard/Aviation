import * as React from 'react';
import { chatScope, chatStore, type ChatScope } from './state.js';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatPanelProps {
  /** Application id (e.g. flight-planner); must match appId used by the aviation-chat proxy. */
  appId: string;
  /** User id for memory; from auth or anonymous id. */
  userId: string;
  /** Base URL of the aviation-chat proxy (e.g. http://localhost:31416). */
  apiBaseUrl: string;
  /** Optional conversation id for multi-turn sessions. */
  conversationId?: string;
  /** Optional placeholder for the input. */
  placeholder?: string;
  /** Optional title above the chat. */
  title?: string;
  /** Optional class name for the container. */
  className?: string;
}

const buttonStyle: React.CSSProperties = { minHeight: 44, padding: '8px 12px', font: 'inherit', maxWidth: '100%', boxSizing: 'border-box', whiteSpace: 'normal', overflowWrap: 'anywhere' };
const textAreaStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, font: 'inherit' };
const summaryStyle: React.CSSProperties = { minHeight: 44, padding: '8px 0', boxSizing: 'border-box' };

export const ChatPanel: React.FC<ChatPanelProps> = (props) => {
  let scope: ChatScope;
  try { scope = chatScope(props.userId, props.appId, props.apiBaseUrl, props.conversationId); }
  catch { return <p role="alert">Invalid chat configuration. No request was sent.</p>; }
  return <Conversation key={scope.key} {...props} scope={scope} />;
};

function Conversation({ scope, title = 'Chat', placeholder = 'Ask OpenClaw...', className }: ChatPanelProps & { scope: ChatScope }) {
  React.useSyncExternalStore(chatStore.subscribe, chatStore.revision, chatStore.revision);
  const view = chatStore.peek(scope);
  const owner = React.useRef(Symbol('chat-view'));
  const listRef = React.useRef<HTMLDivElement>(null);
  const [error, setError] = React.useState<string | undefined>();
  const [confirm, setConfirm] = React.useState<{ key: string; version: number } | undefined>();
  React.useEffect(() => () => chatStore.stop(scope, owner.current), [scope.key]);
  React.useEffect(() => { listRef.current?.scrollTo?.(0, listRef.current.scrollHeight); }, [view.messages]);
  const saved = chatStore.saved(scope);
  const unavailable = chatStore.availability(scope);
  const send = (event: React.FormEvent) => {
    event.preventDefault(); setError(undefined);
    const result = chatStore.send(scope, owner.current);
    if (result.status === 'refused') setError(result.message);
  };
  const clear = () => {
    if (confirm !== undefined && !chatStore.clear(scope, confirm.key, confirm.version)) setError('Conversation changed or is still sending. Review its current copies before clearing.');
    setConfirm(undefined);
  };
  return <section className={className} aria-label={title || 'Chat'} style={{ display: 'flex', flexDirection: 'column', minHeight: 280, height: '100%', minWidth: 0, overflowWrap: 'anywhere', color: '#222', background: '#fff' }}>
    {title ? <h3>{title}</h3> : null}
    <p>Local messages are limited to 20 turns. Drafts stay in this page across panel switches; reloading or closing the page loses them.</p>
    <p role="status">{view.memory === 'empty' ? 'For the last completed reply, the server had no earlier context; absence, expiry or restart may be responsible.'
      : view.memory === 'retained' ? 'For the last completed reply, the server retained earlier context.' : 'Server memory policy is unavailable; earlier context may be missing.'}
      {view.memory !== 'unknown' ? ' Server memory is temporary and expires after 30 idle minutes.' : ''}
      {' '}Local messages are not automatically sent again as server history.</p>
    <div ref={listRef} role="log" aria-live="polite" aria-label="Conversation messages" style={{ flex: 1, overflowY: 'auto', minHeight: 120, border: '1px solid #777', padding: 8 }}>
      {!view.messages.length ? <p>Send a message for advice in this app.</p> : null}
      {view.messages.map((message, index) => <p key={index} style={{ whiteSpace: 'pre-wrap', textAlign: message.role === 'user' ? 'right' : 'left' }}>
        <strong>{message.role === 'user' ? 'You: ' : 'Assistant: '}</strong>{message.content}
      </p>)}
    </div>
    {view.trimmed ? <p role="status">Older local messages were removed to stay within the history limit. Drafts and uncertain copies are protected separately.</p> : null}
    {view.note ? <p role={view.uncertain ? 'alert' : 'status'}>{view.note}</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {unavailable ? <p role="alert">{unavailable}</p> : null}
    {view.uncertain ? <details open><summary style={summaryStyle}>Uncertain message — delivery may have occurred</summary>
      <textarea aria-label="Uncertain message" readOnly value={view.uncertain} rows={3} style={textAreaStyle} />
      <button style={buttonStyle} type="button" onClick={() => setError(chatStore.resolve(scope, true))}>Restore uncertain message</button>
      <button style={buttonStyle} type="button" onClick={() => setError(chatStore.resolve(scope, false))}>Discard uncertain copy</button>
      <p>Save this copy before discarding it. A new send may duplicate delivery.</p>
    </details> : null}
    <form onSubmit={send}>
      <label>Message<textarea aria-label="Message" placeholder={placeholder} value={view.draft} disabled={view.pending || !!unavailable}
        onChange={event => setError(chatStore.edit(scope, event.target.value))} rows={3} style={textAreaStyle} /></label>
      <button style={buttonStyle} type="submit" disabled={view.pending || !!view.uncertain || !view.draft.trim()}>{view.pending ? 'Sending…' : 'Send'}</button>
      {view.pending ? <button style={buttonStyle} type="button" onClick={() => chatStore.stop(scope)}>Request stop</button> : null}
      <button style={buttonStyle} type="button" disabled={view.pending} onClick={() => setConfirm({ key: scope.key, version: view.version })}>Clear local conversation</button>
    </form>
    {confirm !== undefined ? <div role="alert">
      <p>Clear this local history, draft and uncertain copy? Copy anything you need first. Server history is not cleared.</p>
      <button style={buttonStyle} type="button" onClick={clear}>Confirm clear local conversation</button>
      <button style={buttonStyle} type="button" onClick={() => setConfirm(undefined)}>Keep local conversation</button>
    </div> : null}
    {saved.length ? <details><summary style={summaryStyle}>Saved conversations in this app ({saved.length})</summary>
      <p>Only conversations for this chat connection are shown. Copy text before clearing a conversation.</p>
      {saved.map(item => <div key={item.key}>
        <p>Conversation: {item.conversationId}{item.pending ? ' — sending; cannot clear yet' : ''}</p>
        {item.draft ? <label>Saved draft<textarea aria-label={'Saved draft: ' + item.conversationId} readOnly value={item.draft} rows={2} style={textAreaStyle} /></label> : null}
        {item.uncertain ? <label>Saved uncertain message<textarea aria-label={'Saved uncertain message: ' + item.conversationId} readOnly value={item.uncertain} rows={2} style={textAreaStyle} /></label> : null}
        <button style={buttonStyle} type="button" disabled={item.pending} onClick={() => setConfirm({ key: item.key, version: item.version })}>Clear saved conversation: {item.conversationId}</button>
      </div>)}
    </details> : null}
  </section>;
}
