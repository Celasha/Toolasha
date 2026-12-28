/**
 * Tea Optimizer Utility
 * Calculates optimal tea combinations for XP or Gold optimization
 */

import dataManager from '../core/data-manager.js';
import {
    calculateEfficiencyBreakdown,
    calculateEfficiencyMultiplier,
    getActionEfficiencyContext,
} from './efficiency.js';
import { calculateExperienceMultiplier } from './experience-parser.js';
import { combineExperienceMultiplier } from './experience-multiplier.js';
import { getDrinkConcentration } from './tea-parser.js';
import {
    parseEquipmentSpeedBonuses,
    parseEquipmentEfficiencyBonuses,
    parseGatheringQuantityBonus,
} from './equipment-parser.js';
import { calculateActionsPerHour, calculateEffectiveActionsPerHour, calculateDrinksPerHour } from './profit-helpers.js';
import { getItemPriceOutlierInfo } from './market-data.js';
import { calculateBonusRevenue } from './bonus-revenue-calculator.js';
import alchemyProfitCalculator from '../features/market/alchemy-profit-calculator.js';
import { MARKET_TAX } from './profit-constants.js';
import { translateGameName } from './game-i18n.js';
import { formatFixed } from './formatters.js';

// Skill name to action type mapping
export const SKILL_TO_ACTION_TYPE = {
    milking: '/action_types/milking',
    foraging: '/action_types/foraging',
    woodcutting: '/action_types/woodcutting',
    cheesesmithing: '/action_types/cheesesmithing',
    crafting: '/action_types/crafting',
    tailoring: '/action_types/tailoring',
    cooking: '/action_types/cooking',
    brewing: '/action_types/brewing',
    alchemy: '/action_types/alchemy',
};

const GATHERING_SKILLS = ['milking', 'foraging', 'woodcutting'];
const PRODUCTION_SKILLS = ['cheesesmithing', 'crafting', 'tailoring', 'cooking', 'brewing', 'alchemy'];

/**
 * Normalize a skill display name (the game-localized panel title, e.g. zh "伐木",
 * or English "Woodcutting"/"woodcutting") into the lowercase English skill key
 * used by SKILL_TO_ACTION_TYPE and the optimizer. Resolution is data-driven:
 * each candidate key's `/skills/<key>` HRID is matched against the game's own
 * `skillNames` localization, so new client languages work without changes here.
 * @param {string} displayName - Skill name as shown in the panel title
 * @returns {string|null} Lowercase English key (e.g. 'woodcutting'), or null if unrecognized
 */
export function normalizeSkillDisplayName(displayName) {
    if (!displayName) return null;
    const needle = String(displayName).trim();
    if (!needle) return null;
    const lowered = needle.toLowerCase();
    for (const key of Object.keys(SKILL_TO_ACTION_TYPE)) {
        if (key === lowered) return key;
        const localized = translateGameName('skillNames', `/skills/${key}`, '');
        if (localized && localized === needle) return key;
    }
    return null;
}

/**
 * Get all relevant teas for a skill and optimization goal
 * Returns teas grouped by exclusivity (skill teas are mutually exclusive)
 * @param {string} skillName - Skill name (e.g., 'milking')
 * @param {string} goal - 'xp' or 'gold'
 * @returns {Object} { skillTeas: [], generalTeas: [] }
 */
export function getRelevantTeas(skillName, goal) {
    const skill = skillName.toLowerCase();
    const isGathering = GATHERING_SKILLS.includes(skill);

    // Skill-specific teas (mutually exclusive - can only equip ONE)
    const skillTeas = [`/items/${skill}_tea`, `/items/super_${skill}_tea`, `/items/ultra_${skill}_tea`];

    // General teas (can equip any combination)
    const generalTeas = new Set();

    // Universal efficiency tea
    generalTeas.add('/items/efficiency_tea');

    // Artisan tea - action level helps everyone, artisan buff helps production gold (not alchemy)
    if (skill !== 'alchemy') {
        generalTeas.add('/items/artisan_tea');
    }

    // Catalytic tea - alchemy success rate boost
    if (skill === 'alchemy') {
        generalTeas.add('/items/catalytic_tea');
    }

    // Wisdom tea - always shown so users can evaluate the XP/gold trade-off in any mode
    generalTeas.add('/items/wisdom_tea');

    if (goal === 'xp') {
        if (skill === 'cooking' || skill === 'brewing') {
            // Gourmet tea shown on XP tab too — users may want to run it alongside XP teas
            generalTeas.add('/items/gourmet_tea');
        }
    } else if (goal === 'gold') {
        if (isGathering) {
            // Gathering-specific gold teas
            generalTeas.add('/items/gathering_tea');
            generalTeas.add('/items/processing_tea');
        } else if (skill === 'cooking' || skill === 'brewing') {
            // Gourmet tea only applies to cooking and brewing
            generalTeas.add('/items/gourmet_tea');
        }
    }

    // Filter to only teas that exist in game data
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) {
        return { skillTeas: [], generalTeas: [] };
    }

    return {
        skillTeas: skillTeas.filter((hrid) => gameData.itemDetailMap[hrid]),
        generalTeas: Array.from(generalTeas).filter((hrid) => gameData.itemDetailMap[hrid]),
    };
}

/**
 * Generate all valid tea combinations respecting exclusivity rules
 * - Can only use ONE skill-specific tea (mutually exclusive)
 * - Can use any combination of general teas
 * - Max 3 teas total
 * @param {Object} teaGroups - { skillTeas: [], generalTeas: [] }
 * @returns {Array<Array<string>>} Array of valid tea combinations
 */
function generateCombinations(teaGroups, constraints = null) {
    const { skillTeas, generalTeas } = teaGroups;
    const combinations = [];

    // Helper to add combination if valid
    const addCombo = (combo) => {
        if (combo.length <= 3) {
            if (constraints) {
                if ([...constraints.pinned].some((t) => !combo.includes(t))) return;
                if (combo.some((t) => constraints.banned.has(t))) return;
            }
            combinations.push(combo);
        }
    };

    // No-tea is always a valid candidate (e.g. every paid tea can be a net loss for Gold after
    // consumable cost) unless a pinned tea requirement rules it out (handled inside addCombo).
    addCombo([]);

    // Option 1: No skill tea, only general teas (1-3 general teas)
    for (let i = 0; i < generalTeas.length; i++) {
        addCombo([generalTeas[i]]);
        for (let j = i + 1; j < generalTeas.length; j++) {
            addCombo([generalTeas[i], generalTeas[j]]);
            for (let k = j + 1; k < generalTeas.length; k++) {
                addCombo([generalTeas[i], generalTeas[j], generalTeas[k]]);
            }
        }
    }

    // Option 2: One skill tea + general teas (1 skill + 0-2 general)
    for (const skillTea of skillTeas) {
        // Just skill tea alone
        addCombo([skillTea]);

        // Skill tea + 1 general tea
        for (let i = 0; i < generalTeas.length; i++) {
            addCombo([skillTea, generalTeas[i]]);

            // Skill tea + 2 general teas
            for (let j = i + 1; j < generalTeas.length; j++) {
                addCombo([skillTea, generalTeas[i], generalTeas[j]]);
            }
        }
    }

    return combinations;
}

/**
 * Parse tea buffs from a tea combination
 * @param {Array<string>} teaHrids - Array of tea item HRIDs
 * @param {Object} itemDetailMap - Item details from game data
 * @param {number} drinkConcentration - Drink concentration as decimal
 * @returns {Object} Aggregated buff values
 */
function parseTeaBuffs(teaHrids, itemDetailMap, drinkConcentration) {
    const buffs = {
        efficiency: 0,
        wisdom: 0,
        gathering: 0,
        processing: 0,
        artisan: 0,
        gourmet: 0,
        actionLevel: 0,
        alchemySuccess: 0,
        skillLevels: {}, // skill name → level bonus
    };

    for (const teaHrid of teaHrids) {
        const itemDetails = itemDetailMap[teaHrid];
        if (!itemDetails?.consumableDetail?.buffs) continue;

        for (const buff of itemDetails.consumableDetail.buffs) {
            const baseValue = buff.flatBoost || 0;
            const scaledValue = baseValue * (1 + drinkConcentration);

            switch (buff.typeHrid) {
                case '/buff_types/efficiency':
                    buffs.efficiency += scaledValue * 100; // Convert to percentage
                    break;
                case '/buff_types/wisdom':
                    buffs.wisdom += scaledValue * 100;
                    break;
                case '/buff_types/gathering':
                    buffs.gathering += scaledValue;
                    break;
                case '/buff_types/processing':
                    buffs.processing += scaledValue;
                    break;
                case '/buff_types/artisan':
                    buffs.artisan += scaledValue;
                    break;
                case '/buff_types/gourmet':
                    buffs.gourmet += scaledValue;
                    break;
                case '/buff_types/action_level':
                    buffs.actionLevel += scaledValue;
                    break;
                case '/buff_types/alchemy_success':
                    // alchemy_success uses ratioBoost, not flatBoost
                    buffs.alchemySuccess += (buff.ratioBoost || 0) * (1 + drinkConcentration);
                    break;
                default:
                    // Check for skill level buffs (e.g., /buff_types/milking_level)
                    if (buff.typeHrid.endsWith('_level')) {
                        const skillMatch = buff.typeHrid.match(/\/buff_types\/(\w+)_level/);
                        if (skillMatch) {
                            const skill = skillMatch[1];
                            buffs.skillLevels[skill] = (buffs.skillLevels[skill] || 0) + scaledValue;
                        }
                    }
            }
        }
    }

    return buffs;
}

