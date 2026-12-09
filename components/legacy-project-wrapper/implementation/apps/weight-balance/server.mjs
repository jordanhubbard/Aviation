import { createServer } from "node:http";
import { createReadStream, readFileSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { contract, createGateway } from "../meta-app/gateway.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const service = contract.services.find(
  (item) => item.namespace === "weight-balance",
);
const planning = contract.services.find(
  (item) => item.namespace === "planning",
);
const PRIVATE = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
const MAX_REQUEST = 1_000_000;
const explanationSchema = JSON.parse(
  readFileSync(new URL("./explanation-openapi.json", import.meta.url)),
);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const paths = service.operations.map((operation) => ({
  ...operation,
  match: new RegExp(
    "^" +
      operation.path
        .split("/")
        .map((segment) =>
          segment.startsWith("{") && segment.endsWith("}")
            ? "[^/]+"
            : escape(segment),
        )
        .join("/") +
      "$",
  ),
}));

function json(response, status, value, headers = {}) {
  response.writeHead(status, {
    ...PRIVATE,
    "content-type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(JSON.stringify(value));
}

function body(request) {
  return new Promise((accept, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_REQUEST) {
        request.pause();
        reject(Object.assign(new Error("request_too_large"), { status: 413 }));
      } else chunks.push(chunk);
    });
    request.once("end", () => accept(Buffer.concat(chunks)));
    request.once("error", () =>
      reject(Object.assign(new Error("request_interrupted"), { status: 400 })),
    );
    request.once("aborted", () =>
      reject(Object.assign(new Error("request_interrupted"), { status: 400 })),
    );
  });
}

