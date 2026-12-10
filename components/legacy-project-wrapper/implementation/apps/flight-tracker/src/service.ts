import { isValidCoordinate } from '@aviation/shared-sdk/aviation/navigation';
import { OpenSkyAuth } from './opensky-auth';
import {
  BackgroundService,
  ServiceConfig,
  FlightCategory,
  fetchMetarRaw,
  parseMetar,
  flightCategory,
  recommendationForCategory,
  warningsForConditions,
} from '@aviation/shared-sdk';
import { createSecretLoader } from '@aviation/keystore';
import { parseE2ERunId, tagTestData } from '@aviation/shared-sdk/e2e';

const MAX_TIMER_MS = 2147483647;
export function configuredDemoMode(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.FLIGHT_TRACK_DEMO;
  if (value === undefined || value === '0') return false;
  if (value === '1') return true;
  throw new Error('Invalid Flight Tracker demo configuration');
}
function numericSetting(name: string, fallback: number, minimum: number, maximum = MAX_TIMER_MS): number {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if ((raw !== undefined && !/^\d+$/.test(raw.trim()))
    || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error('Invalid Flight Tracker numeric configuration: ' + name);
  }
  return value;
}
function optionalFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function providerLabel(value: unknown, maximum: number, fallback: string): string {
  if (typeof value !== 'string' || value.length > maximum
    || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value)) return fallback;
  return value.trim() || fallback;
}

interface TestSource { is_test_data?: true; test_run_id?: string }
function sourceTagged<T extends object>(source: TestSource, record: T): T {
  return source.is_test_data === true ? tagTestData(parseE2ERunId(source.test_run_id), record) : record;
}

/**
 * Flight information with weather data
 */
interface FlightInfo {
  source?: 'demo';
  callsign: string;
  origin: string;
  destination: string;
  altitude?: number;
  speed?: number;
  latitude?: number;
  longitude?: number;
}

interface FlightBounds {
  lamin: number;
  lomin: number;
  lamax: number;
  lomax: number;
}

export interface FeedReceipt {
  status: 'unknown' | 'available' | 'unavailable' | 'throttled';
  receivedAt: string | null;
}

export interface FlightState extends TestSource {
  icao24: string;
  callsign: string;
  originCountry: string;
  longitude: number;
  latitude: number;
  baroAltitude: number | null;
  velocity: number | null;
  heading: number | null;
  onGround: boolean;
  lastContact: number | null;
  geoAltitude: number | null;
  verticalRate: number | null;
}

interface FlightTrackPoint extends TestSource {
  latitude: number;
  longitude: number;
  altitude: number | null;
  velocity: number | null;
  heading: number | null;
  timestamp: string;
}

interface TrackedAircraft extends TestSource {
  icao24: string;
  callsign: string;
  originCountry: string;
  onGround: boolean;
  lastContact: number | null;
  position: FlightTrackPoint | null;
  history: FlightTrackPoint[];
  isActive: boolean;
  lastUpdate: string;
}

/**
 * Airport weather conditions
 */
interface AirportConditions {
  icao: string;
  metar: string | null;
  category: FlightCategory;
  recommendation: string;
  warnings: string[];
  lastUpdated: Date;
}

/**
 * Flight Tracker Service
 * 
 * This service monitors real-time flight data and weather conditions
 * using the shared aviation SDK. It demonstrates integration of:
 * - METAR fetching and parsing
 * - Flight category determination
 * - Weather recommendations
 * - Background service patterns
 */
import { G1000Plugin } from './plugin-interface';

export class FlightTrackerService extends BackgroundService {
  private plugins = new Map<string, G1000Plugin>();
  private pluginOwners: G1000Plugin[] = [];
  private pluginCleanupFailed = false;

