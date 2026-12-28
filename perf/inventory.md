# Toolasha source inventory

Generated with [scan.mjs](scan.mjs). Each row counts JavaScript files and direct call sites under `src`, excluding test files, test support and kernel test fixtures. Some modules are build-specific or unused. Calls in wrappers and dynamically generated workers cannot reliably be attributed to their callers. A single site can run millions of times or never run.

Observed counts files where at least one function entry ran in the separate instrumented Chromium pass, including initialization. This measures reach only. It does not prove every feature, callback, or branch was exercised. Worker threads are outside this page trace.

Scheduled covers timeouts, animation and idle callbacks. Mutation counts mutation observer construction and the watcher helper. Shared counts direct shared DOM subscriptions. Listeners includes browser events and direct data manager and WebSocket subscriptions. Queries counts document selector calls. Layout counts geometry and computed style calls that may trigger layout. JSON counts parse and stringify calls.

| Area                   | Files | Observed | Intervals | Scheduled | Mutation | Shared | Listeners | Queries | Layout | Workers | JSON |
| ---------------------- | ----: | -------: | --------: | --------: | -------: | -----: | --------: | ------: | -----: | ------: | ---: |
| abilities              |     2 |        2 |         1 |         2 |        0 |      1 |         4 |       1 |      1 |       0 |    0 |
| actions                |    27 |       19 |         0 |        59 |       11 |     27 |       121 |      75 |     18 |       0 |    1 |
| alchemy                |     9 |        9 |         0 |         8 |        5 |      5 |        72 |      34 |      1 |       0 |    0 |
| api                    |     2 |        2 |         2 |         0 |        0 |      0 |         0 |       0 |      0 |       0 |    0 |
| character-activity     |     8 |        6 |         1 |         0 |        0 |      2 |         4 |       1 |      0 |       0 |    0 |
| chat                   |     9 |        9 |         3 |         1 |        1 |      6 |        24 |      15 |      2 |       0 |    2 |
| collection             |     2 |        2 |         0 |         3 |        3 |      5 |        10 |       6 |      1 |       0 |    0 |
| combat                 |    31 |       23 |         5 |        26 |        1 |     15 |        74 |      65 |      9 |       0 |   23 |
| combat-live            |    14 |       10 |         3 |         2 |        1 |      0 |        17 |       3 |      5 |       0 |   12 |
| combat-sim             |    63 |        7 |         3 |         7 |        0 |      2 |       110 |       4 |      2 |       3 |   19 |
| combat-sim-integration |     2 |        0 |         0 |         0 |        0 |      0 |         4 |       1 |      0 |       0 |    0 |
| combat-stats           |     9 |        5 |         1 |         1 |        1 |      0 |        11 |       6 |      6 |       0 |    0 |
| core                   |    15 |       14 |         2 |        12 |        2 |      1 |        11 |       3 |      0 |       0 |   17 |
| crafting-plan          |     5 |        2 |         0 |         3 |        1 |      1 |        11 |       4 |      0 |       0 |    0 |
| dev                    |     1 |        1 |         1 |         0 |        0 |      0 |         7 |       0 |      1 |       0 |    0 |
| dictionary             |     2 |        2 |         0 |         5 |        0 |      3 |         4 |      14 |      0 |       0 |    0 |
| enhancement            |    11 |        7 |         1 |         4 |        2 |      3 |        25 |       8 |      2 |       0 |    4 |
| entrypoints            |     4 |        2 |         0 |         6 |        0 |      0 |         7 |       0 |      0 |       0 |    0 |
| guild                  |     4 |        3 |         0 |         3 |        3 |      8 |        32 |      21 |      2 |       0 |    0 |
| house                  |     3 |        3 |         0 |         4 |        1 |      1 |         7 |      10 |      2 |       0 |    0 |
| inventory              |    27 |       17 |         4 |        14 |        3 |     12 |        79 |      33 |      7 |       0 |   11 |
| leaderboard            |     2 |        2 |         0 |         0 |        0 |      1 |         2 |       2 |      0 |       0 |    0 |
| libraries              |     9 |        0 |         0 |         0 |        0 |      0 |         0 |       0 |      0 |       0 |    0 |
| locales                |     7 |        1 |         0 |         0 |        0 |      0 |         0 |       0 |      0 |       0 |    0 |
| market                 |    33 |       31 |         3 |        17 |        4 |     28 |       116 |      87 |      6 |       0 |    2 |
| navigation             |     2 |        2 |         1 |         0 |        0 |      2 |         2 |       2 |      0 |       0 |    0 |
| networth               |     8 |        8 |         1 |         7 |        0 |      2 |        50 |       4 |      3 |       0 |    0 |
| notifications          |     1 |        1 |         0 |         1 |        0 |      0 |         2 |       0 |      0 |       0 |    0 |
| offline-progress       |     1 |        1 |         0 |         0 |        1 |      1 |         3 |       1 |      0 |       0 |    0 |
| profile                |    18 |        3 |         0 |        20 |        1 |      0 |        57 |       8 |      6 |       0 |    5 |
| queue-monitor          |     3 |        3 |         1 |         1 |        0 |      0 |         8 |       0 |      2 |       0 |    0 |
| risk-of-ruin           |     1 |        1 |         0 |         1 |        0 |      0 |        11 |       0 |      1 |       0 |    0 |
| settings               |     4 |        1 |         0 |         5 |        1 |      2 |        40 |      12 |      0 |       0 |   10 |
| shop                   |     3 |        2 |         0 |         2 |        0 |      2 |         1 |       4 |      0 |       0 |    0 |
| skilling-optimizer     |     2 |        2 |         0 |         6 |        0 |      1 |        40 |       3 |      2 |       0 |    0 |
| skills                 |     3 |        2 |         0 |         1 |        1 |      2 |         5 |       6 |      0 |       0 |    0 |
| tasks                  |    18 |       14 |         0 |        14 |        3 |     14 |        54 |      36 |      2 |       0 |    3 |
| ui                     |    15 |       14 |         0 |         2 |        1 |      9 |        15 |      17 |      6 |       0 |    0 |
| utils                  |    82 |       22 |         1 |        10 |        3 |      4 |        17 |      20 |      3 |       1 |    2 |
| workers                |     1 |        0 |         0 |         0 |        0 |      0 |         0 |       0 |      0 |       0 |    0 |
| **Total**              |   463 |      255 |        34 |       247 |       50 |    160 |      1057 |     506 |     90 |       4 |  111 |
