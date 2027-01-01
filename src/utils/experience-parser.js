/**
 * Experience Parser Utility
 * Parses wisdom and experience bonuses from all sources
 *
 * Experience Formula (Skilling):
 * Final XP = Base XP × (1 + Wisdom) × (1 + Charm Experience)
 *
 * Contributions add within each group. The two groups multiply.
 */

import dataManager from '../core/data-manager.js';
import { getEnhancementMultiplier } from './enhancement-multipliers.js';
import { resolveActionContext } from './action-context.js';
import { combineExperienceMultiplier } from './experience-multiplier.js';
import { getSkillingTalismanEffects } from './talisman-effects.js';
import { sumHouseLevels } from './house-levels.js';

/**
 * Parse equipment wisdom bonus (skillingExperience stat)
 * @param {Map} equipment - Character equipment map
 * @param {Object} itemDetailMap - Item details from game data
 * @returns {Object} {total: number, breakdown: Array} Total wisdom and item breakdown
 */
export function parseEquipmentWisdom(equipment, itemDetailMap) {
    return equipmentExperience(equipment, itemDetailMap, 'skillingExperience');
}

function equipmentExperience(equipment, itemDetailMap, stat) {
    let total = 0;
    const breakdown = [];
    for (const [, item] of equipment) {
        const details = itemDetailMap[item.itemHrid];
        const base = details?.equipmentDetail?.noncombatStats?.[stat] || 0;
        if (base === 0) continue;
        const enhancementLevel = item.enhancementLevel || 0;
        const value = base * getEnhancementMultiplier(details, enhancementLevel) * 100;
        total += value;
        breakdown.push({ name: details.name, itemHrid: item.itemHrid, value, enhancementLevel });
    }
    return { total, breakdown };
}

/**
 * Parse skill-specific charm experience (e.g., foragingExperience)
 * @param {Map} equipment - Character equipment map
 * @param {string} skillHrid - Skill HRID (e.g., "/skills/foraging")
 * @param {Object} itemDetailMap - Item details from game data
 * @returns {Object} {total: number, breakdown: Array} Total charm XP and item breakdown
 */
export function parseCharmExperience(equipment, skillHrid, itemDetailMap) {
    const skillName = skillHrid.replace('/skills/', '');
    return equipmentExperience(equipment, itemDetailMap, skillName + 'Experience');
}

/**
 * Parse house room wisdom bonus
 * All house rooms provide +0.05% wisdom per level
 * @param {{hrid: string, level: number}|null} [roomLevelOverride=null] - Hypothetical level for
 *   one specific house room, substituted in place of that room's live level - never mutates real
 *   state. Applies whether or not the room currently has a nonzero entry in the live map.
 * @returns {number} Total wisdom from house rooms (e.g., 0.4 for 8 total levels)
 */
export function parseHouseRoomWisdom(roomLevelOverride = null) {
    return sumHouseLevels(dataManager.getHouseRooms(), roomLevelOverride) * 0.05;
}

/**
 * Parse community buff wisdom bonus
 * Formula: 20% + ((level - 1) × 0.5%)
 * @returns {number} Wisdom percentage from community buff (e.g., 29.5 for T20)
 */
export function parseCommunityBuffWisdom() {
    const buffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
    if (!buffLevel) {
        return 0;
    }

    // Formula: 20% base + 0.5% per level above 1
    return 20 + (buffLevel - 1) * 0.5;
}

/**
 * Parse MooPass wisdom bonus
 * MooPass provides a flat 5% wisdom boost
 * @returns {number} Wisdom percentage from MooPass (5% if active, 0 if not)
 */
export function parseMooPassWisdom() {
    const mooPassBuffs = dataManager.getMooPassBuffs();
    if (!mooPassBuffs || mooPassBuffs.length === 0) {
        return 0;
    }

    // Check for wisdom buff from MooPass
    const wisdomBuff = mooPassBuffs.find((buff) => buff.typeHrid === '/buff_types/wisdom');

    if (!wisdomBuff || !wisdomBuff.flatBoost) {
        return 0;
    }

    // Convert to percentage (0.05 → 5%)
    return wisdomBuff.flatBoost * 100;
}

/**
 * Parse wisdom from active consumables (Wisdom Tea/Coffee)
 * @param {Array} drinkSlots - Active drink slots for the action type
 * @param {Object} itemDetailMap - Item details from game data
 * @param {number} drinkConcentration - Drink concentration bonus (e.g., 12.16 for 12.16%)
 * @returns {number} Wisdom percentage from consumables (e.g., 13.46 for 12% × 1.1216)
 */
export function parseConsumableWisdom(drinkSlots, itemDetailMap, drinkConcentration) {
    if (!drinkSlots || drinkSlots.length === 0) {
        return 0;
    }

    let totalWisdom = 0;

    for (const drink of drinkSlots) {
        if (!drink || !drink.itemHrid) continue; // Skip empty slots

        const itemDetails = itemDetailMap[drink.itemHrid];
        if (!itemDetails?.consumableDetail) continue;

        // Check for wisdom buff (typeHrid === "/buff_types/wisdom")
        const buffs = itemDetails.consumableDetail.buffs || [];
        for (const buff of buffs) {
            // Check if this is a wisdom buff by typeHrid
            if (buff.typeHrid === '/buff_types/wisdom' && buff.flatBoost) {
                // Base wisdom (e.g., 0.12 for 12%)
                const baseWisdom = buff.flatBoost * 100;

                // Scale with drink concentration
                const scaledWisdom = baseWisdom * (1 + drinkConcentration / 100);

                totalWisdom += scaledWisdom;
            }
        }
    }

    return totalWisdom;
}

