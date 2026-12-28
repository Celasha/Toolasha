/**
 * Profit Calculation Helpers
 * Pure functions for profit/rate calculations used across features
 *
 * These functions consolidate duplicated calculations from:
 * - profit-calculator.js
 * - gathering-profit.js
 * - task-profit-calculator.js
 * - action-time-display.js
 * - tooltip-prices.js
 */

import {
    SECONDS_PER_HOUR,
    HOURS_PER_DAY,
    DRINKS_PER_HOUR_BASE,
    MARKET_TAX,
    MIN_ACTION_TIME_SECONDS,
} from './profit-constants.js';
import { findProductionRecipe } from './action-output-index.js';
import { getItemPriceOutlierInfo } from './market-data.js';
import { t } from '../core/i18n.js';
import { getItemName } from './game-i18n.js';
import { getCustomPrice } from '../features/settings/custom-price-overrides.js';
import { getShopCoinCost } from './game-lookups.js';
import { getProductionCost } from '../features/enhancement/tooltip-enhancement.js';
import config from '../core/config.js';
import dataManager from '../core/data-manager.js';
import { calculateArtisanBonus } from './material-calculator.js';
import { computeBestCraftingPlan } from '../features/crafting-plan/crafting-plan-calculator.js';

/**
 * Calculate actions per hour from action time
 * @param {number} actionTimeSeconds - Time per action in seconds
 * @returns {number} Actions per hour (0 if invalid input)
 *
 * @example
 * calculateActionsPerHour(6) // Returns 600 (3600 / 6)
 * calculateActionsPerHour(0) // Returns 0 (invalid)
 */
export function calculateActionsPerHour(actionTimeSeconds) {
    if (!actionTimeSeconds || actionTimeSeconds <= 0) {
        return 0;
    }
    return SECONDS_PER_HOUR / Math.max(MIN_ACTION_TIME_SECONDS, actionTimeSeconds);
}

/**
 * Calculate effective actions per hour after efficiency
 * @param {number} actionsPerHour - Base actions per hour (without efficiency)
 * @param {number} [efficiencyMultiplier=1] - Efficiency multiplier (1 + efficiencyPercent/100)
 * @returns {number} Effective actions per hour (0 if invalid input)
 *
 * @example
 * calculateEffectiveActionsPerHour(600, 1.2) // Returns 720
 */
export function calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier = 1) {
    if (!actionsPerHour || actionsPerHour <= 0) {
        return 0;
    }
    if (!efficiencyMultiplier || efficiencyMultiplier <= 0) {
        return 0;
    }
    return actionsPerHour * efficiencyMultiplier;
}

/**
 * Calculate hours needed for a number of actions
 * @param {number} actionCount - Number of queued actions
 * @param {number} actionsPerHour - Actions per hour rate
 * @returns {number} Hours needed (0 if invalid input)
 *
 * @example
 * calculateHoursForActions(600, 600) // Returns 1
 * calculateHoursForActions(1200, 600) // Returns 2
 */
export function calculateHoursForActions(actionCount, actionsPerHour) {
    if (!actionsPerHour || actionsPerHour <= 0) {
        return 0;
    }
    return actionCount / actionsPerHour;
}

/**
 * Calculate seconds needed for a number of actions
 * @param {number} actionCount - Number of queued actions
 * @param {number} actionsPerHour - Actions per hour rate
 * @returns {number} Seconds needed (0 if invalid input)
 *
 * @example
 * calculateSecondsForActions(100, 600) // Returns 600 (100/600 * 3600)
 */
export function calculateSecondsForActions(actionCount, actionsPerHour) {
    return calculateHoursForActions(actionCount, actionsPerHour) * SECONDS_PER_HOUR;
}

