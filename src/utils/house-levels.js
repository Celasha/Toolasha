/**
 * Sum room levels, substituting a hypothetical room even when absent.
 * @param {Map} houseRooms
 * @param {{hrid: string, level: number}|null} roomLevelOverride
 * @returns {number}
 */
export function sumHouseLevels(houseRooms, roomLevelOverride) {
    let totalLevels = 0;
    let overrideApplied = false;
    if (houseRooms) {
        for (const [hrid, room] of houseRooms) {
            if (roomLevelOverride?.hrid === hrid) {
                totalLevels += roomLevelOverride.level;
                overrideApplied = true;
            } else {
                totalLevels += room.level || 0;
            }
        }
    }
    if (roomLevelOverride && !overrideApplied) totalLevels += roomLevelOverride.level;
    return totalLevels;
}
