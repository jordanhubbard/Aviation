import { once } from "node:events";
import { readFileSync } from "node:fs";
import { get, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { createFlightTrackerServer } from "../src/index.ts";
import { createRegistrationTracking } from "../src/registration-tracking";
import { FlightTrackerService } from "../src/service";

const data = JSON.parse(readFileSync(new URL("./fixtures/registration-aeroapi.json", import.meta.url), "utf8"));
const time = Date.parse("2026-11-30T12:00:00Z");
const env = {
  AVIATION_TRACKING_ENABLED: "1",
  AVIATION_TRACKING_BEARER: "fixture-gateway-only-token-1234567890",
};
const providerKey = "fixture-provider-key";
const authorization = "Bearer " + env.AVIATION_TRACKING_BEARER;
const lookup = "/api/registration/n123zz/position";
const schemaPath = "/api/registration/openapi.json";
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json" },
});
function fixture(responses: (() => Response | Promise<Response>)[], configuration: NodeJS.ProcessEnv = env) {
  let now = time;
  const fetcher = vi.fn<typeof fetch>(async () => {
    const response = responses.shift();
    if (!response) throw new Error("Unexpected provider call");
    return response();
  });
  const handler = createRegistrationTracking(configuration, { fetcher, now: () => now, key: providerKey });
  async function call(path = lookup, { auth = authorization, method = "GET" } = {}) {
    const send = vi.fn();
    const handled = await handler({ method, headers: { authorization: auth } } as IncomingMessage,
      new URL(path, "https://caller.invalid"), send);
    expect(handled).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    return send.mock.calls[0];
  }
  return { call, fetcher, setTime: (value: number) => { now = value; } };
}
const open = () => json({ blocked: false });
const flights = () => json({ flights: data.flights });
const position = (patch = {}) => json({
  ...data.position, last_position: { ...data.position.last_position, ...patch },
});

