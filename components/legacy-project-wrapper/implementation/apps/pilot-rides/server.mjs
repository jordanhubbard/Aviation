import { createServer, request as httpRequest } from "node:http";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import openapi from "./openapi.json" with { type: "json" };
import {
  LIMITS,
  PURPOSES,
  ValidationError,
  parseOffer,
  parseRequest,
  publicOffer,
  publicRequest,
} from "./rides.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 16 * 1024;
const MAX_REQUESTS = 2000;
const MAX_EXPLAIN_REQUEST = 1_000_000;
const MAX_EXPLAIN_RESPONSE = 8_000_000;
const EXPLAIN_TIMEOUT_MS = 180_000;
// Only these request headers ever reach the loopback explanation broker. The
// bearer capability tokens used by the rides API are never among them.
const EXPLAIN_FORWARD_HEADERS = [
  "content-type",
  "accept",
  "x-aviation-application",
  "x-aviation-explain-token",
  "x-aviation-test-run",
  "x-aviation-test-expires",
  "x-aviation-test-signature",
];
const EXPLAIN_STRIP_RESPONSE = [
  "set-cookie",
  "content-length",
  "transfer-encoding",
  "connection",
  "access-control-allow-origin",
  "access-control-allow-credentials",
];
const FEEDBACK_ORIGIN = "https://meta-app.jordanhubbard.net";
const PAGE_POLICY = [
  "default-src 'self'",
  "img-src 'self' data:",
  `script-src 'self' ${FEEDBACK_ORIGIN}`,
  // The shared explanation and feedback widgets inject their own <style> elements.
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' ${FEEDBACK_ORIGIN}`,
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");
const WRITE_BUDGET = { windowMs: 60_000, max: 30 };
const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};

const sha = (value) => createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(24).toString("base64url");
function tokenMatches(token, hash) {
  if (typeof token !== "string" || !token) return false;
  const a = Buffer.from(sha(token));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** JSON-file backed store. Writes are serialized and atomic (temp + rename). */
export async function openStore(file) {
  let records = [];
  if (file) {
    try {
      records = JSON.parse(await readFile(file, "utf8")).requests ?? [];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  let queue = Promise.resolve();
  const save = () => {
    if (!file) return Promise.resolve();
    queue = queue.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify({ requests: records }), { mode: 0o600 });
      await rename(temp, file);
    });
    return queue;
  };
  return { records, save };
}

function send(response, status, value, headers = {}) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    ...HEADERS,
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...headers,
  });
  response.end(body);
}

class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

async function readJson(request) {
  const type = (request.headers["content-type"] ?? "").split(";")[0].trim();
  if (type !== "application/json") throw new HttpError(415, "json_required");
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "body_too_large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json");
  }
}

function bearer(request) {
  const match = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "");
  return match ? match[1] : "";
}

/** The explanation broker is the launcher-owned loopback origin, exactly as in weight-balance. */
function brokerTarget(origin) {
  if (!origin) return null;
  const url = new URL(origin);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("explanation broker must be the declared loopback origin");
  }
  return url;
}

function proxyExplanation(target, request, response) {
  const encoding = request.headers["content-encoding"];
  if (encoding && encoding !== "identity") throw new HttpError(415, "unsupported_content_encoding");
  if (Number(request.headers["content-length"] || 0) > MAX_EXPLAIN_REQUEST) {
    throw new HttpError(413, "request_too_large", { connection: "close" });
  }
  const headers = {};
  for (const name of EXPLAIN_FORWARD_HEADERS) {
    if (request.headers[name]) headers[name] = request.headers[name];
  }
  return new Promise((accept, reject) => {
    let size = 0;
    const chunks = [];
    let upstream;
    const fail = (error) => {
      upstream?.destroy();
      reject(error);
    };
    request.on("error", () => fail(new HttpError(400, "request_interrupted")));
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_EXPLAIN_REQUEST) {
        request.pause();
        fail(new HttpError(413, "request_too_large", { connection: "close" }));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      const bytes = Buffer.concat(chunks);
      upstream = httpRequest(
        {
          host: target.hostname.replace(/^\[|\]$/g, ""),
          port: target.port,
          method: request.method,
          path: request.url,
          headers: { ...headers, ...(bytes.length ? { "content-length": bytes.length } : {}) },
          timeout: EXPLAIN_TIMEOUT_MS,
        },
        (reply) => {
          let received = 0;
          const parts = [];
          reply.on("data", (chunk) => {
            received += chunk.length;
            if (received > MAX_EXPLAIN_RESPONSE) {
              upstream.destroy();
              reject(new HttpError(502, "explanation_broker_response_too_large"));
              return;
            }
            parts.push(chunk);
          });
          reply.on("end", () => {
            const outgoing = { ...reply.headers, ...HEADERS };
            for (const name of EXPLAIN_STRIP_RESPONSE) delete outgoing[name];
            outgoing["cache-control"] = "private, no-store";
            const payload = Buffer.concat(parts);
            response.writeHead(reply.statusCode, { ...outgoing, "content-length": payload.length });
            response.end(payload);
            accept();
          });
          reply.on("error", () => reject(new HttpError(502, "explanation_broker_failed")));
        },
      );
      upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
      upstream.on("error", () => reject(new HttpError(502, "explanation_broker_failed")));
      response.once("close", () => {
        if (!response.writableFinished) upstream.destroy();
      });
      upstream.end(bytes);
    });
  });
}

