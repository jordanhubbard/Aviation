import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { boundingBox, convert } from '@aviation/shared-sdk/aviation/navigation'

import AirportAirspaceMap from './AirportAirspaceMap'
import LocalMap from './LocalMap'
import type { Airport, LocalPlanResponse } from '../types'

const { fitBounds, pad, latLngBounds } = vi.hoisted(() => {
  const pad = vi.fn((padding: number) => ({ padding }))
  return { fitBounds: vi.fn(), pad, latLngBounds: vi.fn(() => ({ pad })) }
})

vi.mock('@aviation/shared-sdk/aviation/navigation', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@aviation/shared-sdk/aviation/navigation')>()
  return {
    ...sdk,
    boundingBox: vi.fn(sdk.boundingBox),
    convert: {
      ...sdk.convert,
      nmToMeters: vi.fn(sdk.convert.nmToMeters),
      metersToNm: vi.fn(sdk.convert.metersToNm),
    },
  }
})

vi.mock('leaflet', () => ({ default: { latLngBounds } }))
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Circle: ({ radius }: { radius: number }) => <div data-testid="radius" data-meters={radius} />,
  CircleMarker: () => null,
  GeoJSON: () => null,
  Marker: () => null,
  Popup: () => null,
  TileLayer: () => null,
  useMap: () => ({ fitBounds }),
}))
vi.mock('@tanstack/react-query', () => ({ useQueries: () => [] }))
vi.mock('../hooks', () => ({ useRouteWeather: () => ({}) }))
vi.mock('../services', () => ({ weatherService: {} }))
vi.mock('../utils', () => ({ getRuntimeEnv: () => undefined }))

const airport: Airport = {
  icao: 'KFIX',
  iata: '',
  name: 'Fixture',
  city: 'Fixture',
  country: 'US',
  latitude: 45,
  longitude: -122,
  elevation: 125,
  type: 'small_airport',
}

describe('Flight Planner map radii', () => {
  beforeEach(() => vi.clearAllMocks())

  it('draws and fits the airport map using SDK conversions at default and fractional radii', () => {
    const { rerender } = render(<AirportAirspaceMap airport={airport} />)
    expect(screen.getByTestId('radius')).toHaveAttribute('data-meters', '37040')
    expect(convert.nmToMeters).toHaveBeenLastCalledWith(20)
    expect(convert.metersToNm).toHaveBeenLastCalledWith(37040)
    expect(boundingBox).toHaveBeenLastCalledWith(45, -122, 20)
    const [south, west, north, east] = vi.mocked(boundingBox).mock.results[0].value
    expect(latLngBounds).toHaveBeenLastCalledWith([south, west], [north, east])
    expect(pad).toHaveBeenLastCalledWith(0.15)
    expect(fitBounds).toHaveBeenLastCalledWith({ padding: 0.15 }, { animate: false })

    rerender(<AirportAirspaceMap airport={airport} radiusNm={12.75} />)
    expect(screen.getByTestId('radius')).toHaveAttribute('data-meters', '23613')
    expect(convert.nmToMeters).toHaveBeenLastCalledWith(12.75)
    expect(convert.metersToNm).toHaveBeenLastCalledWith(23613)
    expect(boundingBox).toHaveBeenLastCalledWith(45, -122, 12.75)
  })

  it('uses the SDK for the local plan circle and fits the planned airport points', () => {
    const nearby = { ...airport, icao: 'KEND', latitude: 45.1, longitude: -121.9, distance_nm: 7.5 }
    const plan: LocalPlanResponse = {
      airport: airport.icao,
      center: airport,
      radius_nm: 7.5,
      nearby_airports: [nearby],
    }

    render(<LocalMap plan={plan} />)
    expect(screen.getByTestId('radius')).toHaveAttribute('data-meters', '13890')
    expect(convert.nmToMeters).toHaveBeenLastCalledWith(7.5)
    expect(latLngBounds).toHaveBeenLastCalledWith([[45, -122], [45.1, -121.9]])
    expect(pad).toHaveBeenLastCalledWith(0.25)
    expect(fitBounds).toHaveBeenLastCalledWith({ padding: 0.25 }, { animate: false })
  })
})
