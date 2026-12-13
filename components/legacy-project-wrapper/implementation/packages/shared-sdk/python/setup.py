"""
Aviation Shared SDK - Python Package

Shared aviation utilities for Python applications.
"""

from pathlib import Path
from shutil import copyfile

from setuptools import find_packages, setup
from setuptools.command.build_py import build_py
from setuptools.command.sdist import sdist


_AIRPORT_FILES = ("airports_cache.json", "provenance.json")


def _airport_assets() -> tuple[Path, ...]:
    package = Path(__file__).resolve().parent
    for directory in (package / "airport-data", package.parent / "data"):
        assets = tuple(directory / name for name in _AIRPORT_FILES)
        if any(asset.exists() for asset in assets):
            if not all(asset.is_file() for asset in assets):
                raise FileNotFoundError(f"Airport bundle is incomplete in {directory}")
            return assets
    # Several application images install the Python source and supply data at runtime.
    return ()


def _copy_airport_assets(target: Path) -> None:
    assets = _airport_assets()
    if assets:
        target.mkdir(parents=True, exist_ok=True)
        for asset in assets:
            copyfile(asset, target / asset.name)
    else:
        for name in _AIRPORT_FILES:
            (target / name).unlink(missing_ok=True)


class BuildPy(build_py):
    def run(self) -> None:
        super().run()
        if not self.dry_run and not self.editable_mode:
            _copy_airport_assets(Path(self.build_lib) / "aviation" / "_airport_data")


class SourceDistribution(sdist):
    def make_release_tree(self, base_dir: str, files: list[str]) -> None:
        super().make_release_tree(base_dir, files)
        if not self.dry_run:
            _copy_airport_assets(Path(base_dir) / "airport-data")


setup(
    name="aviation-shared-sdk",
    version="0.12.0",
    description="Shared aviation utilities for Python applications",
    author="Aviation Team",
    packages=find_packages(),
    cmdclass={"build_py": BuildPy, "sdist": SourceDistribution},
    python_requires=">=3.11",
    install_requires=[
        "httpx>=0.25.0",  # For weather API requests
        "pytz>=2024.1",  # For shared aviation date/time utilities
    ],
    classifiers=[
        "Development Status :: 3 - Alpha",
        "Intended Audience :: Developers",
        "License :: OSI Approved :: MIT License",
        "Programming Language :: Python :: 3.11",
    ],
)
