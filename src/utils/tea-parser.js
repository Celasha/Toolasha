/**
 * Tea Buff Parser Utility
 * Calculates efficiency bonuses from active tea buffs
 *
 * Tea efficiency comes from two buff types:
 * 1. /buff_types/efficiency - Generic efficiency (e.g., Efficiency Tea: 10%)
 * 2. /buff_types/{skill}_level - Skill level bonuses (e.g., Brewing Tea: +3 levels)
 *
 * All tea effects scale with Drink Concentration equipment stat.
 */

import { getEnhancementMultiplier } from './enhancement-multipliers.js';

// Level buffs and efficiency are separate inputs. Only efficiency is reported in percentage points.
function parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, typeHrid) {
    if (!activeDrinks?.length || !itemDetailMap) return 0;
    let total = 0;
    for (const drink of activeDrinks) {
        if (!drink?.itemHrid) continue;
        const buffs = itemDetailMap[drink.itemHrid]?.consumableDetail?.buffs;
        if (!buffs) continue;
        for (const buff of buffs) {
            if (buff.typeHrid !== typeHrid) continue;
            const base = typeHrid === '/buff_types/efficiency' ? buff.flatBoost * 100 : buff.flatBoost;
            total += base * (1 + drinkConcentration);
        }
    }
    return total;
}

function teaBreakdown(activeDrinks, itemDetailMap, drinkConcentration, typeHrid) {
    if (!activeDrinks?.length || !itemDetailMap) return [];
    const rows = [];
    const isEfficiency = typeHrid === '/buff_types/efficiency';
    for (const drink of activeDrinks) {
        if (!drink?.itemHrid) continue;
        const item = itemDetailMap[drink.itemHrid];
        const buffs = item?.consumableDetail?.buffs;
        if (!buffs) continue;
        let base = 0;
        let total = 0;
        for (const buff of buffs) {
            if (buff.typeHrid !== typeHrid) continue;
            const value = isEfficiency ? buff.flatBoost * 100 : buff.flatBoost;
            base += value;
            total += value * (1 + drinkConcentration);
        }
        if (total > 0) {
            rows.push({
                itemHrid: drink.itemHrid,
                name: item.name,
                [isEfficiency ? 'efficiency' : 'actionLevel']: total,
                [isEfficiency ? 'baseEfficiency' : 'baseActionLevel']: base,
                dcContribution: total - base,
            });
        }
    }
    return rows;
}

/**
 * Parse tea efficiency bonuses for a specific action type
 * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Total tea efficiency bonus as percentage (e.g., 12 for 12%)
 *
 * @example
 * // With Efficiency Tea (10% base) and 12% Drink Concentration:
 * parseTeaEfficiency("/action_types/brewing", activeDrinks, items, 0.12)
 * // Returns: 11.2 (10% × 1.12 = 11.2%)
 */
export function parseTeaEfficiency(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
    if (!actionTypeHrid) return 0;
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/efficiency');
}

/**
 * Parse tea efficiency bonuses with breakdown by individual tea
 * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {Array<{name: string, efficiency: number, baseEfficiency: number, dcContribution: number}>} Array of tea contributions
 *
 * @example
 * // With Efficiency Tea (10% base) and Ultra Cheesesmithing Tea (6% base) with 12% DC:
 * parseTeaEfficiencyBreakdown("/action_types/cheesesmithing", activeDrinks, items, 0.12)
 * // Returns: [
 * //   { name: "Efficiency Tea", efficiency: 11.2, baseEfficiency: 10.0, dcContribution: 1.2 },
 * //   { name: "Ultra Cheesesmithing Tea", efficiency: 6.72, baseEfficiency: 6.0, dcContribution: 0.72 }
 * // ]
 */
