/**
 * Dungeon loot clock
 * Times the dungeon chests a combat has dropped, so their daily rates leave out the run in progress.
 */

import { DUNGEON_ENTRY_KEYS } from '../../utils/combat-constants.js';

/**
 * Seconds of the current combat that the dungeon chests on record cover: from the start of combat
 * to the last time a chest dropped. A dungeon pays out only when its last wave is cleared, so the
 * run in progress has taken time and dropped nothing yet; a daily figure that divides the chests
 * by all elapsed time understates income and key cost by up to one run.
 * @param {Object|null} previous - The combat data stored for the previous battle, or null
 * @param {Array<{loot: Object}>} players - This battle's players, each with a totalLootMap-shaped `loot`
 * @param {string} combatStartTime - This battle's combatStartTime
 * @param {number} durationSeconds - Seconds since combat started
 * @returns {{dungeonChestCount: number, dungeonLootSeconds: number}} The chest total to store, and
 *   the seconds the chests cover (0 when no chest was seen dropping, so callers fall back)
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
    if (hadCount && dungeonChestCount > previous.dungeonChestCount) {
        return { dungeonChestCount, dungeonLootSeconds: durationSeconds };
    }
    // The first battle of a run starts with no chests, so chests already there with no earlier
    // record dropped before this page was watching: nothing to time them by until the next drop.
    return { dungeonChestCount, dungeonLootSeconds: sameRun ? previous.dungeonLootSeconds || 0 : 0 };
}
