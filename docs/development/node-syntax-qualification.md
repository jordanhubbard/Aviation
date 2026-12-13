# Node syntax qualification and caller inventory

Status: partial, owned by [#640](https://github.com/jordanhubbard/Aviation/issues/640) under [#442](https://github.com/jordanhubbard/Aviation/issues/442). Node parser admission is distinct from the TypeScript AST source census and from runtime/import/behavioral proof.

The Analyzer's `make test-static` calls `scripts/qualify_node_syntax.py` with explicit module stdin grammar over `app/static/*.js`. Its HTML entry uses `type="module"`; the application imports `charts.js`/`help.js`, which export their interfaces. A Python backend package's lack of Node `type` metadata does not override this browser module contract. The qualifier never infers grammar from an ambiguous `.js` filename or changes package type to make a check pass.

```sh
make -C apps/flight-track-analyzer test-static NODE=/absolute/path/to/node
python3 -I -S -B scripts/qualify_node_syntax.py --node /absolute/path/to/node --grammar commonjs /selected/source.js
```

The CommonJS positive probe also contains a top-level return, distinguishing its wrapper grammar from module parsing. The private qualifier's `--grammar` is required (`module` or `commonjs`). It first binds the resolved carrier and observed version, requires a valid throwing/export probe to pass without execution, requires an invalid declaration prefixed to each actual source to fail with exit1/SyntaxError, then accepts only unchanged actual source with exit0/empty output. A carrier that always returns success is unavailable. Missing Node, unknown grammar, signals, spawn/control/diagnostic failures and changed selections cannot become successful skipped syntax checks. Qualification stdout uses `aviation/node-syntax-qualification@1`; unsuccessful qualification exits nonzero with a fixed refused/unavailable code and no echoed source diagnostic.

One 60-second monotonic deadline covers the qualification from carrier selection through final source readback. It stops admission of further probes and refuses late success with `qualification_timeout`. Each direct probe has a ten-second requested deadline or the remaining qualification time, whichever is shorter, and a 4096-byte combined stdout/stderr cap. Streams are drained with active bounds; ambient Node preload settings are not forwarded. Cleanup requests kill/wait for that owned direct child; pending cleanup is unavailable. Source is regular single-link UTF8, at most512KiB/file,128 inputs and8MiB total. The resolved carrier read is capped at512MiB. SHA256 and selected metadata are rechecked, including final source-selector resolution. The deadline governs probe admission and successful qualification. Blocking OS calls and the owned-child settlement window can outlast it. The observations are sequential and do not establish atomic or transitive custody. No application imports or program bodies are evaluated by the syntax operation.

The root retained test pipeline runs the qualifier's maintained controls, while the Analyzer build requires its actual static qualification. The control suite covers real module/CommonJS nonexecution, actual client inputs, wrong/unknown grammar, missing tools, dishonest carriers, output/time/signal failures and changing source/carrier/selector bindings. Native Component, browser and platform acceptance retain their own gates.

## Caller and authority inventory

The initial inspection used clean source `503a7a792` (tree-identical to accepted main `8a3b1aeba`). The adoption base `79ed6badc` changes only the source packet/documentation/receipt from that code. Current qualification changes are described below; historical outcomes remain historical.

| Boundary | Grammar/context | Current disposition |
| --- | --- | --- |
| Analyzer Makefile and `app/static/*.js` | Explicit module stdin, established by its HTML module entry and imports/exports | Require the private qualifier before successful static/build acceptance; missing Node is unavailable |
| `scripts/qualify_node_syntax.py` | Required explicit module/CommonJS argument; selected sources are passed through stdin | Current private qualification interface, with bounded valid/invalid controls and no package-type inference |
| `verification/source-promotions/service-health/baseline/package.json` | Bare `node --check src/index.js`; source uses `module.exports`, package has no `type` | Pinned promotion baseline: preserve its bytes and original evidence. Its historical command is not credited as current grammar qualification; no historical command replay or baseline rewrite is performed here |
| `skills/specification-to-source/javascript-portable-json-application/SKILL.md` | Establish the intended grammar and effective package context. Qualify the selected carrier with nonexecuting valid and invalid controls under a shared finite budget | Version 1.4.13 from upstream [#541](https://github.com/jordanhubbard/literate-ai/pull/541) |
| Local-service-health skill mirror | Historical copy with the earlier filename check | Retain its original generation inputs and qualification history |
| Separate `jordanhubbard/codex-ios` recording-origin test | Explicit module stdin over the actual inspector, with existing valid/nonexecution and invalid controls | Separate owner/repository; local source review is not Aviation CI/publication evidence |
| `scripts/check_application_function_audit.cjs` | Pinned TypeScript syntax census, not Node `--check` | Separate bounded AST evidence; does not establish Node runtime-language validity or effective package grammar |

Literal tracked caller searches are evidence for their declared inspection scope. They do not prove absence of dynamically assembled/private historical commands, or qualify earlier unrecorded source/tool environments. Wider/historical claim review and framework authority disposition remain open in #640. The retired Flight Tracker React scaffold's source classification remains in #442; no application source is removed or relabeled merely to pass syntax admission.


## Bounded package and process-construction review

A read-only review of tracked package scripts and process/Make/wrapper construction at `79ed6badc69c2e1cf0456b61197364635c2aa9ac`, plus the separately reviewed qualifier changes delivered in [PR #711](https://github.com/jordanhubbard/Aviation/pull/711), identified no additional fixed Node syntax-check producer within its inspected scope. Generic command launchers have no single inferable grammar: their selected caller commands determine it.

| Inspected boundary | Grammar/context disposition |
| --- | --- |
| Root/package build delegation | Inspected manifest scripts delegate build/test names to TypeScript, Vite, test runners or runtime entries; no additional constructed syntax-check flag was identified |
| `deploy/browser-runtime.mjs` | Forwards `process.execArgv` and entry arguments during runtime re-execution; does not construct a syntax check locally |
| `packages/ai-explainer/src/run.ts` | Launches caller-supplied backend positionals; grammar depends on the selected command |
| `packages/shared-sdk/src/e2e/index.ts` | Wraps caller vectors with shell or a Node `-e` supervisor; supervisor/application execution is separate from syntax-only evidence |
| `deploy/isolated-e2e.mjs`, `deploy/isolated-native-e2e.mjs` | Launch fixed `deploy/remote-e2e.mjs` runtime entries with explicit module context |
| `deploy/browser-runner.test.mjs` | Uses explicit module `-e` execution, not syntax-only acceptance |
| Static source readers and `application_reader_transport.py` | Separately bounded parser and transport contracts, not additional Node syntax-check callers |

Review depth matters. All script mappings and `type` values were read from 26 tracked manifest paths, including the root compatibility symlink; these are not 26 independent packages. Full bodies were read for `browser-runtime.mjs` and `ai-explainer/src/run.ts`; selected ranges were read for SDK E2E command wrappers (lines 220–288 at the pinned revision), source-auditor parser construction (1–85), workspace graph checker (1–90) and reader transport (15–57). Analyzer Makefile/module entry/import/export evidence and the service-health baseline manifest/source were read. Isolated E2E, deployment helpers, root/Missions Makefiles, Analyzer deployment and CI were inspected through matching call-site excerpts; some excerpt output was truncated, so this is not a complete-body review of those files. The new qualifier scripts/specification/docs were reviewed separately from the base revision membership below.

### Reproduce the selected path membership

These reconstructed records bind ordered **path names**, not file contents, contemporary execution custody or completed individual review. The base tree has 1,203 selected path entries, 103 process-pattern candidates and 26 manifest paths. The 103 candidates were not all individually reviewed. The original candidate-name display used `head -130`; the reconstructed 103-name membership is below that limit. Preserve returned ordering and the final LF when reproducing the hashes.

Run this source-only inventory from a checkout containing the pinned Git revision. It reads Git objects and does not run application, parser or historical commands:

```sh
python3 - <<'PYCODE'
import fnmatch
import hashlib
import json
import subprocess

rev = "79ed6badc69c2e1cf0456b61197364635c2aa9ac"
selectors = ["*.py", "*.js", "*.cjs", "*.mjs", "*.ts", "*.sh",
             "*Makefile*", "*package.json", ".github/*"]

def git(*args):
    return subprocess.check_output(["git", *args], text=True)

raw = git("ls-tree", "-r", "--name-only", "-z", rev)
assert raw.endswith("\0")
all_names = raw[:-1].split("\0")
assert all("\n" not in p and "\r" not in p for p in all_names)
selected = [p for p in all_names if not p.startswith(".literate/")
            and any(fnmatch.fnmatchcase(p, s) for s in selectors)]
pattern = (r"(spawnSync|spawn\(|execFile|execSync|subprocess\.|Popen\("
           r"|process\.execPath|process\.execArgv"
           r"|NODE[[:space:]]*[?:+]?=|nodejs|node )")
lines = git("grep", "-l", "-E", pattern, rev, "--",
            *selectors, ":!.literate/*").splitlines()
prefix = rev + ":"
assert all(p.startswith(prefix) for p in lines)
candidates = [p[len(prefix):] for p in lines]
assert set(candidates) <= set(selected)
packages = [p for p in all_names if not p.startswith(".literate/")
            and fnmatch.fnmatchcase(p, "*package.json")]

def record(names):
    payload = ("\n".join(names) + "\n").encode("utf-8")
    return len(names), hashlib.sha256(payload).hexdigest()

actual = {"selected": record(selected), "candidates": record(candidates),
          "packages": record(packages)}
expected = {
    "selected": (1203, "ce7408fdffd4b1e289b200512df904b700ed86272fafe0bbfe277fdfa1e507ea"),
    "candidates": (103, "fc903638dc1920db209c653a734d366d06976df65038037ea172eaeb4af4b297"),
    "packages": (26, "c8ecd8a72443030914ee08a1b2c52d5b9780f83d0e309a89e8680aac4a0b17ed"),
}
assert actual == expected, actual
print(json.dumps({"revision": rev, "verified": actual}, indent=2))
PYCODE
```

Selected and manifest membership use `git ls-tree` names filtered by Python `fnmatchcase`. Candidate membership uses Git pathspec matching and strips the revision prefix; no general equivalence of those matching rules is assumed. No sorting, deduplication or mutable-index membership is substituted. Additional syntax/context searches used `(--input-type|--check|checkSyntax|syntaxCheck|check_syntax|syntax_check|NODE_OPTIONS|execArgv)` over the selected boundary.

`.literate/` is excluded from this process inventory; known copied-framework guidance is separately classified above. Other filename patterns, dependency interiors, generated output, untracked/private operator artifacts, external command vectors and historical commands were not exhaustively enumerated. The review does not establish transitive computed-command coverage or retroactively qualify earlier source/tool environments. #640 remains open for current retained qualification and review. The immutable promotion baseline preserves its original guidance and evidence.

## Imported grammar guidance

The catalog records the exact portable JavaScript skill from Literate AI
`fce79f7de9dac722e11a9bb20db7b26e5f5fbd93`. That revision passed
[upstream CI](https://github.com/jordanhubbard/literate-ai/actions/runs/49014245926)
and contains the same skill bytes as the merge of upstream #541.
Aviation imports the shared portable implementation skill and all eight other
language skills that pin it in the same catalog operation. The Component locks
bind the resulting authoring-input identities.

The imported text governs new generation inputs. The retained Analyzer qualifier
and deployed application behavior have their own acceptance evidence. Standard
lifecycle rebind and current retained and generated application qualification
remain separate. The historical service-health promotion inputs and receipt keep
their original bytes.
