import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

const base = "https://aeroapi.flightaware.com/aeroapi";
const registrationPattern = /^[A-Z0-9]{1,8}(?:-[A-Z0-9]{1,8})?$/;
const recentSeconds = 120;
const lookbackHours = 48;
const coverage = "Latest position for the most recently departed exact registration on the first page of a 48-hour AeroAPI flight search. Position data may be unavailable even when a matching flight exists. Detection depends on receiver coverage, provider visibility and subscription.";
const observationSources = new Map([
  ["A", "ADS-B"], ["S", "space-based"], ["Z", "radar"],
  ["M", "multilateration"], ["D", "datalink"], ["X", "surface receiver"],
]);
const route = "/api/registration/{registration}/position";
const schemaPath = "/api/registration/openapi.json";
const operationId = "getRegistrationPosition";

type JsonObject = Record<string, unknown>;
const object = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);
const pointsWithin = (value: unknown, limit: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
function timestamp(value: unknown): number {
  if (typeof value !== "string"
    || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:[0-5]\d)$/i.test(value)) return NaN;
  const date = value.slice(0, 10);
  const midnight = Date.parse(date);
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === date
    ? Date.parse(value) : NaN;
}

const resultSchema = {
  type: "object", additionalProperties: false,
  required: ["registration", "status", "reason", "source", "coverage", "checkedAt", "observation"],
  properties: {
    registration: { type: "string", pattern: registrationPattern.source },
    status: { enum: ["reported", "no_report", "unavailable"] },
    reason: { type: ["string", "null"], enum: [null, "no_flight", "no_observed_position", "access_not_configured",
      "restricted", "rate_limited", "upstream_unavailable", "invalid_upstream_response"] },
    source: { const: "FlightAware AeroAPI" },
    coverage: { type: "string" },
    checkedAt: { type: "string", format: "date-time" },
    observation: { anyOf: [{ type: "null" }, {
      type: "object", additionalProperties: false,
      required: ["observedAt", "ageSeconds", "freshness", "positionSource", "latitude", "longitude"],
      properties: {
        observedAt: { type: "string", format: "date-time" },
        ageSeconds: { type: "integer", minimum: 0 },
        freshness: { enum: ["recent", "last_seen"] },
        positionSource: { enum: [...observationSources.values()] },
        latitude: { type: "number", minimum: -90, maximum: 90 },
        longitude: { type: "number", minimum: -180, maximum: 180 },
      },
    }] },
  },
};

const jsonResponse = (description: string) => ({
  description, content: { "application/json": { schema: { $ref: "#/components/schemas/RegistrationResult" } } },
});
const openapi = {
  openapi: "3.1.0",
  info: { title: "Aviation registration tracking", version: "1.0.0" },
  paths: { [route]: { get: {
    operationId,
    summary: "Read the latest reported position by aircraft registration",
    description: "One explicit lookup. Recent means at most 120 seconds old at lookup time. Last seen is historical. Independent coverage and an unreported aircraft's location are unknown.",
    security: [{ registrationTrackingBearer: [] }],
    parameters: [{ name: "registration", in: "path", required: true,
      schema: { type: "string", pattern: "^[A-Za-z0-9]{1,8}(?:-[A-Za-z0-9]{1,8})?$" } }],
    responses: {
      200: jsonResponse("Reported observation or successful lookup with no admissible position"),
      400: { description: "Invalid registration or query" },
      401: { description: "Gateway caller credential required" },
      405: { description: "Method must be GET" },
      429: jsonResponse("Lookup capacity exhausted or provider rate limited"),
      503: jsonResponse("Provider access or data unavailable, including privacy restrictions"),
    },
  } } },
  components: {
    schemas: { RegistrationResult: resultSchema },
    securitySchemes: { registrationTrackingBearer: { type: "http", scheme: "bearer" } },
  },
};

class UpstreamError extends Error {
  constructor(readonly reason: "rate_limited" | "upstream_unavailable" | "invalid_upstream_response") {
    super(reason);
  }
}

class NoPositionReport extends Error {}

