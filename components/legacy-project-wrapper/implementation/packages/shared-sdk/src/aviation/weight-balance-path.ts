/** Continuous envelope arithmetic; supplied path only, never flight approval. */
export interface LoadingPathKnot { progress: number; weight: number; moment: number }
export interface LoadingPathEnvelopeRow { weight: number; forward: number; aft: number }
export interface LoadingPathCheck extends LoadingPathKnot {
  cg: number;
  limits: { forward: number; aft: number } | null;
  withinEnvelope: boolean;
}
export interface LoadingPathResult { withinEnvelope: boolean; checks: LoadingPathCheck[] }

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError('Loading path values and arithmetic must be finite numbers');
  }
  return value;
}
function rows(values: unknown, keys: string[]): Record<string, number>[] {
  if (!Array.isArray(values) || values.length < 2 || values.length > 256) {
    throw new RangeError('Loading path and envelope require 2..256 rows');
  }
  return values.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Object.keys(row).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(row, key))) {
      throw new TypeError('Unexpected loading path or envelope fields');
    }
    return Object.fromEntries(keys.map(key => [key, number(row[key])]));
  });
}
const mix = (a: number, b: number, t: number): number => number(a + number(b - a) * t);

/** Check every linear weight/moment interval using quadratic clearance extrema. */
export function evaluateLoadingPath(
  knots: ReadonlyArray<Readonly<LoadingPathKnot>>,
  envelope: ReadonlyArray<Readonly<LoadingPathEnvelopeRow>>
): LoadingPathResult {
  const path = rows(knots, ['progress', 'weight', 'moment']);
  const bounds = rows(envelope, ['weight', 'forward', 'aft']).sort((a, b) => a.weight - b.weight);
  if (path[0].progress !== 0 || path[path.length - 1].progress !== 1) {
    throw new RangeError('Loading path must include progress 0 and 1');
  }
  if ([...path, ...bounds].some(row => row.weight <= 0) ||
      path.some((row, i) => i > 0 && row.progress <= path[i - 1].progress) ||
      bounds.some((row, i) => row.forward > row.aft || (i > 0 && row.weight <= bounds[i - 1].weight))) {
    throw new RangeError('Invalid loading weights, progress or envelope ordering');
  }
  function limits(weight: number): LoadingPathCheck['limits'] {
    for (let i = 0; i < bounds.length - 1; i++) {
      const low = bounds[i], high = bounds[i + 1];
      if (low.weight <= weight && weight <= high.weight) {
        const t = number((weight - low.weight) / (high.weight - low.weight));
        return { forward: mix(low.forward, high.forward, t), aft: mix(low.aft, high.aft, t) };
      }
    }
    return null;
  }
  const checks = new Map<number, LoadingPathCheck>();
  function check(progress: number, weight: number, moment: number): void {
    const bound = limits(weight);
    const forward = bound === null ? null : number(bound.forward * weight);
    const aft = bound === null ? null : number(bound.aft * weight);
    const within = forward !== null && aft !== null && forward <= moment && moment <= aft;
    const value = { progress, weight, moment, cg: number(moment / weight), limits: bound, withinEnvelope: within };
    const existing = checks.get(progress);
    if (existing && JSON.stringify(existing) !== JSON.stringify(value)) {
      throw new RangeError('Loading path witnesses lose numerical resolution');
    }
    checks.set(progress, value);
    if (checks.size > 4096) throw new RangeError('Loading path exceeds 4096 witnesses');
  }
  path.forEach(knot => check(knot.progress, knot.weight, knot.moment));
  for (let i = 0; i < path.length - 1; i++) {
    const start = path[i], end = path[i + 1];
    const dw = number(end.weight - start.weight);
    const fractions = new Set([0, 1]);
    const crossingWeights = new Map<number, number>();
    if (dw !== 0) {
      for (const row of bounds) {
        if (Math.min(start.weight, end.weight) < row.weight && row.weight < Math.max(start.weight, end.weight)) {
          const t = number((row.weight - start.weight) / dw);
          if (!(0 < t && t < 1)) throw new RangeError('Envelope split loses numerical resolution');
          if (crossingWeights.has(t) && crossingWeights.get(t) !== row.weight) {
            throw new RangeError("Envelope splits lose numerical resolution");
          }
          crossingWeights.set(t, row.weight);
          fractions.add(t);
        }
      }
    }
    function point(t: number): [number, number, number] {
      if (t === 0) return [start.progress, start.weight, start.moment];
      if (t === 1) return [end.progress, end.weight, end.moment];
      const p = mix(start.progress, end.progress, t);
      if (!(start.progress < p && p < end.progress)) throw new RangeError('Interior witness loses numerical resolution');
      return [p, mix(start.weight, end.weight, t), mix(start.moment, end.moment, t)];
    }
    const ordered = [...fractions].sort((a, b) => a - b);
    ordered.forEach(t => {
      const witness = point(t);
      if (crossingWeights.has(t) && witness[1] !== crossingWeights.get(t)) {
        throw new RangeError("Envelope crossing loses numerical resolution");
      }
      check(...witness);
    });
    for (let j = 0; j < ordered.length - 1; j++) {
      const left = ordered[j], right = ordered[j + 1];
      const [p0, w0, m0] = point(left), [p1, w1, m1] = point(right);
      if (p0 >= p1) throw new RangeError('Loading path split loses numerical resolution');
      const low = limits(w0), high = limits(w1);
      if (low === null || high === null) continue;
      const wd = number(w1 - w0), md = number(m1 - m0);
      for (const side of ['forward', 'aft'] as const) {
        const ld = number(high[side] - low[side]);
        const linear = number(md - number(low[side] * wd) - number(ld * w0));
        const quadratic = number(-ld * wd);
        if (quadratic !== 0) {
          const vertex = number((-linear / quadratic) / 2);
          if (0 < vertex && vertex < 1) {
            const t = mix(left, right, vertex);
            if (!(left < t && t < right)) throw new RangeError('Clearance vertex loses numerical resolution');
            check(...point(t));
          }
        }
      }
    }
  }
  const result = [...checks.values()].sort((a, b) => a.progress - b.progress);
  return { withinEnvelope: result.every(c => c.withinEnvelope), checks: result };
}

