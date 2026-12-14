import { isValidCoordinate } from '@aviation/shared-sdk/aviation/navigation';
import {
  BackgroundService,
  ServiceConfig,
  FlightCategory,
  fetchMetarRaw,
  parseMetar,
  interpretMetarCategory,
  recommendationForCategory,
  warningsForConditions,
} from '@aviation/shared-sdk';
import { createSecretLoader } from '@aviation/keystore';
import { OpenSkyAuth } from './opensky-auth';
import { parseE2ERunId, tagTestData } from '@aviation/shared-sdk/e2e';

const invalidOpenSkyEnvelope = new Error('Invalid Flight Tracker provider response');

function numericSetting(name: string, fallback: number, minimum: number, maximum = 2_147_483_647): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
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

export function configuredDemoMode(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.FLIGHT_TRACK_DEMO;
  if (value === undefined || value === '0') return false;
  if (value === '1') return true;
  throw new Error('Invalid Flight Tracker demo configuration');
}

interface TestSource { is_test_data?: true; test_run_id?: string }
function sourceTagged<T extends object>(source: TestSource, record: T): T {
  return source.is_test_data === true ? tagTestData(parseE2ERunId(source.test_run_id), record) : record;
}

/**
 * Flight information with weather data
 */
interface FlightInfo {
  callsign: string;
  source?: 'demo';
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
  positionObservedAt?: string | null;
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
  observedAt?: string | null;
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

  private requireStoppedForPluginRegistration(): void {
    if (this.getStatus().status !== 'stopped' || this.pluginOwners.length) {
      throw new Error('Flight Tracker plugin registration requires a clean stopped service');
    }
  }

  public registerPlugin(plugin: G1000Plugin): void {
    this.requireStoppedForPluginRegistration();
    let id: string;
    try {
      if (!plugin || typeof plugin !== 'object') throw new Error();
      id = plugin.id;
      if (typeof id !== 'string' || !id.trim() || id.length > 128
        || typeof plugin.initialize !== 'function' || typeof plugin.destroy !== 'function'
        || this.plugins.has(id) || Array.from(this.plugins.values()).includes(plugin)) throw new Error();
    } catch { throw new Error('Invalid Flight Tracker plugin registration'); }
    // Plugin property getters can reenter the service while validation is in progress.
    this.requireStoppedForPluginRegistration();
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
  private readonly demoMode = configuredDemoMode(process.env);
  private timerLifetime = {};
  private secrets = createSecretLoader('flight-tracker');
  private readonly openSkyAuth = new OpenSkyAuth(name => this.secrets.resolve(name));
  private feedLifetime = new AbortController();
  private intervalId?: NodeJS.Timeout;
  private liveIntervalId?: NodeJS.Timeout;
  private airportCache: Map<string, AirportConditions> = new Map();
  private trackedFlights: Map<string, FlightInfo> = new Map();
  private liveFlights: Map<string, FlightState> = new Map();
  private trackedAircraft: Map<string, TrackedAircraft> = new Map();
  private liveSnapshotReceipt: { source: 'opensky' | 'local'; receivedAt: string } | null = null;
  private liveSnapshotGeneration = 0;
  private lastLiveFetch = 0;
  private isLiveFetchInProgress = false;
  private readonly pendingPolls = new Set<Promise<void>>();
  private readonly maxTrackPoints = numericSetting('FLIGHT_TRACK_MAX_POINTS', 60, 1, 10000);
  private readonly livePollMs = numericSetting('FLIGHT_LIVE_POLL_MS', 10000, 1);
  private readonly liveMinFetchMs = numericSetting('FLIGHT_LIVE_MIN_FETCH_MS', 9000, 0);
  private liveThrottleMonotonicUntil = 0;
  private readonly liveBaseBackoffMs = numericSetting('FLIGHT_LIVE_BACKOFF_MS', 15000, 1);
  private readonly liveMaxBackoffMs = numericSetting('FLIGHT_LIVE_MAX_BACKOFF_MS', 120000, 1);
  private liveBackoffMs = this.liveBaseBackoffMs;

  constructor(config: ServiceConfig) {
    super(config);
    if (this.liveMaxBackoffMs < this.liveBaseBackoffMs) throw new Error('Invalid Flight Tracker backoff bounds');
  }

  protected async onStart(): Promise<void> {
    // An unresolved owner is quarantined; do not replay its cleanup on restart.
    if (this.pluginOwners.length) throw new Error('Flight Tracker plugin cleanup remains unresolved');
    const lifetime = this.timerLifetime = {};
    try {
      await this.initializePlugins();
      if (this.demoMode) this.addDemoFlights();

      // Start polling for weather data
      this.intervalId = setInterval(() => {
        if (lifetime === this.timerLifetime) void this.observePoll(this.pollFlightData());
      }, 120000); // Poll every 2 minutes

      this.liveIntervalId = setInterval(() => {
        if (lifetime === this.timerLifetime) void this.observePoll(this.pollLiveFlights());
      }, this.livePollMs);

      console.log('✈️  Flight Tracker Service is now monitoring flights...');

      // Do initial poll
      await this.observePoll(this.pollFlightData());
      await this.observePoll(this.pollLiveFlights());
    } catch {
      await this.stopPolling();
      await this.destroyPlugins();
      throw new Error('Flight Tracker startup failed');
    }
  }

  /** Fence timers and settle admitted work before clearing state or plugin owners. */
  private async stopPolling(): Promise<boolean> {
    this.timerLifetime = {};
    this.feedLifetime.abort();
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }
    if (this.liveIntervalId) {
      clearInterval(this.liveIntervalId);
      this.liveIntervalId = undefined;
    }
    const settled = await Promise.allSettled([...this.pendingPolls]);
    this.clearTracking();
    return settled.some(result => result.status === 'rejected');
  }