/**
 * Calculate profit per action from hourly profit data
 *
 * IMPORTANT: This assumes profitPerHour already includes efficiency.
 * The formula works because:
 * - profitPerHour = actionsPerHour × efficiencyMultiplier × profitPerItem
 * - profitPerHour / actionsPerHour = efficiencyMultiplier × profitPerItem
 * - This gives profit per ATTEMPT (what the queue shows)
 *
 * @param {number} profitPerHour - Profit per hour (includes efficiency)
 * @param {number} actionsPerHour - Base actions per hour (without efficiency)
 * @returns {number} Profit per action (0 if invalid input)
 *
 * @example
 * // With 150% efficiency (2.5x), 600 actions/hr, 50 profit/item:
 * // profitPerHour = 600 × 2.5 × 50 = 75,000
 * calculateProfitPerAction(75000, 600) // Returns 125 (profit per action)
 */
export function calculateProfitPerAction(profitPerHour, actionsPerHour) {
    if (!actionsPerHour || actionsPerHour <= 0) {
        return 0;
    }
    return profitPerHour / actionsPerHour;
}

/**
 * Calculate total profit for a number of actions
 *
 * @param {number} profitPerHour - Profit per hour (includes efficiency)
 * @param {number} actionsPerHour - Base actions per hour (without efficiency)
 * @param {number} actionCount - Number of queued actions
 * @returns {number} Total profit (0 if invalid input)
 *
 * @example
 * // Queue shows "Produce 100 times" with 75,000 profit/hr and 600 actions/hr
 * calculateTotalProfitForActions(75000, 600, 100) // Returns 12,500
 */
export function calculateTotalProfitForActions(profitPerHour, actionsPerHour, actionCount) {
    const profitPerAction = calculateProfitPerAction(profitPerHour, actionsPerHour);
    return profitPerAction * actionCount;
}

/**
 * Calculate profit per day from hourly profit
 * @param {number} profitPerHour - Profit per hour
 * @returns {number} Profit per day
 *
 * @example
 * calculateProfitPerDay(10000) // Returns 240,000
 */
export function calculateProfitPerDay(profitPerHour) {
    return profitPerHour * HOURS_PER_DAY;
}

/**
 * Calculate drink consumption rate with Drink Concentration
 * @param {number} drinkConcentration - Drink Concentration stat as decimal (e.g., 0.15 for 15%)
 * @returns {number} Drinks consumed per hour
 *
 * @example
 * calculateDrinksPerHour(0)    // Returns 12 (base rate)
 * calculateDrinksPerHour(0.15) // Returns 13.8 (12 × 1.15)
 */
export function calculateDrinksPerHour(drinkConcentration = 0) {
    return DRINKS_PER_HOUR_BASE * (1 + drinkConcentration);
}

/**
 * Calculate tea consumption costs per hour
 * @param {Object} params - Tea cost inputs
 * @param {Array} params.drinkSlots - Equipped drink slots
 * @param {number} params.drinkConcentration - Drink Concentration stat as decimal
 * @param {Object} params.itemDetailMap - Item detail map for names
 * @param {Function} params.getItemPrice - Price resolver function
 * @param {Function} [params.getItemPriceOutlierInfo] - Optional outlier-aware resolver
 *   ((itemHrid, options) => {value, isOutlier}); when omitted, isOutlier is always false
 * @returns {Object} Tea costs breakdown
 */
export function calculateTeaCostsPerHour({
    drinkSlots = [],
    drinkConcentration = 0,
    itemDetailMap = {},
    getItemPrice,
    getItemPriceOutlierInfo,
}) {
    if (!Array.isArray(drinkSlots) || drinkSlots.length === 0) {
        return {
            costs: [],
            totalCostPerHour: 0,
            hasMissingPrices: false,
            hasOutlierPrices: false,
            drinksPerHour: calculateDrinksPerHour(drinkConcentration),
        };
    }

    const drinksPerHour = calculateDrinksPerHour(drinkConcentration);

    const costs = drinkSlots.reduce((entries, drink) => {
        if (!drink || !drink.itemHrid) {
            return entries;
        }

        const itemDetails = itemDetailMap[drink.itemHrid];
        const itemName = getItemName(drink.itemHrid, itemDetails?.name || 'Unknown');
        const price =
            typeof getItemPrice === 'function'
                ? getItemPrice(drink.itemHrid, { context: 'profit', side: 'buy' })
                : null;
        const isPriceMissing = price === null;
        const resolvedPrice = isPriceMissing ? 0 : price;
        const totalCost = resolvedPrice * drinksPerHour;
        const isOutlier =
            !isPriceMissing && typeof getItemPriceOutlierInfo === 'function'
                ? getItemPriceOutlierInfo(drink.itemHrid, { context: 'profit', side: 'buy' }).isOutlier
                : false;

        entries.push({
            itemHrid: drink.itemHrid,
            itemName,
            pricePerDrink: resolvedPrice,
            drinksPerHour,
            totalCost,
            missingPrice: isPriceMissing,
            isOutlier,
        });

        return entries;
    }, []);

    const totalCostPerHour = costs.reduce((sum, entry) => sum + entry.totalCost, 0);
    const hasMissingPrices = costs.some((entry) => entry.missingPrice);
    const hasOutlierPrices = costs.some((entry) => entry.isOutlier);

    return {
        costs,
        totalCostPerHour,
        hasMissingPrices,
        hasOutlierPrices,
        drinksPerHour,
    };
}

