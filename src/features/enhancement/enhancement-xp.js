/**
 * Enhancement XP Calculations
 * Based on Ultimate Enhancement Tracker formulas
 */

import dataManager from '../../core/data-manager.js';
import { calculateEnhancement } from '../../utils/enhancement-calculator.js';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import { MIN_ACTION_TIME_SECONDS } from '../../utils/profit-constants.js';

/**
 * Get base item level from item HRID
 * @param {string} itemHrid - Item HRID
 * @returns {number} Base item level
 */
function getBaseItemLevel(itemHrid) {
    try {
        const gameData = dataManager.getInitClientData();
        const itemData = gameData?.itemDetailMap?.[itemHrid];

        if (itemData?.itemLevel) {
            return itemData.itemLevel;
        }

        return 0;
    } catch {
        return 0;
    }
}

/**
 * Get wisdom buff percentage from all sources
 * Reads from dataManager.characterData (NOT localStorage)
 * @returns {number} Wisdom buff as decimal (e.g., 0.20 for 20%)
 */
function getWisdomBuff() {
    try {
        // Use dataManager for character data (NOT localStorage)
        const charData = dataManager.characterData;
        if (!charData) return 0;

        let totalFlatBoost = sumEnhancingBuffs(experienceBuffMaps(charData), '/buff_types/wisdom', 'flatBoost');
        totalFlatBoost += dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/wisdom');

        // Return as decimal (flatBoost is already in decimal form, e.g., 0.2 for 20%)
        return totalFlatBoost;
    } catch {
        return 0;
    }
}

/**
 * Action Experience buffs for enhancing (skill-specific XP from equipment)
 * @returns {number} Bonus as decimal
 */
function getActionExperienceBuff() {
    return sumEnhancingBuffs(
        experienceBuffMaps(dataManager.characterData),
        '/buff_types/action_experience',
        'ratioBoost'
    );
}

function experienceBuffMaps(charData) {
    return [
        charData?.communityActionTypeBuffsMap,
        charData?.equipmentActionTypeBuffsMap,
        charData?.houseActionTypeBuffsMap,
        charData?.guildActionTypeBuffsMap,
        charData?.consumableActionTypeBuffsMap,
    ];
}

function sumEnhancingBuffs(maps, typeHrid, field) {
    let total = 0;
    for (const map of maps) {
        const buffs = map?.['/action_types/enhancing'];
        if (!Array.isArray(buffs)) continue;
        for (const buff of buffs) {
            if (buff.typeHrid === typeHrid) total += buff[field] || 0;
        }
    }
    return total;
}

/**
 * Calculate XP gained from successful enhancement
 * Formula: 1.4 × (1 + wisdom) × (1 + actionExperience) × enhancementMultiplier × (10 + baseItemLevel)
 * @param {number} previousLevel - Enhancement level before success
 * @param {string} itemHrid - Item HRID
 * @returns {number} XP gained
 */
export function calculateSuccessXP(previousLevel, itemHrid) {
    const baseLevel = getBaseItemLevel(itemHrid);
    const wisdomBuff = getWisdomBuff();

    const enhancementMultiplier = previousLevel + 1;

    const xpMultiplier = (1 + wisdomBuff) * (1 + getActionExperienceBuff());

    return Math.floor(1.4 * xpMultiplier * enhancementMultiplier * (10 + baseLevel));
}

/**
 * Calculate XP gained from failed enhancement
 * Formula: 10% of success XP
 * @param {number} previousLevel - Enhancement level that failed
 * @param {string} itemHrid - Item HRID
 * @returns {number} XP gained
 */
export function calculateFailureXP(previousLevel, itemHrid) {
    return Math.floor(calculateSuccessXP(previousLevel, itemHrid) * 0.1);
}

/**
 * Calculate adjusted attempt number from session data
 * This makes tracking resume-proof (doesn't rely on WebSocket currentCount)
 * @param {Object} session - Session object
 * @returns {number} Next attempt number
 */
export function calculateAdjustedAttemptCount(session) {
    let successCount = 0;
    let failCount = 0;

    // Sum all successes and failures across all levels
    for (const level in session.attemptsPerLevel) {
        const levelData = session.attemptsPerLevel[level];
        successCount += levelData.success || 0;
        failCount += levelData.fail || 0;
    }

    return successCount + failCount + 1;
}

