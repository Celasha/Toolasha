# Efficiency testing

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

The shared DOM observer calls every handler for every node the game adds, which is tens of millions of calls in a
combat session. Timing each one costs enough to show up in the `mo:` row, so the `dom:` rows are off by default. Take
one capture without them for the honest total, and one with them to see which handler is responsible.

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