function resolvedAdd(first: number, second: number): number {
  const result=number(first+second);
  if(first!==0&&second!==0&&(result===first||result===second))throw new RangeError('Loading addition loses numerical resolution');
  return result;
}
function resolvedProduct(first: number, second: number): number {
  const result=number(first*second);
  if(first!==0&&second!==0&&result===0)throw new RangeError('Loading product loses numerical resolution');
  return result;
}

/** Normalize one explicit signed empty arm/moment without aircraft authority. */
export function resolveEmptyCondition(
  weight: number, position: { arm: number } | { moment: number }
): { weight: number; moment: number; cg: number } {
  weight = number(weight);
  if (weight <= 0 || !position || typeof position !== 'object' || Array.isArray(position) ||
      Object.keys(position).length !== 1 ||
      !(Object.prototype.hasOwnProperty.call(position, 'arm') || Object.prototype.hasOwnProperty.call(position, 'moment'))) {
    throw new RangeError('Positive empty weight and exactly one arm or moment are required');
  }
  const moment = Object.prototype.hasOwnProperty.call(position, 'arm')
    ? resolvedProduct(weight, number((position as { arm: number }).arm))
    : number((position as { moment: number }).moment);
  const cg=number(moment/weight);
  if(moment!==0&&cg===0)throw new RangeError('Empty CG loses numerical resolution');
  return { weight, moment, cg };
}

export interface LoadingAssemblyEmpty { weight: number; moment: number }
export interface LoadingAssemblyStation { id: string; weight: number; arm: number }
export interface LoadingAssemblyFuelPoint { gallons: number; moment: number }
export type LoadingAssemblyTank = { id: string; capacity: number; density: number } & (
  { arm: number; curve?: never } | { curve: ReadonlyArray<Readonly<LoadingAssemblyFuelPoint>>; arm?: never }
);
export interface LoadingAssemblyState { progress: number; fuel: Readonly<Record<string, number>> }
export interface LoadingAssemblyResult {
  zeroFuel: { weight: number; moment: number; cg: number };
  knots: LoadingPathKnot[];
}

function assemblyFields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(value, key))) {
    throw new TypeError('Unexpected loading assembly fields');
  }
}
function assemblyRows(value: unknown, low: number, high: number): asserts value is unknown[] {
  if (!Array.isArray(value) || value.length < low || value.length > high) {
    throw new RangeError(`Loading assembly requires ${low}..${high} rows`);
  }
}
function assemblyID(value: unknown): string {
  if (typeof value !== 'string' || value.length<1 || value.length>48 || !/[A-Za-z0-9]/.test(value[0]) || /[^A-Za-z0-9_.-]/.test(value)) {
    throw new TypeError('Invalid loading assembly identifier');
  }
  return value;
}

