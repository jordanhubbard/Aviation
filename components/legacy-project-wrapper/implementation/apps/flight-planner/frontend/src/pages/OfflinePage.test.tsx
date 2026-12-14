import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  listPackages,
  openPackage,
  packageBlob,
  type Asset,
  type Manifest,
} from '../offline/packages'
import OfflinePage from './OfflinePage'

vi.mock('../offline/packages', () => ({
  listPackages: vi.fn(),
  openPackage: vi.fn(),
  packageBlob: vi.fn(),
  validateManifest: vi.fn(),
  installPackage: vi.fn(),
  deletePackage: vi.fn(),
}))

const plan = {
  saved_plan_id: 'fixture-plan',
  route: ['KSQL', 'KSFO', 'KPAO'],
  waypoints: [],
  notes: 'Synthetic saved plan notes',
  metadata: { name: 'Saved route fixture' },
}
const airports = [
  { icao: 'KSQL', name: 'Synthetic first airport', latitude: 37.51, longitude: -122.25 },
  { icao: 'KSFO', name: 'Synthetic second airport', latitude: 37.62, longitude: -122.38 },
  { icao: 'KPAO', name: 'Synthetic third airport', latitude: 37.46, longitude: -122.11 },
]
const source = 'Synthetic airport catalog'
const date = '2026-01-01T00:00:00Z'
const id = 'offline_' + '1'.repeat(32)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function reopen(
  route: Manifest['route'],
  references = airports,
  weather: { stations: unknown[] } = { stations: [] },
) {
  const snapshots = {
    route,
    airports: { airports: references, source },
    weather,
  }
  const assets = (Object.keys(snapshots) as (keyof typeof snapshots)[]).map((role, i): Asset => ({
    role,
    id: 'asset_' + i,
    label: role,
    media_type: 'application/json',
    sha256: '1'.repeat(64),
    byte_length: 0,
    inline_text: null,
    url: null,
    retrieved_at: date,
    source_url: null,
    source_sha256: null,
    effective_from: null,
    effective_until: null,
    chart_id: null,
    page: null,
    zoom: null,
    x: null,
    y: null,
  }))
  vi.mocked(listPackages).mockResolvedValue([
    {
      id,
      name: 'Package',
      bytes: 0,
      storage_bytes: 0,
      created_at: date,
      manifest_text: '',
      manifest_sha256: '',
    },
  ])
  vi.mocked(openPackage).mockResolvedValue({
    schema_version: 1,
    id,
    name: 'Package',
    created_at: date,
    revision_of: null,
    route,
    assets,
    charts: [],
    total_bytes: 0,
    warnings: [],
    private_documents_included: false,
  })
  vi.mocked(packageBlob).mockImplementation(
    async (_, { role }) => new Blob([JSON.stringify(snapshots[role as keyof typeof snapshots])]),
  )
  render(<OfflinePage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open and verify Package' }))
  await screen.findByText(/^Synthetic airport catalog\./)
}

it('uses verified airport references in retained order for a saved plan without waypoints', async () => {
  await reopen(plan)
  const schematic = screen.getByRole('img', { name: 'Saved airport-reference schematic' })
  expect(Array.from(schematic.querySelectorAll('text'), (node) => node.textContent)).toEqual([
    'KSQL',
    'KSFO',
    'KPAO',
  ])
  expect(schematic.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(3)
  expect(screen.getByText(plan.notes)).toBeVisible()
})

it('uses recorded waypoints when present even with a retained airport snapshot', async () => {
  await reopen({
    ...plan,
    waypoints: [
      { name: 'Recorded point A', latitude: 37.5, longitude: -122.2 },
      { name: 'Recorded point B', latitude: 37.6, longitude: -122.4 },
    ],
  })
  const schematic = screen.getByRole('img', { name: 'Saved route schematic' })
  expect(schematic).toHaveTextContent('Recorded point A')
  expect(schematic).toHaveTextContent('Recorded point B')
  expect(screen.queryByRole('img', { name: 'Saved airport-reference schematic' })).toBeNull()
})

it('leaves invalid references readable without drawing across the invalid point', async () => {
  await reopen(plan, [airports[0], { ...airports[1], latitude: 91 }, airports[2]])
  expect(screen.getByText(/^KSFO · Synthetic second airport/)).toBeVisible()
  expect(screen.queryByRole('img', { name: 'Saved airport-reference schematic' })).toBeNull()
})

it('reassesses saved METAR ages and the TAF window without reopening the package', async () => {
  const capture = Date.parse(date)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(capture)
  await reopen(plan, airports, {
    stations: [
      {
        station_id: 'KSFO',
        taf: {
          status: 'available',
          reports: [
            {
              rawTAF: 'Synthetic forecast',
              validTimeFrom: capture / 1000 + 60,
              validTimeTo: capture / 1000 + 120,
            },
          ],
        },
        metar: {
          status: 'available',
          source: { retrieved_at_utc: '2025-12-31T23:50:00Z' },
          reports: [{ rawOb: 'Synthetic METAR', obsTime: '2025-12-31T23:45:00Z' }],
        },
      },
    ],
  })
  expect(await screen.findByText(/^Forecast window has not started/)).toBeVisible()
  expect(
    screen.getByText(/^Verified saved bytes · package prepared .* · package age 0 min/),
  ).toBeVisible()
  expect(
    screen.getByText(/^Saved with this package on Thu, 01 Jan 2026 00:00:00 GMT/),
  ).toBeVisible()
  expect(screen.getByText('Source retrieved Wed, 31 Dec 2025 23:50:00 GMT')).toBeVisible()
  expect(screen.getByText(/^Observed .* · 15 min old$/)).toBeVisible()
  const opens = vi.mocked(openPackage).mock.calls.length
  const reads = vi.mocked(packageBlob).mock.calls.length
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/^Within published forecast window/)).toBeVisible()
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/^Expired forecast/)).toBeVisible()
  expect(screen.getByText(/^Observed .* · 17 min old$/)).toBeVisible()
  expect(screen.getByText(/package age 2 min$/)).toBeVisible()
  vi.setSystemTime(capture - 120000)
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/package age unknown$/)).toBeVisible()
  expect(screen.getByText(/^Published forecast window/)).toBeVisible()
  expect(screen.getByText(/^Observed .* · age unknown$/)).toBeVisible()
  vi.setSystemTime(capture)
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/package age 1 min$/)).toBeVisible()
  expect(screen.getByText(/^Expired forecast/)).toBeVisible()
  expect(openPackage).toHaveBeenCalledTimes(opens)
  expect(packageBlob).toHaveBeenCalledTimes(reads)
})

