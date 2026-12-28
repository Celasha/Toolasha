# Toolasha performance report

Comparison against `50df3a62` (3.42.8), using the standalone userscript on both sides and generated data in headless Chromium 147.0.7727.15. No game account or installed copy was used. These measurements describe the fixtures. The impact on frame drops during a live session remains unverified.

Median renderer main-thread CPU for one round of the 11 general workloads fell from **1,865.2 ms to 440.3 ms** (76.4% less, 4.24×). The workload mix gives substantial weight to the task board and the dungeon tracker.

## Open history with 500 saved runs

Seven paired rounds alternated build order. Each starts with the chart closed and a single team of 500 runs. After opening the group and scrolling, the driver advances from wave 1 to wave 50, then changes the party's key count ten times. Both bursts await each update. A browser may combine paints between them. Values are medians in milliseconds. A negative change means less CPU.

| Workload                                       | CPU before | CPU after | CPU change | Elapsed before | Elapsed after |
| ---------------------------------------------- | ---------: | --------: | ---------: | -------------: | ------------: |
| Show the tracker                               |       48.0 |      10.6 |     -77.9% |           56.6 |          34.1 |
| Expand the group                               |       41.1 |      36.5 |     -11.2% |           33.8 |          30.4 |
| Jump to the oldest run and traverse the range  |       46.0 |      41.8 |      -9.0% |          358.6 |         363.0 |
| Advance 49 waves with the group open           |   3,692.50 |     12.45 |     -99.7% |        3,687.2 |          11.2 |
| Change key count ten times with the group open |     740.39 |      4.36 |     -99.4% |          714.4 |           7.4 |

