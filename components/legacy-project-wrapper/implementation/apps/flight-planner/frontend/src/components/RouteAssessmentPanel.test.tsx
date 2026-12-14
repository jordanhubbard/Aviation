import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { distanceNM } from '@aviation/shared-sdk/aviation/navigation'
import type { Geometry, LineString, Polygon } from 'geojson'
import type { ReactNode } from 'react'
import AssessmentMap from './AssessmentMap'
import RouteAssessmentPanel from './RouteAssessmentPanel'

const { fitBounds } = vi.hoisted(() => ({ fitBounds: vi.fn() }))
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => (
    <div>Assessment geometry map{children}</div>
  ),
  GeoJSON: ({ data }: { data: Geometry }) => (
    <output data-testid="map-geometry">{JSON.stringify(data)}</output>
  ),
  TileLayer: () => null,
  useMap: () => ({ fitBounds }),
}))
const result = {
  assessed_at_utc: '2026-11-16T15:00:00Z',
  route_geometry: {
    type: 'LineString',
    coordinates: [
      [0, 0],
      [1, 0],
    ],
  },
  geometries: {},
  distance_nm: 60,
  findings: [],
  total_findings: 0,
  findings_truncated: false,
  unassessed: [],
  unassessed_count: 0,
  terrain: [],
  terrain_source: null,
  sources: [
    {
      name: 'tfr',
      status: 'unavailable',
      error: 'Source unavailable',
      truncated: false,
      missing_geometry_ids: [],
      sources: [],
    },
  ],
  coverage_gaps: ['NOTAM coverage pending'],
  geometry_method: {
    route_max_spacing_nm: 1,
    terrain_max_spacing_nm: 3,
    corridor: 'Estimated corridor',
  },
  limitations: 'Reference planning only',
}
afterEach(() => {
  cleanup()
  fitBounds.mockClear()
  window.history.replaceState({}, '', '/')
  vi.unstubAllGlobals()
})
function fill() {
  for (const [label, value] of [
    ['Latitude 1', '0'],
    ['Longitude 1', '0'],
    ['Latitude 2', '0'],
    ['Longitude 2', '1'],
    ['Arrival UTC 1', '2026-11-16T10:00:00Z'],
    ['Arrival UTC 2', '2026-11-16T11:00:00Z'],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
it('rejects an incomplete profile before network access', async () => {
  vi.stubGlobal('fetch', vi.fn())
  render(<RouteAssessmentPanel />)
  fireEvent.click(screen.getByRole('button', { name: 'Assess route profile' }))
  expect(await screen.findByText(/Complete every route coordinate/)).toBeTruthy()
  expect(fetch).not.toHaveBeenCalled()
})
it('sends explicit times and altitudes and shows partial-source coverage', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => result })),
  )
  render(<RouteAssessmentPanel />)
  fill()
  fireEvent.click(screen.getByRole('button', { name: 'Assess route profile' }))
  await screen.findByText('Assessment geometry map')
  expect(screen.getByText('NOTAM coverage pending')).toBeTruthy()
  expect(screen.getByText('tfr: unavailable')).toBeTruthy()
  const call = vi.mocked(fetch).mock.calls[0]
  expect(call[0]).toBe('/api/route-assessment')
  const request = JSON.parse(String(call[1]?.body))
  expect(request.waypoints[1].at).toBe('2026-11-16T11:00:00Z')
  expect(request.waypoints[0].altitude_ft_msl).toBe(4500)
})
it('discards a late result after the route has changed', async () => {
  let resolve!: (value: unknown) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    ),
  )
  render(<RouteAssessmentPanel />)
  fill()
  fireEvent.click(screen.getByRole('button', { name: 'Assess route profile' }))
  await screen.findByRole('status')
  fireEvent.change(screen.getByLabelText('Latitude 2'), { target: { value: '1' } })
  resolve({ ok: true, json: async () => result })
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  expect(screen.queryByText('Assessment geometry map')).toBeNull()
})

