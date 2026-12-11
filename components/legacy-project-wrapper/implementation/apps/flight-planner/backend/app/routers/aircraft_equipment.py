"""Private installed equipment API through Flight Planner's planning namespace."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer

from .aircraft_library import PrivateRoute
from .weight_balance import ErrorEnvelope, RateLimits
from ..services.aircraft_library import equipment
from ..services.aircraft_library.identity import tail


class EquipmentRoute(PrivateRoute):
    async def validation_response(self, request, error):
        return JSONResponse(status_code=422, content={"detail": "Invalid equipment inventory"})


def install(app, *, store_factory, limiter=None):
    limiter = limiter or RateLimits()
    router = APIRouter(
        prefix="/api/aircraft-library/equipment",
        tags=["Aircraft equipment inventory"],
        route_class=EquipmentRoute,
        dependencies=[Depends(HTTPBearer(auto_error=False)), Depends(limiter.admit)],
        responses={
            status: {"description": description, "model": ErrorEnvelope}
            for status, description in {
                401: "Aircraft-library Bearer authorization required.",
                404: "No inventory for this registration.",
                409: "Inventory revision changed. Reload before writing.",
                413: "Request or inventory exceeds its byte limit.",
                422: "Input refused without writing.",
                429: "Request limit reached. Retry-After header supplied.",
                503: "Library unavailable. Read back before retrying a write.",
            }.items()
        },
    )
    policy = {
        "x-aviation-private": True,
        "x-aviation-limits": {"requestBytes": 1_000_000, "responseBytes": 1_000_000,
                              "inventoryBytes": equipment.MAX_BYTES},
        "x-aviation-write-policy": {"automaticRetry": False,
                                    "recovery": "Read back inventory before retrying a write"},
        "x-aviation-rate-limits": {"windowSeconds": 60, "reads": 240, "writes": 60,
                                  "scope": "per-process per-equipment-router single-operator"},
    }
    registration_path = Annotated[str, Path(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9-]{0,11}$")]

    @router.get("/{registration}", operation_id="aircraft_equipment_get",
                response_model=equipment.EquipmentRecord, openapi_extra=policy)
    def read(registration: registration_path, request: Request):
        if request.query_params or getattr(request, "_body", b""):
            raise HTTPException(422, "Equipment reads accept only a registration")
        try:
            record = equipment.get(store_factory(), tail(registration))
        except sqlite3.Error as error:
            raise HTTPException(503, "Equipment inventory is unavailable") from error
        if record is None:
            raise HTTPException(404, "No equipment inventory for this registration")
        return record

    @router.put("/{registration}", operation_id="aircraft_equipment_put",
                response_model=equipment.EquipmentRecord, openapi_extra=policy)
    def write(registration: registration_path, value: equipment.EquipmentWrite, request: Request):
        if request.query_params:
            raise HTTPException(422, "Equipment writes do not accept query parameters")
        try:
            return equipment.put(store_factory(), tail(registration), value)
        except equipment.EquipmentConflict as error:
            raise HTTPException(409, str(error)) from error
        except equipment.EquipmentTooLarge as error:
            raise HTTPException(413, str(error)) from error
        except sqlite3.Error as error:
            raise HTTPException(503, "Equipment write could not be confirmed. Read back before retrying.") from error

    app.include_router(router)
