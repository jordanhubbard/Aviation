"""Check the installed airport asset from a Python SDK wheel."""

from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def main(wheel: Path) -> None:
    source = Path(__file__).resolve().parent.parent / "data"
    with TemporaryDirectory() as directory:
        scratch = Path(directory)
        installed = scratch / "installed"

        with ZipFile(wheel) as archive:
            asset = "aviation/_airport_data"
            provenance = archive.read(f"{asset}/provenance.json")
            dataset = archive.read(f"{asset}/airports_cache.json")
            assert provenance == (source / "provenance.json").read_bytes()
            assert sha256(dataset).hexdigest() == json.loads(provenance)["artifact"]["sha256"]

        subprocess.run(
            [
                sys.executable, "-m", "pip", "--isolated", "--disable-pip-version-check",
                "install", "--no-index", "--no-deps", "--target", str(installed),
                str(wheel.resolve()),
            ],
            cwd=scratch, check=True, timeout=60,
        )

        override = scratch / "override.json"
        override.write_text(
            '[null,{"icao":"KJNK","latitude":true,"longitude":30},'
            '{"icao":"KAAA","name":"Override","latitude":1,"longitude":2}]',
            encoding="utf-8",
        )
        env = os.environ.copy()
        for key in ("AVIATION_AIRPORTS_DATA", "AVIATION_AIRPORTS_DATA_PATH", "AIRPORTS_DATA_PATH"):
            env.pop(key, None)

        subprocess.run(
            [
                sys.executable, "-I", "-c",
                """
from pathlib import Path
import os
import sys

installed, override = map(Path, sys.argv[1:])
sys.path.insert(0, str(installed))

import aviation.airports
from aviation.airports import AirportDatabase

assert Path(aviation.airports.__file__).is_relative_to(installed)
airport = AirportDatabase().get_airport_coordinates("KSFO")
assert airport is not None and airport["icao"] == "KSFO"

assert AirportDatabase(str(override)).get_airport_coordinates("KSFO") is None
assert AirportDatabase(str(override)).get_airport_coordinates("KJNK") is None
assert AirportDatabase(str(override)).get_airport_coordinates("KAAA")["name"] == "Override"

os.environ["AVIATION_AIRPORTS_DATA"] = str(override)
assert AirportDatabase().get_airport_coordinates("KAAA")["name"] == "Override"
bundled = installed / "aviation" / "_airport_data" / "airports_cache.json"
assert AirportDatabase(str(bundled)).get_airport_coordinates("KSFO")["icao"] == "KSFO"
""",
                str(installed), str(override),
            ],
            cwd=scratch, env=env, check=True, timeout=60,
        )
    print("Installed Python wheel verified airport asset, provenance, default lookup, and overrides")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
