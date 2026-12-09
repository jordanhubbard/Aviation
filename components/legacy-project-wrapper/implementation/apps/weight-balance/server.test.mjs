import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { contract } from "../meta-app/gateway.mjs";
import { createWeightBalanceApp } from "./server.mjs";

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "aviation-wb-app-"));
  await writeFile(
    join(root, "index.html"),
    "<title>Aviation Weight & Balance</title>",
  );
  const seen = [];
  const declared = contract.services.find(
    (service) => service.namespace === "weight-balance",
  );
  const upstream = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    seen.push({
      path: request.url,
      method: request.method,
      authorization: request.headers.authorization,
      cookie: request.headers.cookie,
      body,
    });
    response.setHeader("content-type", "application/json");
    if (request.url === "/api/openapi.json") {
      const paths = Object.fromEntries(
        declared.operations.map((operation) => [
          operation.path,
          Object.fromEntries(
            declared.operations
              .filter((other) => other.path === operation.path)
              .map((other) => [
                other.method.toLowerCase(),
                {
                  operationId: other.operationId,
                  security: [{ HTTPBearer: [] }],
                  responses: { 200: { description: "OK" } },
                },
              ]),
          ),
        ]),
      );
      paths["/api/unrelated"] = {
        get: { responses: { 200: { description: "Not this application" } } },
      };
      response.end(
        JSON.stringify({
          openapi: "3.1.0",
          info: {},
          paths,
          components: {
            securitySchemes: { HTTPBearer: { type: "http", scheme: "bearer" } },
          },
        }),
      );
      return;
    }
    if (request.url.includes("rate-limited")) {
      response.writeHead(429, { "retry-after": "45" });
      response.end('{"detail":"rate-limited"}');
      return;
    }
    if (request.url.includes("stale-revision")) {
      response.writeHead(409);
      response.end('{"detail":"stale revision"}');
      return;
    }
    if (request.headers.authorization !== "Bearer isolated-fixture") {
      response.writeHead(401, { "www-authenticate": "Bearer" });
      response.end('{"detail":"authentication required"}');
      return;
    }
    response.writeHead(request.method === "POST" ? 201 : 200, {
      "set-cookie": "must-not-leak=1",
      "cache-control": "public",
    });
    response.end(
      JSON.stringify({ echoed: JSON.parse(body || "{}"), fixture: true }),
    );
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const app = createWeightBalanceApp({
    upstreamOrigin: `http://127.0.0.1:${upstream.address().port}`,
    staticRoot: root,
    revision: "a".repeat(40),
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  try {
    await run({
      base: `http://127.0.0.1:${app.server.address().port}`,
      seen,
      root,
    });
  } finally {
    await app.close();
    upstream.closeAllConnections();
    await new Promise((accept) => upstream.close(accept));
    await rm(root, { recursive: true, force: true });
  }
}

test("root/deep links and health are public, private API is not", async () =>
  fixture(async ({ base, seen }) => {
    for (const path of ["/", "/weight-balance"]) {
      const result = await fetch(base + path);
      assert.equal(result.status, 200);
      assert.match(await result.text(), /Weight & Balance/);
    }
    const health = await (await fetch(base + "/api/health")).json();
    assert.equal(health.revision, "a".repeat(40));
    const result = await fetch(
      base + "/api/aircraft-library/weight-balance/records?kind=tail",
    );
    assert.equal(result.status, 401);
    assert.equal(result.headers.get("www-authenticate"), "Bearer");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].authorization, undefined);
  }));

test("explicit authorization/body and conflict/rate-limit errors survive without cookie, cache or mutation retry", async () =>
  fixture(async ({ base, seen }) => {
    const path = "/api/aircraft-library/weight-balance/records";
    const result = await fetch(base + path, {
      method: "POST",
      headers: {
        authorization: "Bearer isolated-fixture",
        cookie: "unrelated=private",
        "content-type": "application/json",
      },
      body: '{"kind":"mission"}',
    });
    assert.equal(result.status, 201);
    assert.equal((await result.json()).echoed.kind, "mission");
    assert.equal(result.headers.get("set-cookie"), null);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].cookie, undefined);
    const stale = await fetch(base + path + "/stale-revision", {
      method: "PUT",
      body: "{}",
    });
    assert.equal(stale.status, 409);
    const limited = await fetch(base + path + "?q=rate-limited");
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "45");
    assert.equal(seen.length, 3);
  }));

test("unrelated API routes, undeclared methods and oversized bodies never reach the provider", async () =>
  fixture(async ({ base, seen }) => {
    assert.equal(
      (
        await fetch(base + "/api/filing/actions/execute", {
          method: "POST",
          body: "{}",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(base + "/api/aircraft-library/weight-balance/schemas", {
          method: "DELETE",
        })
      ).status,
      405,
    );
    assert.equal(
      (
        await fetch(base + "/api/aircraft-library/weight-balance/records", {
          method: "POST",
          body: "x".repeat(1_000_001),
        })
      ).status,
      413,
    );
    assert.equal(seen.length, 0);
  }));

test("service OpenAPI retains downstream security and excludes unrelated operations", async () =>
  fixture(async ({ base }) => {
    const result = await fetch(base + "/api/openapi.json");
    assert.equal(result.status, 200);
    const schema = await result.json();
    assert.equal(schema.info.title, "Aviation Weight & Balance");
    assert.equal(schema.paths["/api/unrelated"], undefined);
    assert.deepEqual(
      schema.paths["/api/aircraft-library/weight-balance/records"].get.security,
      [{ HTTPBearer: [] }],
    );
    assert.equal(schema.components.securitySchemes.HTTPBearer.scheme, "bearer");
    assert.deepEqual(schema.paths["/api/health"].get.security, []);
    assert.deepEqual(schema.paths["/api/openapi.json"].get.security, []);
  }));

test("unknown paths and static symlinks do not disclose files", async () =>
  fixture(async ({ base, root }) => {
    await symlink("/etc/passwd", join(root, "outside.html"));
    for (const path of ["/outside.html", "/missing.js", "/unrelated"])
      assert.equal((await fetch(base + path)).status, 404);
  }));
