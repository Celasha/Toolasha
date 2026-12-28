# Action, inventory, market and tooltip performance review

Scanned 109 production JavaScript files under `src/features/{actions,inventory,market,alchemy,enhancement,abilities}` for scans, calculations, mutation observers, timers and teardown. The comparisons below use generated fixtures in Vitest and jsdom. Each count measures one kind of work. Browser layout, frame time and total CPU require separate measurements.

## Repeated work removed

| Generated workload                                                  | Operation                               | Before | After |
| ------------------------------------------------------------------- | --------------------------------------- | -----: | ----: |
| Add 50 action tiles in one batch                                    | Inventory reads                         |     50 |     1 |
| Refresh 20 unchanged gathering tiles including best-action markers  | DOM mutation records                    |    100 |     0 |
| Same refresh, font fitter mocked                                    | Font-fit requests                       |     40 |     0 |
| Change one stack across 160 inventory tiles in eight wrappers       | Attribute mutations                     |    800 |     2 |
| Same inventory update after invalidation                            | Existing badge checks                   |    160 |     0 |
| Same inventory update                                               | Price batches                           |      8 |     1 |
| Inventory event with no drink or market grid mounted                | Document searches by those two features |      4 |     0 |
| 100 production lookups and 100 fallback estimates on one action map | Action map enumerations                 |    200 |     1 |

The single-wrapper inventory case already used one price batch. The production test still performs 200 live input and upgrade price calls. Evidence lives in the adjacent tests for [tile counts](../src/features/actions/inventory-count-display.test.js), [gathering](../src/features/actions/gathering-stats.test.js), [badges](../src/features/inventory/inventory-badge-manager.test.js), [drink timers](../src/features/actions/drink-timer.test.js), [market counts](../src/features/market/item-count-display.test.js) and [production](../src/features/market/profit-calculator.actionContext.test.js).

- [Action output index](../src/utils/action-output-index.js) builds on first use. Production, badge, tooltip and craft-cost consumers share it through the Utils library. It preserves first-match order, distinguishes primary from secondary outputs and gives normal drops precedence over rare drops. Entries weakly reference their source through a WeakMap key. [DataManager](../src/core/data-manager.js) replaces the static map on a patch. In-place edits to that map would need explicit invalidation. The index stores no prices, translations or character stats.
- [Alchemy](../src/features/alchemy/alchemy-profit-display.test.js) skips inventory scans while absent, keeps one pending render on repeated mounts and removes both repeat-input listeners on teardown. [Listing navigation](../src/features/market/listing-refresh-navigator.test.js) observes the mounted order book during a Refresh session and resumes via the shared observer after marketplace exit. Non-enhanceable [tooltips](../src/features/market/tooltip-prices.test.js) skip gear detection.
- [Production tiles](../src/features/actions/max-produceable.test.js) and gathering tiles retry missed first fits after detach and respond to width changes. Native font loading, class-only activation without a known panel anchor and real React reorder behavior still need browser checks.

## Remaining priorities

1. Measure active custom inventory tabs first. [Custom tabs](../src/features/inventory/custom-tabs/custom-tabs-ui.js) rebuild tile maps and reset badge cooldowns. [Openable analytics](../src/features/inventory/openable-analytics/openable-analytics-side-panel.js) watches the body and polls every second while a modal is open. Preserve pre-paint visibility and close detection.
2. [Enhancement milestones](../src/features/enhancement/tooltip-enhancement.js) separately evaluate targets +5, +7, +10 and +12. Their initial loops request 176 strategy evaluations across 78 distinct target/protection pairs. This is a source count. Solver caches and mirror or refinement work affect actual cost. Verify exact strategy parity before sharing a pass.
3. [Panel observer](../src/features/actions/panel-observer.js) requests every attribute and its old value while using only value and href. Check namespaced SVG href behavior before narrowing it. Check pending inventory and drink debounce callbacks on disable. [Action countdown](../src/features/actions/action-countdown.js) schedules frames while mounted, gates display work at 100 ms and stops on detach.
4. [Sell queue](../src/features/market/sell-queue.js) reads inventory per queued item. [Market history](../src/features/market/market-history-viewer.js) filters and sorts before pagination. Alchemy history trackers rewrite session arrays on save. Profile long queues and histories before changing ordering or persistence.
5. [Ability books](../src/features/abilities/ability-book-calculator.js) poll navigation at 100 ms for up to three seconds, then monitor the active purchase session at 200 ms with a 30-second expiry. [Marketplace shortcuts](../src/features/market/marketplace-shortcuts.js) use 50 ms polls after an explicit action with a three-second default timeout. Preserve exact-item checks and cancellation. Ability timing uses the shared tooltip observer.
