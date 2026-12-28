# Planning performance audit

Reviewed all eight runtime files under `src/features` in the three directories below.
Counts come from loop bounds and local test fixtures. No elapsed-time, live game or browser claims.

## Skilling optimizer

- `skilling-optimizer/skilling-optimizer-engine.js:215,662,734,918,957` — Candidate discovery previously enumerated
  the catalog for each of 23 slots in each of up to three rounds. One pass now groups eligible equipment in
  catalog order and builds breakpoints once per solve. Drink Concentration searches reuse identical item/level
  inputs. Unchanged maximum gear reuses the previous tea result. Fixed-tea candidates still score each round.
  Only the final progression needs acquisition costs and secondary scores. The two-round fixture in
  `skilling-optimizer-engine.test.js` checks one enumeration, 11 joint searches and 24 winner prices and
  secondary scores. A changed cape still triggers a new search. Compare retains its single fixed-loadout pass.
- `skilling-optimizer/skilling-optimizer-ui.js:679,1073,1273,1423,1697` — Simulator row discovery now uses one
  catalog pass instead of building and sorting 15 picker lists. Opening a slot still checks current levels.
  Alchemy options are sorted on first use. Searches reuse rows and cancel pending outside-click listeners on close.
  Sorting moves existing tier groups, leaving the house row last. UI tests check node identity and locked choices.

## Crafting plan

- `crafting-plan/index.js` only delegates lifecycle calls. `crafting-plan/crafting-plan-calculator.js:22,72,264`
  indexes first matching outputs once per solve and returns the children already priced at the requested quantities.
  Guarded branches retain memo reconstruction for shallower siblings. The multi-output/upgrade fixture in
  `crafting-plan-calculator.test.js` checks one catalog enumeration, four item reads and two quantity calculations.
- `crafting-plan/inventory-aware-fulfillment.js:30,104` shares the recipe index and memoized decisions across
  deficit probes, with a fresh ledger per pass. `crafting-plan/crafting-plan-display.js:670,1001,1019` updates
  marketplace badges in one inventory traversal plus one pass each over materials and tabs. Progress shares the
  inventory read, skips document-wide queries without a plan, and uses one observer with weakly keyed positioning
  callbacks. Buy workflow and lifecycle tests cover split stacks, excluded copies, two panels and teardown.
- `crafting-plan/crafting-plan-tree-renderer.js:108,191,245` computes rates once per distinct action while preserving
  each branch's rounding and summation order. An unchanged inventory refresh produces no child-list mutations.

## Risk of ruin

- `risk-of-ruin/risk-of-ruin-ui.js:262,314,339,1056` — Hidden and chest-only panels now build zero item lists.
  Each other mode pays one catalog scan and option creation on first use. Visiting both modes costs two scans.
  Name lookup uses the first matching localized option without copying the DOM collection on every calculation.
  The toggle test covers reuse, duplicate names, raw HRIDs and cleanup. Simulation and payout math are unchanged.

## Remaining priorities

1. Optimizer scoring still runs synchronously across candidates, levels and selected actions. The achievable
   equipment searches at `skilling-optimizer-ui.js:611` can have different gear. Profile those separately before
   sharing any more results. The first Alchemy picker open still creates every row.
2. Crafting quantity edits rebuild the panel at `crafting-plan-display.js:1039`. A visible plan still recomputes
   fulfillment on inventory events. Verify price, tea, inventory and setting invalidation before caching across events.
3. Risk of ruin schedules each request at `risk-of-ruin-ui.js:403`. Model setup precedes the async call at line 555
   and collapsed details render eagerly at line 784. Check overlapping runs and stale completions before coalescing.

## Verification

Focused local Vitest, 154 tests in nine files. No build or full suite.

```sh
node_modules/.bin/vitest run --maxWorkers=1 src/features/crafting-plan src/features/skilling-optimizer src/features/risk-of-ruin
```
