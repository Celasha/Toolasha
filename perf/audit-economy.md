# Net worth, guild and house performance

Reviewed all 15 runtime modules and their colocated tests under these three directories in `src/features`. Previous work counts follow from the original loops. Observations below use synthetic data, mocked storage and jsdom.

## Inventory and price updates

- **Net worth calculation.** `networth/networth-calculator.js:347,753` replaces a recipe scan per distinct item, upgrade and missing-price fallback with one index per action map. Prefetch keeps the first primary output. Crafting keeps the first matching output anywhere. Two passes in the recipe fixture read the sample recipe once and returned 1,046 then 1,091 after a quote change. Replacing the map returned 1,002. The index assumes client data replaces the map when recipes change. Local stacks use synchronous pricing inside the async batch, and the fixture needed zero enhancement parameter reads. `networth-cache.js:30` reads only the ten sampled values, though key enumeration and the existing limited invalidation coverage remain.
- **Net worth display.** `networth-display.js:221,454,841` avoids the duplicate startup calculation, reuses the gold icon and retains the summary controls and analytics anchor. Initial rendering still builds the breakdown. Two collapsed updates in the test caused zero additional breakdown renders and one synchronous render on expansion with the latest items and previous open groups. This defers one render to the click. The open panel still rebuilds details on each refresh.
- **Exclusions.** `networth-exclusions.js:27` indexes membership by type and value while preserving ordered storage and resetting on character-key changes. `networth-exclusion-popup.js:503` stops at 40 matches, shares resolved loadouts within a results render and cancels stale focus/search timers. A search over 42 loadouts requested the snapshot list once for 40 rows. Opening and refreshing still build and sort the full candidate list separately.
- **House costs.** `house/house-cost-display.js:64,430,558` takes one inventory snapshot per compact render. Previously each displayed row copied and searched inventory, then every material filtered another copy. The fixture shows 3 of 10 in the first eligible stack and requests 3 missing after summing stacks of 3 and 4. Equipped and enhanced stock are ignored. `house-cost-calculator.js:103` quotes a repeated material once across two levels and reads it again on the next calculation. Active marketplace badges still recalculate cumulative costs on inventory events.

## Guild events and DOM

- `guild/guild-xp-tracker.js:107,139` computes rates from window endpoints. Tables and level ETA skip weekly charts. The overview samples backwards and reverses once, avoiding repeated array prepends. A week-boundary fixture confirms no old XP reads for rows and ETA, while the overview retains a one-minute leading interval. Member and leaderboard events still compact and persist history.
- `guild-xp-display.js:294,324,539` parses weekly XP once per row per sort, delegates chart hover to two listeners, skips unused Status rankings and coalesces tab changes. The fixture observed zero Status rate calls, one Contributions call after two header changes, and no late reinjection on disable. Overview and trial markup still refresh on relevant guild messages.
- `guild-credit-value.js:96,284,414,1453` skips the token valuation sweep when unused, reads both prices once per source in the top-conversions pass, and counts inventory once per shrine or badge pass. The token-off test observes only two side lookups. Re-rendering leaves one selector observer. Cleanup releases input, shrine-level and autofill handlers. `guild-marketplace-label.js:19` is a small modal-only translation fallback, left unchanged.

## Lifecycle and limits

`house-panel-observer.js:24,60,140` deduplicates modal reports, ignores injected rows and detects changed header text or replacement costs. Pending columns cannot mount after disable. Guild and house observer maps prune detached nodes on remount and clear on disable, so the last closed panel can remain referenced until then.

`networth/index.js:40,191` keeps the existing 500 ms debounce and 30 s maximum wait. Generation checks reject late startup and calculation results. Already dispatched worker work can still finish. `networth-history.js:33` loads both histories together and guards the hourly timer. `networth-history-chart.js:137,1142` prevents late modal opens and releases the 24-hour outside listener. Custom moving averages at line 826 still scan each centered window and tooltip layout at line 1502 remains a possible cost on large histories.

## Verification

`node_modules/.bin/vitest run --maxWorkers=1 src/features/networth src/features/guild src/features/house` passed 240 tests across 15 files. Focused ESLint and Git whitespace checks passed. No build, full suite, live game or timed benchmark was run. Browser layout, cold expansion latency, heap retention and end-to-end CPU remain unmeasured.
