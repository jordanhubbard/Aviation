# Airport snapshot provenance qualification

- **Status:** partial
- **Owning tracker:** [#442](https://github.com/jordanhubbard/Aviation/issues/442)
- **Completion evidence:** candidate acquisition, repeat build and binding parity below; native asset admission and consumer cutover pending

The retained 82,870-record snapshot remains unchanged at SHA-256
`2ea6613ebf69ace3a39f31c3cf0d5ec2384220866c5514ddc2ff000f7bd854d3`.
Its historical acquisition date and input checksum remain unknown. This new
candidate does not backfill those missing facts or replace runtime data.

## Exact candidate source

The [official OurAirports data repository](https://github.com/davidmegginson/ourairports-data)
identifies itself as the project's daily data download and links the original
OurAirports documentation. GitHub metadata and the selected source artifacts
were read on November 18, 2026. The selected commit is
[`13c732d99cd8a0147f3a42533bff671bcb8000cf`](https://github.com/davidmegginson/ourairports-data/tree/13c732d99cd8a0147f3a42533bff671bcb8000cf),
whose recorded commit time is `2026-11-18T02:53:12Z`.

The original `https://ourairports.com/data/` and CSV endpoints failed HTTPS
certificate validation in the retained attempt. No TLS verification was disabled.
The separate candidate uses commit-pinned HTTPS files from the official repository;
it does not silently relabel them as a successful original-site download.

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| airports.csv | 12,761,885 | `8d406ed66ccc287f75b718a6681fa73d080ba61332bad47abf46bd3e21171558` |
| LICENSE | 1,211 | `6b0382b16279f26ff69014300541967a356a666eb0b91b422f6862f6b7dad17e` |
| README.md | 1,487 | `e8223c5ca7e99c33caf54bd795c4f86d0c4d28adec16a9453b0e1f4fc4b9c6f4` |

All three downloads returned HTTP 200 under normal certificate verification.
The CSV completed at `2026-11-18T20:03:25.321757Z`. Repository metadata identifies
Unlicense; the exact LICENSE contains its public-domain dedication. This records
the candidate's upstream declaration and does not change this repository's license.

## Actual transformation and comparison

The unchanged retained
`components/legacy-project-wrapper/implementation/apps/flight-planner/scripts/build_data_caches.py`
(`sha256:87f7773096f0d9cb2bca3c75b06b1f9bee552f094fe2b00c9b22013b53280178`)
ran `build_airports_cache` twice against the exact downloaded CSV, with distinct
new output paths. Both outputs are byte-identical:

- 15,436,970 bytes; SHA-256 `b7399cc26ffd9f590f0eeab529e9c6927b663fa0e7034fbf8c8d61b1faff2d14`.
- 86,371 CSV records become 85,862 output records. The existing first-selected-code
  policy omits 509 duplicate chosen identifiers; no records fail coordinate parsing.
- Every output has an identifier and finite WGS-84 coordinates in range. All 85,862
  records pass the actual Python SDK normalizer.
- The actual built TypeScript SDK `readBundledAirports` and Python normalizer agree
  on row order and all ten compared fields: icao, iata, name, city, country, region,
  type, latitude, longitude and elevation. Missing optional strings compare as empty
  strings and missing elevation as null; decoded JSON numbers compare without a
  tolerance. This is observed selected-binding behavior, not native regeneration.

Relative to the retained output, the existing chosen-identifier policy produces
3,793 added keys, 801 removed keys and 5,379 changed records at shared keys. Those
counts describe generated keys; they do not prove physical-airport continuity.
No identifier policy or generator source was changed.

The repeated comparison retains its exact executable comparator and before/after
hashes for the candidate, both selected normalizer artifacts and both executables.
Python 3.14.7 and Node 22.23.4 were observed; this is not qualification of another
Python target. Raw decoded JSON structures are not identical: TypeScript omits
some empty optional fields which Python represents explicitly. The stated absence
equivalence is part of this comparison, not an SDK schema change.

| Comparison evidence | SHA-256 |
| --- | --- |
| Executed comparator | `824cd5ac5a9d12136924c90f768b9deb97dafcac87319a19f3b1f844ef3ebd2e` |
| Selected Python normalizer | `a4b2df1fa26082be52cd7a81b13967ef192ef7fd0bd1058777cb84f4b590d64a` |
| Selected built TypeScript normalizer | `a5cb578df3fa165e668593f1423cc6dc0e137394fc9324196a8f5ffbe0778d41` |
| TypeScript normalized output | `72caf0c765d74bd9832831e81843ee070f623ab1e04a41d9268aee66997603df` |

A subsequent comparison uses the existing project Python 3.13.18 environment and
Node 22.23.4. It verifies the imported Python module, function source and code
filename against the hashed normalizer, and Node's resolved module against the
hashed TypeScript artifact. All 85,862 rows still match under the same stated
absence equivalence; input hashes are unchanged across execution and the normalized
TypeScript output digest remains identical. The retained executed comparator has
SHA-256 `361e2c964d0eae499e64561709719dde133565a3edb84789a7ee796559d1da06`.
The earlier Python 3.14 comparison remains separate historical evidence.

To reproduce, download the three named files from the exact commit under
`https://raw.githubusercontent.com/davidmegginson/ourairports-data/`, retaining
acquisition times and checking the listed digests. Invoke the existing
`build_airports_cache(airports_csv=..., out_json=...)` on the CSV twice into new
candidate paths; compare bytes and run both existing SDK normalization surfaces.
Never overwrite the retained cache as part of qualification.

## Remaining authority boundary

The raw CSV, upstream declarations, both candidate outputs, per-file download
receipts, duplicate-key accounting and cross-binding comparison remain in ignored
qualification evidence. Independent review approved this scoped evidence and its
explicit comparison policy. These observations establish
reproducible candidate provenance and selected-binding normalization only. They do
not establish physical data accuracy, navigation suitability, signed provider
attestation, a native Component-owned asset, an installed npm package, application
acceptance, a current retained-parity receipt or deployment.

Before any promotion, author and review the exact required-asset tuple and its
provenance/refresh contract, lock the selected bytes through the ordinary lifecycle,
qualify native consumers and packaging with verified imported module/function
origins as well as intended artifact hashes, then verify affected applications and
the current retained lifecycle. Preserve the old snapshot until that cutover qualifies.


## Reviewed native integration direction

The first service-health native cutover and its supported SDK/consumer gates precede
airport asset authoring. Independent design review supports keeping this catalog
inside the existing airport capability with an explicit additive public contract,
rather than attaching unused data to the current pure-query interface or creating
a decorative Component. This is design direction, not asset admission.

The future specification/interface revision must define:

- An explicit bundled-catalog factory and metadata accessor. Existing injected-record
  APIs and their defaults remain unchanged.
- Metadata bound to the loaded and verified bytes: snapshot digest/count, upstream
  revision/source hashes, generator identity and provenance version. Acquisition
  time describes an observation, not a freshness guarantee.
- Required immutable catalog JSON, provenance and upstream LICENSE assets, locked
  through the ordinary lifecycle and actually consumed by factory/packaging.
- Bounded offline loading at fixed package-relative paths. Runtime lookup must not
  use network access, cwd search, environment fallback or retained-data fallback.
- Whole-catalog refusal for missing, truncated, mismatched or invalid bundled assets.
  Preserve the existing pure normalizer's separate omission semantics.
- Record ownership that prevents caller mutation from changing the shared catalog.
  Source-specific acquisition and transformation remain outside the runtime API.

Independent acceptance must bind expected bytes/count/query results, reject missing
and tampered assets, inspect actual generated package membership and exercise
relocated consumers. Each language and packaging profile qualifies separately;
a TypeScript npm result does not establish Python packaging.

Static inspection of the current SDK code finds a 16 MiB per-file limit in the
TypeScript inventory and 32 MiB aggregate limits there and in composition. The
candidate JSON is 1,340,246 bytes below that per-file limit. Other files count toward
the aggregate limit. This is feasibility evidence only: custody, materialization,
package/runtime limits and actual asset-bearing consumer behavior remain unqualified.
No Component intent, lock, native registration, runtime loader or dataset was changed
by this design checkpoint.
