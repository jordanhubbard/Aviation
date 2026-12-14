import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createRidesApp } from "./server.mjs";
import { ValidationError, parseOffer, parseRequest } from "./rides.mjs";

const TODAY = new Date("2026-12-14T12:00:00Z");
const request = (overrides = {}) => ({
  requester: { name: "Pat Pilot", contact: "pat@example.test" },
  purpose: "maintenance_pickup",
  from: "kpao",
  to: "KSQL",
  earliestDate: "2026-12-20",
  aircraft: { type: "Piper PA-28-181", tailNumber: "n123ab" },
  volunteerFliesAircraft: false,
  paysExpenses: true,
  notes: "Annual inspection pickup",
  ...overrides,
});

async function fixture(run, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "pilot-rides-"));
  const { server } = await createRidesApp({
    dataFile: join(dir, "rides.json"),
    now: () => TODAY,
    ...options,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { body, token, raw } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined || raw ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: response.status, json, text, headers: response.headers };
  };
  try {
    await run({ call, dir, base, server });
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test("a request requires aircraft type and tail, and explicit flags", () => {
  assert.throws(
    () => parseRequest(request({ aircraft: { type: "", tailNumber: "!!" }, paysExpenses: undefined, volunteerFliesAircraft: "yes" }), TODAY),
    (error) => {
      assert.ok(error instanceof ValidationError);
      assert.deepEqual(Object.keys(error.errors).sort(), [
        "aircraft.tailNumber",
        "aircraft.type",
        "paysExpenses",
        "volunteerFliesAircraft",
      ]);
      return true;
    },
  );
});

test("request is normalized and rejects past or inverted dates", () => {
  const parsed = parseRequest(request({ latestDate: "2026-12-22" }), TODAY);
  assert.equal(parsed.from, "KPAO");
  assert.equal(parsed.aircraft.tailNumber, "N123AB");
  assert.equal(parsed.paysExpenses, true);
  assert.throws(() => parseRequest(request({ earliestDate: "2026-12-13" }), TODAY), ValidationError);
  assert.throws(() => parseRequest(request({ earliestDate: "2026-02-30" }), TODAY), ValidationError);
  assert.throws(() => parseRequest(request({ latestDate: "2026-12-19" }), TODAY), ValidationError);
  assert.equal(parseRequest(request(), TODAY).latestDate, "2026-12-20");
});

test("an offer with its own aircraft must name type and tail", () => {
  const base = { volunteer: { name: "Vic", contact: "vic@example.test" } };
  assert.throws(() => parseOffer({ ...base, providesAircraft: true }), (e) =>
    e instanceof ValidationError && "ownAircraft.type" in e.errors && "ownAircraft.tailNumber" in e.errors);
  assert.throws(() => parseOffer({ ...base, providesAircraft: false, ownAircraft: { type: "C172", tailNumber: "N1" } }), ValidationError);
  const ok = parseOffer({ ...base, providesAircraft: true, ownAircraft: { type: "Cessna 172S", tailNumber: "n99zz" } });
  assert.equal(ok.ownAircraft.tailNumber, "N99ZZ");
  assert.equal(parseOffer({ ...base, providesAircraft: false }).ownAircraft, null);
});

test("full lifecycle: request, offer, accept reveals contacts only as designed", async () => {
  await fixture(async ({ call }) => {
    const created = await call("POST", "/api/requests", { body: request() });
    assert.equal(created.status, 201);
    const { request: pub, manageToken } = created.json;
    assert.equal(pub.paysExpenses, true);
    assert.equal(pub.volunteerFliesAircraft, false);
    assert.ok(!JSON.stringify(created.json.request).includes("example.test"), "no contact in public view");

    const listed = await call("GET", "/api/requests");
    assert.equal(listed.json.requests.length, 1);
    assert.ok(!listed.text.includes("pat@example.test"));
    assert.equal((await call("GET", "/api/requests?airport=KXXX")).json.requests.length, 0);

    const offer = await call("POST", `/api/requests/${pub.id}/offers`, {
      body: { volunteer: { name: "Vic", contact: "vic@example.test" }, providesAircraft: true, ownAircraft: { type: "Cessna 172S", tailNumber: "N99ZZ" }, message: "Happy to follow you" },
    });
    assert.equal(offer.status, 201);
    const other = await call("POST", `/api/requests/${pub.id}/offers`, {
      body: { volunteer: { name: "Sam", contact: "sam@example.test" }, providesAircraft: false },
    });

    assert.equal((await call("GET", `/api/requests/${pub.id}/manage`)).status, 403);
    assert.equal((await call("GET", `/api/requests/${pub.id}/manage`, { token: offer.json.offerToken })).status, 403);
    const managed = await call("GET", `/api/requests/${pub.id}/manage`, { token: manageToken });
    assert.equal(managed.json.offers.length, 2);
    assert.equal(managed.json.offers[0].volunteerContact, "vic@example.test");

    const before = await call("GET", `/api/offers/${offer.json.offer.id}`, { token: offer.json.offerToken });
    assert.equal(before.json.requester, undefined, "requester contact hidden until accepted");

    assert.equal((await call("POST", `/api/requests/${pub.id}/accept`, { token: offer.json.offerToken, body: { offerId: offer.json.offer.id } })).status, 403);
    const accepted = await call("POST", `/api/requests/${pub.id}/accept`, { token: manageToken, body: { offerId: offer.json.offer.id } });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.request.status, "matched");

    const after = await call("GET", `/api/offers/${offer.json.offer.id}`, { token: offer.json.offerToken });
    assert.equal(after.json.requester.contact, "pat@example.test");
    const declined = await call("GET", `/api/offers/${other.json.offer.id}`, { token: other.json.offerToken });
    assert.equal(declined.json.offer.status, "declined");
    assert.equal(declined.json.requester, undefined);

    assert.equal((await call("POST", `/api/requests/${pub.id}/offers`, { body: { volunteer: { name: "x", contact: "y" }, providesAircraft: false } })).status, 409);
    const done = await call("POST", `/api/requests/${pub.id}/complete`, { token: manageToken });
    assert.equal(done.json.request.status, "completed");
    assert.equal((await call("POST", `/api/requests/${pub.id}/cancel`, { token: manageToken })).status, 409);
    assert.equal((await call("GET", "/api/requests")).json.requests.length, 0);
  });
});