/**
 * Calculate XP/hour for an action with a specific tea combination
 * @param {Object} actionDetails - Action details from game data
 * @param {Object} buffs - Parsed tea buffs
 * @param {number} playerLevel - Player's skill level
 * @param {Object} otherEfficiency - Other efficiency sources (house, equipment, etc.)
 * @param {Object} context - Additional context (equipment, itemDetailMap)
 * @returns {number} XP per hour
 */
function calculateXpPerHour(actionDetails, buffs, playerLevel, otherEfficiency, context) {
    if (!actionDetails.experienceGain?.value) {
        return 0;
    }

    const { equipment, itemDetailMap } = context;
    const requiredLevel = actionDetails.levelRequirement?.level || 1;
    const skillName = actionDetails.type.split('/').pop();

    // Calculate tea skill level bonus for this skill
    const teaSkillLevelBonus = buffs.skillLevels[skillName] || 0;

    // Get equipment speed bonus
    const equipmentSpeedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Get equipment efficiency bonus
    const equipmentEfficiencyBonus = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Calculate efficiency breakdown
    const efficiencyData = calculateEfficiencyBreakdown({
        requiredLevel,
        skillLevel: playerLevel,
        teaSkillLevelBonus,
        actionLevelBonus: buffs.actionLevel,
        houseEfficiency: otherEfficiency.house || 0,
        equipmentEfficiency: equipmentEfficiencyBonus,
        teaEfficiency: buffs.efficiency,
        communityEfficiency: otherEfficiency.community || 0,
        achievementEfficiency: otherEfficiency.achievement || 0,
        personalEfficiency: otherEfficiency.personal || 0,
        guildEfficiency: otherEfficiency.guild || 0,
    });

    const totalEfficiency = efficiencyData.totalEfficiency;
    const efficiencyMultiplier = calculateEfficiencyMultiplier(totalEfficiency);

    // Calculate actions per hour with equipment + personal + guild (Tempo) speed bonus
    const baseTime = (actionDetails.baseTimeCost || 3e9) / 1e9;
    const actionTime = baseTime / (1 + equipmentSpeedBonus + (otherEfficiency.speed || 0));
    const baseActionsPerHour = calculateActionsPerHour(actionTime);
    const actionsPerHour = calculateEffectiveActionsPerHour(baseActionsPerHour, efficiencyMultiplier);

    // Get the FULL XP multiplier from all sources, scoped to this candidate's equipment - never
    // the live/saved action context. Tea wisdom is excluded here (drinks: []) since this
    // hypothetical combo's tea wisdom is already tracked separately in buffs.wisdom.
    const skillHrid = actionDetails.experienceGain.skillHrid;
    const xpData = calculateExperienceMultiplier(skillHrid, actionDetails.type, {
        equipment,
        drinks: [],
        houseRoomLevelOverride: otherEfficiency.houseRoomLevelOverride,
    });

    const totalWisdomWithOurTea = xpData.totalWisdom + buffs.wisdom;
    const charmExperience = xpData.charmExperience || 0;
    const xpMultiplier = combineExperienceMultiplier(totalWisdomWithOurTea, charmExperience);

    // XP per hour
    const baseXp = actionDetails.experienceGain.value;
    return actionsPerHour * baseXp * xpMultiplier;
}

/**
 * Calculate Gold/hour for a gathering action with a specific tea combination
 * @param {Object} actionDetails - Action details from game data
 * @param {Object} buffs - Parsed tea buffs
 * @param {number} playerLevel - Player's skill level
 * @param {Object} otherEfficiency - Other efficiency sources
 * @param {Object} gameData - Full game data
 * @param {Object} context - Additional context (equipment, itemDetailMap)
 * @returns {number} Gold per hour (profit after market tax)
 */
function calculateGatheringGoldPerHour(actionDetails, buffs, playerLevel, otherEfficiency, gameData, context) {
    const { equipment, itemDetailMap } = context;
    const requiredLevel = actionDetails.levelRequirement?.level || 1;
    const skillName = actionDetails.type.split('/').pop();

    // Calculate tea skill level bonus for this skill
    const teaSkillLevelBonus = buffs.skillLevels[skillName] || 0;

    // Get equipment speed bonus
    const equipmentSpeedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Get equipment efficiency bonus
    const equipmentEfficiencyBonus = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Calculate efficiency
    const efficiencyData = calculateEfficiencyBreakdown({
        requiredLevel,
        skillLevel: playerLevel,
        teaSkillLevelBonus,
        actionLevelBonus: buffs.actionLevel,
        houseEfficiency: otherEfficiency.house || 0,
        equipmentEfficiency: equipmentEfficiencyBonus,
        teaEfficiency: buffs.efficiency,
        communityEfficiency: otherEfficiency.community || 0,
        achievementEfficiency: otherEfficiency.achievement || 0,
        personalEfficiency: otherEfficiency.personal || 0,
        guildEfficiency: otherEfficiency.guild || 0,
    });

    const totalEfficiency = efficiencyData.totalEfficiency;
    const efficiencyMultiplier = calculateEfficiencyMultiplier(totalEfficiency);

    // Calculate actions per hour (with speed bonus, WITHOUT efficiency - efficiency applied to outputs)
    const baseTime = (actionDetails.baseTimeCost || 3e9) / 1e9;
    const actionTime = baseTime / (1 + equipmentSpeedBonus + (otherEfficiency.speed || 0));
    const actionsPerHour = calculateActionsPerHour(actionTime);

    // Calculate revenue from drops
    let totalRevenue = 0;
    let hasMissingPrice = false;
    let isOutlier = false;
    const dropTable = actionDetails.dropTable || [];
    const gatheringBonus = 1 + buffs.gathering + (otherEfficiency.gathering || 0);
    const processingChance = buffs.processing + (otherEfficiency.processing || 0);

    for (const drop of dropTable) {
        const dropRate = drop.dropRate || 1;
        const minCount = drop.minCount || 1;
        const maxCount = drop.maxCount || minCount;
        const avgCount = (minCount + maxCount) / 2;

        // Apply gathering bonus to quantity
        const avgAmountPerAction = avgCount * gatheringBonus;

        // Get item price (use 'sell' side for output items to match tile calculation)
        const rawPriceInfo = getItemPriceOutlierInfo(drop.itemHrid, { context: 'profit', side: 'sell' });
        if (rawPriceInfo.value === null) hasMissingPrice = true;
        if (rawPriceInfo.isOutlier) isOutlier = true;
        const rawPrice = rawPriceInfo.value || 0;

        // Check for processing conversion
        if (processingChance > 0) {
            const processedData = getActionIndex(gameData.actionDetailMap).processingByInput.get(drop.itemHrid);
            if (processedData) {
                const processedPriceInfo = getItemPriceOutlierInfo(processedData.outputItemHrid, {
                    context: 'profit',
                    side: 'sell',
                });
                if (processedPriceInfo.value === null) hasMissingPrice = true;
                if (processedPriceInfo.isOutlier) isOutlier = true;
                const processedPrice = processedPriceInfo.value || 0;
                const conversionRatio = processedData.conversionRatio;

                // Processing Tea check happens per action. If it procs, the whole drop converts,
                // including a proportional chance for the leftover item.
                const processedPerAction = processingChance * (avgAmountPerAction / conversionRatio);

                // Net processing bonus = processed value - cost of raw converted
                const processingNetValue =
                    actionsPerHour *
                    dropRate *
                    efficiencyMultiplier *
                    (processedPerAction * (processedPrice - conversionRatio * rawPrice));

                // Total = base raw revenue + processing net gain
                const baseRawItemsPerHour = actionsPerHour * dropRate * avgAmountPerAction * efficiencyMultiplier;
                totalRevenue += baseRawItemsPerHour * rawPrice + processingNetValue;
                continue;
            }
        }

        // No processing - simple calculation
        const itemsPerHour = actionsPerHour * dropRate * avgAmountPerAction * efficiencyMultiplier;
        totalRevenue += itemsPerHour * rawPrice;
    }

    // Add bonus revenue from essence and rare find drops
    const bonusRevenue = calculateBonusRevenue(
        actionDetails,
        actionsPerHour,
        equipment,
        itemDetailMap,
        otherEfficiency.houseRoomLevelOverride
    );
    if (bonusRevenue?.hasMissingPrices) hasMissingPrice = true;
    const efficiencyBoostedBonusRevenue = bonusRevenue.totalBonusRevenue * efficiencyMultiplier;
    totalRevenue += efficiencyBoostedBonusRevenue;

    // Apply market tax
    const profitPerHour = totalRevenue * (1 - MARKET_TAX);

    return { profitPerHour, hasMissingPrice, isOutlier };
}