  protected async onStop(): Promise<void> {
    const pollFailed = await this.stopPolling();
    await this.destroyPlugins();
    if (pollFailed) throw new Error('Flight Tracker poll cleanup failed');
    console.log('✈️  Flight Tracker Service stopped monitoring flights.');
  }

  /** Retain actual admitted work; the caller still observes its original result. */
  private observePoll(pending: Promise<void>): Promise<void> {
    const observed = pending.finally(() => { this.pendingPolls.delete(observed); });
    this.pendingPolls.add(observed);
    return observed;
  }

  /**
   * Add demo flights for testing weather integration
   */
  private addDemoFlights(): void {
    this.trackedFlights.set('UAL123', {
      callsign: 'UAL123',
      source: 'demo',
      origin: 'KSFO',
      destination: 'KJFK',
      altitude: 35000,
      speed: 450,
    });

    this.trackedFlights.set('DAL456', {
      callsign: 'DAL456',
      source: 'demo',
      origin: 'KATL',
      destination: 'KLAX',
      altitude: 38000,
      speed: 480,
    });

    console.log(`[DEMO] Tracking ${this.trackedFlights.size} flights`);
  }

  /**
   * Poll flight data and update weather conditions
   */
  private async pollFlightData(): Promise<void> {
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
    this.logFlightStatus();
  }

  private async pollLiveFlights(): Promise<void> {
    const lifetime = this.feedLifetime.signal;
    const generation = this.liveSnapshotGeneration;
    const admitted = await this.refreshLiveFlights();
    if (admitted && !lifetime.aborted && generation === this.liveSnapshotGeneration) this.updateTrackedAircraft();
  }

  private async refreshLiveFlights(): Promise<boolean> {
    const now = Date.now();
    if (performance.now() < this.liveThrottleMonotonicUntil) {
      return false;
    }
    if (this.isLiveFetchInProgress) {
      return false;
    }
    if (now - this.lastLiveFetch < this.liveMinFetchMs) {
      return false;
    }
    this.isLiveFetchInProgress = true;
    const lifetime = this.feedLifetime.signal;
    const generation = this.liveSnapshotGeneration;
    try {
      const states = await this.fetchOpenSkyStates(undefined, lifetime);
      if (lifetime.aborted || states === null || generation !== this.liveSnapshotGeneration) {
        return false;
      }
      this.admitLiveSnapshot(states, 'opensky');
      this.lastLiveFetch = now;
      return true;
    } catch (error) {
      if (!lifetime.aborted) {
        console.warn(error === invalidOpenSkyEnvelope ? invalidOpenSkyEnvelope.message : 'Unable to refresh live flights.');
      }
      return false;
    } finally {
      this.isLiveFetchInProgress = false;
    }
  }

