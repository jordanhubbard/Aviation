#!/usr/bin/env python3
"""Read the complete retained build graph; never execute a product producer."""
from __future__ import annotations

import argparse
import graphlib
import importlib.util
import json
from pathlib import Path
import re

SCHEMA = "aviation/build-product-graph@1"
IMPLEMENTATION = Path(__file__).resolve().parents[1]
PACKAGE_NAME = re.compile(r"(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*")
SOURCE_ECHO = re.compile(r"""echo\s+(['"])[^'"]+\1\s*&&\s*exit\s+0""")
MAX_PACKAGES = 512


class Refused(ValueError):
    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code = code


def require(value: object, code: str, detail: str) -> None:
    if not value:
        raise Refused(code, detail)


def read_json(root: Path, relative: str) -> dict:
    path = root / relative
    require(path.is_file() and not path.is_symlink() and
            path.resolve().is_relative_to(root), "metadata_boundary", relative)
    require(path.stat().st_size <= 1048576, "metadata_bound", relative)
    try:
        value = json.loads(path.read_text())
    except (ValueError, UnicodeError) as error:
        raise Refused("metadata_invalid", relative) from error
    require(isinstance(value, dict), "metadata_invalid", relative)
    return value


def relative_output(value: object, *, pattern: bool = False) -> str:
    require(isinstance(value, str) and value, "output_invalid", "output path required")
    value = value[2:] if value.startswith("./") else value
    require(not value.startswith("/") and "\\" not in value and
            not any(ord(c) < 32 or ord(c) == 127 for c in value) and
            all(p not in {"", ".", ".."} for p in value.split("/")),
            "output_invalid", "output must stay inside its package")
    require(not any(c in value for c in '<>:"|?'), "output_invalid", "nonportable output path")
    require(pattern or not any(c in value for c in "*?[]"), "output_invalid",
            "unexpected output pattern")
    reserved = {"CON", "PRN", "AUX", "NUL"} | {prefix + str(n) for prefix in ("COM", "LPT") for n in range(1, 10)}
    require(all(not part.endswith((" ", ".")) and part.split(".", 1)[0].upper() not in reserved
                for part in value.split("/")), "output_invalid", "nonportable output name")
    return value


def declared_outputs(manifest: dict) -> list[str]:
    result: set[str] = set()
    for field in ("main", "module", "types"):
        if field in manifest:
            result.add(relative_output(manifest[field]))
    binary = manifest.get("bin", {})
    if isinstance(binary, str):
        result.add(relative_output(binary))
    else:
        require(isinstance(binary, dict), "output_invalid", "invalid bin declaration")
        for value in binary.values():
            result.add(relative_output(value))
    def exports(value: object) -> None:
        if value is None:
            return
        if isinstance(value, str):
            result.add(relative_output(value, pattern=True))
        elif isinstance(value, dict):
            for item in value.values():
                exports(item)
        elif isinstance(value, list):
            for item in value:
                exports(item)
        else:
            raise Refused("output_invalid", "invalid package exports")
    exports(manifest.get("exports"))
    return sorted(result)


