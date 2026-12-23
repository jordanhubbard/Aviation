# Live loading local qualification — #969

Scope: retained standalone W&B web application and its additive TypeScript SDK
static-range binding. These results are local source/build and synthetic-browser
evidence, not deployed service qualification, aircraft source admission or flight
approval. Engineering acceptance remains in [#969](https://github.com/jordanhubbard/Aviation/issues/969).

## Passing checks

- Shared SDK build (CommonJS and ESM); compiled binding parity for the singleton
  tangent case. No HTTP/API operation or record-wire schema changed.
- Frontend `type-check` and standalone `vite.weight-balance.config.ts` production
  build. The build retains Vite’s informational >500 kB main-chunk warning.
- Changed frontend files: ESLint with `--max-warnings 0`.
- Focused frontend W&B regression: **65 tests / 10 files** passed. After the final
  live-page/capacity presentation changes, the two affected component/page files
  were rerun: **14 tests** passed.
- SDK range plus existing W&B conformance: **25 tests / 2 files** passed. After
  final numerical bounds, the four range tests were rerun and passed. The range
  tests include **31,224 independent direct loading samples**, interval endpoints,
  interior-only feasibility, singleton tangent, disjoint ranges, signed/zero arms,
  gross/station bounds, invalid inputs and input preservation.
- Built-artifact browser acceptance: **1440×1100, 390×844 and 320×800**, both cabin
  arrangements, missing-arm refusal/temporary input, live load changes, baggage
  violation, fuel units, keyboard focus, retained aircraft drafts, invalid-result
  clearing and disconnect. Six full-page screenshots captured; desktop side-by-side and narrow tandem
  views were inspected visually. No document
  overflow, nonfinite display, console/page/request/HTTP errors or browser storage.
  Only authenticated synthetic **GET** operations occurred. The existing hosted
  feedback script is explicitly isolated using the established catalog-fixture
  pattern; its deployed runtime is not qualified here.
- Owned native Chromium startup and normal observed process exit; no forced
  recovery required in the final browser run.
- `make validate`: GitHub tracking contract passed. `git diff --check`: passed.
- End-of-cycle peer survey: no collectable branches or worktrees; unrelated
  dependency reviews were retained without merging.

Commands and fixture invocation are documented in
[the user/verification guide](../user/live-weight-balance.md). Browser captures are
local diagnostic artifacts, not checked-in golden baselines. No normal catalog,
owner aircraft records, real access key, provider effect or deployment was used.

## Repository authority and lock gates remain blocked

`litai verify --gate authority --gate locks` returned failure:

- **authority:** `project.component_migration_required`: installed CLI refuses
  legacy-only `component.json` authoring in ordinary project operations and asks
  for explicit component migration.
- **locks:** `aviation-weight-balance: not current; legacy-project-wrapper: not current`.

The two changed owners have not been re-admitted. No lock pins were manually
advanced and no broad component migration was performed as part of this W&B UI
change. Resolve the repository migration/qualification boundary (related #813 and
#823), regenerate the owner locks through the supported workflow and pass these
gates before landing or claiming release/deployed delivery. Existing failure
history and owner-provided aircraft data remain unchanged.
