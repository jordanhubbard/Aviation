import { useEffect } from 'react'
import { MapContainer, GeoJSON, TileLayer, useMap } from 'react-leaflet'
import { distanceNM, normalizeLongitude } from '@aviation/shared-sdk/aviation/navigation'
import type { GeoJsonObject, Geometry, LineString } from 'geojson'
import 'leaflet/dist/leaflet.css'

function longitudeInWorld(longitude: number, anchor: number) {
  return anchor + normalizeLongitude(longitude - anchor)
}

// Keep nested source geometry adjacent to its encounter in the displayed world.
function displayed(value: unknown, anchor: number): unknown {
  if (Array.isArray(value)) {
    if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number')
      return [longitudeInWorld(value[0], anchor), ...value.slice(1)]
    return value.map((v) => displayed(v, anchor))
  }
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        k === 'coordinates' || k === 'geometries' ? displayed(v, anchor) : v,
      ]),
    )
  return value
}
function firstGeometryLongitude(geometry: Geometry): number | undefined {
  if (geometry.type === 'GeometryCollection') {
    for (const part of geometry.geometries) {
      const longitude = firstGeometryLongitude(part)
      if (longitude !== undefined) return longitude
    }
    return undefined
  }
  let point: unknown = geometry.coordinates
  while (Array.isArray(point) && Array.isArray(point[0])) point = point[0]
  return Array.isArray(point) && typeof point[0] === 'number' ? point[0] : undefined
}

function continuousLine(route: LineString) {
  const distances: number[] = []
  let distance = 0
  let longitude = route.coordinates[0]?.[0] ?? 0
  const coordinates = route.coordinates.map(([lon, lat, ...extra], index) => {
    if (index > 0) {
      const [previousLon, previousLat] = route.coordinates[index - 1]
      distance += distanceNM(previousLat, previousLon, lat, lon)
    }
    distances.push(distance)
    longitude = longitudeInWorld(lon, longitude)
    return [longitude, lat, ...extra]
  })
  return { coordinates, distances }
}

function encounterLongitude(
  route: ReturnType<typeof continuousLine>,
  entry: { lon: number; along_route_nm: number },
) {
  const { coordinates, distances } = route
  if (!coordinates.length) return entry.lon

  let low = 0
  let high = distances.length - 1
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (distances[mid] < entry.along_route_nm) low = mid + 1
    else high = mid
  }
  const before = Math.max(0, low - 1)
  const interval = distances[low] - distances[before]
  const fraction =
    interval > 0
      ? Math.max(0, Math.min(1, (entry.along_route_nm - distances[before]) / interval))
      : 0
  const anchor = coordinates[before][0] + fraction * (coordinates[low][0] - coordinates[before][0])
  return longitudeInWorld(entry.lon, anchor)
}

function Fit({ route }: { route: Geometry }) {
  const map = useMap()
  useEffect(() => {
    if (route.type === 'LineString' && route.coordinates.length)
      map.fitBounds(
        route.coordinates.map((p) => [p[1], p[0]]),
        { padding: [20, 20] },
      )
  }, [map, route])
  return null
}
export default function AssessmentMap({
  route,
  findings,
}: {
  route: Geometry
  findings: { id: string; geometry: Geometry; entry: { lon: number; along_route_nm: number } }[]
}) {
  const continuous = route.type === 'LineString' ? continuousLine(route) : null
  const line: Geometry = continuous
    ? { type: 'LineString', coordinates: continuous.coordinates }
    : route
  const unique = new Map<string, { geometry: Geometry; anchor: number }>()
  for (const finding of findings) {
    const anchor = continuous ? encounterLongitude(continuous, finding.entry) : finding.entry.lon
    // Key the displayed source copy, independent of which side of the seam was encountered.
    const sourceLongitude = firstGeometryLongitude(finding.geometry) ?? 0
    const world = Math.round((longitudeInWorld(sourceLongitude, anchor) - sourceLongitude) / 360)
    const key = `${finding.id}:${world}`
    if (!unique.has(key)) unique.set(key, { geometry: finding.geometry, anchor })
  }
  return (
    <MapContainer style={{ height: 440, width: '100%', zIndex: 0 }} center={[30, -98]} zoom={7}>
      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {[...unique].map(([key, { geometry, anchor }]) => (
        <GeoJSON
          key={key}
          data={displayed(geometry, anchor) as GeoJsonObject}
          style={{ color: '#b54708', weight: 1.5, fillOpacity: 0.03 }}
        />
      ))}
      <GeoJSON data={line as GeoJsonObject} style={{ color: '#1565c0', weight: 4 }} />
      <Fit route={line} />
    </MapContainer>
  )
}
