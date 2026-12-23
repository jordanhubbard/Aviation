import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import { freshLiveDraft, previewLive, readLiveContext } from '../services/weightBalanceLive'
import LiveLoadingWorkspace from './LiveLoadingWorkspace'
import { liveFixture, liveRecords } from './__fixtures__/liveLoading'
afterEach(cleanup)
function filled() {
  const d = freshLiveDraft(liveFixture)
  return {
    ...d,
    values: { ...d.values, pilot: '180', passenger: '150', baggage: '20', 'fuel.main': '20' },
  }
}
const transport = () =>
  vi.fn(async (path: string) =>
    path.includes('?')
      ? { items: [liveFixture.tail], next_offset: null, catalog_revision: 1 }
      : structuredClone(liveRecords.find((r) => path.endsWith(r.id))),
  )
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } })
}
describe('live aircraft loading', () => {
  it('uses common loading arithmetic, shared seat limits and conservative capacities', () => {
    const p = previewLive(liveFixture, filled(), 'gal')
    expect(p.result.knots[0].weight).toBe(1570)
    expect(p.result.withinLimits).toBe(true)
    expect(p.capacities.pilot).not.toBeNull()
    expect(p.capacities.pilot?.length).toBeGreaterThan(0)
    expect(p.capacities.pilot?.[0].maximum).toBe(350) // 500-lb shared front station minus passenger 150
    expect(p.capacities.baggage?.[0].maximum).toBe(100)
    expect(p.capacities['fuel.main']?.[0].maximum).toBe(240)
    const bad = filled()
    bad.values.passenger = '350'
    expect(previewLive(liveFixture, bad, 'gal').result.withinLimits).toBe(false)
  })
  it('refuses missing, negative and invalid arm/basis inputs, without reusing a result', () => {
    const d = filled()
    d.values.pilot = ''
    expect(() => previewLive(liveFixture, d, 'gal')).toThrow()
    d.values.pilot = '-2'
    expect(() => previewLive(liveFixture, d, 'gal')).toThrow()
    const c = structuredClone(liveFixture)
    c.configuration.data.stations![0].arm_in = null
    expect(() => previewLive(c, filled(), 'gal')).toThrow(/actual arm/)
    const temporary = filled()
    temporary.arms.front = '15'
    expect(previewLive(c, temporary, 'gal').notes.join(' ')).toContain('planning assumptions')
    c.empty.data.datum_id = 'different'
    expect(() => previewLive(c, temporary, 'gal')).toThrow(/datum/)
  })
  it('checks exact configuration and empty-record bindings', async () => {
    const t = transport(),
      client = new WeightBalanceCatalogClient(t)
    expect((await readLiveContext(client, liveFixture.tail.id)).tail.id).toBe(liveFixture.tail.id)
    const stale = structuredClone(liveFixture.configuration)
    stale.revision = 2
    t.mockImplementation(async (path: string) =>
      path.endsWith(stale.id)
        ? stale
        : structuredClone(liveRecords.find((r) => path.endsWith(r.id))),
    )
    await expect(readLiveContext(client, liveFixture.tail.id)).rejects.toThrow(/revisions/)
  })
  it('updates the graphics and capacity; preserves gallons while switching units; makes no writes', async () => {
    const t = transport()
    Element.prototype.scrollIntoView = vi.fn()
    const { container } = render(
      <LiveLoadingWorkspace client={new WeightBalanceCatalogClient(t)} onManage={vi.fn()} />,
    )
    await screen.findByRole('option', { name: /TEST-01/ })
    fill('Aircraft from your library', liveFixture.tail.id)
    await screen.findByLabelText('Pilot', { exact: true })
    fill('Pilot', '180')
    fill('Front seats · seat 2', '150')
    fill('Baggage', '20')
    fill('Main fuel', '20')
    await screen.findByText('WITHIN MODELED W&B LIMITS')
    expect(screen.getByRole('img', { name: 'Takeoff CG envelope' })).toHaveAccessibleDescription(
      /1,570 pounds/,
    )
    fireEvent.change(screen.getByLabelText('Fuel input', { exact: true }), {
      target: { value: 'lb' },
    })
    expect(screen.getByLabelText('Main fuel', { exact: true })).toHaveValue(120)
    fireEvent.change(screen.getByLabelText('Fuel input', { exact: true }), {
      target: { value: 'gal' },
    })
    expect(screen.getByLabelText('Main fuel', { exact: true })).toHaveValue(20)
    fireEvent.click(screen.getByRole('button', { name: /Pilot: 180 pounds/ }))
    expect(screen.getByLabelText('Pilot', { exact: true })).toHaveFocus()
    fill('Baggage', '120')
    await screen.findByText('ADJUST LOADING')
    fill('Pilot', '')
    expect(screen.queryByRole('img', { name: 'Takeoff CG envelope' })).not.toBeInTheDocument()
    expect(container.querySelector('[data-aviation-private="true"]')).toBeInTheDocument()
    expect(t.mock.calls.every((call) => !call[1] || call[1].method === 'GET')).toBe(true)
  })
  it('ignores a late response after selection is cleared', async () => {
    let finish: (v: unknown) => void = () => undefined
    const t = vi.fn((path: string) =>
      path.includes('?')
        ? Promise.resolve({ items: [liveFixture.tail], next_offset: null, catalog_revision: 1 })
        : new Promise((resolve) => {
            finish = resolve
          }),
    )
    render(<LiveLoadingWorkspace client={new WeightBalanceCatalogClient(t)} onManage={vi.fn()} />)
    await screen.findByRole('option', { name: /TEST-01/ })
    fill('Aircraft from your library', liveFixture.tail.id)
    fill('Aircraft from your library', '')
    finish(liveFixture.tail)
    await waitFor(() =>
      expect(screen.queryByLabelText('Pilot', { exact: true })).not.toBeInTheDocument(),
    )
  })
})
