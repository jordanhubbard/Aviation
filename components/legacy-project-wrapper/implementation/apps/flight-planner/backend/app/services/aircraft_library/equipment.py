"""Tail-specific inventory snapshots in the canonical aircraft library."""

from datetime import datetime, timezone
import json
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator


Cell = Annotated[str, Field(max_length=2048)] | int | float | bool | None
Revision = Annotated[int, Field(ge=0, lt=2**53 - 1)]
MAX_ROWS = 1000
MAX_COLUMNS = 64
MAX_BYTES = 900_000


class EquipmentModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class EquipmentSource(EquipmentModel):
    sha256: Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
    worksheet: Annotated[str, Field(min_length=1, max_length=100)]
    header_row: Annotated[int, Field(ge=1, le=1_048_576)]


class EquipmentRow(EquipmentModel):
    source_row: Annotated[int, Field(ge=1, le=1_048_576)] | None = None
    cells: Annotated[list[Cell], Field(max_length=MAX_COLUMNS)]


class EquipmentInventory(EquipmentModel):
    description: Annotated[str, Field(max_length=256)] = ""
    source: EquipmentSource | None = None
    columns: Annotated[list[Annotated[str, Field(max_length=120)]], Field(
        min_length=1, max_length=MAX_COLUMNS
    )]
    rows: Annotated[list[EquipmentRow], Field(max_length=MAX_ROWS)]

    @model_validator(mode="after")
    def validate_table(self):
        seen = set()
        for row in self.rows:
            if len(row.cells) != len(self.columns):
                raise ValueError("Row width must match the inventory columns")
            if row.source_row is not None:
                if self.source is None or row.source_row <= self.source.header_row:
                    raise ValueError("Source row must follow the workbook header")
                if row.source_row in seen:
                    raise ValueError("Workbook source rows must be unique")
                seen.add(row.source_row)
            for value in row.cells:
                if type(value) is int and abs(value) > 2**53 - 1:
                    raise ValueError("Integer cell exceeds the interoperable range")
        return self


class EquipmentWrite(EquipmentModel):
    expected_revision: Revision
    inventory: EquipmentInventory


class EquipmentRecord(EquipmentModel):
    registration: str
    revision: int
    updated_at: str
    inventory: EquipmentInventory


class EquipmentConflict(ValueError):
    """The inventory changed after the caller read it."""


class EquipmentTooLarge(ValueError):
    """The inventory exceeds its serialized size limit."""


def get(store, registration):
    with store.connection() as connection:
        row = connection.execute(
            "SELECT revision, updated_at, inventory FROM equipment_inventory WHERE registration = ?",
            (registration,),
        ).fetchone()
    if row is None:
        return None
    return EquipmentRecord(
        registration=registration,
        revision=row["revision"],
        updated_at=row["updated_at"],
        inventory=EquipmentInventory.model_validate_json(row["inventory"]),
    )


def put(store, registration, value: EquipmentWrite):
    inventory = value.inventory
    payload = json.dumps(inventory.model_dump(), ensure_ascii=False, allow_nan=False)
    if len(payload.encode()) > MAX_BYTES:
        raise EquipmentTooLarge("Equipment inventory exceeds the size limit")
    with store.connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        saved = connection.execute(
            "SELECT revision FROM equipment_inventory WHERE registration = ?", (registration,)
        ).fetchone()
        revision = saved["revision"] if saved else 0
        if revision != value.expected_revision:
            raise EquipmentConflict("Equipment inventory changed. Reload before saving.")
        updated = datetime.now(timezone.utc).isoformat()
        record = EquipmentRecord(
            registration=registration, revision=revision + 1, updated_at=updated, inventory=inventory
        )
        connection.execute(
            """INSERT INTO equipment_inventory (registration, revision, updated_at, inventory)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (registration) DO UPDATE SET
                 revision = excluded.revision, updated_at = excluded.updated_at,
                 inventory = excluded.inventory""",
            (registration, record.revision, updated, payload),
        )
    return record
