"""Conformance adapter for the Component-owned aviation.airports vectors."""

from __future__ import annotations

from aviation.airports import AirportDatabase
from _conformance_contract import load_conformance_contract


CONTRACT = load_conformance_contract("airports")
NORMALIZED = [
    airport
    for record in CONTRACT["dataset"]
    if (airport := AirportDatabase.normalize_airport_record(record)) is not None
]


def _database() -> AirportDatabase:
    database = AirportDatabase()
    database.airports = list(NORMALIZED)
    database.loaded = True
    return database


def test_component_vector_schema() -> None:
    assert CONTRACT["schema"] == "aviation/airports-acceptance-vectors@1"
    assert CONTRACT["vectors"]


def test_component_vectors() -> None:
    database = _database()
    for vector in CONTRACT["vectors"]:
        args = vector.get("args", [])
        if vector["operation"] == "normalized_count":
            assert len(NORMALIZED) == vector["expected"], vector["id"]
        elif vector["operation"] == "lookup":
            airport = database.get_airport_coordinates(str(args[0]))
            actual = (
                {"icao": airport["icao"], "elevation": airport.get("elevation")}
                if airport else None
            )
            assert actual == vector["expected"], vector["id"]
        elif vector["operation"] == "lookup_position":
            airport = database.get_airport_coordinates(str(args[0]))
            assert airport is not None, vector["id"]
            actual = {key: airport.get(key) for key in ("latitude", "longitude", "elevation")}
            assert actual == vector["expected"], vector["id"]
        elif vector["operation"] == "result_regions":
            code, latitude, longitude = args
            records = [
                database.get_airport_coordinates(code),
                database.search_airports(query=code, limit=1)[0],
                database.search_airports(
                    latitude=latitude, longitude=longitude, radius_nm=1, limit=1
                )[0],
            ]
            assert all(record is not None and record["icao"] == code for record in records), vector["id"]
            assert [record.get("region") for record in records] == vector["expected"], vector["id"]
            if vector["expected"] == [None, None, None]:
                assert all("region" not in record for record in records), vector["id"]
        elif vector["operation"] == "search_codes":
            actual = [
                airport["icao"]
                for airport in database.search_airports(
                    query=str(args[0]), limit=int(args[1])
                )
            ]
            assert actual == vector["expected"], vector["id"]
        else:
            actual = database.search_airports(
                latitude=float(args[0]),
                longitude=float(args[1]),
                radius_nm=float(args[2]),
                limit=int(args[3]),
            )
            expected = vector["expected"]
            assert [airport["icao"] for airport in actual] == [
                airport["icao"] for airport in expected
            ], vector["id"]
            for result, wanted in zip(actual, expected):
                assert abs(result["distance_nm"] - wanted["distance_nm"]) <= wanted[
                    "absolute_tolerance"
                ], vector["id"]