/**
 * Calculate Gold/hour for a production action with a specific tea combination
 * @param {Object} actionDetails - Action details from game data
 * @param {Object} buffs - Parsed tea buffs
 * @param {number} playerLevel - Player's skill level
 * @param {Object} otherEfficiency - Other efficiency sources
 * @param {Object} gameData - Full game data
 * @param {Object} context - Additional context (equipment, itemDetailMap)
 * @returns {number} Gold per hour (profit after market tax)
 */
function calculateProductionGoldPerHour(actionDetails, buffs, playerLevel, otherEfficiency, gameData, context) {
    const { equipment, itemDetailMap } = context;
    const requiredLevel = actionDetails.levelRequirement?.level || 1;
    const skillName = actionDetails.type.split('/').pop();

    // Calculate tea skill level bonus for this skill
    const teaSkillLevelBonus = buffs.skillLevels[skillName] || 0;

    // Get equipment speed bonus
    const equipmentSpeedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Get equipment efficiency bonus
    const equipmentEfficiencyBonus = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    // Calculate efficiency
    const efficiencyData = calculateEfficiencyBreakdown({
        requiredLevel,
        skillLevel: playerLevel,
        teaSkillLevelBonus,
        actionLevelBonus: buffs.actionLevel,
        houseEfficiency: otherEfficiency.house || 0,
        equipmentEfficiency: equipmentEfficiencyBonus,
        teaEfficiency: buffs.efficiency,
        communityEfficiency: otherEfficiency.community || 0,
        achievementEfficiency: otherEfficiency.achievement || 0,
        personalEfficiency: otherEfficiency.personal || 0,
        guildEfficiency: otherEfficiency.guild || 0,
    });

    const totalEfficiency = efficiencyData.totalEfficiency;
    const efficiencyMultiplier = calculateEfficiencyMultiplier(totalEfficiency);

    // Calculate actions per hour (with speed bonus, WITHOUT efficiency - efficiency applied to outputs)
    const baseTime = (actionDetails.baseTimeCost || 3e9) / 1e9;
    const actionTime = baseTime / (1 + equipmentSpeedBonus + (otherEfficiency.speed || 0));
    const actionsPerHour = calculateActionsPerHour(actionTime);

    // Calculate input costs (with artisan reduction for regular inputs)
    // Use 'buy' side for inputs to match tile calculation
    let inputCost = 0;
    let hasMissingPrice = false;
    let isOutlier = false;
    const artisanReduction = 1 - buffs.artisan;

    // Add upgrade item cost (NOT affected by Artisan Tea)
    if (actionDetails.upgradeItemHrid) {
        const upgradePriceInfo = getItemPriceOutlierInfo(actionDetails.upgradeItemHrid, {
            context: 'profit',
            side: 'buy',
        });
        let upgradePrice = upgradePriceInfo.value || 0;
        // Special case: Coins have no market price but have face value of 1
        if (actionDetails.upgradeItemHrid === '/items/coin') {
            if (upgradePrice === 0) upgradePrice = 1;
        } else if (upgradePriceInfo.value === null) {
            hasMissingPrice = true;
        }
        if (upgradePriceInfo.isOutlier) isOutlier = true;
        inputCost += upgradePrice; // Always 1 upgrade item, no artisan reduction
    }

    // Add regular input item costs (affected by Artisan Tea)
    for (const input of actionDetails.inputItems || []) {
        const priceInfo = getItemPriceOutlierInfo(input.itemHrid, { context: 'profit', side: 'buy' });
        let price = priceInfo.value || 0;
        // Special case: Coins have no market price but have face value of 1
        if (input.itemHrid === '/items/coin') {
            if (price === 0) price = 1;
        } else if (priceInfo.value === null) {
            hasMissingPrice = true;
        }
        if (priceInfo.isOutlier) isOutlier = true;
        const effectiveCount = input.count * artisanReduction;
        inputCost += price * effectiveCount;
    }

    // Calculate output revenue (with gourmet bonus - only for cooking/brewing)
    // Use 'sell' side for outputs to match tile calculation
    let outputRevenue = 0;
    const isCookingOrBrewing =
        actionDetails.type === '/action_types/cooking' || actionDetails.type === '/action_types/brewing';
    const gourmetBonus = isCookingOrBrewing ? 1 + buffs.gourmet + (otherEfficiency.gourmet || 0) : 1;
    for (const output of actionDetails.outputItems || []) {
        const priceInfo = getItemPriceOutlierInfo(output.itemHrid, { context: 'profit', side: 'sell' });
        if (priceInfo.value === null) hasMissingPrice = true;
        if (priceInfo.isOutlier) isOutlier = true;
        const price = priceInfo.value || 0;
        const effectiveCount = output.count * gourmetBonus;
        outputRevenue += price * effectiveCount;
    }

    // Profit per action (before market tax)
    const profitPerAction = outputRevenue - inputCost;

    // Profit per hour (with efficiency applied once)
    const grossProfitPerHour = actionsPerHour * profitPerAction * efficiencyMultiplier;

    // Add bonus revenue from essence and rare find drops (same as tile calculation)
    const bonusRevenue = calculateBonusRevenue(
        actionDetails,
        actionsPerHour,
        equipment,
        itemDetailMap,
        otherEfficiency.houseRoomLevelOverride
    );
    if (bonusRevenue?.hasMissingPrices) hasMissingPrice = true;
    const efficiencyBoostedBonusRevenue = (bonusRevenue?.totalBonusRevenue || 0) * efficiencyMultiplier;

    // Apply market tax to revenue portion only (including bonus revenue)
    const revenuePerHour = actionsPerHour * outputRevenue * efficiencyMultiplier;
    const marketTax = (revenuePerHour + efficiencyBoostedBonusRevenue) * MARKET_TAX;
    const netProfitPerHour = grossProfitPerHour + efficiencyBoostedBonusRevenue - marketTax;

    return { profitPerHour: netProfitPerHour, hasMissingPrice, isOutlier };
}

/**
 * Calculate Gold/hour for an alchemy action with a specific tea combination
 * @param {Object} alchemyContext - { actionType: 'coinify'|'decompose'|'transmute', itemHrid, enhancementLevel }
 * @param {Object} buffs - Parsed tea buffs (includes alchemySuccess)
 * @param {Object} calcContext - { equipment, itemDetailMap } - the hypothetical equipment being
 *   scored (candidate or baseline), never the player's live gear
 * @param {string[]} teaHrids - The exact tea combination being scored (never the player's live
 *   drinks) - besides alchemy_success (carried separately via buffs/teaBonusOverride), this
 *   combo's own efficiency/wisdom/etc. contribution and its own tea cost both come from here.
 * @returns {{profitPerHour: number, hasMissingPrice: boolean}} Profit after all costs, and whether
 *   the underlying calculator had to bail for lack of market data (e.g. no price for the item) -
 *   distinct from a genuine, priced 0/negative profit.
 */
function calculateAlchemyGoldPerHour(alchemyContext, buffs, calcContext, teaHrids) {
    const { actionType, itemHrid, enhancementLevel = 0 } = alchemyContext;
    const teaBonusOverride = buffs.alchemySuccess || 0;

    // Speed/efficiency must reflect the hypothetical equipment actually being scored (this
    // candidate/baseline), never the player's live-equipped gear - and drinks must be exactly the
    // combo under test, never whatever the player happens to be drinking live right now. Passing
    // this combo's own real drinks (not an empty array) lets the underlying calculator credit its
    // real efficiency/wisdom contribution and charge its real tea cost - both derived from the
    // SAME activeDrinks internally, so a combo can't get efficiency credit for a tea it wasn't
    // actually charged for, or vice versa. teaBonusOverride still separately carries this combo's
    // alchemy_success bonus for the success-rate search, which the calculator can't derive from
    // the drink list alone (that's a `ratioBoost`, not a flat/efficiency buff).
    const actionContext = {
        equipment: calcContext.equipment,
        drinks: (teaHrids || []).filter(Boolean).map((hrid) => ({ itemHrid: hrid })),
    };

    let profitData = null;
    if (actionType === 'coinify') {
        profitData = alchemyProfitCalculator.calculateCoinifyProfit(
            itemHrid,
            enhancementLevel,
            false,
            teaBonusOverride,
            actionContext
        );
    } else if (actionType === 'decompose') {
        profitData = alchemyProfitCalculator.calculateDecomposeProfit(
            itemHrid,
            enhancementLevel,
            false,
            teaBonusOverride,
            actionContext
        );
    } else if (actionType === 'transmute') {
        profitData = alchemyProfitCalculator.calculateTransmuteProfit(
            itemHrid,
            false,
            teaBonusOverride,
            null,
            actionContext
        );
    } else if (actionType === 'unrefine') {
        profitData = alchemyProfitCalculator.calculateUnrefineProfit(
            itemHrid,
            enhancementLevel,
            false,
            teaBonusOverride,
            actionContext
        );
    }

    if (!profitData) return { profitPerHour: 0, hasMissingPrice: true, isOutlier: false };
    return {
        profitPerHour: profitData.profitPerHour || 0,
        hasMissingPrice: false,
        isOutlier: profitData.hasOutlierPrices || false,
    };
}

