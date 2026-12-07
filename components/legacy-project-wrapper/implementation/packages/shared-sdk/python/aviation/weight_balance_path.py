"""Continuous envelope containment for an explicitly supplied linear loading path.

Pure arithmetic only. This does not establish aircraft or flight authority.
"""
from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any


def _number(value: Any) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("loading path values must be finite numbers")
    try:
        result = float(value)
    except (ValueError, OverflowError) as exc:
        raise ValueError("loading path values must be finite numbers") from exc
    if not math.isfinite(result):
        raise ValueError("loading path arithmetic must remain finite")
    return result


def _rows(values: Sequence[Mapping[str, float]], keys: tuple[str, ...]) -> list[dict[str, float]]:
    if not isinstance(values, (list, tuple)) or not 2 <= len(values) <= 256:
        raise ValueError("loading path and envelope require 2..256 rows")
    result = []
    for row in values:
        if not isinstance(row, Mapping) or set(row) != set(keys):
            raise ValueError("unexpected loading path or envelope fields")
        result.append({key: _number(row[key]) for key in keys})
    return result


def _mix(low: float, high: float, fraction: float) -> float:
    return _number(low + _number(high - low) * fraction)


def evaluate_loading_path(
    knots: Sequence[Mapping[str, float]], envelope: Sequence[Mapping[str, float]]
) -> dict[str, Any]:
    """Check all linear-path intervals using quadratic clearance extrema.

    Input/output keys match the portable TypeScript operation. No sampling grid or
    tolerance converts an unproved or outside condition into a passing condition.
    """
    path = _rows(knots, ("progress", "weight", "moment"))
    rows = sorted(_rows(envelope, ("weight", "forward", "aft")), key=lambda r: r["weight"])
    if path[0]["progress"] != 0 or path[-1]["progress"] != 1:
        raise ValueError("loading path must include progress 0 and 1")
    if any(r["weight"] <= 0 for r in path + rows):
        raise ValueError("loading weights must be positive")
    if any(b["progress"] <= a["progress"] for a, b in zip(path, path[1:])):
        raise ValueError("loading progress must be strictly increasing")
    if any(b["weight"] <= a["weight"] for a, b in zip(rows, rows[1:])):
        raise ValueError("envelope weights must be distinct")
    if any(r["forward"] > r["aft"] for r in rows):
        raise ValueError("forward limit must not exceed aft limit")

    def limits(weight: float) -> dict[str, float] | None:
        for low, high in zip(rows, rows[1:]):
            if low["weight"] <= weight <= high["weight"]:
                t = _number((weight - low["weight"]) / (high["weight"] - low["weight"]))
                return {key: _mix(low[key], high[key], t) for key in ("forward", "aft")}
        return None

    checks: dict[float, dict[str, Any]] = {}

    def check(progress: float, weight: float, moment: float) -> None:
        bound = limits(weight)
        within = False
        if bound is not None:
            forward = _number(bound["forward"] * weight)
            aft = _number(bound["aft"] * weight)
            within = forward <= moment <= aft
        value = dict(progress=progress, weight=weight, moment=moment,
                     cg=_number(moment / weight), limits=bound, withinEnvelope=within)
        # A collision may be the common endpoint of adjacent intervals. Refuse
        # incompatible witnesses rather than dropping an interval's calculation.
        if progress in checks and checks[progress] != value:
            raise ValueError("loading path witnesses lose numerical resolution")
        checks[progress] = value
        if len(checks) > 4096:
            raise ValueError("loading path exceeds 4096 witnesses")

    for knot in path:
        check(knot["progress"], knot["weight"], knot["moment"])

    for start, end in zip(path, path[1:]):
        dw = _number(end["weight"] - start["weight"])
        fractions = {0.0, 1.0}
        crossing_weights = {}
        if dw:
            for row in rows:
                if min(start["weight"], end["weight"]) < row["weight"] < max(start["weight"], end["weight"]):
                    t = _number((row["weight"] - start["weight"]) / dw)
                    if not 0 < t < 1:
                        raise ValueError("envelope split loses numerical resolution")
                    if t in crossing_weights and crossing_weights[t] != row["weight"]:
                        raise ValueError("envelope splits lose numerical resolution")
                    crossing_weights[t] = row["weight"]
                    fractions.add(t)

        def point(t: float) -> tuple[float, float, float]:
            if t == 0:
                return start["progress"], start["weight"], start["moment"]
            if t == 1:
                return end["progress"], end["weight"], end["moment"]
            p = _mix(start["progress"], end["progress"], t)
            if not start["progress"] < p < end["progress"]:
                raise ValueError("interior witness loses numerical resolution")
            return p, _mix(start["weight"], end["weight"], t), _mix(start["moment"], end["moment"], t)

        ordered = sorted(fractions)
        for t in ordered:
            witness = point(t)
            if t in crossing_weights and witness[1] != crossing_weights[t]:
                raise ValueError("envelope crossing loses numerical resolution")
            check(*witness)
        for left, right in zip(ordered, ordered[1:]):
            p0, w0, m0 = point(left)
            p1, w1, m1 = point(right)
            if p0 >= p1:
                raise ValueError("loading path split loses numerical resolution")
            low, high = limits(w0), limits(w1)
            if low is None or high is None:
                continue  # Endpoint witnesses already disprove full coverage.
            weight_delta, moment_delta = _number(w1-w0), _number(m1-m0)
            for side in ("forward", "aft"):
                limit_delta = _number(high[side] - low[side])
                # M - limit(W)*W is quadratic in interval-local progress.
                linear = _number(moment_delta - _number(low[side]*weight_delta) - _number(limit_delta*w0))
                quadratic = _number(-limit_delta*weight_delta)
                if quadratic:
                    vertex = _number((-linear / quadratic) / 2)
                    if 0 < vertex < 1:
                        t = _mix(left, right, vertex)
                        if not left < t < right:
                            raise ValueError("clearance vertex loses numerical resolution")
                        check(*point(t))
    result = sorted(checks.values(), key=lambda c: c["progress"])
    return dict(withinEnvelope=all(c["withinEnvelope"] for c in result), checks=result)