/** Fixed loads and explicit usable tank fuel; no inferred schedule or authority. */
export function buildLoadingPath(
  empty: Readonly<LoadingAssemblyEmpty>,
  stations: ReadonlyArray<Readonly<LoadingAssemblyStation>>,
  tanks: ReadonlyArray<Readonly<LoadingAssemblyTank>>,
  states: ReadonlyArray<Readonly<LoadingAssemblyState>>
): LoadingAssemblyResult {
  assemblyFields(empty, ['weight', 'moment']);
  let base = resolveEmptyCondition(empty.weight, { moment: empty.moment });
  assemblyRows(stations, 0, 32);
  const seen = new Set<string>();
  let { weight, moment } = base;
  for (const row of stations) {
    assemblyFields(row, ['id', 'weight', 'arm']);
    const id = assemblyID(row.id);
    if (seen.has(id)) throw new RangeError('Station identifiers must be unique');
    seen.add(id);
    const mass = number(row.weight), arm = number(row.arm);
    if (mass < 0) throw new RangeError('Station weights must be nonnegative');
    weight = resolvedAdd(weight, mass);
    moment = resolvedAdd(moment, resolvedProduct(mass, arm));
  }
  base = resolveEmptyCondition(weight, { moment });
  type Tank = { capacity: number; density: number; arm?: number; curve?: LoadingAssemblyFuelPoint[] };
  assemblyRows(tanks, 0, 8);
  const definitions = new Map<string, Tank>();
  for (const row of tanks) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('Invalid tank');
    const hasArm = Object.prototype.hasOwnProperty.call(row, 'arm');
    assemblyFields(row, ['id', 'capacity', 'density', hasArm ? 'arm' : 'curve']);
    const id = assemblyID(row.id);
    if (definitions.has(id)) throw new RangeError('Tank identifiers must be unique');
    const capacity = number(row.capacity), density = number(row.density);
    if (capacity < 0 || density <= 0) throw new RangeError('Invalid tank capacity or density');
    const tank: Tank = { capacity, density };
    if (hasArm) tank.arm = number(row.arm);
    else {
      assemblyRows(row.curve, 2, 128);
      const curve = row.curve.map(point => {
        assemblyFields(point, ['gallons', 'moment']);
        return { gallons: number(point.gallons), moment: number(point.moment) };
      }).sort((a, b) => a.gallons - b.gallons);
      if (curve[0].gallons !== 0 || curve[0].moment !== 0 || curve[curve.length - 1].gallons !== capacity ||
          curve.some((point, i) => i > 0 && point.gallons <= curve[i - 1].gallons)) {
        throw new RangeError('Fuel curve must span zero to capacity with distinct quantities and zero initial moment');
      }
      tank.curve = curve;
    }
    definitions.set(id, tank);
  }
  assemblyRows(states, 2, 128);
  const path: { progress: number; fuel: Map<string, number> }[] = [];
  for (const row of states) {
    assemblyFields(row, ['progress', 'fuel']);
    assemblyFields(row.fuel, [...definitions.keys()]);
    const progress = number(row.progress), fuel = new Map<string, number>();
    for (const [id, tank] of definitions) {
      const gallons = number(row.fuel[id]);
      if (gallons < 0 || gallons > tank.capacity) throw new RangeError('Fuel must be between zero and usable capacity');
      fuel.set(id, gallons);
    }
    const previous = path[path.length - 1];
    if (previous && (progress <= previous.progress || [...fuel].some(([id, gallons]) => gallons > previous.fuel.get(id)!))) {
      throw new RangeError('Progress must increase and every tank quantity must be nonincreasing');
    }
    path.push({ progress, fuel });
  }
  if (path[0].progress !== 0 || path[path.length - 1].progress !== 1) {
    throw new RangeError('Fuel states must include progress 0 and 1');
  }
  function fuelMoment(tank: Tank, gallons: number): number {
    if (tank.arm !== undefined) return resolvedProduct(resolvedProduct(gallons, tank.density), tank.arm);
    const curve = tank.curve!;
    for (let i = 0; i < curve.length - 1; i++) {
      const low = curve[i], high = curve[i + 1];
      if (gallons === low.gallons) return low.moment;
      if (gallons === high.gallons) return high.moment;
      if (low.gallons < gallons && gallons < high.gallons) {
        return mix(low.moment, high.moment, number((gallons - low.gallons) / (high.gallons - low.gallons)));
      }
    }
    throw new RangeError('Fuel curve has no applicable interval');
  }
  const knots: LoadingPathKnot[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const start = path[i], end = path[i + 1];
    const splits = new Map<number, Map<string, number>>([[0, new Map()], [1, new Map()]]);
    for (const [id, tank] of definitions) {
      const first = start.fuel.get(id)!, last = end.fuel.get(id)!;
      for (const point of tank.curve || []) {
        const gallons = point.gallons;
        if (last < gallons && gallons < first) {
          const fraction = number((gallons - first) / number(last - first));
          if (!(0 < fraction && fraction < 1)) throw new RangeError('Fuel split loses numerical resolution');
          const split = splits.get(fraction) || new Map<string, number>();
          if (split.has(id) && split.get(id) !== gallons) throw new RangeError('Fuel splits lose numerical resolution');
          split.set(id, gallons); splits.set(fraction, split);
        }
      }
    }
    let previous: number | undefined;
    for (const [fraction, crossings] of [...splits].sort(([a], [b]) => a - b)) {
      let progress: number, fuel: Map<string, number>;
      if (fraction === 0) { progress = start.progress; fuel = start.fuel; }
      else if (fraction === 1) { progress = end.progress; fuel = end.fuel; }
      else {
        progress = mix(start.progress, end.progress, fraction);
        if (!(start.progress < progress && progress < end.progress)) throw new RangeError('Fuel progress loses numerical resolution');
        fuel = new Map([...definitions.keys()].map(id => [id, mix(start.fuel.get(id)!, end.fuel.get(id)!, fraction)]));
      }
      if (previous !== undefined && progress <= previous) throw new RangeError('Fuel splits lose numerical resolution');
      previous = progress;
      for (const [id, gallons] of crossings) {
        if (fuel.get(id) !== gallons) throw new RangeError('Fuel curve crossing loses numerical resolution');
      }
      let { weight, moment } = base;
      for (const [id, tank] of definitions) {
        const gallons = fuel.get(id)!;
        weight = resolvedAdd(weight, resolvedProduct(gallons, tank.density));
        moment = resolvedAdd(moment, fuelMoment(tank, gallons));
      }
      const knot = { progress, weight, moment }, last = knots[knots.length - 1];
      if (last && progress === last.progress) {
        if (last.weight !== weight || last.moment !== moment) throw new RangeError('Shared fuel state loses numerical resolution');
      } else {
        knots.push(knot);
        if (knots.length > 256) throw new RangeError('Loading assembly exceeds 256 knots');
      }
    }
  }
  return { zeroFuel: base, knots };
}