/**
 * Parse a character-action queue entry's primaryItemHash/secondaryItemHash
 * ("{charId}::{locationHrid}::{itemHrid}::{level}") into item + enhancement level. Reimplemented
 * locally (rather than importing actionTimeDisplay, a feature module) so this utils module's
 * dependency direction stays one-way (utils never import features).
 * @param {string} hash
 * @returns {{itemHrid: string|null, level: number}}
 */
function parseAlchemyItemHash(hash) {
    if (!hash) return { itemHrid: null, level: 0 };
    const parts = hash.split('::');
    const itemHrid = parts.find((part) => part.startsWith('/items/')) || null;
    let level = 0;
    const lastPart = parts[parts.length - 1];
    if (lastPart && !lastPart.startsWith('/')) {
        const parsed = parseInt(lastPart, 10);
        if (!isNaN(parsed)) level = parsed;
    }
    return { itemHrid, level };
}

/**
 * Resolve the item/action type the player's front-of-queue Alchemy action is currently operating
 * on, read entirely from character queue state (no DOM), so it works regardless of which panel is
 * open. Mirrors the front-of-queue convention already used elsewhere for the current action
 * (alchemy-profit.js#getCurrentActionHrid: DataManager mirrors native queue order, so index 0
 * after sorting by ordinal is the action currently in progress).
 * @returns {{actionType: string, itemHrid: string, enhancementLevel: number}|null}
 */
export function resolveActiveAlchemyItemContext() {
    const actions = dataManager.getCurrentActions();
    if (!actions.length) return null;

    const front = [...actions].sort((a, b) => a.ordinal - b.ordinal)[0];
    if (!front?.actionHrid?.startsWith('/actions/alchemy/')) return null;

    const actionType = front.actionHrid.replace('/actions/alchemy/', '');
    if (!['coinify', 'decompose', 'transmute', 'unrefine'].includes(actionType)) return null;

    const { itemHrid, level } = parseAlchemyItemHash(front.primaryItemHash);
    if (!itemHrid) return null;

    return { actionType, itemHrid, enhancementLevel: level || 0 };
}

/**
 * Calculate XP/hour for an alchemy action with a specific tea combination.
 * Alchemy XP is derived from item level, not from actionDetails.experienceGain.
 * @param {Object} alchemyContext - { actionType, itemHrid, enhancementLevel }
 * @param {Object} buffs - Parsed tea buffs
 * @param {number} playerLevel - Player's alchemy level
 * @param {Object} otherEfficiency - Non-tea efficiency sources
 * @param {Object} calcContext - { equipment, itemDetailMap }
 * @returns {number} XP per hour
 */
function calculateAlchemyXpPerHour(alchemyContext, buffs, playerLevel, otherEfficiency, calcContext) {
    const { actionType, itemHrid } = alchemyContext;
    const gameData = dataManager.getInitClientData();
    if (!gameData?.actionDetailMap) return 0;

    const actionHrid = `/actions/alchemy/${actionType}`;
    const actionDetails = gameData.actionDetailMap[actionHrid];
    if (!actionDetails) return 0;

    const itemDetails = gameData.itemDetailMap?.[itemHrid];
    if (!itemDetails?.itemLevel) return 0;

    // Base XP from alchemy formula (depends on action type + item level)
    const itemLevel = itemDetails.itemLevel;
    let baseXP;
    switch (actionType) {
        case 'coinify':
            baseXP = itemLevel + 10;
            break;
        case 'decompose':
        case 'unrefine': // Same XP multiplier as decompose (AlchemyExpMultiplierMap: 1.4 for both)
            baseXP = itemLevel * 1.4 + 14;
            break;
        case 'transmute':
            baseXP = itemLevel * 1.6 + 16;
            break;
        default:
            return 0;
    }

    // Success rate with this tea's alchemy bonus (affects XP: failures give 10%)
    const teaBonusOverride = buffs.alchemySuccess || 0;
    let baseSuccessRate;
    if (actionType === 'coinify') baseSuccessRate = 0.7;
    else if (actionType === 'decompose') baseSuccessRate = 0.6;
    else if (actionType === 'unrefine')
        baseSuccessRate = 1; // Fixed 100% (AlchemyUnrefineSuccessRate)
    else baseSuccessRate = itemDetails.alchemyDetail?.transmuteSuccessRate || 0;

    // Level penalty (transmute only)
    const levelPenalty =
        actionType === 'transmute' && playerLevel < itemLevel ? (0.9 / itemLevel) * (playerLevel - itemLevel) : 0;

    const successRate = Math.max(0, Math.min(1.0, baseSuccessRate * (1 + levelPenalty) * (1 + teaBonusOverride)));

    // XP per action: success gives full XP, failure gives 10%
    // Wisdom multiplier, scoped to this scenario's equipment — never the live/saved context.
    // Tea wisdom is excluded here (drinks: []) since buffs.wisdom already tracks this combo's tea.
    const { equipment, itemDetailMap } = calcContext;
    const xpData = calculateExperienceMultiplier('/skills/alchemy', '/action_types/alchemy', {
        equipment,
        drinks: [],
        houseRoomLevelOverride: otherEfficiency.houseRoomLevelOverride,
    });
    const totalWisdomWithOurTea = xpData.totalWisdom + buffs.wisdom;
    const charmExperience = xpData.charmExperience || 0;
    const wisdomMultiplier = combineExperienceMultiplier(totalWisdomWithOurTea, charmExperience);

    const fullXP = baseXP * wisdomMultiplier;
    const xpPerAction = successRate * fullXP + (1 - successRate) * fullXP * 0.1;

    // Actions per hour (uses item level for efficiency, not action level requirement)
    const requiredLevel = itemLevel;
    const teaSkillLevelBonus = buffs.skillLevels['alchemy'] || 0;
    const equipmentSpeedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap) || 0;
    const equipmentEfficiencyBonus = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap) || 0;

    const efficiencyData = calculateEfficiencyBreakdown({
        requiredLevel,
        skillLevel: playerLevel,
        teaSkillLevelBonus,
        actionLevelBonus: buffs.actionLevel,
        houseEfficiency: otherEfficiency.house || 0,
        equipmentEfficiency: equipmentEfficiencyBonus,
        teaEfficiency: buffs.efficiency,
        communityEfficiency: otherEfficiency.community || 0,
        achievementEfficiency: otherEfficiency.achievement || 0,
        personalEfficiency: otherEfficiency.personal || 0,
        guildEfficiency: otherEfficiency.guild || 0,
    });

    const efficiencyMultiplier = calculateEfficiencyMultiplier(efficiencyData.totalEfficiency);
    const baseTime = (actionDetails.baseTimeCost || 20e9) / 1e9;
    const actionTime = baseTime / (1 + equipmentSpeedBonus + (otherEfficiency.speed || 0));
    const baseActionsPerHour = calculateActionsPerHour(actionTime);
    const actionsPerHour = calculateEffectiveActionsPerHour(baseActionsPerHour, efficiencyMultiplier);

    return actionsPerHour * xpPerAction;
}

// Equipment trials and processing tea combinations all use the same static action definitions.
// A fresh init_client_data replaces the map. Prices, level gates and buffs stay live per trial.
const actionIndexes = new WeakMap();
const PROCESSING_TYPES = new Set(['/action_types/cheesesmithing', '/action_types/crafting', '/action_types/tailoring']);

function getActionIndex(actionDetailMap) {
    const cached = actionIndexes.get(actionDetailMap);
    if (cached) return cached;

    const byType = new Map();
    const processingByInput = new Map();
    for (const entry of Object.entries(actionDetailMap)) {
        const action = entry[1];
        if (!byType.has(action.type)) byType.set(action.type, []);
        byType.get(action.type).push(entry);

        if (!PROCESSING_TYPES.has(action.type)) continue;
        const input = action.inputItems?.[0];
        const output = action.outputItems?.[0];
        // As in the original search, the first applicable recipe wins in server order.
        if (input && output && !processingByInput.has(input.itemHrid)) {
            processingByInput.set(input.itemHrid, { outputItemHrid: output.itemHrid, conversionRatio: input.count });
        }
    }

    const index = { byType, processingByInput };
    actionIndexes.set(actionDetailMap, index);
    return index;
}

/**
 * Get all actions for a skill, separating available from excluded
 * @param {string} skillName - Skill name
 * @param {number} playerLevel - Player's skill level
 * @returns {Object} { available: [], excluded: [] } with exclusion reasons
 */