/**
 * Calculate price after marketplace tax
 * @param {number} price - Price before tax
 * @param {number} [taxRate=MARKET_TAX] - Tax rate (e.g., 0.04 for 4%)
 * @returns {number} Price after tax deduction
 *
 * @example
 * calculatePriceAfterTax(100) // Returns 96
 */
export function calculatePriceAfterTax(price, taxRate = MARKET_TAX) {
    return price * (1 - taxRate);
}

/**
 * Create a memoized price lookup closure backed by a fresh Map per calculation.
 * Caches results keyed on itemHrid + side + enhancementLevel to avoid redundant
 * market API calls within a single profit calculation pass.
 *
 * @param {Function} getItemPriceFn - Price resolver function (itemHrid, options) => number|null
 * @returns {Function} getCachedPrice(itemHrid, options) closure
 *
 * @example
 * const getCachedPrice = createPriceCache(getItemPrice);
 * const price = getCachedPrice('/items/cotton', { context: 'profit', side: 'sell' });
 */
export function createPriceCache(getItemPriceFn) {
    const priceCache = new Map();

    return function getCachedPrice(itemHrid, options) {
        const side = options?.side || '';
        const enhancementLevel = options?.enhancementLevel ?? '';
        const cacheKey = `${itemHrid}|${side}|${enhancementLevel}`;

        if (priceCache.has(cacheKey)) {
            return priceCache.get(cacheKey);
        }

        const price = getItemPriceFn(itemHrid, options);
        priceCache.set(cacheKey, price);
        return price;
    };
}

/**
 * Calculate action-based totals for production actions
 * Uses per-action base inputs (efficiency only affects time)
 *
 * @param {Object} params - Calculation parameters
 * @param {number} params.actionsCount - Number of queued actions
 * @param {number} params.actionsPerHour - Base actions per hour
 * @param {number} params.outputAmount - Items produced per action
 * @param {number} params.outputPrice - Output price per item (pre-tax)
 * @param {number} params.gourmetBonus - Gourmet bonus as decimal (e.g., 0.1 for 10%)
 * @param {Array} [params.bonusDrops] - Bonus drop entries with revenuePerAction
 * @param {Array} [params.materialCosts] - Material cost entries per action
 * @param {number} params.totalTeaCostPerHour - Tea cost per hour
 * @param {number} [params.efficiencyMultiplier=1] - Efficiency multiplier for time scaling
 * @returns {Object} Totals and time values
 */
