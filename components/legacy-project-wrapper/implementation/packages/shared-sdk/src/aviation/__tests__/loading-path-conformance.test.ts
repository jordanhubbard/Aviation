import { assertConformanceVectorCopy } from './conformance-contract.js';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planMissionFuel, evaluateLoading, buildLoadingPath, resolveEmptyCondition, evaluateLoadingPath, type LoadingPathKnot, type LoadingPathEnvelopeRow } from '../weight-balance.js';

interface Case {
  name: string;
  knots: LoadingPathKnot[];
  envelope: LoadingPathEnvelopeRow[];
  withinEnvelope: boolean;
  witness?: number;
  endpointPass?: boolean;
}
const packaged = new URL('../../../conformance/loading-path.json', import.meta.url);
const authority = new URL('../../../../../../../../components/aviation-weight-balance/acceptance/loading-path-vectors.json', import.meta.url);
const cases = (JSON.parse(readFileSync(packaged, 'utf8')) as { cases: Case[] }).cases;

describe('continuous loading path Component conformance', () => {
  it('distributes the exact Component-owned synthetic vectors', () => {
    expect(() => assertConformanceVectorCopy(packaged, authority)).not.toThrow();
  });
  it.each(cases)('$name', c => {
    const result = evaluateLoadingPath(c.knots, c.envelope);
    expect(result.withinEnvelope).toBe(c.withinEnvelope);
    if (c.endpointPass) {
      expect(result.checks[0].withinEnvelope).toBe(true);
      expect(result.checks[result.checks.length - 1].withinEnvelope).toBe(true);
    }
    if (c.witness !== undefined) {
      expect(result.checks.some(p => p.progress === c.witness && !p.withinEnvelope)).toBe(true);
    }
  });
});

describe('empty-condition Component conformance', () => {
  const path = new URL('../../../conformance/empty-condition.json', import.meta.url);
  const authority = new URL('../../../../../../../../components/aviation-weight-balance/acceptance/empty-condition-vectors.json', import.meta.url);
  const vectors = JSON.parse(readFileSync(path, 'utf8'));
  it('distributes the exact Component-owned empty-condition vectors', () => {
    expect(() => assertConformanceVectorCopy(path, authority)).not.toThrow();
  });
  it.each(vectors.cases)('$name', (c: {weight:number;position:{arm:number}|{moment:number};expected:unknown}) => {
    expect(resolveEmptyCondition(c.weight,c.position)).toEqual(c.expected);
  });
  it.each(vectors.invalid)('rejects ambiguous/nonfinite input %#', (c: {weight:number;position:{arm:number}|{moment:number}}) => {
    expect(() => resolveEmptyCondition(c.weight,c.position)).toThrow();
  });
});

describe('explicit loading assembly Component conformance', () => {
  it('refuses lost nonzero loading contributions from the shared negative vectors',()=>{
    const vectors=JSON.parse(readFileSync(new URL('../../../conformance/loading-assembly.json',import.meta.url),'utf8'));
    for(const c of vectors.invalid)expect(()=>buildLoadingPath(c.empty,c.stations,c.tanks,c.states),c.name).toThrow();
  });

  const path = new URL('../../../conformance/loading-assembly.json', import.meta.url);
  const authority = new URL('../../../../../../../../components/aviation-weight-balance/acceptance/loading-assembly-vectors.json', import.meta.url);
  const cases = JSON.parse(readFileSync(path, 'utf8')).cases;
  it('distributes the exact Component-owned loading assembly vectors', () => {
    expect(() => assertConformanceVectorCopy(path, authority)).not.toThrow();
  });
  it.each(cases)('$name', c => {
    const original = structuredClone(c);
    const result = buildLoadingPath(c.empty, c.stations, c.tanks, c.states);
    expect(result).toEqual(c.expected);
    expect(c).toEqual(original);
    if (c.envelope) {
      const checked = evaluateLoadingPath(result.knots, c.envelope);
      expect(checked.withinEnvelope).toBe(c.withinEnvelope);
      expect(checked.checks[0].withinEnvelope).toBe(true);
      expect(checked.checks.at(-1)!.withinEnvelope).toBe(true);
      expect(checked.checks.some(k => k.progress === .5 && !k.withinEnvelope)).toBe(true);
    }
  });
});

describe('complete-input loading constraint Component conformance', () => {
  const path = new URL('../../../conformance/loading-constraints.json', import.meta.url);
  const authority = new URL('../../../../../../../../components/aviation-weight-balance/acceptance/loading-constraints-vectors.json', import.meta.url);
  const cases = JSON.parse(readFileSync(path, 'utf8')).cases;
  it('distributes the exact Component-owned loading constraint vectors', () => {
    expect(() => assertConformanceVectorCopy(path, authority)).not.toThrow();
  });
  it.each(cases)('$name', c => {
    const original = structuredClone(c), result = evaluateLoading(c.input), expected = c.expected;
    expect(c).toEqual(original);
    expect(result.withinLimits).toBe(expected.withinLimits);
    expect(result.envelope.withinEnvelope).toBe(expected.withinEnvelope);
    if (expected.interiorWitness !== undefined) {
      expect(result.envelope.checks[0].withinEnvelope).toBe(true);
      expect(result.envelope.checks.at(-1)!.withinEnvelope).toBe(true);
      expect(result.envelope.checks.some(k=>k.progress === expected.interiorWitness && !k.withinEnvelope)).toBe(true);
    }
    expect(Object.fromEntries(result.phaseConditions.map(p=>[p.phase,p.weight]))).toEqual(expected.phaseWeights);
    expect(Object.fromEntries(result.phaseConditions.map(p=>[p.phase,p.moment]))).toEqual(expected.phaseMoments);
    expect(Object.fromEntries(result.phaseConditions.map(p=>[p.phase,p.margin]))).toEqual(expected.phaseMargins);
    expect(Object.fromEntries(result.stationMargins.map(p=>[p.id,p.margin]))).toEqual(expected.stationMargins);
    expect(Object.fromEntries(result.groupMargins.map(p=>[p.id,p.margin]))).toEqual(expected.groupMargins);
    expect(result.fuelRuleMargins.map(p=>p.margin)).toEqual(expected.fuelRuleMargins);
  });
});

describe('mission fuel Component conformance', () => {
  const path = new URL('../../../conformance/mission-fuel.json', import.meta.url);
  const authority = new URL('../../../../../../../../components/aviation-weight-balance/acceptance/mission-fuel-vectors.json', import.meta.url);
  const cases = JSON.parse(readFileSync(path, 'utf8')).cases;
  it('distributes the exact Component-owned mission fuel vectors', () => expect(() => assertConformanceVectorCopy(path, authority)).not.toThrow());
  it.each(cases)('$name',c=>{const original=structuredClone(c);expect(planMissionFuel(c.input)).toEqual(c.expected);expect(c).toEqual(original)});
});
