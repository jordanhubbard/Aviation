"""Private offline candidate bootstrap; no Store factory, network or auto-review."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import re

from .store import Store
from .weight_balance_catalog import (
    Catalog, InvalidRecord, RecordConflict, MAX_REVISION,
)
from .weight_balance_models import validate_record

MAX_PACK_BYTES = 1_048_576
MAX_RECORDS = 128
VERSION = "aviation/wb-reference-pack@1"
KINDS = frozenset({"source", "type", "configuration", "estimate"})
KEY = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InvalidRecord("Duplicate reference-pack JSON key")
        result[key] = value
    return result


def _constant(value):
    raise InvalidRecord("Reference-pack numbers must be finite")


def _resolve(value, previous, depth=0):
    if depth > 16:
        raise InvalidRecord("Reference-pack structure is too deep")
    if type(value) is dict:
        if "record_ref" in value:
            if set(value) != {"record_ref"} or type(value["record_ref"]) is not str:
                raise InvalidRecord("Invalid reference-pack record reference")
            if value["record_ref"] not in previous:
                raise InvalidRecord("Pack references must name an earlier record")
            return previous[value["record_ref"]]
        return {key: _resolve(child, previous, depth + 1) for key, child in value.items()}
    if type(value) is list:
        return [_resolve(child, previous, depth + 1) for child in value]
    return value


def prepare_pack(raw):
    """Pure validation and deterministic plan from exact supplied UTF-8 bytes."""
    if type(raw) is not bytes or not 1 <= len(raw) <= MAX_PACK_BYTES:
        raise InvalidRecord("Reference pack must be 1 byte to 1 MiB")
    try:
        pack = json.loads(raw.decode("utf-8"), object_pairs_hook=_object, parse_constant=_constant)
    except (UnicodeError, ValueError, RecursionError) as error:
        raise InvalidRecord("Invalid reference-pack JSON") from error
    if type(pack) is not dict or set(pack) != {"schema_version", "title", "records"}:
        raise InvalidRecord("Closed reference-pack object required")
    if pack["schema_version"] != VERSION:
        raise InvalidRecord("Unsupported reference-pack version")
    if type(pack["title"]) is not str or not 1 <= len(pack["title"].strip()) <= 256:
        raise InvalidRecord("Reference-pack title required")
    if type(pack["records"]) is not list or not 1 <= len(pack["records"]) <= MAX_RECORDS:
        raise InvalidRecord("Reference pack needs 1 to 128 records")
    try:
        pack["title"].encode("utf-8")
    except UnicodeError as error:
        raise InvalidRecord("Invalid reference-pack title encoding") from error
    digest = hashlib.sha256(raw).hexdigest()
    previous, known, identities, records = {}, {}, set(), []
    for entry in pack["records"]:
        if type(entry) is not dict or set(entry) != {"key", "kind", "data"}:
            raise InvalidRecord("Closed reference-pack record required")
        key, kind = entry["key"], entry["kind"]
        if type(key) is not str or not KEY.fullmatch(key) or key in previous:
            raise InvalidRecord("Reference-pack keys must be unique bounded tokens")
        if type(kind) is not str or kind not in KINDS:
            raise InvalidRecord("Only source/type/configuration/estimate candidates may be bootstrapped")
        data = _resolve(entry["data"], previous)
        if type(data) is not dict or data.get("state", "candidate") != "candidate" or data.get("review") is not None:
            raise InvalidRecord("Reference-pack records must be unreviewed candidates")
        data = dict(data, state="candidate", review=None)
        if kind == "source":
            if data.get("document_id") is not None or data.get("document_index_identity") is not None:
                raise InvalidRecord("Associate retained originals explicitly after import")
            if not data.get("source_url") or not data.get("document_sha256"):
                raise InvalidRecord("Pack sources need a URL and original SHA256")
            if data.get("extraction_method", "unknown") != "unknown":
                raise InvalidRecord("Unbound pack sources cannot claim an extraction association")
        if kind == "estimate" and data.get("basis") not in {"published-typical", "handbook-example"}:
            raise InvalidRecord("Pack estimates require an explicit published or example basis")
        try:
            data = validate_record(kind, data)
        except (TypeError, ValueError) as error:
            raise InvalidRecord("Reference-pack domain validation refused a record") from error
        if kind == "estimate" and data["configuration_revision"] != 1:
            raise InvalidRecord("Bootstrap estimates must bind the initial configuration revision")
        refs = Catalog._reference_pairs(kind, data)
        if any(target not in known or known[target] != target_kind for target, target_kind in refs):
            raise InvalidRecord("Pack references must remain inside the preceding pack records")
        if kind == "type":
            if data["icao"] in identities:
                raise InvalidRecord("Reference-pack aircraft types must be unique")
            identities.add(data["icao"])
        identifier = "wb_" + hashlib.sha256((digest + ":" + key).encode("ascii")).hexdigest()[:32]
        if identifier in known:
            raise InvalidRecord("Reference-pack identity collision")
        previous[key], known[identifier] = identifier, kind
        records.append(dict(key=key, id=identifier, kind=kind, revision=1, data=data))
    return dict(schema_version=VERSION, title=pack["title"].strip(), pack_sha256=digest,
                records=records, candidate_only=True, automatic_review=False,
                source_admission="not-evaluated", flight_eligibility="ineligible")


def apply_pack(store, catalog, raw, *, expected_sha256):
    """One atomic pristine-catalog import; caller owns all effects and readback."""
    plan = prepare_pack(raw)
    if type(expected_sha256) is not str or expected_sha256 != plan["pack_sha256"]:
        raise RecordConflict("The reference-pack identity changed; plan again")
    if not isinstance(store, Store) or not isinstance(catalog, Catalog) or catalog.connect != store.connection:
        raise InvalidRecord("The catalog must belong to the explicitly injected Store")
    prepared = [(row, *catalog._prepare(row["kind"], row["data"])) for row in plan["records"]]
    if any(data != row["data"] for row, data, encoded, refs in prepared):
        raise InvalidRecord("Catalog validation changed the pinned candidate plan")
    stamp = datetime.now(timezone.utc).isoformat()
    with catalog._write() as connection:
        if (catalog._generation(connection) != 0
                or connection.execute("SELECT 1 FROM wb_catalog_records LIMIT 1").fetchone()
                or connection.execute("SELECT 1 FROM wb_catalog_reviews LIMIT 1").fetchone()):
            raise RecordConflict("Reference packs require a pristine W&B catalog; inspect existing records")
        if len(prepared) > MAX_REVISION - catalog._generation(connection):
            raise RecordConflict("W&B catalog revision is exhausted")
        for row, data, encoded, refs in prepared:
            catalog._references(connection, row["kind"], row["id"], data, refs)
            connection.execute("INSERT INTO wb_catalog_records VALUES (?,?,1,?,?,?)",
                               (row["id"], row["kind"], encoded, stamp, stamp))
            catalog._edges(connection, row["id"], refs)
            catalog._incoming(connection, row["id"])
        connection.execute("UPDATE wb_catalog_schema SET generation=generation+? WHERE singleton=1",
                           (len(prepared),))
    return dict(pack_sha256=plan["pack_sha256"], candidate_only=True,
                source_admission="not-evaluated", flight_eligibility="ineligible",
                records=[{key: row[key] for key in ("key", "id", "kind", "revision")} for row in plan["records"]])