describe("one registration observation", () => {
  it("uses the exact registration, latest actual departure, timestamp, and provider-only credential", async () => {
    const api = fixture([open, flights, position]);
    const [status, result] = await api.call();
    expect(status).toBe(200);
    expect(result).toMatchObject({
      registration: "N123ZZ", status: "reported", source: "FlightAware AeroAPI",
      checkedAt: "2026-11-30T12:00:00.000Z", observation: {
        ageSeconds: 50, freshness: "recent", observedAt: "2026-11-30T11:59:10.000Z",
        latitude: 0, longitude: -45.25, positionSource: "ADS-B",
      },
    });
    const calls = api.fetcher.mock.calls;
    expect(calls).toHaveLength(3);
    const urls = calls.map(([url]) => new URL(String(url)));
    expect(urls.map(url => url.pathname)).toEqual([
      "/aeroapi/aircraft/N123ZZ/blocked", "/aeroapi/flights/N123ZZ", "/aeroapi/flights/fixture-selected/position",
    ]);
    expect(Object.fromEntries(urls[1].searchParams)).toEqual({
      ident_type: "registration", max_pages: "1",
      start: "2026-11-28T12:00:00Z", end: "2026-11-30T12:00:00Z",
    });
    for (const [url, options] of calls) {
      expect(new URL(String(url)).origin).toBe("https://aeroapi.flightaware.com");
      expect(options).toMatchObject({ redirect: "error", headers: {
        accept: "application/json", "x-apikey": providerKey,
      } });
      expect(JSON.stringify(options)).not.toContain(authorization);
      expect(options?.signal).toBe(calls[0][1]?.signal);
    }
  });

  it("allows anonymous public reads with the same provider isolation and global rate bound", async () => {
    const publicEnv = { AVIATION_TRACKING_ENABLED: '1', AVIATION_TRACKING_PUBLIC_READS: '1' };
    const api = fixture([open, flights, position, open, flights, position, open, flights, position], publicEnv);
    for (let i = 0; i < 3; i++) {
      expect(await api.call(lookup, { auth: '' })).toMatchObject([200, { status: 'reported' }]);
    }
    expect(await api.call(lookup, { auth: '' })).toMatchObject([429, { reason: 'rate_limited' }]);
    expect(api.fetcher).toHaveBeenCalledTimes(9);
    for (const [, options] of api.fetcher.mock.calls) {
      expect(options?.headers).toMatchObject({ 'x-apikey': providerKey });
      expect(JSON.stringify(options)).not.toContain(authorization);
    }
    expect((await api.call(schemaPath, { auth: '' }))[1].paths['/api/registration/{registration}/position'].get.security).toEqual([]);
    expect((await fixture([]).call(schemaPath))[1].paths['/api/registration/{registration}/position'].get.security).toEqual([{ registrationTrackingBearer: [] }]);
  });

  it("public mode preserves provider suppression and explicit enablement", async () => {
    const configuration = { AVIATION_TRACKING_ENABLED: '1', AVIATION_TRACKING_PUBLIC_READS: '1' };
    const blocked = fixture([() => json({ blocked: true })], configuration);
    expect(await blocked.call(lookup, { auth: '' })).toMatchObject([503, { reason: 'restricted', observation: null }]);
    expect(blocked.fetcher).toHaveBeenCalledTimes(1);
    for (const config of [{ AVIATION_TRACKING_PUBLIC_READS: '1' }, { ...configuration, AVIATION_E2E_RUN_ID: 'fixture' }]) {
      const disabled = fixture([], config);
      expect(await disabled.call(lookup, { auth: '' })).toMatchObject([503, { reason: 'access_not_configured' }]);
      expect(disabled.fetcher).not.toHaveBeenCalled();
    }
    expect(await fixture([], { ...env, AVIATION_TRACKING_PUBLIC_READS: 'true' }).call(lookup, { auth: '' })).toMatchObject([401, {}]);
  });

  it("labels an older admitted observation last seen", async () => {
    const api = fixture([open, flights, () => position({ timestamp: "2026-11-30T06:57:59-05:00" })]);
    expect((await api.call())[1].observation).toMatchObject({ ageSeconds: 121, freshness: "last_seen" });
  });

  it.each(["P", "O", null])("withholds an inadmissible report source %s without another lookup", async update_type => {
    const api = fixture([open, flights, () => position({ update_type })]);
    expect((await api.call())[1]).toMatchObject({ status: "no_report", reason: "no_observed_position", observation: null });
    expect(api.fetcher).toHaveBeenCalledTimes(3);
  });

  it("distinguishes a successful empty search and a null position", async () => {
    const noFlight = fixture([open, () => json({ flights: [] })]);
    expect(await noFlight.call()).toMatchObject([200, { status: "no_report", reason: "no_flight", observation: null }]);
    const noPoint = fixture([open, flights, () => json({ ...data.position, last_position: null })]);
    expect(await noPoint.call()).toMatchObject([200, { status: "no_report", reason: "no_observed_position", observation: null }]);
  });

  it.each([
    { latitude: "0" }, { longitude: -181 }, { update_type: "unknown" },
    { timestamp: "2026-11-31T11:59:10Z" }, { timestamp: "2026-11-30T12:00:10Z" },
    { fa_flight_id: "different-aircraft" },
  ])("fails closed on invalid provider observation %j", async patch => {
    const api = fixture([open, flights, () => position(patch)]);
    expect(await api.call()).toMatchObject([503, { status: "unavailable", reason: "invalid_upstream_response", observation: null }]);
  });

  it("stops on a restriction, malformed check, denied access or provider rate limit", async () => {
    for (const [response, http, reason] of [
      [() => json({ blocked: true }), 503, "restricted"],
      [() => json({ blocked: "false" }), 503, "invalid_upstream_response"],
      [() => json({ secret: "provider error details" }, 403), 503, "upstream_unavailable"],
      [() => json({}, 429), 429, "rate_limited"],
    ] as const) {
      const api = fixture([response]);
      expect(await api.call()).toMatchObject([http, { status: "unavailable", reason, observation: null }]);
      expect(api.fetcher).toHaveBeenCalledTimes(1);
    }
    const suppressed = fixture([open, () => json({ flights: [{ registration: null, blocked: true }] })]);
    expect(await suppressed.call()).toMatchObject([503, { status: "unavailable", reason: "restricted", observation: null }]);
    expect(suppressed.fetcher).toHaveBeenCalledTimes(2);
  });

  it("stops after a flight-list rejection and discards upstream error details", async () => {
    const discard = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify({
          title: "Fixture rejection", reason: "INVALID_ARGUMENT",
          detail: "Synthetic private provider error detail", status: 400,
        })));
      },
      cancel: discard,
    });
    const api = fixture([open, () => new Response(body, {
      status: 400, headers: { "content-type": "application/json" },
    })]);
    api.setTime(Date.parse("2026-11-30T12:00:00.345Z"));

    const [status, result] = await api.call();
    expect(status).toBe(503);
    expect(result).toMatchObject({ status: "unavailable", reason: "upstream_unavailable", observation: null });
    expect(JSON.stringify(result)).not.toContain("Synthetic private provider error detail");
    expect(discard).toHaveBeenCalledOnce();
    expect(api.fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      "https://aeroapi.flightaware.com/aeroapi/aircraft/N123ZZ/blocked",
      "https://aeroapi.flightaware.com/aeroapi/flights/N123ZZ?ident_type=registration&max_pages=1"
        + "&start=2026-11-28T12%3A00%3A00Z&end=2026-11-30T12%3A00%3A00Z",
    ]);
  });

  it("rejects an ambiguous or inconsistent selected flight", async () => {
    const duplicate = { ...data.flights.at(-1), fa_flight_id: "other" };
    const ambiguous = fixture([open, () => json({ flights: [...data.flights, duplicate] })]);
    expect(await ambiguous.call()).toMatchObject([503, { status: "unavailable", reason: "invalid_upstream_response" }]);
    expect(ambiguous.fetcher).toHaveBeenCalledTimes(2);
    const malformed = { ...data.flights.at(-1), actual_off: "invalid timestamp" };
    const invalid = fixture([open, () => json({ flights: [data.flights[0], malformed] })]);
    expect(await invalid.call()).toMatchObject([503, { status: "unavailable", reason: "invalid_upstream_response" }]);
    expect(invalid.fetcher).toHaveBeenCalledTimes(2);
    const wrong = fixture([open, flights, () => json({ ...data.position, fa_flight_id: "other" })]);
    expect(await wrong.call()).toMatchObject([503, { status: "unavailable", reason: "invalid_upstream_response" }]);
  });

  it("bounds activity and rejects wrong credentials, alternate parameters and test-instance access", async () => {
    const api = fixture([]);
    expect(await api.call(lookup, { auth: "wrong" })).toMatchObject([401, {}]);
    expect(await api.call(lookup, { method: "POST" })).toMatchObject([405, {}]);
    for (const path of [lookup + "?hex=112233", "/api/registration/%2Fother/position", "/api/registration/N--ZZ/position"]) {
      expect(await api.call(path)).toMatchObject([400, {}]);
    }
    expect((await api.call(schemaPath))[0]).toBe(200);
    expect(api.fetcher).not.toHaveBeenCalled();
    for (const configuration of [{}, { ...env, AVIATION_E2E_RUN_ID: "fixture" }]) {
      const disabled = fixture([], configuration);
      expect(await disabled.call()).toMatchObject([503, { reason: "access_not_configured" }]);
      expect(disabled.fetcher).not.toHaveBeenCalled();
    }
    const closed = () => json({ blocked: true });
    const limited = fixture([closed, closed, closed, closed]);
    for (let index = 0; index < 3; index++) expect((await limited.call())[0]).toBe(503);
    expect(await limited.call()).toMatchObject([429, { reason: "rate_limited" }]);
    limited.setTime(time + 60_000);
    expect((await limited.call())[0]).toBe(503);
    expect(limited.fetcher).toHaveBeenCalledTimes(4);
  });

  it("ignores the retired provider-key environment variable", async () => {
    const fetcher = vi.fn();
    const handler = createRegistrationTracking({ ...env, AVIATION_TRACKING_AEROAPI_KEY: "retired-fixture" }, { fetcher });
    const send = vi.fn();
    await handler({ method: "GET", headers: { authorization } } as IncomingMessage,
      new URL(lookup, "https://caller.invalid"), send);
    expect(send).toHaveBeenCalledWith(503, expect.objectContaining({ reason: "access_not_configured" }));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("allows only one lookup in flight and refuses partial provider responses", async () => {
    let release!: (response: Response) => void;
    const held = new Promise<Response>(resolve => { release = resolve; });
    const api = fixture([() => held, () => json({ blocked: false }, 206)]);
    const pending = api.call();
    try {
      expect(await api.call()).toMatchObject([429, { reason: "rate_limited" }]);
      expect(api.fetcher).toHaveBeenCalledTimes(1);
    } finally {
      release(json({ blocked: true }));
      expect(await pending).toMatchObject([503, { reason: "restricted" }]);
    }
    expect(await api.call()).toMatchObject([503, { reason: "upstream_unavailable" }]);
    expect(api.fetcher).toHaveBeenCalledTimes(2);
  });

  it("protects the normal Flight Tracker HTTP entry point and publishes the versioned operation schema", async () => {
    const server = createFlightTrackerServer(new FlightTrackerService({ name: "registration-http", enabled: true }), {});
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const request = (path: string) => new Promise<{ status: number | undefined; headers: IncomingMessage["headers"]; body: any }>((resolve, reject) => {
      get(base + path, async response => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of response) chunks.push(chunk);
          resolve({ status: response.statusCode, headers: response.headers, body: JSON.parse(Buffer.concat(chunks).toString()) });
        } catch (error) { reject(error); }
      }).on("error", reject);
    });
    try {
      const schema = await request(schemaPath);
      expect(schema.status).toBe(200);
      expect(schema.body.paths["/api/registration/{registration}/position"].get.operationId).toBe("getRegistrationPosition");
      const response = await request(lookup);
      expect(response.status).toBe(503);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toMatchObject({ status: "unavailable", reason: "access_not_configured", observation: null });
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});