function getActionsForSkill(skillName, playerLevel, selectedActionHrids = null) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.actionDetailMap) return { available: [], excluded: [] };

    const actionType = SKILL_TO_ACTION_TYPE[skillName.toLowerCase()];
    if (!actionType) return { available: [], excluded: [] };

    const available = [];
    const excluded = [];

    for (const [hrid, action] of getActionIndex(gameData.actionDetailMap).byType.get(actionType) || []) {
        if (selectedActionHrids && !selectedActionHrids.has(hrid)) continue;

        const requiredLevel = action.levelRequirement?.level || 1;
        if (playerLevel >= requiredLevel) {
            available.push(action);
        } else if (selectedActionHrids) {
            // An explicitly selected action keeps its exact identity in the fixed cohort even
            // when locked at base level - a tea combination may unlock it (see
            // isActionExecutable). Only the ordinary "All" listing (selectedActionHrids === null)
            // pre-filters by base level for display purposes.
            available.push(action);
        } else {
            excluded.push({ action, reason: 'level', requiredLevel });
        }
    }

    return { available, excluded };
}

/**
 * Whether an action can actually be performed given the player's base level plus whatever skill
 * level a tea combination grants for this skill. Only skill-level tea buffs (e.g. Foraging Tea)
 * raise the effective level far enough to unlock an action outright - the game checks this against
 * an integer level, so the (possibly fractional, DC-scaled) bonus is floored here. This is a
 * distinct question from levelEfficiency's continuous, unfloored math (calculateEfficiencyBreakdown),
 * which still applies unchanged once an action is confirmed executable.
 * @param {Object} action - Action detail object
 * @param {number} playerLevel
 * @param {number} teaSkillLevelBonus - This skill's tea level bonus for the combination being tested
 * @returns {boolean}
 */
function isActionExecutable(action, playerLevel, teaSkillLevelBonus) {
    const requiredLevel = action.levelRequirement?.level || 1;
    if (playerLevel >= requiredLevel) return true;
    return Math.floor(playerLevel + (teaSkillLevelBonus || 0)) >= requiredLevel;
}

/**
 * Get all actions for a skill for display purposes, including level-locked ones.
 * Sorted by the game's own sortIndex (same convention used for the combat zone dropdown in
 * combat-sim-adapter.js) rather than level+name, since actions sharing a level requirement are
 * not necessarily alphabetical in the game's own action list.
 * @param {string} skillName
 * @param {number} playerLevel
 * @returns {Array<{ hrid, name, requiredLevel, available, sortIndex }>} Sorted by sortIndex
 */
export function getSkillActionsForDisplay(skillName, playerLevel) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.actionDetailMap) return [];

    const actionType = SKILL_TO_ACTION_TYPE[skillName.toLowerCase()];
    if (!actionType) return [];

    const result = [];
    for (const [hrid, action] of getActionIndex(gameData.actionDetailMap).byType.get(actionType) || []) {
        const requiredLevel = action.levelRequirement?.level || 1;
        result.push({
            hrid,
            name: action.name,
            requiredLevel,
            available: playerLevel >= requiredLevel,
            sortIndex: action.sortIndex ?? 0,
        });
    }
    return result.sort((a, b) => a.sortIndex - b.sortIndex || a.name.localeCompare(b.name));
}

/**
 * Calculate tea consumption cost per hour for a tea combination
 * Uses the same pricing logic as the tile calculation
 * @param {Array<string>} teaHrids - Array of tea item HRIDs
 * @param {number} drinkConcentration - Drink concentration as decimal
 * @returns {{ total: number, breakdown: Array<{hrid: string, name: string, unitsPerHour: number, unitPrice: number, costPerHour: number}> }}
 */
function calculateTeaCostPerHour(teaHrids, drinkConcentration) {
    const gameData = dataManager.getInitClientData();
    const drinksPerHour = calculateDrinksPerHour(drinkConcentration);
    const breakdown = [];
    let total = 0;
    let hasMissingPrice = false;
    let hasOutlierPrice = false;

    for (const teaHrid of teaHrids) {
        // Use getItemPriceOutlierInfo with 'profit' context and 'buy' side to match tile calculation
        const priceInfo = getItemPriceOutlierInfo(teaHrid, { context: 'profit', side: 'buy' });
        if (priceInfo.value === null) hasMissingPrice = true;
        if (priceInfo.isOutlier) hasOutlierPrice = true;
        const unitPrice = priceInfo.value || 0;
        const costPerHour = unitPrice * drinksPerHour;
        const name = gameData?.itemDetailMap?.[teaHrid]?.name || teaHrid;
        breakdown.push({
            hrid: teaHrid,
            name,
            unitsPerHour: drinksPerHour,
            unitPrice,
            costPerHour,
            missingPrice: priceInfo.value === null,
            isOutlier: priceInfo.isOutlier,
        });
        total += costPerHour;
    }

    return { total, breakdown, hasMissingPrice, hasOutlierPrice };
}

/**
 * Community efficiency buff (percentage) for an action type - the one piece of
 * getActionEfficiencyContext's contract that's caller-computed (see its own jsdoc), matching the
 * same formula/cache-free lookup profit-calculator.js/gathering-profit.js already use.
 * @param {string} actionType
 * @param {boolean} isProduction
 * @param {Object} gameData
 * @returns {number}
 */
function getCommunityEfficiencyForActionType(actionType, isProduction, gameData) {
    const communityBuffType = isProduction
        ? '/community_buff_types/production_efficiency'
        : '/community_buff_types/efficiency';
    const level = dataManager.getCommunityBuffLevel(communityBuffType);
    if (!level) return 0;

    const buffDef = gameData?.communityBuffTypeDetailMap?.[communityBuffType];
    if (!buffDef?.usableInActionTypeMap?.[actionType] || !buffDef?.buff) return 0;

    const baseBonus = (buffDef.buff.flatBoost || 0) * 100;
    const levelBonus = (level - 1) * (buffDef.buff.flatBoostLevelBonus || 0) * 100;
    return baseBonus + levelBonus;
}

/**
 * Get other (non-tea) efficiency sources for an action type - house, community, achievement,
 * personal, guild (Force/Tempo), and the non-tea share of gathering/processing/gourmet.
 *
 * FAIL D / OPT-28: previously this independently re-collected all of these from dataManager
 * itself, duplicating the exact same house/achievement/personal/guild logic
 * getActionEfficiencyContext() already owns for profit-calculator.js and gathering-profit.js -
 * two independent implementations of the same math that could silently drift apart. Now sourced
 * from that one shared function instead, with drinksOverride: [] so its own tea-derived fields
 * stay at zero - tea-optimizer tracks the searched/hypothetical tea combo's contribution
 * separately via parseTeaBuffs(), which is what makes it a tea *search*.
 *
 * None of these values depend on equipment, skill level, or the specific action beyond its
 * actionType, so a minimal synthetic action is sufficient - this keeps the call decoupled from
 * whichever specific candidate/action happens to be under evaluation.
 * @param {string} actionType - Action type HRID
 * @param {boolean} isProduction
 * @param {{hrid: string, level: number}|null} [houseRoomLevelOverride=null] - Hypothetical level
 *   for one specific house room (Skilling Optimizer house-room upgrade candidate scoring), passed
 *   straight through to getActionEfficiencyContext and, via the returned object, to the
 *   Rare-Find-dependent bonus-revenue calculators below - never mutates real dataManager state.
 * @returns {Object} Other efficiency values
 */
function buildNonTeaEfficiencySources(actionType, isProduction, houseRoomLevelOverride = null) {
    const gameData = dataManager.getInitClientData();
    const result = {
        house: 0,
        community: 0,
        achievement: 0,
        gathering: 0,
        processing: 0,
        gourmet: 0,
        personal: 0,
        guild: 0,
        speed: 0,
        houseRoomLevelOverride,
    };
    if (!gameData) return result;

    const communityEfficiency = getCommunityEfficiencyForActionType(actionType, isProduction, gameData);
    const representativeAction = { type: actionType, baseTimeCost: 1e9, levelRequirement: { level: 1 } };
    const effCtx = getActionEfficiencyContext(representativeAction, {
        isProduction,
        gameData,
        communityEfficiency,
        equipmentOverride: new Map(),
        drinksOverride: [],
        skillLevelOverride: 1,
        houseRoomLevelOverride,
    });

    const { communityGathering = 0, achievementGathering = 0, personalGathering = 0 } = effCtx.gatheringDetails ?? {};

    result.house = effCtx.houseEfficiency;
    result.community = communityEfficiency;
    result.achievement = effCtx.achievementEfficiency;
    result.personal = effCtx.personalEfficiency;
    result.guild = effCtx.guildEfficiency;
    result.speed = (effCtx.personalSpeedBonus || 0) + (effCtx.guildSpeedBonus || 0);
    result.gathering = communityGathering + achievementGathering + personalGathering;
    result.processing = effCtx.processingBonus || 0;
    result.gourmet = effCtx.gourmetBonus || 0;

    return result;
}

/**
 * Find optimal tea combination for a skill and goal
 * @param {string} skillName - Skill name (e.g., 'Milking')
 * @param {string} goal - 'xp' or 'gold'
 * @param {string|null} locationName - Optional location name to filter actions (e.g., "Silly Cow Valley")
 * @param {string|null} actionNameFilter - Optional action name to restrict optimization to a single action
 * @returns {Object} Optimization result
 */
