"""Synthetic graph admission tests; no real build or deployment is claimed."""
from pathlib import Path
import importlib.util
import json
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("owned_build_graph", Path(__file__).with_name("build_graph.py"))
graph = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(graph)


class GraphTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="aviation-build-graph-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.apps = [
            dict(name="meta-app", port=18001, container_port=3000, health="/health", memory_mb=128),
            dict(name="preflight-check", port=18002, container_port=3000, health="/health", memory_mb=128),
            dict(name="flight-track-analyzer", port=18003, container_port=3000, health="/health", memory_mb=128, runtime="native"),
        ]
        self.write("deploy/apps.json", dict(schema=1, domain="invalid.test", registry_owner="owned", apps=self.apps))
        for app in self.apps:
            self.write("apps/" + app["name"] + "/Dockerfile", "FROM scratch\n")
        self.write("apps/meta-app/gateway-contract.json", dict(services=[
            dict(app=app["name"], namespace="owned-"+str(n), direct="https://"+app["name"]+".invalid.test")
            for n, app in enumerate(self.apps) if app["name"] != "meta-app"]))
        self.globs = ["packages/*", "apps/*", "apps/*/frontend", "apps/*/backend"]
        self.write("package.json", dict(name="owned", private=True, packageManager="pnpm@10.34.5", workspaces=self.globs))
        self.write("pnpm-workspace.yaml", "packages:\n" + "".join('  - "'+p+'"\n' for p in self.globs))
        self.write("packages/lib/package.json", dict(name="@owned/lib", scripts=dict(build="tsc"), main="dist/index.js", types="dist/index.d.ts"))
        self.write("packages/model/package.json", dict(name="@owned/model", main="api.py"))
        self.write("packages/model/api.py", "VALUE = 1\n")
        self.write("apps/preflight-check/frontend/package.json", dict(name="owned-static", private=True, files=["resources/public"], scripts=dict(build="echo 'Source assets' && exit 0"), dependencies={"@owned/lib":"workspace:*"}))
        self.write("apps/preflight-check/frontend/resources/public/index.html", "<p>Owned fixture</p>")
        self.write("apps/flight-track-analyzer/Makefile", "build:\n\tpython3 -m compileall app\n")
        self.write("Makefile", "build-go:\n\tgo build ./...\n")
        self.write("go.mod", "module example.invalid/owned\n\ngo 1.24\n")

    def write(self, name, value):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value) if isinstance(value, (dict, list)) else value)

    def mutate(self, name, change):
        path = self.root / name
        data = json.loads(path.read_text())
        change(data)
        self.write(name, data)

    def refuses(self, code):
        with self.assertRaises(graph.Refused) as caught:
            graph.plan(self.root)
        self.assertEqual(caught.exception.code, code)

    def test_complete_plan_separates_all_product_kinds_and_never_claims_execution(self):
        plan = graph.plan(self.root)
        self.assertEqual(plan["schema"], graph.SCHEMA)
        self.assertFalse(plan["complete"])
        self.assertFalse(plan["executionPerformed"])
        self.assertFalse(plan["nativeComponentAcceptance"])
        products = {p["id"]:p for p in plan["products"]}
        self.assertEqual(len(products), 8)
        self.assertIn("image:flight-track-analyzer", products)
        self.assertIn("native:flight-track-analyzer", products)
        self.assertIn("go:root", products)
        self.assertEqual(products["package:@owned/model"]["kind"], "source-python")
        self.assertEqual(products["package:owned-static"]["kind"], "source-assets")
        self.assertEqual(products["package:@owned/lib"]["kind"], "compiled-package")

    def test_plan_does_not_execute_compilers_git_docker_or_deployment(self):
        with patch.object(subprocess, "run", side_effect=AssertionError("executed")), patch.object(subprocess, "check_output", side_effect=AssertionError("executed")):
            graph.plan(self.root)

    def test_plan_needs_no_outer_deployment_acceptance_files(self):
        self.assertFalse((self.root.parent / "verification/deployed-browser.json").exists())
        graph.plan(self.root)

    def test_dependency_order_precedes_dependents(self):
        packages = [p["name"] for p in graph.plan(self.root)["products"] if p["id"].startswith("package:")]
        self.assertLess(packages.index("@owned/lib"), packages.index("owned-static"))

    def test_missing_image_definition_refuses_entire_graph(self):
        (self.root/"apps/preflight-check/Dockerfile").unlink()
        self.refuses("catalog_invalid")

    def test_extra_application_folder_refuses_incomplete_catalog(self):
        (self.root/"apps/extra").mkdir()
        self.refuses("catalog_invalid")

    def test_duplicate_image_members_are_not_silently_deduplicated(self):
        self.mutate("deploy/apps.json", lambda d:d["apps"].append(d["apps"][0]))
        self.refuses("catalog_invalid")

    def test_duplicate_package_name_refuses(self):
        self.mutate("packages/model/package.json", lambda d:d.update(name="@owned/lib"))
        self.refuses("package_duplicate")

    def test_unknown_workspace_dependency_refuses(self):
        self.mutate("packages/lib/package.json", lambda d:d.update(dependencies={"@owned/missing":"workspace:*"}))
        self.refuses("dependency_unknown")

    def test_workspace_cycle_refuses(self):
        self.mutate("packages/lib/package.json", lambda d:d.update(dependencies={"owned-static":"workspace:*"}))
        self.refuses("dependency_cycle")

    def test_workspace_glob_drift_refuses(self):
        self.mutate("package.json", lambda d:d.update(workspaces=["packages/*"]))
        self.refuses("workspace_invalid")

    def test_undeclared_workspace_folder_refuses(self):
        self.write("apps/preflight-check/unknown/package.json", dict(name="owned-unknown", main="api.py"))
        self.refuses("workspace_coverage")

    def test_dependency_cache_is_pruned_before_membership_scan(self):
        self.write("packages/lib/node_modules/deep/bad/package.json", dict(name="not-a-workspace"))
        graph.plan(self.root)

    def test_missing_source_python_entry_refuses(self):
        (self.root/"packages/model/api.py").unlink()
        self.refuses("source_witness_missing")

    def test_source_symlink_cannot_escape_the_owned_package(self):
        (self.root/"packages/model/api.py").unlink()
        (self.root/"packages/model/api.py").symlink_to(Path(__file__))
        self.refuses("source_witness_missing")

    def test_echo_alone_does_not_create_a_product(self):
        self.mutate("apps/preflight-check/frontend/package.json", lambda d:d.pop("files"))
        self.refuses("source_witness_missing")

    def test_absent_source_assets_refuse(self):
        self.mutate("apps/preflight-check/frontend/package.json", lambda d:d.update(files=["missing"]))
        self.refuses("source_witness_missing")

    def test_empty_source_root_is_not_a_packaged_witness(self):
        (self.root/"apps/preflight-check/frontend/resources/public/index.html").unlink()
        self.refuses("source_witness_missing")

    def test_source_asset_links_refuse(self):
        (self.root/"apps/preflight-check/frontend/resources/public/linked").symlink_to(Path(__file__))
        self.refuses("source_witness_missing")

    def test_workspace_globs_cannot_escape_the_implementation(self):
        globs = ["../outside/*"]
        self.mutate("package.json", lambda d:d.update(workspaces=globs))
        self.write("pnpm-workspace.yaml", 'packages:\n  - "../outside/*"\n')
        self.refuses("output_invalid")

    def test_unknown_build_is_not_treated_as_an_absent_script_success(self):
        self.mutate("packages/lib/package.json", lambda d:d.update(scripts=dict(build="unknown-compiler")))
        self.refuses("build_unsupported")

    def test_compiled_product_needs_declared_outputs(self):
        self.mutate("packages/lib/package.json", lambda d:(d.pop("main"),d.pop("types")))
        self.refuses("outputs_missing")

    def test_unsafe_compiled_outputs_refuse(self):
        for value in ["../outside.js", "/tmp/outside.js", "dist//bad.js", "dist/\nfile", "dist\\file.js", "C:/outside.js", "dist/CON.js", "dist/trailing.", "dist/trailing "]:
            with self.subTest(value=value):
                self.mutate("packages/lib/package.json", lambda d:d.update(main=value))
                self.refuses("output_invalid")

    def test_native_runtime_cannot_be_omitted_when_its_makefile_is_missing(self):
        (self.root/"apps/flight-track-analyzer/Makefile").unlink()
        self.refuses("native_build_missing")

    def test_unknown_runtime_refuses(self):
        self.mutate("deploy/apps.json", lambda d:d["apps"][0].update(runtime="unknown"))
        self.refuses("runtime_unsupported")

    def test_go_target_cannot_succeed_without_its_module(self):
        (self.root/"go.mod").unlink()
        self.refuses("go_build_missing")

    def test_exact_package_manager_version_is_required(self):
        self.mutate("package.json", lambda d:d.update(packageManager="pnpm"))
        self.refuses("package_manager_invalid")

    def test_metadata_symlink_refuses_before_reading_it(self):
        p=self.root/"packages/model/package.json";p.unlink();p.symlink_to(self.root/"package.json")
        self.refuses("metadata_boundary")

    def test_invalid_json_has_a_stable_refusal(self):
        self.write("packages/model/package.json", "{")
        self.refuses("metadata_invalid")


if __name__ == "__main__":
    unittest.main()