export async function createRidesApp({
  brokerOrigin = process.env.AVIATION_EXPLAIN_BROKER_URL,
  dataFile = process.env.RIDES_DATA_FILE || "",
  publicDir = join(directory, "public"),
  now = () => new Date(),
  revision = process.env.GIT_SHA || "",
} = {}) {
  const broker = brokerTarget(brokerOrigin);
  const store = await openStore(dataFile);
  const writes = new Map();

  function budget(request) {
    const key = request.socket.remoteAddress ?? "unknown";
    const time = Date.now();
    const recent = (writes.get(key) ?? []).filter((t) => time - t < WRITE_BUDGET.windowMs);
    if (recent.length >= WRITE_BUDGET.max) {
      throw new HttpError(429, "rate_limited", {
        "retry-after": String(Math.ceil(WRITE_BUDGET.windowMs / 1000)),
      });
    }
    recent.push(time);
    writes.set(key, recent);
    if (writes.size > 10_000) writes.clear();
  }

  const find = (id) => store.records.find((record) => record.id === id);
  function managed(request, id) {
    const record = find(id);
    if (!record) throw new HttpError(404, "not_found");
    if (!tokenMatches(bearer(request), record.manageTokenHash)) {
      throw new HttpError(403, "forbidden");
    }
    return record;
  }

  async function api(request, response, url) {
    const path = url.pathname;
    const method = request.method;
    if (path === "/api/openapi.json" && method === "GET") {
      return send(response, 200, openapi);
    }
    if (path === "/api/health" && method === "GET") {
      return send(response, 200, { status: "ok", revision });
    }
    if (path === "/api/options" && method === "GET") {
      return send(response, 200, { purposes: PURPOSES, limits: LIMITS });
    }
    if (path === "/api/requests" && method === "GET") {
      const status = url.searchParams.get("status") ?? "open";
      const airport = (url.searchParams.get("airport") ?? "").toUpperCase();
      const list = store.records
        .filter((record) => status === "all" || record.status === status)
        .filter((record) => !airport || record.from === airport || record.to === airport)
        .sort((a, b) => a.earliestDate.localeCompare(b.earliestDate))
        .slice(0, 200)
        .map(publicRequest);
      return send(response, 200, { requests: list });
    }
    if (path === "/api/requests" && method === "POST") {
      budget(request);
      const parsed = parseRequest(await readJson(request), now());
      if (store.records.length >= MAX_REQUESTS) throw new HttpError(503, "capacity_reached");
      const token = newToken();
      const record = {
        id: randomUUID(),
        status: "open",
        createdAt: now().toISOString(),
        ...parsed,
        manageTokenHash: sha(token),
        offers: [],
      };
      store.records.push(record);
      await store.save();
      return send(response, 201, { request: publicRequest(record), manageToken: token });
    }
    const match = /^\/api\/requests\/([0-9a-f-]{36})(?:\/(offers|manage|accept|complete|cancel))?$/.exec(path);
    if (match) {
      const [, id, action] = match;
      if (!action && method === "GET") {
        const record = find(id);
        if (!record) throw new HttpError(404, "not_found");
        return send(response, 200, { request: publicRequest(record) });
      }
      if (action === "offers" && method === "POST") {
        budget(request);
        const record = find(id);
        if (!record) throw new HttpError(404, "not_found");
        if (record.status !== "open") throw new HttpError(409, "request_not_open");
        if (record.offers.length >= LIMITS.offersPerRequest) {
          throw new HttpError(409, "offer_limit_reached");
        }
        const parsed = parseOffer(await readJson(request));
        const token = newToken();
        const offer = {
          id: randomUUID(),
          status: "pending",
          createdAt: now().toISOString(),
          ...parsed,
          tokenHash: sha(token),
        };
        record.offers.push(offer);
        await store.save();
        return send(response, 201, { offer: publicOffer(offer), offerToken: token });
      }
      if (action === "manage" && method === "GET") {
        const record = managed(request, id);
        return send(response, 200, {
          request: publicRequest(record),
          requester: record.requester,
          offers: record.offers.map((offer) => publicOffer(offer, { contact: true })),
        });
      }
      if (action === "accept" && method === "POST") {
        budget(request);
        const record = managed(request, id);
        if (record.status !== "open") throw new HttpError(409, "request_not_open");
        const body = await readJson(request);
        const offer = record.offers.find((item) => item.id === body?.offerId);
        if (!offer || offer.status !== "pending") throw new HttpError(404, "offer_not_found");
        for (const other of record.offers) {
          if (other.status === "pending") other.status = other === offer ? "accepted" : "declined";
        }
        record.status = "matched";
        await store.save();
        return send(response, 200, {
          request: publicRequest(record),
          offer: publicOffer(offer, { contact: true }),
        });
      }
      if ((action === "complete" || action === "cancel") && method === "POST") {
        budget(request);
        const record = managed(request, id);
        if (action === "complete" && record.status !== "matched") {
          throw new HttpError(409, "request_not_matched");
        }
        if (record.status === "completed" || record.status === "cancelled") {
          throw new HttpError(409, "request_closed");
        }
        record.status = action === "complete" ? "completed" : "cancelled";
        for (const offer of record.offers) {
          if (offer.status === "pending") offer.status = "declined";
        }
        await store.save();
        return send(response, 200, { request: publicRequest(record) });
      }
    }
    // A volunteer checks their own offer. The requester's contact is revealed
    // only to the volunteer whose offer was accepted.
    const offerMatch = /^\/api\/offers\/([0-9a-f-]{36})$/.exec(path);
    if (offerMatch && method === "GET") {
      for (const record of store.records) {
        const offer = record.offers.find((item) => item.id === offerMatch[1]);
        if (!offer) continue;
        if (!tokenMatches(bearer(request), offer.tokenHash)) {
          throw new HttpError(403, "forbidden");
        }
        return send(response, 200, {
          offer: publicOffer(offer),
          request: publicRequest(record),
          ...(offer.status === "accepted" ? { requester: record.requester } : {}),
        });
      }
      throw new HttpError(404, "not_found");
    }
    if (offerMatch && method === "DELETE") {
      budget(request);
      for (const record of store.records) {
        const offer = record.offers.find((item) => item.id === offerMatch[1]);
        if (!offer) continue;
        if (!tokenMatches(bearer(request), offer.tokenHash)) {
          throw new HttpError(403, "forbidden");
        }
        if (offer.status === "accepted") throw new HttpError(409, "offer_accepted");
        offer.status = "withdrawn";
        await store.save();
        return send(response, 200, { offer: publicOffer(offer) });
      }
      throw new HttpError(404, "not_found");
    }
    throw new HttpError(path.startsWith("/api/") ? 404 : 405, "not_found");
  }

  async function asset(request, response, url) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      throw new HttpError(405, "method_not_allowed", { allow: "GET, HEAD" });
    }
    const name = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = resolve(publicDir, `.${decodeURIComponent(name)}`);
    if (file !== resolve(publicDir) && !file.startsWith(resolve(publicDir) + sep)) {
      throw new HttpError(404, "not_found");
    }
    let info;
    try {
      info = await stat(file);
    } catch {
      throw new HttpError(404, "not_found");
    }
    if (!info.isFile()) throw new HttpError(404, "not_found");
    response.writeHead(200, {
      ...HEADERS,
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "content-length": info.size,
      "content-security-policy": PAGE_POLICY,
    });
    if (request.method === "HEAD") return response.end();
    createReadStream(file).pipe(response);
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname === "/api/explain" || url.pathname.startsWith("/api/explain/")) {
        if (!broker) throw new HttpError(503, "explanation_broker_unavailable");
        await proxyExplanation(broker, request, response);
      } else if (url.pathname.startsWith("/api/")) await api(request, response, url);
      else await asset(request, response, url);
    } catch (error) {
      if (response.headersSent) return response.destroy();
      if (error instanceof ValidationError) {
        return send(response, 422, { error: "validation_failed", fields: error.errors });
      }
      if (error instanceof HttpError) {
        return send(response, error.status, { error: error.code }, error.extra);
      }
      console.error(error);
      send(response, 500, { error: "internal_error" });
    }
  });
  return { server, store };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server } = await createRidesApp();
  const port = Number(process.env.PORT || 8080);
  server.listen(port, "0.0.0.0", () => console.log(`pilot-rides listening on ${port}`));
}