it('preserves the briefing when timestamps or clock comparisons are unavailable', async () => {
  const capture = Date.parse(date)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(capture - 60000)
  await reopen(plan, airports, {
    stations: [
      {
        station_id: 'KSFO',
        taf: {
          status: 'available',
          reports: [
            { rawTAF: 'Incomplete forecast', validTimeFrom: capture / 1000 },
            {
              rawTAF: 'Complete forecast',
              validTimeFrom: capture / 1000 - 3600,
              validTimeTo: capture / 1000 + 3600,
            },
          ],
        },
        metar: {
          status: 'available',
          reports: [
            { rawOb: 'Unzoned observation', obsTime: '2025-12-31T23:45:00' },
            { rawOb: 'Zoned observation', obsTime: capture / 1000 - 900 },
          ],
        },
      },
    ],
  })
  expect(
    await screen.findByText(/device time could not be checked against the capture time/),
  ).toBeVisible()
  expect(
    screen.getByText(/^Verified saved bytes · package prepared .* · package age unknown/),
  ).toBeVisible()
  expect(screen.getByText('Forecast validity unknown')).toBeVisible()
  expect(screen.getByText(/^Published forecast window/)).toBeVisible()
  expect(screen.getByText('Incomplete forecast')).toBeVisible()
  expect(screen.getByText('Observation time unknown')).toBeVisible()
  expect(screen.getByText(/^Observed .* · age unknown$/)).toBeVisible()
  expect(screen.getByText('Unzoned observation')).toBeVisible()
})
