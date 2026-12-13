import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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

afterEach(cleanup)

async function reopen(route: Manifest['route'], references = airports) {
  const snapshots = {
    route,
    airports: { airports: references, source },
    weather: { stations: [] },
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