/**
 * Calculate total experience multiplier and breakdown
 * @param {string} skillHrid - Skill HRID (e.g., "/skills/foraging")
 * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/foraging")
 * @param {{equipment: Map, drinks: Array, houseRoomLevelOverride?: {hrid: string, level: number}}|null} [scenarioOverride] - When provided, use this
 *   explicit equipment/drinks instead of resolving the live/saved action context. For hypothetical
 *   calculations (Skilling Simulator/Optimizer) so candidate gear's Wisdom/Charm XP is scored
 *   instead of the character's actual current/saved gear. Global sources (house, community,
 *   achievement, MooPass, personal, guild) still reflect the real current character - only
 *   equipment/drinks are hypothetical, unless `houseRoomLevelOverride` is also supplied, in which
 *   case only that one specific house room's level becomes hypothetical too.
 * @returns {Object} Experience data with breakdown
 */
export function calculateExperienceMultiplier(skillHrid, actionTypeHrid, scenarioOverride = null) {
    // A hypothetical scenario supplies everything itself, talismans included
    const context = scenarioOverride
        ? {
              equipment: scenarioOverride.equipment ?? new Map(),
              drinks: scenarioOverride.drinks ?? [],
              talismans: scenarioOverride.talismans,
          }
        : resolveActionContext(actionTypeHrid);
    const { equipment, drinks: activeDrinks } = context;
    const gameData = dataManager.getInitClientData();
    const itemDetailMap = gameData?.itemDetailMap || {};

    // Get drink concentration
    const drinkConcentration = equipment ? calculateDrinkConcentration(equipment, itemDetailMap) : 0;

    // Parse wisdom from all sources
    const equipmentWisdomData = parseEquipmentWisdom(equipment, itemDetailMap);
    const equipmentWisdom = equipmentWisdomData.total;
    const houseWisdom = parseHouseRoomWisdom(scenarioOverride?.houseRoomLevelOverride ?? null);
    const communityWisdom = parseCommunityBuffWisdom();
    const { epiphany, invigoration } = getSkillingTalismanEffects(actionTypeHrid, context, itemDetailMap);
    const consumableWisdom =
        parseConsumableWisdom(activeDrinks, itemDetailMap, drinkConcentration) * (1 + invigoration);
    const achievementWisdom = dataManager.getAchievementBuffFlatBoost(actionTypeHrid, '/buff_types/wisdom') * 100;
    const mooPassWisdom = parseMooPassWisdom();
    const personalWisdom = dataManager.getPersonalBuffFlatBoost(actionTypeHrid, '/buff_types/wisdom') * 100;
    const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionTypeHrid] || [];
    const guildWisdom =
        guildBuffs.reduce(
            (sum, b) => (b.typeHrid === '/buff_types/wisdom' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
            0
        ) * 100;

    const totalWisdom =
        equipmentWisdom +
        houseWisdom +
        communityWisdom +
        consumableWisdom +
        achievementWisdom +
        mooPassWisdom +
        personalWisdom +
        guildWisdom;

    const charmData = parseCharmExperience(equipment, skillHrid, itemDetailMap);
    const charmExperience = charmData.total;

    // Epiphany is a chance of double XP, so on average it multiplies XP by 1 + chance
    const totalMultiplier = combineExperienceMultiplier(totalWisdom, charmExperience) * (1 + epiphany);

    return {
        totalMultiplier,
        totalWisdom,
        charmExperience,
        epiphany,
        charmBreakdown: charmData.breakdown,
        wisdomBreakdown: equipmentWisdomData.breakdown,
        breakdown: {
            equipmentWisdom,
            houseWisdom,
            communityWisdom,
            consumableWisdom,
            achievementWisdom,
            mooPassWisdom,
            personalWisdom,
            guildWisdom,
            charmExperience,
        },
    };
}

/**
 * Calculate drink concentration from Guzzling Pouch
 * @param {Map} equipment - Character equipment map
 * @param {Object} itemDetailMap - Item details from game data
 * @returns {number} Drink concentration percentage (e.g., 12.16 for 12.16%)
 */
function calculateDrinkConcentration(equipment, itemDetailMap) {
    // Find Guzzling Pouch in equipment
    const pouchItem = equipment.get('/item_locations/pouch');
    if (!pouchItem || !pouchItem.itemHrid.includes('guzzling_pouch')) {
        return 0;
    }

    const itemDetails = itemDetailMap[pouchItem.itemHrid];
    if (!itemDetails?.equipmentDetail) {
        return 0;
    }

    // Get base drink concentration
    const noncombatStats = itemDetails.equipmentDetail.noncombatStats || {};
    const baseDrinkConcentration = noncombatStats.drinkConcentration || 0;

    if (baseDrinkConcentration === 0) {
        return 0;
    }

    const enhancementLevel = pouchItem.enhancementLevel || 0;
    const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
    return baseDrinkConcentration * multiplier * 100;
}

export default {
    parseEquipmentWisdom,
    parseCharmExperience,
    parseHouseRoomWisdom,
    parseCommunityBuffWisdom,
    parseMooPassWisdom,
    parseConsumableWisdom,
    calculateExperienceMultiplier,
};
