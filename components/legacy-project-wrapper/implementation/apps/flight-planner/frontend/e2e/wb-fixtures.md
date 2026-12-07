# Synthetic W&B browser fixtures

These are complete replies captured from the maintained calculator and search
router through the owned isolated Store in
`test_weight_balance_reverse_api.ReverseHTTPTests`. No production data,
credentials, network providers or real aircraft records are included.

The actual, empirical, unknown and search cases use the existing
`actual()` and `empirical()` fixture construction, with the unknown
configuration left without geometry. The failure case uses `actual()` with
a synthetic CG envelope from 0 to 5 inches, yielding a genuine
`constraint-violation` example. Random record identifiers are retained solely to
exercise identity binding; they are not an aircraft database.

The browser runtime does not import these fixtures. Its admission schemas come
from the backend models through `wb_catalog_types.py`; the fixture tests ensure
complete real replies render and malformed or stale replies are refused.

The planner cases additionally create a neutral planning mission with no saved
aircraft identity or placements and zero declared trip burn/taxi fuel. The owned
router captures a real proposed-tail static assessment and reverse page, plus the
real type/tail lookup records. They exercise the short form's target binding.

`weightBalanceDiscovery.ts` captures real plan, queued/completed job and job-page
replies from `DiscoveryAPITests` over an owned Store, fixed synthetic source/provider
ports and a one-page PDF. The actual worker runs native indexing with forbidden
model ports; the result is not real GA data and creates no numeric records.

weightBalanceCandidates.ts contains complete, empty and reader-exhausted responses captured from the actual CandidateAPITests router over owned synthetic retained originals. It is qualification data, not aircraft data or source approval.


weightBalanceFlightReports.ts contains admitted, source-refused, incomplete-load
and static-override reports from the actual in-process Calculator HTTP test
boundary over owned synthetic Stores/receipts/indexes. The native-PDF loopback
browser/gateway drivers separately qualify extraction-to-report composition.
None of these synthetic records describes real aircraft or grants flight approval.
