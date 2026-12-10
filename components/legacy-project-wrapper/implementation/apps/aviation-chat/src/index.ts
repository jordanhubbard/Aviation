import express from 'express';
import cors from 'cors';
import { createSecretLoader } from '@aviation/keystore';
import { createHealthReport, createOpenClawClient } from '@aviation/shared-sdk';
import { loadAppContext } from './context';
import { beginHistory, HISTORY_LIMITS, type HistoryOperation } from './memory';
import { createExplanationRuntime } from '@aviation/ai-explainer';
import { tagTestData, verifyE2EHeaders } from '@aviation/shared-sdk/e2e';

const app = express();
app.use(cors({ origin: true, exposedHeaders: ['X-Aviation-History-Policy', 'X-Aviation-History-State'] }));
const explanation = createExplanationRuntime('aviation-chat');
const isolatedRun = process.env.AVIATION_E2E_RUN_ID;
app.use(explanation.middleware);
app.use(express.json({ limit: 100 * 1024 }));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const type = error && typeof error === 'object' ? (error as { type?: unknown }).type : undefined;
  if (type === 'entity.too.large') return res.status(413).json({ error: 'JSON body too large' });
  if (type === 'charset.unsupported' || type === 'encoding.unsupported') {
    return res.status(415).json({ error: 'Unsupported JSON encoding' });
  }
  if (type === 'entity.parse.failed' || type === 'request.aborted' || type === 'request.size.invalid') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  console.error('Aviation chat request failed');
  return res.status(500).json({ error: 'Chat request failed' });
});
app.use((req, res, next) => {
  try {
    const runId = verifyE2EHeaders('aviation-chat', req.headers, process.env.AVIATION_E2E_SECRET);
    if (req.path === '/chat' && ((isolatedRun && runId !== isolatedRun) || (!isolatedRun && runId))) {
      return res.status(403).json({ error: 'E2E credential rejected' });
    }
    if (runId && req.path !== '/chat') return res.status(403).json({ error: 'E2E route not supported' });
    res.locals.e2eRunId = runId;
    return next();
  } catch (_error) { return res.status(403).json({ error: 'Invalid E2E credentials' }); }
});

app.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aviation Chat</title><link rel="icon" href="data:,"></head><body>
<main><h1>Aviation Chat</h1>
<p>This service provides chat to Aviation applications through an API. It does not have a standalone chat interface.</p>
<p>Applications send requests to <code>POST /chat</code>. The service can forward them to an optional OpenClaw gateway when configured.</p>
<p><a href="/health">Service health</a></p></main>
<script type="module">
  import '/api/explain/widget.js';
  window.AviationExplain.registerContext(() => (${JSON.stringify({
    application: 'Aviation Chat', decision: 'Chat request acceptance and conversation scope',
    requiredFields: ['userId', 'appId', 'message'],
    conversationScope: 'User, application and optional conversation identity',
    gatewayConfigured: Boolean(apiKey),
  }).replace(/</g, '\\u003c')}),
  'Explain the chat request requirements and conversation scope using these supplied facts.');
</script>
<script defer data-aviation-app="aviation-chat" src="https://meta-app.jordanhubbard.net/feedback-widget.js"></script></body></html>`);
});

const secrets = isolatedRun ? undefined : createSecretLoader('aviation-chat');

// Resolve OpenClaw Gateway URL: env first (Railway/deploy), then keystore, then default.
function resolveBaseUrl(): string {
  if (isolatedRun) return 'http://127.0.0.1';
  const fromEnv =
    process.env.OPENCLAW_BASE_URL ||
    (process.env.OPENCLAW_GATEWAY_HOST
      ? `${process.env.OPENCLAW_GATEWAY_SCHEME || 'https'}://${process.env.OPENCLAW_GATEWAY_HOST}`
      : undefined);
  if (fromEnv) return fromEnv;
  const fromKeystore = secrets?.get('OPENCLAW_BASE_URL') ?? secrets?.get('OPENCLAW_GATEWAY_URL');
  return fromKeystore ?? 'http://localhost:31415';
}

// Resolve API key/password: env first (Railway/deploy), then keystore.
function resolveApiKey(): string | undefined {
  if (isolatedRun) return undefined;
  const fromEnv =
    process.env.OPENCLAW_API_KEY ||
    process.env.OPENCLAW_GATEWAY_TOKEN ||
    process.env.OPENCLAW_GATEWAY_PASSWORD;
  if (fromEnv) return fromEnv;
  return (
    secrets?.get('OPENCLAW_API_KEY') ??
    secrets?.get('OPENCLAW_GATEWAY_TOKEN') ??
    secrets?.get('OPENCLAW_GATEWAY_PASSWORD')
  );
}