- CPU for the entire sequence was **4,594.7 → 125.2 ms** (36.7×). The release used 296.6× as much CPU for the wave burst and 169.8× for key changes. For the waves, individual paired ratios ranged from 91.8× to 367.1×. These ratios apply to accelerated updates, with a 500-row group already expanded. They do not represent a frame-rate multiplier.
- Expansion plus scrolling took 85.3 → 81.5 ms CPU. The scroll portion alone used less CPU in 4 of seven pairs. Its median elapsed time increased by 4.4 ms. The verified jump took 7.8 → 12.7 ms elapsed, including two animation callbacks. Their start phase can vary by a frame. Neither timing establishes a faster scroll interaction.
- Scrolling required no measured layout or style recalculation on either build. An earlier implementation with `content-visibility: auto` on 25-row blocks increased both costs during scrolling. The final code uses paint containment and native text with tab stops. Up to 500 rows mount on first expansion. A changed party updates key counts and estimates in place. Separate 501- and 5,003-run checks reached the oldest record in one jump and verified every row during traversal. For groups over 500, browsers with IntersectionObserver can only find text in blocks that have mounted.
- A 100× scroll CPU target would require 0.46 ms. Even the blank scroll area without Toolasha used 9.87 ms CPU over the same 23 animation callbacks. The blank control estimates the cost of this browser and driver under the test conditions. The test intentionally waits for those frames.
- See the [open-history records](history-measurements.jsonl) and [replay instructions](README.md#replaying-an-open-history).

## General workloads

Five paired rounds, with alternating build order. Each round includes one run of each workload. The two-second idle CPU reading includes the 650 ms after the elapsed reading. Table values are medians in milliseconds.

| Workload                                  | CPU before | CPU after | CPU change | Elapsed before | Elapsed after |
| ----------------------------------------- | ---------: | --------: | ---------: | -------------: | ------------: |
| Idle, two seconds                         |        5.3 |       5.2 |      -1.9% |        1,358.3 |       1,356.7 |
| 60 frames, 50 damage tiles per frame      |      189.3 |     138.4 |     -26.9% |        1,009.2 |       1,007.6 |
| 100 updates of 50 damage tiles            |      113.7 |      58.2 |     -48.8% |          110.0 |          55.6 |
| 8 updates of a 3,001-element subtree      |       72.3 |      52.5 |     -27.3% |           65.1 |          43.2 |
| 150 inventory messages, 12 stacks each    |       76.0 |      11.8 |     -84.5% |           63.6 |           9.3 |
| Mount 30 task cards                       |      694.7 |      45.6 |     -93.4% |          510.6 |          11.6 |
| 1,000 price and date pairs                |       49.8 |       5.4 |     -89.1% |           57.3 |           7.7 |
| Open tracker with 500 runs, groups closed |       60.7 |       9.2 |     -84.8% |           57.8 |          24.1 |
| Advance ten waves, history unchanged      |      452.8 |       8.7 |     -98.1% |          418.5 |          13.9 |
| Expand a 500-run group                    |       27.0 |      33.8 |     +25.2% |           24.0 |          23.5 |
| Jump to the end and traverse the range    |       48.8 |      36.7 |     -24.8% |          363.7 |         362.8 |

- Elapsed time runs through the second animation callback after each workload. The scroll row includes a direct jump and a twenty-step traversal. Idle and paced tests have set durations. Renderer CPU includes the synthetic driver, garbage collection, layout and browser work, plus a 650 ms window after the animation callbacks for deferred handlers except during scrolling. Worker threads, GPU and other browser processes are outside this measure. Totals use the median of each round's sum.
- Total CPU ranged from 1,568.0–2,239.7 ms before and 390.1–460.1 ms after. Paced frames ranged from 174.3–229.6 ms before and 126.7–189.0 ms after. Short idle and paced tests do not establish steady-state game lag.
- One empty-storage run per build measured 24.13 s → 0.33 s from synthetic character data to completion of feature initialization. This excludes script download, game loading and login. Removing awaited storage debounce delays accounts for much of the gain. Returning profiles can skip the migrations already.
- The tracker sequence including loading, ten waves, expanding and scrolling used 606.0 → 86.2 ms CPU. This sequence advances waves while the group is closed. Results for the separate open-history sequence above include more updates and a different order of interactions.
- Expansion CPU increased by 6.79 ms in the general run, while the median time through the second frame callback fell by 0.5 ms. The release built hidden rows during load and on each wave. The updated build formats the selected group on first expansion. Expansion plus scrolling used 72.26 → 71.62 ms CPU in this sequence. A separate five-pair experiment building the compact rows alongside the headers raised the closed tracker cost from 9.9 to 15.3 ms and only reduced expansion from 25.0 to 24.3 ms. The final build leaves closed groups unmounted until requested.
- The task board fixture uses 30 placeholder crafting tasks, an 8,000-node React-like tree and Go buttons without direct fiber properties. It stresses repeated traversal when game metadata or sprites are unavailable. It does not exercise fully priced real recipes, live rerolls or battle simulations.
- See [instructions](README.md#4-run-the-generated-workloads-offline), [workload code](benchmark.cjs), [raw results](measurements.jsonl) and [summary tool](summarize.cjs). The page has 5,000 background DOM nodes, 1,500 synthetic inventory stacks and generated prices. Tests compare card counts, inventory updates, wave progress and row identities.

## Limits on speedup claims

A 1,000× CPU reduction would leave 1.87 ms for the whole general round. A 2,000× latency improvement would turn a 100 ms interaction into 0.05 ms. Incoming messages still have to be parsed, state must change and visible elements need layout and painting. The paced test waits for 60 frames by design. No measured end-to-end result establishes either target.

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

- Vitest passed 5,381 tests across 377 files. Three optional real-kernel tests were skipped because their pinned WebAssembly binary is outside this checkout. The built-in engine was tested. ESLint and both builds passed, including production singleton and translation checks. Rollup still reports the pre-existing circular import between profit helpers and the enhancement tooltip.
- Both the standalone and local production bundles passed the offline smoke workload with the synthetic translator missing. Neither build was installed or published. The DEV install uses separate storage, so preferences and histories may initially differ from a normal install.
- Highest remaining profiling priorities are active simulations competing for CPU, long histories, live UI painting, custom inventory tabs, and games that repurpose panels using class changes alone. Localized observers rely on a known mount or anchor. A completely unrecognized subtree that acquires all its classes without child changes might wait until remount. Synthetic DOM tests cannot fully validate native fonts or React behavior.
- For live attribution, [Toolasha's opt-in probe](README.md#1-measure-a-live-session) can separate expensive callbacks, long tasks and slow frames. The generated comparison needs no recording or player data.
