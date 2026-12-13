# Bundled airport data

`airports_cache.json` is a generated snapshot of the OurAirports airport catalog,
not SDK source code. OurAirports releases its downloadable data to the public domain;
see <https://ourairports.com/data/>. Attribution is appreciated but not required.

`provenance.json` records the source revision, source and output digests, and record
count. The planner's `scripts/build_data_caches.py` function `build_airports_cache`
reproduces both retained caches byte for byte from the
[May 25, 2025 CSV revision](https://github.com/davidmegginson/ourairports-data/blob/d477918041c463f904547ee3d9a2a8d4794c4a03/airports.csv).
The provider's publication timestamp identifies the source revision. The original
download time and operational freshness remain unknown. Treat the snapshot as
historical reference data. A future refresh must record the source digest and
acquisition time before replacing this snapshot.

The `elevation` field is the source `elevation_ft` value: mean sea level in feet.
The repository's MIT license covers SDK code; this public-domain dataset retains the
separate status recorded here.

The Airports Component lock binds the data and its provenance to the SDK files.
Its snapshot selector uses the existing immutable Aviation commit URL for the
15 MB JSON. Framework lock and asset admission can fetch that pinned file over
HTTPS. Installed SDKs read their local bundled copies.

When refreshing the snapshot, publish the verified new bytes in Aviation, update
the Component selector to that exact commit and SHA-256, pin the updated
provenance, and regenerate the Component lock through `litai lock`.
