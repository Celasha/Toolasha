/**
 * Alchemy Profit Calculator Module
 * Calculates profit for alchemy actions (Coinify, Decompose, Transmute) from game JSON data
 *
 * Success Rates (Base, Unmodified):
 * - Coinify: 70% (0.7)
 * - Decompose: 60% (0.6)
 * - Transmute: Varies by item (from item.alchemyDetail.transmuteSuccessRate)
 *
 * Success Rate Modifiers:
 * - Tea: Catalytic Tea provides /buff_types/alchemy_success (5% ratio boost, scales with Drink Concentration)
 * - Catalyst (type-specific): +15% multiplicative, consumed once per successful action
 * - Catalyst (prime): +25% multiplicative, consumed once per successful action
 * - Transmute under-level penalty: perLevel = 0.9 / itemLevel, applied when alchemyLevel < itemLevel
 * - Formula (coinify/decompose): finalRate = min(1, baseRate × (1 + catalystBonus + teaBonus))
 * - Formula (transmute): finalRate = min(1, baseRate × (1 + catalyst + perLevel × (alchemyLvl - itemLvl) + tea))
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { getDrinkConcentration } from '../../utils/tea-parser.js';
import { getItemPrice, getItemPriceOutlierInfo, getItemPrices } from '../../utils/market-data.js';
import { isUntradableCape } from '../../utils/untradable-cape.js';
import { getUntradableCapeValue } from '../enhancement/untradable-cape-value.js';
import { SECONDS_PER_HOUR, MARKET_TAX, COWBELL_BAG_HRID, COWBELL_BAG_TAX } from '../../utils/profit-constants.js';
import { getAlchemySuccessBonus } from '../../utils/buff-parser.js';
import {
    parseEquipmentSpeedBonuses,
    debugEquipmentSpeedBonuses,
    parseEssenceFindBonus,
    parseRareFindBonus,
} from '../../utils/equipment-parser.js';
import { calculateActionStats } from '../../utils/action-calculator.js';
import { calculateHouseRareFind } from '../../utils/house-efficiency.js';
import expectedValueCalculator from './expected-value-calculator.js';
import {
    calculateActionsPerHour,
    calculatePriceAfterTax,
    calculateProfitPerDay,
    calculateTeaCostsPerHour,
} from '../../utils/profit-helpers.js';

// Base success rates for alchemy actions
const BASE_SUCCESS_RATES = {
    COINIFY: 0.7, // 70%
    DECOMPOSE: 0.6, // 60%
    // TRANSMUTE: varies by item (from alchemyDetail.transmuteSuccessRate)
};

// Catalyst item HRIDs — type-specific catalysts and the universal prime catalyst
const CATALYST_HRIDS = {
    coinify: '/items/catalyst_of_coinification',
    decompose: '/items/catalyst_of_decomposition',
    transmute: '/items/catalyst_of_transmutation',
    prime: '/items/prime_catalyst',
};

// Multiplicative success rate bonuses for catalysts (hardcoded — not in game data structures)
const CATALYST_BONUSES = {
    typeSpecific: 0.15, // 15% multiplicative
    prime: 0.25, // 25% multiplicative
};

/**
 * @param {Object} itemDetails - Item details from dataManager
 * @param {'decompose'|'transmute'} alchemyType - Which alchemy action
 * @returns {number} Gold cost per alchemy action (includes bulkMultiplier)
 */
function calculateAlchemyCoinCost(itemDetails, alchemyType) {
    const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;
    if (alchemyType === 'transmute') {
        const sellPrice = itemDetails.sellPrice || 0;
        return Math.max(50, Math.floor(sellPrice / 5)) * bulkMultiplier;
    }
    // Decompose / Unrefine
    const level = itemDetails.itemLevel || 1;
    return (10 + level) * 5 * bulkMultiplier;
}

/**
 * Calculate alchemy-specific bonus drops (essences + rares) from item level.
 * Alchemy actions don't have essenceDropTable/rareDropTable in game data,
 * so we compute them from the item's level using reverse-engineered formulas.
 *
 * Essence: baseRate = (100 + itemLevel) / 1800
 * Rare (Small, level 1-34):  baseRate = (100 + itemLevel) / 144000
 * Rare (Medium, level 35-69): baseRate = (65 + itemLevel) / 216000
 * Rare (Large, level 70+):    baseRate = (30 + itemLevel) / 288000
 *
 * @param {number} itemLevel - The item's level (from itemDetails.itemLevel)
 * @param {number} actionsPerHour - Actions per hour (with efficiency)
 * @param {Map} equipment - Character equipment map
 * @param {Object} itemDetailMap - Item details map
 * @returns {Object} Bonus drop data with drops array and breakdowns
 */
