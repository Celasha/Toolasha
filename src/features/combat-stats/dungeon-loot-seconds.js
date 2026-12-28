/**
 * Dungeon loot clock
 * Times the dungeon chests a combat has dropped, so their daily rates leave out the run in progress
 * and still fall when runs stop clearing.
 */

import { DUNGEON_ENTRY_KEYS } from '../../utils/combat-constants.js';

/**
 * What the chests on record say about the current combat's clock. A dungeon pays out only when its
 * last wave is cleared, so the run in progress has taken time and dropped nothing yet; a daily
 * figure that divides the chests by all elapsed time understates income and key cost by up to one
 * run. The fields returned are stored with the combat and read back as `previous` next battle:
 *   - dungeonChestCount: regular dungeon chests across the party
 *   - dungeonLootSeconds: seconds from the start of combat to the last time a chest dropped (0 when
 *     no chest has been seen dropping)
 *   - dungeonClearCount: chest drops seen, one per cleared run
 *   - dungeonWatchSeconds: seconds into the combat when the count began, so the clears seen can be
 *     averaged over the time they were seen in
 * @param {Object|null} previous - The combat data stored for the previous battle, or null
 * @param {Array<{loot: Object}>} players - This battle's players, each with a totalLootMap-shaped `loot`
 * @param {string} combatStartTime - This battle's combatStartTime
 * @param {number} durationSeconds - Seconds since combat started
 * @returns {{dungeonChestCount: number, dungeonLootSeconds: number, dungeonClearCount: number,
 *   dungeonWatchSeconds: number}} The fields to store with this battle
 */
export function resolveDungeonLootSeconds(previous, players, combatStartTime, durationSeconds) {
    let dungeonChestCount = 0;
    for (const player of players || []) {
        for (const loot of Object.values(player.loot || {})) {
            if (DUNGEON_ENTRY_KEYS[loot.itemHrid]) dungeonChestCount += loot.count || 0;
        }
    }

    const sameRun = Boolean(previous) && previous.combatStartTime === combatStartTime;
    const hadCount = sameRun && Number.isFinite(previous.dungeonChestCount);
    // The first battle of a run starts with no chests, so chests already there with no earlier
    // record dropped before this page was watching: nothing to time them by until the next drop.
    if (!hadCount) {
        return {
            dungeonChestCount,
            dungeonLootSeconds: 0,
            dungeonClearCount: 0,
            dungeonWatchSeconds: durationSeconds || 0,
        };
    }

    const dungeonClearCount = previous.dungeonClearCount || 0;
    const dungeonWatchSeconds = previous.dungeonWatchSeconds || 0;
    if (dungeonChestCount > previous.dungeonChestCount) {
        return {
            dungeonChestCount,
            dungeonLootSeconds: durationSeconds,
            dungeonClearCount: dungeonClearCount + 1,
            dungeonWatchSeconds,
        };
    }
    return {
        dungeonChestCount,
        dungeonLootSeconds: previous.dungeonLootSeconds || 0,
        dungeonClearCount,
        dungeonWatchSeconds,
    };
}

/**
 * Seconds to rate a dungeon's chests over. Up to one average run since the last chest is the run in
 * progress and is left out; anything longer is time spent failing, which earns nothing and counts.
 * So the rate holds steady through a normal run and falls for as long as runs keep failing.
 * @param {Object|null} combatData - Combat data carrying the fields resolveDungeonLootSeconds returns
 * @param {number} durationSeconds - Seconds since combat started
 * @returns {number} Seconds the chests are rated over, or 0 when no chest has been timed (callers
 *   fall back to all elapsed time)
 */
export function resolveDungeonLootDuration(combatData, durationSeconds) {
    const lootSeconds = combatData?.dungeonLootSeconds || 0;
    if (!(lootSeconds > 0)) return 0;

    const clears = combatData.dungeonClearCount || 0;
    // Stored before clears were counted: only the last chest's time is known
    if (!(clears > 0)) return lootSeconds;

    const watchedSeconds = Math.max(0, lootSeconds - (combatData.dungeonWatchSeconds || 0));
    const averageRunSeconds = watchedSeconds / clears;
    return Math.max(lootSeconds, (durationSeconds || 0) - averageRunSeconds);
}