  private async fetchOpenSkyStates(bounds?: FlightBounds, lifetime = this.feedLifetime.signal): Promise<FlightState[] | null> {
    const url = new URL('https://opensky-network.org/api/states/all');
    if (bounds) {
      url.searchParams.set('lamin', bounds.lamin.toString());
      url.searchParams.set('lomin', bounds.lomin.toString());
      url.searchParams.set('lamax', bounds.lamax.toString());
      url.searchParams.set('lomax', bounds.lomax.toString());
    }

    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(15000)]);
    const read = (headers: Record<string, string>) => {
      if (signal.aborted) throw new Error('OpenSky request unavailable');
      return fetch(url.toString(), { headers, redirect: 'error', signal });
    };
    let headers = await this.openSkyAuth.headers(signal);
    let response = await read(headers);
    if (response.status === 401 && headers.Authorization) {
      void response.body?.cancel().catch(() => {});
      this.openSkyAuth.reset();
      headers = await this.openSkyAuth.headers(signal);
      if (!headers.Authorization) throw new Error('OpenSky OAuth credentials required');
      response = await read(headers);
      if (response.status === 401) this.openSkyAuth.reset();
    }
    if (signal.aborted) {
      void response.body?.cancel().catch(() => {});
      return null;
    }

    if (response.status === 429 || response.status === 503) {
      const retryAfter = this.parseRetryAfterMs(response.headers.get('retry-after'));
      if (response.status === 429 || retryAfter !== null) {
        const providerDelay = response.status === 429
          ? this.parseRetryAfterMs(response.headers.get('x-rate-limit-retry-after-seconds'), false)
          : null;
        const delay = Math.max(this.liveBackoffMs, retryAfter ?? 0, providerDelay ?? 0);
        this.liveThrottleMonotonicUntil = performance.now() + delay;
        this.liveBackoffMs = Math.min(this.liveBackoffMs * 2, this.liveMaxBackoffMs);
        void response.body?.cancel().catch(() => {});
        console.warn('OpenSky requested a polling cooldown.');
        return null;
      }
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error(`OpenSky error: ${response.status}`);
    }
    const payload: unknown = await response.json();
    if (signal.aborted) return null;
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)
      || !('states' in payload) || (payload.states !== null && !Array.isArray(payload.states))) {
      throw invalidOpenSkyEnvelope;
    }
    this.liveBackoffMs = this.liveBaseBackoffMs;
    return (payload.states ?? [])
      .map((state) => this.mapOpenSkyState(state))
      .filter((state): state is FlightState => Boolean(state));
  }

  private parseRetryAfterMs(value: string | null, allowDate = true): number | null {
    const text = value?.trim();
    if (!text) return null;
    if (/^\d+(?:\.\d+)?$/.test(text)) {
      const milliseconds = Math.ceil(Number(text) * 1000);
      return Number.isSafeInteger(milliseconds)
        && milliseconds <= Number.MAX_SAFE_INTEGER - performance.now() ? milliseconds : null;
    }
    if (!allowDate || !/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)/i.test(text)) return null;
    const dateMs = Date.parse(text);
    return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : null;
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
    const positionTime = state[3];
    const positionObservedAt = typeof positionTime === 'number' && Number.isSafeInteger(positionTime)
      && positionTime > 0 && positionTime <= Math.floor(Date.now() / 1000)
      ? new Date(positionTime * 1000).toISOString() : null;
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
      positionObservedAt,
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
        observedAt: state.positionObservedAt ?? null,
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
    console.log(`🌤️  Fetching weather for ${icaoCodes.length} airports...`);

    for (const icao of icaoCodes) {
      try {
        // Fetch METAR
        const metar = await fetchMetarRaw(icao);
        
        if (!metar?.trim()) {
          console.log(`   ⚠️  No METAR available for ${icao}`);
          continue;
        }

        // Parse METAR
        const parsed = parseMetar(metar);

        const { category, visibility_sm, ceiling_ft } = interpretMetarCategory(metar);
        const recommendation = recommendationForCategory(category);
        const warnings = warningsForConditions(visibility_sm, ceiling_ft, parsed.wind_speed_kt ?? null);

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
    this.liveSnapshotGeneration += 1;
    this.admitLiveSnapshot(states.map(state => ({ ...state, positionObservedAt: null })), 'local');
  }

  private admitLiveSnapshot(states: FlightState[], source: 'opensky' | 'local'): void {
    this.liveFlights = new Map(states.map(state => [state.icao24, state]));
    this.liveSnapshotReceipt = { source, receivedAt: new Date().toISOString() };
  }

  public getLiveSnapshotReceipt() {
    return this.liveSnapshotReceipt && { ...this.liveSnapshotReceipt };
  }

  /** Clear transient feed, track and weather state without filesystem access. */
  public clearTracking(): void {
    this.feedLifetime.abort();
    this.feedLifetime = new AbortController();
    this.openSkyAuth.reset();
    this.airportCache.clear(); this.trackedFlights.clear();
    this.liveFlights.clear(); this.trackedAircraft.clear();
    this.liveSnapshotGeneration += 1;
    this.liveSnapshotReceipt = null;
    this.lastLiveFetch = 0;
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
      observedAt: state.positionObservedAt ?? null,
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