test("validation failures name the offending fields", async () => {
  await fixture(async ({ call }) => {
    const bad = await call("POST", "/api/requests", { body: request({ aircraft: { type: "Cessna", tailNumber: "" } }) });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.fields["aircraft.tailNumber"], "required");
    const created = await call("POST", "/api/requests", { body: request() });
    const noTail = await call("POST", `/api/requests/${created.json.request.id}/offers`, {
      body: { volunteer: { name: "Vic", contact: "v" }, providesAircraft: true, ownAircraft: { type: "C172" } },
    });
    assert.equal(noTail.status, 422);
    assert.equal(noTail.json.fields["ownAircraft.tailNumber"], "required");
  });
});

test("withdrawn offers disappear and cancelled requests close", async () => {
  await fixture(async ({ call }) => {
    const { json: { request: pub, manageToken } } = await call("POST", "/api/requests", { body: request() });
    const offer = await call("POST", `/api/requests/${pub.id}/offers`, { body: { volunteer: { name: "Vic", contact: "v" }, providesAircraft: false } });
    assert.equal((await call("DELETE", `/api/offers/${offer.json.offer.id}`)).status, 403);
    assert.equal((await call("DELETE", `/api/offers/${offer.json.offer.id}`, { token: offer.json.offerToken })).status, 200);
    assert.equal((await call("GET", `/api/requests/${pub.id}`)).json.request.offerCount, 0);
    assert.equal((await call("POST", `/api/requests/${pub.id}/cancel`, { token: manageToken })).json.request.status, "cancelled");
  });
});

