# Touchdown repeatability heading aggregation

This correction belongs to the remaining common-navigation delegation audit in
[Aviation #442](https://github.com/jordanhubbard/Aviation/issues/442). It changes
retained Flight Track Analyzer source, which remains release authority. It does
not qualify native regeneration or retire the legacy wrapper.

The repeatability calculation groups landings by field and runway, then projects
their touchdown positions onto one runway axis. Arithmetic averaging of three
headings such as 355, 0 and 5 degrees selects 120 degrees instead of north. For
three north-axis positions separated by 100 metres, that halves the reported
standard deviation and range.

Use the existing `flightlab.geo.circ_mean_deg` adapter to
`aviation.navigation.circular_mean_heading`. Keep grouping, equal weighting,
vectorized projection and spread statistics as application policy. If the shared
operation rejects an undefined or nonfinite direction, omit that group's metric;
other valid runway groups must still be reported. Do not invent an axis or emit
nonfinite spread values. A singleton continues to produce no repeatability row.

Source qualification passes the seven new numerical/invalid-group regressions
and all 100 analyzer tests, with no failures or skips (5.57 seconds for the full
suite). The new tests failed in four cases before correction; three controls
already passed. The first full-suite attempt passed 94 tests and failed six
isolated worker cases because this fresh worktree lacked the built explanation
runtime. Building the declared `make build-explanation` prerequisite with pinned
pnpm 10.34.5 resolved that setup gap; the complete suite then passed. Both failed
attempts remain retained separately.

Independent source review approves the circular-mean delegation and narrow
undefined-group handling. Test results cover retained analyzer behavior and
isolated worker lifetime fixtures. They do not establish deployed-service/browser
acceptance, native regeneration, or full elimination of common-domain duplication
across every application. The broader #442 program remains open.

Project authority and all 20 committed locks validate with the existing isolated
framework installation used for this source check. Aggregate `verify` still
rejects the stale `retained-legacy-parity` project receipt. The analyzer test
result is not substituted for the required complete lifecycle and acceptance
evidence, and no framework-distribution pin is changed. Diagnostics from the
separate default launcher are retained; no global installation or legacy
Component migration was performed.
