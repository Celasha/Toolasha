# Efficiency testing

For the repository-only scan see the [performance report](performance-report.md), [source inventory](inventory.md)
and [offline reproduction instructions](#4-run-the-generated-workloads-offline).

Tools for answering two questions with numbers: where does Toolasha's script time go, and did a change make it
better. There are three parts.

| Part     | What it does                                                          | Where                     |
| -------- | --------------------------------------------------------------------- | ------------------------- |
| Probe    | Running totals of the time spent in every callback Toolasha registers | `src/utils/perf-probe.js` |
| Test set | Every game message from one page load, saved as a file                | recorded by the probe     |
| Harness  | Replays a test set through one build and compares two reports         | `perf/harness.html`       |

Everything is off unless switched on. With the probe off, the only cost is one boolean read per game message.

## 1. Measure a live session

In the game tab's console:

```js
Toolasha.Core.perfProbe.enable(); // sets a flag and reloads; the probe must be in place before anything registers
Toolasha.Core.perfProbe.enable({ dom: true }); // the same, plus a row per DOM observer handler (see below)
```

Play for a while, then:

```js
Toolasha.Core.perfProbe.print(); // totals so far, largest first
Toolasha.Core.perfProbe.reset(); // start again from zero, e.g. before opening the marketplace
Toolasha.Core.perfProbe.saveReport(); // the same totals as a JSON file
Toolasha.Core.perfProbe.disable(); // off again (reloads)
```

Row names:

| Row                                               | Meaning                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `wsmsg:<type>`                                    | One game message, whole: parsing plus every handler                                                          |
| `ws:<type>:<handler>`                             | One handler of that message. Inside `wsmsg`, not added again                                                 |
| `timer:` `interval:` `raf:` `mo:` `event:<type>:` | A callback Toolasha registered, named by the function and line that registered it                            |
| `dom:<handler>`                                   | A DOM observer handler, only with `enable({ dom: true })`. Inside the `mo:` or `timer:` row that ran it      |
| `init:<feature>`                                  | A feature's `initialize()`, start to finish. Elapsed time including waiting, so it is listed but never added |

The shared observer indexes descendant classes once per added node. In normal operation it can skip groups of
class handlers when none match. Detailed DOM profiling keeps the individual dispatch calls for attribution and
can materially change their cost. Take a capture without that option for the total, then enable it for attribution.

`scriptMs` is the sum of the top-level rows only, so nothing is counted twice. The report also counts slow frames
(over 50 ms) and long tasks for the whole page, which is what a player feels. Keep the tab visible while measuring:
a hidden tab is throttled and its frame numbers mean nothing.

The `wrapped` line of the report says how many callbacks of each kind are being timed. If it shows zeros for
`timer` or `event` in your userscript manager, the manager is not routing those calls through the script's own
globals and only the `wsmsg`, `ws` and `dom` rows are complete there.

## 2. Record a test set

```js
Toolasha.Core.perfProbe.startRecording(); // reloads and records from the first message
// ...play the stretch you want to be able to repeat...
await Toolasha.Core.perfProbe.saveRecording(); // downloads toolasha-testset-<date>.json.gz
```

The file holds every message Toolasha processed with its arrival time, the game's static data, and the live report
for that stretch. Chat messages are left out, because they carry other players' text; pass `{ keepChat: true }` to
`startRecording` to keep them. It does hold your own character data, so treat it as private.

## 3. Replay and compare two builds

```bash
npm run build:dev
npx http-server . -p 8899 -c-1     # any static server; use a port nothing else uses
```

Open `http://localhost:8899/perf/harness.html`, choose the test set, press Run, then Save report. Reload, point
Build at the other build (for example a copy of `dist/Toolasha-dev.user.js` made before your change), run again with
the same speed and range, save, and load both files under "Compare two saved reports".

- A run has two phases. Start-up is everything until the features have finished initialising, reported under
  `startup`. The totals in the main table are the steady state after it.
- Speed 1 replays as recorded. Timers and debounces run in real time, so compare builds at the same speed; 10 is a
  good default. Speed 0 pushes messages as fast as possible and mostly measures the handlers alone.
- "Start from empty storage" clears this page's localStorage and IndexedDB first, so both builds start equal. It
  clears everything on that address, which is why the harness should have a port of its own.
- Two runs of the same build on the same input differed by about 3% here (467 ms and 482 ms over the first five
  minutes of a 25-minute dungeon recording). Treat smaller differences as noise.

### What the harness does not cover

The harness page has none of the game's screens. Features that wait for a panel never find one, so it measures
message handling, calculations, timers and storage, not the work done when a game panel opens. Market downloads
are answered as unreachable, so price-dependent work sees no prices. Measure on-screen work in the game with part 1,
over the same activity on each build.

Time spent after an `await` is not attributed to the callback that started it, and neither are IndexedDB callbacks
or the browser's own layout work.

## 4. Run the generated workloads offline

The comparison needs two local builds. The existing numeric and chart dependencies come from Toolasha's
`node_modules`. Playwright is an optional test dependency kept under the ignored `.tmp` directory. No player needs
the test runner. Install dependencies once if missing, then run from the Toolasha root in Bash.

```bash
npm ci
npm install --prefix .tmp/runner --ignore-scripts --no-fund --no-audit playwright@1.59.1
export NODE_PATH="$PWD/.tmp/runner/node_modules"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.tmp/browsers"
.tmp/runner/node_modules/.bin/playwright install chromium
```

Alternatively, set `CHROME` to an existing compatible Chromium executable and skip the browser download.
The benchmark uses a fresh browser context per build and does not start a server, contact the game or read
a player profile. Playwright fulfills the harness page locally and blocks external requests. Generated market
data replaces the market fetch. The production loader can also be passed as a path. Its Toolasha dependencies
will load from the adjacent `libraries` folder in header order.

```bash
base=$(mktemp -d "$PWD/.tmp/before-XXXXXXXX")
git archive 50df3a62 | tar -x --exclude='*.test.js' -C "$base"
ln -s "$PWD/node_modules" "$base/node_modules"
(cd "$base" && npm run build:dev)
npm run build:dev
REPEATS=5 node perf/benchmark.cjs "$base/dist/Toolasha-dev.user.js" dist/Toolasha-dev.user.js > .tmp/measurements.jsonl
node perf/summarize.cjs .tmp/measurements.jsonl
```

Each output line holds one JSON record. The two builds alternate order each round. `ThreadTime` is renderer
main-thread CPU in milliseconds from Chromium thread ticks. It includes the synthetic DOM driver, timers,
layout, paint preparation and garbage collection. `batch` is elapsed time through the scripted operations.
`frame` is elapsed time to the second animation callback, a rendering opportunity that can precede delayed
updates. The CPU window continues for another 650 ms to capture common deferred callbacks. The scroll case
measures a direct jump and a traversal of the history separately from opening it. Idle and paced durations
are controlled by the test. Their elapsed time is unsuitable for a speedup claim.

Use `CASES=items,tasks` to select individual workloads. Keep `dungeon,waves,open` in that order for the full
history sequence. Set `HISTORY=5003` for a large history or `FALLBACK=1` to omit the synthetic translator.
Workloads check state such as the final inventory count, number of task cards, wave label and oldest record.
After the timed scroll, the harness checks the order, timestamp, number, nonzero height, placement and delete
control of every row. Generated cards exercise host lookup and discovery with minimal game data and no real sprites.

### Replaying an open history

Run this separate comparison after building both versions above. The saved report includes a seven-pair
session and an additional fourteen-pair session. Both used the commands below with the corresponding
`REPEATS` count. The second session's round numbers were offset by seven before combining the records.

```bash
CASES=dungeon,open,live,keys CONTROL=1 REPEATS=7 node perf/benchmark.cjs \
    "$base/dist/Toolasha-dev.user.js" dist/Toolasha-dev.user.js > .tmp/active.jsonl
node perf/summarize.cjs .tmp/active.jsonl
```

The tracker starts at wave 1 with 500 saved runs. The script opens the group and jumps to the oldest run.
It waits two animation callbacks, verifies that the row is inside the viewport, then returns to the top in 20 steps.
`jumpFrameMs` ends at the second callback. `jumpMs` includes the geometry check. The 20 jumps sample the
scroll range and skip some intermediate viewports. Above 500 runs the test advances in steps of about 10 rows.

With the list still open, `live` awaits each update from wave 2 through 50 and `keys` changes the party's
key count ten times at wave 50. Each is an accelerated burst. The browser can combine paints between updates.
Neither measures 49 separately painted frames or typical wall time between waves. `CONTROL=1` appends a
separate native scroll test on a blank page with the same 200 px viewport height, approximate 500-row scroll
distance and frame count. It has no Toolasha code or row validation. This reference is outside the workload
totals and is never subtracted from them.

### Comparing the history fix to the previous PR build

To isolate this revision, build the previous commit of the PR in a temporary directory under Toolasha.
The [saved results](history-revision.jsonl) cover showing the tracker, advancing ten waves, opening the group
and scrolling it. A [second run](closed-waves.jsonl) isolates the tracker and wave updates with history
closed. The initial build is available from this PR's Git history.

```bash
previous=$(mktemp -d "$PWD/.tmp/prior-XXXXXXXX")
git archive 7b0ab82c | tar -x --exclude='*.test.js' -C "$previous"
ln -s "$PWD/node_modules" "$previous/node_modules"
(cd "$previous" && npm run build:dev)
CASES=dungeon,waves,open REPEATS=7 node perf/benchmark.cjs \
    "$previous/dist/Toolasha-dev.user.js" dist/Toolasha-dev.user.js > .tmp/history-revision.jsonl
node perf/summarize.cjs .tmp/history-revision.jsonl
CASES=dungeon,waves REPEATS=21 node perf/benchmark.cjs \
    "$previous/dist/Toolasha-dev.user.js" dist/Toolasha-dev.user.js > .tmp/closed-waves.jsonl
node perf/summarize.cjs .tmp/closed-waves.jsonl
```

### Inventory and separate coverage pass

```bash
node perf/scan.mjs
SITES=1 node perf/scan.mjs > .tmp/sites.json
BUILD_TARGET=dev-standalone node_modules/.bin/rollup -c --sourcemap --file .tmp/trace.user.js
TRACE=.tmp/observed.json node perf/benchmark.cjs .tmp/trace.user.js > .tmp/covered.jsonl
node perf/scan.mjs .tmp/observed.json > perf/inventory.md
```

The scan uses the repository's Espree parser. The optional trace maps V8 function entries to their source files
using a separate Rollup build. Coverage instrumentation changes timings. Keep the trace separate from the comparison.
