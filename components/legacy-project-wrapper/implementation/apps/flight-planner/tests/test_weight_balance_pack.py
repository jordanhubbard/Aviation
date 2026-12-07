"""Atomic real SQLite candidate bootstrap, standard CRUD and no authority escalation."""
from contextlib import contextmanager
from io import BytesIO
from pypdf import PdfWriter
from copy import deepcopy
import hashlib
import importlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

APP = Path(__file__).resolve().parents[1]
PACKAGE = "owned_wb_pack"
package = types.ModuleType(PACKAGE)
package.__path__ = [str(APP / "backend/app/services/aircraft_library")]
sys.modules[PACKAGE] = package
core = importlib.import_module(PACKAGE + ".weight_balance_pack")
storage = importlib.import_module(PACKAGE + ".weight_balance_catalog")
models = importlib.import_module(PACKAGE + ".weight_balance_models")
library = importlib.import_module(PACKAGE + ".store")


def ref(key):
    return {"record_ref": key}


def fixture():
    return dict(schema_version=core.VERSION, title="Owned synthetic pack; no real aircraft",
        records=[
            dict(key="source", kind="source", data=dict(title="Synthetic public original",
                source_kind="manufacturer-reference", source_url="https://example.com/owned.pdf",
                document_sha256="a"*64, notes="Owned synthetic source only")),
            dict(key="type", kind="type", data=dict(icao="ZZ78", source_ids=[ref("source")])),
            dict(key="config", kind="configuration", data=dict(type_id=ref("type"),
                name="Owned partial configuration", source_ids=[ref("source")], seat_count=4)),
            dict(key="estimate", kind="estimate", data=dict(configuration_id=ref("config"),
                configuration_revision=1, name="Owned handbook example", basis="handbook-example",
                source_ids=[ref("source")], empty_weight_lb=1000)),
        ])


def encoded(value):
    return json.dumps(value, allow_nan=False).encode()


class PackTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = library.Store(Path(self.temp.name) / "owned")
        self.catalog = storage.Catalog(self.store.connection, models.validate_record)
        self.raw = encoded(fixture())
        self.plan = core.prepare_pack(self.raw)

    def apply(self, raw=None):
        raw = self.raw if raw is None else raw
        return core.apply_pack(self.store, self.catalog, raw,
            expected_sha256=hashlib.sha256(raw).hexdigest())

    def state(self):
        with self.store.connection() as c:
            return tuple(c.execute("SELECT count(*) FROM "+table).fetchone()[0]
                for table in ["wb_catalog_records","wb_catalog_edges","wb_catalog_reviews"]) + (
                c.execute("SELECT generation FROM wb_catalog_schema").fetchone()[0],)

    def test_pure_plan_has_stable_ids_no_factory_or_network(self):
        with patch.object(library.Store, "__init__", side_effect=AssertionError("Forbidden Store factory")), \
             patch.object(socket, "getaddrinfo", side_effect=AssertionError("Forbidden DNS")):
            self.assertEqual(core.prepare_pack(self.raw), self.plan)
        self.assertEqual(len({r["id"] for r in self.plan["records"]}), 4)
        self.assertTrue(all(r["data"]["state"]=="candidate" and r["data"]["review"] is None for r in self.plan["records"]))
        self.assertEqual(self.plan["source_admission"], "not-evaluated")
        self.assertEqual(self.plan["flight_eligibility"], "ineligible")
        self.assertEqual(self.state(), (0,0,0,0))

    def test_exact_bytes_pin_record_ids(self):
        changed = core.prepare_pack(self.raw+b" ")
        self.assertNotEqual(changed["pack_sha256"], self.plan["pack_sha256"])
        self.assertTrue({r["id"] for r in changed["records"]}.isdisjoint(r["id"] for r in self.plan["records"]))

    def test_atomic_import_exposes_ordinary_crud_and_reference_protection(self):
        with self.store.connection() as c:
            c.execute("CREATE TABLE owned_unrelated(value TEXT)")
            c.execute("INSERT INTO owned_unrelated VALUES ('preserve')")
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        buffer = BytesIO()
        writer.write(buffer)
        original = buffer.getvalue()
        document = self.store.ingest(original, dict(icao="ZZ78", title="Owned preexisting original"), extract=False)
        result = self.apply()
        self.assertEqual(self.store.original(document["id"]).read_bytes(), original)
        self.assertEqual(self.store.get(document["id"])["status"], "stored")
        self.assertEqual([r["id"] for r in result["records"]], [r["id"] for r in self.plan["records"]])
        self.assertEqual(self.state(), (4,5,0,4))
        row = self.catalog.get(result["records"][-1]["id"], include_review_status=True)
        self.assertEqual(row["review_status"], "none")
        row = self.catalog.update(row["id"], dict(row["data"], empty_weight_lb=1001), expected_revision=1)
        self.assertEqual(row["revision"], 2)
        self.assertEqual(row["data"]["empty_weight_lb"], 1001)
        with self.assertRaises(storage.RecordConflict):
            self.catalog.delete(result["records"][2]["id"], expected_revision=1)
        with self.store.connection() as c:
            self.assertEqual(c.execute("SELECT value FROM owned_unrelated").fetchone()[0], "preserve")
            self.assertEqual(c.execute("SELECT count(*) FROM documents").fetchone()[0], 1)

    def test_existing_catalog_and_repeated_import_are_not_overwritten(self):
        self.apply()
        before = self.state()
        with self.assertRaises(storage.RecordConflict):
            self.apply()
        self.assertEqual(self.state(), before)

    def test_deleted_history_is_not_a_pristine_catalog(self):
        row = self.catalog.create("type", dict(icao="ZZ79"))
        self.catalog.delete(row["id"], expected_revision=1)
        with self.assertRaises(storage.RecordConflict):
            self.apply()
        self.assertEqual(self.state(), (0,0,0,2))

    def test_real_sql_failure_rolls_back_prior_records_edges_and_generation(self):
        with self.store.connection() as c:
            c.execute("CREATE TRIGGER owned_import_abort BEFORE INSERT ON wb_catalog_records "
                "WHEN NEW.kind='configuration' BEGIN SELECT RAISE(ABORT,'owned fixture refusal'); END")
        with self.assertRaises(storage.RecordConflict):
            self.apply()
        self.assertEqual(self.state(), (0,0,0,0))

    def test_commit_uncertainty_preserves_deterministic_readback_without_retry(self):
        class UncertainStore(library.Store):
            armed = False
            commits = 0
            @contextmanager
            def connection(self):
                with super().connection() as c:
                    yield c
                if self.armed:
                    self.armed = False
                    self.commits += 1
                    raise OSError("Owned post-commit observation loss")
        store = UncertainStore(Path(self.temp.name)/"uncertain")
        catalog = storage.Catalog(store.connection, models.validate_record)
        store.armed = True
        with self.assertRaises(storage.UnconfirmedWrite):
            core.apply_pack(store, catalog, self.raw, expected_sha256=self.plan["pack_sha256"])
        self.assertEqual(store.commits, 1)
        self.assertTrue(all(catalog.get(r["id"])["revision"]==1 for r in self.plan["records"]))

    def test_injected_validator_cannot_change_the_pinned_candidate_plan(self):
        catalog = storage.Catalog(self.store.connection,
            lambda kind, data: dict(models.validate_record(kind, data), state="entered"))
        with self.assertRaises(storage.InvalidRecord):
            core.apply_pack(self.store, catalog, self.raw, expected_sha256=self.plan["pack_sha256"])
        self.assertEqual(self.state(), (0,0,0,0))

    def test_digest_and_mismatched_store_refuse_without_writes(self):
        with self.assertRaises(storage.RecordConflict):
            core.apply_pack(self.store,self.catalog,self.raw,expected_sha256="0"*64)
        other = library.Store(Path(self.temp.name)/"other")
        with self.assertRaises(storage.InvalidRecord):
            core.apply_pack(other,self.catalog,self.raw,expected_sha256=self.plan["pack_sha256"])
        self.assertEqual(self.state(), (0,0,0,0))

    def test_rejects_forward_cycle_external_wrong_kind_and_duplicate_identity(self):
        examples=[]
        p=fixture();p["records"][1]["data"]["source_ids"]=[ref("estimate")];examples.append(p)
        p=fixture();p["records"][1]["data"]["source_ids"]=[{"record_ref":"type"}];examples.append(p)
        p=fixture();p["records"][2]["data"]["type_id"]="wb_"+"b"*32;examples.append(p)
        p=fixture();p["records"][2]["data"]["type_id"]=ref("source");examples.append(p)
        p=fixture();p["records"].append(dict(key="duplicate",kind="type",data=dict(icao="zz78")));examples.append(p)
        p=fixture();p["records"][-1]["data"]["configuration_revision"]=2;examples.append(p)
        for p in examples:
            with self.subTest(p=p), self.assertRaises(storage.InvalidRecord):
                self.apply(encoded(p))
        self.assertEqual(self.state(), (0,0,0,0))

    def test_rejects_escalation_cross_store_doc_ids_and_unsupported_kinds(self):
        examples=[]
        for field,value in [("state","reviewed"),("review",{}),("basis","manual-assumption")]:
            p=fixture();p["records"][-1]["data"][field]=value;examples.append(p)
        for field,value in [("document_id","doc_"+"a"*32),("extraction_method","native-text")]:
            p=fixture();p["records"][0]["data"][field]=value;examples.append(p)
        for kind in ["tail","empty_record","observation","mission"]:
            p=fixture();p["records"][-1]["kind"]=kind;examples.append(p)
        for p in examples:
            with self.subTest(p=p), self.assertRaises(storage.InvalidRecord):
                core.prepare_pack(encoded(p))

    def test_closed_json_size_depth_units_and_domain_validation(self):
        invalid=[b'{"schema_version":"x","schema_version":"y"}',b"{}", b"[]",
                 b" "* (core.MAX_PACK_BYTES+1), b'{"title":NaN}', bytes([255])]
        examples=[]
        p=fixture();p["unknown"]=True;examples.append(p)
        p=fixture();p["records"][0]["extra"]=True;examples.append(p)
        p=fixture();p["records"][0]["key"]="BAD";examples.append(p)
        p=fixture();p["records"][2]["data"]["seat_count"]=9;examples.append(p)
        p=fixture();p["records"][-1]["data"]["empty_weight_lb"]=-1;examples.append(p)
        p=fixture();p["records"][0]["data"]["source_url"]="http://127.0.0.1/";examples.append(p)
        p=fixture();p["records"][0]["data"]["document_sha256"]=None;examples.append(p)
        p=fixture();p["records"]=[p["records"][0]]*129;examples.append(p)
        p=fixture();p["records"][1]["data"]["source_ids"]=[{"record_ref":"source","extra":True}];examples.append(p)
        for raw in invalid+[encoded(p) for p in examples]:
            with self.subTest(raw=raw[:100]), self.assertRaises(storage.InvalidRecord):
                core.prepare_pack(raw)

    def test_cli_plan_and_digest_refusal_do_not_select_normal_store(self):
        pack=Path(self.temp.name)/"pack.json";pack.write_bytes(self.raw)
        normal=Path(self.temp.name)/"forbidden-normal"
        destination=Path(self.temp.name)/"explicit-destination"
        env=dict(os.environ,AIRCRAFT_LIBRARY_DIR=str(normal),AIRCRAFT_LIBRARY_DATA_DIR=str(normal))
        command=[sys.executable,str(APP/"scripts/wb_reference_pack.py")]
        plan=subprocess.run(command+["plan",str(pack)],capture_output=True,text=True,env=env)
        self.assertEqual(plan.returncode,0,plan.stderr)
        self.assertEqual(json.loads(plan.stdout),self.plan)
        bad=subprocess.run(command+["apply",str(pack),"--store-dir",str(destination),
            "--expected-sha256","0"*64],capture_output=True,text=True,env=env)
        self.assertEqual(bad.returncode,2)
        self.assertFalse(normal.exists())
        self.assertFalse(destination.exists())
        good=subprocess.run(command+["apply",str(pack),"--store-dir",str(destination),
            "--expected-sha256",self.plan["pack_sha256"]],capture_output=True,text=True,env=env)
        self.assertEqual(good.returncode,0,good.stderr)
        self.assertEqual([r["id"] for r in json.loads(good.stdout)["records"]],
                         [r["id"] for r in self.plan["records"]])
        self.assertFalse(normal.exists())

    def real_records(self):
        raw=(APP/"reference/wb-candidates.json").read_bytes()
        plan=core.prepare_pack(raw)
        return plan, {r["key"]: r for r in plan["records"]}

    def test_real_pack_is_representative_but_not_automatic_admission(self):
        plan, rows=self.real_records()
        self.assertEqual(len(plan["records"]),61)
        kinds={kind:sum(r["kind"]==kind for r in plan["records"]) for kind in core.KINDS}
        self.assertEqual(kinds,dict(source=33,type=9,configuration=11,estimate=8))
        self.assertEqual({r["data"]["icao"] for r in plan["records"] if r["kind"]=="type"},
                         {"C172","DA20","DA40","DA42","DA62","BE36","PA44","SR22","TBM9"})
        self.assertFalse(any(r["kind"] in {"tail","empty_record","observation"} for r in plan["records"]))
        self.assertTrue(all(r["data"]["state"]=="candidate" and r["data"]["review"] is None for r in plan["records"]))
        self.assertTrue(all(r["data"]["document_id"] is None and r["data"]["document_index_identity"] is None
            and r["data"]["extraction_method"]=="unknown" for r in plan["records"] if r["kind"]=="source"))
        configs=[r["data"] for r in plan["records"] if r["kind"]=="configuration"]
        self.assertTrue(all(c["seat_count"] is None or 1<=c["seat_count"]<=8 for c in configs))
        self.assertEqual(rows["sr22-config"]["data"]["weight_limits"]["takeoff_lb"],3400)
        self.assertEqual(rows["sr22-config"]["data"]["seat_count"],4)
        self.assertIsNone(rows["g36-config"]["data"]["weight_limits"]["landing_lb"])
        self.assertIsNone(rows["c172s-config"]["data"]["weight_limits"]["zero_fuel_lb"])
        self.assertIsNone(rows["pa44-config"]["data"]["weight_limits"]["zero_fuel_lb"])
        self.assertTrue(all(c["weight_limits"]["not_applicable"]=={} for c in configs))
        self.assertEqual(rows["tbm960-config"]["data"]["seat_count"],6)
        self.assertEqual(rows["tbm960-config"]["data"]["required_crew_seat_ids"],["pilot-left"])

    def test_c172_reference_reuses_shared_profile_and_scaled_moment(self):
        sys.path.insert(0,str(APP.parents[1]/"packages/shared-sdk/python"))
        from aviation.weight_balance import C172S_LOADING_PROFILE as profile
        plan,rows=self.real_records()
        data=rows["c172s-config"]["data"]
        sample=rows["c172s-empty-example"]["data"]
        self.assertEqual(sample["basis"],"handbook-example")
        self.assertEqual((sample["empty_weight_lb"],sample["empty_position"]["moment_lb_in"]),
                         (profile.empty_weight,profile.empty_moment))
        self.assertEqual([(p["weight_lb"],p["forward_in"],p["aft_in"]) for p in data["envelope"]],
                         [(p.weight,p.forward,p.aft) for p in profile.envelope])
        stations={p["station_id"]:p for p in data["stations"]}
        self.assertEqual([stations[k]["arm_in"] for k in ["front","rear","baggage-a","baggage-b"]],[37,73,95,123])
        self.assertEqual(data["station_group_limits"][0]["maximum_weight_lb"],120)
        self.assertEqual(sum(t["usable_capacity_gal"] for t in data["fuel_tanks"]),profile.usable_fuel_capacity)
        self.assertTrue(all(t["arm_in"]==profile.fuel_arm and t["density_lb_per_gal"]==profile.fuel_density for t in data["fuel_tanks"]))
        self.assertEqual(sample["datum_id"],data["datum_id"])
        self.assertEqual(sample["empty_weight_convention"],"basic-empty-includes-unusable")
        # Reproduce the handbook's known load without treating its rounded graph
        # moments as a real-aircraft weighing or importing a fabricated observation.
        ramp_weight=sample["empty_weight_lb"]+210+340+310+56
        ramp_moment=sample["empty_position"]["moment_lb_in"]+210*48+340*37+310*73+56*95
        self.assertEqual(ramp_weight,2558)
        self.assertEqual(ramp_moment,113210)
        self.assertEqual(ramp_weight-8,2550)

    def test_da42_base_geometry_keeps_union_knots_and_equipment_holds(self):
        plan,rows=self.real_records()
        data=rows["da42ng-config"]["data"]
        envelope=data["envelope"]
        self.assertEqual([p["weight_lb"] for p in envelope],[3197,3236,3748,4189])
        self.assertEqual((envelope[0]["forward_in"],envelope[0]["aft_in"]),(92.52,96.61))
        self.assertAlmostEqual(envelope[1]["aft_in"],96.61+(97.64-96.61)*39/551,places=12)
        self.assertAlmostEqual(envelope[2]["forward_in"],92.52+(95.20-92.52)*512/953,places=12)
        self.assertEqual((envelope[-1]["forward_in"],envelope[-1]["aft_in"]),(95.2,97.64))
        self.assertEqual(data["weight_limits"]["takeoff_lb"],4189)
        self.assertEqual(data["weight_limits"]["landing_lb"],3979)
        self.assertEqual(data["weight_limits"]["zero_fuel_lb"],3891)
        self.assertIsNone(data["weight_limits"]["ramp_lb"])
        self.assertEqual(data["fuel_loading_rules"][0]["maximum_imbalance_gal"],5)
        self.assertTrue(all(t["usable_capacity_gal"]==25 and t["density_lb_per_gal"] is None for t in data["fuel_tanks"]))
        self.assertEqual(data["station_group_limits"][0]["maximum_weight_lb"],100)
        example=rows["da42ng-empty-example"]["data"]
        self.assertEqual(example["basis"],"handbook-example")
        self.assertEqual(example["empty_position"]["moment_lb_in"],302747)
        self.assertIsNone(example["datum_id"])
        self.assertEqual(example["empty_weight_convention"],"unknown")

    def test_variant_rates_and_optional_seats_do_not_pool_reference_values(self):
        plan,rows=self.real_records()
        ng=rows["da40-ng-config"]["data"];xlt=rows["da40-xlt-config"]["data"]
        self.assertEqual((ng["fuel_type"],ng["fuel_burn_gph"],ng["weight_limits"]["takeoff_lb"]),("jet-a",5.1,2888))
        self.assertEqual((xlt["fuel_type"],xlt["fuel_burn_gph"],xlt["weight_limits"]["takeoff_lb"]),("avgas",8.2,2646))
        self.assertNotEqual(ng["fuel_burn_source_id"],xlt["fuel_burn_source_id"])
        self.assertIsNone(rows["da40-type"]["data"]["fuel_burn_gph"])
        self.assertEqual(rows["da62-seven-config"]["data"]["seat_count"],7)
        self.assertIsNone(rows["da62-standard-config"]["data"]["seat_count"])
        seven_id=rows["da62-seven-config"]["id"]
        self.assertFalse(any(r["kind"]=="estimate" and r["data"]["configuration_id"]==seven_id for r in plan["records"]))
        for key in ["da62-standard-config","da62-seven-config"]:
            self.assertEqual(rows[key]["data"]["fuel_burn_gph"],11.8)
        self.assertNotIn("pa44-empty-reference",rows)
        self.assertEqual(rows["pa44-config"]["data"]["fuel_tanks"][0]["usable_capacity_gal"],54)
        self.assertEqual(rows["pa44-config"]["data"]["envelope"][0]["forward_in"],84)


if __name__ == "__main__":
    unittest.main()