export function findOptimalTeas(
    skillName,
    goal,
    locationName = null,
    actionNameFilter = null,
    constraints = null,
    alchemyContext = null,
    equipmentOverride = null,
    selectedActionHrids = null,
    playerLevelOverride = null
) {
    const normalizedSkill = skillName.toLowerCase();
    const isGathering = GATHERING_SKILLS.includes(normalizedSkill);
    const isProduction = PRODUCTION_SKILLS.includes(normalizedSkill);

    if (!isGathering && !isProduction) {
        return { error: `Unknown skill: ${skillName}` };
    }

    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) {
        return { error: 'Game data not loaded' };
    }

    // Get player's skill level - a caller (Simulator/Optimizer) may pass an explicit simulated
    // level so equipment ranking and tea optimization always score the same one scenario,
    // instead of this silently re-reading the character's real current level.
    let playerLevel;
    if (playerLevelOverride != null) {
        playerLevel = playerLevelOverride;
    } else {
        const skills = dataManager.getSkills();
        const skillHrid = `/skills/${normalizedSkill}`;
        playerLevel = 1;
        for (const skill of skills || []) {
            if (skill.skillHrid === skillHrid) {
                playerLevel = skill.level;
                break;
            }
        }
    }

    // Get drink concentration
    const equipment = equipmentOverride ?? dataManager.getEquipment();
    const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);

    // Get relevant teas and generate combinations
    const relevantTeas = getRelevantTeas(normalizedSkill, goal);
    const combinations = generateCombinations(relevantTeas, constraints);

    // Get actions for this skill (available and excluded)
    const actionData = getActionsForSkill(normalizedSkill, playerLevel, selectedActionHrids);
    let actions = actionData.available;
    let excludedActions = actionData.excluded;

    // Filter to specific location if provided (using game data category)
    if (locationName && gameData.actionCategoryDetailMap) {
        // Find the category HRID that matches this location name AND skill
        // Multiple skills can have categories with the same name (e.g., "Material" exists for both Tailoring and Cheesesmithing)
        // So we need to match the skill-specific category path
        let targetCategoryHrid = null;
        const skillPrefix = `/action_categories/${normalizedSkill}/`;

        for (const [categoryHrid, categoryDetail] of Object.entries(gameData.actionCategoryDetailMap)) {
            // Match both the category name AND ensure it's for the correct skill.
            // Double-match against the English data name and the game-localized name,
            // since the location tab text comes from the game DOM (localized in zh).
            const translatedName = translateGameName('actionCategoryNames', categoryHrid, categoryDetail.name);
            if (
                (categoryDetail.name === locationName || translatedName === locationName) &&
                categoryHrid.startsWith(skillPrefix)
            ) {
                targetCategoryHrid = categoryHrid;
                break;
            }
        }

        // Filter actions to only those in this category
        if (targetCategoryHrid) {
            // Filter available actions
            actions = actions.filter((action) => action.category === targetCategoryHrid);

            // Also filter excluded actions to same category (so we only show relevant excluded items)
            excludedActions = excludedActions.filter((item) => item.action.category === targetCategoryHrid);
        }
    }

    // Optionally narrow to a single action by name
    if (actionNameFilter) {
        actions = actions.filter((a) => a.name === actionNameFilter);
        excludedActions = excludedActions.filter((item) => item.action.name === actionNameFilter);
    }

    // Check if there are no available actions (even if there are excluded ones)
    if (actions.length === 0) {
        const locationSuffix = locationName ? ` at ${locationName}` : '';
        if (excludedActions.length > 0) {
            const lowestLevel = Math.min(...excludedActions.map((item) => item.requiredLevel));
            return {
                error: `No actions available for ${skillName}${locationSuffix} at level ${playerLevel}. All actions require level ${lowestLevel}+.`,
            };
        } else {
            return { error: `No actions available for ${skillName}${locationSuffix} at level ${playerLevel}` };
        }
    }

    // Get other efficiency sources
    const actionType = SKILL_TO_ACTION_TYPE[normalizedSkill];
    const otherEfficiency = buildNonTeaEfficiencySources(actionType, isProduction);

    // Score each combination
    const results = [];

    // Create context for calculations
    const calcContext = {
        equipment,
        itemDetailMap: gameData.itemDetailMap,
    };

    for (const combo of combinations) {
        const buffs = parseTeaBuffs(combo, gameData.itemDetailMap, drinkConcentration);

        // FAIL A / OPT-22/23: an explicitly selected action that's locked at base level stays in
        // `actions` (see getActionsForSkill) so its exact identity survives in the fixed cohort,
        // but a combo that doesn't actually unlock it can't legitimately run this scenario at all
        // - exclude the whole combo rather than silently scoring around the locked action (which
        // would either shrink the fixed cohort or credit an action that can't be performed).
        const comboSkillLevelBonus = buffs.skillLevels[normalizedSkill] || 0;
        if (actions.some((action) => !isActionExecutable(action, playerLevel, comboSkillLevelBonus))) continue;

        // Calculate tea cost per hour for this combo
        const teaCostPerHour = calculateTeaCostPerHour(combo, drinkConcentration);

        let totalScore = 0;
        let profitableCount = 0;
        // Tea cost only affects the Gold metric; a missing/outlier tea price is irrelevant to XP/hr.
        let hasMissingPrice = goal === 'gold' && teaCostPerHour.hasMissingPrice;
        let hasOutlierPrice = goal === 'gold' && teaCostPerHour.hasOutlierPrice;
        const actionScores = [];

        // Alchemy mode: score the specific item, not all actions
        if (alchemyContext) {
            const actionName = `${alchemyContext.actionType}: ${alchemyContext.itemName || alchemyContext.itemHrid}`;
            let score;
            if (goal === 'xp') {
                score = calculateAlchemyXpPerHour(alchemyContext, buffs, playerLevel, otherEfficiency, calcContext);
            } else {
                // Tea cost for this combo is already charged internally (calculateAlchemyGoldPerHour
                // now passes the combo's own real drinks through, so the underlying calculator
                // both credits its efficiency/wisdom contribution AND charges its real cost) -
                // teaCostPerHour here must NOT also be subtracted, or this combo's tea cost would
                // be double-counted.
                const goldResult = calculateAlchemyGoldPerHour(alchemyContext, buffs, calcContext, combo);
                score = goldResult.profitPerHour;
                if (goldResult.hasMissingPrice) hasMissingPrice = true;
                if (goldResult.isOutlier) hasOutlierPrice = true;
            }
            totalScore += score;
            if (score > 0) profitableCount++;
            actionScores.push({ action: actionName, score });
        } else {
            for (const action of actions) {
                let score;
                if (goal === 'xp') {
                    score = calculateXpPerHour(action, buffs, playerLevel, otherEfficiency, calcContext);
                } else if (isGathering) {
                    const goldResult = calculateGatheringGoldPerHour(
                        action,
                        buffs,
                        playerLevel,
                        otherEfficiency,
                        gameData,
                        calcContext
                    );
                    score = goldResult.profitPerHour - teaCostPerHour.total;
                    if (goldResult.hasMissingPrice) hasMissingPrice = true;
                    if (goldResult.isOutlier) hasOutlierPrice = true;
                } else {
                    const goldResult = calculateProductionGoldPerHour(
                        action,
                        buffs,
                        playerLevel,
                        otherEfficiency,
                        gameData,
                        calcContext
                    );
                    score = goldResult.profitPerHour - teaCostPerHour.total;
                    if (goldResult.hasMissingPrice) hasMissingPrice = true;
                    if (goldResult.isOutlier) hasOutlierPrice = true;
                }

                // Fixed cohort: every selected action contributes its signed score, whether
                // profitable or not, so the denominator never changes because an action loses.
                totalScore += score;
                if (score > 0) profitableCount++;
                actionScores.push({ action: action.name, score });
            }
        }

        // The divisor is the fixed selected-action cohort size, never a filtered subset.
        const avgDivisor = alchemyContext ? 1 : actions.length;

        results.push({
            teas: combo,
            totalScore,
            avgScore: totalScore / avgDivisor,
            actionScores,
            buffs,
            teaCostPerHour,
            profitableCount, // Diagnostic only: how many actions are individually profitable
            hasMissingPrice,
            hasOutlierPrice,
        });
    }

    // Rank by the displayed objective (avgScore) - with a fixed denominator this agrees with
    // totalScore ordering, but avgScore is the metric actually shown to the user.
    results.sort((a, b) => b.avgScore - a.avgScore);

    // An incomplete Gold candidate (a required price unresolved) must never win an exact ranking
    // over a complete one, even if its computed score looks higher. Promote the best complete
    // candidate instead; only fall through to an incomplete top result when every candidate for
    // this goal is incomplete, in which case there is no complete answer to prefer.
    if (goal === 'gold') {
        const completeIndex = results.findIndex((r) => !r.hasMissingPrice);
        if (completeIndex > 0) {
            const [best] = results.splice(completeIndex, 1);
            results.unshift(best);
        }
    }

    // Get tea names for display
    const getTeaName = (hrid) => gameData.itemDetailMap[hrid]?.name || hrid;

    // Format excluded actions for display
    const excludedForDisplay = excludedActions
        .map((item) => ({
            action: item.action.name,
            reason: item.reason,
            requiredLevel: item.requiredLevel,
        }))
        .sort((a, b) => a.requiredLevel - b.requiredLevel);

    // Handle case where no actions are available (all excluded by level)
    if (results.length === 0 || !results[0]) {
        return {
            optimal: null,
            isConsistent: false,
            skill: skillName,
            goal,
            playerLevel,
            drinkConcentration,
            otherEfficiency,
            actionsEvaluated: 0,
            profitableActionsCount: 0,
            combinationsEvaluated: combinations.length,
            allResults: [],
            excludedActions: excludedForDisplay,
            teaCostPerHour: { total: 0, breakdown: [] },
        };
    }

    // Check if top result is consistent across all actions
    const topResult = results[0];
    const isConsistent = topResult.actionScores.every((as, _i, _arr) => {
        return as.score > 0;
    });

    return {
        optimal: {
            teas: topResult.teas.map((hrid) => ({
                hrid,
                name: getTeaName(hrid),
            })),
            totalScore: topResult.totalScore,
            avgScore: topResult.avgScore,
            actionScores: topResult.actionScores,
            buffs: topResult.buffs, // Include for UI debugging
            profitableCount: topResult.profitableCount, // How many actions are profitable
            hasMissingPrice: topResult.hasMissingPrice, // True: a required price is unresolved,
            // this Gold result is incomplete and must not be presented as an exact ranking.
            hasOutlierPrice: topResult.hasOutlierPrice,
        },
        isConsistent,
        skill: skillName,
        goal,
        playerLevel,
        drinkConcentration,
        otherEfficiency,
        actionsEvaluated: alchemyContext ? 1 : actions.length,
        profitableActionsCount: topResult.profitableCount, // For display in stats
        combinationsEvaluated: combinations.length,
        allResults: results.slice(0, 5).map((r) => ({
            teas: r.teas.map(getTeaName),
            avgScore: r.avgScore,
            teaCostPerHour: r.teaCostPerHour,
            hasMissingPrice: r.hasMissingPrice,
            hasOutlierPrice: r.hasOutlierPrice,
        })),
        excludedActions: excludedForDisplay, // Actions excluded due to level
        // Include top result's tea cost for debug
        teaCostPerHour: topResult.teaCostPerHour,
    };
}