test("bodies are bounded, typed and parsed strictly", async () => {
  await fixture(async ({ call, base }) => {
    assert.equal((await call("POST", "/api/requests", { raw: "{nope" })).status, 400);
    assert.equal((await call("POST", "/api/requests", { raw: JSON.stringify({ pad: "x".repeat(20000) }) })).status, 413);
    const plain = await fetch(`${base}/api/requests`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
    assert.equal(plain.status, 415);
  });
});

test("data persists across restarts without exposing token hashes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pilot-rides-persist-"));
  const file = join(dir, "rides.json");
  try {
    const first = await createRidesApp({ dataFile: file, now: () => TODAY });
    first.server.listen(0, "127.0.0.1");
    await once(first.server, "listening");
    const response = await fetch(`http://127.0.0.1:${first.server.address().port}/api/requests`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request()),
    });
    const { manageToken, request: pub } = await response.json();
    first.server.close();

    const second = await createRidesApp({ dataFile: file, now: () => TODAY });
    second.server.listen(0, "127.0.0.1");
    await once(second.server, "listening");
    const base = `http://127.0.0.1:${second.server.address().port}`;
    const managed = await fetch(`${base}/api/requests/${pub.id}/manage`, { headers: { authorization: `Bearer ${manageToken}` } });
    assert.equal(managed.status, 200);
    const text = await (await fetch(`${base}/api/requests`)).text();
    assert.ok(!text.includes("manageTokenHash"));
    second.server.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("static UI is served with a strict CSP and no path traversal", async () => {
  await fixture(async ({ call, base }) => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
    const html = await page.text();
    assert.match(html, /volunteerFliesAircraft/);
    assert.match(html, /paysExpenses/);
    assert.equal((await fetch(`${base}/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/..%2fserver.mjs`)).status, 404);
    assert.equal((await call("GET", "/api/health")).json.status, "ok");
  });
});

test("direct OpenAPI discovery documents the full standalone capability boundary", async () => {
  await fixture(async ({ call }) => {
    const { status, json: contract, headers } = await call("GET", "/api/openapi.json");
    assert.equal(status, 200);
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(contract.openapi, "3.1.0");
    assert.equal(contract["x-aviation-exposure"], "gateway-registered");
    assert.deepEqual(contract.servers, [{ url: "/" }]);
    const operations = Object.entries(contract.paths).flatMap(([path, methods]) =>
      Object.entries(methods)
        .filter(([method]) => ["get", "post", "delete"].includes(method))
        .map(([method, operation]) => [method, path, operation.security]),
    );
    assert.deepEqual(operations, [
      ["get", "/api/openapi.json", []],
      ["get", "/api/health", []],
      ["get", "/api/options", []],
      ["get", "/api/requests", []],
      ["post", "/api/requests", []],
      ["get", "/api/requests/{requestId}", []],
      ["get", "/api/requests/{requestId}/manage", [{ RequestManager: [] }]],
      ["post", "/api/requests/{requestId}/offers", []],
      ["post", "/api/requests/{requestId}/accept", [{ RequestManager: [] }]],
      ["post", "/api/requests/{requestId}/complete", [{ RequestManager: [] }]],
      ["post", "/api/requests/{requestId}/cancel", [{ RequestManager: [] }]],
      ["get", "/api/offers/{offerId}", [{ Volunteer: [] }]],
      ["delete", "/api/offers/{offerId}", [{ Volunteer: [] }]],
    ]);
    const { schemas } = contract.components;
    for (const field of ["requester", "manageToken", "manageTokenHash"]) {
      assert.equal(Object.hasOwn(schemas.PublicRequest.properties, field), false);
    }
    for (const field of ["volunteerContact", "offerToken", "tokenHash"]) {
      assert.equal(Object.hasOwn(schemas.PublicOffer.properties, field), false);
    }
    assert.ok(Object.hasOwn(schemas.ManagedOffer.properties, "volunteerContact"));
    assert.equal((await call("GET", "/api/v1/pilot-rides/openapi.json")).status, 404);
  });
});

