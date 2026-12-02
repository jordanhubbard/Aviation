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
      description: 'JSON is bounded to 100 KiB after decoding. Unknown fields are ignored. There is no automatic retry; a failed append or reply may leave uncertain effects. Existing history bounds and provider transport admission are separate contracts.',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatRequest' } } } },
      responses: {
        '200': { description: 'Chat reply. Provider-derived members retain the existing opaque JSON behavior; this proxy does not establish provider response validation.',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatReply' } } } },
        '400': { ...error, description: 'Invalid chat request or malformed JSON.' },
        '403': { ...error, description: 'Invalid or rejected isolated-run credentials/route.' },
        '413': { ...error, description: 'Decoded JSON body exceeds 100 KiB.' },
        '415': { ...error, description: 'Unsupported JSON charset or content encoding.' },
        '500': { ...error, description: 'Fixed App context unavailable or Chat request failed JSON; diagnostic values are not returned or inspected.' },
        '503': { ...error, description: 'The configured gateway credential is unavailable.' },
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
    ChatReply: { type: 'object', additionalProperties: true,
      description: 'Current provider-derived fields are opaque JSON. Their shape/size validation is tracked separately; synthetic isolated replies may also contain run provenance.',
      properties: { content: {}, model: {}, finishReason: {} } },
    ChatError: { type: 'object', required: ['error'], additionalProperties: false,
      properties: { error: { type: 'string' } } },
  } },
} as const;
