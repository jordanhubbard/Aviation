/**
 * Weather Services for Aviation
 * 
 * Comprehensive weather data services for flight planning.
 * Supports multiple weather APIs with caching and error handling.
 * 
 * @module @aviation/shared-sdk/aviation/weather
 * 
 * @example
 * ```typescript
 * import { fetchMetarRaw, parseMetar, flightCategory } from '@aviation/shared-sdk';
 * 
 * // Fetch and parse METAR
 * const raw = await fetchMetarRaw('KSFO');
 * const parsed = parseMetar(raw);
 * 
 * // Determine flight category
 * const category = flightCategory(parsed.visibility_sm, parsed.ceiling_ft);
 * console.log(`KSFO: ${category}`);
 * ```
 */

// Cache
export { WeatherCache, weatherCache } from './cache.js';
export { AWC_ORIGIN, AWC_DATA_URL, AWCJSONError, fetchAWCJSONReports, type AWCJSONTransport } from './awc.js';
export type { JSONWeatherTransport } from './types.js';

// METAR
export {
  fetchMetarRaw,
  fetchMetarRaws,
  parseMetar,
  interpretMetarCategory,
  type MetarCategoryObservation,
  type MetarData,
} from './metar.js';

// OpenWeatherMap
export {
  getCurrentWeather as getOpenWeatherMapCurrent,
  toWeatherData,
  OpenWeatherMapError,
  type OpenWeatherMapResponse,
  type WeatherData,
} from './openweathermap.js';

// Open-Meteo
export {
  getCurrentWeather as getOpenMeteoCurrent,
  getDailyForecast,
  getHourlyForecast,
  samplePointsAlongRoute,
  OpenMeteoError,
  OPEN_METEO_FORECAST_URL,
  OpenMeteoPressureError,
  planPressureLevelForecast,
  getPressureLevelForecast,
  type PressureLevelForecastPlan,
  type CurrentWeather,
  type DailyForecast,
  type HourlyForecast,
} from './open-meteo.js';

// Flight Category
export {
  flightCategory,
  recommendationForCategory,
  warningsForConditions,
  colorForCategory,
  metersToSM,
  estimateCeilingFromCloudCover,
  estimateCeilingFtFromCloudcover,
  scoreHour,
  bestDepartureWindows,
  DEFAULT_THRESHOLDS,
  type FlightCategory,
  type FlightCategoryThresholds,
  type DepartureWindow,
  type HourlyData,
} from './flight-category.js';

export { AWC_STATION_CATALOG_URL, AWCStationCatalogError, interpretAWCStationCatalog, fetchAWCStationCatalog, type AWCStationCatalog } from './station-catalog.js';