export function parseTeaEfficiencyBreakdown(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
    if (!actionTypeHrid) return [];
    return teaBreakdown(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/efficiency');
}

/**
 * Get Drink Concentration stat from equipped items
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total drink concentration as decimal (e.g., 0.12 for 12%)
 *
 * @example
 * getDrinkConcentration(equipment, items)
 * // Returns: 0.12 (if wearing items with 12% total drink concentration)
 */
export function getDrinkConcentration(characterEquipment, itemDetailMap) {
    if (!characterEquipment || characterEquipment.size === 0) {
        return 0; // No equipment
    }

    if (!itemDetailMap) {
        return 0; // Missing item data
    }

    let totalDrinkConcentration = 0;

    // Iterate through all equipped items
    for (const [_slotHrid, equippedItem] of characterEquipment) {
        const itemDetails = itemDetailMap[equippedItem.itemHrid];

        if (!itemDetails || !itemDetails.equipmentDetail) {
            continue; // Not an equipment item
        }

        const noncombatStats = itemDetails.equipmentDetail.noncombatStats;
        if (!noncombatStats) {
            continue; // No noncombat stats
        }

        // Check for drink concentration stat
        const baseDrinkConcentration = noncombatStats.drinkConcentration;
        if (!baseDrinkConcentration || baseDrinkConcentration <= 0) {
            continue; // No drink concentration on this item
        }

        // Get enhancement level from equipped item
        const enhancementLevel = equippedItem.enhancementLevel || 0;

        // Calculate scaled drink concentration with enhancement
        // Uses enhancement multiplier table (e.g., +10 = 1.29× for 1× slots like pouch)
        const enhancementMultiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
        const scaledDrinkConcentration = baseDrinkConcentration * enhancementMultiplier;

        totalDrinkConcentration += scaledDrinkConcentration;
    }

    return totalDrinkConcentration;
}

/**
 * Parse Artisan bonus from active tea buffs
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Artisan material reduction as decimal (e.g., 0.112 for 11.2% reduction)
 *
 * @example
 * // With Artisan Tea (10% base) and 12% Drink Concentration:
 * parseArtisanBonus(activeDrinks, items, 0.12)
 * // Returns: 0.112 (10% × 1.12 = 11.2% reduction)
 */
export function parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/artisan');
}

/**
 * Parse Gourmet bonus from active tea buffs
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Gourmet bonus chance as decimal (e.g., 0.1344 for 13.44% bonus items)
 *
 * @example
 * // With Gourmet Tea (12% base) and 12% Drink Concentration:
 * parseGourmetBonus(activeDrinks, items, 0.12)
 * // Returns: 0.1344 (12% × 1.12 = 13.44% bonus items)
 */
export function parseGourmetBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/gourmet');
}

/**
 * Parse Processing bonus from active tea buffs
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Processing conversion chance as decimal (e.g., 0.168 for 16.8% conversion chance)
 *
 * @example
 * // With Processing Tea (15% base) and 12% Drink Concentration:
 * parseProcessingBonus(activeDrinks, items, 0.12)
 * // Returns: 0.168 (15% × 1.12 = 16.8% conversion chance)
 */
export function parseProcessingBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/processing');
}

/**
 * Parse Action Level bonus from active tea buffs
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Action Level bonus as flat number (e.g., 5.645 for +5.645 levels)
 *
 * @example
 * // With Artisan Tea (+5 Action Level base) and 12.9% Drink Concentration:
 * parseActionLevelBonus(activeDrinks, items, 0.129)
 * // Returns: 5.645 (keep fractional levels for efficiency)
 */
export function parseActionLevelBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/action_level');
}

/**
 * Parse Action Level bonus with breakdown by individual tea
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {Array<{name: string, actionLevel: number, baseActionLevel: number, dcContribution: number}>} Array of tea contributions
 *
 * @example
 * // With Artisan Tea (+5 Action Level base) and 12.9% Drink Concentration:
 * parseActionLevelBonusBreakdown(activeDrinks, items, 0.129)
 * // Returns: [{ name: "Artisan Tea", actionLevel: 5.645, baseActionLevel: 5.0, dcContribution: 0.645 }]
 */
export function parseActionLevelBonusBreakdown(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return teaBreakdown(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/action_level');
}

/**
 * Parse Gathering bonus from active tea buffs
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
 * @returns {number} Gathering quantity bonus as decimal (e.g., 0.168 for 16.8% more items)
 *
 * @example
 * // With Gathering Tea (+15% base) and 12% Drink Concentration:
 * parseGatheringBonus(activeDrinks, items, 0.12)
 * // Returns: 0.168 (15% × 1.12 = 16.8% gathering quantity)
 */
export function parseGatheringBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, '/buff_types/gathering');
}

/**
 * Parse skill level bonus from active tea buffs for a specific action type
 * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/cheesesmithing")
 * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.129 for 12.9%)
 * @returns {number} Total skill level bonus (e.g., 9.032 for +8 base × 1.129 DC)
 *
 * @example
 * // With Ultra Cheesesmithing Tea (+8 Cheesesmithing base) and 12.9% DC:
 * parseTeaSkillLevelBonus("/action_types/cheesesmithing", activeDrinks, items, 0.129)
 * // Returns: 9.032 (8 × 1.129 = 9.032 levels)
 */
export function parseTeaSkillLevelBonus(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
    if (!actionTypeHrid || !activeDrinks?.length || !itemDetailMap) return 0;
    const skillName = actionTypeHrid.split('/').pop();
    const skillLevelBuffType = `/buff_types/${skillName}_level`;
    return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, skillLevelBuffType);
}

export default {
    parseTeaEfficiency,
    getDrinkConcentration,
    parseArtisanBonus,
    parseGourmetBonus,
    parseProcessingBonus,
    parseActionLevelBonus,
    parseGatheringBonus,
    parseTeaSkillLevelBonus,
};
