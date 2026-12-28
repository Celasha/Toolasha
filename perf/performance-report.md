# Toolasha performance report

Comparison against `50df3a62` (3.42.8), using the standalone userscript on both sides and generated data in headless Chromium 147.0.7727.15. No game account or installed copy was used. These measurements describe the fixtures. The impact on frame drops during a live session remains unverified.

Median renderer main-thread CPU for one round of the 11 general workloads fell from **1,988.5 ms to 408.7 ms** (79.4% less, 4.87×). The workload mix gives substantial weight to the task board and the dungeon tracker.

## Open history with 500 saved runs

We ran seven paired rounds, then another fourteen because the first timings varied widely. Build order alternates within each session. All 21 pairs are included. Each starts with the chart closed and a single team of 500 runs. After opening the group and scrolling, the driver advances from wave 1 to wave 50, then changes the party's key count ten times. Both bursts await each update. A browser may combine paints between them. Values are medians in milliseconds. A negative change means less CPU.

| Workload                                       | CPU before | CPU after | CPU change | Elapsed before | Elapsed after |
| ---------------------------------------------- | ---------: | --------: | ---------: | -------------: | ------------: |
| Show the tracker                               |       83.4 |      21.1 |     -74.7% |           78.8 |          34.9 |
| Expand the group                               |      59.13 |     41.10 |     -30.5% |           48.2 |          34.5 |
| Jump to the oldest run and traverse the range  |      123.9 |     119.0 |      -4.0% |          364.1 |         364.4 |
| Advance 49 waves with the group open           |   4,918.16 |     21.03 |     -99.6% |        4,966.1 |          10.2 |
| Change key count ten times with the group open |   1,131.94 |     12.32 |     -98.9% |        1,144.2 |          16.3 |

