# School browser asset fixture

Private isolated-qualification input for issue #750. These are real, unmodified
upstream dependency bodies; normal application CDN delivery is unchanged.
`manifest.json` fixes every original URL, local filename, byte count, SHA256 and
source/license record. No package-manager install scripts ran to collect them.

Font Awesome 6.0.0, Bootstrap 5.3.0 and Flatpickr 4.6.13 files were extracted from
registry distributions after verifying their recorded SHA512 integrity. Eight
available successful response bodies in the original 009 native trace match exactly.
Inter's CSS is that original captured response; its complete referenced v20 font
closure is retained. The Google-hosted version is not treated as a font build
commit. The separate upstream license revision and all supplied package notices
are copied alongside the inputs. Full archives and collection evidence remain in
operator-qualification/750-school-assets/upstream-releases-r1 outside source.

Update only by deliberate source/provenance review: fetch the selected upstream
release, verify integrity and existing captured-byte comparisons, traverse every
CSS font URL, retain notices, regenerate the manifest and run failure/current
browser controls plus current native acceptance. Never refresh this registry at
runtime or admit unknown CDN paths. Other legacy template references, including
unobserved FullCalendar declarations, are not silently replaced by empty responses.

See components/legacy-project-wrapper/specs/hosted-asset-fixtures.md for ownership,
exposure, byte bounds, discovery and qualification requirements.
