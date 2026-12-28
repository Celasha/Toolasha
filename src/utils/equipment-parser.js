/**
 * Equipment Parser Utility
 * Parses equipment bonuses for action calculations
 *
 * Speed divides action time by 1 + total speed. Efficiency independently
 * increases completions per timed action.
 */

import { ENHANCEMENT_BONUSES } from './enhancement-multipliers.js';
/**
 * Map action type HRID to equipment field name
 * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/cheesesmithing")
 * @param {string} suffix - Field suffix (e.g., "Speed", "Efficiency", "RareFind")
 * @param {Array<string>} validFields - Array of valid field names
 * @returns {string|null} Field name (e.g., "cheesesmithingSpeed") or null
 */
function getFieldForActionType(actionTypeHrid, suffix, validFields) {
    if (!actionTypeHrid) {
        return null;
    }

    // Extract skill name from action type HRID
    // e.g., "/action_types/cheesesmithing" -> "cheesesmithing"
    const skillName = actionTypeHrid.replace('/action_types/', '');

    // Map to field name with suffix
    // e.g., "cheesesmithing" + "Speed" -> "cheesesmithingSpeed"
    const fieldName = skillName + suffix;

    return validFields.includes(fieldName) ? fieldName : null;
}

/**
 * Enhancement percentage table (based on game mechanics)
 * Each enhancement level provides a percentage boost to base stats
 */
const ENHANCEMENT_PERCENTAGES = { 0: 0, ...ENHANCEMENT_BONUSES };

/**
 * Slot multipliers for enhancement bonuses
 * Accessories get 5× bonus, weapons/armor get 1× bonus
 * Keys use item_locations (not equipment_types) to match characterEquipment map keys
 */
const SLOT_MULTIPLIERS = {
    '/item_locations/neck': 5, // Necklace
    '/item_locations/ring': 5, // Ring
    '/item_locations/earrings': 5, // Earrings
    '/item_locations/back': 5, // Back/Cape
    '/item_locations/trinket': 5, // Trinket
    '/item_locations/charm': 5, // Charm
};

/**
 * Calculate enhancement scaling for equipment stats
 * Uses percentage-based enhancement system with slot multipliers
 *
 * Formula: base × (1 + enhancementPercentage × slotMultiplier)
 *
 * @param {number} baseValue - Base stat value from item data
 * @param {number} enhancementLevel - Enhancement level (0-20)
 * @param {string} slotHrid - Equipment slot HRID (e.g., "/item_locations/neck")
 * @returns {number} Scaled stat value
 *
 * @example
 * // Philosopher's Necklace +4 (4% base speed, neck slot 5×)
 * calculateEnhancementScaling(0.04, 4, '/item_locations/neck')
 * // = 0.04 × (1 + 0.092 × 5) = 0.04 × 1.46 = 0.0584 (5.84%)
 *
 * // Lumberjack's Top +10 (10% base efficiency, body slot 1×)
 * calculateEnhancementScaling(0.10, 10, '/item_locations/body')
 * // = 0.10 × (1 + 0.290 × 1) = 0.10 × 1.29 = 0.129 (12.9%)
 */
function calculateEnhancementScaling(baseValue, enhancementLevel, slotHrid) {
    if (enhancementLevel === 0) {
        return baseValue;
    }

    const enhancementPercentage = ENHANCEMENT_PERCENTAGES[enhancementLevel] || 0;

    const slotMultiplier = SLOT_MULTIPLIERS[slotHrid] || 1;

    return baseValue * (1 + enhancementPercentage * slotMultiplier);
}

/**
 * Generic equipment stat parser - handles all noncombat stats with consistent logic
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @param {Object} config - Parser configuration
 * @param {string|null} config.skillSpecificField - Skill-specific field (e.g., "brewingSpeed")
 * @param {string|null} config.genericField - Generic skilling field (e.g., "skillingSpeed")
 * @param {boolean} config.returnAsPercentage - Whether to convert to percentage (multiply by 100)
 * @param {Array} [items] - Optional per-item breakdown in percentage points
 * @returns {number} Total stat bonus
 *
 * @example
 * // Parse speed bonuses for brewing
 * parseEquipmentStat(equipment, items, {
 *   skillSpecificField: "brewingSpeed",
 *   genericField: "skillingSpeed",
 *   returnAsPercentage: false
 * })
 */