it('retains every handed-off airport and prepares reviewed times without automatic assessment', async () => {
  window.history.replaceState({}, '', '/route-assessment?airports=KOAK%20KSFO%20KSJC')
  const airports = {
    KOAK: { latitude: 37.72, longitude: -122.22 },
    KSFO: { latitude: 37.62, longitude: -122.38 },
    KSJC: { latitude: 37.36, longitude: -121.93 },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => ({
      ok: true,
      json: async () => airports[String(url).split('/').at(-1) as keyof typeof airports],
    })),
  )
  render(<RouteAssessmentPanel />)
  expect(screen.getByLabelText('Route airports (in order)')).toHaveProperty(
    'value',
    'KOAK KSFO KSJC',
  )
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Departure UTC'), {
    target: { value: '2026-11-16T10:00:00Z' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Use airport route' }))
  await waitFor(() => expect(screen.getByLabelText('Latitude 3')).toHaveProperty('value', '37.36'))
  expect(vi.mocked(fetch).mock.calls.map((call) => call[0])).toEqual([
    '/api/airports/KOAK',
    '/api/airports/KSFO',
    '/api/airports/KSJC',
  ])
  const times = [1, 2, 3].map((i) =>
    Date.parse((screen.getByLabelText(`Arrival UTC ${i}`) as HTMLInputElement).value),
  )
  expect(times[0]).toBe(Date.parse('2026-11-16T10:00:00Z'))
  expect(times[0]).toBeLessThan(times[1])
  expect(times[1]).toBeLessThan(times[2])
  expect(screen.queryByText('Assessment geometry map')).toBeNull()
})
it('ignores malformed route handoffs without fetching', () => {
  window.history.replaceState({}, '', '/route-assessment?airports=KOAK%20https://evil.example')
  vi.stubGlobal('fetch', vi.fn())
  render(<RouteAssessmentPanel />)
  expect(screen.getByLabelText('Route airports (in order)')).toHaveProperty('value', 'KSAT KAUS')
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  { longitudes: [0, 75, 150, -150], displayed: [0, 75, 150, 210] },
  { longitudes: [0, -75, -150, 150], displayed: [0, -75, -150, -210] },
  { longitudes: [179, -179], displayed: [179, 181] },
])(
  'keeps the route and late hazard in the same longitude copy at $longitudes',
  ({ longitudes, displayed }) => {
    const latitude = 86.5
    const route: LineString = {
      type: 'LineString',
      coordinates: longitudes.map((longitude) => [longitude, latitude]),
    }
    const entryLongitude = longitudes.at(-1)!
    const encounterDistance = longitudes
      .slice(1)
      .reduce(
        (total, longitude, index) =>
          total + distanceNM(latitude, longitudes[index], latitude, longitude),
        0,
      )
    const outer = [
      [entryLongitude - 0.5, 86],
      [entryLongitude + 0.5, 86],
      [entryLongitude + 0.5, 87],
      [entryLongitude - 0.5, 86],
    ]
    const hole = [
      [entryLongitude, 86.2],
      [entryLongitude + 0.2, 86.3],
      [entryLongitude + 0.2, 86.2],
      [entryLongitude, 86.2],
    ]
    const geometry: Polygon = { type: 'Polygon', coordinates: [outer, hole] }
    const finding = {
      id: 'same-hazard',
      geometry,
      entry: { lon: entryLongitude, along_route_nm: encounterDistance },
    }
    const original = JSON.stringify({ route, geometry })

    render(<AssessmentMap route={route} findings={[finding, finding]} />)

    const shapes = screen
      .getAllByTestId('map-geometry')
      .map((node) => JSON.parse(node.textContent ?? ''))
    expect(shapes).toHaveLength(2)
    const shift = displayed.at(-1)! - entryLongitude
    expect(shapes[0].type).toBe('Polygon')
    expect(shapes[0].coordinates).toHaveLength(2)
    for (const [index, ring] of [outer, hole].entries()) {
      const renderedRing = shapes[0].coordinates[index]
      expect(renderedRing).toHaveLength(ring.length)
      for (const [point, [lon, lat]] of ring.entries()) {
        expect(renderedRing[point][0]).toBeCloseTo(lon + shift, 9)
        expect(renderedRing[point][1]).toBe(lat)
      }
      expect(renderedRing.at(-1)).toEqual(renderedRing[0])
    }
    expect(shapes[1]).toEqual({
      type: 'LineString',
      coordinates: displayed.map((longitude) => [longitude, latitude]),
    })
    expect(fitBounds).toHaveBeenLastCalledWith(
      displayed.map((longitude) => [latitude, longitude]),
      { padding: [20, 20] },
    )
    expect(JSON.stringify({ route, geometry })).toBe(original)
  },
)

it('draws repeated encounters in different copies of the same world', () => {
  const latitude = 86.5
  const route: LineString = {
    type: 'LineString',
    coordinates: [0, 120, -120, 0].map((longitude) => [longitude, latitude]),
  }
  const geometry: Geometry = { type: 'Point', coordinates: [0, latitude] }
  const start = { id: 'repeated', geometry, entry: { lon: 0, along_route_nm: 0 } }
  const end = {
    ...start,
    entry: { lon: 0, along_route_nm: 3 * distanceNM(latitude, 0, latitude, 120) },
  }

  render(<AssessmentMap route={route} findings={[start, end]} />)

  const shapes = screen
    .getAllByTestId('map-geometry')
    .map((node) => JSON.parse(node.textContent ?? ''))
  expect(shapes).toEqual([
    geometry,
    { ...geometry, coordinates: [360, latitude] },
    { type: 'LineString', coordinates: [0, 120, 240, 360].map((lon) => [lon, latitude]) },
  ])
})

it('draws one hazard when two encounters straddle the date line in the same copy', () => {
  const latitude = 86.5
  const route: LineString = {
    type: 'LineString',
    coordinates: [
      [179.9, latitude],
      [-179.9, latitude],
    ],
  }
  const geometry: Geometry = { type: 'Point', coordinates: [180, latitude] }
  const start = { id: 'same-hazard', geometry, entry: { lon: 179.9, along_route_nm: 0 } }
  const end = {
    ...start,
    entry: {
      lon: -179.9,
      along_route_nm: distanceNM(latitude, 179.9, latitude, -179.9),
    },
  }

  render(<AssessmentMap route={route} findings={[start, end]} />)

  const shapes = screen.getAllByTestId('map-geometry')
  expect(shapes).toHaveLength(2)
  expect(JSON.parse(shapes[0].textContent ?? '')).toEqual(geometry)
})