export function calculateProductionActionTotalsFromBase({
    actionsCount,
    actionsPerHour,
    outputAmount,
    outputPrice,
    gourmetBonus,
    bonusDrops = [],
    materialCosts = [],
    totalTeaCostPerHour,
    efficiencyMultiplier = 1,
    excludeSellTax = false,
}) {
    const effectiveActionsPerHour = calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier);
    if (!effectiveActionsPerHour || effectiveActionsPerHour <= 0) {
        return {
            totalBaseItems: 0,
            totalGourmetItems: 0,
            totalBaseRevenue: 0,
            totalGourmetRevenue: 0,
            totalBonusRevenue: 0,
            totalRevenue: 0,
            totalMarketTax: 0,
            totalMaterialCost: 0,
            totalTeaCost: 0,
            totalCosts: 0,
            totalProfit: 0,
            hoursNeeded: 0,
        };
    }
    // actionsCount represents completed actions (including efficiency repeats), so no
    // additional efficiencyMultiplier scaling is needed — it's already baked into the count.
    const totalBaseItems = outputAmount * actionsCount;
    const totalGourmetItems = outputAmount * gourmetBonus * actionsCount;
    const totalBaseRevenue = totalBaseItems * outputPrice;
    const totalGourmetRevenue = totalGourmetItems * outputPrice;
    const totalBonusRevenue = bonusDrops.reduce((sum, drop) => sum + (drop.revenuePerAction || 0) * actionsCount, 0);
    const totalRevenue = totalBaseRevenue + totalGourmetRevenue + totalBonusRevenue;
    const totalMarketTax = excludeSellTax ? 0 : totalRevenue * MARKET_TAX;
    const totalMaterialCost = materialCosts.reduce((sum, material) => sum + material.totalCost * actionsCount, 0);
    const hoursNeeded = calculateHoursForActions(actionsCount, effectiveActionsPerHour);
    const totalTeaCost = totalTeaCostPerHour * hoursNeeded;
    const totalCosts = totalMaterialCost + totalTeaCost + totalMarketTax;
    const totalProfit = totalRevenue - totalCosts;

    return {
        totalBaseItems,
        totalGourmetItems,
        totalBaseRevenue,
        totalGourmetRevenue,
        totalBonusRevenue,
        totalRevenue,
        totalMarketTax,
        totalMaterialCost,
        totalTeaCost,
        totalCosts,
        totalProfit,
        hoursNeeded,
    };
}

/**
 * Calculate action-based totals for gathering actions
 * Uses per-action base inputs (efficiency only affects time)
 *
 * @param {Object} params - Calculation parameters
 * @param {number} params.actionsCount - Number of queued actions
 * @param {number} params.actionsPerHour - Base actions per hour
 * @param {Array} [params.baseOutputs] - Base outputs with revenuePerAction
 * @param {Array} [params.bonusDrops] - Bonus drop entries with revenuePerAction
 * @param {number} params.processingRevenueBonusPerAction - Processing bonus per action
 * @param {number} params.gourmetRevenueBonusPerAction - Gourmet bonus revenue per action
 * @param {number} params.drinkCostPerHour - Drink costs per hour
 * @param {number} [params.efficiencyMultiplier=1] - Efficiency multiplier for time scaling
 * @returns {Object} Totals and time values
 */
export function calculateGatheringActionTotalsFromBase({
    actionsCount,
    actionsPerHour,
    baseOutputs = [],
    bonusDrops = [],
    processingRevenueBonusPerAction,
    gourmetRevenueBonusPerAction,
    drinkCostPerHour,
    efficiencyMultiplier = 1,
    excludeSellTax = false,
}) {
    const effectiveActionsPerHour = calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier);
    if (!effectiveActionsPerHour || effectiveActionsPerHour <= 0) {
        return {
            totalBaseRevenue: 0,
            totalBonusRevenue: 0,
            totalProcessingRevenue: 0,
            totalGourmetRevenue: 0,
            totalRevenue: 0,
            totalMarketTax: 0,
            totalDrinkCost: 0,
            totalCosts: 0,
            totalProfit: 0,
            hoursNeeded: 0,
        };
    }
    const totalBaseRevenue = baseOutputs.reduce(
        (sum, output) => sum + (output.revenuePerAction || 0) * actionsCount,
        0
    );
    const totalBonusRevenue = bonusDrops.reduce((sum, drop) => sum + (drop.revenuePerAction || 0) * actionsCount, 0);
    const totalProcessingRevenue = (processingRevenueBonusPerAction || 0) * actionsCount;
    const totalGourmetRevenue = (gourmetRevenueBonusPerAction || 0) * actionsCount;
    const totalRevenue = totalBaseRevenue + totalGourmetRevenue + totalBonusRevenue + totalProcessingRevenue;
    const totalMarketTax = excludeSellTax ? 0 : totalRevenue * MARKET_TAX;
    const hoursNeeded = calculateHoursForActions(actionsCount, effectiveActionsPerHour);
    const totalDrinkCost = drinkCostPerHour * hoursNeeded;
    const totalCosts = totalDrinkCost + totalMarketTax;
    const totalProfit = totalRevenue - totalCosts;

    return {
        totalBaseRevenue,
        totalBonusRevenue,
        totalProcessingRevenue,
        totalGourmetRevenue,
        totalRevenue,
        totalMarketTax,
        totalDrinkCost,
        totalCosts,
        totalProfit,
        hoursNeeded,
    };
}

