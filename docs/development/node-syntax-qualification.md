# Node syntax qualification and caller inventory

Status: partial, owned by [#640](https://github.com/jordanhubbard/Aviation/issues/640) under [#442](https://github.com/jordanhubbard/Aviation/issues/442). Node parser admission is distinct from the TypeScript AST source census and from runtime/import/behavioral proof.

The Analyzer's `make test-static` calls `scripts/qualify_node_syntax.py` with explicit module stdin grammar over `app/static/*.js`. Its HTML entry uses `type="module"`; the application imports `charts.js`/`help.js`, which export their interfaces. A Python backend package's lack of Node `type` metadata does not override this browser module contract. The qualifier never infers grammar from an ambiguous `.js` filename or changes package type to make a check pass.

```sh
make -C apps/flight-track-analyzer test-static NODE=/absolute/path/to/node
python3 -I -S -B scripts/qualify_node_syntax.py --node /absolute/path/to/node --grammar commonjs /selected/source.js
```

The CommonJS positive probe also contains a top-level return, distinguishing its wrapper grammar from module parsing. The private qualifier's `--grammar` is required (`module` or `commonjs`). It first binds the resolved carrier and observed version, requires a valid throwing/export probe to pass without execution, requires an invalid declaration prefixed to each actual source to fail with exit1/SyntaxError, then accepts only unchanged actual source with exit0/empty output. A carrier that always returns success is unavailable. Missing Node, unknown grammar, signals, spawn/control/diagnostic failures and changed selections cannot become successful skipped syntax checks. Qualification stdout uses `aviation/node-syntax-qualification@1`; unsuccessful qualification exits nonzero with a fixed refused/unavailable code and no echoed source diagnostic.

Every direct probe has a ten-second requested deadline and a 4096-byte combined stdout/stderr cap. Streams are drained with active bounds; ambient Node preload settings are not forwarded. Cleanup requests kill/wait for that owned direct child; pending cleanup is unavailable. Source is regular single-link UTF8, at most512KiB/file,128 inputs and8MiB total. The resolved carrier read is capped at512MiB. SHA256 and selected metadata are rechecked, including final source-selector resolution. These are per-probe/direct-child and selected sequential observations, not whole-command, hard-kernel, arbitrary-descendant, atomic or transitive custody guarantees. No application imports or program bodies are evaluated by the syntax operation.

The root retained test pipeline runs the qualifier's maintained controls, while the Analyzer build requires its actual static qualification. The control suite covers real module/CommonJS nonexecution, actual client inputs, wrong/unknown grammar, missing tools, dishonest carriers, output/time/signal failures and changing source/carrier/selector bindings. Native Component, browser and platform acceptance retain their own gates.

## Caller and authority inventory

The initial inspection used clean source `503a7a792` (tree-identical to accepted main `8a3b1aeba`). The adoption base `79ed6badc` changes only the source packet/documentation/receipt from that code. Current qualification changes are described below; historical outcomes remain historical.

| Boundary | Grammar/context | Current disposition |
| --- | --- | --- |
| Analyzer Makefile and `app/static/*.js` | Explicit module stdin, established by its HTML module entry and imports/exports | Require the private qualifier before successful static/build acceptance; missing Node is unavailable |
| `scripts/qualify_node_syntax.py` | Required explicit module/CommonJS argument; selected sources are passed through stdin | Current private qualification interface, with bounded valid/invalid controls and no package-type inference |
| `verification/source-promotions/service-health/baseline/package.json` | Bare `node --check src/index.js`; source uses `module.exports`, package has no `type` | Pinned promotion baseline: preserve its bytes and original evidence. Its historical command is not credited as current grammar qualification; no historical command replay or baseline rewrite is performed here |
| `skills/specification-to-source/javascript-portable-json-application/SKILL.md` and local-service-health mirror | Framework-owned guidance contains bare `node --check` | Copied authority remains unchanged. Explicit grammar/context needs upstream disposition; this project change does not claim that guidance is repaired |
| Separate `jordanhubbard/codex-ios` recording-origin test | Explicit module stdin over the actual inspector, with existing valid/nonexecution and invalid controls | Separate owner/repository; local source review is not Aviation CI/publication evidence |
| `scripts/check_application_function_audit.cjs` | Pinned TypeScript syntax census, not Node `--check` | Separate bounded AST evidence; does not establish Node runtime-language validity or effective package grammar |

Literal tracked caller searches are evidence for their declared inspection scope. They do not prove absence of dynamically assembled/private historical commands, or qualify earlier unrecorded source/tool environments. Wider/historical claim review and framework authority disposition remain open in #640. The retired Flight Tracker React scaffold's source classification remains in #442; no application source is removed or relabeled merely to pass syntax admission.
