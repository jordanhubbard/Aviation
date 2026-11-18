# G1000 heading-alert navigation boundary

This is a scoped continuation of [#442](https://github.com/jordanhubbard/Aviation/issues/442),
not closure of the native rewrite or wrapper-retirement gates.

G1000 AlertManager duplicates the shortest signed heading-difference formula
already owned by aviation.navigation. Replace only that calculation with the
existing TypeScript headingDifference realization, preserving argument direction,
absolute magnitude, the 20-degree threshold, alert severity and acknowledgement
policy. Non-finite telemetry previously produced no heading-deviation alert;
retain that behavior without passing invalid values to the rejecting SDK helper.

The shared contract requires normalized headings. Finite headings outside that
input domain do not establish a contract defect; no SDK contract, realization,
Component lock or provider policy change is proposed.

Qualification requires actual application tests against the real shared SDK,
covering both north-crossing directions, below/exact-threshold cases, half-turns,
non-finite telemetry and existing alert/store behavior. Preserve installed
framework identity and pending retained-parity/deployment acceptance. No production
activation is part of this source change.

## Source qualification, November 18

All 89 tests in the application Vitest configuration pass, with zero failures or
skips, before and after replacing the formula. This includes ten added numeric and
invalid-input cases against the actual shared SDK, preserving existing alert/store
coverage. The first baseline attempt passed 47 collected tests but failed to load
two store suites because this checkout lacked frontend dependencies; that failed
attempt is retained separately and is not counted as a complete baseline.

The passing baseline and changed-source runs reused existing matching dependency
installations (lockfile, application manifests and shared bearing source compared
byte-for-byte); no package installation occurred. Temporary dependency links were
removed afterward. Node 22.23.4 and Vitest 4.1.12 ran one worker without a test cache.
The private JSON reports retain actual case results. No shared SDK source or lock
changed. Independent source/evidence review approved the argument direction, finite guard,
actual 89-case reports and scoped claims.

This qualifies the scoped retained application tests. It does not qualify a new
production frontend bundle, the broader retained lifecycle, a current aggregate
Literate AI acceptance receipt, deployment or physical avionics. The existing
retained-parity receipt is stale; native consumer cutover and wrapper retirement
remain open.
