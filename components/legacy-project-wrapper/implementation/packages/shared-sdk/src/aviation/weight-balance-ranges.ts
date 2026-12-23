/** Static, constant-arm single-station W&B ranges. No aircraft authority. */
import {
  evaluateLoadingPath,
  type LoadingPathEnvelopeRow,
} from "./weight-balance-path.js";
export interface StaticStationRangeInput {
  fixed: { weight: number; moment: number };
  arm: number;
  maximumLoad: number;
  maximumWeight: number;
  envelope: readonly LoadingPathEnvelopeRow[];
}
export interface StaticStationRange {
  minimum: number;
  maximum: number;
}
export function staticStationRanges(
  input: StaticStationRangeInput,
): StaticStationRange[] {
  const { fixed, arm, maximumLoad, maximumWeight, envelope } = input;
  if (
    ![fixed.weight, fixed.moment, arm, maximumLoad, maximumWeight].every(
      Number.isFinite,
    ) ||
    fixed.weight <= 0 ||
    fixed.weight > 1e6 ||
    maximumLoad < 0 ||
    maximumLoad > 1e6 ||
    maximumWeight <= 0 ||
    maximumWeight > 1e6 ||
    Math.abs(arm) > 1e6 ||
    Math.abs(fixed.moment) > 1e12
  )
    throw new RangeError("Bounded finite station range inputs required");
  const point = (x: number) => ({
    weight: fixed.weight + x,
    moment: fixed.moment + arm * x,
  });
  const checked = (lo: number, hi = lo) =>
    evaluateLoadingPath(
      [
        { progress: 0, ...point(lo) },
        { progress: 1, ...point(hi) },
      ],
      envelope,
    ).withinEnvelope;
  checked(0); // Validate the complete envelope even if the supplied range is empty.
  const rows = [...envelope].sort((a, b) => a.weight - b.weight);
  const maximum = Math.min(maximumLoad, maximumWeight - fixed.weight);
  if (maximum < 0) return [];
  type Polynomial = [number, number, number];
  const value = ([a, b, c]: Polynomial, x: number) => (a * x + b) * x + c;
  function roots([a, b, c]: Polynomial): number[] {
    if (a === 0) return b === 0 ? [] : [-c / b];
    const d = b * b - 4 * a * c;
    if (!Number.isFinite(d))
      throw new RangeError("Station range arithmetic unresolved");
    if (d < 0) return [];
    if (d === 0) return [-b / (2 * a)];
    const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(d));
    return [q / a, c / q];
  }
  const answer: StaticStationRange[] = [];
  for (let i = 1; i < rows.length; i++) {
    const low = rows[i - 1],
      high = rows[i];
    const lo = Math.max(0, low.weight - fixed.weight),
      hi = Math.min(maximum, high.weight - fixed.weight);
    if (hi < lo) continue;
    const polynomials: Polynomial[] = (["forward", "aft"] as const).map(
      (side) => {
        const slope = (high[side] - low[side]) / (high.weight - low.weight);
        const intercept = low[side] - slope * low.weight;
        const sign = side === "forward" ? -1 : 1;
        return [
          sign * slope,
          sign * (intercept + 2 * slope * fixed.weight - arm),
          sign *
            (intercept * fixed.weight +
              slope * fixed.weight ** 2 -
              fixed.moment),
        ];
      },
    );
    if (!polynomials.flat().every(Number.isFinite)) throw new RangeError("Station range coefficients unresolved");
    const split = [
      ...new Set([
        lo,
        hi,
        ...polynomials
          .flatMap(roots)
          .filter((x) => Number.isFinite(x) && x > lo && x < hi),
      ]),
    ].sort((a, b) => a - b);
    const pieces =
      split.length === 1
        ? [[lo, hi]]
        : split.slice(1).map((end, j) => [split[j], end]);
    // A tangent clearance may admit only a single representable load.
    const candidates = [...pieces, ...split.map((x) => [x, x])].sort(
      (a, b) => a[0] - b[0] || a[1] - b[1],
    );
    for (const [start, end] of candidates) {
      if (
        start === end
          ? !checked(start)
          : !polynomials.every((p) => value(p, (start + end) / 2) >= 0)
      )
        continue;
      let minimum = Math.max(0, Math.ceil(start * 10 - 1e-8) / 10);
      let upper = Math.floor(end * 10 + 1e-8) / 10;
      // Root rounding never grants an outward endpoint. The common evaluator decides.
      for (let j = 0; minimum <= upper && !checked(minimum) && j < 3; j++)
        minimum = Math.round((minimum + 0.1) * 10) / 10;
      for (
        let j = 0;
        minimum <= upper && (!checked(upper) || upper > maximum) && j < 3;
        j++
      )
        upper = Math.round((upper - 0.1) * 10) / 10;
      if (minimum > upper) continue;
      if (!checked(minimum, upper) || minimum < lo || upper > hi)
        throw new RangeError("Station range endpoints unresolved");
      const last = answer[answer.length - 1];
      if (last && minimum <= last.maximum)
        last.maximum = Math.max(last.maximum, upper);
      else answer.push({ minimum, maximum: upper });
    }
  }
  return answer;
}