/**
 * Find the highest-level item at or below the player's alchemy level for use as a scoring reference.
 * Falls back to the lowest available alchemy item if none are at/below the player's level.
 * @param {number} playerLevel
 * @param {Object} itemDetailMap
 * @returns {string|null}
 */
function getRepresentativeAlchemyItemHrid(playerLevel, itemDetailMap) {
    let bestHrid = null;
    let bestLevel = 0;
    let fallbackHrid = null;
    let fallbackLevel = Infinity;
    for (const [hrid, detail] of Object.entries(itemDetailMap)) {
        if (!detail.alchemyDetail || !detail.itemLevel) continue;
        if (detail.itemLevel <= playerLevel) {
            if (detail.itemLevel > bestLevel) {
                bestLevel = detail.itemLevel;
                bestHrid = hrid;
            }
        } else if (detail.itemLevel < fallbackLevel) {
            fallbackLevel = detail.itemLevel;
            fallbackHrid = hrid;
        }
    }
    return bestHrid ?? fallbackHrid;
}

/**
 * Score a hypothetical equipment setup (optionally with a specific tea combination) for a skill
 * and goal. Used both to rank equipment candidates independently (teaHrids=[], the default) and
 * to score a full Compare loadout baseline/candidate together with its own drinks.
 * @param {string} skillName
 * @param {string} goal - 'xp' or 'gold'
 * @param {Map} equipment - Map<itemLocationHrid, { itemHrid, enhancementLevel }>
 * @param {number} playerLevel
 * @param {Set<string>|null} [selectedActionHrids]
 * @param {string[]} [teaHrids] - Tea item HRIDs to score alongside the equipment (default: none)
 * @param {{actionType: string, itemHrid: string, enhancementLevel: number}|null} [alchemyContext] -
 *   For Alchemy only: which real item/action-type to score Gold against (see
 *   resolveActiveAlchemyItemContext). Without it, Gold ranking fails closed to 0 (no item to price)
 *   and XP falls back to a representative-item estimate, same as before this param existed.
 * @param {{hrid: string, level: number}|null} [houseRoomLevelOverride] - Hypothetical level for
 *   one specific house room (Skilling Optimizer house-room upgrade candidate scoring), applied on
 *   top of the character's real current levels for every other room - never mutates real state.
 * @returns {{score: number, hasMissingPrice: boolean}} Average XP/hr or Gold/hr across the
 *   selected action cohort, plus whether a required Gold price was unresolved (always false for
 *   'xp' goal, which never touches market prices)
 */
export function scoreEquipmentSetup(
    skillName,
    goal,
    equipment,
    playerLevel,
    selectedActionHrids = null,
    teaHrids = [],
    alchemyContext = null,
    houseRoomLevelOverride = null
) {
    const normalizedSkill = skillName.toLowerCase();
    const isGathering = GATHERING_SKILLS.includes(normalizedSkill);
    const isProduction = PRODUCTION_SKILLS.includes(normalizedSkill);

    if (!isGathering && !isProduction) return { score: 0, hasMissingPrice: false, isOutlier: false };

    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return { score: 0, hasMissingPrice: false, isOutlier: false };

    const actionType = SKILL_TO_ACTION_TYPE[normalizedSkill];
    if (!actionType) return { score: 0, hasMissingPrice: false, isOutlier: false };

    const otherEfficiency = buildNonTeaEfficiencySources(actionType, isProduction, houseRoomLevelOverride);

    // Add equipment gathering quantity bonus — not captured by the standard speed/efficiency parsers
    if (isGathering) {
        const equipGathering = parseGatheringQuantityBonus(equipment, gameData.itemDetailMap);
        if (equipGathering > 0) otherEfficiency.gathering = (otherEfficiency.gathering || 0) + equipGathering;
    }

    const { available: actions } = getActionsForSkill(normalizedSkill, playerLevel, selectedActionHrids);
    if (!actions.length) return { score: 0, hasMissingPrice: false, isOutlier: false };

    const filteredTeas = (teaHrids || []).filter(Boolean);
    const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);
    const buffs = filteredTeas.length
        ? parseTeaBuffs(filteredTeas, gameData.itemDetailMap, drinkConcentration)
        : {
              efficiency: 0,
              wisdom: 0,
              gathering: 0,
              processing: 0,
              artisan: 0,
              gourmet: 0,
              actionLevel: 0,
              alchemySuccess: 0,
              skillLevels: {},
          };
    const teaCostData = filteredTeas.length ? calculateTeaCostPerHour(filteredTeas, drinkConcentration) : null;
    const teaCostPerHour = teaCostData?.total || 0;

    const calcContext = { equipment, itemDetailMap: gameData.itemDetailMap };

    // Alchemy XP is derived from item level, not from action data — standard calculateXpPerHour
    // always returns 0 for alchemy. Alchemy Gold needs a real item+action-type to price against
    // (Coinify/Decompose/Transmute economics are entirely item-specific) - with a resolved
    // alchemyContext (the player's active/queued action, or a manual override), score both goals
    // against it directly. Without one, XP falls back to a representative-item estimate and Gold
    // fails closed to 0 rather than mistakenly returning an XP value for a Gold request.
    if (normalizedSkill === 'alchemy') {
        if (!alchemyContext) {
            if (goal === 'gold') return { score: 0, hasMissingPrice: false, isOutlier: false };
            const repItemHrid = getRepresentativeAlchemyItemHrid(playerLevel, gameData.itemDetailMap);
            if (!repItemHrid) return { score: 0, hasMissingPrice: false, isOutlier: false };
            return {
                score: calculateAlchemyXpPerHour(
                    { actionType: 'decompose', itemHrid: repItemHrid },
                    buffs,
                    playerLevel,
                    otherEfficiency,
                    calcContext
                ),
                hasMissingPrice: false,
                isOutlier: false,
            };
        }

        if (goal === 'xp') {
            return {
                score: calculateAlchemyXpPerHour(alchemyContext, buffs, playerLevel, otherEfficiency, calcContext),
                hasMissingPrice: false,
                isOutlier: false,
            };
        }

        // Tea cost for this combo is already charged internally (calculateAlchemyGoldPerHour
        // passes the combo's own real drinks through, so the underlying calculator both credits
        // its efficiency/wisdom contribution AND charges its real cost) - teaCostPerHour here
        // must NOT also be subtracted, or this combo's tea cost would be double-counted.
        const goldResult = calculateAlchemyGoldPerHour(alchemyContext, buffs, calcContext, filteredTeas);
        return {
            score: goldResult.profitPerHour,
            hasMissingPrice: goldResult.hasMissingPrice,
            isOutlier: goldResult.isOutlier,
        };
    }

    let totalScore = 0;
    let count = 0;
    let hasMissingPrice = false;
    let isOutlier = teaCostData?.hasOutlierPrice || false;
    const teaSkillLevelBonus = buffs.skillLevels[normalizedSkill] || 0;

    for (const action of actions) {
        // FAIL A: an explicitly selected action that's locked at base level stays in `actions`
        // (see getActionsForSkill). This fixed tea combination isn't being searched here, so if it
        // doesn't unlock the action, that action simply can't run under this setup - score it as 0
        // rather than crediting a reduced-but-nonzero rate for an action that couldn't execute at
        // all, while still counting it in the fixed-cohort divisor below.
        if (!isActionExecutable(action, playerLevel, teaSkillLevelBonus)) {
            count++;
            continue;
        }

        let score;
        if (goal === 'xp') {
            score = calculateXpPerHour(action, buffs, playerLevel, otherEfficiency, calcContext);
        } else if (isGathering) {
            const goldResult = calculateGatheringGoldPerHour(
                action,
                buffs,
                playerLevel,
                otherEfficiency,
                gameData,
                calcContext
            );
            score = goldResult.profitPerHour;
            if (goldResult.hasMissingPrice) hasMissingPrice = true;
            if (goldResult.isOutlier) isOutlier = true;
            if (filteredTeas.length) score -= teaCostPerHour;
        } else {
            const goldResult = calculateProductionGoldPerHour(
                action,
                buffs,
                playerLevel,
                otherEfficiency,
                gameData,
                calcContext
            );
            score = goldResult.profitPerHour;
            if (goldResult.hasMissingPrice) hasMissingPrice = true;
            if (goldResult.isOutlier) isOutlier = true;
            if (filteredTeas.length) score -= teaCostPerHour;
        }

        // Fixed cohort: every selected action contributes its signed score, whether profitable
        // or not, so the divisor never changes because an action becomes unprofitable.
        totalScore += score;
        count++;
    }

    return { score: count > 0 ? totalScore / count : 0, hasMissingPrice, isOutlier };
}