export type LoadingMaximum = { maximum: number; notApplicable?: never } | { notApplicable: string; maximum?: never };
export interface LoadingConstrainedStation extends LoadingAssemblyStation { limit: LoadingMaximum }
export interface LoadingStationGroup { id: string; stationIds: ReadonlyArray<string>; maximum: number }
export interface LoadingFuelRule { id: string; tankIds: ReadonlyArray<string>; maximumImbalance: number }
export type LoadingPhase = 'ramp' | 'takeoff' | 'landing' | 'zeroFuel';
export interface LoadingEvaluationInput {
  empty: Readonly<LoadingAssemblyEmpty>;
  stations: ReadonlyArray<Readonly<LoadingConstrainedStation>>;
  tanks: ReadonlyArray<Readonly<LoadingAssemblyTank>>;
  states: ReadonlyArray<Readonly<LoadingAssemblyState>>;
  envelope: ReadonlyArray<Readonly<LoadingPathEnvelopeRow>>;
  stationGroups: ReadonlyArray<Readonly<LoadingStationGroup>>;
  fuelRules: ReadonlyArray<Readonly<LoadingFuelRule>>;
  phaseLimits: Readonly<Record<LoadingPhase, LoadingMaximum>>;
  takeoffProgress: number;
}
export interface LoadingMassMargin {
  weight: number; maximum: number | null; margin: number | null;
  notApplicable: string | null; withinLimit: boolean;
}
export interface LoadingEvaluationResult extends LoadingAssemblyResult {
  withinLimits: boolean;
  envelope: LoadingPathResult;
  phaseConditions: (LoadingMassMargin & {phase: LoadingPhase; moment: number; cg: number})[];
  stationMargins: (LoadingMassMargin & {id: string})[];
  groupMargins: (LoadingMassMargin & {id: string})[];
  fuelRuleMargins: {id: string; progress: number; maximum: number; imbalance: number; margin: number; withinLimit: boolean}[];
}