/**
 * Resolve the best available price for an item through the full resolution chain:
 * custom override → shop floor → market price → production cost fallback (+0 only - see below)
 *
 * @param {string} itemHrid - Item HRID
 * @param {Object} options - Configuration options
 * @param {number} [options.enhancementLevel=0] - Enhancement level. The production-cost fallback
 *   only ever prices a fresh +0 craft, so it's skipped for any other level - reporting `missing`
 *   instead of silently substituting a cheaper base-level cost for the level actually requested.
 * @param {string} [options.mode] - Pricing mode ('ask'|'bid'|'average')
 * @param {string} [options.context] - Context for pricing mode ('profit'|'networth')
 * @param {string} [options.side='sell'] - Transaction side ('buy'|'sell')
 * @returns {{ price: number, custom: boolean, missing: boolean }}
 */
export function resolveItemPrice(itemHrid, options = {}) {
    const { enhancementLevel = 0, mode, context, side = 'sell' } = options;

    // 1. Custom override — absolute priority
    const customPrice = getCustomPrice(itemHrid, enhancementLevel, side);
    if (customPrice !== null) {
        return { price: customPrice, custom: true, missing: false, isOutlier: false };
    }

    // 2. Market price (via getItemPriceOutlierInfo, which handles pricing mode and reports
    // whether the market-data outlier guard substituted the reference value for this price)
    const marketResult = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, mode, context, side });
    const marketPrice = marketResult.value;

    // 3. Shop price floor (buy-side only)
    if (side === 'buy') {
        const shopCost = getShopCoinCost(itemHrid);
        if (shopCost > 0 && (marketPrice === null || shopCost < marketPrice)) {
            return { price: shopCost, custom: false, missing: false, isOutlier: false };
        }
    }

    if (marketPrice !== null) {
        return { price: marketPrice, custom: false, missing: false, isOutlier: marketResult.isOutlier };
    }

    // 4. Production cost fallback - getProductionCost has no notion of enhancement level, it
    // only ever prices a fresh +0 craft. Applying it when a specific enhancementLevel was
    // requested would silently substitute the (much cheaper) base-level cost and label it
    // complete, mismatching the level actually being priced - so this fallback only applies at
    // +0, where a base craft cost genuinely is the right substitute.
    if (enhancementLevel === 0) {
        const prodCost = getProductionCost(itemHrid, mode || 'ask');
        if (prodCost > 0) {
            return { price: prodCost, custom: false, missing: false, isOutlier: false };
        }
    }

    // 5. No price found
    return { price: 0, custom: false, missing: true, isOutlier: false };
}

export default {
    // Rate conversions
    calculateActionsPerHour,
    calculateEffectiveActionsPerHour,
    calculateHoursForActions,
    calculateSecondsForActions,

    // Profit
    calculateProfitPerAction,
    calculateTotalProfitForActions,
    calculateProfitPerDay,

    // Costs
    calculateDrinksPerHour,
    calculateTeaCostsPerHour,
    calculatePriceAfterTax,
    createPriceCache,
    resolveItemPrice,

    calculateProductionActionTotalsFromBase,
    calculateGatheringActionTotalsFromBase,
};

/**
 * Rows for an upgrade item's own crafting chain, one per tier, each priced at its direct cost.
 * A tier that is cheaper to buy than craft ends the chain.
 * @param {string} itemHrid - The item whose recipe's upgrade item is expanded
 * @param {number} depth - Indent level of the first row
 * @returns {Array<{itemName: string, amount: number, askPrice: number, bidPrice: number, depth: number}>}
 */