function parseEquipmentStat(characterEquipment, itemDetailMap, config, items) {
    if (!characterEquipment || characterEquipment.size === 0 || !itemDetailMap) return 0;
    const { skillSpecificField, genericField, returnAsPercentage } = config;
    const fields = [skillSpecificField, genericField];
    let totalBonus = 0;
    for (const [slotHrid, equippedItem] of characterEquipment) {
        const itemDetails = itemDetailMap[equippedItem.itemHrid];
        const stats = itemDetails?.equipmentDetail?.noncombatStats;
        if (!stats) continue;

        const enhancementLevel = equippedItem.enhancementLevel || 0;
        let value = 0;
        for (const field of fields) {
            if (!field || !(stats[field] > 0)) continue;
            const scaled = calculateEnhancementScaling(stats[field], enhancementLevel, slotHrid);
            totalBonus += scaled;
            if (items) value += scaled;
        }
        if (items && value > 0) {
            items.push({
                itemHrid: equippedItem.itemHrid,
                name: itemDetails.name,
                enhancementLevel,
                value: value * 100,
            });
        }
    }

    // Convert to percentage if requested (0.15 -> 15%)
    return returnAsPercentage ? totalBonus * 100 : totalBonus;
}

/**
 * Valid speed fields from game data
 */
const VALID_SPEED_FIELDS = [
    'milkingSpeed',
    'foragingSpeed',
    'woodcuttingSpeed',
    'cheesesmithingSpeed',
    'craftingSpeed',
    'tailoringSpeed',
    'brewingSpeed',
    'cookingSpeed',
    'alchemySpeed',
    'enhancingSpeed',
    'taskSpeed',
];

/**
 * Parse equipment speed bonuses for a specific action type
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {string} actionTypeHrid - Action type HRID
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total speed bonus as decimal (e.g., 0.15 for 15%)
 *
 * @example
 * parseEquipmentSpeedBonuses(equipment, "/action_types/brewing", items)
 * // A 15% base speed stat at +10 in a 1× slot contributes 0.1935 (19.35%).
 */
export function parseEquipmentSpeedBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Speed', VALID_SPEED_FIELDS);

    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField,
        genericField: 'skillingSpeed',
        returnAsPercentage: false,
    });
}

/**
 * Valid efficiency fields from game data
 */
const VALID_EFFICIENCY_FIELDS = [
    'milkingEfficiency',
    'foragingEfficiency',
    'woodcuttingEfficiency',
    'cheesesmithingEfficiency',
    'craftingEfficiency',
    'tailoringEfficiency',
    'brewingEfficiency',
    'cookingEfficiency',
    'alchemyEfficiency',
];

/**
 * Parse equipment efficiency bonuses for a specific action type
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {string} actionTypeHrid - Action type HRID
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total efficiency bonus as percentage (e.g., 12 for 12%)
 *
 * @example
 * parseEquipmentEfficiencyBonuses(equipment, "/action_types/brewing", items)
 * // 10% on body and 2% on neck, both +10, contribute 12.9 + 4.9 = 17.8.
 */
export function parseEquipmentEfficiencyBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Efficiency', VALID_EFFICIENCY_FIELDS);

    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField,
        genericField: 'skillingEfficiency',
        returnAsPercentage: true,
    });
}

/**
 * Valid success fields from game data
 */
const VALID_SUCCESS_FIELDS = ['enhancingSuccess'];

/**
 * Parse equipment success chance bonuses for a specific action type
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {string} actionTypeHrid - Action type HRID
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total success bonus as decimal (e.g., 0.042 for Celestial Enhancer +0)
 *
 * @example
 * parseEquipmentSuccessBonuses(equipment, "/action_types/enhancing", items)
 * // Celestial Enhancer (base 0.042) +0: 0.042 (4.2%)
 * // Celestial Enhancer (base 0.042) +12: scaled by enhancement level
 */
export function parseEquipmentSuccessBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Success', VALID_SUCCESS_FIELDS);

    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField,
        genericField: null,
        returnAsPercentage: false,
    });
}

/**
 * Parse Labyrinth/guild trial challenge stats from equipment
 * @param {Map} characterEquipment - Equipment map
 * @param {string} actionTypeHrid - e.g. "/action_types/woodcutting"
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {{success: number, doubleProgress: number}} Bonuses as decimals
 */
export function parseEquipmentChallengeBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillId = actionTypeHrid.replace('/action_types/', '');

    return {
        success: parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField: `${skillId}ChallengeSuccess`,
            genericField: 'skillingChallengeSuccess',
            returnAsPercentage: false,
        }),
        doubleProgress: parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField: null,
            genericField: 'skillingChallengeDoubleProgress',
            returnAsPercentage: false,
        }),
    };
}

/**
 * Parse Essence Find bonus from equipment
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total essence find bonus as percentage (e.g., 15 for 15%)
 *
 * @example
 * parseEssenceFindBonus(equipment, items)
 * // 15% on a +10 ring contributes 36.75 percentage points.
 */
