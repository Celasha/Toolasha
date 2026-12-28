import dataManager from '../core/data-manager.js';
import { parseEquipmentSpeedBonuses } from './equipment-parser.js';

/**
 * Common timing and guild modifiers before any task bonus or minimum-duration clamp.
 * @param {Object} actionDetails
 * @param {Map} equipment
 * @param {Object} itemDetailMap
 * @returns {Object} Seconds per action, speed fractions and guild efficiency percentage
 */
export function calculateActionSpeed(actionDetails, equipment, itemDetailMap) {
    // Action time (nanoseconds → seconds)
    const baseTimePerActionSec = actionDetails.baseTimeCost / 1e9;
    const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap);
    const personalSpeedBonus = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/action_speed');

    const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionDetails.type] || [];
    const guildSpeedBonus = guildBuffs.reduce(
        (sum, b) => (b.typeHrid === '/buff_types/action_speed' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
        0
    );
    const guildEfficiency = guildBuffs.reduce(
        (sum, b) =>
            b.typeHrid === '/buff_types/efficiency' ? sum + ((b.flatBoost || 0) + (b.ratioBoost || 0)) * 100 : sum,
        0
    );

    const actionTime = baseTimePerActionSec / (1 + speedBonus + personalSpeedBonus + guildSpeedBonus);
    return { actionTime, baseTimePerActionSec, speedBonus, personalSpeedBonus, guildSpeedBonus, guildEfficiency };
}