  public registerPlugin(plugin: G1000Plugin): void {
    if (this.getStatus().status !== 'stopped' || this.pluginOwners.length) {
      throw new Error('Flight Tracker plugin registration requires a clean stopped service');
    }
    let id: string;
    try {
      if (!plugin || typeof plugin !== 'object') throw new Error();
      id = plugin.id;
      if (typeof id !== 'string' || !id.trim() || id.length > 128
        || typeof plugin.initialize !== 'function' || typeof plugin.destroy !== 'function'
        || this.plugins.has(id) || Array.from(this.plugins.values()).includes(plugin)) throw new Error();
    } catch { throw new Error('Invalid Flight Tracker plugin registration'); }
    this.plugins.set(id, plugin);
  }

  public getPluginStatus() {
    return { registered: this.plugins.size, owned: this.pluginOwners.length,
      cleanupFailed: this.pluginCleanupFailed };
  }

  public override reset(): void {
    if (this.getStatus().status === 'failed' && this.pluginOwners.length) {
      throw new Error('Flight Tracker plugin cleanup remains unresolved');
    }
    super.reset();
  }

  private async initializePlugins(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      // Even a rejected initializer may have allocated resources.
      this.pluginOwners.push(plugin);
      await plugin.initialize({ service: this });
    }
  }

  private async destroyPlugins(): Promise<void> {
    for (let index = this.pluginOwners.length - 1; index >= 0; index--) {
      try {
        await this.pluginOwners[index].destroy();
        this.pluginOwners.splice(index, 1);
      } catch { this.pluginCleanupFailed = true; }
    }
    if (this.pluginOwners.length) throw new Error('Flight Tracker plugin cleanup failed');
    this.pluginCleanupFailed = false;
  }
  private secrets = createSecretLoader('flight-tracker');
  private openSkyAuth = new OpenSkyAuth(name => this.secrets.get(name) ?? process.env[name]);
  private intervalId?: NodeJS.Timeout;
  private liveIntervalId?: NodeJS.Timeout;
  private airportCache: Map<string, AirportConditions> = new Map();
  private trackedFlights: Map<string, FlightInfo> = new Map();
  private liveFlights: Map<string, FlightState> = new Map();
  private trackedAircraft: Map<string, TrackedAircraft> = new Map();
  private lastLiveFetch = 0;
  private observationEpoch = {};
  private timerLifetime = {};
  private liveFetch: { controller: AbortController } | undefined;
  private feedStatus: FeedReceipt['status'] = 'unknown';
  private feedReceivedAt: string | null = null;
  private readonly maxTrackPoints = numericSetting('FLIGHT_TRACK_MAX_POINTS', 60, 1, 10000);
  private readonly livePollMs = numericSetting('FLIGHT_LIVE_POLL_MS', 10000, 1);
  private readonly liveMinFetchMs = numericSetting('FLIGHT_LIVE_MIN_FETCH_MS', 9000, 0);
  private liveThrottleUntil = 0;
  private liveThrottleMonotonicUntil = 0;
  private readonly liveBaseBackoffMs = numericSetting('FLIGHT_LIVE_BACKOFF_MS', 15000, 1);
  private readonly liveMaxBackoffMs = numericSetting('FLIGHT_LIVE_MAX_BACKOFF_MS', 120000, 1);
  private liveBackoffMs = this.liveBaseBackoffMs;
  private readonly demoMode = configuredDemoMode(process.env);

  constructor(config: ServiceConfig) {
    super(config);
    if (this.liveMaxBackoffMs < this.liveBaseBackoffMs) throw new Error('Invalid Flight Tracker backoff bounds');
  }

  protected async onStart(): Promise<void> {
    // Retain quarantine even if a caller bypasses the public reset override.
    // Refuse before the rollback catch so unresolved cleanup is not replayed.
    if (this.pluginOwners.length) throw new Error('Flight Tracker plugin cleanup remains unresolved');
    const lifetime = this.timerLifetime = {};
    this.observationEpoch = {};
    this.liveFetch?.controller.abort();
    this.openSkyAuth.reset();
    this.liveFetch = undefined;
    try {
      await this.initializePlugins();
      // Samples are explicit and separate from the provider snapshot/aircraft store.
      if (this.demoMode) this.addDemoFlights();

      // Start polling only after every plugin initializer settles successfully.
      this.intervalId = setInterval(() => {
        if (lifetime === this.timerLifetime) void this.pollFlightData();
      }, 120000); // Poll every 2 minutes

      this.liveIntervalId = setInterval(() => {
        if (lifetime === this.timerLifetime) void this.pollLiveFlights();
      }, this.livePollMs);

      console.log('✈️  Flight Tracker Service is now monitoring flights...');

      await this.pollFlightData();
      if (lifetime === this.timerLifetime) await this.pollLiveFlights();
    } catch {
      this.stopPolling();
      await this.destroyPlugins();
      throw new Error('Flight Tracker startup failed');
    }
  }

  private stopPolling(): void {
    this.timerLifetime = {};
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }
    if (this.liveIntervalId) {
      clearInterval(this.liveIntervalId);
      this.liveIntervalId = undefined;
    }
    this.clearTracking();
  }

  protected async onStop(): Promise<void> {
    this.stopPolling();
    await this.destroyPlugins();
    console.log('✈️  Flight Tracker Service stopped monitoring flights.');
  }

  /**
   * Add demo flights for testing weather integration
   */
  private addDemoFlights(): void {
    this.trackedFlights.set('UAL123', {
      source: 'demo',
      callsign: 'UAL123',
      origin: 'KSFO',
      destination: 'KJFK',
      altitude: 35000,
      speed: 450,
    });

    this.trackedFlights.set('DAL456', {
      source: 'demo',
      callsign: 'DAL456',
      origin: 'KATL',
      destination: 'KLAX',
      altitude: 38000,
      speed: 480,
    });

    console.log('[DEMO] Added two synthetic weather-route samples');
  }

  /**
   * Poll flight data and update weather conditions
   */
  private async pollFlightData(): Promise<void> {
    const epoch = this.observationEpoch;
    const timestamp = new Date().toISOString();
    console.log(`\n[${timestamp}] 🔄 Polling flight data...`);

    // Collect unique airports from tracked flights
    const airports = new Set<string>();
    for (const flight of this.trackedFlights.values()) {
      airports.add(flight.origin);
      airports.add(flight.destination);
    }

    // Fetch weather for all airports
    await this.updateAirportWeather(Array.from(airports));

    // Log flight status with weather
    if (epoch === this.observationEpoch) this.logFlightStatus();
  }

  private async pollLiveFlights(): Promise<void> {
    const epoch = this.observationEpoch;
    const admitted = await this.refreshLiveFlights();
    if (epoch === this.observationEpoch && admitted) this.updateTrackedAircraft();
  }

  private async refreshLiveFlights(): Promise<boolean> {
    const now = Date.now();
    if ((this.liveThrottleUntil && now < this.liveThrottleUntil)
      || performance.now() < this.liveThrottleMonotonicUntil || this.liveFetch || now - this.lastLiveFetch < this.liveMinFetchMs) return false;
    const epoch = this.observationEpoch;
    const operation = this.liveFetch = { controller: new AbortController() };
    try {
      const states = await this.fetchOpenSkyStates(undefined, epoch, operation.controller.signal);
      if (epoch !== this.observationEpoch || states === null) return false;
      this.replaceLiveFlights(states);
      this.lastLiveFetch = Date.now();
      this.feedReceivedAt = new Date(this.lastLiveFetch).toISOString();
      this.feedStatus = 'available';
      return true;
    } catch (error) {
      if (epoch === this.observationEpoch) {
        this.feedStatus = 'unavailable';
        console.warn('⚠️  Unable to refresh live flights:', error);
      }
      return false;
    } finally {
      if (this.liveFetch === operation) this.liveFetch = undefined;
    }
  }

  private async fetchOpenSkyStates(bounds?: FlightBounds, epoch = this.observationEpoch, signal?: AbortSignal): Promise<FlightState[] | null> {
    const url = new URL('https://opensky-network.org/api/states/all');
    if (bounds) {
      url.searchParams.set('lamin', bounds.lamin.toString());
      url.searchParams.set('lomin', bounds.lomin.toString());
      url.searchParams.set('lamax', bounds.lamax.toString());
      url.searchParams.set('lomax', bounds.lomax.toString());
    }

    let headers = await this.openSkyAuth.headers(signal);
    if (epoch !== this.observationEpoch || signal?.aborted) return null;
    let response = await fetch(url.toString(), { headers, signal, redirect: 'error' });
    if (epoch !== this.observationEpoch || signal?.aborted) return null;
    if (response.status === 401 && headers.Authorization) {
      this.openSkyAuth.reset();
      void response.body?.cancel().catch(() => {});
      headers = await this.openSkyAuth.headers(signal);
      if (epoch !== this.observationEpoch || signal?.aborted) return null;
      response = await fetch(url.toString(), { headers, signal, redirect: 'error' });
      if (epoch !== this.observationEpoch || signal?.aborted) return null;
    }
    if (response.status === 429) {
      const providerWait = this.parseRetryAfterMs(response.headers.get('x-rate-limit-retry-after-seconds'), false);
      const standardWait = this.parseRetryAfterMs(response.headers.get('retry-after'));
      const backoffMs = Math.max(this.liveBackoffMs, providerWait ?? 0, standardWait ?? 0);
      this.liveThrottleUntil = Date.now() + backoffMs;
      this.liveThrottleMonotonicUntil = performance.now() + backoffMs;
      this.liveBackoffMs = Math.min(this.liveBackoffMs * 2, this.liveMaxBackoffMs);
      console.warn(`⚠️  OpenSky rate limited. Backing off for ${Math.round(backoffMs / 1000)}s.`);
      this.feedStatus = 'throttled';
      return null;
    }
    if (!response.ok) {
      if (response.status === 401) this.openSkyAuth.reset();
      throw new Error(`OpenSky error: ${response.status}`);
    }
    const payload: unknown = await response.json();
    if (epoch !== this.observationEpoch) return null;
    if (payload === null || typeof payload !== 'object' || !('states' in payload)
      || (payload.states !== null && !Array.isArray(payload.states))) {
      this.feedStatus = 'unavailable';
      return null;
    }
    this.liveBackoffMs = this.liveBaseBackoffMs;
    return (payload.states ?? [])
      .map((state) => this.mapOpenSkyState(state))
      .filter((state): state is FlightState => Boolean(state));
  }

  private parseRetryAfterMs(value: string | null, allowDate = true): number | null {
    const text = value?.trim();
    if (!text) return null;
    const seconds = Number(text);
    if (!Number.isNaN(seconds)) {
      if (!/^\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(seconds)) return null;
      const delay = Math.ceil(seconds * 1000);
      return Number.isSafeInteger(delay) && delay <= Number.MAX_SAFE_INTEGER - Date.now() ? delay : null;
    }
    if (!allowDate) return null;
    const dateMs = Date.parse(text);
    return Number.isFinite(dateMs) ? Math.max(dateMs - Date.now(), 0) : null;
  }

  private mapOpenSkyState(state: unknown): FlightState | null {
    if (!Array.isArray(state) || state.length < 11) {
      return null;
    }
    const rawIdentity = state[0];
    if (typeof rawIdentity !== 'string' || rawIdentity.length > 64
      || !/^[0-9a-f]{6}$/i.test(rawIdentity.trim()) || typeof state[8] !== 'boolean') {
      return null;
    }
    const longitude = typeof state[5] === 'number' ? state[5] : null;
    const latitude = typeof state[6] === 'number' ? state[6] : null;
    if (longitude === null || latitude === null || !isValidCoordinate(latitude, longitude)) {
      return null;
    }
    const icao24 = rawIdentity.trim().toLowerCase();
    const callsign = providerLabel(state[1], 64, '');
    const originCountry = providerLabel(state[2], 128, 'Unknown');
    return {
      icao24,
      callsign,
      originCountry,
      longitude,
      latitude,
      baroAltitude: optionalFiniteNumber(state[7]),
      onGround: state[8],
      velocity: optionalFiniteNumber(state[9]),
      heading: optionalFiniteNumber(state[10]),
      verticalRate: optionalFiniteNumber(state[11]),
      lastContact: optionalFiniteNumber(state[4]),
      geoAltitude: optionalFiniteNumber(state[13]),
    };
  }

  private updateTrackedAircraft(): void {
    if (this.trackedAircraft.size === 0) {
      return;
    }
    const now = new Date().toISOString();
    for (const [icao24, tracked] of this.trackedAircraft.entries()) {
      const state = this.liveFlights.get(icao24);
      if (!state) {
        this.trackedAircraft.set(icao24, { ...tracked, isActive: false, lastUpdate: now });
        continue;
      }
      const point: FlightTrackPoint = sourceTagged(state, {
        latitude: state.latitude,
        longitude: state.longitude,
        altitude: state.geoAltitude ?? state.baroAltitude,
        velocity: state.velocity,
        heading: state.heading,
        timestamp: now,
      });
      const history = [...tracked.history, point].slice(-this.maxTrackPoints);
      this.trackedAircraft.set(icao24, {
        ...tracked,
        callsign: state.callsign,
        originCountry: state.originCountry,
        onGround: state.onGround,
        lastContact: state.lastContact,
        position: point,
        history,
        isActive: true,
        lastUpdate: now,
      });
    }
  }

  /**
   * Update weather conditions for multiple airports
   */
  private async updateAirportWeather(icaoCodes: string[]): Promise<void> {
    const epoch = this.observationEpoch;
    console.log(`🌤️  Fetching weather for ${icaoCodes.length} airports...`);

    for (const icao of icaoCodes) {
      if (epoch !== this.observationEpoch) return;
      try {
        // Fetch METAR
        const metar = await fetchMetarRaw(icao);
        if (epoch !== this.observationEpoch) return;
        
        if (!metar) {
          console.log(`   ⚠️  No METAR available for ${icao}`);
          continue;
        }

        // Parse METAR
        const parsed = parseMetar(metar);

        // Determine flight category
        const category = flightCategory(
          parsed.visibility_sm ?? null,
          parsed.ceiling_ft ?? null
        );

        // Get recommendation and warnings
        const recommendation = recommendationForCategory(category);
        const warnings = warningsForConditions(
          parsed.visibility_sm ?? null,
          parsed.ceiling_ft ?? null,
          parsed.wind_speed_kt ?? null
        );

        // Cache the conditions
        this.airportCache.set(icao, {
          icao,
          metar,
          category,
          recommendation,
          warnings,
          lastUpdated: new Date(),
        });

        // Log weather update
        const categoryEmoji = this.getCategoryEmoji(category);
        console.log(`   ${categoryEmoji} ${icao}: ${category} - ${parsed.temperature_f}°F, ${parsed.wind_speed_kt}kt`);
        
        if (warnings.length > 0) {
          console.log(`      ⚠️  ${warnings.join(', ')}`);
        }
      } catch (error) {
        if (epoch !== this.observationEpoch) return;
        console.error(`   ❌ Failed to fetch weather for ${icao}:`, error);
      }
    }
  }

  /**
   * Log status of tracked flights with weather
   */
  private logFlightStatus(): void {
    console.log('\n📡 Tracked Flights:');
    console.log('─'.repeat(80));

    for (const flight of this.trackedFlights.values()) {
      const origin = this.airportCache.get(flight.origin);
      const dest = this.airportCache.get(flight.destination);

      console.log(`\n✈️  ${flight.source === 'demo' ? '[DEMO] ' : ''}${flight.callsign}: ${flight.origin} → ${flight.destination}`);
      
      if (flight.altitude && flight.speed) {
        console.log(`   Altitude: ${flight.altitude}ft, Speed: ${flight.speed}kts`);
      }

      if (origin) {
        const originEmoji = this.getCategoryEmoji(origin.category);
        console.log(`   ${originEmoji} Origin (${origin.icao}): ${origin.category}`);
        console.log(`      ${origin.recommendation}`);
      }

      if (dest) {
        const destEmoji = this.getCategoryEmoji(dest.category);
        console.log(`   ${destEmoji} Destination (${dest.icao}): ${dest.category}`);
        console.log(`      ${dest.recommendation}`);
      }
    }

    console.log('─'.repeat(80));
  }

  /**
   * Get emoji for flight category
   */
  private getCategoryEmoji(category: FlightCategory): string {
    switch (category) {
      case 'VFR':
        return '🟢';
      case 'MVFR':
        return '🔵';
      case 'IFR':
        return '🔴';
      case 'LIFR':
        return '🟣';
      case 'UNKNOWN':
        return '⚪';
    }
  }

  /**
   * Get current airport conditions
   */
  public getAirportConditions(icao: string): AirportConditions | undefined {
    return this.airportCache.get(icao);
  }

  /**
   * Get all tracked flights
   */
  public getTrackedFlights(): FlightInfo[] {
    return Array.from(this.trackedFlights.values());
  }

  public getLiveFlights(bounds?: FlightBounds): FlightState[] {
    const flights = Array.from(this.liveFlights.values());
    if (!bounds) {
      return flights;
    }
    return flights.filter(
      (flight) =>
        flight.latitude >= bounds.lamin &&
        flight.latitude <= bounds.lamax &&
        flight.longitude >= bounds.lomin &&
        flight.longitude <= bounds.lomax
    );
  }

  /** Admit a feed snapshot through the same state path used by live polling. */
  public replaceLiveFlights(states: FlightState[]): void {
    this.liveFlights = new Map(states.map(state => [state.icao24, state]));
    this.feedStatus = 'unknown';
    this.feedReceivedAt = null;
  }

  /** Clear transient feed, track and weather state without filesystem access. */
  public clearTracking(): void {
    this.observationEpoch = {};
    this.liveFetch?.controller.abort();
    this.openSkyAuth.reset();
    this.liveFetch = undefined;
    this.feedStatus = 'unknown';
    this.feedReceivedAt = null;
    this.liveThrottleUntil = 0;
    this.liveThrottleMonotonicUntil = 0;
    this.liveBackoffMs = this.liveBaseBackoffMs;
    this.airportCache.clear(); this.trackedFlights.clear();
    this.liveFlights.clear(); this.trackedAircraft.clear();
    this.lastLiveFetch = 0;
  }

  /** Snapshot receipt is transport evidence, not aircraft observation freshness. */
  public getLiveFeedStatus(): FeedReceipt {
    return { status: this.feedStatus, receivedAt: this.feedReceivedAt };
  }

  public getTrackedAircraft(): TrackedAircraft[] {
    return Array.from(this.trackedAircraft.values());
  }

  public trackAircraft(icao24: string): boolean {
    const normalized = icao24.trim().toLowerCase();
    if (this.trackedAircraft.has(normalized)) {
      return true;
    }
    const state = this.liveFlights.get(normalized);
    if (!state) {
      return false;
    }
    const now = new Date().toISOString();
    const point: FlightTrackPoint = sourceTagged(state, {
      latitude: state.latitude,
      longitude: state.longitude,
      altitude: state.geoAltitude ?? state.baroAltitude,
      velocity: state.velocity,
      heading: state.heading,
      timestamp: now,
    });
    this.trackedAircraft.set(normalized, sourceTagged(state, {
      icao24: normalized,
      callsign: state.callsign,
      originCountry: state.originCountry,
      onGround: state.onGround,
      lastContact: state.lastContact,
      position: point,
      history: [point],
      isActive: true,
      lastUpdate: now,
    }));
    return true;
  }

  public untrackAircraft(icao24: string): void {
    this.trackedAircraft.delete(icao24.trim().toLowerCase());
  }

  /**
   * Add a flight to track
   */
  public addFlight(flight: FlightInfo): void {
    this.trackedFlights.set(flight.callsign, flight);
    console.log(`➕ Added flight ${flight.callsign} to tracking`);
  }

  /**
   * Remove a flight from tracking
   */
  public removeFlight(callsign: string): void {
    this.trackedFlights.delete(callsign);
    console.log(`➖ Removed flight ${callsign} from tracking`);
  }
}