describe("explicit missing-position problems (#705)", () => {
  const problem = (status: number | string = 400) => ({
    title: "No data", reason: "NO_DATA", detail: "PRIVATE_UPSTREAM_DETAIL", status,
  });
  it.each([400, "400"])("admits only selected-position NO_DATA with status %s", async status => {
    const api = fixture([open, flights, () => new Response(JSON.stringify(problem(status)), {
      status: 400, headers: { "content-type": "Application/JSON; charset=utf-8" },
    })]);
    const [http, result] = await api.call();
    expect(http).toBe(200);
    expect(result).toMatchObject({ status: "no_report", reason: "no_observed_position", observation: null });
    expect(JSON.stringify(result)).not.toContain("PRIVATE_UPSTREAM_DETAIL");
    expect(api.fetcher).toHaveBeenCalledTimes(3);
  });
  it.each(["suppression", "flight-list"])("does not soften NO_DATA at %s", async stage => {
    const responses = stage === "suppression" ? [() => json(problem(), 400)] : [open, () => json(problem(), 400)];
    const api = fixture(responses);
    expect(await api.call()).toMatchObject([503, { status: "unavailable", reason: "upstream_unavailable", observation: null }]);
    expect(api.fetcher).toHaveBeenCalledTimes(stage === "suppression" ? 1 : 2);
  });
  it.each([
    { ...problem(), reason: "INVALID_ARGUMENT" }, { ...problem(), reason: "NO_DATA " },
    { ...problem(), status: 404 }, { ...problem(), status: "0400" },
    { ...problem(), title: null }, { ...problem(), detail: {} },
    { ...problem(), blocked: true }, { ...problem(), last_position: {} },
    { ...problem(), fa_flight_id: "different-flight" }, [problem()], null,
  ].map(body => ({ body })))("refuses an unrecognized or contradictory problem $body", async ({ body }) => {
    const api = fixture([open, flights, () => json(body, 400)]);
    expect(await api.call()).toMatchObject([503, { status: "unavailable", reason: "upstream_unavailable", observation: null }]);
    expect(api.fetcher).toHaveBeenCalledTimes(3);
  });
  it.each([401, 403, 404, 429, 500])("preserves HTTP%s even with a NO_DATA body", async http => {
    const api = fixture([open, flights, () => json(problem(), http)]);
    expect(await api.call()).toMatchObject([http === 429 ? 429 : 503, {
      status: "unavailable", reason: http === 429 ? "rate_limited" : "upstream_unavailable", observation: null,
    }]);
    expect(api.fetcher).toHaveBeenCalledTimes(3);
  });
  it("does not reinterpret a malformed successful position as NO_DATA", async () => {
    expect(await fixture([open, flights, () => json(problem())]).call())
      .toMatchObject([503, { reason: "invalid_upstream_response", observation: null }]);
  });
  it.each([
    () => new Response('{', { status: 400, headers: { 'content-type': 'application/json' } }),
    () => new Response(new Uint8Array([255]), { status: 400, headers: { 'content-type': 'application/json' } }),
    () => new Response(JSON.stringify(problem()), { status: 400, headers: { 'content-type': 'text/plain' } }),
    () => new Response(JSON.stringify(problem()), { status: 400, headers: { "content-type": "application/jsonp" } }),
    () => new Response(JSON.stringify(problem()), { status: 400, headers: { "content-type": "application/json-bogus" } }),
  ])("rejects malformed UTF-8/JSON or non-JSON position errors", async response => {
    const api = fixture([open, flights, response]);
    expect(await api.call()).toMatchObject([503, { reason: "upstream_unavailable", observation: null }]);
    expect(api.fetcher).toHaveBeenCalledTimes(3);
  });
  it("bounds problem bytes and cancels oversized bodies without another request", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify({ ...problem(), detail: 'x'.repeat(9000) })));
    }, cancel });
    const api = fixture([open, flights, () => new Response(stream, { status: 400, headers: { 'content-type': 'application/json' } })]);
    expect(await api.call()).toMatchObject([503, { reason: "upstream_unavailable", observation: null }]);
    expect(cancel).toHaveBeenCalledOnce(); expect(api.fetcher).toHaveBeenCalledTimes(3);
  });
  it("serves anonymous no-report and its schema through the normal HTTP entry point", async () => {
    // This normal HTTP server uses its real clock, unlike fixture() with an injected clock.
    const recentFlight = { ...data.flights.at(-1), actual_off: new Date(Date.now() - 60000).toISOString() };
    const queue = [open, () => json({ flights: [recentFlight] }), () => json(problem(), 400)];
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      const next = queue.shift(); if (!next) throw Error('Unexpected provider request'); return next();
    });
    let server: ReturnType<typeof createFlightTrackerServer> | undefined;
    try {
      server = createFlightTrackerServer(new FlightTrackerService({ name: 'missing-position-http', enabled: true }),
        { AVIATION_TRACKING_ENABLED: '1', AVIATION_TRACKING_PUBLIC_READS: '1' }, providerKey);
      server.listen(0, '127.0.0.1'); await once(server, 'listening');
      const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
      const request = (path: string) => new Promise<{ status: number | undefined; headers: IncomingMessage['headers']; body: any }>((resolve, reject) => {
        get(base + path, async response => {
          try { const chunks: Buffer[] = []; for await (const c of response) chunks.push(c);
            resolve({ status: response.statusCode, headers: response.headers, body: JSON.parse(Buffer.concat(chunks).toString()) }); }
          catch (error) { reject(error); }
        }).on('error', reject);
      });
      const schema = await request(schemaPath);
      expect(schema.body.components.schemas.RegistrationResult.properties.reason.enum).toContain("no_observed_position");
      expect(schema.body.components.schemas.RegistrationResult.properties.status.enum).toContain("no_report");
      expect(schema.body.paths['/api/registration/{registration}/position'].get.security).toEqual([]);
      const response = await request(lookup);
      expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toMatchObject({ status: 'no_report', reason: 'no_observed_position', observation: null });
      expect(JSON.stringify(response.body)).not.toContain('PRIVATE_UPSTREAM_DETAIL');
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      fetcher.mockRestore();
      if (server?.listening) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); }
    }
  });
});