/**
 * Calculate enhancing action time from the game's buff maps
 * Reads the pre-computed action_speed flatBoost values from all buff sources
 * and adds level advantage, matching the game's actual speed calculation
 * @param {string} itemHrid - Item HRID being enhanced
 * @returns {number} Per-action time in seconds
 */
function getEnhancingActionTime(itemHrid) {
    try {
        const charData = dataManager.characterData;
        if (!charData) return 12;

        // Get base time from game data
        const actionDetails = dataManager.getActionDetails('/actions/enhancing/enhance');
        const baseTime = actionDetails?.baseTimeCost ? actionDetails.baseTimeCost / 1e9 : 12;

        // Get enhancing skill level
        const enhancingSkill = charData.characterSkills?.find((s) => s.skillHrid === '/skills/enhancing');
        const baseLevel = enhancingSkill?.level || 1;

        // Get tea level bonus from consumable buff map
        let teaLevelBonus = 0;
        const consumableBuffs = charData.consumableActionTypeBuffsMap?.['/action_types/enhancing'];
        if (Array.isArray(consumableBuffs)) {
            for (const buff of consumableBuffs) {
                if (buff.typeHrid === '/buff_types/enhancing_level') {
                    teaLevelBonus = buff.flatBoost || 0;
                }
            }
        }

        const buffMaps = [
            charData.equipmentActionTypeBuffsMap,
            charData.houseActionTypeBuffsMap,
            charData.guildActionTypeBuffsMap,
            charData.communityActionTypeBuffsMap,
            charData.consumableActionTypeBuffsMap,
        ];

        let totalSpeedBuff = sumEnhancingBuffs(buffMaps, '/buff_types/action_speed', 'flatBoost');

        // Add personal buffs (Labyrinth seals)
        totalSpeedBuff += dataManager.getPersonalBuffFlatBoost('/action_types/enhancing', '/buff_types/action_speed');

        // Add level advantage: (effectiveLevel - itemLevel) / 100
        const effectiveLevel = baseLevel + teaLevelBonus;
        const itemLevel = getBaseItemLevel(itemHrid);
        if (effectiveLevel > itemLevel) {
            totalSpeedBuff += (effectiveLevel - itemLevel) / 100;
        }

        return Math.max(MIN_ACTION_TIME_SECONDS, baseTime / (1 + totalSpeedBuff));
    } catch {
        return 12;
    }
}

/**
 * Calculate enhancement predictions using character stats
 * @param {string} itemHrid - Item HRID being enhanced
 * @param {number} startLevel - Starting enhancement level
 * @param {number} targetLevel - Target enhancement level
 * @param {number} protectFrom - Level to start using protection
 * @returns {Object|null} Prediction data or null if cannot calculate
 */
export function calculateEnhancementPredictions(itemHrid, startLevel, targetLevel, protectFrom) {
    try {
        // Get item level
        const itemLevel = getBaseItemLevel(itemHrid);

        // Use getEnhancingParams() for all character stats (level, speed, success, teas, etc.)
        const params = getEnhancingParams();

        // Check for blessed tea
        const hasBlessed = params.teas?.blessed || false;

        // Calculate predictions (Markov chain for attempts, protections, success rates)
        const result = calculateEnhancement({
            enhancingLevel: params.enhancingLevel,
            houseLevel: params.houseLevel,
            toolBonus: params.toolBonus,
            speedBonus: params.speedBonus,
            itemLevel,
            targetLevel,
            startLevel,
            protectFrom,
            blessedTea: hasBlessed,
            guzzlingBonus: params.guzzlingBonus,
            conservation: params.conservation,
        });

        if (!result) {
            return null;
        }

        // Calculate per-action time from the game's buff maps (authoritative source)
        // instead of the hardcoded formula in calculateEnhancement
        const perActionTime = getEnhancingActionTime(itemHrid);

        return {
            expectedAttempts: result.attemptsRounded,
            expectedProtections: Math.round(result.protectionCount),
            expectedTime: perActionTime * result.attempts,
            perActionTime,
            successMultiplier: result.successMultiplier,
        };
    } catch {
        return null;
    }
}
