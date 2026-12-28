# UI, collection, shop, dictionary, navigation and developer panel

Reviewed all 25 runtime modules in these six directories under `src/features/`. Evidence below comes from
code inspection and local Vitest fixtures. Counts describe work performed in the fixtures. Live CPU, memory
reclamation, rendering latency and browser layout cost remain unmeasured.

## Changes and regression evidence

- **Collection navigation** — `collection/collection-navigation.js:115–200`. Each gray tile used to walk
  every tracked handler, even on duplicates. With 64 tile callbacks followed by a panel rescan, the test
  saw 128 walks. The new code schedules one walk for that batch, including pruning on an empty rescan.
  A replacement panel now gets its own watcher after the previous panel unmounts.
- **Collection filters** — `collection/collection-filters.js:590–624,820–889,930–980`. Each Toolasha
  checkbox used to scan, classify and sort the grid, move favorites, rebuild all controls and write the
  counts and timestamp. Two toggles with gold sorting now make two flag writes, zero price calls and zero
  count or timestamp writes. Native refresh and uncollected changes still rescan. Disable previously
  removed the game's grid along with injected elements. It now restores favorites, leaves native tiles in
  place and cancels the native listeners. Queued refresh callbacks check the lifecycle before doing work.
- **Item hover** — `ui/tooltip-consumption.js:114–132` calls `ui/item-consumption.js:97–112,205–224`.
  A held item unrelated to an ordinary recipe or slotted drink now causes zero inventory builds in these
  helpers and zero queue timing calls. Previously the test reached the timing calculator. Alchemy queues
  conservatively keep the ordered projection. Drink calculations still run per distinct skilling type.
- **Global mouse traffic** — `ui/warning-hover-tips.js:48–79` reads only direct text, avoiding recursive
  text reads at up to four levels on each mouseover. Wide lists still require visiting direct children.
  `ui/draggable-modals.js:111–202` removes the body subtree observer and two document listeners per idle
  modal. A drag temporarily owns move, release and blur handlers. A stale frame cannot save a detached
  modal's position. `ui/tooltip-fit.js:29–49` releases detached popups on the next popup even if no
  resize arrived. One last popup may remain until a resize, the next popup or disable.
- **Sidebar** — `ui/skill-experience-percentage.js:52–96,169–180` uses one observer with weak membership
  instead of a strong map and an observer per bar. The remount fixture creates one observer instead of
  three, ignores detached bars and batches repeated style changes. In `ui/combat-level-progress.js:81–119`
  an unchanged action and skill event pair generated four mutation records before and zero afterward.
- **Icons and shops** — `ui/equipment-level-display.js:99–130` uses one descendant query per unchanged
  icon instead of two, while still handling reused icons. The initial shop catch-up now skips pricing
  when no tiles exist (three fixture lookups fell to zero). `shop/shop-token-values.js:87–126` and
  `shop/shop-token-values-logic.js:79–95` share the entry list and rank only mounted shop types,
  retaining offscreen competitors for each included currency.
- **Developer panel** — `dev/pformance-panel.js:119–129,195–232`. Three simulated collapsed seconds
  previously triggered three extra stats reads and table rebuilds. They now trigger none. Sampling stays
  enabled and the one-second timer checks for detachment until close. External removal stops the loop.

## Remaining priorities and coverage

1. **Profile large grids first.** The 150 ms item debounce in `ui/equipment-level-display.js:63–78`
   still leads to a document scan. Narrowing it requires accounting for multiple additions in one batch and
   reused SVGs. Collection mount, native refresh and time sorting still scale with tile count
   (`collection/collection-filters.js:710,991,1116`). The navigation watcher still rescans its panel on
   child changes and can hold the most recent removed panel until replacement or disable.
2. **Check repeated setting toggles.** `ui/tab-reorder.js:65–68,104–200,211–231` leaves the delayed
   apply and five drag listeners per tab behind on disable. Re-enabling on the same tabs can stack work.
   `ui/external-links.js:116–136` depends on style serialization for removal. `shop/shop-max-buy-button.js:103–108,185–225`
   leaves existing buttons in place and uses frame-by-frame binary search only on explicit clicks.
3. **Lower-frequency paths.** `dictionary/transmute-rates.js:66–132` lazily indexes localized names and
   debounces injection. `dictionary/view-action-button.js:185,299–344` auto-initializes and polls up to
   15 times per navigation. Its delayed close is outside its timer registry. `navigation/token-shop-shortcuts.js:134–162`
   polls up to 40 times per click. `navigation/alt-click-navigation.js:45–93` parses popups and exits
   ordinary clicks before queries. `ui/alchemy-item-dimming.js:125–148` repeats a document label query per
   selector menu on open. `ui/hide-gathering-prompts.js:63–99` syncs CSS on quest updates. The other three
   UI hiding modules (`hide-guild-badge`, `hide-labyrinth-badge`, `hide-nav-bar-glow`) only inject CSS.

Focused validation passed 102 tests across 12 files with local Vitest and `--maxWorkers=1`. Changed JS
passed ESLint and Prettier checks. No build, full suite, live game or timing benchmark was run.