const baseUrl = resolveBaseUrl();
const apiKey = resolveApiKey();

interface ChatBody {
  userId: string;
  appId: string;
  message: string;
  conversationId?: string;
}

function validIdentity(value: unknown, allowEmpty = false): value is string {
  return typeof value === 'string' && value.length <= 256
    && (value.trim().length > 0 || (allowEmpty && value === ''))
    && !/[\u0000-\u001f\u007f]/u.test(value);
}

function chatBody(value: unknown): ChatBody | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const body = value as Record<string, unknown>;
  if (!['userId', 'appId', 'message'].every(key => Object.prototype.hasOwnProperty.call(body, key))
    || !validIdentity(body.userId) || !validIdentity(body.appId)
    || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 32768
    || (Object.prototype.hasOwnProperty.call(body, 'conversationId') && !validIdentity(body.conversationId, true))) return undefined;
  return { userId: body.userId, appId: body.appId, message: body.message,
    conversationId: body.conversationId as string | undefined };
}

app.post('/chat', async (req, res) => {
  let operation: HistoryOperation | undefined;
  try {
    const body = chatBody(req.body);
    if (!body) {
      res.status(400).json({ error: 'Invalid chat request' });
      return;
    }
    const { userId, appId, message, conversationId } = body;

    if (res.locals.e2eRunId) {
      // Exercise the public chat contract without calling the gateway or writing memory.
      res.json(tagTestData(res.locals.e2eRunId, {
        content: `Synthetic Aviation chat response for ${appId}`,
        model: 'e2e-mock', finishReason: 'stop',
      }));
      return;
    }

    if (!apiKey) {
      res.status(503).json({
        error:
          'OpenClaw API key not configured. Set OPENCLAW_API_KEY (or OPENCLAW_GATEWAY_TOKEN / OPENCLAW_GATEWAY_PASSWORD) in environment or keystore for service aviation-chat.',
      });
      return;
    }

    let appContextPrefix: string;
    try { appContextPrefix = loadAppContext(appId); }
    catch {
      console.error('Aviation chat context unavailable');
      res.status(500).json({ error: 'App context unavailable' });
      return;
    }
    res.setHeader('X-Aviation-History-Policy', 'ephemeral; idle-seconds=1800');
    const admission = beginHistory(userId, appId, message, conversationId);
    if (admission.status !== 'ready') {
      res.status(admission.status === 'busy' ? 409 : 503).json({ error:
        admission.status === 'busy' ? 'Chat conversation busy' : 'Chat history capacity unavailable' });
      return;
    }
    operation = admission.operation;
    const history = operation.history;
    res.setHeader('X-Aviation-History-State', history.length ? 'retained' : 'empty');

    const client = createOpenClawClient({ baseUrl, apiKey });
    const result = await client.sendMessage({
      message,
      userId,
      appId,
      appContextPrefix: appContextPrefix || undefined,
      conversationId,
      history: history.length ? history : undefined,
    });

    if (typeof result?.content !== 'string' || Buffer.byteLength(result.content, 'utf8') > HISTORY_LIMITS.replyBytes) {
      res.status(502).json({ error: 'Invalid chat response' });
      return;
    }
    operation.commit(result.content);

    res.json({ content: result.content, model: result.model, finishReason: result.finishReason });
  } catch {
    console.error('Aviation chat request failed');
    res.status(500).json({ error: 'Chat request failed' });
  } finally {
    operation?.cancel();
  }
});

app.get('/health', (_req, res) => {
  res.json(createHealthReport({ service: 'aviation-chat' }));
});

const port = Number(process.env.PORT ?? 31416);
const server = app.listen(port, () => {
  console.log(`Aviation Chat proxy listening on port ${port}`);
  if (!apiKey && !isolatedRun) {
    console.warn(
      'OpenClaw API key not set; /chat will return 503. Set OPENCLAW_API_KEY (or OPENCLAW_GATEWAY_TOKEN / OPENCLAW_GATEWAY_PASSWORD) in environment or keystore.'
    );
  }
});
server.once('close', () => explanation.close());