function isNoPositionProblem(value: unknown): boolean {
  if (!object(value) || value.reason !== "NO_DATA" || (value.status !== 400 && value.status !== "400")
    || typeof value.title !== "string" || typeof value.detail !== "string") return false;
  const textFields = new Set(["title", "detail", "type", "instance"]);
  return Object.entries(value).every(([name, item]) => name === "reason" || name === "status"
    || (textFields.has(name) && typeof item === "string"));
}

async function providerObject(response: Response, signal: AbortSignal, limit: number) {
  if (response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json" || !response.body) {
    await response.body?.cancel();
    throw new UpstreamError("invalid_upstream_response");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new UpstreamError("invalid_upstream_response");
      chunks.push(value);
    }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (!object(value)) throw new UpstreamError("invalid_upstream_response");
    return value;
  } catch (error) {
    if (signal.aborted) throw error;
    throw new UpstreamError("invalid_upstream_response");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function providerGet(path: string, key: string, signal: AbortSignal, fetcher: typeof fetch,
  positionResponse = false) {
  const response = await fetcher(base + path, {
    headers: { accept: "application/json", "x-apikey": key },
    redirect: "error", signal,
  });
  if (response.status !== 200) {
    if (positionResponse && response.status === 400) {
      let problem: unknown;
      try { problem = await providerObject(response, signal, 8192); }
      catch { /* Malformed/oversized problems retain ordinary upstream failure. */ }
      if (isNoPositionProblem(problem)) throw new NoPositionReport();
    } else {
      await response.body?.cancel();
    }
    throw new UpstreamError(response.status === 429 ? "rate_limited" : "upstream_unavailable");
  }
  return providerObject(response, signal, 1024 * 1024);
}

function reportedFlight(data: JsonObject, registration: string, start: number, end: number) {
  if (!Array.isArray(data.flights) || data.flights.some(row => !object(row))) {
    throw new UpstreamError("invalid_upstream_response");
  }
  if (data.flights.some((row: JsonObject) => row.blocked === true)) return { restricted: true };
  const matching = data.flights.filter((row: JsonObject) => row.registration === registration);
  const departures = matching.filter((row: JsonObject) => row.actual_off !== null)
    .map((row: JsonObject) => ({ row, departure: timestamp(row.actual_off) }));
  if (departures.some(({ departure }) => !Number.isFinite(departure) || departure > end)) {
    throw new UpstreamError("invalid_upstream_response");
  }
  const candidates = departures.filter(({ departure }) => departure >= start)
    .sort((a, b) => b.departure - a.departure);
  const latest = candidates[0]?.row;
  if (!latest) return {};
  if (latest.blocked !== false || typeof latest.fa_flight_id !== "string"
    || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(latest.fa_flight_id)
    || candidates.some(({ row, departure }) =>
      departure === candidates[0].departure && row.fa_flight_id !== latest.fa_flight_id)) {
    throw new UpstreamError("invalid_upstream_response");
  }
  return { flightId: latest.fa_flight_id };
}

export function createRegistrationTracking(
  environment: NodeJS.ProcessEnv,
  { fetcher = fetch, now = Date.now, key = "" }: { fetcher?: typeof fetch; now?: () => number; key?: string } = {},
) {
  const token = environment.AVIATION_TRACKING_BEARER ?? "";
  const publicReads = environment.AVIATION_TRACKING_PUBLIC_READS === "1";
  const apiDocument = publicReads ? { ...openapi, paths: { [route]: { get: {
    ...openapi.paths[route].get, security: [],
  } } } } : openapi;
  const enabled = environment.AVIATION_TRACKING_ENABLED === "1" && !environment.AVIATION_E2E_RUN_ID;
  const bearer = /^[!-~]{32,4096}$/.test(token) && token !== key ? Buffer.from("Bearer " + token) : null;
  let active = false;
  let attempts: number[] = [];

  return async (request: IncomingMessage, url: URL, send: (status: number, data: unknown) => void) => {
    const match = /^\/api\/registration\/([^/]+)\/position$/.exec(url.pathname);
    if (!match && url.pathname !== schemaPath) return false;
    if (request.method !== "GET") {
      send(405, { error: "method_not_allowed" });
      return true;
    }
    if (!match) {
      send(200, apiDocument);
      return true;
    }
    const registration = match[1].toUpperCase();
    if (url.search || !registrationPattern.test(registration) || !/^[A-Za-z0-9-]+$/.test(match[1])) {
      send(400, { error: "invalid_registration_request" });
      return true;
    }
    const result = (http: number, status: string, reason: string | null, observation: JsonObject | null = null) => {
      send(http, { registration, status, reason, observation, source: "FlightAware AeroAPI", coverage,
        checkedAt: new Date(now()).toISOString() });
      return true;
    };
    if (!enabled || (!publicReads && !bearer) || !/^[!-~]{1,4096}$/.test(key)) {
      return result(503, "unavailable", "access_not_configured");
    }
    const supplied = Buffer.from(request.headers.authorization ?? "");
    if (!publicReads && (!bearer || supplied.length !== bearer.length || !timingSafeEqual(supplied, bearer))) {
      send(401, { error: "tracking_credential_required" });
      return true;
    }
    const end = now();
    attempts = attempts.filter(at => end - at < 60_000);
    if (active || attempts.length >= 3) return result(429, "unavailable", "rate_limited");
    attempts.push(end);
    active = true;
    const signal = AbortSignal.timeout(9000);
    try {
      const blocked = await providerGet(`/aircraft/${registration}/blocked`, key, signal, fetcher);
      if (blocked.blocked === true) return result(503, "unavailable", "restricted");
      if (blocked.blocked !== false) throw new UpstreamError("invalid_upstream_response");

      const start = end - lookbackHours * 3600_000;
      const query = new URLSearchParams({ ident_type: "registration", max_pages: "1",
        start: new Date(start).toISOString().replace(/\.\d{3}Z$/, 'Z'), end: new Date(end).toISOString().replace(/\.\d{3}Z$/, 'Z') });
      const flights = await providerGet(`/flights/${registration}?${query}`, key, signal, fetcher);
      const { flightId, restricted } = reportedFlight(flights, registration, start, end);
      if (restricted) return result(503, "unavailable", "restricted");
      if (!flightId) return result(200, "no_report", "no_flight");

      const data = await providerGet(`/flights/${flightId}/position`, key, signal, fetcher, true);
      const position = data.last_position;
      if (data.blocked === true) return result(503, "unavailable", "restricted");
      if (data.fa_flight_id !== flightId || (position !== null && !object(position))) {
        throw new UpstreamError("invalid_upstream_response");
      }
      if (position === null || position.update_type === "P" || position.update_type === "O" || position.update_type === null) {
        return result(200, "no_report", "no_observed_position");
      }
      const positionSource = typeof position.update_type === "string" ? observationSources.get(position.update_type) : undefined;
      const observed = timestamp(position.timestamp);
      const checked = now();
      // This endpoint documents a null nested ID. The response's top-level ID
      // binds the observation to the exact-registration flight selected above.
      if (!positionSource || (position.fa_flight_id !== null && position.fa_flight_id !== flightId)
        || !(observed >= start && observed <= checked)
        || !pointsWithin(position.latitude, 90) || !pointsWithin(position.longitude, 180)) {
        throw new UpstreamError("invalid_upstream_response");
      }
      const ageSeconds = Math.ceil((checked - observed) / 1000);
      return result(200, "reported", null, {
        observedAt: new Date(observed).toISOString(), ageSeconds,
        freshness: checked - observed <= recentSeconds * 1000 ? "recent" : "last_seen",
        positionSource,
        latitude: position.latitude, longitude: position.longitude,
      });
    } catch (error) {
      if (error instanceof NoPositionReport) return result(200, "no_report", "no_observed_position");
      const reason = error instanceof UpstreamError ? error.reason : "upstream_unavailable";
      return result(reason === "rate_limited" ? 429 : 503, "unavailable", reason);
    } finally {
      active = false;
    }
  };
}