function calculateAlchemyBonusDrops(itemLevel, actionsPerHour, equipment, itemDetailMap) {
    const essenceFindBonus = parseEssenceFindBonus(equipment, itemDetailMap);

    const equipmentRareFindBonus = parseRareFindBonus(equipment, '/action_types/alchemy', itemDetailMap);
    const houseRareFindBonus = calculateHouseRareFind();
    const achievementRareFindBonus =
        dataManager.getAchievementBuffFlatBoost('/action_types/alchemy', '/buff_types/rare_find') * 100;
    const personalRareFindBonus =
        dataManager.getPersonalBuffFlatBoost('/action_types/alchemy', '/buff_types/rare_find') * 100;

    const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.['/action_types/alchemy'] || [];
    const guildRareFindBonus =
        guildBuffs.reduce(
            (sum, b) => (b.typeHrid === '/buff_types/rare_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
            0
        ) * 100;
    const guildEssenceFindBonus =
        guildBuffs.reduce(
            (sum, b) =>
                b.typeHrid === '/buff_types/essence_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum,
            0
        ) * 100;

    const totalEssenceFindBonus = essenceFindBonus + guildEssenceFindBonus;
    const rareFindBonus =
        equipmentRareFindBonus +
        houseRareFindBonus +
        achievementRareFindBonus +
        personalRareFindBonus +
        guildRareFindBonus;

    const bonusDrops = [];
    let totalBonusRevenue = 0;

    // Essence drop: Alchemy Essence
    const baseEssenceRate = (100 + itemLevel) / 1800;
    const finalEssenceRate = baseEssenceRate * (1 + totalEssenceFindBonus / 100);
    const essenceDropsPerHour = actionsPerHour * finalEssenceRate;

    let essencePrice = 0;
    let essencePriceOutlier = false;
    const essenceItemDetails = itemDetailMap['/items/alchemy_essence'];
    if (essenceItemDetails?.isOpenable) {
        essencePrice = expectedValueCalculator.getCachedValue('/items/alchemy_essence') || 0;
    } else {
        const priceInfo = getItemPriceOutlierInfo('/items/alchemy_essence', { context: 'profit', side: 'sell' });
        essencePrice = priceInfo.value ?? 0;
        essencePriceOutlier = priceInfo.isOutlier;
    }

    const essenceRevenuePerHour = essenceDropsPerHour * essencePrice;
    bonusDrops.push({
        itemHrid: '/items/alchemy_essence',
        count: 1,
        dropRate: finalEssenceRate,
        effectiveDropRate: finalEssenceRate,
        price: essencePrice,
        isOutlier: essencePriceOutlier,
        isEssence: true,
        isRare: false,
        revenuePerAttempt: finalEssenceRate * essencePrice,
        revenuePerHour: essenceRevenuePerHour,
        dropsPerHour: essenceDropsPerHour,
    });
    totalBonusRevenue += essenceRevenuePerHour;

    // Rare drop: Artisan's Crate (size depends on item level)
    let baseRareRate;
    let crateHrid;
    if (itemLevel < 35) {
        baseRareRate = (100 + itemLevel) / 144000;
        crateHrid = '/items/small_artisans_crate';
    } else if (itemLevel < 70) {
        baseRareRate = (65 + itemLevel) / 216000;
        crateHrid = '/items/medium_artisans_crate';
    } else {
        baseRareRate = (30 + itemLevel) / 288000;
        crateHrid = '/items/large_artisans_crate';
    }

    const finalRareRate = baseRareRate * (1 + rareFindBonus / 100);
    const rareDropsPerHour = actionsPerHour * finalRareRate;

    let cratePrice = 0;
    let cratePriceOutlier = false;
    const crateItemDetails = itemDetailMap[crateHrid];
    if (crateItemDetails?.isOpenable) {
        // Try cached EV first, then compute on-demand if cache is empty
        cratePrice =
            expectedValueCalculator.getCachedValue(crateHrid) ||
            expectedValueCalculator.calculateSingleContainer(crateHrid) ||
            0;
    } else {
        const priceInfo = getItemPriceOutlierInfo(crateHrid, { context: 'profit', side: 'sell' });
        cratePrice = priceInfo.value ?? 0;
        cratePriceOutlier = priceInfo.isOutlier;
    }

    const rareRevenuePerHour = rareDropsPerHour * cratePrice;
    bonusDrops.push({
        itemHrid: crateHrid,
        count: 1,
        dropRate: finalRareRate,
        effectiveDropRate: finalRareRate,
        price: cratePrice,
        isOutlier: cratePriceOutlier,
        isEssence: false,
        isRare: true,
        revenuePerAttempt: finalRareRate * cratePrice,
        revenuePerHour: rareRevenuePerHour,
        dropsPerHour: rareDropsPerHour,
    });
    totalBonusRevenue += rareRevenuePerHour;

    return {
        bonusDrops,
        totalBonusRevenue,
        essenceFindBonus: totalEssenceFindBonus,
        rareFindBonus,
        rareFindBreakdown: {
            equipment: equipmentRareFindBonus,
            house: houseRareFindBonus,
            achievement: achievementRareFindBonus,
            personal: personalRareFindBonus,
            guild: guildRareFindBonus,
            total: rareFindBonus,
        },
        essenceFindBreakdown: {
            equipment: essenceFindBonus,
            guild: guildEssenceFindBonus,
            total: totalEssenceFindBonus,
        },
    };
}

/**
 * Price info for an alchemy input or output. Untradable capes have no market, so they fall back
 * to the cape setting (and are flagged so the sell side skips market tax: they can't be sold).
 * @param {string} itemHrid
 * @param {Object} options - getItemPriceOutlierInfo options
 * @returns {{value: number|null, isOutlier: boolean, assumedUntradeable?: boolean}}
 */
function getAlchemyPriceInfo(itemHrid, options) {
    const info = getItemPriceOutlierInfo(itemHrid, options);
    if (info.value !== null || !isUntradableCape(itemHrid)) {
        return info;
    }
    return {
        ...info,
        value: getUntradableCapeValue(itemHrid, options?.enhancementLevel || 0),
        isOutlier: false,
        assumedUntradeable: true,
    };
}

/**
 * Value of a sold output after market tax. Assumed (untradable) values are never taxed, and
 * nothing is when producing for personal use (profitCalc_excludeSellTax).
 * @param {number} price
 * @param {{assumedUntradeable?: boolean}} [priceInfo]
 * @returns {number}
 */
function afterSellTax(price, priceInfo = {}) {
    if (priceInfo.assumedUntradeable || config.getSetting('profitCalc_excludeSellTax')) return price;
    return calculatePriceAfterTax(price);
}

class AlchemyProfitCalculator {
    constructor() {
        // Cache for item detail map
        this._itemDetailMap = null;
    }

    /**
     * Get item detail map (lazy-loaded and cached)
     * @returns {Object} Item details map from init_client_data
     */
    getItemDetailMap() {
        if (!this._itemDetailMap) {
            const initData = dataManager.getInitClientData();
            this._itemDetailMap = initData?.itemDetailMap || {};
        }
        return this._itemDetailMap;
    }

    /**
     * Calculate success rate with detailed breakdown
     * @param {number} baseRate - Base success rate (0-1)
     * @param {number} catalystBonus - Catalyst multiplicative bonus (0, 0.15, or 0.25)
     * @param {number|null} teaBonusOverride - If provided, use this instead of reading live buffs
     * @param {number} levelPenalty - Under-level penalty term (negative when below item level, 0 otherwise)
     * @returns {Object} Success rate breakdown { total, base, tea, catalyst, levelPenalty }
     */
    calculateSuccessRateBreakdown(baseRate, catalystBonus = 0, teaBonusOverride = null, levelPenalty = 0) {
        try {
            const teaBonus = teaBonusOverride !== null ? teaBonusOverride : getAlchemySuccessBonus();

            // Calculate final success rate:
            // base × (1 + catalyst + levelPenalty + tea)
            // levelPenalty is 0 when at or above item level
            const total = Math.min(1.0, baseRate * (1 + catalystBonus + levelPenalty + teaBonus));

            return {
                total: Math.max(0, total),
                base: baseRate,
                tea: teaBonus,
                catalyst: catalystBonus,
                levelPenalty,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate success rate breakdown:', error);
            return {
                total: baseRate,
                base: baseRate,
                tea: 0,
                catalyst: 0,
            };
        }
    }

    /**
     * Find the best catalyst+tea combination for an alchemy action.
     * Evaluates 6 combinations (no/type/prime catalyst × no/live tea) and returns
     * the combo that yields the highest profitPerHour.
     *
     * @param {Object} params
     * @param {string} params.actionType - 'coinify' | 'decompose' | 'transmute'
     * @param {number} params.baseSuccessRate - Base success rate before modifiers
     * @param {number} params.actionsPerHour - Actions per hour (with efficiency)
     * @param {number} params.efficiencyDecimal - Efficiency as decimal
     * @param {number} params.actionTime - Action time in seconds
     * @param {number} params.alchemyBonusRevenue - Bonus revenue per hour (essences + rares)
     * @param {Function} params.computeNetProfit - fn(successRate) => netProfitPerAttempt
     * @param {Function} params.computeTeaCost - fn(teaBonus) => totalTeaCostPerHour
     * @param {number} [params.levelPenalty=0] - Under-level penalty for transmute
     * @returns {Object} { catalystBonus, catalystHrid, catalystPrice, teaBonus, teaCostPerHour, successRateBreakdown }
     */
    _bestCatalystCombo({
        actionType,
        baseSuccessRate,
        actionsPerHour,
        efficiencyDecimal,
        actionTime,
        alchemyBonusRevenue,
        computeNetProfit,
        computeTeaCost,
        levelPenalty = 0,
        teaBonusOverride = null,
    }) {
        const liveTeaBonus = teaBonusOverride !== null ? teaBonusOverride : getAlchemySuccessBonus();
        const typeSpecificHrid = CATALYST_HRIDS[actionType];
        const primeCatalystHrid = CATALYST_HRIDS.prime;
        const typeSpecificPriceInfo = getItemPriceOutlierInfo(typeSpecificHrid, { context: 'profit', side: 'buy' });
        const primeCatalystPriceInfo = getItemPriceOutlierInfo(primeCatalystHrid, { context: 'profit', side: 'buy' });
        const typeSpecificPrice = typeSpecificPriceInfo.value ?? 0;
        const primeCatalystPrice = primeCatalystPriceInfo.value ?? 0;

        const combinations = [
            {
                catalystBonus: 0,
                catalystHrid: null,
                catalystPrice: 0,
                catalystPriceOutlier: false,
                teaBonus: liveTeaBonus,
            },
            { catalystBonus: 0, catalystHrid: null, catalystPrice: 0, catalystPriceOutlier: false, teaBonus: 0 },
            {
                catalystBonus: CATALYST_BONUSES.typeSpecific,
                catalystHrid: typeSpecificHrid,
                catalystPrice: typeSpecificPrice,
                catalystPriceOutlier: typeSpecificPriceInfo.isOutlier,
                teaBonus: liveTeaBonus,
            },
            {
                catalystBonus: CATALYST_BONUSES.typeSpecific,
                catalystHrid: typeSpecificHrid,
                catalystPrice: typeSpecificPrice,
                catalystPriceOutlier: typeSpecificPriceInfo.isOutlier,
                teaBonus: 0,
            },
            {
                catalystBonus: CATALYST_BONUSES.prime,
                catalystHrid: primeCatalystHrid,
                catalystPrice: primeCatalystPrice,
                catalystPriceOutlier: primeCatalystPriceInfo.isOutlier,
                teaBonus: liveTeaBonus,
            },
            {
                catalystBonus: CATALYST_BONUSES.prime,
                catalystHrid: primeCatalystHrid,
                catalystPrice: primeCatalystPrice,
                catalystPriceOutlier: primeCatalystPriceInfo.isOutlier,
                teaBonus: 0,
            },
        ];

        let best = null;
        let bestProfitPerHour = -Infinity;

        for (const combo of combinations) {
            const successRateBreakdown = this.calculateSuccessRateBreakdown(
                baseSuccessRate,
                combo.catalystBonus,
                combo.teaBonus,
                levelPenalty
            );
            const successRate = successRateBreakdown.total;

            // Catalyst cost: consumed once per successful action
            const catalystCostPerAttempt = combo.catalystPrice * successRate;
            const catalystCostPerHour = catalystCostPerAttempt * actionsPerHour;

            const netProfitPerAttempt = computeNetProfit(successRate) - catalystCostPerAttempt;
            const teaCostPerHour = combo.teaBonus > 0 ? computeTeaCost(combo.teaBonus) : 0;

            const profitPerSecond = (netProfitPerAttempt * (1 + efficiencyDecimal)) / actionTime;
            const profitPerHour = profitPerSecond * SECONDS_PER_HOUR + alchemyBonusRevenue - teaCostPerHour;

            if (profitPerHour > bestProfitPerHour) {
                bestProfitPerHour = profitPerHour;
                best = {
                    ...combo,
                    successRateBreakdown,
                    successRate,
                    catalystCostPerAttempt,
                    catalystCostPerHour,
                    teaCostPerHour,
                    netProfitPerAttempt,
                    profitPerHour,
                };
            }
        }

        return best;
    }

    /**
     * Price-independent Alchemy action metrics: action time, efficiency, action speed, and
     * success rate. Deliberately performs no market price lookups for the item being processed,
     * so callers (inline XP/hour, Action Speed & Time, Level Progress) keep working when market
     * prices are unavailable - a marketless Iron Cow character, or any item with no listed price -
     * unlike calculateCoinifyProfit/calculateDecomposeProfit/calculateTransmuteProfit, which
     * return null in that case because they also compute market-valued Profitability.
     * Uses the live-equipped catalyst/tea (via _liveSetupCombo), matching how the action panel's
     * own success rate is derived, not a profit-maximizing search.
     * @param {string} itemHrid - Item HRID being processed
     * @param {'coinify'|'decompose'|'transmute'} actionType - Alchemy action type
     * @returns {Object|null} { actionType, itemHrid, actionTime, actionsPerHour, efficiency,
     *   efficiencyBreakdown, actionSpeedBreakdown, successRate, successRateBreakdown, pricingMode }
     *   or null if the item/action data itself is unavailable or not of the given type
     */
    calculateAlchemyActionMetrics(itemHrid, actionType) {
        try {
            const gameData = dataManager.getInitClientData();
            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!gameData || !itemDetails || !itemDetails.alchemyDetail) {
                return null;
            }

            let baseSuccessRate;
            let levelPenalty = 0;
            let actionHrid;

            if (actionType === 'coinify') {
                if (itemDetails.alchemyDetail.isCoinifiable !== true) return null;
                baseSuccessRate = BASE_SUCCESS_RATES.COINIFY;
                actionHrid = '/actions/alchemy/coinify';
            } else if (actionType === 'decompose') {
                if (!itemDetails.alchemyDetail.decomposeItems) return null;
                baseSuccessRate = BASE_SUCCESS_RATES.DECOMPOSE;
                actionHrid = '/actions/alchemy/decompose';
            } else if (actionType === 'transmute') {
                if (!itemDetails.alchemyDetail.transmuteDropTable) return null;
                baseSuccessRate = itemDetails.alchemyDetail.transmuteSuccessRate || 0;
                if (baseSuccessRate === 0) return null;

                // Under-level penalty: perLevel × (alchemyLevel - itemLevel) where perLevel = 0.9 / itemLevel
                const itemLevel = itemDetails.itemLevel || 1;
                const skills = dataManager.getSkills();
                const alchemySkill = skills?.find((s) => s.skillHrid === '/skills/alchemy');
                const alchemyLevel = alchemySkill?.level || 1;
                levelPenalty = alchemyLevel < itemLevel ? (0.9 / itemLevel) * (alchemyLevel - itemLevel) : 0;
                actionHrid = '/actions/alchemy/transmute';
            } else {
                return null;
            }

            const actionDetails = gameData.actionDetailMap[actionHrid];
            if (!actionDetails) {
                return null;
            }

            const pricingMode = config.getSettingValue('profitCalc_pricingMode', 'hybrid');

            // Alchemy uses item level (not action requirement) for efficiency calculation
            const actionStats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment: dataManager.getEquipment(),
                itemDetailMap: gameData.itemDetailMap,
                includeCommunityBuff: true,
                includeBreakdown: true,
                levelRequirementOverride: itemDetails.itemLevel || 1,
            });
            const { actionTime, totalEfficiency, efficiencyBreakdown } = actionStats;

            const equipment = dataManager.getEquipment();
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, gameData.itemDetailMap);
            const allSpeedBonuses = debugEquipmentSpeedBonuses(equipment, gameData.itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter(
                (item) => item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed'
            );
            const actionSpeedBreakdown = {
                total: speedBonus,
                equipment: speedBonus,
                tea: 0, // TODO: Add tea speed bonuses when tea-parser supports it
                equipmentDetails: relevantSpeeds.map((item) => ({
                    name: item.itemName,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                    speedBonus: item.scaledBonus,
                })),
                teaDetails: [],
            };

            const efficiencyDecimal = totalEfficiency / 100;
            const actionsPerHourWithEfficiency = calculateActionsPerHour(actionTime) * (1 + efficiencyDecimal);

            const combo = this._liveSetupCombo({
                baseSuccessRate,
                actionsPerHour: actionsPerHourWithEfficiency,
                efficiencyDecimal,
                actionTime,
                alchemyBonusRevenue: 0,
                computeNetProfit: () => 0,
                computeTeaCost: () => 0,
                levelPenalty,
            });

            return {
                actionType,
                itemHrid,
                actionTime,
                actionsPerHour: actionsPerHourWithEfficiency,
                efficiency: efficiencyDecimal,
                efficiencyBreakdown,
                actionSpeedBreakdown,
                successRate: combo.successRate,
                successRateBreakdown: combo.successRateBreakdown,
                pricingMode,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate alchemy action metrics:', error);
            return null;
        }
    }

    _liveSetupCombo({
        baseSuccessRate,
        actionsPerHour,
        efficiencyDecimal,
        actionTime,
        alchemyBonusRevenue,
        computeNetProfit,
        computeTeaCost,
        levelPenalty = 0,
    }) {
        const liveTeaBonus = getAlchemySuccessBonus();

        // Read the live catalyst from the DOM slot
        const catalystUse = document.querySelector(
            '[class*="SkillActionDetail_catalystItemInputContainer"] [class*="Item_itemContainer"] svg use'
        );
        const iconName = catalystUse?.getAttribute('href')?.match(/#(.+)$/)?.[1] || null;
        const liveCatalystHrid = iconName ? `/items/${iconName}` : null;

        let catalystBonus = 0;
        let catalystHrid = null;
        let catalystPrice = 0;
        let catalystPriceOutlier = false;

        if (liveCatalystHrid === CATALYST_HRIDS.prime) {
            catalystBonus = CATALYST_BONUSES.prime;
            catalystHrid = liveCatalystHrid;
        } else if (liveCatalystHrid && Object.values(CATALYST_HRIDS).includes(liveCatalystHrid)) {
            catalystBonus = CATALYST_BONUSES.typeSpecific;
            catalystHrid = liveCatalystHrid;
        }
        if (catalystHrid) {
            const priceInfo = getItemPriceOutlierInfo(catalystHrid, { context: 'profit', side: 'buy' });
            catalystPrice = priceInfo.value ?? 0;
            catalystPriceOutlier = priceInfo.isOutlier;
        }

        const successRateBreakdown = this.calculateSuccessRateBreakdown(
            baseSuccessRate,
            catalystBonus,
            liveTeaBonus,
            levelPenalty
        );
        const successRate = successRateBreakdown.total;
        const catalystCostPerAttempt = catalystPrice * successRate;
        const catalystCostPerHour = catalystCostPerAttempt * actionsPerHour;
        const teaCostPerHour = liveTeaBonus > 0 ? computeTeaCost(liveTeaBonus) : 0;
        const netProfitPerAttempt = computeNetProfit(successRate) - catalystCostPerAttempt;
        const profitPerSecond = (netProfitPerAttempt * (1 + efficiencyDecimal)) / actionTime;
        const profitPerHour = profitPerSecond * SECONDS_PER_HOUR + alchemyBonusRevenue - teaCostPerHour;
        return {
            catalystBonus,
            catalystHrid,
            catalystPrice,
            catalystPriceOutlier,
            teaBonus: liveTeaBonus,
            successRateBreakdown,
            successRate,
            catalystCostPerAttempt,
            catalystCostPerHour,
            teaCostPerHour,
            netProfitPerAttempt,
            profitPerHour,
        };
    }

    /**
     * Compute one specific, caller-chosen catalyst combination (no live tea/profit search) —
     * for callers that need a forced "none" / type-specific / prime catalyst rather than
     * whichever combo is most profitable or whatever the live action panel has equipped.
     * Live tea bonus is still applied, matching _bestCatalystCombo's "with tea" combos.
     * @param {Object} params - Same shape as _bestCatalystCombo, plus:
     * @param {'none'|'typeSpecific'|'prime'} params.catalystChoice
     * @returns {Object} Same shape as _bestCatalystCombo/_liveSetupCombo's return value.
     */
    _forcedCatalystCombo({
        actionType,
        baseSuccessRate,
        actionsPerHour,
        efficiencyDecimal,
        actionTime,
        alchemyBonusRevenue,
        computeNetProfit,
        computeTeaCost,
        levelPenalty = 0,
        teaBonusOverride = null,
        catalystChoice = 'none',
    }) {
        const liveTeaBonus = teaBonusOverride !== null ? teaBonusOverride : getAlchemySuccessBonus();

        let catalystBonus = 0;
        let catalystHrid = null;
        let catalystPrice = 0;
        let catalystPriceOutlier = false;

        if (catalystChoice === 'typeSpecific') {
            catalystBonus = CATALYST_BONUSES.typeSpecific;
            catalystHrid = CATALYST_HRIDS[actionType];
        } else if (catalystChoice === 'prime') {
            catalystBonus = CATALYST_BONUSES.prime;
            catalystHrid = CATALYST_HRIDS.prime;
        }
        if (catalystHrid) {
            const priceInfo = getItemPriceOutlierInfo(catalystHrid, { context: 'profit', side: 'buy' });
            catalystPrice = priceInfo.value ?? 0;
            catalystPriceOutlier = priceInfo.isOutlier;
        }

        const successRateBreakdown = this.calculateSuccessRateBreakdown(
            baseSuccessRate,
            catalystBonus,
            liveTeaBonus,
            levelPenalty
        );
        const successRate = successRateBreakdown.total;
        const catalystCostPerAttempt = catalystPrice * successRate;
        const catalystCostPerHour = catalystCostPerAttempt * actionsPerHour;
        const teaCostPerHour = liveTeaBonus > 0 ? computeTeaCost(liveTeaBonus) : 0;
        const netProfitPerAttempt = computeNetProfit(successRate) - catalystCostPerAttempt;
        const profitPerSecond = (netProfitPerAttempt * (1 + efficiencyDecimal)) / actionTime;
        const profitPerHour = profitPerSecond * SECONDS_PER_HOUR + alchemyBonusRevenue - teaCostPerHour;

        return {
            catalystBonus,
            catalystHrid,
            catalystPrice,
            catalystPriceOutlier,
            teaBonus: liveTeaBonus,
            successRateBreakdown,
            successRate,
            catalystCostPerAttempt,
            catalystCostPerHour,
            teaCostPerHour,
            netProfitPerAttempt,
            profitPerHour,
        };
    }

    /**
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (default 0)
     * @param {boolean} [useLiveSetup=false]
     * @param {number|null} [teaBonusOverride=null]
     * @param {{equipment: Map, drinks: Array}|null} [actionContext=null] - Exact live context
     *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar.
     * @param {'none'|'typeSpecific'|'prime'|null} [catalystChoice=null] - Force a specific catalyst
     *   instead of the live panel's or the best one.
     * @returns {Object|null} Detailed profit data or null if not coinifiable
     */
    calculateCoinifyProfit(
        itemHrid,
        enhancementLevel = 0,
        useLiveSetup = false,
        teaBonusOverride = null,
        actionContext = null,
        catalystChoice = null
    ) {
        try {
            const gameData = dataManager.getInitClientData();
            const itemDetails = dataManager.getItemDetails(itemHrid);

            if (!gameData || !itemDetails) {
                return null;
            }

            // Check if item is coinifiable
            if (!itemDetails.alchemyDetail || itemDetails.alchemyDetail.isCoinifiable !== true) {
                return null;
            }

            // Get alchemy action details
            const actionDetails = gameData.actionDetailMap['/actions/alchemy/coinify'];
            if (!actionDetails) {
                return null;
            }

            // Get pricing mode
            const pricingMode = config.getSettingValue('profitCalc_pricingMode', 'hybrid');

            // Keep a caller-supplied live context atomic (used by the Current Action Bar). Legacy
            // callers without an override retain the existing calculator behavior.
            const equipment = actionContext?.equipment ?? dataManager.getEquipment();
            const activeDrinks = actionContext?.drinks ?? dataManager.getActionDrinkSlots('/action_types/alchemy');

            // Calculate action stats (time + efficiency) using shared helper. Alchemy uses item
            // level (not action requirement) for efficiency calculation.
            const actionStats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment,
                actionContext,
                itemDetailMap: gameData.itemDetailMap,
                includeCommunityBuff: true,
                includeBreakdown: true,
                levelRequirementOverride: itemDetails.itemLevel || 1,
            });

            const { actionTime, totalEfficiency, efficiencyBreakdown } = actionStats;

            // Calculate action speed breakdown with details
            const _baseTime = actionDetails.baseTimeCost / 1e9;
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, gameData.itemDetailMap);

            // Get detailed equipment speed breakdown
            const allSpeedBonuses = debugEquipmentSpeedBonuses(equipment, gameData.itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter((item) => {
                return item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed';
            });

            // TODO: Add tea speed bonuses when tea-parser supports it
            const teaSpeed = 0;
            const actionSpeedBreakdown = {
                total: speedBonus + teaSpeed,
                equipment: speedBonus,
                tea: teaSpeed,
                equipmentDetails: relevantSpeeds.map((item) => ({
                    name: item.itemName,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                    speedBonus: item.scaledBonus,
                })),
                teaDetails: [], // TODO: Add when tea speed is supported
            };

            // Get drink concentration separately (not in breakdown from calculateActionStats)
            const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);

            // Calculate input cost (material cost)
            const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;
            const pricePerItemInfo = getAlchemyPriceInfo(itemHrid, {
                context: 'profit',
                side: 'buy',
                enhancementLevel,
            });
            const pricePerItem = pricePerItemInfo.value;
            if (pricePerItem === null) {
                return null; // No market data
            }
            const materialCost = pricePerItem * bulkMultiplier;

            // Coinify has no coin cost — items go in, coins come out
            const coinCost = 0;

            // Calculate output value (coins produced)
            // Formula: sellPrice × bulkMultiplier × 5
            const coinsProduced = (itemDetails.sellPrice || 0) * bulkMultiplier * 5;

            // Calculate per-hour values
            // Actions per hour (for display breakdown) - includes efficiency for display purposes
            // Convert efficiency from percentage to decimal (81.516% -> 0.81516)
            const efficiencyDecimal = totalEfficiency / 100;
            const actionsPerHourWithEfficiency = calculateActionsPerHour(actionTime) * (1 + efficiencyDecimal);

            // Calculate bonus revenue (essences + rares) from item level
            const itemLevel = itemDetails.itemLevel || 1;
            const alchemyBonus = calculateAlchemyBonusDrops(
                itemLevel,
                actionsPerHourWithEfficiency,
                equipment,
                gameData.itemDetailMap
            );

            // Calculate live tea cost (used for tea combinations)
            const teaCostData = calculateTeaCostsPerHour({
                drinkSlots: activeDrinks,
                drinkConcentration,
                itemDetailMap: gameData.itemDetailMap,
                getItemPrice: (hrid) => getItemPrice(hrid, { context: 'profit', side: 'buy' }),
                getItemPriceOutlierInfo: (hrid) => getItemPriceOutlierInfo(hrid, { context: 'profit', side: 'buy' }),
            });

            // Find the best catalyst+tea combination (tooltip) or use live setup (action page)
            const _comboFn = catalystChoice
                ? this._forcedCatalystCombo.bind(this)
                : useLiveSetup
                  ? this._liveSetupCombo.bind(this)
                  : this._bestCatalystCombo.bind(this);
            const combo = _comboFn({
                actionType: 'coinify',
                baseSuccessRate: BASE_SUCCESS_RATES.COINIFY,
                actionsPerHour: actionsPerHourWithEfficiency,
                efficiencyDecimal,
                actionTime,
                alchemyBonusRevenue: alchemyBonus.totalBonusRevenue,
                computeNetProfit: (successRate) => coinsProduced * successRate - (materialCost + coinCost),
                computeTeaCost: () => teaCostData.totalCostPerHour,
                teaBonusOverride,
                catalystChoice,
            });

            const {
                successRateBreakdown,
                successRate,
                catalystCostPerAttempt,
                catalystCostPerHour,
                teaCostPerHour,
                netProfitPerAttempt,
                profitPerHour: comboProfitPerHour,
            } = combo;

            // Revenue per attempt using winning combo's success rate
            const revenuePerAttempt = coinsProduced * successRate;
            const costPerAttempt = materialCost + coinCost + catalystCostPerAttempt;

            // Per-hour totals
            const materialCostPerHour = (materialCost + coinCost) * actionsPerHourWithEfficiency;
            const revenuePerHour = revenuePerAttempt * actionsPerHourWithEfficiency + alchemyBonus.totalBonusRevenue;

            const profitPerHour = comboProfitPerHour;
            const profitPerDay = calculateProfitPerDay(profitPerHour);

            // Build detailed breakdowns
            const requirementCosts = [
                {
                    itemHrid,
                    count: bulkMultiplier,
                    price: pricePerItem,
                    isOutlier: pricePerItemInfo.isOutlier,
                    costPerAction: materialCost,
                    costPerHour: materialCost * actionsPerHourWithEfficiency,
                    enhancementLevel: enhancementLevel || 0,
                },
            ];

            // Add coin cost entry if applicable
            if (coinCost > 0) {
                requirementCosts.push({
                    itemHrid: '/items/coin',
                    count: coinCost,
                    price: 1,
                    isOutlier: false,
                    costPerAction: coinCost,
                    costPerHour: coinCost * actionsPerHourWithEfficiency,
                    enhancementLevel: 0,
                });
            }

            const coinRevenuePerHour = revenuePerAttempt * actionsPerHourWithEfficiency;

            const dropRevenues = [
                {
                    itemHrid: '/items/coin',
                    count: coinsProduced,
                    dropRate: 1.0, // Coins always drop
                    effectiveDropRate: 1.0,
                    price: 1, // Coins are 1:1
                    isOutlier: false,
                    isEssence: false,
                    isRare: false,
                    revenuePerAttempt,
                    revenuePerHour: coinRevenuePerHour,
                    dropsPerHour: coinsProduced * successRate * actionsPerHourWithEfficiency,
                },
            ];

            // Add alchemy essence and rare drops
            for (const drop of alchemyBonus.bonusDrops) {
                dropRevenues.push(drop);
            }

            const catalystCost = {
                itemHrid: combo.catalystHrid,
                price: combo.catalystPrice,
                isOutlier: combo.catalystPriceOutlier || false,
                costPerSuccess: combo.catalystPrice,
                costPerAttempt: catalystCostPerAttempt,
                costPerHour: catalystCostPerHour,
            };

            const consumableCosts = teaCostData.costs.map((cost) => ({
                itemHrid: cost.itemHrid,
                price: cost.pricePerDrink,
                isOutlier: cost.isOutlier || false,
                drinksPerHour: cost.drinksPerHour,
                costPerHour: cost.totalCost,
            }));

            const hasOutlierPrices =
                requirementCosts.some((r) => r.isOutlier) ||
                dropRevenues.some((d) => d.isOutlier) ||
                catalystCost.isOutlier ||
                consumableCosts.some((c) => c.isOutlier);

            // Return comprehensive data matching what action panel needs
            return {
                // Basic info
                actionType: 'coinify',
                itemHrid,
                enhancementLevel,

                // Summary totals
                profitPerHour,
                profitPerDay,
                revenuePerHour,

                // Actions and rates
                actionsPerHour: actionsPerHourWithEfficiency,
                actionTime,

                // Per-attempt economics
                materialCost,
                catalystPrice: combo.catalystPrice,
                costPerAttempt,
                incomePerAttempt: revenuePerAttempt,
                netProfitPerAttempt,
                profitPerAction: profitPerHour / actionsPerHourWithEfficiency,

                // Per-hour costs
                materialCostPerHour,
                catalystCostPerHour,
                totalTeaCostPerHour: teaCostPerHour,

                // Detailed breakdowns
                requirementCosts,
                dropRevenues,
                catalystCost,
                consumableCosts,
                hasOutlierPrices,

                // Core stats
                successRate,
                efficiency: efficiencyDecimal, // Decimal form (0.81516 for 81.516%)

                // Modifier breakdowns
                successRateBreakdown,
                efficiencyBreakdown,
                actionSpeedBreakdown,
                rareFindBreakdown: alchemyBonus.rareFindBreakdown,
                essenceFindBreakdown: alchemyBonus.essenceFindBreakdown,

                // Winning catalyst/tea combo indicators (for tooltip icons)
                winningCatalystHrid: combo.catalystHrid,
                winningTeaUsed: combo.teaBonus > 0,

                // Pricing info
                pricingMode,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate coinify profit:', error);
            return null;
        }
    }

    /**
     * Calculate Decompose profit for an item with full detailed breakdown
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (default 0)
     * @param {boolean} [useLiveSetup=false]
     * @param {number|null} [teaBonusOverride=null]
     * @param {{equipment: Map, drinks: Array}|null} [actionContext=null] - Exact live context
     *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar.
     * @param {'none'|'typeSpecific'|'prime'|null} [catalystChoice=null] - Force a specific catalyst
     *   instead of the live panel's or the best one.
     * @returns {Object|null} Profit data or null if not decomposable
     */
    calculateDecomposeProfit(
        itemHrid,
        enhancementLevel = 0,
        useLiveSetup = false,
        teaBonusOverride = null,
        actionContext = null,
        catalystChoice = null
    ) {
        try {
            const gameData = dataManager.getInitClientData();
            const itemDetails = dataManager.getItemDetails(itemHrid);

            if (!gameData || !itemDetails) {
                return null;
            }

            // Check if item is decomposable
            if (!itemDetails.alchemyDetail || !itemDetails.alchemyDetail.decomposeItems) {
                return null;
            }

            // Get alchemy action details
            const actionDetails = gameData.actionDetailMap['/actions/alchemy/decompose'];
            if (!actionDetails) {
                return null;
            }

            // Get pricing mode
            const pricingMode = config.getSettingValue('profitCalc_pricingMode', 'hybrid');

            // Keep a caller-supplied live context atomic (used by the Current Action Bar). Legacy
            // callers without an override retain the existing calculator behavior.
            const equipment = actionContext?.equipment ?? dataManager.getEquipment();
            const activeDrinks = actionContext?.drinks ?? dataManager.getActionDrinkSlots('/action_types/alchemy');

            // Calculate action stats (time + efficiency) using shared helper. Alchemy uses item
            // level (not action requirement) for efficiency calculation.
            const actionStats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment,
                actionContext,
                itemDetailMap: gameData.itemDetailMap,
                includeCommunityBuff: true,
                includeBreakdown: true,
                levelRequirementOverride: itemDetails.itemLevel || 1,
            });

            const { actionTime, totalEfficiency, efficiencyBreakdown } = actionStats;

            // Calculate action speed breakdown with details
            const _baseTime = actionDetails.baseTimeCost / 1e9;
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, gameData.itemDetailMap);

            // Get detailed equipment speed breakdown
            const allSpeedBonuses = debugEquipmentSpeedBonuses(equipment, gameData.itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter((item) => {
                return item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed';
            });

            // TODO: Add tea speed bonuses when tea-parser supports it
            const teaSpeed = 0;
            const actionSpeedBreakdown = {
                total: speedBonus + teaSpeed,
                equipment: speedBonus,
                tea: teaSpeed,
                equipmentDetails: relevantSpeeds.map((item) => ({
                    name: item.itemName,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                    speedBonus: item.scaledBonus,
                })),
                teaDetails: [], // TODO: Add when tea speed is supported
            };
            const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);

            // Get input cost (market price of the item being decomposed)
            // Some items (e.g. Holy Milk) consume multiple copies per action - bulkMultiplier
            // scales both the input consumed and the base decompose outputs received.
            const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;
            const pricePerItemInfo = getAlchemyPriceInfo(itemHrid, {
                context: 'profit',
                side: 'buy',
                enhancementLevel,
            });
            const pricePerItem = pricePerItemInfo.value;
            if (pricePerItem === null) {
                return null; // No market data
            }
            const inputPrice = pricePerItem * bulkMultiplier;

            // Calculate output value
            let outputValue = 0;
            const dropDetails = [];

            // 1. Base decompose items (always received on success)
            for (const output of itemDetails.alchemyDetail.decomposeItems) {
                const outputPriceInfo = getAlchemyPriceInfo(output.itemHrid, { context: 'profit', side: 'sell' });
                const outputPrice = outputPriceInfo.value;
                if (outputPrice !== null) {
                    const afterTax = afterSellTax(outputPrice, outputPriceInfo);
                    const outputCount = output.count * bulkMultiplier;
                    const dropValue = afterTax * outputCount;
                    outputValue += dropValue;

                    dropDetails.push({
                        itemHrid: output.itemHrid,
                        count: outputCount,
                        price: outputPrice,
                        isOutlier: outputPriceInfo.isOutlier,
                        afterTax,
                        isEssence: false,
                        expectedValue: dropValue,
                    });
                }
            }

            // 2. Enhancing Essence (if item is enhanced)
            let essenceAmount = 0;
            if (enhancementLevel > 0) {
                const itemLevel = itemDetails.itemLevel || 1;
                essenceAmount = Math.round(2 * (0.5 + 0.1 * Math.pow(1.05, itemLevel)) * Math.pow(2, enhancementLevel));

                const essencePriceInfo = getItemPriceOutlierInfo('/items/enhancing_essence', {
                    context: 'profit',
                    side: 'sell',
                });
                const essencePrice = essencePriceInfo.value;
                if (essencePrice !== null) {
                    const afterTax = afterSellTax(essencePrice);
                    const dropValue = afterTax * essenceAmount;
                    outputValue += dropValue;

                    dropDetails.push({
                        itemHrid: '/items/enhancing_essence',
                        count: essenceAmount,
                        price: essencePrice,
                        isOutlier: essencePriceInfo.isOutlier,
                        afterTax,
                        isEssence: true,
                        expectedValue: dropValue,
                    });
                }
            }

            const coinCost = calculateAlchemyCoinCost(itemDetails, 'decompose');

            // Calculate per-hour values
            // Convert efficiency from percentage to decimal
            const efficiencyDecimal = totalEfficiency / 100;
            const actionsPerHourWithEfficiency = calculateActionsPerHour(actionTime) * (1 + efficiencyDecimal);

            // Calculate bonus revenue (essences + rares) from item level
            const itemLevel = itemDetails.itemLevel || 1;
            const alchemyBonus = calculateAlchemyBonusDrops(
                itemLevel,
                actionsPerHourWithEfficiency,
                equipment,
                gameData.itemDetailMap
            );

            // Calculate live tea cost (used for tea combinations)
            const teaCostData = calculateTeaCostsPerHour({
                drinkSlots: activeDrinks,
                drinkConcentration,
                itemDetailMap: gameData.itemDetailMap,
                getItemPrice: (hrid) => getItemPrice(hrid, { context: 'profit', side: 'buy' }),
                getItemPriceOutlierInfo: (hrid) => getItemPriceOutlierInfo(hrid, { context: 'profit', side: 'buy' }),
            });

            // Find the best catalyst+tea combination (tooltip) or use live setup (action page)
            const _comboFn = catalystChoice
                ? this._forcedCatalystCombo.bind(this)
                : useLiveSetup
                  ? this._liveSetupCombo.bind(this)
                  : this._bestCatalystCombo.bind(this);
            const combo = _comboFn({
                actionType: 'decompose',
                baseSuccessRate: BASE_SUCCESS_RATES.DECOMPOSE,
                actionsPerHour: actionsPerHourWithEfficiency,
                efficiencyDecimal,
                actionTime,
                alchemyBonusRevenue: alchemyBonus.totalBonusRevenue,
                computeNetProfit: (successRate) => outputValue * successRate - (inputPrice + coinCost),
                computeTeaCost: () => teaCostData.totalCostPerHour,
                teaBonusOverride,
                catalystChoice,
            });

            const {
                successRateBreakdown,
                successRate,
                catalystCostPerAttempt,
                catalystCostPerHour,
                teaCostPerHour,
                netProfitPerAttempt,
                profitPerHour: comboProfitPerHour,
            } = combo;

            // Revenue and cost using winning combo's success rate
            const revenuePerAttempt = outputValue * successRate;
            const costPerAttempt = inputPrice + coinCost + catalystCostPerAttempt;

            // Per-hour totals
            const materialCostPerHour = (inputPrice + coinCost) * actionsPerHourWithEfficiency;
            const revenuePerHour = revenuePerAttempt * actionsPerHourWithEfficiency + alchemyBonus.totalBonusRevenue;

            const profitPerHour = comboProfitPerHour;
            const profitPerDay = calculateProfitPerDay(profitPerHour);

            // Build detailed breakdowns
            const requirementCosts = [
                {
                    itemHrid,
                    count: bulkMultiplier,
                    price: pricePerItem,
                    isOutlier: pricePerItemInfo.isOutlier,
                    costPerAction: inputPrice,
                    costPerHour: inputPrice * actionsPerHourWithEfficiency,
                    enhancementLevel: enhancementLevel || 0,
                },
            ];

            // Add coin cost entry if applicable
            if (coinCost > 0) {
                requirementCosts.push({
                    itemHrid: '/items/coin',
                    count: coinCost,
                    price: 1,
                    isOutlier: false,
                    costPerAction: coinCost,
                    costPerHour: coinCost * actionsPerHourWithEfficiency,
                    enhancementLevel: 0,
                });
            }

            const dropRevenues = dropDetails.map((drop) => ({
                itemHrid: drop.itemHrid,
                count: drop.count,
                dropRate: 1.0, // Decompose drops are guaranteed on success
                effectiveDropRate: 1.0,
                price: drop.price,
                isOutlier: drop.isOutlier || false,
                isEssence: drop.isEssence,
                isRare: false,
                revenuePerAttempt: drop.expectedValue * successRate,
                revenuePerHour: drop.expectedValue * successRate * actionsPerHourWithEfficiency,
                dropsPerHour: drop.count * successRate * actionsPerHourWithEfficiency,
            }));

            // Add alchemy essence and rare drops
            for (const drop of alchemyBonus.bonusDrops) {
                dropRevenues.push(drop);
            }

            const catalystCost = {
                itemHrid: combo.catalystHrid,
                price: combo.catalystPrice,
                isOutlier: combo.catalystPriceOutlier || false,
                costPerSuccess: combo.catalystPrice,
                costPerAttempt: catalystCostPerAttempt,
                costPerHour: catalystCostPerHour,
            };

            const consumableCosts = teaCostData.costs.map((cost) => ({
                itemHrid: cost.itemHrid,
                price: cost.pricePerDrink,
                isOutlier: cost.isOutlier || false,
                drinksPerHour: cost.drinksPerHour,
                costPerHour: cost.totalCost,
            }));

            const hasOutlierPrices =
                requirementCosts.some((r) => r.isOutlier) ||
                dropRevenues.some((d) => d.isOutlier) ||
                catalystCost.isOutlier ||
                consumableCosts.some((c) => c.isOutlier);

            // Return comprehensive data matching what action panel needs
            return {
                // Basic info
                actionType: 'decompose',
                itemHrid,
                enhancementLevel,

                // Summary totals
                profitPerHour,
                profitPerDay,
                revenuePerHour,

                // Actions and rates
                actionsPerHour: actionsPerHourWithEfficiency,
                actionTime,

                // Per-attempt economics
                materialCost: inputPrice,
                catalystPrice: combo.catalystPrice,
                costPerAttempt,
                incomePerAttempt: revenuePerAttempt,
                netProfitPerAttempt,
                profitPerAction: profitPerHour / actionsPerHourWithEfficiency,

                // Per-hour costs
                materialCostPerHour,
                catalystCostPerHour,
                totalTeaCostPerHour: teaCostPerHour,

                // Detailed breakdowns
                requirementCosts,
                dropRevenues,
                catalystCost,
                consumableCosts,
                hasOutlierPrices,

                // Core stats
                successRate,
                efficiency: efficiencyDecimal,

                // Modifier breakdowns
                successRateBreakdown,
                efficiencyBreakdown,
                actionSpeedBreakdown,
                rareFindBreakdown: alchemyBonus.rareFindBreakdown,
                essenceFindBreakdown: alchemyBonus.essenceFindBreakdown,

                // Winning catalyst/tea combo indicators (for tooltip icons)
                winningCatalystHrid: combo.catalystHrid,
                winningTeaUsed: combo.teaBonus > 0,

                // Pricing info
                pricingMode,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate decompose profit:', error);
            return null;
        }
    }

    /**
     * Calculate the raw gross value of an item's decompose outputs - what the components are
     * worth on the market right now, independent of the cost to acquire the item being
     * decomposed, catalyst/coin costs, or the 60% decompose success rate. This answers "sell
     * this outright, or decompose it?" for an item already owned, which calculateDecomposeProfit
     * cannot answer because it always nets out an acquisition cost that's sunk once you own the
     * item. Shows both ask and bid (like the item tooltip's own Price line), not a single
     * pricing-mode-resolved number.
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (default 0); only affects whether the
     *   Enhancing Essence bonus output is included
     * @returns {{ask: number, bid: number, askOutlier: boolean, bidOutlier: boolean}|null}
     *   null if the item has no decompose recipe
     */
    calculateDecomposeValue(itemHrid, enhancementLevel = 0) {
        try {
            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails?.alchemyDetail?.decomposeItems) {
                return null;
            }

            const bulkMultiplier = itemDetails.alchemyDetail.bulkMultiplier || 1;
            const excludeSellTax = config.getSetting('profitCalc_excludeSellTax');

            let totalAsk = 0;
            let totalBid = 0;
            let askOutlier = false;
            let bidOutlier = false;

            const addOutput = (outputHrid, count) => {
                const prices = getItemPrices(outputHrid, 0);
                if (!prices) {
                    // An untradable cape can't be sold, so it is valued untaxed on both sides
                    if (isUntradableCape(outputHrid)) {
                        const capeValue = (getUntradableCapeValue(outputHrid, 0) ?? 0) * count;
                        totalAsk += capeValue;
                        totalBid += capeValue;
                    }
                    return;
                }
                const taxRate = excludeSellTax ? 0 : outputHrid === COWBELL_BAG_HRID ? COWBELL_BAG_TAX : MARKET_TAX;
                if (prices.ask !== null && prices.ask > 0) {
                    totalAsk += calculatePriceAfterTax(prices.ask, taxRate) * count;
                    askOutlier = askOutlier || prices.askOutlier;
                }
                if (prices.bid !== null && prices.bid > 0) {
                    totalBid += calculatePriceAfterTax(prices.bid, taxRate) * count;
                    bidOutlier = bidOutlier || prices.bidOutlier;
                }
            };

            for (const output of itemDetails.alchemyDetail.decomposeItems) {
                addOutput(output.itemHrid, output.count * bulkMultiplier);
            }

            if (enhancementLevel > 0) {
                const itemLevel = itemDetails.itemLevel || 1;
                const essenceAmount = Math.round(
                    2 * (0.5 + 0.1 * Math.pow(1.05, itemLevel)) * Math.pow(2, enhancementLevel)
                );
                addOutput('/items/enhancing_essence', essenceAmount);
            }

            return { ask: totalAsk, bid: totalBid, askOutlier, bidOutlier };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate decompose value:', error);
            return null;
        }
    }

    /**
     * Calculate Unrefine profit for an item with full detailed breakdown.
     * Unrefine converts a refined item back to its base (non-refined) version, preserving
     * enhancement level, and returns some refinement shards. Its base success rate is a fixed
     * 100% (AlchemyUnrefineSuccessRate in the native client) - there is no Unrefine-specific
     * catalyst in game data, and any tea bonus only clamps back to the same 100%, so unlike
     * Coinify/Decompose/Transmute there is no catalyst/tea combination to search for. A live tea
     * that boosts alchemy_success is still a real, wasted cost here though - it's deducted the
     * same way, which correctly ranks a Catalytic-Tea combo as strictly worse than no tea for
     * this action.
     * @param {string} itemHrid - Item HRID (the refined item being unrefined)
     * @param {number} enhancementLevel - Enhancement level (default 0), preserved on the output
     * @param {boolean} [useLiveSetup=false] - Read the live action panel's tea instead of the
     *   caller-supplied teaBonusOverride
     * @param {number|null} [teaBonusOverride=null]
     * @param {{equipment: Map, drinks: Array}|null} [actionContext=null] - Exact live context
     *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar.
     * @returns {Object|null} Profit data or null if not unrefinable
     */
    calculateUnrefineProfit(
        itemHrid,
        enhancementLevel = 0,
        useLiveSetup = false,
        teaBonusOverride = null,
        actionContext = null
    ) {
        try {
            const gameData = dataManager.getInitClientData();
            const itemDetails = dataManager.getItemDetails(itemHrid);

            if (!gameData || !itemDetails) {
                return null;
            }

            // Check if item is unrefinable
            const unrefineDetail = itemDetails.alchemyDetail?.unrefineDetail;
            if (!unrefineDetail?.baseItemHrid) {
                return null;
            }

            // Get alchemy action details
            const actionDetails = gameData.actionDetailMap['/actions/alchemy/unrefine'];
            if (!actionDetails) {
                return null;
            }

            // Get pricing mode
            const pricingMode = config.getSettingValue('profitCalc_pricingMode', 'hybrid');

            // Keep a caller-supplied live context atomic (used by the Current Action Bar). Legacy
            // callers without an override retain the existing calculator behavior.
            const equipment = actionContext?.equipment ?? dataManager.getEquipment();
            const activeDrinks = actionContext?.drinks ?? dataManager.getActionDrinkSlots('/action_types/alchemy');

            // Calculate action stats (time + efficiency) using shared helper. Alchemy uses item
            // level (not action requirement) for efficiency calculation.
            const actionStats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment,
                actionContext,
                itemDetailMap: gameData.itemDetailMap,
                includeCommunityBuff: true,
                includeBreakdown: true,
                levelRequirementOverride: itemDetails.itemLevel || 1,
            });

            const { actionTime, totalEfficiency, efficiencyBreakdown } = actionStats;

            // Calculate action speed breakdown with details
            const _baseTime = actionDetails.baseTimeCost / 1e9;
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, gameData.itemDetailMap);

            // Get detailed equipment speed breakdown
            const allSpeedBonuses = debugEquipmentSpeedBonuses(equipment, gameData.itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter((item) => {
                return item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed';
            });

            // TODO: Add tea speed bonuses when tea-parser supports it
            const teaSpeed = 0;
            const actionSpeedBreakdown = {
                total: speedBonus + teaSpeed,
                equipment: speedBonus,
                tea: teaSpeed,
                equipmentDetails: relevantSpeeds.map((item) => ({
                    name: item.itemName,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                    speedBonus: item.scaledBonus,
                })),
                teaDetails: [], // TODO: Add when tea speed is supported
            };
            const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);

            // Get input cost (market price of the refined item being unrefined, at its own level)
            const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;
            const pricePerItemInfo = getAlchemyPriceInfo(itemHrid, {
                context: 'profit',
                side: 'buy',
                enhancementLevel,
            });
            const pricePerItem = pricePerItemInfo.value;
            if (pricePerItem === null) {
                return null; // No market data
            }
            const inputPrice = pricePerItem * bulkMultiplier;

            // Output: the base (non-refined) item, at the SAME enhancement level as the input
            // (enhancement level is preserved, per the native client's Unrefine drop table), plus
            // refinement shards. Neither output scales with bulkMultiplier there - equipment is
            // never bulk-processed the way stackable materials are.
            const outputPriceInfo = getAlchemyPriceInfo(unrefineDetail.baseItemHrid, {
                context: 'profit',
                side: 'sell',
                enhancementLevel,
            });
            const outputPrice = outputPriceInfo.value;
            if (outputPrice === null) {
                return null; // No market data
            }
            const baseItemAfterTax = afterSellTax(outputPrice, outputPriceInfo);

            const dropDetails = [
                {
                    itemHrid: unrefineDetail.baseItemHrid,
                    count: 1,
                    price: outputPrice,
                    isOutlier: outputPriceInfo.isOutlier,
                    afterTax: baseItemAfterTax,
                    isEssence: false,
                    expectedValue: baseItemAfterTax,
                    enhancementLevel,
                },
            ];
            let outputValue = baseItemAfterTax;

            const shardReturn = unrefineDetail.shardReturn;
            if (shardReturn?.itemHrid && shardReturn.count > 0) {
                const shardPriceInfo = getItemPriceOutlierInfo(shardReturn.itemHrid, {
                    context: 'profit',
                    side: 'sell',
                });
                const shardPrice = shardPriceInfo.value;
                if (shardPrice !== null) {
                    const shardAfterTax = afterSellTax(shardPrice);
                    const shardValue = shardAfterTax * shardReturn.count;
                    outputValue += shardValue;
                    dropDetails.push({
                        itemHrid: shardReturn.itemHrid,
                        count: shardReturn.count,
                        price: shardPrice,
                        isOutlier: shardPriceInfo.isOutlier,
                        afterTax: shardAfterTax,
                        isEssence: false,
                        expectedValue: shardValue,
                    });
                }
            }

            const coinCost = calculateAlchemyCoinCost(itemDetails, 'unrefine');

            // Calculate per-hour values
            const efficiencyDecimal = totalEfficiency / 100;
            const actionsPerHourWithEfficiency = calculateActionsPerHour(actionTime) * (1 + efficiencyDecimal);

            // Calculate bonus revenue (essences + rares) from item level - applies uniformly
            // across all four alchemy action types (see calculateAlchemyBonusDrops's own doc: this
            // is a Toolasha-side reverse-engineered formula from item level, not a native
            // per-action drop table entry).
            const itemLevel = itemDetails.itemLevel || 1;
            const alchemyBonus = calculateAlchemyBonusDrops(
                itemLevel,
                actionsPerHourWithEfficiency,
                equipment,
                gameData.itemDetailMap
            );

            // Calculate live tea cost (used for tea combinations)
            const teaCostData = calculateTeaCostsPerHour({
                drinkSlots: activeDrinks,
                drinkConcentration,
                itemDetailMap: gameData.itemDetailMap,
                getItemPrice: (hrid) => getItemPrice(hrid, { context: 'profit', side: 'buy' }),
                getItemPriceOutlierInfo: (hrid) => getItemPriceOutlierInfo(hrid, { context: 'profit', side: 'buy' }),
            });

            // Fixed 100% base success rate, clamped there regardless of tea/catalyst - no combo
            // search needed (see this method's doc). Tea cost is still deducted if a live/override
            // alchemy_success tea is active, since it's a real cost even though it does nothing.
            const liveTeaBonus = teaBonusOverride !== null ? teaBonusOverride : getAlchemySuccessBonus();
            const successRateBreakdown = this.calculateSuccessRateBreakdown(1, 0, liveTeaBonus, 0);
            const successRate = successRateBreakdown.total;
            const teaCostPerHour = !useLiveSetup && liveTeaBonus > 0 ? teaCostData.totalCostPerHour : 0;

            const netProfitPerAttempt = outputValue * successRate - (inputPrice + coinCost);
            const profitPerSecond = (netProfitPerAttempt * (1 + efficiencyDecimal)) / actionTime;
            const profitPerHour = profitPerSecond * SECONDS_PER_HOUR + alchemyBonus.totalBonusRevenue - teaCostPerHour;
            const profitPerDay = calculateProfitPerDay(profitPerHour);

            // Revenue and cost at the (fixed) success rate
            const revenuePerAttempt = outputValue * successRate;
            const costPerAttempt = inputPrice + coinCost;

            // Per-hour totals
            const materialCostPerHour = (inputPrice + coinCost) * actionsPerHourWithEfficiency;
            const revenuePerHour = revenuePerAttempt * actionsPerHourWithEfficiency + alchemyBonus.totalBonusRevenue;

            // Build detailed breakdowns
            const requirementCosts = [
                {
                    itemHrid,
                    count: bulkMultiplier,
                    price: pricePerItem,
                    isOutlier: pricePerItemInfo.isOutlier,
                    costPerAction: inputPrice,
                    costPerHour: inputPrice * actionsPerHourWithEfficiency,
                    enhancementLevel: enhancementLevel || 0,
                },
            ];

            if (coinCost > 0) {
                requirementCosts.push({
                    itemHrid: '/items/coin',
                    count: coinCost,
                    price: 1,
                    isOutlier: false,
                    costPerAction: coinCost,
                    costPerHour: coinCost * actionsPerHourWithEfficiency,
                    enhancementLevel: 0,
                });
            }

            const dropRevenues = dropDetails.map((drop) => ({
                itemHrid: drop.itemHrid,
                count: drop.count,
                dropRate: 1.0, // Unrefine's own outputs are guaranteed on success
                effectiveDropRate: 1.0,
                price: drop.price,
                isOutlier: drop.isOutlier || false,
                isEssence: drop.isEssence,
                isRare: false,
                revenuePerAttempt: drop.expectedValue * successRate,
                revenuePerHour: drop.expectedValue * successRate * actionsPerHourWithEfficiency,
                dropsPerHour: drop.count * successRate * actionsPerHourWithEfficiency,
            }));

            for (const drop of alchemyBonus.bonusDrops) {
                dropRevenues.push(drop);
            }

            // No catalyst exists for Unrefine (see method doc) - represent that explicitly rather
            // than a fabricated one, so consumers reading this shape generically stay correct.
            const catalystCost = {
                itemHrid: null,
                price: 0,
                isOutlier: false,
                costPerSuccess: 0,
                costPerAttempt: 0,
                costPerHour: 0,
            };

            const consumableCosts = teaCostData.costs.map((cost) => ({
                itemHrid: cost.itemHrid,
                price: cost.pricePerDrink,
                isOutlier: cost.isOutlier || false,
                drinksPerHour: cost.drinksPerHour,
                costPerHour: cost.totalCost,
            }));

            const hasOutlierPrices =
                requirementCosts.some((r) => r.isOutlier) ||
                dropRevenues.some((d) => d.isOutlier) ||
                consumableCosts.some((c) => c.isOutlier);

            return {
                // Basic info
                actionType: 'unrefine',
                itemHrid,
                enhancementLevel,

                // Summary totals
                profitPerHour,
                profitPerDay,
                revenuePerHour,

                // Actions and rates
                actionsPerHour: actionsPerHourWithEfficiency,
                actionTime,

                // Per-attempt economics
                materialCost: inputPrice,
                catalystPrice: 0,
                costPerAttempt,
                incomePerAttempt: revenuePerAttempt,
                netProfitPerAttempt,
                profitPerAction: profitPerHour / actionsPerHourWithEfficiency,

                // Per-hour costs
                materialCostPerHour,
                catalystCostPerHour: 0,
                totalTeaCostPerHour: teaCostPerHour,

                // Detailed breakdowns
                requirementCosts,
                dropRevenues,
                catalystCost,
                consumableCosts,
                hasOutlierPrices,

                // Core stats
                successRate,
                efficiency: efficiencyDecimal,

                // Modifier breakdowns
                successRateBreakdown,
                efficiencyBreakdown,
                actionSpeedBreakdown,
                rareFindBreakdown: alchemyBonus.rareFindBreakdown,
                essenceFindBreakdown: alchemyBonus.essenceFindBreakdown,

                // Winning catalyst/tea combo indicators (for tooltip icons) - no catalyst exists;
                // "winning" tea is whatever was passed in/live, not a search result.
                winningCatalystHrid: null,
                winningTeaUsed: liveTeaBonus > 0,

                // Pricing info
                pricingMode,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate unrefine profit:', error);
            return null;
        }
    }

    /**
     * Calculate Transmute profit for an item with full detailed breakdown
     * @param {string} itemHrid - Item HRID
     * @param {boolean} [useLiveSetup] - Read the live action panel's catalyst/tea instead of
     *   searching for the best combination. Ignored when catalystChoice is given.
     * @param {number|null} [teaBonusOverride]
     * @param {'none'|'typeSpecific'|'prime'|null} [catalystChoice] - Force a specific catalyst
     *   instead of searching for the best one or reading the live panel.
     * @param {{equipment: Map, drinks: Array}|null} [actionContext=null] - Exact live context
     *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar.
     * @returns {Object|null} Profit data or null if not transmutable
     */
    calculateTransmuteProfit(
        itemHrid,
        useLiveSetup = false,
        teaBonusOverride = null,
        catalystChoice = null,
        actionContext = null
    ) {
        try {
            const gameData = dataManager.getInitClientData();
            const itemDetails = dataManager.getItemDetails(itemHrid);

            if (!gameData || !itemDetails) {
                return null;
            }

            // Check if item is transmutable
            if (!itemDetails.alchemyDetail || !itemDetails.alchemyDetail.transmuteDropTable) {
                return null;
            }

            // Get base success rate from item
            const baseSuccessRate = itemDetails.alchemyDetail.transmuteSuccessRate || 0;
            if (baseSuccessRate === 0) {
                return null; // Cannot transmute
            }

            // Calculate under-level penalty for transmute
            // Formula: perLevel × (alchemyLevel - itemLevel) where perLevel = 0.9 / itemLevel
            const itemLevel = itemDetails.itemLevel || 1;
            const skills = dataManager.getSkills();
            const alchemySkill = skills?.find((s) => s.skillHrid === '/skills/alchemy');
            const alchemyLevel = alchemySkill?.level || 1;
            const levelPenalty = alchemyLevel < itemLevel ? (0.9 / itemLevel) * (alchemyLevel - itemLevel) : 0;

            // Get alchemy action details
            const actionDetails = gameData.actionDetailMap['/actions/alchemy/transmute'];
            if (!actionDetails) {
                return null;
            }

            // Get pricing mode
            const pricingMode = config.getSettingValue('profitCalc_pricingMode', 'hybrid');

            // Keep a caller-supplied live context atomic (used by the Current Action Bar). Legacy
            // callers without an override retain the existing calculator behavior.
            const equipment = actionContext?.equipment ?? dataManager.getEquipment();
            const activeDrinks = actionContext?.drinks ?? dataManager.getActionDrinkSlots('/action_types/alchemy');

            // Calculate action stats (time + efficiency) using shared helper. Alchemy uses item
            // level (not action requirement) for efficiency calculation.
            const actionStats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment,
                actionContext,
                itemDetailMap: gameData.itemDetailMap,
                includeCommunityBuff: true,
                includeBreakdown: true,
                levelRequirementOverride: itemDetails.itemLevel || 1,
            });

            const { actionTime, totalEfficiency, efficiencyBreakdown } = actionStats;

            // Calculate action speed breakdown with details
            const _baseTime = actionDetails.baseTimeCost / 1e9;
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, gameData.itemDetailMap);

            // Get detailed equipment speed breakdown
            const allSpeedBonuses = debugEquipmentSpeedBonuses(equipment, gameData.itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter((item) => {
                return item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed';
            });

            // TODO: Add tea speed bonuses when tea-parser supports it
            const teaSpeed = 0;
            const actionSpeedBreakdown = {
                total: speedBonus + teaSpeed,
                equipment: speedBonus,
                tea: teaSpeed,
                equipmentDetails: relevantSpeeds.map((item) => ({
                    name: item.itemName,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                    speedBonus: item.scaledBonus,
                })),
                teaDetails: [], // TODO: Add when tea speed is supported
            };
            const drinkConcentration = getDrinkConcentration(equipment, gameData.itemDetailMap);

            // Get input cost (market price of the item being transmuted)
            const inputPriceInfo = getAlchemyPriceInfo(itemHrid, { context: 'profit', side: 'buy' });
            const inputPrice = inputPriceInfo.value;
            if (inputPrice === null) {
                return null; // No market data
            }

            // Get bulk multiplier (number of items consumed AND produced per action)
            const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;

            // Calculate expected value of outputs, excluding self-returns (Milkonomy-style)
            // Self-returns are when you get the same item back - these don't count as income
            let expectedOutputValue = 0;
            let selfReturnRate = 0;
            let selfReturnCount = 0;
            const dropDetails = [];

            for (const drop of itemDetails.alchemyDetail.transmuteDropTable) {
                const isSelfReturn = drop.itemHrid === itemHrid;
                const averageCount = (drop.minCount + drop.maxCount) / 2;

                if (isSelfReturn) {
                    // Track self-return for cost adjustment
                    selfReturnRate = drop.dropRate;
                    selfReturnCount = averageCount * bulkMultiplier;
                }

                const outputPriceInfo = getAlchemyPriceInfo(drop.itemHrid, { context: 'profit', side: 'sell' });
                const outputPrice = outputPriceInfo.value;
                if (outputPrice !== null) {
                    const afterTax = afterSellTax(outputPrice, outputPriceInfo);
                    // Expected value: price × dropRate × averageCount × bulkMultiplier
                    const dropValue = afterTax * drop.dropRate * averageCount * bulkMultiplier;

                    // Only add to revenue if NOT a self-return
                    if (!isSelfReturn) {
                        expectedOutputValue += dropValue;
                    }

                    dropDetails.push({
                        itemHrid: drop.itemHrid,
                        dropRate: drop.dropRate,
                        minCount: drop.minCount,
                        maxCount: drop.maxCount,
                        averageCount,
                        price: outputPrice,
                        isOutlier: outputPriceInfo.isOutlier,
                        expectedValue: isSelfReturn ? 0 : dropValue, // Self-return has 0 effective value
                        isSelfReturn,
                    });
                }
            }

            const coinCost = calculateAlchemyCoinCost(itemDetails, 'transmute');

            // Gross material cost (before self-return adjustment)
            const grossMaterialCost = inputPrice * bulkMultiplier;

            // Calculate per-hour values
            // Convert efficiency from percentage to decimal
            const efficiencyDecimal = totalEfficiency / 100;
            const actionsPerHourWithEfficiency = calculateActionsPerHour(actionTime) * (1 + efficiencyDecimal);

            // Calculate bonus revenue (essences + rares) from item level
            const alchemyBonus = calculateAlchemyBonusDrops(
                itemLevel,
                actionsPerHourWithEfficiency,
                equipment,
                gameData.itemDetailMap
            );

            // Calculate live tea cost (used for tea combinations)
            const teaCostData = calculateTeaCostsPerHour({
                drinkSlots: activeDrinks,
                drinkConcentration,
                itemDetailMap: gameData.itemDetailMap,
                getItemPrice: (hrid) => getItemPrice(hrid, { context: 'profit', side: 'buy' }),
                getItemPriceOutlierInfo: (hrid) => getItemPriceOutlierInfo(hrid, { context: 'profit', side: 'buy' }),
            });

            // Force a specific catalyst if the caller asked for one; otherwise find the best
            // catalyst+tea combination (tooltip) or use live setup (action page).
            // Note: selfReturnValue depends on successRate so it must be computed inside the combo loop.
            const _comboFn = catalystChoice
                ? this._forcedCatalystCombo.bind(this)
                : useLiveSetup
                  ? this._liveSetupCombo.bind(this)
                  : this._bestCatalystCombo.bind(this);
            const combo = _comboFn({
                actionType: 'transmute',
                baseSuccessRate,
                actionsPerHour: actionsPerHourWithEfficiency,
                efficiencyDecimal,
                actionTime,
                alchemyBonusRevenue: alchemyBonus.totalBonusRevenue,
                computeNetProfit: (successRate) => {
                    const selfReturnVal = inputPrice * selfReturnRate * successRate * selfReturnCount;
                    const netMat = grossMaterialCost - selfReturnVal;
                    return expectedOutputValue * successRate - (netMat + coinCost);
                },
                computeTeaCost: () => teaCostData.totalCostPerHour,
                levelPenalty,
                teaBonusOverride,
                catalystChoice,
            });

            const {
                successRateBreakdown,
                successRate,
                catalystCostPerAttempt,
                catalystCostPerHour,
                teaCostPerHour,
                netProfitPerAttempt,
                profitPerHour: comboProfitPerHour,
            } = combo;

            // Compute final self-return and material cost using winning combo's success rate
            const selfReturnValue = inputPrice * selfReturnRate * successRate * selfReturnCount;
            const netMaterialCost = grossMaterialCost - selfReturnValue;

            // Revenue and cost using winning combo
            const revenuePerAttempt = expectedOutputValue * successRate;
            const costPerAttempt = netMaterialCost + coinCost + catalystCostPerAttempt;

            // Per-hour totals
            const materialCostPerHour = (netMaterialCost + coinCost) * actionsPerHourWithEfficiency;
            const revenuePerHour = revenuePerAttempt * actionsPerHourWithEfficiency + alchemyBonus.totalBonusRevenue;

            const profitPerHour = comboProfitPerHour;
            const profitPerDay = calculateProfitPerDay(profitPerHour);

            // Build detailed breakdowns
            const requirementCosts = [
                {
                    itemHrid,
                    count: bulkMultiplier,
                    price: inputPrice,
                    isOutlier: inputPriceInfo.isOutlier,
                    costPerAction: netMaterialCost, // Net cost after self-return
                    costPerHour: netMaterialCost * actionsPerHourWithEfficiency,
                    enhancementLevel: 0,
                    selfReturnRate: selfReturnRate > 0 ? selfReturnRate : undefined,
                    selfReturnValue: selfReturnValue > 0 ? selfReturnValue : undefined,
                },
            ];

            // Add coin cost entry if applicable
            if (coinCost > 0) {
                requirementCosts.push({
                    itemHrid: '/items/coin',
                    count: coinCost,
                    price: 1,
                    isOutlier: false,
                    costPerAction: coinCost,
                    costPerHour: coinCost * actionsPerHourWithEfficiency,
                    enhancementLevel: 0,
                });
            }

            const dropRevenues = dropDetails.map((drop) => ({
                itemHrid: drop.itemHrid,
                count: drop.averageCount * bulkMultiplier,
                dropRate: drop.dropRate,
                effectiveDropRate: drop.dropRate,
                price: drop.price,
                isOutlier: drop.isOutlier || false,
                isEssence: false,
                isRare: false,
                isSelfReturn: drop.isSelfReturn || false,
                revenuePerAttempt: drop.expectedValue * successRate,
                revenuePerHour: drop.expectedValue * successRate * actionsPerHourWithEfficiency,
                dropsPerHour:
                    drop.averageCount * bulkMultiplier * drop.dropRate * successRate * actionsPerHourWithEfficiency,
            }));

            // Add alchemy essence and rare drops
            for (const drop of alchemyBonus.bonusDrops) {
                dropRevenues.push(drop);
            }

            const catalystCost = {
                itemHrid: combo.catalystHrid,
                price: combo.catalystPrice,
                isOutlier: combo.catalystPriceOutlier || false,
                costPerSuccess: combo.catalystPrice,
                costPerAttempt: catalystCostPerAttempt,
                costPerHour: catalystCostPerHour,
            };

            const consumableCosts = teaCostData.costs.map((cost) => ({
                itemHrid: cost.itemHrid,
                price: cost.pricePerDrink,
                isOutlier: cost.isOutlier || false,
                drinksPerHour: cost.drinksPerHour,
                costPerHour: cost.totalCost,
            }));

            const hasOutlierPrices =
                requirementCosts.some((r) => r.isOutlier) ||
                dropRevenues.some((d) => d.isOutlier) ||
                catalystCost.isOutlier ||
                consumableCosts.some((c) => c.isOutlier);

            // Return comprehensive data matching what action panel needs
            return {
                // Basic info
                actionType: 'transmute',
                itemHrid,
                enhancementLevel: 0, // Transmute doesn't care about enhancement

                // Summary totals
                profitPerHour,
                profitPerDay,
                revenuePerHour,

                // Actions and rates
                actionsPerHour: actionsPerHourWithEfficiency,
                actionTime,

                // Per-attempt economics
                materialCost: netMaterialCost, // Net cost after self-return adjustment
                grossMaterialCost,
                selfReturnValue,
                catalystPrice: combo.catalystPrice,
                costPerAttempt,
                incomePerAttempt: revenuePerAttempt,
                netProfitPerAttempt,
                profitPerAction: comboProfitPerHour / actionsPerHourWithEfficiency,

                // Per-hour costs
                materialCostPerHour,
                catalystCostPerHour,
                totalTeaCostPerHour: teaCostPerHour,

                // Detailed breakdowns
                requirementCosts,
                dropRevenues,
                catalystCost,
                consumableCosts,
                hasOutlierPrices,

                // Core stats
                successRate,
                efficiency: efficiencyDecimal,

                // Modifier breakdowns
                successRateBreakdown,
                efficiencyBreakdown,
                actionSpeedBreakdown,
                rareFindBreakdown: alchemyBonus.rareFindBreakdown,
                essenceFindBreakdown: alchemyBonus.essenceFindBreakdown,

                // Winning catalyst/tea combo indicators (for tooltip icons)
                winningCatalystHrid: combo.catalystHrid,
                winningTeaUsed: combo.teaBonus > 0,

                // Pricing info
                pricingMode,
            };
        } catch (error) {
            console.error('[AlchemyProfitCalculator] Failed to calculate transmute profit:', error);
            return null;
        }
    }

    /**
     * Calculate all applicable profits for an item
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (default 0)
     * @param {{equipment: Map, drinks: Array}|null} [actionContext=null] - Equipment/drinks to predict
     *   with (e.g. from resolveActionContext). When omitted, the live equipped setup is used.
     * @returns {Object} Object with all applicable profit calculations
     */
    calculateAllProfits(itemHrid, enhancementLevel = 0, actionContext = null) {
        const results = {};

        // Try coinify
        const coinifyProfit = this.calculateCoinifyProfit(itemHrid, enhancementLevel, false, null, actionContext);
        if (coinifyProfit) {
            results.coinify = coinifyProfit;
        }

        // Try decompose
        const decomposeProfit = this.calculateDecomposeProfit(itemHrid, enhancementLevel, false, null, actionContext);
        if (decomposeProfit) {
            results.decompose = decomposeProfit;
        }

        // Try transmute (only for base items)
        if (enhancementLevel === 0) {
            const transmuteProfit = this.calculateTransmuteProfit(itemHrid, false, null, null, actionContext);
            if (transmuteProfit) {
                results.transmute = transmuteProfit;
            }
        }

        // Try unrefine (applies at any enhancement level - it preserves the level, unlike
        // transmute which only operates on base/unenhanced items)
        const unrefineProfit = this.calculateUnrefineProfit(itemHrid, enhancementLevel, false, null, actionContext);
        if (unrefineProfit) {
            results.unrefine = unrefineProfit;
        }

        return results;
    }
}

const alchemyProfitCalculator = new AlchemyProfitCalculator();

export default alchemyProfitCalculator;
