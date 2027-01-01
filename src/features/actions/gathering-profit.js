/**
 * Gathering Profit Calculator
 *
 * Calculates comprehensive profit/hour for gathering actions (Foraging, Woodcutting, Milking) including:
 * - All drop table items at market prices
 * - Drink consumption costs
 * - Equipment speed bonuses
 * - Efficiency buffs (level, house, tea, equipment)
 * - Market tax
 */

import dataManager from '../../core/data-manager.js';
import config from '../../core/config.js';
import { calculateBonusRevenue } from '../../utils/bonus-revenue-calculator.js';
import { getItemPrice, getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { GATHERING_TYPES, MARKET_TAX } from '../../utils/profit-constants.js';
import { getActionEfficiencyContext } from '../../utils/efficiency.js';
import {
    calculateProfitPerAction,
    calculateProfitPerDay,
    calculateActionsPerHour,
    calculateTeaCostsPerHour,
    createPriceCache,
} from '../../utils/profit-helpers.js';
import { getItemName } from '../../utils/game-i18n.js';

/**
 * Cache for processing action conversions (inputItemHrid → conversion data)
 * Built once per game data load to avoid O(n) searches through action map
 */
let processingConversionCache = null;

/**
 * Build processing conversion cache from game data
 * @param {Object} gameData - Game data from dataManager
 * @returns {Map} Map of inputItemHrid → {outputItemHrid, conversionRatio}
 */
function buildProcessingConversionCache(gameData) {
    const cache = new Map();
    const validProcessingTypes = [
        '/action_types/cheesesmithing', // Milk → Cheese conversions
        '/action_types/crafting', // Log → Lumber conversions
        '/action_types/tailoring', // Cotton/Flax/Bamboo/Cocoon/Radiant → Fabric conversions
    ];

    for (const action of Object.values(gameData.actionDetailMap)) {
        if (!validProcessingTypes.includes(action.type)) {
            continue;
        }

        const inputItem = action.inputItems?.[0];
        const outputItem = action.outputItems?.[0];

        if (inputItem && outputItem) {
            cache.set(inputItem.itemHrid, {
                outputItemHrid: outputItem.itemHrid,
                conversionRatio: inputItem.count,
            });
        }
    }

    return cache;
}

/**
 * Calculate comprehensive profit for a gathering action
 * @param {string} actionHrid - Action HRID (e.g., "/actions/foraging/asteroid_belt")
 * @param {Object} [options={}]
 * @param {{equipment: Map, drinks: Array}|null} [options.actionContext=null] - Exact live context
 *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar. When omitted,
 *   uses the normal predictive live/saved action context.
 * @returns {Promise<Object|null>} Profit data or null if not applicable
 */
export async function calculateGatheringProfit(actionHrid, options = {}) {
    const { actionContext = null } = options;
    const gameData = dataManager.getInitClientData();
    const actionDetail = gameData.actionDetailMap[actionHrid];

    if (!actionDetail) {
        return null;
    }

    // Only process gathering actions (Foraging, Woodcutting, Milking) with drop tables
    if (!GATHERING_TYPES.includes(actionDetail.type)) {
        return null;
    }

    if (!actionDetail.dropTable) {
        return null; // No drop table - nothing to calculate
    }

    // Build processing conversion cache once (lazy initialization)
    if (!processingConversionCache) {
        processingConversionCache = buildProcessingConversionCache(gameData);
    }

    const getCachedPrice = createPriceCache(getItemPrice);
    const getCachedPriceOutlierInfo = createPriceCache(getItemPriceOutlierInfo);

    // Note: Market API is pre-loaded by caller (max-produceable.js)
    // No need to check or fetch here

    const effCtx = getActionEfficiencyContext(actionDetail, {
        isProduction: false,
        gameData,
        actionContextOverride: actionContext,
    });

    const {
        equipment,
        drinkSlots,
        drinkConcentration,
        actionTime: actualTimePerActionSec,
        speedBonus,
        gourmetBonus,
        processingBonus,
        equipmentEfficiency,
        equipmentEfficiencyItems,
        houseEfficiency,
        teaEfficiency,
        achievementEfficiency,
        personalEfficiency,
        totalGathering,
        gatheringDetails,
        efficiencyBreakdown,
        efficiencyMultiplier,
    } = effCtx;

    const abundance = effCtx.talismanEffects?.abundance || 0;
    const { totalEfficiency, levelEfficiency } = efficiencyBreakdown;
    const {
        gatheringTea = 0,
        communityGathering = 0,
        achievementGathering = 0,
        personalGathering = 0,
    } = gatheringDetails ?? {};

    const teaCostData = calculateTeaCostsPerHour({
        drinkSlots,
        drinkConcentration,
        itemDetailMap: gameData.itemDetailMap,
        getItemPrice: getCachedPrice,
        getItemPriceOutlierInfo: getCachedPriceOutlierInfo,
    });
    const drinkCostPerHour = teaCostData.totalCostPerHour;
    const drinkCosts = teaCostData.costs.map((tea) => ({
        hrid: tea.itemHrid,
        name: tea.itemName,
        priceEach: tea.pricePerDrink,
        drinksPerHour: tea.drinksPerHour,
        costPerHour: tea.totalCost,
        missingPrice: tea.missingPrice,
        isOutlier: tea.isOutlier,
    }));

    const actionsPerHour = calculateActionsPerHour(actualTimePerActionSec);

    // Calculate revenue from drop table
    // Processing happens PER ACTION (before efficiency multiplies the count)
    // So we calculate per-action outputs, then multiply by actionsPerHour and efficiency
    let baseRevenuePerHour = 0;
    let processingRevenueBonus = 0; // Track extra revenue from Processing Tea
    let processingRevenueBonusPerAction = 0; // Per-action processing revenue
    const processingConversions = []; // Track conversion details for display
    const baseOutputs = []; // Baseline outputs (before processing)
    const dropTable = actionDetail.dropTable;

    for (const drop of dropTable) {
        const { value: rawPrice, isOutlier: rawPriceOutlier } = getCachedPriceOutlierInfo(drop.itemHrid, {
            context: 'profit',
            side: 'sell',
        });
        const rawPriceMissing = rawPrice === null;
        const resolvedRawPrice = rawPrice ?? 0;
        // Apply gathering quantity bonus to drop amounts
        const baseAvgAmount = (drop.minCount + drop.maxCount) / 2;
        // Abundance triples the gathered resources when it procs
        const avgAmountPerAction = baseAvgAmount * (1 + totalGathering) * (1 + 2 * abundance);

        // Check if this item has a Processing Tea conversion (using cache for O(1) lookup)
        // Processing Tea only applies to: Milk→Cheese, Log→Lumber, Cotton/Flax/Bamboo/Cocoon/Radiant→Fabric
        const conversionData = processingConversionCache.get(drop.itemHrid);
        const processedItemHrid = conversionData?.outputItemHrid || null;
        const rawItemName = getItemName(drop.itemHrid, gameData.itemDetailMap[drop.itemHrid]?.name || 'Unknown');
        const baseItemsPerHour = actionsPerHour * drop.dropRate * avgAmountPerAction * efficiencyMultiplier;
        const baseItemsPerAction = drop.dropRate * avgAmountPerAction;
        const baseRevenuePerAction = baseItemsPerAction * resolvedRawPrice;
        const baseRevenueLine = baseItemsPerHour * resolvedRawPrice;
        baseRevenuePerHour += baseRevenueLine;

        baseOutputs.push({
            itemHrid: drop.itemHrid,
            name: rawItemName,
            itemsPerHour: baseItemsPerHour,
            itemsPerAction: baseItemsPerAction,
            dropRate: drop.dropRate,
            priceEach: resolvedRawPrice,
            revenuePerHour: baseRevenueLine,
            revenuePerAction: baseRevenuePerAction,
            missingPrice: rawPriceMissing,
            isOutlier: rawPriceOutlier,
        });

        if (processedItemHrid && processingBonus > 0) {
            // Get conversion ratio from cache (e.g., 1 Milk → 1 Cheese)
            const conversionRatio = conversionData.conversionRatio;

            // Processing Tea check happens per action. If it procs, the whole drop converts at the
            // conversion ratio; a leftover item still yields one with proportional chance, so the
            // expected output is linear in the drop size and no raw items remain.
            const processedPerAction = processingBonus * (avgAmountPerAction / conversionRatio);

            const { value: processedPrice, isOutlier: processedPriceOutlier } = getCachedPriceOutlierInfo(
                processedItemHrid,
                {
                    context: 'profit',
                    side: 'sell',
                }
            );
            const processedPriceMissing = processedPrice === null;
            const resolvedProcessedPrice = processedPrice ?? 0;

            const processedItemsPerHour = actionsPerHour * drop.dropRate * processedPerAction * efficiencyMultiplier;
            const processedItemsPerAction = drop.dropRate * processedPerAction;

            // Track processing details
            const processedItemName = getItemName(
                processedItemHrid,
                gameData.itemDetailMap[processedItemHrid]?.name || 'Unknown'
            );

            // Value gain per conversion = cheese value - cost of milk used
            const costOfMilkUsed = conversionRatio * resolvedRawPrice;
            const valueGainPerConversion = resolvedProcessedPrice - costOfMilkUsed;
            const revenueFromConversion = processedItemsPerHour * valueGainPerConversion;
            const rawConsumedPerHour = processedItemsPerHour * conversionRatio;
            const rawConsumedPerAction = processedItemsPerAction * conversionRatio;

            processingRevenueBonus += revenueFromConversion;
            processingRevenueBonusPerAction += processedItemsPerAction * valueGainPerConversion;
            processingConversions.push({
                rawItem: rawItemName,
                processedItem: processedItemName,
                valueGain: valueGainPerConversion,
                conversionsPerHour: processedItemsPerHour,
                conversionsPerAction: processedItemsPerAction,
                rawConsumedPerHour,
                rawConsumedPerAction,
                rawPriceEach: resolvedRawPrice,
                processedPriceEach: resolvedProcessedPrice,
                revenuePerHour: revenueFromConversion,
                revenuePerAction: processedItemsPerAction * valueGainPerConversion,
                missingPrice: rawPriceMissing || processedPriceMissing,
                isOutlier: rawPriceOutlier || processedPriceOutlier,
            });
        }
    }

    // Calculate bonus revenue from essence and rare find drops
    const bonusRevenue = calculateBonusRevenue(actionDetail, actionsPerHour, equipment, gameData.itemDetailMap);

    // Apply efficiency multiplier to bonus revenue (efficiency repeats the action, including bonus rolls)
    const efficiencyBoostedBonusRevenue = bonusRevenue.totalBonusRevenue * efficiencyMultiplier;

    const revenuePerHour = baseRevenuePerHour + processingRevenueBonus + efficiencyBoostedBonusRevenue;

    const hasMissingPrices =
        drinkCosts.some((drink) => drink.missingPrice) ||
        baseOutputs.some((output) => output.missingPrice) ||
        processingConversions.some((conversion) => conversion.missingPrice) ||
        (bonusRevenue?.hasMissingPrices ?? false);

    const hasOutlierPrices =
        drinkCosts.some((drink) => drink.isOutlier) ||
        baseOutputs.some((output) => output.isOutlier) ||
        processingConversions.some((conversion) => conversion.isOutlier);

    // Calculate market tax (percentage of gross revenue) - skipped when producing for personal
    // use (excludeSellTax), since the output is never actually sold.
    const excludeSellTax = config.getSettingValue('profitCalc_excludeSellTax', false);
    const marketTax = excludeSellTax ? 0 : revenuePerHour * MARKET_TAX;

    // Calculate net profit (revenue - market tax - drink costs)
    const profitPerHour = revenuePerHour - marketTax - drinkCostPerHour;

    return {
        profitPerHour,
        profitPerAction: calculateProfitPerAction(profitPerHour, actionsPerHour * efficiencyMultiplier), // Profit per action
        profitPerDay: calculateProfitPerDay(profitPerHour), // Profit per day
        revenuePerHour,
        marketTax,
        excludeSellTax,
        drinkCostPerHour,
        drinkCosts, // Array of individual drink costs {name, priceEach, costPerHour}
        actionsPerHour, // Base actions per hour (without efficiency)
        baseOutputs, // Display-only base outputs {name, itemsPerHour, dropRate, priceEach, revenuePerHour}
        gourmetBonuses: [],
        totalEfficiency, // Total efficiency percentage
        efficiencyMultiplier, // Efficiency as multiplier (1 + totalEfficiency / 100)
        speedBonus,
        bonusRevenue, // Essence and rare find details
        gourmetBonus, // Gourmet bonus percentage
        processingBonus, // Processing Tea chance (as decimal)
        abundance: abundance, // Abundance talisman chance
        processingRevenueBonus, // Extra revenue from Processing conversions
        processingConversions, // Array of conversion details {rawItem, processedItem, valueGain}
        processingRevenueBonusPerAction, // Processing bonus per action
        gourmetRevenueBonus: 0,
        gourmetRevenueBonusPerAction: 0,
        gatheringQuantity: totalGathering, // Total gathering quantity bonus (as decimal) - renamed for display consistency
        hasMissingPrices,
        hasOutlierPrices,
        details: {
            levelEfficiency,
            houseEfficiency,
            teaEfficiency,
            equipmentEfficiency,
            equipmentEfficiencyItems,
            achievementEfficiency,
            personalEfficiency,
            gourmetBonus,
            communityBuffQuantity: communityGathering, // Community Buff component (as decimal)
            gatheringTeaBonus: gatheringTea, // Gathering Tea component (as decimal)
            achievementGathering: achievementGathering, // Achievement Tier component (as decimal)
            personalGathering: personalGathering, // Personal buff (seal) component (as decimal)
        },
    };
}
