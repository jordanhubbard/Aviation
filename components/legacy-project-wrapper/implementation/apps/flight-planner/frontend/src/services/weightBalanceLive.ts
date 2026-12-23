import {
  buildLoadingPath,
  evaluateLoading,
  resolveEmptyCondition,
  staticStationRanges,
  type LoadingEvaluationInput,
  type LoadingEvaluationResult,
  type StaticStationRange,
} from '@aviation/shared-sdk/aviation/weight-balance'
import type {
  WBCurrentRecord,
  WeightBalanceCatalogClient,
} from '@aviation/shared-sdk/aviation/aircraft-library'

export interface LiveContext {
  tail: WBCurrentRecord<'tail'>
  configuration: WBCurrentRecord<'configuration'>
  empty: WBCurrentRecord<'empty_record'>
}
export interface LiveRow {
  id: string
  source: string
  name: string
  kind: 'seat' | 'baggage' | 'equipment' | 'fuel'
  arm: number | null
  maximum: number | null
  density: number
  role?: string
}
export interface LiveDraft {
  values: Record<string, string>
  arms: Record<string, string>
}
export interface LivePreview {
  result: LoadingEvaluationResult
  input: LoadingEvaluationInput
  capacities: Record<string, StaticStationRange[] | null>
  rows: LiveRow[]
  masses: Record<string, number>
  notes: string[]
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
export function inputNumber(value: string | undefined): number | null {
  if (value === undefined || !value.trim()) return null
  const n = Number(value)
  return Number.isFinite(n) && Math.abs(n) <= 1e6 ? n : null
}
export async function readLiveContext(
  client: WeightBalanceCatalogClient,
  id: string,
): Promise<LiveContext> {
  const tail = await client.get(id)
  if (tail.kind !== 'tail' || tail.id !== id)
    throw new Error('The selected tail record could not be confirmed.')
  if (!tail.data.current_empty_record_id)
    throw new Error('This aircraft needs a current empty-weight record in Manage W&B data.')
  const [configuration, empty] = await Promise.all([
    client.get(tail.data.configuration_id),
    client.get(tail.data.current_empty_record_id),
  ])
  if (
    configuration.kind !== 'configuration' ||
    empty.kind !== 'empty_record' ||
    configuration.id !== tail.data.configuration_id ||
    empty.id !== tail.data.current_empty_record_id ||
    configuration.revision !== tail.data.configuration_revision ||
    empty.data.tail_id !== tail.id ||
    empty.data.configuration_id !== configuration.id ||
    empty.data.configuration_revision !== configuration.revision
  )
    throw new Error(
      'Aircraft configuration and empty-record revisions do not agree. Reconcile them in Manage W&B data.',
    )
  return { tail, configuration, empty }
}
export function liveRows(context: LiveContext): LiveRow[] {
  const c = context.configuration.data,
    seats = c.seats || []
  const rows: LiveRow[] = []
  for (const s of c.stations || []) {
    const positions = seats.filter((seat) => seat.station_id === s.station_id)
    if (s.kind === 'occupant' && positions.length)
      for (const [index, seat] of positions.entries())
        rows.push({
          id: seat.seat_id,
          source: s.station_id,
          name:
            seat.role === 'pilot'
              ? 'Pilot'
              : positions.length > 1
                ? `${s.name} · seat ${index + 1}`
                : s.name,
          role: seat.role,
          kind: 'seat',
          arm: s.arm_in ?? null,
          maximum: s.maximum_weight_lb ?? null,
          density: 1,
        })
    else
      rows.push({
        id: s.station_id,
        source: s.station_id,
        name: s.name,
        kind: s.kind === 'occupant' ? 'seat' : s.kind,
        arm: s.arm_in ?? null,
        maximum: s.maximum_weight_lb ?? null,
        density: 1,
      })
  }
  for (const t of c.fuel_tanks || [])
    rows.push({
      id: 'fuel.' + t.tank_id,
      source: t.tank_id,
      name: t.name,
      kind: 'fuel',
      arm: t.arm_in ?? null,
      maximum:
        finite(t.usable_capacity_gal) && finite(t.density_lb_per_gal)
          ? t.usable_capacity_gal * t.density_lb_per_gal
          : null,
      density: t.density_lb_per_gal ?? 0,
    })
  if (new Set(rows.map((r) => r.id)).size !== rows.length)
    throw new Error('This configuration has overlapping station identifiers.')
  return rows
}
export function freshLiveDraft(context: LiveContext): LiveDraft {
  return {
    values: Object.fromEntries(
      liveRows(context).map((row) => [row.id, row.kind === 'seat' ? '' : '0']),
    ),
    arms: {},
  }
}
export function previewLive(
  context: LiveContext,
  draft: LiveDraft,
  fuelUnit: 'gal' | 'lb',
): LivePreview {
  const c = context.configuration.data,
    e = context.empty.data
  if (
    !finite(e.empty_weight_lb) ||
    !e.empty_position ||
    !finite(c.weight_limits?.takeoff_lb) ||
    !c.envelope?.length
  )
    throw new Error(
      'The aircraft needs empty weight, empty position, a takeoff limit and a CG envelope.',
    )
  if (
    c.empty_weight_convention !== 'basic-empty-includes-unusable' ||
    e.empty_weight_convention !== c.empty_weight_convention ||
    !c.datum_id ||
    e.datum_id !== c.datum_id
  )
    throw new Error(
      'The empty-weight convention must include unusable fuel and match the configuration datum. Resolve this in Manage W&B data.',
    )
  if (c.fuel_quantity_basis !== 'usable' && (c.fuel_tanks || []).length)
    throw new Error('The configuration must identify usable fuel quantities.')
  const rows = liveRows(context).map((r) => ({
    ...r,
    arm: r.arm ?? inputNumber(draft.arms[r.source]),
  }))
  const notes = [
    'Static takeoff planning only. Fuel burn, landing and flight eligibility are not assessed.',
    'Recorded empty condition is used unchanged. Verify it matches actual oil and equipment onboard.',
  ]
  if (Object.values(draft.arms).some((v) => v.trim()))
    notes.push(
      'Temporary station arms are planning assumptions; stored aircraft records are unchanged.',
    )
  const masses: Record<string, number> = {}
  for (const r of rows) {
    const n = inputNumber(draft.values[r.id])
    if (n === null || n < 0) throw new Error(`Enter ${r.name}; use 0 for no load.`)
    if (r.kind === 'fuel' && (!finite(r.density) || r.density <= 0))
      throw new Error(`${r.name} needs a verified fuel density.`)
    masses[r.id] = n * (r.kind === 'fuel' && fuelUnit === 'gal' ? r.density : 1)
    if (r.kind !== 'fuel' && r.arm === null)
      throw new Error(`Enter the actual arm for ${r.name}, or complete its aircraft record.`)
  }
  const pilots = rows.filter((r) => r.role === 'pilot')
  if (pilots.some((r) => masses[r.id] <= 0))
    throw new Error('Enter a positive weight for each required pilot seat.')
  const required = c.required_crew_seat_ids || []
  if (required.some((id) => !finite(masses[id]) || masses[id] <= 0))
    throw new Error('Fill each required crew seat.')
  const empty = resolveEmptyCondition(
    e.empty_weight_lb,
    e.empty_position.kind === 'moment'
      ? { moment: e.empty_position.moment_lb_in }
      : { arm: e.empty_position.arm_in },
  )
  const na = { notApplicable: 'Static takeoff preview; this phase is not assessed' }
  const input: LoadingEvaluationInput = {
    empty: { weight: empty.weight, moment: empty.moment },
    stations: rows
      .filter((r) => r.kind !== 'fuel')
      .map((r) => ({
        id: r.id,
        weight: masses[r.id],
        arm: r.arm!,
        limit: {
          notApplicable: 'Structural station limits are applied as shared groups when supplied',
        },
      })),
    stationGroups: [
      ...(c.stations || [])
        .filter((s) => finite(s.maximum_weight_lb))
        .map((s, i) => ({
          id: 'station.' + i,
          stationIds: rows
            .filter((r) => r.kind !== 'fuel' && r.source === s.station_id)
            .map((r) => r.id),
          maximum: s.maximum_weight_lb!,
        })),
      ...(c.station_group_limits || []).map((g, i) => ({
        id: 'group.' + i,
        stationIds: rows
          .filter((r) => r.kind !== 'fuel' && g.station_ids.includes(r.source))
          .map((r) => r.id),
        maximum: g.maximum_weight_lb,
      })),
    ],
    tanks: (c.fuel_tanks || []).map((t) => {
      if (!finite(t.usable_capacity_gal) || !finite(t.density_lb_per_gal))
        throw new Error(`${t.name} needs verified usable capacity and density.`)
      const base = { id: t.tank_id, capacity: t.usable_capacity_gal, density: t.density_lb_per_gal }
      if (t.moment_curve?.length)
        return {
          ...base,
          curve: t.moment_curve.map((p) => ({ gallons: p.usable_gallons, moment: p.moment_lb_in })),
        }
      if (!finite(t.arm_in)) throw new Error(`${t.name} needs fuel moment geometry.`)
      return { ...base, arm: t.arm_in }
    }),
    states: [0, 1].map((progress) => ({
      progress,
      fuel: Object.fromEntries(
        rows.filter((r) => r.kind === 'fuel').map((r) => [r.source, masses[r.id] / r.density]),
      ),
    })),
    envelope: c.envelope.map((p) => ({
      weight: p.weight_lb,
      forward: p.forward_in,
      aft: p.aft_in,
    })),
    fuelRules: (c.fuel_loading_rules || []).map((rule) => ({
      id: rule.rule_id,
      tankIds: rule.tank_ids,
      maximumImbalance: rule.kind === 'equal-quantity' ? 0 : (rule.maximum_imbalance_gal ?? NaN),
    })),
    phaseLimits: {
      ramp: na,
      takeoff: { maximum: c.weight_limits.takeoff_lb },
      landing: na,
      zeroFuel: na,
    },
    takeoffProgress: 0,
  }
  if ((c.stations || []).some((s) => !finite(s.maximum_weight_lb)))
    notes.push(
      'Some structural station limits are not supplied. Displayed ranges are W&B bounds, not seat or restraint ratings.',
    )
  const result = evaluateLoading(input)
  const capacities: LivePreview['capacities'] = {}
  for (const r of rows) {
    // Curved fuel and coupled tank changes need their own qualified search.
    if (
      r.arm === null ||
      (r.kind === 'fuel' &&
        ((c.fuel_loading_rules || []).length ||
          c.fuel_tanks?.find((t) => t.tank_id === r.source)?.moment_curve?.length))
    ) {
      capacities[r.id] = null
      continue
    }
    let maximum = r.maximum ?? c.weight_limits.takeoff_lb
    let fixedValid = true
    for (const group of input.stationGroups) {
      const others = group.stationIds
        .filter((id) => id !== r.id)
        .reduce((total, id) => total + (masses[id] || 0), 0)
      if (group.stationIds.includes(r.id)) maximum = Math.min(maximum, group.maximum - others)
      else if (others > group.maximum) fixedValid = false
    }
    if (result.fuelRuleMargins.some((m) => !m.withinLimit)) fixedValid = false
    const stations = input.stations.map((s) => ({
      id: s.id,
      weight: s.id === r.id ? 0 : s.weight,
      arm: s.arm,
    }))
    const states = input.states.map((s) =>
      r.kind === 'fuel' ? { ...s, fuel: { ...s.fuel, [r.source]: 0 } } : s,
    )
    try {
      const fixed = buildLoadingPath(input.empty, stations, input.tanks, states).knots[0]
      capacities[r.id] =
        !fixedValid || maximum < 0
          ? []
          : staticStationRanges({
              fixed: { weight: fixed.weight, moment: fixed.moment },
              arm: r.arm,
              maximumLoad: maximum,
              maximumWeight: c.weight_limits.takeoff_lb,
              envelope: input.envelope,
            })
    } catch {
      capacities[r.id] = null
    }
  }
  return { result, input, capacities, rows, masses, notes }
}