/** Evaluate supplied numerical constraints; source/completeness/flight policy stays outside. */
export function evaluateLoading(value: Readonly<LoadingEvaluationInput>): LoadingEvaluationResult {
  assemblyFields(value, ['empty','stations','tanks','states','envelope','stationGroups','fuelRules','phaseLimits','takeoffProgress']);
  assemblyRows(value.stations, 0, 32);
  const stations = value.stations.map(row => {
    assemblyFields(row, ['id','weight','arm','limit']);
    return { id: row.id, weight: row.weight, arm: row.arm };
  });
  const assembled = buildLoadingPath(value.empty, stations, value.tanks, value.states);
  const checked = evaluateLoadingPath(assembled.knots, value.envelope);
  const takeoff = number(value.takeoffProgress);
  if (!value.states.some(row => row.progress === takeoff)) throw new RangeError('Takeoff progress must name an entered fuel state');
  function maximum(raw: unknown): number {
    const result = number(raw);
    if (result < 0) throw new RangeError('Loading maximum must be nonnegative');
    return result;
  }
  function massMargin(weight: number, limit: LoadingMaximum): LoadingMassMargin {
    if (!limit || typeof limit !== 'object' || Array.isArray(limit)) throw new TypeError('Explicit loading limit required');
    if (Object.prototype.hasOwnProperty.call(limit, 'maximum')) {
      assemblyFields(limit, ['maximum']);
      const bound = maximum(limit.maximum), margin = number(bound - weight);
      return { weight, maximum: bound, margin, notApplicable: null, withinLimit: margin >= 0 };
    }
    assemblyFields(limit, ['notApplicable']);
    const reason = limit.notApplicable;
    // Match Python's whitespace set plus BOM, including C0 separators and NEL.
    if (typeof reason !== 'string' || reason.length < 1 || [...reason].length > 256 || !/[^\s\u0085\u001c-\u001f]/u.test(reason)) {
      throw new TypeError('Not-applicable reason must be nonblank and bounded');
    }
    return { weight, maximum: null, margin: null, notApplicable: reason, withinLimit: true };
  }
  const phases: LoadingPhase[] = ['ramp','takeoff','landing','zeroFuel'];
  assemblyFields(value.phaseLimits, phases);
  const {knots} = assembled;
  const conditions = { ramp: knots[0], takeoff: knots.find(row => row.progress === takeoff)!, landing: knots[knots.length-1], zeroFuel: assembled.zeroFuel };
  const phaseConditions = phases.map(phase => {
    const condition = conditions[phase], position = resolveEmptyCondition(condition.weight, {moment:condition.moment});
    return { phase, ...massMargin(position.weight,value.phaseLimits[phase]), moment:position.moment, cg:position.cg };
  });
  const stationMargins = stations.map((row,i) => ({ id:row.id, ...massMargin(row.weight,value.stations[i].limit) }));
  const stationWeights = new Map(stations.map(row => [row.id,row.weight]));
  function members(values: ReadonlyArray<string>, known: ReadonlySet<string>, bound: number): string[] {
    assemblyRows(values, 1, bound);
    const keys = values.map(assemblyID);
    if (new Set(keys).size !== keys.length || keys.some(key => !known.has(key))) throw new RangeError('Constraint members must be unique known identifiers');
    return keys;
  }
  assemblyRows(value.stationGroups, 0, 32);
  const groupMargins: LoadingEvaluationResult['groupMargins'] = [], groupIDs = new Set<string>();
  for (const row of value.stationGroups) {
    assemblyFields(row, ['id','stationIds','maximum']);
    const id = assemblyID(row.id);
    if (groupIDs.has(id)) throw new RangeError('Group identifiers must be unique');
    groupIDs.add(id);
    const keys = members(row.stationIds, new Set(stationWeights.keys()), 32);
    let total = 0;
    for (const key of keys) total = resolvedAdd(total, stationWeights.get(key)!);
    groupMargins.push({id,...massMargin(total,{maximum:maximum(row.maximum)})});
  }
  assemblyRows(value.fuelRules, 0, 16);
  const fuelRuleMargins: LoadingEvaluationResult['fuelRuleMargins'] = [], ruleIDs = new Set<string>();
  const tankIDs = new Set(value.tanks.map(row=>row.id));
  for (const row of value.fuelRules) {
    assemblyFields(row, ['id','tankIds','maximumImbalance']);
    const id = assemblyID(row.id);
    if (ruleIDs.has(id)) throw new RangeError('Fuel-rule identifiers must be unique');
    ruleIDs.add(id);
    const keys = members(row.tankIds, tankIDs, 8), bound = maximum(row.maximumImbalance);
    for (const state of value.states) {
      const amounts = keys.map(tank=>state.fuel[tank]), imbalance = number(Math.max(...amounts)-Math.min(...amounts)), margin = number(bound-imbalance);
      fuelRuleMargins.push({id,progress:state.progress,maximum:bound,imbalance,margin,withinLimit:margin >= 0});
    }
  }
  const withinLimits = checked.withinEnvelope && [...phaseConditions,...stationMargins,...groupMargins,...fuelRuleMargins].every(row=>row.withinLimit);
  return {withinLimits,...assembled,envelope:checked,phaseConditions,stationMargins,groupMargins,fuelRuleMargins};
}

