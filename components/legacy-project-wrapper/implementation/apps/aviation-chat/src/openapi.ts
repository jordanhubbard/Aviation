/** Public request/error metadata only; discovery reads no application credentials. */
const identity = {
  type: 'string', minLength: 1, maxLength: 256,
  'x-maxUtf16CodeUnits': 256,
  description: 'Nonblank, no ASCII control or DEL characters. At most 256 UTF-16 code units; this additional unit bound may be stricter than JSON Schema character length. Accepted code units are preserved.',
  not: { pattern: '[\\u0000-\\u001f\\u007f]' },
  pattern: '\\S',
};
const error = {
  description: 'Fixed JSON error; no private diagnostic values.',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatError' } } },
};
export const chatOpenAPI = {
  openapi: '3.1.0',
  info: { title: 'Aviation Chat request API', version: '0.1.0',
    description: 'Caller IDs select conversation scope; they do not authenticate identity or ownership. The service retains its existing downstream exposure and signed isolated-run gates.' },
  paths: {
    '/chat': { post: {
      operationId: 'sendAviationChatMessage', summary: 'Send one bounded message in an application conversation',
      security: [],
      description: 'JSON is bounded to 100 KiB after decoding. Unknown fields are ignored. There is no automatic retry. History is ephemeral with 30-minute inactivity expiry and one pending operation per exact conversation tuple. Capacity is reserved before the gateway; validated user/reply turns commit together. A disconnected client does not release uncertain work. Failed HTTP delivery may follow a committed pair; no replay is implied. Charged storage limits do not bound JavaScript heap or provider transport.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatRequest' } } } },
      responses: {
        '200': { description: 'Chat reply with bounded string content. Optional model/finishReason fields are admitted bounded strings. Synthetic isolated replies omit history headers.',
          headers: {
            'X-Aviation-History-Policy': { description: 'Normal replies use ephemeral history; expiry or restart can remove data.', schema: { const: 'ephemeral; idle-seconds=1800', type: 'string' } },
            'X-Aviation-History-State': { description: 'Input history observed at admission. Empty does not establish why data is absent or whether it ever existed.', schema: { type: 'string', enum: ['empty', 'retained'] } },
          },
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatReply' } } } },
        '400': { ...error, description: 'Invalid chat request or malformed JSON.' },
        '403': { ...error, description: 'Invalid or rejected isolated-run credentials/route.' },
        '409': { ...error, description: 'Chat conversation busy; one operation for this tuple remains pending.' },
        '413': { ...error, description: 'Decoded JSON body exceeds 100 KiB.' },
        '415': { ...error, description: 'Unsupported JSON charset or content encoding.' },
        '500': { ...error, description: 'Fixed App context unavailable or Chat request failed JSON; diagnostic values are not returned or inspected. SDK transport/schema/capacity failures also return Chat request failed; no new history pair is committed on SDK refusal.' },
        '502': { ...error, description: 'Invalid chat response: content is not a string or exceeds 65536 UTF-8 bytes; prior history is preserved.' },
        '503': { ...error, description: 'The configured gateway credential is unavailable, or Chat history capacity unavailable; no new gateway call is admitted.' },
      },
    } },
  },
  components: { schemas: {
    ChatRequest: { type: 'object', required: ['userId', 'appId', 'message'], additionalProperties: true,
      properties: {
        userId: identity, appId: identity,
        conversationId: { anyOf: [{ const: '' }, identity],
          description: 'Omitted, empty and literal default preserve the existing default-conversation behavior; other admitted strings remain distinct.' },
        message: { type: 'string', minLength: 1, maxLength: 32768, pattern: '\\S',
          'x-maxUtf16CodeUnits': 32768,
          description: 'Non-whitespace content, at most 32768 UTF-16 code units; multiline content is allowed. The UTF-16 bound may be stricter than JSON Schema character length.' },
      } },
    ChatReply: { type: 'object', required: ['content'], additionalProperties: true,
      description: 'Content is a string bounded to 65536 UTF-8 bytes; Optional model and finishReason are nonblank strings bounded to256 and64 UTF-16 code units without ASCII control or DEL. The server-side SDK bounds decoded provider responses to256KiB and requests cancellation by30 seconds, retaining active capacity until settlement; these are not hard settlement or remote-quiescence guarantees. Synthetic isolated replies may contain run provenance.',
      properties: { content: { type: 'string', maxLength: 65536, 'x-maxUtf8Bytes': 65536 }, model: identity, finishReason: { ...identity, maxLength: 64, 'x-maxUtf16CodeUnits': 64 } } },
    ChatError: { type: 'object', required: ['error'], additionalProperties: false,
      properties: { error: { type: 'string' } } },
  } },
} as const;
