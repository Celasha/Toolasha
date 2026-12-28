# Profile, skills, leaderboard, queue and worker audit

Reviewed all 25 original runtime modules and two new helpers. Paths below are relative to
`src/features/` unless prefixed with `src/`. Evidence is from static inspection and synthetic
tests. No live game or timing benchmarks. Focused Vitest with `--maxWorkers=1` passed 229 tests
in 22 files. ESLint and Prettier passed on the changed JavaScript.

## Changes and evidence

- **Skills.** `skills/xp-tracker.js:107,210,315` visits actual bars once, skips combat history math,
  uses only ten-minute endpoints and isolates actions during history loads. `remaining-xp.js:21`
  replaces a strong map of detached bars with one style observer. `xp-label.js:26` preserves both
  labels independently. `xp-label.test.js:61` verifies zero unchanged-row writes and one refresh
  for two width changes in a batch.
- **Profile.** `profile/profile-overview.js:7` replaces up to three body-wide subtree watches and
  document searches with direct ancestor child-list watches. `combat-score.js:294,616,918,1195`
  and `elite-achievement-reminder.js:88,150` cancel stale opens and release watchers and handlers.
  Only the score sections change on resolution. With both menus enabled, snapshot reads fall from
  four to one per open. See `combat-score.test.js:219,240,254,274,740,846` for lifecycle tests.
- **Pricing.** In `profile/score/`, `equipment-classifier.js:23` and `equipment-score.js:56` exclude
  unscored wearables before pricing. `equipment-resolver.js:74` skips the worker without viable
  starting items or priced materials, preserving exact and lower asks. `shrine-score.js:77` skips
  item-wide credit pricing when no levels are purchased.
- **Worker.** `profile/score/enhancement-expectation-kernel.js:122` and `score-enhancement-worker.js:126`
  reuse the unprotected result when protection starts at the absorbing target. All 210 strategies
  remain with **191 solves per full miss**. `score-enhancement-worker.test.js:94` executes the local
  Blob, counts solves and compares the full result to the kernel. Cache keys distinguish partial
  tables and ignore drink concentration without Blessed Tea.
- **Leaderboard.** `leaderboard/leaderboard-xp-tracker.js:74,108,135` replaces repeated array prepends
  with one constant-space backward scan. Tests cover window boundaries, stale listener registration
  and avoiding full history writes for regressive XP.
- **Queue.** `queue-monitor/queue-monitor.js:16` installs its toggle before the storage wait.
  `queue-monitor-ui.js:202,212,301,391` tracks mouse movement only during drags. Fake-timer tests
  verify two collapsed ticks skip snapshot reads, expansion refreshes and unchanged rows survive.

## Remaining priorities and coverage

1. **Recurring work.** Skill actions still query the document and schedule debounced history writes.
   `leaderboard/leaderboard-xp-display.js:47,117` sorts twice and replaces both columns per visible update.
   Old player/category keys can persist because `leaderboard-xp-tracker.js:22` prunes only on new points.
   Check storage growth before choosing an expiry policy that changes last XP/h.
2. **Profile costs.** `profile/score-calculator.js:30` composes both domains. In `profile/score/`,
   `house-score.js:18` indexes rooms, `ability-score.js:17` prices equipped abilities and
   `score-result.js:52` sorts unused merged breakdowns. `score-acquisition-resolver.js:37,76,132`
   memoizes recursive prices but repeats drink parsing per recipe. `special-currency-valuation.js:30`
   memoizes opportunity values. `score-enhancement-pricing.js:23,62,86` scans bounded ladders.
   The pool and up to 200 tables persist (`score-enhancement-worker.js:186,202,235`). Idle shutdown
   needs queued work settlement and Blob URL cleanup in the shared pool.
3. **Occasional work.** `profile/character-card-button.js:99,205` recalculates scores for exports.
   `character-sheet.js:250,522,627` scans inventory and achievements on demand.
   `queue-monitor/queue-snapshot.js:25,48,132` intentionally retains one switch listener, estimates
   finite actions on departure and loads snapshots sequentially. Changing visible countdowns still
   rebuild the small panel body every 30 seconds.
4. **Standalone worker.** `src/workers/enhancement-calculator.worker.js:7,71,192` uses math.js matrix
   inversion and a 1,000-entry cache. Static review found no direct runtime import. The generic
   manager embeds a separate script (`src/utils/enhancement-worker-manager.js:12`).
