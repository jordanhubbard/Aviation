import type { WBCurrentRecord } from '@aviation/shared-sdk/aviation/aircraft-library'
import type { LiveContext } from '../../services/weightBalanceLive'
const id = (c: string) => 'wb_' + c.repeat(32)
function record<K extends 'tail' | 'configuration' | 'empty_record'>(
  kind: K,
  key: string,
  data: unknown,
): WBCurrentRecord<K> {
  return {
    id: id(key),
    kind,
    revision: 1,
    catalog_revision: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    data,
  } as unknown as WBCurrentRecord<K>
}
export const liveFixture: LiveContext = {
  tail: record('tail', 'a', {
    registration: 'TEST-01',
    name: 'Synthetic cabin',
    configuration_id: id('b'),
    configuration_revision: 1,
    current_empty_record_id: id('c'),
    state: 'candidate',
    source_ids: [],
  }),
  configuration: record('configuration', 'b', {
    type_id: id('d'),
    name: 'Synthetic AA-5 side-by-side fixture',
    state: 'candidate',
    source_ids: [],
    datum_id: 'synthetic-datum',
    empty_weight_convention: 'basic-empty-includes-unusable',
    stations: [
      {
        station_id: 'front',
        name: 'Front seats',
        kind: 'occupant',
        arm_in: 15,
        maximum_weight_lb: 500,
      },
      {
        station_id: 'baggage',
        name: 'Baggage',
        kind: 'baggage',
        arm_in: 50,
        maximum_weight_lb: 100,
      },
    ],
    seats: [
      { seat_id: 'pilot', station_id: 'front', role: 'pilot' },
      { seat_id: 'passenger', station_id: 'front', role: 'occupant' },
    ],
    required_crew_seat_ids: ['pilot'],
    minimum_crew: 1,
    weight_limits: { takeoff_lb: 2000 },
    envelope: [
      { weight_lb: 1000, forward_in: 10, aft_in: 25 },
      { weight_lb: 1500, forward_in: 10, aft_in: 25 },
      { weight_lb: 2000, forward_in: 15, aft_in: 25 },
    ],
    fuel_quantity_basis: 'usable',
    fuel_tanks: [
      {
        tank_id: 'main',
        name: 'Main fuel',
        usable_capacity_gal: 40,
        density_lb_per_gal: 6,
        arm_in: 20,
      },
    ],
    station_group_limits: [],
    fuel_loading_rules: [],
  }),
  empty: record('empty_record', 'c', {
    tail_id: id('a'),
    configuration_id: id('b'),
    configuration_revision: 1,
    empty_weight_lb: 1100,
    empty_position: { kind: 'moment', moment_lb_in: 16500 },
    datum_id: 'synthetic-datum',
    empty_weight_convention: 'basic-empty-includes-unusable',
    state: 'candidate',
    source_ids: [],
  }),
}
export const liveRecords = [liveFixture.tail, liveFixture.configuration, liveFixture.empty]