test("the documented peer write budget rejects the next mutation and keeps discovery available", async () => {
  await fixture(async ({ call }) => {
    const contract = (await call("GET", "/api/openapi.json")).json;
    const limits = contract["x-payload-and-rate-limits"];
    for (let attempt = 0; attempt < limits.mutationAttemptsPerPeer; attempt += 1) {
      const invalid = await call("POST", "/api/requests", { body: {} });
      assert.equal(invalid.status, 422);
    }
    const blocked = await call("POST", "/api/requests", { body: request() });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("retry-after"), String(limits.windowSeconds));
    assert.equal(blocked.headers.get("cache-control"), "no-store");
    assert.deepEqual(blocked.json, { error: "rate_limited" });
    assert.deepEqual((await call("GET", "/api/requests")).json, { requests: [] });
    assert.equal((await call("GET", "/api/openapi.json")).status, 200);
  });
});

async function fakeBroker() {
  const seen = [];
  const broker = createHttpServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() });
    res.writeHead(200, {
      "content-type": req.url.endsWith(".js") ? "text/javascript" : "application/json",
      "set-cookie": "leak=1",
      "access-control-allow-origin": "*",
    });
    res.end(req.url.endsWith(".js") ? "window.AviationExplain={};" : '{"ok":true}');
  });
  broker.listen(0, "127.0.0.1");
  await once(broker, "listening");
  return { seen, origin: `http://127.0.0.1:${broker.address().port}`, close: () => broker.close() };
}

test("explanation requests reach the loopback broker with only safe headers", async () => {
  const broker = await fakeBroker();
  try {
    await fixture(
      async ({ base }) => {
        const widget = await fetch(`${base}/api/explain/widget.js`);
        assert.equal(widget.status, 200);
        assert.match(await widget.text(), /AviationExplain/);
        assert.equal(widget.headers.get("set-cookie"), null);
        assert.equal(widget.headers.get("access-control-allow-origin"), null);
        assert.equal(widget.headers.get("cache-control"), "private, no-store");
        const post = await fetch(`${base}/api/explain?x=1`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer secret-capability",
            cookie: "session=1",
            "x-aviation-explain-token": "signed-token",
            "x-aviation-application": "pilot-rides",
          },
          body: '{"question":"why"}',
        });
        assert.equal(post.status, 200);
        const forwarded = broker.seen.at(-1);
        assert.equal(forwarded.url, "/api/explain?x=1");
        assert.equal(forwarded.body, '{"question":"why"}');
        assert.equal(forwarded.headers.authorization, undefined);
        assert.equal(forwarded.headers.cookie, undefined);
        assert.equal(forwarded.headers["x-aviation-explain-token"], "signed-token");
        assert.equal(forwarded.headers["x-aviation-application"], "pilot-rides");
      },
      { brokerOrigin: broker.origin },
    );
  } finally {
    broker.close();
  }
});

test("explanation requests are unavailable without a broker and bounded when there is one", async () => {
  await fixture(async ({ base }) => {
    const response = await fetch(`${base}/api/explain/widget.js`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "explanation_broker_unavailable" });
  }, { brokerOrigin: "" });
  const broker = await fakeBroker();
  try {
    await fixture(
      async ({ base }) => {
        const big = await fetch(`${base}/api/explain`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "x".repeat(1_000_001),
        });
        assert.equal(big.status, 413);
        const encoded = await fetch(`${base}/api/explain`, {
          method: "POST",
          headers: { "content-type": "application/json", "content-encoding": "gzip" },
          body: "{}",
        });
        assert.equal(encoded.status, 415);
        assert.equal(broker.seen.length, 0);
      },
      { brokerOrigin: broker.origin },
    );
  } finally {
    broker.close();
  }
});

test("a broker that is not the declared loopback origin is refused at construction", async () => {
  for (const origin of [
    "https://127.0.0.1:9",
    "http://example.test:9",
    "http://127.0.0.1",
    "http://user:pw@127.0.0.1:9",
    "http://127.0.0.1:9/path",
    "http://127.0.0.1:9/?q=1",
    "http://127.0.0.1:9/#h",
  ]) {
    await assert.rejects(createRidesApp({ dataFile: "", brokerOrigin: origin }), /loopback origin/, origin);
  }
  await createRidesApp({ dataFile: "", brokerOrigin: "http://[::1]:9" });
});