export function getUpgradeChainRows(itemHrid, depth) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.actionDetailMap) return [];

    const action = findProductionRecipe(gameData.actionDetailMap, itemHrid, true)?.action;
    if (!action || !action.upgradeItemHrid) return [];

    const upgradeHrid = action.upgradeItemHrid;
    const upgradeDetails = dataManager.getItemDetails(upgradeHrid);
    if (!upgradeDetails) return [];

    let askPrice = resolveItemPrice(upgradeHrid, { mode: 'ask', side: 'buy' }).price;
    let bidPrice = resolveItemPrice(upgradeHrid, { mode: 'bid', side: 'buy' }).price;

    const craftAsk = getProductionCost(upgradeHrid, 'ask');
    const craftBid = getProductionCost(upgradeHrid, 'bid');
    const isCrafted = craftAsk > 0 && (askPrice === 0 || craftAsk < askPrice);

    if (isCrafted) {
        const deeperRows = getUpgradeChainRows(upgradeHrid, depth + 1);
        const deeperAsk = deeperRows.reduce((sum, row) => sum + row.askPrice * row.amount, 0);
        const deeperBid = deeperRows.reduce((sum, row) => sum + row.bidPrice * row.amount, 0);
        askPrice = craftAsk - deeperAsk;
        bidPrice = (craftBid || craftAsk) - deeperBid;
        return [
            {
                itemName: t('tooltipPrices.craftItemName', {
                    itemName: getItemName(upgradeHrid, upgradeDetails.name),
                }),
                amount: 1,
                askPrice,
                bidPrice,
                depth,
            },
            ...deeperRows,
        ];
    }

    if (craftBid > 0 && (bidPrice === 0 || craftBid < bidPrice)) bidPrice = craftBid;
    return [
        {
            itemName: t('tooltipPrices.buyItemName', { itemName: getItemName(upgradeHrid, upgradeDetails.name) }),
            amount: 1,
            askPrice,
            bidPrice,
            depth,
        },
    ];
}

/**
 * Price the materials of a craft, deciding for the upgrade item whether it is crafted or bought.
 * This is the single place that rule lives: the item tooltip's PROFIT table renders these rows and
 * `calculateTooltipCraftCost` sums them, so every tooltip that quotes a craft cost quotes the same number.
 * @param {Array<{itemHrid: string, itemName: string, amount: number, isUpgradeItem?: boolean}>} materialCosts
 * @returns {Array<Object>} The materials with `askPrice` / `bidPrice` and, for a crafted upgrade item, `subRows`
 */
export function resolveCraftMaterialRows(materialCosts) {
    return materialCosts.map((material) => {
        if (material.itemHrid === '/items/coin') {
            return { ...material, askPrice: 1, bidPrice: 1 };
        }

        let askPrice = resolveItemPrice(material.itemHrid, { mode: 'ask', side: 'buy' }).price;
        let bidPrice = resolveItemPrice(material.itemHrid, { mode: 'bid', side: 'buy' }).price;

        if (material.isUpgradeItem) {
            const craftEnabled = config.getSetting('profitCalc_craftUpgradeItems');
            const craftAsk = craftEnabled ? getProductionCost(material.itemHrid, 'ask') : 0;
            const craftBid = craftEnabled ? getProductionCost(material.itemHrid, 'bid') : 0;
            const isCrafted = craftAsk > 0 && (askPrice === 0 || craftAsk < askPrice);
            if (isCrafted) {
                // Split: show only direct inputs cost on this row, sub-rows handle deeper chain
                const subRows = getUpgradeChainRows(material.itemHrid, 1);
                const subAskTotal = subRows.reduce((sum, row) => sum + row.askPrice * row.amount, 0);
                const subBidTotal = subRows.reduce((sum, row) => sum + row.bidPrice * row.amount, 0);
                askPrice = craftAsk - subAskTotal;
                bidPrice = (craftBid || craftAsk) - subBidTotal;
                return {
                    ...material,
                    itemName: t('tooltipPrices.craftItemName', { itemName: material.itemName }),
                    askPrice,
                    bidPrice,
                    subRows,
                };
            }
            if (craftBid > 0 && (bidPrice === 0 || craftBid < bidPrice)) bidPrice = craftBid;
            return {
                ...material,
                itemName: t('tooltipPrices.buyItemName', { itemName: material.itemName }),
                askPrice,
                bidPrice,
            };
        }

        return { ...material, askPrice, bidPrice };
    });
}