- CPU for the entire sequence was **6,354.5 → 183.1 ms** (34.7×). The release used 233.9× as much CPU for the wave burst and 91.9× for key changes. For the waves, individual paired ratios ranged from 162.5× to 361.4×. These ratios apply to accelerated updates, with the 500-row group already expanded. They do not represent a frame-rate multiplier.
- The first seven pairs had a higher median expansion CPU on this branch (35.18 → 41.10 ms), even though five of those seven pairs improved. Across all 21 pairs, 16 used less CPU on expansion. The median change within pairs was -8.18 ms. The table reports the median of each build separately. The two calculations can differ when round times vary.
- Expansion plus scrolling took 179.6 → 145.0 ms CPU. The scroll portion alone used less CPU in 17 of 21 pairs. The verified jump took 13.9 → 12.1 ms elapsed, including two animation callbacks. Their start phase can vary by a frame. Neither timing establishes a faster scroll interaction.
- Median layout and style recalculation during scrolling totaled 0.0 → 0.0 ms. An earlier implementation with `content-visibility: auto` on 25-row blocks increased both costs during scrolling. The final code uses paint containment and native text with tab stops. Up to 500 rows mount on first expansion. A changed party updates key counts and estimates in place. Separate 501- and 5,003-run checks reached the oldest record in one jump and verified every row during traversal. For groups over 500, browsers with IntersectionObserver can only find text in blocks that have mounted.
- A 100× scroll CPU target would require 1.24 ms. Even the blank scroll area without Toolasha used 8.15 ms CPU over the same 23 animation callbacks. The blank control estimates browser and test driver cost under these test conditions. The test intentionally waits for those frames.
- See the [open-history records](history-measurements.jsonl) and [replay instructions](README.md#replaying-an-open-history).

## General workloads

Five paired rounds, with alternating build order. Each round includes one run of each workload. The two-second idle CPU reading includes the 650 ms after the elapsed reading. Table values are medians in milliseconds.

| Workload                                  | CPU before | CPU after | CPU change | Elapsed before | Elapsed after |
| ----------------------------------------- | ---------: | --------: | ---------: | -------------: | ------------: |
| Idle, two seconds                         |        7.0 |       5.4 |     -23.0% |        1,365.2 |       1,356.9 |
| 60 frames, 50 damage tiles per frame      |      226.3 |     159.4 |     -29.6% |        1,007.3 |       1,007.6 |
| 100 updates of 50 damage tiles            |      133.3 |      57.4 |     -57.0% |          131.7 |          50.8 |
| 8 updates of a 3,001-element subtree      |       78.6 |      42.3 |     -46.2% |           70.9 |          35.4 |
| 150 inventory messages, 12 stacks each    |       70.6 |      11.5 |     -83.7% |           57.5 |          11.8 |
| Mount 30 task cards                       |      651.9 |      33.3 |     -94.9% |          463.3 |           9.1 |
| 1,000 price and date pairs                |       66.4 |       6.6 |     -90.1% |           73.7 |           8.5 |
| Open tracker with 500 runs, groups closed |       58.5 |       7.8 |     -86.7% |           64.9 |          23.0 |
| Advance ten waves, history unchanged      |      457.2 |       8.8 |     -98.1% |          378.9 |           6.1 |
| Expand a 500-run group                    |      30.74 |     24.40 |     -20.6% |           27.3 |          19.7 |
| Jump to the end and traverse the range    |       50.4 |      37.8 |     -25.1% |          360.1 |         360.1 |

- Elapsed time runs through the second animation callback after each workload. The scroll row includes a direct jump and a twenty-step traversal. Idle and paced tests have set durations. Renderer CPU includes the synthetic driver, garbage collection, layout and browser work, plus a 650 ms window after the animation callbacks for deferred handlers except during scrolling. Worker threads, GPU and other browser processes are outside this measure. Totals use the median of each round's sum.
- Total CPU ranged from 1,663.3–2,126.6 ms before and 375.2–461.8 ms after. Paced frames ranged from 210.7–240.4 ms before and 143.6–189.7 ms after. Short idle and paced tests do not establish steady-state game lag.
- One empty-storage run per build measured 24.13 s → 0.19 s from synthetic character data to completion of feature initialization. This excludes script download, game loading and login. Removing awaited storage debounce delays accounts for much of the gain. Returning profiles can skip the migrations already.
- The tracker sequence including loading, ten waves, expanding and scrolling used 581.7 → 82.1 ms CPU. This sequence advances waves while the group is closed. Results for the separate open-history sequence above include more updates and a different order of interactions.
- The first version of this PR used 6.79 ms more CPU than the release to expand 500 rows after ten waves. The updated list reads date and clock preferences once per render and uses a fixed-size delete button without a separate layout context for each row. In this replay, expansion used 30.7 → 24.4 ms CPU and 20.5 → 10.5 ms for layout and style recalculation. Expansion and scrolling each used less CPU in all five pairs. Expansion and scrolling together used 76.0 → 65.8 ms CPU. Closed groups still defer building their rows until requested.
- A [separate run against the previous PR build](history-revision.jsonl) (`7b0ab82c`) isolated the effects of this revision. Seven pairs used the same 500-run history and ten waves before expansion. Expansion used 26.1 → 24.5 ms CPU, with five of seven pairs improving. The full tracker sequence used 89.9 → 80.1 ms CPU. The ten waves before expansion took 7.21 → 8.53 ms CPU in this comparison. The median change within pairs was +0.30 ms.
- A [follow-up with history closed](closed-waves.jsonl) isolated those ten waves against the previous PR build. Wave CPU was 8.94 → 8.53 ms, with 11 of 21 pairs improving. Loading and waves together used 17.80 → 17.96 ms. The closed wave path skips row formatting in both versions. These small differences went in both directions across runs and do not establish a consistent change.
- The task board fixture uses 30 placeholder crafting tasks, an 8,000-node React-like tree and Go buttons without direct fiber properties. It stresses repeated traversal when game metadata or sprites are unavailable. It does not exercise fully priced real recipes, live rerolls or battle simulations.
- See [instructions](README.md#4-run-the-generated-workloads-offline), [workload code](benchmark.cjs), [raw results](measurements.jsonl) and [summary tool](summarize.cjs). The page has 5,000 background DOM nodes, 1,500 synthetic inventory stacks and generated prices. Tests compare card counts, inventory updates, wave progress and row identities.

## Limits on speedup claims

A 1,000× CPU reduction would leave 1.99 ms for the whole general round. A 2,000× latency improvement would turn a 100 ms interaction into 0.05 ms. Incoming messages still have to be parsed, state must change and visible elements need layout and painting. The paced test waits for 60 frames by design. No measured end-to-end result establishes either target.

## Scope and evidence

The [source inventory](inventory.md) covers every feature directory plus core, API, utilities, entrypoints, libraries, locales and workers. It counts 463 JavaScript files including standalone and build-specific paths. A separate V8 coverage pass observed at least one function entry in 255 files, including initialization. A file hit does not imply every function ran. The other files have static inspection and applicable tests. The build scripts, archives, standalone debug snippets and test helpers are outside the runtime totals.

| Review                                             | What changed or was examined                                                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [Shared systems](audit-core.md)                    | WebSocket dispatch, inventory and zone indexes, storage, marketplace mutation filtering, tea scoring, caches and observers |
| [Task board, settings and startup](audit-tasks.md) | React traversals, sorting, progress, reroll protection, initialization, loadouts and localization                          |
| [Combat](audit-combat.md)                          | Live overlays, dungeon and chat updates, combat stats, simulator calculations, worker cleanup and integration paths        |
| [Action panels](audit-panels.md)                   | Actions, market, inventory, alchemy, enhancement, abilities and tooltips                                                   |
| [Economy](audit-economy.md)                        | Net worth, pricing, guild and house calculations                                                                           |
| [Planning](audit-planning.md)                      | Crafting, skilling optimization and risk calculations                                                                      |
| [Profile and XP](audit-profile.md)                 | Profile, skills, leaderboard, queues and workers                                                                           |
| [Chat and activity](audit-activity.md)             | Chat, notifications, character activity and offline progress                                                               |
| [UI and navigation](audit-ui.md)                   | Collection, dictionary, shop, navigation, shared UI and developer panel                                                    |

The audit notes distinguish operation counts, targeted timings and unmeasured candidates. The changes introduce no player dependency on another project. Browser automation and coverage are development tools only.

## Verification and remaining risks

- Vitest passed 5,385 tests across 377 files. Three optional real-kernel tests were skipped because their pinned WebAssembly binary is outside this checkout. The built-in engine was tested. ESLint and both builds passed, including production singleton and translation checks. Rollup still reports the pre-existing circular import between profit helpers and the enhancement tooltip.
- A separate generated crafting task passed through the quest update handler in both builds. Moving from 20 to 21 of 100 changed the remaining time from 320 to 316 seconds and the material count from 80 to 79. Profit, production, speed and materials stayed open. Manual closes persisted and a reroll reset the sections. Both builds also passed a keyboard deletion test with 500 rows and mixed run outcomes at 320 and 480 px panel widths.
- Both the standalone and local production bundles passed the offline smoke workload with the synthetic translator missing. Neither build was installed or published. The DEV install uses separate storage, so preferences and histories may initially differ from a normal install.
- Highest remaining profiling priorities are active simulations competing for CPU, long histories, live UI painting, custom inventory tabs, and games that repurpose panels using class changes alone. Localized observers rely on a known mount or anchor. A completely unrecognized subtree that acquires all its classes without child changes might wait until remount. Synthetic DOM tests cannot fully validate native fonts or React behavior.
- For live attribution, [Toolasha's opt-in probe](README.md#1-measure-a-live-session) can separate expensive callbacks, long tasks and slow frames. The generated comparison needs no recording or player data.
