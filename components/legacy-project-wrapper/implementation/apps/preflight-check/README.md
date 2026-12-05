# Preflight Check

The static browser application composes the shared weight-and-balance calculator
and shared reference/explanation widgets. The Docker entry point serves public
assets through the shared Node explanation runtime; nginx.conf is retained legacy
configuration. No private loading/interpolation algorithm is maintained here.

Aircraft profiles and risk-review records use the existing browser-local v1 keys.
Restoration validates bounded record shapes before changing controls and never
deletes unreadable records or writes default risk flags. Save/clear failures are
shown beside the editable form. Explicit valid replacement or profile Clear remains
available; concurrent tab writes are still last-writer-wins. Profile limits are
64 stations/128 envelope rows, with bounded labels; risk notes allow8192 UTF-16 code
units. These are application resource limits, not aircraft operating figures.

From the retained workspace, run `make test-preflight` with existing workspace
dependencies and built SDK modules. The encompassing test-node target builds
dependencies before this target. The37 checks cover shared calculation compatibility,
state admission and real app-module wiring under controlled storage/DOM adapters;
they do not run a browser or access a person's storage.

Flight station loads, takeoff fuel and planned burn must be explicitly entered;
zero is accepted. Restored profiles leave flight loads blank. Relevant aircraft or
loading edits and successful row changes remove old results and reference context,
with a prompt to calculate again. Only Calculate publishes results. Explanations
consume that current publication; saving a profile validates the profile without
publishing a zero-load flight or replacing the result table. Risk/chart edits and
refused capacity additions leave an unchanged calculation available.

Current work remains in GitHub: #637 persistence, #638 stale results/missing loading
inputs, #639 mixed-asset function-audit admission and #636 browser custody. Actual
browser/custody, independent review, lifecycle/current receipt/CI and delivery
require separate issue-owned admission; source controls alone do not establish them. Source changes here do not activate the application or a provider.