def _resolved_add(first, second):
    result=_number(first+second)
    if first!=0 and second!=0 and (result==first or result==second):
        raise ValueError("loading addition loses numerical resolution")
    return result


def _resolved_product(first, second):
    result=_number(first*second)
    if first!=0 and second!=0 and result==0:
        raise ValueError("loading product loses numerical resolution")
    return result


def resolve_empty_condition(weight: float, position: Mapping[str, float]) -> dict[str, float]:
    """Normalize one explicitly declared empty arm or moment; no authority claim."""
    weight = _number(weight)
    if weight <= 0 or not isinstance(position, Mapping) or set(position) not in ({"arm"}, {"moment"}):
        raise ValueError("positive empty weight and exactly one arm or moment are required")
    moment = _resolved_product(weight, _number(position["arm"])) if "arm" in position else _number(position["moment"])
    cg=_number(moment/weight)
    if moment!=0 and cg==0:raise ValueError("empty CG loses numerical resolution")
    return dict(weight=weight, moment=moment, cg=cg)



def _assembly_fields(value, keys):
    if not isinstance(value, Mapping) or set(value) != set(keys):
        raise ValueError("unexpected loading assembly fields")

def _assembly_rows(values, low, high):
    if not isinstance(values, (list, tuple)) or not low <= len(values) <= high:
        raise ValueError(f"loading assembly requires {low}..{high} rows")

def _assembly_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,47}", value):
        raise ValueError("invalid loading assembly identifier")
    return value