/**
 * Get buff description for a tea
 * @param {string} teaHrid - Tea item HRID
 * @returns {string} Human-readable buff description
 */
export function getTeaBuffDescription(teaHrid, drinkConcentration = 0) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return '';

    const itemDetails = gameData.itemDetailMap[teaHrid];
    if (!itemDetails?.consumableDetail?.buffs) return '';

    const dcMultiplier = 1 + drinkConcentration;
    const descriptions = [];

    for (const buff of itemDetails.consumableDetail.buffs) {
        const baseValue = buff.flatBoost || 0;
        const scaledValue = baseValue * dcMultiplier;
        const dcBonus = baseValue * drinkConcentration;

        switch (buff.typeHrid) {
            case '/buff_types/efficiency':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% eff', true));
                break;
            case '/buff_types/wisdom':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% XP', true));
                break;
            case '/buff_types/gathering':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% gathering', true));
                break;
            case '/buff_types/processing':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% processing', true));
                break;
            case '/buff_types/artisan':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% mat savings', true));
                break;
            case '/buff_types/gourmet':
                descriptions.push(formatBuffWithDC(scaledValue * 100, dcBonus * 100, '% extra output', true));
                break;
            case '/buff_types/action_level':
                descriptions.push(formatBuffWithDC(scaledValue, dcBonus, ' action lvl', false));
                break;
            default:
                if (buff.typeHrid.endsWith('_level')) {
                    const skill = buff.typeHrid.match(/\/buff_types\/(\w+)_level/)?.[1];
                    if (skill) {
                        descriptions.push(formatBuffWithDC(scaledValue, dcBonus, ` ${skill}`, false));
                    }
                }
        }
    }

    return descriptions.join(', ');
}

/**
 * Format a buff value with optional drink concentration bonus
 * @param {number} scaledValue - Total value including DC
 * @param {number} dcBonus - Just the DC bonus portion
 * @param {string} suffix - Unit suffix (e.g., '% eff', ' tailoring')
 * @param {boolean} isPercent - Whether to format as percentage
 * @returns {string} Formatted string like "+8.8 tailoring (+.8)"
 */
function formatBuffWithDC(scaledValue, dcBonus, suffix, isPercent) {
    // Format the main value
    const mainFormatted = isPercent
        ? `+${Number.isInteger(scaledValue) ? scaledValue : formatFixed(scaledValue, 1)}${suffix}`
        : `+${Number.isInteger(scaledValue) ? scaledValue : formatFixed(scaledValue, 1)}${suffix}`;

    // If no DC bonus, just return the main value
    if (dcBonus === 0) {
        return mainFormatted;
    }

    // Format the DC bonus (with % suffix if percentage)
    const dcFormatted = isPercent
        ? `(+${dcBonus < 1 ? formatFixed(dcBonus, 1) : dcBonus.toFixed(0)}%)`
        : `(+${dcBonus < 1 ? formatFixed(dcBonus, 1) : dcBonus.toFixed(0)})`;

    return `${mainFormatted} ${dcFormatted}`;
}

/**
 * Calculate XP/hr and Gold/hr for a specific equipment and tea setup.
 * Unlike scoreEquipmentSetup (which uses empty teas for equipment comparison),
 * this evaluates a real configured setup and returns both metrics.
 * @param {string} skillName
 * @param {Map} equipment - Map<itemLocationHrid, { itemHrid, enhancementLevel }>
 * @param {string[]} teaHrids - Tea item HRIDs (null/empty entries are filtered)
 * @param {number} playerLevel
 * @param {Set<string>|null} selectedActionHrids
 * @returns {{ xpPerHour: number, goldPerHour: number, teaCostPerHour: number, hasMissingPrice: boolean, isOutlier: boolean }}
 */
export function calculateSkillPerformance(skillName, equipment, teaHrids, playerLevel, selectedActionHrids = null) {
    const normalizedSkill = skillName.toLowerCase();
    const isGathering = GATHERING_SKILLS.includes(normalizedSkill);
    const isProduction = PRODUCTION_SKILLS.includes(normalizedSkill);

    const empty = { xpPerHour: 0, goldPerHour: 0, teaCostPerHour: 0, hasMissingPrice: false, isOutlier: false };
    if (!isGathering && !isProduction) return empty;
    if (selectedActionHrids !== null && selectedActionHrids.size === 0) return empty;

    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return empty;

    const actionType = SKILL_TO_ACTION_TYPE[normalizedSkill];
    if (!actionType) return empty;

    const { available: actions } = getActionsForSkill(normalizedSkill, playerLevel, selectedActionHrids);
    if (!actions.length) return empty;

    const filteredTeas = (teaHrids || []).filter(Boolean);
    const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);
    const buffs = parseTeaBuffs(filteredTeas, gameData.itemDetailMap, drinkConcentration);

    const otherEfficiency = buildNonTeaEfficiencySources(actionType, isProduction);
    if (isGathering) {
        const equipGathering = parseGatheringQuantityBonus(equipment, gameData.itemDetailMap);
        if (equipGathering > 0) otherEfficiency.gathering = (otherEfficiency.gathering || 0) + equipGathering;
    }

    const teaCost = calculateTeaCostPerHour(filteredTeas, drinkConcentration);
    const calcContext = { equipment, itemDetailMap: gameData.itemDetailMap };

    let totalXp = 0;
    let totalGold = 0;
    let hasMissingPrice = teaCost.hasMissingPrice;
    let isOutlier = teaCost.hasOutlierPrice;
    const teaSkillLevelBonus = buffs.skillLevels[normalizedSkill] || 0;

    for (const action of actions) {
        // FAIL A: this fixed drink selection isn't a search - if it doesn't unlock an explicitly
        // selected but base-locked action, that action can't run at all under this setup. Credit
        // it as 0 rather than a reduced-but-nonzero rate, but keep it in the fixed-cohort divisor.
        if (!isActionExecutable(action, playerLevel, teaSkillLevelBonus)) continue;

        totalXp += calculateXpPerHour(action, buffs, playerLevel, otherEfficiency, calcContext);

        const goldResult = isGathering
            ? calculateGatheringGoldPerHour(action, buffs, playerLevel, otherEfficiency, gameData, calcContext)
            : calculateProductionGoldPerHour(action, buffs, playerLevel, otherEfficiency, gameData, calcContext);
        if (goldResult.hasMissingPrice) hasMissingPrice = true;
        if (goldResult.isOutlier) isOutlier = true;
        // Fixed cohort: every selected action contributes its signed Gold/hr, whether profitable
        // or not, so the average is never inflated by silently dropping a losing action.
        totalGold += goldResult.profitPerHour - teaCost.total;
    }

    return {
        xpPerHour: totalXp / actions.length,
        goldPerHour: totalGold / actions.length,
        teaCostPerHour: teaCost.total,
        hasMissingPrice,
        isOutlier,
    };
}

export default {
    findOptimalTeas,
    getRelevantTeas,
    getTeaBuffDescription,
    scoreEquipmentSetup,
    getSkillActionsForDisplay,
    calculateSkillPerformance,
    resolveActiveAlchemyItemContext,
};