export type MissionFuelInput = {
  mode: 'duration'; cruiseHours: number; cruiseGPH: number; taxiGallons: number;
  climbGallons: number; reserveMinutes: number; reserveGPH: number | null;
} | { mode: 'explicit'; rampGallons: number; taxiGallons: number; totalBurnGallons: number | null };
export interface MissionFuelResult {
  rampGallons: number; takeoffGallons: number; landingGallons: number | null;
  totalBurnGallons: number | null; taxiGallons: number; climbGallons: number | null;
  cruiseGallons: number | null; reserveGallons: number | null;
}

/** Explicit phase fuel only; no duration, rate, reserve or source is inferred. */
export function planMissionFuel(value: Readonly<MissionFuelInput>): MissionFuelResult {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !['duration','explicit'].includes(value.mode)) {
    throw new TypeError('An explicit mission fuel mode is required');
  }
  function quantity(raw: unknown, positive = false): number {
    const result = number(raw);
    if (result < 0 || (positive && result === 0)) throw new RangeError('Invalid mission fuel quantity, rate or duration');
    return result;
  }
  function product(a: number, b: number): number {
    const result = number(a * b);
    if (a > 0 && b > 0 && result === 0) throw new RangeError('Fuel arithmetic loses numerical resolution');
    return result;
  }
  function add(a: number, b: number): number {
    const result = number(a+b);
    if (a>0 && b>0 && (result===a || result===b)) throw new RangeError('Fuel arithmetic loses numerical resolution');
    return result;
  }
  if (value.mode === 'explicit') {
    assemblyFields(value, ['mode','rampGallons','taxiGallons','totalBurnGallons']);
    const ramp = quantity(value.rampGallons), taxi = quantity(value.taxiGallons);
    const burn = value.totalBurnGallons === null ? null : quantity(value.totalBurnGallons);
    if (taxi > ramp || (burn !== null && !(taxi <= burn && burn <= ramp))) throw new RangeError('Taxi must not exceed total burn or carried fuel');
    return {rampGallons:ramp,takeoffGallons:number(ramp-taxi),landingGallons:burn===null?null:number(ramp-burn),
      totalBurnGallons:burn,taxiGallons:taxi,climbGallons:null,cruiseGallons:null,reserveGallons:null};
  }
  assemblyFields(value, ['mode','cruiseHours','cruiseGPH','taxiGallons','climbGallons','reserveMinutes','reserveGPH']);
  const hours = quantity(value.cruiseHours,true), rate = quantity(value.cruiseGPH,true), taxi = quantity(value.taxiGallons), climb = quantity(value.climbGallons), minutes = quantity(value.reserveMinutes);
  const reserveRate = value.reserveGPH===null?null:quantity(value.reserveGPH,true);
  if (minutes>0 && reserveRate===null) throw new RangeError('Positive reserve duration requires an explicit rate');
  const reserveHours = number(minutes/60);
  if (minutes>0 && reserveHours===0) throw new RangeError('Fuel arithmetic loses numerical resolution');
  const cruise = product(hours,rate), reserve = minutes===0?0:product(reserveHours,reserveRate!);
  const burn = add(add(taxi,climb),cruise), ramp = add(burn,reserve);
  return {rampGallons:ramp,takeoffGallons:number(ramp-taxi),landingGallons:reserve,
    totalBurnGallons:burn,taxiGallons:taxi,climbGallons:climb,cruiseGallons:cruise,reserveGallons:reserve};
}