export function parseEssenceFindBonus(characterEquipment, itemDetailMap) {
    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField: null, // No skill-specific essence find
        genericField: 'skillingEssenceFind',
        returnAsPercentage: true,
    });
}

/**
 * Get total gathering quantity bonus from equipment.
 * @param {Map} characterEquipment - Equipment map
 * @param {Object} itemDetailMap - Item details
 * @returns {number} Total gathering quantity bonus (decimal, e.g. 0.02)
 */
export function parseGatheringQuantityBonus(characterEquipment, itemDetailMap) {
    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField: null,
        genericField: 'gatheringQuantity',
        returnAsPercentage: false,
    });
}

/**
 * Valid rare find fields from game data
 */
const VALID_RARE_FIND_FIELDS = [
    'milkingRareFind',
    'foragingRareFind',
    'woodcuttingRareFind',
    'cheesesmithingRareFind',
    'craftingRareFind',
    'tailoringRareFind',
    'brewingRareFind',
    'cookingRareFind',
    'alchemyRareFind',
    'enhancingRareFind',
];

/**
 * Parse Rare Find bonus from equipment
 * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
 * @param {string} actionTypeHrid - Action type HRID (for skill-specific rare find)
 * @param {Object} itemDetailMap - Item details from init_client_data
 * @returns {number} Total rare find bonus as percentage (e.g., 15 for 15%)
 *
 * @example
 * parseRareFindBonus(equipment, "/action_types/brewing", items)
 * // 15% on a +10 top and 8% on +0 earrings contribute 19.35 + 8 = 27.35.
 */
export function parseRareFindBonus(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'RareFind', VALID_RARE_FIND_FIELDS);

    return parseEquipmentStat(characterEquipment, itemDetailMap, {
        skillSpecificField,
        genericField: 'skillingRareFind',
        returnAsPercentage: true,
    });
}

function parseEquipmentStatBreakdown(characterEquipment, itemDetailMap, skillSpecificField, genericField) {
    const items = [];
    parseEquipmentStat(characterEquipment, itemDetailMap, { skillSpecificField, genericField }, items);
    return items;
}

/**
 * Get per-item efficiency bonus breakdown for an action type
 * @param {Map} characterEquipment - Equipment map
 * @param {string} actionTypeHrid - Action type HRID
 * @param {Object} itemDetailMap - Item details
 * @returns {Array<{name, enhancementLevel, value}>}
 */
export function parseEquipmentEfficiencyBreakdown(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Efficiency', VALID_EFFICIENCY_FIELDS);
    return parseEquipmentStatBreakdown(characterEquipment, itemDetailMap, skillSpecificField, 'skillingEfficiency');
}

/**
 * Get per-item rare find bonus breakdown for an action type
 * @param {Map} characterEquipment - Equipment map
 * @param {string} actionTypeHrid - Action type HRID
 * @param {Object} itemDetailMap - Item details
 * @returns {Array<{name, enhancementLevel, value}>}
 */
export function parseRareFindBreakdown(characterEquipment, actionTypeHrid, itemDetailMap) {
    const skillSpecificField = getFieldForActionType(actionTypeHrid, 'RareFind', VALID_RARE_FIND_FIELDS);
    return parseEquipmentStatBreakdown(characterEquipment, itemDetailMap, skillSpecificField, 'skillingRareFind');
}

/**
 * Get all speed bonuses for debugging
 * @param {Map} characterEquipment - Equipment map
 * @param {Object} itemDetailMap - Item details
 * @returns {Array} Array of speed bonus objects
 */
export function debugEquipmentSpeedBonuses(characterEquipment, itemDetailMap) {
    if (!characterEquipment || characterEquipment.size === 0) {
        return [];
    }

    const bonuses = [];

    for (const [slotHrid, equippedItem] of characterEquipment) {
        const itemDetails = itemDetailMap[equippedItem.itemHrid];

        if (!itemDetails || !itemDetails.equipmentDetail) {
            continue;
        }

        const noncombatStats = itemDetails.equipmentDetail.noncombatStats;

        if (!noncombatStats) {
            continue;
        }

        // Find all speed bonuses on this item
        for (const [statName, value] of Object.entries(noncombatStats)) {
            if (statName.endsWith('Speed') && value > 0) {
                const enhancementLevel = equippedItem.enhancementLevel || 0;
                const scaledValue = calculateEnhancementScaling(value, enhancementLevel, slotHrid);

                bonuses.push({
                    itemName: itemDetails.name,
                    itemHrid: equippedItem.itemHrid,
                    slot: slotHrid,
                    speedType: statName,
                    baseBonus: value,
                    enhancementLevel,
                    scaledBonus: scaledValue,
                });
            }
        }
    }

    return bonuses;
}
