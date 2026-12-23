import { describe, it, expect } from "vitest";
import { staticStationRanges } from "../weight-balance-ranges";
import { evaluateLoadingPath } from "../weight-balance-path";
const envelope = [
  { weight: 1000, forward: 10, aft: 22 },
  { weight: 1500, forward: 10, aft: 22 },
  { weight: 2000, forward: 15, aft: 22 },
];
describe("Static station ranges", () => {
  it("finds interior-only intervals when the starting load fails", () => {
    const ranges = staticStationRanges({
      fixed: { weight: 1200, moment: 36000 },
      arm: 0,
      maximumLoad: 800,
      maximumWeight: 2000,
      envelope,
    });
    expect(ranges.length).toBeGreaterThan(0);
    expect(ranges[0].minimum).toBeGreaterThan(0);
    expect(ranges[0].maximum).toBeGreaterThan(ranges[0].minimum);
  });
  it("matches independent samples, includes station/gross limits and preserves input", () => {
    for (const arm of [-10, 0, 10, 18, 30, 60])
      for (const moment of [9000, 18000, 25000, 36000]) {
        const input = {
          fixed: { weight: 1200, moment },
          arm,
          maximumLoad: 650,
          maximumWeight: 1900,
          envelope,
        };
        const before = JSON.stringify(input),
          ranges = staticStationRanges(input);
        const valid = (x: number) => {
          const weight = 1200 + x,
            cg = (moment + arm * x) / weight;
          const forward = weight <= 1500 ? 10 : 10 + (weight - 1500) * 0.01;
          return cg >= forward && cg <= 22 && weight <= 1900 && x <= 650;
        };
        for (const r of ranges) {
          expect(valid(r.minimum)).toBe(true);
          expect(valid(r.maximum)).toBe(true);
        }
        for (let x = 0; x <= 650; x += 0.5) {
          if (valid(x))
            expect(
              ranges.some(
                (r) => x >= r.minimum - 0.10001 && x <= r.maximum + 0.10001,
              ),
            ).toBe(true);
        }
        expect(JSON.stringify(input)).toBe(before);
      }
  });
  it("retains singleton tangencies and disjoint intervals", () => {
    expect(
      staticStationRanges({
        fixed: { weight: 1000, moment: 7500 },
        arm: 30,
        maximumLoad: 1000,
        maximumWeight: 2000,
        envelope: [
          { weight: 1000, forward: 10, aft: 25 },
          { weight: 2000, forward: 20, aft: 25 },
        ],
      }),
    ).toEqual([{ minimum: 500, maximum: 500 }]);
    expect(
      staticStationRanges({
        fixed: { weight: 1000, moment: 15000 },
        arm: 15,
        maximumLoad: 1000,
        maximumWeight: 2000,
        envelope: [
          { weight: 1000, forward: 10, aft: 25 },
          { weight: 1500, forward: 20, aft: 25 },
          { weight: 2000, forward: 10, aft: 25 },
        ],
      }),
    ).toEqual([
      { minimum: 0, maximum: 250 },
      { minimum: 750, maximum: 1000 },
    ]);
  });
  it("rejects invalid inputs and preserves zero capacity", () => {
    const input = {
      fixed: { weight: 1200, moment: 18000 },
      arm: 0,
      maximumLoad: 0,
      maximumWeight: 1900,
      envelope,
    };
    expect(staticStationRanges(input)).toEqual([{ minimum: 0, maximum: 0 }]);
    expect(() => staticStationRanges({ ...input, arm: NaN })).toThrow();
    expect(() => staticStationRanges({ ...input, envelope: [] })).toThrow();
    expect(staticStationRanges({ ...input, maximumWeight: 1100 })).toEqual([]);
  });
});