test("the page may load only the shared feedback widget from outside its own origin", async () => {
  await fixture(async ({ base }) => {
    const policy = (await fetch(`${base}/`)).headers.get("content-security-policy");
    assert.match(policy, /script-src 'self' https:\/\/meta-app\.jordanhubbard\.net;/);
    assert.match(policy, /connect-src 'self' https:\/\/meta-app\.jordanhubbard\.net;/);
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /data-aviation-app="pilot-rides" src="https:\/\/meta-app\.jordanhubbard\.net\/feedback-widget\.js"/);
  });
});

test("a failed acceptance does not publish the match and a later retry can commit it", async () => {
  await fixture(async ({ call, dir }) => {
    const created = await call("POST", "/api/requests", { body: request() });
    assert.equal(created.status, 201);
    const { request: pub, manageToken } = created.json;
    const offer = await call("POST", `/api/requests/${pub.id}/offers`, {
      body: { volunteer: { name: "Vic", contact: "vic@example.test" }, providesAircraft: false },
    });
    assert.equal(offer.status, 201);
    const temporaryFile = join(dir, `rides.json.${process.pid}.tmp`);
    const before = await readFile(join(dir, "rides.json"), "utf8");
    await mkdir(temporaryFile);
    const route = `/api/requests/${pub.id}/accept`;
    const accept = { token: manageToken, body: { offerId: offer.json.offer.id } };
    try {
      const failed = await call("POST", route, accept);
      assert.equal(failed.status, 500);
      assert.equal(failed.json.error, "internal_error");
      assert.equal(await readFile(join(dir, "rides.json"), "utf8"), before);
      const volunteer = await call("GET", `/api/offers/${offer.json.offer.id}`, { token: offer.json.offerToken });
      assert.equal(volunteer.json.offer.status, "pending");
      assert.equal(volunteer.json.requester, undefined);
      assert.equal((await call("GET", `/api/requests/${pub.id}`)).json.request.status, "open");
    } finally {
      await rm(temporaryFile, { recursive: true, force: true });
    }
    assert.equal((await call("POST", route, accept)).status, 200);
    const committed = await call("GET", `/api/offers/${offer.json.offer.id}`, { token: offer.json.offerToken });
    assert.equal(committed.json.requester.contact, "pat@example.test");
    const onDisk = JSON.parse(await readFile(join(dir, "rides.json"), "utf8"));
    assert.equal(onDisk.requests[0].status, "matched");
  });
});

test("an offer whose body arrives after cancellation cannot enter the request", { timeout: 5000 }, async () => {
  await fixture(async ({ call, dir, base, server }) => {
    const created = await call("POST", "/api/requests", { body: request() });
    assert.equal(created.status, 201);
    const { request: pub, manageToken } = created.json;
    const body = JSON.stringify({ volunteer: { name: "Vic", contact: "vic@example.test" }, providesAircraft: false });
    const received = once(server, "request");
    const pending = httpRequest(`${base}/api/requests/${pub.id}/offers`, {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
    });
    const reply = once(pending, "response");
    pending.flushHeaders();
    try {
      await received;
      const cancelled = await call("POST", `/api/requests/${pub.id}/cancel`, { token: manageToken });
      assert.equal(cancelled.status, 200);
      const afterCancel = await readFile(join(dir, "rides.json"), "utf8");
      pending.end(body);
      const [response] = await reply;
      assert.equal(response.statusCode, 409);
      assert.equal(await readFile(join(dir, "rides.json"), "utf8"), afterCancel);
      const managed = await call("GET", `/api/requests/${pub.id}/manage`, { token: manageToken });
      assert.equal(managed.json.request.status, "cancelled");
      assert.deepEqual(managed.json.offers, []);
    } finally {
      pending.destroy();
    }
  });
});
