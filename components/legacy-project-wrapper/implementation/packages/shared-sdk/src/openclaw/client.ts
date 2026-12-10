/**
 * OpenClaw HTTP client for Aviation in-app chat.
 * Compose system/context from app identity + user/app ids + app CLAUDE.md content,
 * then call OpenClaw's OpenAI-compatible chat completions endpoint.
 * Caller must provide baseUrl and apiKey (e.g. from keystore); no direct env access here.
 */

import type { OpenClawClientConfig, SendMessageParams, SendMessageResult } from './types.js';
import type { ReadableStreamDefaultReader } from 'node:stream/web';
import { TextDecoder } from 'node:util';

const DEFAULT_MODEL = 'openclaw:main';

function buildSystemContent(params: {
  appId: string;
  userId: string;
  appContextPrefix?: string;
}): string {
  const lines: string[] = [
    'You are helping a user inside an aviation application. Answer concisely and in context.',
    '',
    `App: ${params.appId}`,
    `User: ${params.userId}`,
    '',
  ];
  if (params.appContextPrefix?.trim()) {
    lines.push('Context for this app:');
    lines.push(params.appContextPrefix.trim());
    lines.push('');
  }
  return lines.join('\n');
}

// Module-wide admission also covers consumers that construct a client per send.
const LIMITS = Object.freeze({ active: 32, timeoutMs: 30000, requestBytes: 4 * 1024 * 1024,
  responseBytes: 256 * 1024, contentBytes: 64 * 1024, turnBytes: 128 * 1024 });
let active = 0;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
const label = (value: unknown, max: number, empty = false): value is string =>
  typeof value === 'string' && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value)
  && (!!value.trim() || (empty && value === ''));
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= max;
function requestBody(params: SendMessageParams, model: string): string {
  if (!object(params) || !label(params.userId, 256) || !label(params.appId, 256)
    || !text(params.message, LIMITS.turnBytes)
    || (params.conversationId !== undefined && !label(params.conversationId, 256, true))
    || (params.appContextPrefix !== undefined && !text(params.appContextPrefix, 64 * 1024))
    || (params.history !== undefined && (!Array.isArray(params.history) || params.history.length > 20))) throw Error();
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: buildSystemContent(params) },
  ];
  for (const turn of params.history ?? []) {
    if (!object(turn) || (turn.role !== 'user' && turn.role !== 'assistant') || !text(turn.content, LIMITS.turnBytes)) throw Error();
    messages.push({ role: turn.role, content: turn.content });
  }
  messages.push({ role: 'user', content: params.message });
  const body = JSON.stringify({ model, messages, user: params.userId, max_tokens: 2048 });
  if (Buffer.byteLength(body, 'utf8') > LIMITS.requestBytes) throw Error();
  return body;
}
function resultBody(value: unknown): SendMessageResult {
  if (!object(value) || !own(value, 'choices') || !Array.isArray(value.choices) || value.choices.length !== 1) throw Error();
  const choice: unknown = value.choices[0];
  if (!object(choice) || !own(choice, 'message') || !object(choice.message) || !own(choice.message, 'content')
    || !text(choice.message.content, LIMITS.contentBytes)
    || (own(choice.message, 'role') && choice.message.role !== 'assistant')
    || (own(value, 'model') && !label(value.model, 256))
    || (own(choice, 'finish_reason') && !label(choice.finish_reason, 64))) throw Error();
  return { content: choice.message.content,
    ...(own(value, 'model') ? { model: value.model as string } : {}),
    ...(own(choice, 'finish_reason') ? { finishReason: choice.finish_reason as string } : {}) };
}

export function createOpenClawClient(config: OpenClawClientConfig) {
  let baseUrl: string, apiKey: string, model: string, timeoutMs: number;
  try {
    if (!object(config) || typeof config.baseUrl !== 'string' || config.baseUrl.length > 2048
      || typeof config.apiKey !== 'string' || !config.apiKey || config.apiKey.length > 8192
      || /[\u0000-\u001f\u007f]/u.test(config.apiKey)) throw Error();
    const url = new URL(config.baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.includes('?') || url.href.includes('#')) throw Error();
    baseUrl = url.href.replace(/\/$/, ''); apiKey = config.apiKey;
    model = config.model === undefined ? DEFAULT_MODEL : config.model;
    timeoutMs = config.timeoutMs === undefined ? LIMITS.timeoutMs : config.timeoutMs;
    if (!label(model, 256) || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > LIMITS.timeoutMs) throw Error();
  } catch { throw Error('Invalid OpenClaw configuration'); }
  return {
    async sendMessage(params: SendMessageParams): Promise<SendMessageResult> {
      if (active >= LIMITS.active) throw Error('OpenClaw capacity unavailable');
      active++;
      const controller = new AbortController();
      const deadline = performance.now() + timeoutMs;
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      let streamDone = false;
      let failure = 'Invalid OpenClaw input';
      const check = () => {
        if (controller.signal.aborted || performance.now() >= deadline) { controller.abort(); throw Error(); }
      };
      try {
        const body = requestBody(params, model);
        failure = 'OpenClaw request failed';
        check();
        const response = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body, redirect: 'error', signal: controller.signal,
        });
        failure = 'OpenClaw response invalid';
        // Own cancellation even for error bodies, but never consume their text.
        reader = response.body?.getReader();
        check();
        if (response.redirected) throw Error();
        if (!response.ok) {
          if (Number.isInteger(response.status) && response.status >= 100 && response.status <= 599) failure = `OpenClaw API error ${response.status}`;
          throw Error();
        }
        const media = response.headers.get('content-type') ?? '';
        if (media.length > 256 || !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8)\s*)?$/i.test(media)) throw Error();
        const length = response.headers.get('content-length');
        if (length !== null && (!/^\d{1,16}$/.test(length) || Number(length) > LIMITS.responseBytes)) throw Error();
        if (!reader) throw Error();
        const buffer = Buffer.alloc(LIMITS.responseBytes); let total = 0, reads = 0;
        while (true) {
          if (++reads > 8192) throw Error();
          const part = await reader.read(); check();
          if (part.done) { streamDone = true; break; }
          if (!(part.value instanceof Uint8Array) || part.value.byteLength > LIMITS.responseBytes - total) throw Error();
          buffer.set(part.value, total); total += part.value.byteLength;
        }
        const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, total)));
        const result = resultBody(data); check(); return result;
      } catch { throw Error(failure); }
      finally {
        if (!streamDone) {
          controller.abort();
          try { await reader?.cancel(); } catch { /* cancellation settled; never inspect diagnostics */ }
        }
        try { reader?.releaseLock(); } catch { /* no pending reader operation remains */ }
        clearTimeout(timer); active--;
      }
    },
  };
}

export type { OpenClawClientConfig, SendMessageParams, SendMessageResult } from './types.js';