def load_helper(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    require(spec and spec.loader, "helper_unavailable", name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def source_witness(path: Path, owner: Path) -> None:
    require(path.exists() and not path.is_symlink() and path.resolve().is_relative_to(owner.resolve()),
            "source_witness_missing", "source output must stay within its package")
    if path.is_file():
        require(path.stat().st_size > 0, "source_witness_missing", "empty source output")
        return
    count = 0
    nonempty = False
    for child in path.rglob("*"):
        count += 1
        require(count <= 4096, "source_witness_bound", "source output traversal bound")
        require(not child.is_symlink(), "source_witness_missing", "source output link refused")
        if child.is_file() and child.stat().st_size > 0:
            nonempty = True
    require(nonempty, "source_witness_missing", "empty source output")


def package_product(root: Path, relative: str, manifest: dict, deps: list[str]) -> dict:
    name = manifest.get("name")
    require(isinstance(name, str) and PACKAGE_NAME.fullmatch(name),
            "package_name_invalid", relative)
    scripts = manifest.get("scripts", {})
    require(isinstance(scripts, dict), "package_invalid", relative)
    build = scripts.get("build")
    require(build is None or isinstance(build, str), "package_invalid", relative)
    product = dict(id="package:" + name, kind="", path=relative, name=name,
                   dependencies=deps, buildScript=build, outputs=[])
    if build and "vite build" in build:
        product.update(kind="browser-bundle", outputsResolvedBy="owning-vite-config")
    elif build and re.match(r"^\s*tsc(?:\s|$)", build):
        outputs = declared_outputs(manifest)
        require(outputs, "outputs_missing", relative)
        product.update(kind="compiled-package", outputs=outputs)
    elif build is None and str(manifest.get("main", "")).endswith(".py"):
        output = relative_output(manifest["main"])
        source_witness(root / relative / output, root / relative)
        product.update(kind="source-python", outputs=[output], compilationRequired=False)
    elif build and SOURCE_ECHO.fullmatch(build.strip()):
        sources = manifest.get("files")
        require(isinstance(sources, list) and sources, "source_witness_missing", relative)
        outputs = [relative_output(item) for item in sources]
        for output in outputs:
            source_witness(root / relative / output, root / relative)
        product.update(kind="source-assets", outputs=outputs, compilationRequired=False)
    else:
        raise Refused("build_unsupported", relative)
    return product


def plan(implementation: Path = IMPLEMENTATION) -> dict:
    root = Path(implementation).resolve()
    deployment = load_helper("_aviation_build_catalog", IMPLEMENTATION / "deploy/deploy.py")
    workspace = load_helper("_aviation_build_workspace", IMPLEMENTATION /
                            "scripts/check_workspace_package_graph.py")
    try:
        _, apps = deployment.load_build_catalog(root)
    except (ValueError, KeyError, TypeError, OSError) as error:
        raise Refused("catalog_invalid", str(error)) from error
    require(apps, "catalog_invalid", "empty image catalog")
    products = [dict(id="image:" + app["name"], kind="image", path=".",
                     application=app["name"], platform=deployment.IMAGE_PLATFORM,
                     dockerfile="apps/" + app["name"] + "/Dockerfile") for app in apps]
    manifest = read_json(root, "package.json")
    globs = workspace.workspace_globs(root)
    require(manifest.get("workspaces") == globs and globs, "workspace_invalid",
            "workspace declarations disagree")
    for pattern in globs:
        relative_output(pattern, pattern=True)
    require(isinstance(manifest.get("packageManager"), str) and re.fullmatch(r"pnpm@\d+\.\d+\.\d+", manifest["packageManager"]), "package_manager_invalid", "exact pnpm version required")
    try:
        scanned = workspace.workspace_manifests(root)
    except AssertionError as error:
        raise Refused("workspace_invalid", str(error)) from error
    covered = {p.parent.relative_to(root).as_posix()
               for pattern in globs for p in root.glob(pattern + "/package.json")}
    require(scanned == covered and 0 < len(scanned) <= MAX_PACKAGES,
            "workspace_coverage", "workspace membership mismatch")
    packages: dict[str, dict] = {}
    for path in sorted(scanned):
        data = read_json(root, path + "/package.json")
        try:
            deps = workspace.manifest_workspace_dependencies(data)
        except AssertionError as error:
            raise Refused("package_invalid", path) from error
        product = package_product(root, path, data, deps)
        require(product["name"] not in packages, "package_duplicate", product["name"])
        packages[product["name"]] = product
    for product in packages.values():
        require(set(product["dependencies"]) <= set(packages),
                "dependency_unknown", product["name"])
    try:
        order = list(graphlib.TopologicalSorter(
            {name: tuple(sorted(p["dependencies"])) for name, p in packages.items()}).static_order())
    except graphlib.CycleError as error:
        raise Refused("dependency_cycle", "workspace dependency cycle") from error
    products.extend(packages[name] for name in order)
    for app in apps:
        runtime = app.get("runtime", "container")
        require(runtime in {"container", "native"}, "runtime_unsupported", app["name"])
        if runtime == "native":
            require(app["name"] == "flight-track-analyzer",
                    "native_build_unsupported", app["name"])
            path = "apps/" + app["name"]
            require((root / path / "Makefile").is_file(),
                    "native_build_missing", app["name"])
            products.append(dict(id="native:" + app["name"], kind="native-analyzer",
                                 path=path, target="build"))
    makefile = (root / "Makefile").read_text()
    go = (root / "go.mod").is_file()
    require(go == bool(re.search(r"^build-go:", makefile, re.M)),
            "go_build_missing", "Go module/build target mismatch")
    if go:
        products.append(dict(id="go:root", kind="go", path=".", target="./..."))
    require(len({p["id"] for p in products}) == len(products),
            "product_duplicate", "duplicate product identity")
    return dict(schema=SCHEMA, state="plan", complete=False, executionPerformed=False,
                nativeComponentAcceptance=False, packageManager=manifest.get("packageManager"),
                products=products)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=IMPLEMENTATION)
    args = parser.parse_args()
    try:
        result = plan(args.root)
    except (Refused, OSError, ValueError) as error:
        print(json.dumps(dict(schema=SCHEMA, state="refused", complete=False,
                              executionPerformed=False,
                              error=dict(code=error.code if isinstance(error, Refused) else
                                         "input_invalid", detail=str(error)))))
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
