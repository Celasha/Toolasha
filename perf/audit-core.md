# Core and utilities performance review

Reviewed message dispatch, character state, observer lifetimes, persistence, cache invalidation, worker transfers, logging and startup across `src/core`, `src/api`, `src/utils`, `src/libraries` and the entrypoints. The checks below use generated inputs and the local `50df3a62` baseline. They measure individual paths, so their ratios cannot be multiplied or applied to total game CPU.

## WebSocket and data paths

Node elapsed times are medians of nine alternating pairs after two warmups. The inventory started with 600 stacks. Each side received fresh inputs and the checks compared final results. The battle test advanced a simulated clock between messages, without sleeping.

| Work per run                                                       | Before (ms) | After (ms) |
| ------------------------------------------------------------------ | ----------: | ---------: |
| 6,000 three-stack inventory batches, rotating items                |       34.22 |       4.42 |
| 1,500 removal and reinsert batches                                 |        7.04 |       2.01 |
| 1,000 monster zone lookups including index setup, 500 actions      |       37.30 |       0.49 |
| 6,000 battle messages, 200 ms simulated spacing                    |       47.90 |      39.09 |
| 6,000 item messages through parsing and deferred listener delivery |       57.87 |      32.69 |

- `src/core/data-manager.js` indexes inventory hashes and first matching combat zones. Duplicate or absent hashes retain fallback handling. Removing a stack still shifts array entries. Generated comparisons matched inventory and equipment after 10,000 batches across 100 snapshots.
- `src/core/websocket.js` uses raw payloads for exact duplicate checks within each socket, skips unrelated exports and copies handler lists when subscriptions change. A comparison of 100,000 generated messages across four socket scopes matched the prior delivery sequence. Parsing and listener work still account for much of the end-to-end cost.

## Operation counts

- `src/core/storage.js` returned 1,000 distinct promises and retained 1,000 resolvers for 1,000 unawaited writes to one key. The new batch shares one promise and one resolver until it writes. Explicit callers that await completion still have their own continuations. Tests cover immediate saves, failed writes, flush races and cancellation.
- `src/utils/marketplace-tabs.js` and `marketplace-tab-host.js` filter body mutations using `marketplace-mutations.js`. In jsdom, a mounted material-tab owner made 20 document scans and 320 computed-style reads for 20 unrelated class, style and text batches. Both counts fell to zero between safety polls. Added subtrees still need discovery checks. Class-only mounts, ancestor visibility and tab recovery have regression coverage.
- `src/utils/tea-optimizer.js` indexes actions by type and first valid processing recipe by input. One raw score, 21 processing scores and a display lookup went from 44 action-map enumerations to one. The test also changes prices and replaces the source map to check invalidation.

## Remaining priorities

1. Profile long sessions for growth in `src/utils/timer-registry.js` and `cleanup-registry.js`. Fired IDs can remain until teardown. Introduce self-removing timeouts at the busiest call sites if this proves material. An ID alone does not establish a retained callback.
2. Trace worker startup and transfer costs in `worker-pool.js` and `networth-worker-manager.js`. Blob URLs lack explicit revocation and each job can clone large reference maps. Shared references within one message are cloned once. Pool size defaults to at most four workers.
3. Both market APIs read the cached payload before checking expiry. Their scheduled intervals are 15 and 60 minutes, so this is primarily a startup and refresh concern. Preserve expired-cache fallback on fetch failure.
4. `src/core/tooltip-observer.js` already skips body removal observers for all three current subscribers. The shared DOM observer still dispatches open events. Library success logs are startup-only, and detailed performance probes default off. Check individual subscriber costs before changing those paths.
