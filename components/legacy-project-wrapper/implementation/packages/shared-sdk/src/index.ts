export * from './ai.js';
export * from './service.js';
export * from './github/index.js';

// Caching
export * from './cache/index.js';

// Aviation data services
export * from './aviation/airports/index.js';
export type { Airport, AirportSearchResult } from './aviation/airports/types.js';

// Aviation navigation utilities
export * from './aviation/navigation/index.js';

// Aviation weather services
export * from './aviation/weather/index.js';

// Aviation navigation-data catalogs
export * from './aviation/nav-data/index.js';

// Aviation NOTAM services (FAA NOTAM Search API client)
export * from './aviation/notam.js';
export * from './aviation/notam-reports.js';
// Aviation hazard services (SIGMETs / AIRMETs / TFRs)
export * from './aviation/hazards.js';
// Provider-neutral alert lifecycle semantics
export * from './aviation/alerts.js';
// Provider-neutral service-health report semantics
export * from './aviation/health.js';
// Provider-neutral background-service lifecycle transitions
export * from './aviation/service-lifecycle.js';

// Aviation weight & balance (CG envelope calculations)
export * from './aviation/weight-balance.js';

// Aircraft operating profiles and limitations
export * from './aviation/aircraft.js';
export * from './aviation/aircraft-library.js';

// Portable pilot-logbook duration validation
export * from './aviation/logbook.js';

// Portable flight-dynamics projections
export * from './aviation/flight-dynamics.js';

// AviationWeather.gov client (raw METAR + TAF forecasts)
export {
  AviationWeatherClient,
  type MetarResponse,
  type TafResponse,
  type WeatherClientOptions,
} from './aviation/weather.js';

// Date/Time utilities
export * from './datetime/index.js';

// Integrations
export * as GoogleCalendar from './integrations/google/index.js';

// OpenClaw in-app chat (server-side only; use from aviation-chat proxy or app backends)
export {
  createOpenClawClient,
  type OpenClawClientConfig,
  type SendMessageParams,
  type SendMessageResult,
} from './openclaw/index.js';

export { MetarConsistencyClient, type MetarConsistencyReport, type MetarConsistencyStatus, type MetarConsistencyObservation } from './aviation/metar-consistency.js';

export * from './aviation/tracking.js';