/**
 * Whether tooltips quote the whole-tree craft cost (crafting sub-materials when cheaper) instead of
 * the one-level cost.
 * @returns {boolean}
 */
export function isCraftCostIncludingSubMaterials() {
    return config.getSetting('itemTooltip_craftCostSubMaterials');
}

/**
 * One-level cost to craft an item once, as the item tooltip's PROFIT table totals it: direct inputs at
 * market (reduced by Artisan Tea) plus the upgrade item, built through `resolveCraftMaterialRows`.
 * This is also the cost the profit calculator's Net per hour uses.
 * @param {string} itemHrid
 * @param {'ask'|'bid'} [mode='ask'] - Which side of the market prices the materials
 * @returns {number} Total cost, or 0 when the item has no recipe
 */
export function calculateOneLevelCraftCost(itemHrid, mode = 'ask') {
    const action = findProductionActionFor(itemHrid);
    if (!action) return 0;

    const artisanBonus = calculateArtisanBonus(action);
    const materialCosts = (action.inputItems || []).map((input) => ({
        itemHrid: input.itemHrid,
        itemName: input.itemHrid,
        amount: (input.count || input.amount || 1) * (1 - artisanBonus),
    }));
    if (action.upgradeItemHrid) {
        // Upgrade items are not affected by Artisan Tea
        materialCosts.push({
            itemHrid: action.upgradeItemHrid,
            itemName: action.upgradeItemHrid,
            amount: 1,
            isUpgradeItem: true,
        });
    }

    const priceKey = mode === 'bid' ? 'bidPrice' : 'askPrice';
    let total = 0;
    for (const material of resolveCraftMaterialRows(materialCosts)) {
        total += material[priceKey] * material.amount;
        for (const sub of material.subRows || []) {
            total += sub[priceKey] * sub.amount;
        }
    }
    return total;
}

/**
 * Whole-tree cost to craft an item once: each ingredient is bought or crafted, whichever is cheaper,
 * all the way down (the Best Crafting Plan). The item itself is always crafted. Honors the plan's
 * "buy raw only" and "no processing" settings, which decide what counts as craftable, and ignores
 * task mode and time cost, which are about the player's time and goals, not material cost.
 * @param {string} itemHrid
 * @param {'ask'|'bid'} [mode='ask']
 * @returns {number} Total cost, or 0 when the item has no recipe or cannot be priced
 */
export function calculateCraftPlanCost(itemHrid, mode = 'ask') {
    if (!findProductionActionFor(itemHrid)) return 0;

    const plan = computeBestCraftingPlan(
        itemHrid,
        1,
        mode,
        new Set(),
        new Map(),
        0,
        undefined,
        config.getSetting('actionPanel_craftingPlanBuyIntermediates'),
        true,
        0,
        config.getSetting('actionPanel_craftingPlanNoProcessing')
    );
    return Number.isFinite(plan?.totalCost) && plan.totalCost > 0 ? plan.totalCost : 0;
}

/**
 * The craft cost every tooltip quotes for an item: the whole-tree cost or the one-level cost,
 * according to `itemTooltip_craftCostSubMaterials`.
 * @param {string} itemHrid
 * @param {'ask'|'bid'} [mode='ask']
 * @returns {number} Total cost, or 0 when the item has no recipe
 */
export function calculateTooltipCraftCost(itemHrid, mode = 'ask') {
    if (isCraftCostIncludingSubMaterials()) {
        const planCost = calculateCraftPlanCost(itemHrid, mode);
        if (planCost > 0) return planCost;
    }
    return calculateOneLevelCraftCost(itemHrid, mode);
}

function findProductionActionFor(itemHrid) {
    const actionDetailMap = dataManager.getInitClientData()?.actionDetailMap;
    if (!actionDetailMap) return null;
    return findProductionRecipe(actionDetailMap, itemHrid, true)?.action || null;
}
