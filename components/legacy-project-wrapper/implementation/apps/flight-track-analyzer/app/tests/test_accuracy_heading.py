"""Touchdown spread must use the common circular runway axis."""

import json
from types import SimpleNamespace

import numpy as np
import pytest

from flightlab.accuracy import analyse
from flightlab.geo import M_TO_FT


def repeatability(landings):
    empty = np.array([], dtype=float)
    track = SimpleNamespace(
        valid=np.array([], dtype=bool), vs=empty, alt=empty, t=empty
    )
    return analyse(track, track.valid, empty, empty, "GS", [], landings)


def landings(headings, *, runway="36", east=False):
    return [
        {
            "field_id": "synthetic-field",
            "runway": runway,
            "heading": heading,
            "x": float(index * 100 if east else 0),
            "y": float(0 if east else index * 100),
        }
        for index, heading in enumerate(headings)
    ]


@pytest.mark.parametrize(
    ("headings", "east"),
    [
        ([355, 0, 5], False),
        ([-5, 0, 5], False),
        ([715, 720, 725], False),
        ([85, 90, 95], True),
    ],
)
def test_touchdown_spread_is_invariant_across_north_and_runway_rotation(headings, east):
    rows = repeatability(landings(headings, east=east))["touchdown_repeatability"]
    assert len(rows) == 1
    assert rows[0]["n"] == 3
    assert rows[0]["std_ft"] == pytest.approx((20000 / 3) ** 0.5 * M_TO_FT)
    assert rows[0]["range_ft"] == pytest.approx(200 * M_TO_FT)


@pytest.mark.parametrize("headings", [[0, 180], [0, float("nan")], [0, float("inf")]])
def test_undefined_axis_omits_only_its_group(headings):
    records = landings(headings) + landings([90, 90], runway="09", east=True)
    result = repeatability(records)
    json.dumps(result, allow_nan=False)
    rows = result["touchdown_repeatability"]
    assert len(rows) == 1
    assert rows[0]["runway"] == "09"
    assert rows[0]["n"] == 2
    assert rows[0]["std_ft"] == pytest.approx(50 * M_TO_FT)
    assert rows[0]["range_ft"] == pytest.approx(100 * M_TO_FT)
