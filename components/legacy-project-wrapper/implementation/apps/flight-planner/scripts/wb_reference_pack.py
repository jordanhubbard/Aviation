#!/usr/bin/env python3
"""Explicit offline W&B bootstrap. No application startup or normal-store selection."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend/app/services"))
from aircraft_library.weight_balance_pack import MAX_PACK_BYTES, prepare_pack, apply_pack
from aircraft_library.weight_balance_catalog import Catalog, CatalogError, UnconfirmedWrite
from aircraft_library.weight_balance_models import validate_record
from aircraft_library.store import Store


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="operation", required=True)
    preview = sub.add_parser("plan")
    preview.add_argument("pack", type=Path)
    apply = sub.add_parser("apply")
    apply.add_argument("pack", type=Path)
    apply.add_argument("--store-dir", type=Path, required=True)
    apply.add_argument("--expected-sha256", required=True)
    args = parser.parse_args()
    plan = None
    try:
        with args.pack.open("rb") as stream:
            raw = stream.read(MAX_PACK_BYTES + 1)
        plan = prepare_pack(raw)
        if args.operation == "plan":
            result = plan
        else:
            if args.expected_sha256 != plan["pack_sha256"]:
                raise ValueError("Reference-pack SHA256 mismatch; no Store opened")
            store = Store(args.store_dir.expanduser().resolve())
            catalog = Catalog(store.connection, validate_record)
            result = apply_pack(store, catalog, raw, expected_sha256=args.expected_sha256)
        print(json.dumps(result, sort_keys=True, allow_nan=False))
        return 0
    except UnconfirmedWrite:
        print(json.dumps(dict(error="write-unconfirmed",
            message="Read back deterministic record IDs before any explicit retry; no retry was attempted.",
            pack_sha256=plan["pack_sha256"] if plan else None,
            record_ids=[row["id"] for row in plan["records"]] if plan else [])), file=sys.stderr)
        return 3
    except (CatalogError, OSError, ValueError):
        print(json.dumps(dict(error="reference-pack-refused",
            message="Reference-pack operation refused; inspect the pack, expected digest and Store state.")), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
