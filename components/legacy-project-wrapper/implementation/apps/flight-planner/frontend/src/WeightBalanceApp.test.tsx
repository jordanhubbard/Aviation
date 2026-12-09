import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerDecisionContext } from '@aviation/ai-explainer/browser'
import WeightBalanceApp from './WeightBalanceApp'

vi.mock('@aviation/ai-explainer/browser', () => ({
  registerDecisionContext: vi.fn(() => () => {}),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('standalone W&B application', () => {
  it('opens the maintained private workspace and links to the existing document application', () => {
    render(<WeightBalanceApp />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Aviation Weight & Balance' }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Open aircraft document library' })).toHaveAttribute(
      'href',
      'https://flight-planner.jordanhubbard.net/aircraft-library',
    )
    expect(screen.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('keeps the connection key out of storage and the general explanation context', () => {
    const mounted = render(<WeightBalanceApp />)
    const key = 'private-fixture-library-key'
    const input = screen.getByLabelText('Library access key')
    fireEvent.change(input, { target: { value: key } })
    expect(input).toHaveAttribute('type', 'password')
    expect(input.closest('[data-aviation-private="true"]')).not.toBeNull()
    const context = vi.mocked(registerDecisionContext).mock.calls.at(-1)![0]
    expect(JSON.stringify(context())).not.toContain(key)
    expect(JSON.stringify(context())).toContain('excluded from general explanations')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(key)
    expect(fetch).not.toHaveBeenCalled()
    mounted.unmount()
    render(<WeightBalanceApp />)
    expect(screen.getByLabelText('Library access key')).toHaveValue('')
  })
})
