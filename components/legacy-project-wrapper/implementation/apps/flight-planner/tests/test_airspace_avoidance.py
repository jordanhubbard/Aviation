from __future__ import annotations

import importlib.util
from dataclasses import dataclass
from typing import Iterable, List

import pytest

if importlib.util.find_spec("shapely") is None:
    pytest.skip("shapely not installed", allow_module_level=True)

from shapely.geometry import Polygon

from app.services import xctry_route_planner


@dataclass
class _FakeRow:
    geometry: object


class _FakeILoc:
    def __init__(self, rows: List[_FakeRow]):
        self._rows = rows

    def __getitem__(self, idx: int) -> _FakeRow:
        return self._rows[idx]


class _FakeGDF:
    def __init__(self, rows: List[_FakeRow]):
        self._rows = rows

    @property
    def empty(self) -> bool:
        return len(self._rows) == 0

    @property
    def iloc(self) -> _FakeILoc:
        return _FakeILoc(self._rows)

    def intersects(self, seg) -> List[bool]:
        # Only return an intersection for the initial direct leg. This simulates
        # a detour insertion without requiring geopandas.
        coords = list(seg.coords)
        is_initial_leg = coords == [(0.0, 0.0), (2.0, 0.0)]
        return [bool(is_initial_leg and r.geometry.intersects(seg)) for r in self._rows]

    def __getitem__(self, mask: Iterable[bool]):
        filtered = [r for r, m in zip(self._rows, mask) if m]
        return _FakeGDF(filtered)


def test_avoid_airspaces_preserves_destination(monkeypatch) -> None:
    origin = (0.0, 0.0)
    destination = (0.0, 2.0)

    # A small polygon intersecting the direct line from (lon=0,lat=0) to (lon=2,lat=0).
    poly = Polygon([(0.9, -0.1), (1.1, -0.1), (1.1, 0.1), (0.9, 0.1)])

    monkeypatch.setattr(
        xctry_route_planner,
        "load_airspaces_gdf",
        lambda: _FakeGDF([_FakeRow(poly)]),
    )

    out = xctry_route_planner.avoid_airspaces([origin, destination], buffer_nm=5.0)

    assert out[0] == origin
    assert out[-1] == destination
    assert len(out) >= 3

    # No consecutive duplicates (avoids zero-length legs).
    assert all(out[i] != out[i + 1] for i in range(len(out) - 1))


def test_nearby_airspace_delegates_fractional_radius_and_preserves_order(client, monkeypatch):
    gpd = pytest.importorskip("geopandas")
    from shapely.geometry import Point

    from app.routers import airspace
    from aviation.navigation import convert

    projected = gpd.GeoDataFrame(
        {"properties": [{"id": "near-boundary"}, {"id": "center"}, {"id": "outside"}]},
        geometry=[Point(2314.5, 0), Point(100, 0), Point(2315.5, 0)],
        crs="EPSG:3857",
    )
    geographic = projected.to_crs(epsg=4326)
    monkeypatch.setattr(airspace, "_airspace_gdfs", lambda: (geographic, projected))
    original = convert.nm_to_meters
    radii_nm = []

    def measure(radius_nm):
        radii_nm.append(radius_nm)
        return original(radius_nm)

    monkeypatch.setattr(convert, "nm_to_meters", measure)
    params = {"lat": 0, "lon": 0, "radius_nm": 1.25}
    response = client.get("/api/airspace/nearby", params=params)
    assert response.status_code == 200
    assert response.json()["type"] == "FeatureCollection"
    features = response.json()["features"]
    assert [feature["properties"]["id"] for feature in features] == ["near-boundary", "center"]
    assert features[0]["geometry"]["coordinates"] == pytest.approx(list(geographic.geometry.iloc[0].coords)[0])

    limited = client.get("/api/airspace/nearby", params={**params, "limit": 1})
    assert limited.status_code == 200
    assert limited.json()["features"] == features[:1]

    rejected = client.get("/api/airspace/nearby", params={**params, "radius_nm": 0.05})
    assert rejected.status_code == 422
    assert radii_nm == [1.25, 1.25]


def test_nearby_airspace_empty_source_needs_no_radius_conversion(client, monkeypatch):
    gpd = pytest.importorskip("geopandas")
    from app.routers import airspace
    from aviation.navigation import convert

    empty = gpd.GeoDataFrame({"properties": []}, geometry=[], crs="EPSG:4326")
    monkeypatch.setattr(airspace, "_airspace_gdfs", lambda: (empty, empty))
    monkeypatch.setattr(convert, "nm_to_meters", lambda _: pytest.fail("empty source used a radius"))
    response = client.get("/api/airspace/nearby", params={"lat": 0, "lon": 0})
    assert response.status_code == 200
    assert response.json() == {"type": "FeatureCollection", "features": []}