// The aircraft provider origin is fixed; constructor injection is for isolated tests.
// The separate explanation origin is the existing launcher-owned loopback broker.
export function createWeightBalanceApp({
  upstreamOrigin = planning.direct,
  staticRoot = resolve(directory, "public"),
  revision = "development",
  brokerOrigin = process.env.AVIATION_EXPLAIN_BROKER_URL,
} = {}) {
  const gateway = createGateway({
    services: [planning],
    bindings: { planning: { origin: upstreamOrigin } },
    appHosts: false,
    timeoutMs: 180_000,
  });
  let broker;
  if (brokerOrigin) {
    const url = new URL(brokerOrigin);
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
      throw new Error(
        "explanation broker must be the declared loopback origin",
      );
    }
    broker = createGateway({
      services: [service],
      bindings: { "weight-balance": { origin: url.origin } },
      appHosts: false,
      timeoutMs: 180_000,
    });
  }
  const server = createServer(
    { maxHeaderSize: 16384 },
    async (request, response) => {
      const controller = new AbortController();
      response.once("close", () => {
        if (!response.writableFinished) controller.abort();
      });
      try {
        const pathname = (request.url || "/").split("?")[0];
        if (
          pathname.startsWith("/api/") &&
          ["GET", "HEAD"].includes(request.method) &&
          (request.headers["transfer-encoding"] ||
            Number(request.headers["content-length"] || 0) > 0)
        ) {
          json(
            response,
            400,
            { error: { code: "unexpected_request_body" } },
            { connection: "close" },
          );
          return;
        }
        if (
          ["/health", "/api/health"].includes(pathname) &&
          ["GET", "HEAD"].includes(request.method)
        ) {
          json(response, 200, {
            status: "healthy",
            app: "weight-balance",
            revision,
          });
          return;
        }
        if (
          pathname === "/api/openapi.json" &&
          ["GET", "HEAD"].includes(request.method)
        ) {
          const result = await gateway.invoke(
            "planning",
            {
              path: "/api/openapi.json",
              method: "GET",
              headers: {
                accept: "application/json",
                "accept-encoding": "identity",
              },
            },
            controller.signal,
          );
          if (result.status !== 200 || result.bodyEncoding !== "utf8")
            throw new Error("schema_unavailable");
          const upstream = JSON.parse(result.body);
          if (!upstream.openapi || !upstream.paths || !upstream.components)
            throw new Error("schema_unavailable");
          const selected = {};
          for (const operation of paths) {
            if (operation.path.startsWith("/api/explain")) continue;
            if (["/api/health", "/api/openapi.json"].includes(operation.path))
              continue;
            const definition =
              upstream.paths[operation.path]?.[operation.method.toLowerCase()];
            if (!definition) throw new Error("schema_unavailable");
            (selected[operation.path] ||= {})[operation.method.toLowerCase()] =
              definition;
          }
          selected["/api/health"] = {
            get: {
              operationId: "weight_balance_app_health",
              security: [],
              responses: {
                200: {
                  description:
                    "UI process health and exact deployed revision; upstream availability is not asserted.",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        required: ["status", "app", "revision"],
                        properties: {
                          status: { const: "healthy" },
                          app: { const: "weight-balance" },
                          revision: { type: "string" },
                        },
                        additionalProperties: false,
                      },
                    },
                  },
                },
              },
            },
          };
          selected["/api/openapi.json"] = {
            get: {
              operationId: "weight_balance_app_openapi",
              security: [],
              responses: {
                200: {
                  description:
                    "Current service OpenAPI schemas, including explicit downstream authorization.",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        required: ["openapi", "info", "paths", "components"],
                      },
                    },
                  },
                },
                502: {
                  description:
                    "Provider schema unavailable, oversized or incomplete.",
                },
              },
            },
          };
          json(response, 200, {
            openapi: upstream.openapi,
            info: {
              title: "Aviation Weight & Balance",
              version: "1.0.0",
              description: service.description,
            },
            servers: [{ url: service.direct }],
            paths: { ...selected, ...explanationSchema.paths },
            components: {
              ...upstream.components,
              schemas: {
                ...upstream.components.schemas,
                ...explanationSchema.components.schemas,
              },
              securitySchemes: {
                ...upstream.components.securitySchemes,
                ...explanationSchema.components.securitySchemes,
              },
            },
          });
          return;
        }
        if (pathname.startsWith("/api/")) {
          const explanationPath =
            pathname === "/api/explain" || pathname.startsWith("/api/explain/");
          if (explanationPath && !broker) {
            json(response, 503, {
              error: { code: "explanation_broker_unavailable" },
            });
            return;
          }
          const allowed = paths.filter((operation) =>
            operation.match.test(pathname),
          );
          if (!explanationPath && !allowed.length) {
            json(response, 404, { error: { code: "operation_not_found" } });
            return;
          }
          if (
            !explanationPath &&
            !allowed.some((operation) => operation.method === request.method)
          ) {
            json(
              response,
              405,
              { error: { code: "method_not_allowed" } },
              {
                allow: allowed.map((operation) => operation.method).join(", "),
              },
            );
            return;
          }
          if (
            request.headers["content-encoding"] &&
            request.headers["content-encoding"] !== "identity"
          ) {
            json(response, 415, {
              error: { code: "unsupported_content_encoding" },
            });
            return;
          }
          if (Number(request.headers["content-length"] || 0) > MAX_REQUEST) {
            json(
              response,
              413,
              { error: { code: "request_too_large" } },
              { connection: "close" },
            );
            return;
          }
          const bytes = await body(request);
          const headers = {};
          for (const name of explanationPath
            ? [
                "content-type",
                "accept",
                "x-aviation-application",
                "x-aviation-explain-token",
                "x-aviation-test-run",
                "x-aviation-test-expires",
                "x-aviation-test-signature",
              ]
            : ["authorization", "content-type", "accept"])
            if (request.headers[name]) headers[name] = request.headers[name];
          const result = await (explanationPath ? broker : gateway).invoke(
            explanationPath ? "weight-balance" : "planning",
            {
              path: request.url,
              method: request.method,
              headers,
              ...(bytes.length
                ? { body_base64: bytes.toString("base64") }
                : {}),
            },
            controller.signal,
          );
          // No credential injection, cookies, disk buffering, caching or retries.
          const outgoing = { ...result.headers, ...PRIVATE };
          for (const key of [
            "set-cookie",
            "content-length",
            "access-control-allow-origin",
            "access-control-allow-credentials",
          ])
            delete outgoing[key];
          response.writeHead(result.status, outgoing);
          response.end(
            Buffer.from(
              result.body,
              result.bodyEncoding === "base64" ? "base64" : "utf8",
            ),
          );
          return;
        }
        if (!["GET", "HEAD"].includes(request.method)) {
          json(response, 405, { error: { code: "method_not_allowed" } });
          return;
        }
        const decoded = decodeURIComponent(pathname);
        if (
          /[\\\x00-\x1f\x7f]/.test(decoded) ||
          decoded.split("/").some((part) => part === ".." || part === ".")
        ) {
          json(response, 400, { error: { code: "invalid_path" } });
          return;
        }
        const relative = ["/", "/weight-balance"].includes(decoded)
          ? "/index.html"
          : decoded;
        const root = await realpath(staticRoot);
        let file;
        try {
          file = await realpath(resolve(root, "." + relative));
        } catch {
          json(response, 404, { error: { code: "not_found" } });
          return;
        }
        if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) {
          json(response, 404, { error: { code: "not_found" } });
          return;
        }
        const type = mime[extname(file)];
        if (!type) {
          json(response, 404, { error: { code: "not_found" } });
          return;
        }
        response.writeHead(200, { ...PRIVATE, "content-type": type });
        if (request.method === "HEAD") response.end();
        else {
          const stream = createReadStream(file);
          stream.on("error", () => response.destroy());
          response.once("close", () => stream.destroy());
          stream.pipe(response);
        }
      } catch (error) {
        if (!response.headersSent)
          json(
            response,
            error.status || 502,
            {
              error: {
                code: error.status ? error.message : "service_unavailable",
              },
            },
            { connection: "close" },
          );
        else response.destroy();
      }
    },
  );
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 100;
  return {
    server,
    close: async () => {
      server.closeAllConnections();
      await new Promise((accept) => server.close(accept));
      await gateway.close();
      if (broker) await broker.close();
    },
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const revision = readFileSync(
    resolve(directory, "revision.txt"),
    "utf8",
  ).trim();
  const app = createWeightBalanceApp({ revision });
  app.server.listen(Number(process.env.PORT || 8080), "0.0.0.0");
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => void app.close().then(() => process.exit(0)));
}
