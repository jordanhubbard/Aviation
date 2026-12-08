# Aviation release gates

- **Owner:** [#800](https://github.com/jordanhubbard/Aviation/issues/800)
- **Audited baseline:** `1ee8de771a1ed6a17c1db345f651fe87e3f1f68e` (December 8, 2026 UTC)
- **Policy:** owner-directed removal of duplicate and historically ineffective release gates.

## Inventory and measurement

This is the inventory of barriers to an **Aviation release**, including inherited and manually imposed barriers. The [complete machine-readable appendix](release-gates.json) contains every original CI job and step (commands/actions, conditions, runners and triggers), candidate replacements, all 27 Component acceptance declarations/20 lock memberships, generation workflow stages,23 package script maps, retained Make targets,15 inactive nested workflows, live ruleset baseline and the proposed settings change. Setup/action steps are included without pretending each is an independent product test.

The source census covers six root workflows,31 job definitions and 41 expanded baseline jobs. The candidate has four workflows,22 definitions and 32 expanded jobs. Nine job definitions disappear; the SDK copies of the Meta test and workspace-graph check and the literal tracking sentinel also disappear. Required status contexts drop from six to five by removing only the ineffective `integration-tests` context. The competing legacy publisher is deleted.

History examined:194 issues/1,159 issue comments;606 PRs/679 PR comments;3 reviews/3 inline review comments, with no pagination truncation; available Git history including the nine reachable performance-script versions; actual job/step records for all six workflows on the audited revision. Raw public-source snapshots and hashes are retained with the issue evidence. These are available-history measurements, not an assertion that every historical failure log still exists.

**Metric:** an attributable first-discovered defect, linked to its actual gate and phase. Count one bug once, not once per failing assertion or later passing suite. Product bugs, data defects, qualification-tool bugs, inventory defects, setup failures and withdrawn/irrelevant security findings stay separate. A later regression that detects an intentionally reintroduced bug is useful coverage but is not a newly discovered historical bug. **Unknown is not zero:** some retained gates lack a recorded first-detection attribution; their value is unmeasured and is listed explicitly. The audit does not invent evidence to justify retaining or deleting them.

## Removed gates

| Barrier | Historical value / overlap | Disposition |
| --- | --- | --- |
| `ci.yml / accessibility` | Static hex-pair parser has no attributable product catch; it ignores inherited/theme colors and even identical pairs. Rendered accessibility/contrast acceptance remains. | Delete job |
| `ci.yml / test-application-source-audit` | Static source census/reader qualification has no attributable product defect discovery in the inspected history. It is no longer an all-release blocker; diagnostic tools/native source-admission requirements remain scoped. | Delete job |
| `ci.yml / security` | A second, non-blocking Trivy filesystem scan of the same checkout with a different informational report. The blocking trivy job remains byte-for-byte unchanged. Retire this extra all-severity informational SARIF scan/report; no additional attributable discovery was found. | Delete job |
| `ci.yml / performance-regression` | Hard-coded metrics, not application observations; duplicates the standalone workflow. | Delete job |
| `ci.yml / flight-track-analyzer` | make test aliases make build. Move its native-manager setup and enabled controls into the existing supported Ubuntu24.04 Analyzer build job. | Delete job |
| `ci.yml / integration-tests` | Non-blocking echo placeholder; executes no integration tests. | Delete job |
| `dependency-scan.yml / snyk` | Unconfigured token, continue-on-error. Repository secret-name inspection and #522 confirm this is not successful security coverage. | Delete job |
| `integration-tests.yml / integration-tests` | Only two file/requirements existence assertions run; both live HTTP checks are skipped. No DB access despite PostgreSQL service. No attributable product catch. | Delete job and workflow |
| `performance_regression.yml / performance-check` | Second invocation of the dummy metric script; no actual application measurement. | Delete job and workflow |
| SDK Meta unit suite | Same Node24/Ubuntu24.04 suite already owned by Build Check | Delete SDK duplicate |
| SDK workspace graph | Same root checker already owned by repository contracts CI | Delete SDK duplicate |
| CI `make validate` sentinel | No attributable bug-finding record; checks tracker instructions rather than product behavior | Delete separate gate; GitHub tracking policy stays |
| Local/fleet full suite after exact-revision CI | Repeats already completed hosted qualification | Select supported GitHub release target by default |
| `make release` / `scripts/release.sh` | Second publisher repeats validate/contrast/build/test/lint and arbitrary-run wait | Delete target/script; retain `litai release` |
| Repeated unchanged review/evidence census | No new input or admission fact | Remove as separate sign-off |
| Human narrative marker as an Aviation release sign-off | No attributable discovery record | Remove global sign-off; do not forge an upstream marker |

The static contrast authoring tools and native source-audit tools remain callable diagnostics. Their release/CI gates are removed, with no replacement advisory CI job. Existing useful browser regressions, native acceptance contracts, immutable histories and failed evidence are preserved. The original performance checker has no application data source in any inspected version: its fetcher returns constants, earlier versions assign constants in `main`, and one version fails syntax before execution. All observed threshold/format fixes are checker changes, not detected performance regressions. Snyk had no repository secret configured and was explicitly recorded unconfigured/non-blocking in [#522](https://github.com/jordanhubbard/Aviation/issues/522).

The extra Trivy scan and its informational all-severity SARIF publication are removed. The retained blocking Trivy job is byte-for-byte unchanged: HIGH/CRITICAL, ignore-unfixed and nonzero scan failure remain. SARIF format has special severity behavior in the action, so this change does not alter the retained scanner format or accidentally add LOW/MEDIUM failures. Analyzer's second job is merged into the first: `test` aliases `build`; the native-manager setup/flag is retained on the supported Ubuntu24.04/Node24/Python3.11 build job. The full original assertions remain.

## Every CI job

`Unknown` means no reliably attributable first-discovery count for that particular job; it does not mean that all its assertions have always passed or that it is a proven zero-value gate. The remaining attribution debt is visible rather than hidden behind an invented count.

| Workflow / job | Candidate | Attributed findings |
| --- | --- | --- |
| `ci.yml / validate-github-tracking` | Retained | F07 |
| `ci.yml / accessibility` | Removed: zero-recorded-value | 0 recorded / scope explained above |
| `ci.yml / test-missions-app` | Retained | Unknown |
| `ci.yml / test-flight-planner` | Retained | F17 |
| `ci.yml / test-foreflight` | Retained | Unknown |
| `ci.yml / test-flight-track-analyzer` | Retained / consolidated | Unknown |
| `ci.yml / test-flight-tracker` | Retained | Unknown |
| `ci.yml / test-accident-tracker` | Retained | Unknown |
| `ci.yml / test-aviation-chat` | Retained | Unknown |
| `ci.yml / test-application-source-audit` | Removed: zero-recorded-product-value | 0 recorded / scope explained above |
| `ci.yml / lint` | Retained | Unknown |
| `ci.yml / security` | Removed: duplicate | Unknown |
| `ci.yml / build-check` | Retained | F02, F18 |
| `ci.yml / test-g1000` | Retained | Unknown |
| `ci.yml / performance-regression` | Removed: zero-value | 0 recorded / scope explained above |
| `ci.yml / flight-track-analyzer` | Removed: duplicate | Unknown |
| `ci.yml / integration-tests` | Removed: zero-value | 0 recorded / scope explained above |
| `dependency-scan.yml / dependabot` | Retained | Unknown |
| `dependency-scan.yml / trivy` | Retained | F10 |
| `dependency-scan.yml / snyk` | Removed: zero-value | 0 recorded / scope explained above |
| `dependency-scan.yml / node-audit` | Retained | F09 |
| `dependency-scan.yml / pip-audit` | Retained | Unknown |
| `deploy.yml / plan` | Retained | Unknown |
| `deploy.yml / build` | Retained | Unknown |
| `integration-tests.yml / integration-tests` | Removed: zero-recorded-value | 0 recorded / scope explained above |
| `performance_regression.yml / performance-check` | Removed: zero-value | 0 recorded / scope explained above |
| `sdk-ci.yml / typescript` | Retained | F03 |
| `sdk-ci.yml / python` | Retained | Unknown |
| `sdk-ci.yml / clojure` | Retained | Unknown |
| `sdk-ci.yml / go` | Retained | Unknown |
| `sdk-ci.yml / credentials` | Retained | Unknown |

## Findings ledger

Counts are lower bounds at the stated phase, not additive coverage percentages. An inventory/checker catch is not relabeled a product bug.

| ID / detection boundary | Kind / lower bound | Finding and evidence |
| --- | --- | --- |
| F01 / independent-source-review | product / 1 | [Independent review caught haversine roundoff at valid endpoint-antipodal query points before PR480 landed.](https://github.com/jordanhubbard/Aviation/issues/442#issuecomment-6911070349) |
| F02 / gateway-contract-tests | product / 1 | [New real HTTP/MCP parity check observed an empty DELETE body rather than the forwarded JSON payload (30/31 original result).](https://github.com/jordanhubbard/Aviation/issues/761) |
| F03 / sdk-consumer-browser-ci | product / 1 | [PR785 exact-head CI found Preflight imports missing four W&B SDK browser modules; all 24 browser cases failed initialization. Count one packaging defect, not24 bugs.](https://github.com/jordanhubbard/Aviation/issues/780#issuecomment-7473653208) |
| F04 / browser-acceptance | product / 2 | [Actual-browser checks exposed and fixed two real focus-loss paths. School is now retired; this is historical value of the browser method, not current School coverage.](https://github.com/jordanhubbard/Aviation/issues/761#issuecomment-7437404724) |
| F05 / browser-lifecycle-acceptance | qualification-tool / 1 | [Actual managed browser shutdown exposed a connected client that was never disconnected before server cleanup.](https://github.com/jordanhubbard/Aviation/issues/497) |
| F06 / isolated-outcome-acceptance | qualification-tool / 1 | [A fixture could be called successful without observed normal owned shutdown; the false-green outcome is distinct from application behavior.](https://github.com/jordanhubbard/Aviation/issues/726) |
| F07 / root-contract-ci | inventory-contract / 2 | [School PR793 CI found two stale inventory memberships (workspace row and application-state object); neither is a runtime bug.](https://github.com/jordanhubbard/Aviation/issues/792#issuecomment-7505380523) |
| F08 / native-packaging-tests | product / 1 | [Native explanation packaging exposed a locked dependency-closure defect; package/install evidence is distinct from source unit tests.](https://github.com/jordanhubbard/Aviation/issues/721) |
| F09 / node-audit | advisory-false-positive / 0 | [Picomatch advisory was withdrawn. Preserve the finding and bounded reproduction; do not count withdrawal as a fixed product vulnerability.](https://github.com/jordanhubbard/Aviation/issues/522) |
| F10 / trivy | infrastructure-false-positive / 0 | [CVE-2026-31802 was in the GitHub runner tar image rather than a project dependency; record separately from product catches.](https://github.com/jordanhubbard/Aviation/issues/109#issuecomment-4105475692) |
| F11 / build-check | product-build / 1 | [CI round-four repairs include TypeScript type errors and broken JSX. This is a grouped build-failure lower bound, not a count of every defect in that commit.](https://github.com/jordanhubbard/Aviation/commit/97a9e923b) |
| F12 / retained-build-inspection | qualification-tool / 1 | [Inspection found the claimed build command printed help. Inspection found this; the old successful build receipt did not.](https://github.com/jordanhubbard/Aviation/issues/778) |
| F13 / retained-package-consumer-tests | test-portability / 1 | [Full retained attempt exposed eight assertions depending on an external Component tree; count one portable-test boundary defect, not eight product defects.](https://github.com/jordanhubbard/Aviation/issues/780#issuecomment-7462860980) |
| F14 / source-review | product-data / 1 | [Integration found that a custom/manual source label could hide a known copied document hash and defeat deduplication. The record does not identify one executable gate; do not credit all passing gates.](https://github.com/jordanhubbard/Aviation/issues/780#issuecomment-7456499680) |
| F17 / Test Flight Planner CI | product / 1 | [Endpoint CI tests returned404 because routers were imported but not mounted; wiring the routers changed the failing endpoints to200. Count one router-wiring defect, not 30 bugs.](https://github.com/jordanhubbard/Aviation/commit/12648d4f712513a5585fcc954026fdc5b6fa8800) |
| F18 / Build Check CI | dependency-setup / 1 | [Build Check could not install workspace-protocol dependencies with npm; the pnpm correction repaired this gate. This is setup/integration value, not an application logic bug.](https://github.com/jordanhubbard/Aviation/commit/0838ee8b7) |
| F16 / independent-source-review | workflow-defect / 1 | [Independent review during this audit found Build Check still depending on removed accessibility. A focused graph check failed before correction; the dangling dependency was removed before CI.](https://github.com/jordanhubbard/Aviation/issues/800) |
| F15 / original-image-review | data / 1 | [Original C182 image review identified damaged emergency-procedure numbers/units. This scoped data-admission check has value beyond software unit tests.](https://github.com/jordanhubbard/Aviation/issues/580) |

## Release, deployment and scoped gates

| ID / barrier | Disposition / owner | Exact scope |
| --- | --- | --- |
| P01 / GitHub required contexts | retained; branch ruleset | Test Flight Planner; pip-audit; trivy; Build Check; Lint & Format. Remove only integration-tests from the six-context baseline. Job-level details above. |
| P02 / PR, default-branch deletion and force-push protections | retained; branch ruleset | Basic publication/branch-integrity controls. GitHub requires a PR but zero approving reviews; do not invent a second GitHub review-count gate. These prevent unauthorized transitions rather than discover product bugs. |
| P03 / One independent source/state/security review | retained; landing | One consolidated review for the stable candidate. Repeat only for material unreviewed changes. Demonstrated haversine finding; do not count multiple reviewers of identical input as additional coverage. |
| P04 / Equivalent review/admission of unchanged evidence | removed-duplicate; landing | No repeated inventory enumeration, re-review or extra owner-baseline approval for the same admitted input. Preserve the original review and failed attempts. |
| P05 / Exact-head hosted CI | retained; landing | Run the four remaining configured workflows when their triggers select the candidate. Do not count disabled Snyk or unselected path-filtered jobs as tested. |
| P06 / Exact-main hosted CI and deployment-image publishing | retained-distinct-artifact; landing/release | Main image publication labels/tags the actual merge revision. This is distinct from a PR build. Reuse valid unchanged source/evidence; no new full local suite merely because an observation is being reread. |
| P07 / Second full local/fleet release make test | removed-duplicate; literate release check | The declared GitHub ci_targets preference uses the existing exact-revision Monorepo CI/CD result. Do not repeat make test locally or fan it out to every worker after CI. Explicit --target overrides are diagnostics, not an extra mandatory gate. |
| P08 / Competing make release publisher | removed-duplicate; legacy scripts/release.sh | Delete the script and its Make target. It reran validate/contrast/build/test/lint, used success fallbacks, pushed a direct commit/tag and watched an arbitrary single run. The supported litai release policy remains the single publisher. |
| P09 / Semver, version mirrors, notes and existing tag checks | retained-publication-integrity; literate.release.json / framework | One release plan/prepare/check/publish chain for one exact clean commit/branch. No version mirrors, signed-tag requirement, authenticated release receipt or release artifact_gate is configured here. These are protocol invariants, not measured test suites. |
| P10 / Release contribution/milestone/ancestry sweep | retained-on-change; release scope | Only the release's included work blocks it. Classify each item include/defer once; update changed dispositions instead of repeated unchanged whole-repository sweeps. Whole-roadmap completion is not an additional release requirement. |
| P11 / Framework authority and selected Component locks | scoped; authority change / native promotion | There are 27 declared Component definitions and 20 current lock files, enumerated below. Check affected authority when it changes. A blanket re-run of all locks/verify is not another gate for an unchanged binary. Do not claim a native source-authority transfer from application CI. |
| P12 / Retained full build/test/package and receipt | scoped; retained lifecycle / artifact change | Run changed retained-boundary qualification when that claim/input changes. The historical receipt stays historical if invalidated; do not hand-edit or relabel it. Do not rerun the full 35-product build for a CI-only gate-policy change. SDK/package consumer tests retain their distinct installation boundary. |
| P13 / Whole-current source/function recensus | removed-global-gate; static source audit | No attributable product discovery as an all-release gate. Remove the CI reader/census job and the core test-node dependency. The existing tools remain available for source-admission work; incomplete generated/function coverage remains explicitly incomplete. |
| P14 / Human narrative-review marker | removed-as-Aviation-release-gate; inherited guidance | No attributable bug-finding record for this separate sign-off. Do not add it to Aviation releases or self-attest a human review. The upstream #452 proposed-backend packet remains an upstream authority requirement until its owner changes it; this policy does not rewrite that parent marker. |
| P15 / ADR or product decision approval | design-scoped; architecture | The owner approved the open ADRs. A new design decision is not an automatic per-release sign-off for unchanged architecture. This inventory does not mark unfinished implementations accepted. |
| P16 / Rendered desktop/mobile and browser lifecycle | scoped; changed UI/browser integration | Preserve the meaningful changed-flow and lifecycle checks. Reuse unchanged exact-input coverage; a68-screen sweep is not repeated for a checker type error. Static CSS contrast gate removed; rendered contrast/keyboard checks retain their real scope. |
| P17 / HTTP/MCP discovery, auth/framing/parity | scoped; changed API/exposure/deployment | Synthetic direct/gateway/MCP checks for changed contracts, followed by safe actual deployed discovery when delivery is claimed. One transport does not prove another. No credentialed provider polling during registration checks. |
| P18 / Install/revision/health/public smoke/isolated E2E | scoped; actual deployment | Normal deployment checks target the actual changed app/image. Exact revision, public behavior and run-owned fixtures are different boundaries. A docs/policy-only PR needs no production rollout. |
| P19 / Normal owned shutdown and cleanup | retained-scoped; test/deployment helpers | Require actual owned process outcome for tests that create those resources. Kill/recovery remains distinct from normal success. Do not invent native platform runs when only Linux evidence exists. |
| P20 / Before/after protected state and cache retention | mutation-scoped; production operations | One bounded baseline/readback for authorized mutations; reuse unchanged records. Do not delete data, keys or evidence to simplify gates. The 37-image loss and unperformed restoration remain failures, not a newly successful gate. |
| P21 / Worker health, tools and dependency setup | prerequisite-not-product-gate; active execution host | Check the actual host before substantial work. No all-fleet scan for a small local metadata edit. SSH auth/import/ENOENT failures are setup failures, not application bug catches. |
| P22 / Two-provider/two-clean native generation and verifier oracle | native-promotion-only; native Component contract | Different generated implementations are different inputs. This is not repeated testing of one unchanged artifact. It governs a native authority/cutover claim, not all retained Aviation releases. Current native health/framework #48 and npm SDK #452 remain unfinished. |
| P23 / Native Mac browser and executable custody acceptance | platform-scoped; Aviation #625/#636 | Keep original actual native failures and their coordinated-window requirement for that platform claim. They do not block unrelated Linux app releases. Source metadata/probe controls are not proof of native browser behavior. |
| P24 / Installed/relocated CJS/ESM/declarations consumers | SDK-artifact-scoped; native/packaged SDK | A compiler pass in the producer checkout does not prove an installed package works. Preserve the separate declared package/consumer tests when SDK exports or packaging changes. |
| P25 / Companion/immutable runtime and protected phone acceptance | external-deliverable-only; Aviation #655 / codex-ios | Required to claim companion activation/phone delivery; not an additional Aviation server-release gate. No provider/account/native/phone action is authorized by this audit. |
| P26 / Provider eligibility, live service and operational filing | feature-operational-only; Aviation #492/#488 | Vendor ineligibility is an explicit unavailable feature state. Do not wait for imaginary credentials or require operational filing to release unrelated software. No enrollment or filing attempt. |
| P27 / Physical receiver/RF acceptance | hardware-feature-only; Aviation #493 | Required for physical receiver/RF claims, not for unrelated software release. Synthetic UDP does not supply it. |
| P28 / Original-page/manual whole-batch and corpus admission | data-admission-only; Aviation #489/#520 and source review issues | Image review caught real damaged source values. Preserve the terminal v21 failure and no-unchanged-retry condition. The full manual/corpus is not silently accepted or made a blocker for unrelated binaries. |
| P29 / G1000-specific development/native/simulator/physical delivery | frozen-not-global-gate; owner freeze | No new G1000 work or deployment. Existing shared compatibility checks remain only where retained consumers are affected; frozen feature acceptance is not a new general-purpose release dependency. |
| P30 / Documentation pair, Jira, signed tags, extra platform matrix | not-configured; conditional inherited skills | No terminal document-pair/collateral, institutional Jira channel, signed tag, authenticated receipt, artifact_gate or platform/action qualification matrix is declared in Aviation release policy. Conditional inherited guidance is not evidence these are active gates. |
| P31 / Nested application workflows | inactive-at-root; GitHub Actions loading | 15 tracked nested workflow files are enumerated in the appendix; GitHub loads only root .github/workflows. They are not15 additional active pipeline gates. |
| P32 / Literal GitHub-tracking sentinel step | removed-zero-recorded-value; CI root validation | Remove make validate from CI as a separate ceremonial gate; GitHub remains the sole engineering tracker under AGENTS.md. Actual application-state/workspace/harness/remainder validators remain; two stale membership catches are attributable to those. |
| P34 / GitHub-managed dependency/Copilot workflows | not-project-release-gates; GitHub-managed dynamic workflows | Dependency Graph, Dependabot Updates and Copilot coding-agent workflows are observed separately from the root project workflows. Their platform startup or metadata failures do not become extra release requirements. |
| P35 / Third-party check statuses | not-extra-release-gates; check rollup | The baseline 43-check rollup contains Trivy code-scanning publication and GitGuardian Security Checks in addition to 41 workflow jobs. Neither is one of the branch-required contexts. Do not turn every installed integration status into another manually imposed gate. |
| P33 / Repeated Meta gateway and workspace-graph steps | removed-duplicate; SDK workflow | The same Meta suite already runs in Build Check on Ubuntu24.04/Node24; the same workspace graph checker already runs in the root contracts job. Remove the SDK copies; preserve one owner each. |

## Current release procedure

1. Use the one GitHub issue/PR and one consolidated independent review for the stable change. No additional equivalent review, owner-baseline sign-off or unchanged record enumeration.
2. Run focused validation for changed code/contracts. Reuse passing evidence when its source, test, dependency, platform and artifact inputs remain valid. Diagnose a failed checker/setup narrowly before any broader rerun.
3. Pass selected CI and the five branch-required contexts; merge through the normal PR. Do not bypass the remaining rules. Read back the actual merge revision and its selected workflows/images.
4. Use `litai release plan`, `prepare`, `check`, `publish` and `verify-published` under `literate.release.json`. The project's declared GitHub CI preference makes `check` consume the existing exact-revision `Monorepo CI/CD` result rather than execute another local/fleet `make test`. The fallback gate command remains for an explicitly selected diagnostic target; it is not a second mandatory gate.
5. Deploy only affected apps when deployed delivery is requested. Keep one bounded state baseline/readback and normal changed-app public/isolated checks. A gate-policy-only change requires no application restart or provider call.
6. Native promotion, companion/phone, physical RF, operational filing and original-document/corpus acceptance apply only to claims of those deliverables. Do not mark them complete or make them additional blockers for an unrelated retained Aviation release. G1000 stays frozen.

The `litai release` clean-commit/version/tag/source-scope checks are publication-integrity invariants, not duplicate test runs. Only actual included release goals block that release. The current release policy does **not** configure a signed tag, terminal document pair, Jira publication, authenticated receipt, artifact gate or platform/action qualification matrix. Conditional inherited guidance must not invent them.

## Measurement and limitations

On the completed baseline revision, the nine removed job definitions consumed **6.93 runner-minutes** in total across the sampled runs. This is elapsed runner time, not CPU time, and does not predict critical-path savings; the retained Analyzer job now owns both sets of controls. See `baselineSample` in the appendix for each run/job duration.

Retained gates with unknown historical attribution need a normalized first-discovery record before their value can be measured. This inventory makes that uncertainty explicit; it does not assert that the complete reduction objective is finished for those gates. No deleted Actions artifact, missing older tracker attribution or private review is invented. A successful check alone is not a documented historical catch.

Historical records are not edited: failed coordinators, failed qualification attempts, the 37-image loss/unperformed restoration and incomplete native/manual/provider/physical acceptance remain as recorded. Scope reduction of a release gate does not retroactively repair an application or prove an all-current business-behavior matrix. The upstream Literate AI release policy and #452 marker are not modified by this Aviation candidate; the owner has separately authorized their own tracked gate audit.
