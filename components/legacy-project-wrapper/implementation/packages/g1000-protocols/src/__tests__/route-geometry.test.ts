import { describe, expect, it } from 'vitest';
import { computeRouteBearingDeg, computeRouteDistanceNm } from '../formats/adapters';
import type { FlightPlan, FlightPlanLeg } from '../api/schema';

const leg = (latitude_deg?: number, longitude_deg?: number): FlightPlanLeg => ({
  sequence: 1,
  waypoint: { id: 'fixture', type: 'user', latitude_deg, longitude_deg },
});
const plan = (...legs: FlightPlanLeg[]): FlightPlan => ({
  id: 'fixture', segments: [{ type: 'enroute', legs }],
});

describe('flight-plan adapters use the common navigation contract', () => {
  it('sums consecutive legs across segments and preserves true initial bearing', () => {
    const route = plan(leg(0, 0), leg(0, 1));
    route.segments.push({ type: 'arrival', legs: [leg(0, 2)] });
    expect(computeRouteDistanceNm(route)).toBeCloseTo(120.08092146523746, 9);
    expect(computeRouteBearingDeg(leg(0, 0), leg(0, 1))).toBe(90);
  });

  it('preserves absent-coordinate behavior without inventing a shortcut leg', () => {
    expect(computeRouteDistanceNm(plan())).toBe(0);
    expect(computeRouteDistanceNm(plan(leg(0, 0)))).toBe(0);
    expect(computeRouteDistanceNm(plan(leg(0, 0), leg(undefined, 1), leg(0, 2)))).toBe(0);
    expect(computeRouteBearingDeg(leg(0, 0), leg(0))).toBeUndefined();
  });

  it('preserves navigation vector roundoff-antipodal-point-distance', () => {
    // Component-owned navigation oracle, including its 1e-6 NM tolerance.
    const actual = computeRouteDistanceNm(plan(leg(-44.996, 0), leg(44.996, 180)));
    expect(Math.abs(actual - 10807.282931871372)).toBeLessThanOrEqual(1e-6);
  });

  it.each([[Number.NaN, 0], [0, Number.POSITIVE_INFINITY], [91, 0], [0, 181]])(
    'refuses invalid complete coordinate (%s, %s)', (latitude, longitude) => {
      expect(() => computeRouteDistanceNm(plan(leg(0, 0), leg(latitude, longitude))))
        .toThrow(RangeError);
      expect(() => computeRouteBearingDeg(leg(latitude, longitude), leg(0, 0)))
        .toThrow(RangeError);
    },
  );
});