def build_loading_path(
    empty: Mapping[str, float], stations: Sequence[Mapping[str, Any]],
    tanks: Sequence[Mapping[str, Any]], states: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """Assemble fixed station loading and explicit nonincreasing usable tank fuel.

    All geometry is supplied. This neither infers a burn schedule nor admits
    source, station/group/phase limits, datum or empty-fuel conventions.
    """
    _assembly_fields(empty, ("weight", "moment"))
    base = resolve_empty_condition(empty["weight"], {"moment": empty["moment"]})
    _assembly_rows(stations, 0, 32)
    seen = set()
    weight, moment = base["weight"], base["moment"]
    for row in stations:
        _assembly_fields(row, ("id", "weight", "arm"))
        key = _assembly_id(row["id"])
        if key in seen:
            raise ValueError("station identifiers must be unique")
        seen.add(key)
        mass, arm = _number(row["weight"]), _number(row["arm"])
        if mass < 0:
            raise ValueError("station weights must be nonnegative")
        weight = _resolved_add(weight, mass)
        moment = _resolved_add(moment, _resolved_product(mass, arm))
    base = resolve_empty_condition(weight, {"moment": moment})

    _assembly_rows(tanks, 0, 8)
    definitions = {}
    for row in tanks:
        if not isinstance(row, Mapping) or set(row) not in (
            {"id", "capacity", "density", "arm"}, {"id", "capacity", "density", "curve"}
        ):
            raise ValueError("tank needs exactly one arm or moment curve")
        key = _assembly_id(row["id"])
        if key in definitions:
            raise ValueError("tank identifiers must be unique")
        capacity, density = _number(row["capacity"]), _number(row["density"])
        if capacity < 0 or density <= 0:
            raise ValueError("invalid tank capacity or density")
        tank = dict(capacity=capacity, density=density)
        if "arm" in row:
            tank["arm"] = _number(row["arm"])
        else:
            _assembly_rows(row["curve"], 2, 128)
            curve = []
            for point in row["curve"]:
                _assembly_fields(point, ("gallons", "moment"))
                curve.append(dict(gallons=_number(point["gallons"]), moment=_number(point["moment"])))
            curve.sort(key=lambda point: point["gallons"])
            if (curve[0]["gallons"] != 0 or curve[0]["moment"] != 0
                    or curve[-1]["gallons"] != capacity
                    or any(b["gallons"] <= a["gallons"] for a, b in zip(curve, curve[1:]))):
                raise ValueError("fuel curve must span zero to capacity with distinct quantities and zero initial moment")
            tank["curve"] = curve
        definitions[key] = tank

    _assembly_rows(states, 2, 128)
    path = []
    for row in states:
        _assembly_fields(row, ("progress", "fuel"))
        _assembly_fields(row["fuel"], definitions)
        progress = _number(row["progress"])
        quantities = {key: _number(row["fuel"][key]) for key in definitions}
        if any(q < 0 or q > definitions[key]["capacity"] for key, q in quantities.items()):
            raise ValueError("fuel must be between zero and usable capacity")
        if path and (progress <= path[-1]["progress"] or any(quantities[key] > path[-1]["fuel"][key] for key in definitions)):
            raise ValueError("progress must increase and every tank quantity must be nonincreasing")
        path.append(dict(progress=progress, fuel=quantities))
    if path[0]["progress"] != 0 or path[-1]["progress"] != 1:
        raise ValueError("fuel states must include progress 0 and 1")

    def fuel_moment(tank, gallons):
        if "arm" in tank:
            return _resolved_product(_resolved_product(gallons, tank["density"]), tank["arm"])
        for low, high in zip(tank["curve"], tank["curve"][1:]):
            if gallons == low["gallons"]:
                return low["moment"]
            if gallons == high["gallons"]:
                return high["moment"]
            if low["gallons"] < gallons < high["gallons"]:
                return _mix(low["moment"], high["moment"], _number((gallons-low["gallons"])/(high["gallons"]-low["gallons"])))
        raise ValueError("fuel curve has no applicable interval")

    knots = []
    for start, end in zip(path, path[1:]):
        splits = {0.0: {}, 1.0: {}}
        for key, tank in definitions.items():
            first, last = start["fuel"][key], end["fuel"][key]
            for point in tank.get("curve", []):
                gallons = point["gallons"]
                if last < gallons < first:
                    fraction = _number((gallons-first)/_number(last-first))
                    if not 0 < fraction < 1:
                        raise ValueError("fuel split loses numerical resolution")
                    split = splits.setdefault(fraction, {})
                    if key in split and split[key] != gallons:
                        raise ValueError("fuel splits lose numerical resolution")
                    split[key] = gallons
        previous = None
        for fraction, crossings in sorted(splits.items()):
            if fraction == 0:
                progress, quantities = start["progress"], start["fuel"]
            elif fraction == 1:
                progress, quantities = end["progress"], end["fuel"]
            else:
                progress = _mix(start["progress"], end["progress"], fraction)
                if not start["progress"] < progress < end["progress"]:
                    raise ValueError("fuel progress loses numerical resolution")
                quantities = {key: _mix(start["fuel"][key], end["fuel"][key], fraction) for key in definitions}
            if previous is not None and progress <= previous:
                raise ValueError("fuel splits lose numerical resolution")
            previous = progress
            if any(quantities[key] != gallons for key, gallons in crossings.items()):
                raise ValueError("fuel curve crossing loses numerical resolution")
            weight, moment = base["weight"], base["moment"]
            for key, tank in definitions.items():
                gallons = quantities[key]
                weight = _resolved_add(weight, _resolved_product(gallons, tank["density"]))
                moment = _resolved_add(moment, fuel_moment(tank, gallons))
            knot = dict(progress=progress, weight=weight, moment=moment)
            if knots and progress == knots[-1]["progress"]:
                if knots[-1] != knot:
                    raise ValueError("shared fuel state loses numerical resolution")
            else:
                knots.append(knot)
                if len(knots) > 256:
                    raise ValueError("loading assembly exceeds 256 knots")
    return dict(zeroFuel=base, knots=knots)



def evaluate_loading(value: Mapping[str, Any]) -> dict[str, Any]:
    """Evaluate supplied constraints; completeness/source/flight policy stays outside."""
    _assembly_fields(value, ("empty", "stations", "tanks", "states", "envelope", "stationGroups", "fuelRules", "phaseLimits", "takeoffProgress"))
    _assembly_rows(value["stations"], 0, 32)
    stations = []
    for row in value["stations"]:
        _assembly_fields(row, ("id", "weight", "arm", "limit"))
        stations.append({key: row[key] for key in ("id", "weight", "arm")})
    assembled = build_loading_path(value["empty"], stations, value["tanks"], value["states"])
    checked = evaluate_loading_path(assembled["knots"], value["envelope"])
    takeoff = _number(value["takeoffProgress"])
    if not any(row["progress"] == takeoff for row in value["states"]):
        raise ValueError("takeoff progress must name an entered fuel state")

    def maximum(raw):
        result = _number(raw)
        if result < 0:
            raise ValueError("loading maximum must be nonnegative")
        return result

    def mass_margin(weight, limit):
        if not isinstance(limit, Mapping) or set(limit) not in ({"maximum"}, {"notApplicable"}):
            raise ValueError("an explicit maximum or not-applicable reason is required")
        if "maximum" in limit:
            bound = maximum(limit["maximum"])
            margin = _number(bound-weight)
            return dict(weight=weight, maximum=bound, margin=margin, notApplicable=None, withinLimit=margin >= 0)
        reason = limit["notApplicable"]
        if not isinstance(reason, str) or not 1 <= len(reason) <= 256 or not re.search(r"[^\s\ufeff]", reason):
            raise ValueError("not-applicable reason must be nonblank and bounded")
        return dict(weight=weight, maximum=None, margin=None, notApplicable=reason, withinLimit=True)

    phases = ("ramp", "takeoff", "landing", "zeroFuel")
    _assembly_fields(value["phaseLimits"], phases)
    knots = assembled["knots"]
    conditions = {"ramp": knots[0], "takeoff": next(row for row in knots if row["progress"] == takeoff),
                  "landing": knots[-1], "zeroFuel": assembled["zeroFuel"]}
    phase_results = []
    for phase in phases:
        condition = conditions[phase]
        position = resolve_empty_condition(condition["weight"], {"moment": condition["moment"]})
        phase_results.append(dict(phase=phase, **mass_margin(position["weight"],value["phaseLimits"][phase]),moment=position["moment"],cg=position["cg"]))
    station_results = [dict(id=row["id"], **mass_margin(row["weight"], original["limit"])) for row, original in zip(stations, value["stations"])]
    station_weights = {row["id"]: row["weight"] for row in stations}

    def members(values, known, bound):
        _assembly_rows(values, 1, bound)
        keys = [_assembly_id(key) for key in values]
        if len(set(keys)) != len(keys) or any(key not in known for key in keys):
            raise ValueError("constraint members must be unique known identifiers")
        return keys

    _assembly_rows(value["stationGroups"], 0, 32)
    groups = []
    seen = set()
    for row in value["stationGroups"]:
        _assembly_fields(row, ("id", "stationIds", "maximum"))
        key = _assembly_id(row["id"])
        if key in seen:
            raise ValueError("group identifiers must be unique")
        seen.add(key)
        keys = members(row["stationIds"], station_weights, 32)
        total = 0.0
        for station in keys:
            total = _resolved_add(total, station_weights[station])
        groups.append(dict(id=key, **mass_margin(total,{"maximum": maximum(row["maximum"])})))

    _assembly_rows(value["fuelRules"], 0, 16)
    rules = []
    seen = set()
    tank_ids = {row["id"] for row in value["tanks"]}
    for row in value["fuelRules"]:
        _assembly_fields(row, ("id", "tankIds", "maximumImbalance"))
        key = _assembly_id(row["id"])
        if key in seen:
            raise ValueError("fuel-rule identifiers must be unique")
        seen.add(key)
        keys = members(row["tankIds"], tank_ids, 8)
        bound = maximum(row["maximumImbalance"])
        for state in value["states"]:
            amounts = [state["fuel"][tank] for tank in keys]
            imbalance = _number(max(amounts)-min(amounts))
            margin = _number(bound-imbalance)
            rules.append(dict(id=key,progress=state["progress"],maximum=bound,imbalance=imbalance,margin=margin,withinLimit=margin >= 0))
    within = checked["withinEnvelope"] and all(row["withinLimit"] for row in phase_results+station_results+groups+rules)
    return dict(withinLimits=within, **assembled, envelope=checked,phaseConditions=phase_results,
                stationMargins=station_results,groupMargins=groups,fuelRuleMargins=rules)



def plan_mission_fuel(value: Mapping[str, Any]) -> dict[str, Any]:
    """Explicit phase fuel only; no duration/rate/reserve or source is inferred."""
    if not isinstance(value, Mapping) or value.get("mode") not in ("duration", "explicit"):
        raise ValueError("an explicit mission fuel mode is required")

    def quantity(raw, positive=False):
        result = _number(raw)
        if result < 0 or (positive and result == 0):
            raise ValueError("invalid mission fuel quantity, rate or duration")
        return result

    def product(a, b):
        result = _number(a*b)
        if a > 0 and b > 0 and result == 0:
            raise ValueError("fuel arithmetic loses numerical resolution")
        return result

    def add(a, b):
        result = _number(a+b)
        if a > 0 and b > 0 and (result == a or result == b):
            raise ValueError("fuel arithmetic loses numerical resolution")
        return result

    if value["mode"] == "explicit":
        _assembly_fields(value, ("mode", "rampGallons", "taxiGallons", "totalBurnGallons"))
        ramp, taxi = quantity(value["rampGallons"]), quantity(value["taxiGallons"])
        burn = None if value["totalBurnGallons"] is None else quantity(value["totalBurnGallons"])
        if taxi > ramp or (burn is not None and not taxi <= burn <= ramp):
            raise ValueError("taxi must not exceed total burn or carried fuel")
        return dict(rampGallons=ramp,takeoffGallons=_number(ramp-taxi),
                    landingGallons=None if burn is None else _number(ramp-burn),
                    totalBurnGallons=burn,taxiGallons=taxi,climbGallons=None,
                    cruiseGallons=None,reserveGallons=None)
    _assembly_fields(value, ("mode", "cruiseHours", "cruiseGPH", "taxiGallons", "climbGallons", "reserveMinutes", "reserveGPH"))
    hours, rate = quantity(value["cruiseHours"], True), quantity(value["cruiseGPH"], True)
    taxi, climb, minutes = quantity(value["taxiGallons"]), quantity(value["climbGallons"]), quantity(value["reserveMinutes"])
    reserve_rate = None if value["reserveGPH"] is None else quantity(value["reserveGPH"], True)
    if minutes > 0 and reserve_rate is None:
        raise ValueError("positive reserve duration requires an explicit rate")
    reserve_hours = _number(minutes/60)
    if minutes > 0 and reserve_hours == 0:
        raise ValueError("fuel arithmetic loses numerical resolution")
    cruise = product(hours, rate)
    reserve = 0.0 if minutes == 0 else product(reserve_hours, reserve_rate)
    burn = add(add(taxi,climb),cruise)
    ramp = add(burn,reserve)
    return dict(rampGallons=ramp,takeoffGallons=_number(ramp-taxi),landingGallons=reserve,
                totalBurnGallons=burn,taxiGallons=taxi,climbGallons=climb,cruiseGallons=cruise,reserveGallons=reserve)


__all__ = ["evaluate_loading_path", "resolve_empty_condition", "build_loading_path", "evaluate_loading", "plan_mission_fuel"]
