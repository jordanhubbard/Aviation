"""Convert an operator-selected XLSX equipment table into a private API request."""

import argparse
from datetime import date, datetime, time, timedelta
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import sys

from openpyxl import load_workbook


def cell_value(cell):
    if cell.data_type in {"f", "e"}:
        raise ValueError(f"Resolve formula or error cell {cell.coordinate} before importing")
    value = cell.value
    if isinstance(value, datetime) and value.time() == time():
        return value.date().isoformat()
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, timedelta):
        raise ValueError(f"Convert duration cell {cell.coordinate} to a string or number")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("registration")
    parser.add_argument("--sheet", required=True)
    parser.add_argument("--header-row", type=int, default=1)
    parser.add_argument("--registration-cell", required=True)
    parser.add_argument("--description-cell")
    parser.add_argument("--expected-revision", type=int, default=0)
    args = parser.parse_args()
    tail = args.registration.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9-]{0,11}", tail):
        parser.error("Invalid registration")
    if args.header_row < 1 or args.expected_revision < 0:
        parser.error("Header row and expected revision are out of range")
    with args.workbook.open("rb") as stream:
        content = stream.read(10_000_001)
    if len(content) > 10_000_000:
        parser.error("Workbook exceeds the local import byte limit")
    with BytesIO(content) as buffer:
        book = load_workbook(buffer, read_only=True, data_only=False, keep_links=False)
        try:
            sheet = book[args.sheet]
            registration = cell_value(sheet[args.registration_cell])
            if not isinstance(registration, str) or registration.strip().upper() != tail:
                parser.error("Workbook registration does not match the destination registration")
            if sheet.max_row and sheet.max_row > args.header_row + 5000 or sheet.max_column and sheet.max_column > 64:
                parser.error("Worksheet dimensions exceed the local import limit")
            description = cell_value(sheet[args.description_cell]) if args.description_cell else ""
            values = (
                (number, [cell_value(cell) for cell in row])
                for number, row in enumerate(sheet.iter_rows(min_row=args.header_row), args.header_row)
            )
            _, header = next(values)
            rows = [
                {"source_row": number, "cells": cells}
                for number, cells in values
                if any(cell is not None for cell in cells)
            ]
        finally:
            book.close()
    width = max(
        (index + 1 for cells in [header, *(row["cells"] for row in rows)]
         for index, cell in enumerate(cells) if cell is not None),
        default=0,
    )
    if not width or len(rows) > 1000:
        parser.error("Empty table or too many equipment rows")
    inventory = {
        "description": str(description or "").strip(),
        "source": {"sha256": hashlib.sha256(content).hexdigest(), "worksheet": args.sheet,
                   "header_row": args.header_row},
        "columns": ["" if column is None else str(column) for column in header[:width]],
        "rows": [{"source_row": row["source_row"], "cells": row["cells"][:width]} for row in rows],
    }
    json.dump({"expected_revision": args.expected_revision, "inventory": inventory},
              sys.stdout, ensure_ascii=False, allow_nan=False)
    print()


if __name__ == "__main__":
    main()
