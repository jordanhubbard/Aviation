# Live aircraft loading

Open the existing standalone Weight & Balance web app, connect to your private
library, and choose **Live loading**. Select an aircraft from the library. The app
reads the tail, its exact configuration revision and its current empty record;
it does not install aircraft data from an example or change your saved records.

Enter each passenger/seat weight, baggage/equipment and usable fuel **at takeoff**.
Use zero for an empty station. Include worn equipment such as parachutes in the
occupant weights. Fuel can be displayed/entered in gallons or pounds using the
recorded per-tank density; changing units preserves the quantity. Each aircraft’s
draft remains in memory when switching tails. A refresh or disconnect clears the
session, rather than storing private loading values or credentials offline.

The summary and CG plot update immediately when all required values are valid.
The illustration highlights occupied seats, baggage and tank quantities. Select a
seat or tank in the illustration to focus its input; keyboard Enter/Space works
on the illustrated stations too. Aircraft geometry is illustrative, not a source
of station arms, tank balance or seating approval. Known AA-5/Tiger and
8KCAB/Decathlon identity labels choose side-by-side/tandem presentation; other
identities receive a generic station arrangement.

**Allowed** shows the total W&B mass range at that station. **Can add**, **Remove**
and **Add at least** are changes relative to its current mass. Every row holds all
other loads fixed. These are alternatives, not amounts you can add together.
Multiple seats at one station share its published station maximum. Baggage groups
and supplied takeoff weight, CG coverage and tank capacity constrain the ranges.
Endpoints are rounded inward to 0.1 lb. A disconnected or unsupported range is
not displayed as zero available capacity. Curved fuel tanks and coupled tank-rule
capacity searches are explicitly unavailable; their entered static loading still
uses the common loading evaluator.

This is a **static takeoff planning preview**. It does not assess fuel burn,
landing, source admission or flight eligibility. Unknown structural limits remain
unknown; a W&B range is not an individual seat/restraint rating. A fuel minimum
is not the fuel required for a flight or its reserves. Use the existing saved
mission planner and source/record review workflow for their respective purposes.

The recorded empty condition is used unchanged. Verify its oil and equipment
basis against the aircraft. Missing station arms can be entered as **temporary
planning assumptions**; they do not edit or certify the aircraft record. Missing
empty data, incompatible datum/conventions and revision mismatches require record
reconciliation using **Aircraft setup** / **Manage W&B data**. Prior calculations
are cleared while another aircraft is loading and whenever inputs are invalid.

## Local verification

From `components/legacy-project-wrapper/implementation`:

```sh
pnpm install --frozen-lockfile --filter flight-planner-frontend...
pnpm --filter 'flight-planner-frontend^...' run build
pnpm --dir apps/flight-planner/frontend type-check
pnpm --dir apps/flight-planner/frontend exec vitest run WeightBalance weightBalance LiveLoading
pnpm --dir packages/shared-sdk exec vitest run src/aviation/__tests__/weight-balance-ranges.test.ts
pnpm --dir apps/flight-planner/frontend exec vite build --config vite.weight-balance.config.ts
```

The browser fixture uses the actual built standalone app and synthetic catalog
records. It does not read or write normal records or contact providers. It isolates
the unchanged hosted feedback script, matching the existing catalog-browser
fixture; hosted feedback runtime qualification is outside this check.

```sh
cd apps/flight-planner/frontend
WB_LIVE_RESULTS=/path/to/private/results node e2e/wb-live-acceptance.mjs
```

Use an installed compatible Playwright Chromium (and its normal
`PLAYWRIGHT_BROWSERS_PATH` when needed). The fixture checks desktop 1440px, mobile
390px and narrow 320px layouts, keyboard selection, live changes, unit conversion,
missing-arm handling, draft retention, invalid-result clearing, disconnect,
no catalog writes, empty browser storage, browser errors and document overflow.
Screenshots and `report.json` go to the explicitly supplied result directory.
