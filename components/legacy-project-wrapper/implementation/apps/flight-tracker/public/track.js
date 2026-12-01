
import { RegistrationTrackingClient, normalizeTrackingRegistration } from '/track-assets/tracking-sdk.js';
const $ = id => document.getElementById(id);
const map = L.map('map').setView([38, -97], 4);
new ResizeObserver(() => map.invalidateSize({ pan: false })).observe($('map'));
const failedTiles = new Set();
const updateTileStatus = () => { $('map-status').hidden = failedTiles.size === 0; };
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, referrerPolicy: 'strict-origin',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).on('tileerror', ({ tile }) => {
  failedTiles.add(tile); tile.style.visibility = 'hidden'; updateTileStatus();
}).on('tileload', ({ tile }) => {
  failedTiles.delete(tile); updateTileStatus();
}).on('tileunload', ({ tile }) => {
  failedTiles.delete(tile); updateTileStatus();
}).addTo(map);
let marker, generation = 0, controller, observation;
function reset() {
  generation++; controller?.abort(); controller = undefined; observation = undefined;
  if (marker) { map.removeLayer(marker); marker = undefined; }
  $('report').hidden = true; $('search').textContent = 'Find aircraft';
  $('map-caption').textContent = 'Search for a tail number to place its reported position.';
  $('lookup').removeAttribute('aria-busy');
}
function ageLabel(seconds) {
  if (seconds < 60) return seconds + ' seconds ago';
  if (seconds < 3600) return Math.floor(seconds / 60) + ' minutes ago';
  return Math.floor(seconds / 3600) + ' hours ' + Math.floor(seconds % 3600 / 60) + ' minutes ago';
}
function updateAge() {
  if (!observation) return;
  const age = Math.max(observation.ageSeconds, Math.ceil((Date.now() - Date.parse(observation.observedAt)) / 1000));
  const old = age > 120;
  $('age').textContent = ageLabel(age);
  $('freshness').textContent = old ? 'Last seen' : 'Recent report';
  $('freshness').className = old ? 'badge old' : 'badge';
  if (marker) marker.setIcon(L.divIcon({ className: 'aircraft-pin' + (old ? ' old' : ''), html: '✈', iconSize: [40, 40], iconAnchor: [20, 20] }));
}
const reasons = {
  access_not_configured: 'Tracking access is not configured on this server.',
  restricted: 'A position is unavailable for this aircraft.',
  rate_limited: 'Lookup limit reached. Wait a minute before trying again.',
  upstream_unavailable: 'The tracking provider is unavailable. Try again later.',
  invalid_upstream_response: 'The provider returned an unusable position report.',
  no_flight: 'No departed flight was found in the provider search window.',
  no_observed_position: 'No reported position is available for the selected flight.',
};
for (const id of ['registration', 'access']) $(id).addEventListener('input', () => {
  reset(); $('status').textContent = 'Inputs changed. Search to see a report for this tail number.';
});
$('clear').onclick = () => { reset(); $('registration').value = ''; $('access').value = '';
  $('status').textContent = 'Enter a tail number to look up its latest report.'; $('registration').focus(); };
$('lookup').onsubmit = async event => {
  event.preventDefault(); reset();
  const current = generation;
  try {
    const registration = normalizeTrackingRegistration($('registration').value);
    $('registration').value = registration;
    controller = new AbortController();
    $('status').textContent = 'Looking up ' + registration + '…';
    $('lookup').setAttribute('aria-busy', 'true');
    const client = new RegistrationTrackingClient({ baseUrl: location.origin, bearer: $('access').value.trim() || undefined });
    const result = await client.getPosition(registration, { signal: controller.signal });
    if (current !== generation) return;
    if (result.status !== 'reported') {
      $('status').textContent = reasons[result.reason] ?? 'No position is available.';
      $('map-caption').textContent = 'No position to display for ' + registration + '.';
      return;
    }
    observation = result.observation;
    $('tail').textContent = registration;
    $('observed').textContent = new Date(observation.observedAt).toLocaleString() + ' (' + observation.observedAt + ')';
    $('coordinates').textContent = observation.latitude.toFixed(5) + ', ' + observation.longitude.toFixed(5);
    $('source').textContent = result.source + ' · ' + observation.positionSource;
    $('coverage').textContent = result.coverage;
    $('report').hidden = false;
    const label = document.createElement('span'); label.textContent = registration;
    marker = L.marker([observation.latitude, observation.longitude], { icon: L.divIcon({ className: 'aircraft-pin', html: '✈', iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(map).bindTooltip(label, { permanent: true, direction: 'top', offset: [0, -20] });
    updateAge(); map.setView([observation.latitude, observation.longitude], 9);
    $('status').textContent = 'Reported position found. Search again to request an update.';
    $('search').textContent = 'Refresh report';
    $('map-caption').textContent = registration + ' · Reported position; see timestamp and age.';
  } catch (error) {
    if (current !== generation) return;
    $('status').textContent = error instanceof Error && error.name === 'AbortError'
      ? 'Lookup cancelled.' : 'Unable to complete lookup. ' + (error instanceof Error ? error.message : '');
  } finally {
    if (current === generation) { $('lookup').removeAttribute('aria-busy'); controller = undefined; }
  }
};
setInterval(updateAge, 1000);
window.addEventListener('pagehide', () => { reset(); $('access').value = ''; });
