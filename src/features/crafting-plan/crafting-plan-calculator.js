/**
 * Crafting Plan Calculator
 * Computes the optimal buy-vs-craft plan for a target item by recursively
 * comparing market price against crafting cost at each material tier.
 */

import dataManager from '../../core/data-manager.js';
import { t } from '../../core/i18n.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { getShopCoinCost } from '../../utils/game-lookups.js';
import { parseArtisanBonus, getDrinkConcentration } from '../../utils/tea-parser.js';
import { calculateActionStats } from '../../utils/action-calculator.js';
import { calculateEfficiencyMultiplier } from '../../utils/efficiency.js';
import { calculateTotalRequired, getArtisanMaterialMode } from '../../utils/material-calculator.js';

export const MAX_DEPTH = 15;

/**
 * Index all outputs once per calculation. Keep the first matching action and count,
 * including secondary outputs, in the same order as the catalog scan.
 */
function indexProductionActions() {
    const byItem = new Map();
    const actions = dataManager.getInitClientData()?.actionDetailMap;
    for (const [actionHrid, action] of Object.entries(actions || {})) {
        for (const output of action.outputItems || []) {
            if (!byItem.has(output.itemHrid)) {
                byItem.set(output.itemHrid, { actionHrid, action, outputCount: output.count || 1 });
            }
        }
    }
    return byItem;
}

/**
 * Get artisan tea material reduction bonus for an action type.
 * @param {string} actionType - e.g. '/action_types/brewing'
 * @returns {number} Reduction as decimal (e.g. 0.112 for 11.2%)
 */
export function getArtisanBonus(actionType) {
    try {
        const gameData = dataManager.getInitClientData();
        const equipment = dataManager.getEquipment();
        const itemDetailMap = gameData?.itemDetailMap || {};
        const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);
        const activeDrinks = dataManager.getActionDrinkSlots(actionType);
        return parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);
    } catch {
        return 0;
    }
}

/**
 * Compute the optimal crafting plan for an item.
 * At each node, decides whether buying from market or crafting is cheaper.
 *
 * @param {string} itemHrid - Target item
 * @param {number} quantity - How many needed
 * @param {string} [mode='ask'] - Pricing mode for market lookups
 * @param {Set} [visited] - Circular dependency guard
 * @param {Map} [memo] - Memoization cache (unit cost per itemHrid)
 * @param {number} [depth=0] - Current recursion depth
 * @param {number} [maxDepth=MAX_DEPTH] - Maximum recursion depth (1 = buy all sub-materials)
 * @param {boolean} [buyRawOnly=false] - When true, always craft items that have a recipe; only buy uncraftable items
 * @param {boolean} [forceRootCraft=false] - When true, forces the root item (depth 0) to be crafted
 * @param {number} [timeCostPerHour=0] - Gold value per hour of player time (0 = disabled)
 * @param {boolean} [skipProcessing=false] - When true, forces buy for processing actions (single input, no upgrade)
 * @param {Object} [run] - Scratch state shared only within a synchronous plan or fulfillment pass
 * @param {boolean} [run.strategyOnly] - Fulfillment probes may return the cached decision without a display tree
 * @returns {CraftingPlanNode|{strategy: string, actionHrid: string|null, unitCost: number}}
 */
export function computeBestCraftingPlan(
    itemHrid,
    quantity = 1,
    mode = 'ask',
    visited = new Set(),
    memo = new Map(),
    depth = 0,
    maxDepth = MAX_DEPTH,
    buyRawOnly = false,
    forceRootCraft = false,
    timeCostPerHour = 0,
    skipProcessing = false,
    run = {}
) {
    // Fulfillment only needs the unit decision. A cutoff can leave part of a memoized
    // recipe unresolved until a shallower visit, so keep normal expansion in that case.
    if (run.strategyOnly && !run.hitGuard && memo.has(itemHrid)) return memo.get(itemHrid);

    const itemDetails = dataManager.getItemDetails(itemHrid);
    const itemName = itemDetails?.name || itemHrid.split('/').pop();
    const isTradable = itemDetails?.isTradable ?? false;
    const artisanMode = getArtisanMaterialMode();

    // Get market buy price (min of market ask and shop cost)
    let buyPrice = null;
    let buyPriceOutlier = false;
    if (isTradable) {
        const marketPriceInfo = getItemPriceOutlierInfo(itemHrid, { mode, context: 'profit', side: 'buy' });
        if (marketPriceInfo.value !== null && marketPriceInfo.value > 0) {
            buyPrice = marketPriceInfo.value;
            buyPriceOutlier = marketPriceInfo.isOutlier;
        }
    }
    const shopCost = getShopCoinCost(itemHrid);
    if (shopCost > 0 && (buyPrice === null || shopCost < buyPrice)) {
        buyPrice = shopCost;
        buyPriceOutlier = false; // Shop cost is a fixed vendor price, never a market outlier
    }

    // Coins always cost 1 each
    if (itemHrid === '/items/coin') {
        return {
            itemHrid,
            itemName: t('craftingPlanCalculator.coinItemName'),
            quantity,
            strategy: 'buy',
            unitCost: 1,
            totalCost: quantity,
            buyPrice: 1,
            isOutlier: false,
            craftCost: null,
            actionHrid: null,
            actionsNeeded: 0,
            children: [],
        };
    }

    const planChild = (hrid, count) =>
        computeBestCraftingPlan(
            hrid,
            count,
            mode,
            visited,
            memo,
            depth + 1,
            maxDepth,
            buyRawOnly,
            forceRootCraft,
            timeCostPerHour,
            skipProcessing,
            run
        );

    const expandChildren = (decision, actions) =>
        decision.childrenTemplate.map((child) =>
            planChild(
                child.itemHrid,
                child.isUpgrade
                    ? actions
                    : calculateTotalRequired(child.basePerAction, decision.artisanBonus, actions, artisanMode)
            )
        );

    // Check memo for previously computed unit cost
    if (memo.has(itemHrid)) {
        const cachedUnitCost = memo.get(itemHrid);
        const actionsNeeded =
            cachedUnitCost.strategy === 'craft' ? Math.ceil(quantity / (cachedUnitCost.outputCount || 1)) : 0;
        return {
            itemHrid,
            itemName,
            quantity,
            strategy: cachedUnitCost.strategy,
            unitCost: cachedUnitCost.unitCost,
            totalCost: cachedUnitCost.unitCost * quantity,
            buyPrice,
            isOutlier: buyPriceOutlier,
            craftCost: cachedUnitCost.craftCost,
            actionHrid: cachedUnitCost.actionHrid,
            actionsNeeded,
            children: cachedUnitCost.strategy === 'craft' ? expandChildren(cachedUnitCost, actionsNeeded) : [],
        };
    }

    // Circular dependency or depth limit — must buy
    if (visited.has(itemHrid) || depth >= maxDepth) {
        run.hitGuard = true;
        return {
            itemHrid,
            itemName,
            quantity,
            strategy: 'buy',
            unitCost: buyPrice ?? Infinity,
            totalCost: (buyPrice ?? Infinity) * quantity,
            buyPrice,
            isOutlier: buyPriceOutlier,
            craftCost: null,
            actionHrid: null,
            actionsNeeded: 0,
            children: [],
        };
    }

    // Find production action
    run.productionByItem ??= indexProductionActions();
    const production = run.productionByItem.get(itemHrid);
    if (!production) {
        // No recipe — must buy
        const unitCost = buyPrice ?? 0;
        memo.set(itemHrid, {
            strategy: 'buy',
            unitCost,
            craftCost: null,
            actionHrid: null,
            outputCount: 1,
            childrenTemplate: [],
        });
        return {
            itemHrid,
            itemName,
            quantity,
            strategy: 'buy',
            unitCost,
            totalCost: unitCost * quantity,
            buyPrice,
            isOutlier: buyPriceOutlier,
            craftCost: null,
            actionHrid: null,
            actionsNeeded: 0,
            children: [],
        };
    }

    // Skip processing actions if flag is set
    // Processing = material conversion actions (milk → cheese, fiber → fabric, log → lumber)
    // Identified by category ending in /material or /lumber (vs equipment crafting like /feet, /crossbow)
    const isProcessingAction =
        production.action.category?.endsWith('/material') || production.action.category?.endsWith('/lumber');
    if (skipProcessing && isProcessingAction) {
        const unitCost = buyPrice ?? Infinity;
        memo.set(itemHrid, {
            strategy: 'buy',
            unitCost,
            craftCost: null,
            actionHrid: null,
            outputCount: 1,
            childrenTemplate: [],
        });
        return {
            itemHrid,
            itemName,
            quantity,
            strategy: 'buy',
            unitCost,
            totalCost: unitCost * quantity,
            buyPrice,
            isOutlier: buyPriceOutlier,
            craftCost: null,
            actionHrid: null,
            actionsNeeded: 0,
            children: [],
        };
    }

    // Recurse into crafting
    visited.add(itemHrid);
    const { actionHrid, action, outputCount } = production;
    const artisanBonus = getArtisanBonus(action.type);
    const actionsForOne = 1 / outputCount; // actions per 1 output item
    const actionsNeeded = Math.ceil(quantity / outputCount);

    let craftCostPerUnit = 0;
    const childPlans = [];
    const childrenTemplate = []; // { itemHrid, basePerAction, isUpgrade } for memo reconstruction

    // Input items (affected by artisan bonus)
    if (action.inputItems) {
        for (const input of action.inputItems) {
            const inputCountPerAction = input.count || 1;
            const qtyPerUnit = inputCountPerAction * (1 - artisanBonus) * actionsForOne;

            const inputQty = calculateTotalRequired(inputCountPerAction, artisanBonus, actionsNeeded, artisanMode);
            const childPlan = planChild(input.itemHrid, inputQty);
            childPlans.push(childPlan);
            craftCostPerUnit += childPlan.unitCost * qtyPerUnit;
            childrenTemplate.push({ itemHrid: input.itemHrid, basePerAction: inputCountPerAction, isUpgrade: false });
        }
    }

    // Upgrade item (NOT affected by artisan bonus)
    if (action.upgradeItemHrid) {
        const qtyPerUnit = actionsForOne; // 1 upgrade per action
        const upgradePlan = planChild(action.upgradeItemHrid, actionsNeeded);
        childPlans.push(upgradePlan);
        craftCostPerUnit += upgradePlan.unitCost * qtyPerUnit;
        childrenTemplate.push({ itemHrid: action.upgradeItemHrid, basePerAction: 1, isUpgrade: true });
    }

    visited.delete(itemHrid);

    // Add time cost to craft cost if enabled
    if (timeCostPerHour > 0) {
        const gameData = dataManager.getInitClientData();
        const actionDetails = gameData?.actionDetailMap?.[actionHrid];
        if (actionDetails) {
            const stats = calculateActionStats(actionDetails, {
                skills: dataManager.getSkills(),
                equipment: dataManager.getEquipment(),
                itemDetailMap: gameData.itemDetailMap,
            });
            const effMultiplier = calculateEfficiencyMultiplier(stats.totalEfficiency);
            const timePerUnit = (stats.actionTime / effMultiplier) * actionsForOne;
            craftCostPerUnit += timePerUnit * (timeCostPerHour / 3600);
        }
    }

    // Buy vs craft decision
    // When buyRawOnly is true, always craft (we only reach here if a recipe exists)
    // When forceRootCraft is true and depth === 0, always craft the root item
    const shouldBuy =
        !buyRawOnly && !(forceRootCraft && depth === 0) && buyPrice !== null && buyPrice <= craftCostPerUnit;
    const strategy = shouldBuy ? 'buy' : 'craft';
    const unitCost = shouldBuy ? buyPrice : craftCostPerUnit;

    // Cache the decision
    const decision = {
        strategy,
        unitCost,
        craftCost: craftCostPerUnit,
        actionHrid: strategy === 'craft' ? actionHrid : null,
        outputCount,
        artisanBonus,
        childrenTemplate: strategy === 'craft' ? childrenTemplate : [],
    };
    memo.set(itemHrid, decision);

    // Pricing already used the actual quantities for this branch, including upgrades.
    // Only a guard can leave a node unresolved that a later sibling may have since
    // filled in. Preserve the original memo reconstruction in that uncommon case.
    const children = shouldBuy ? [] : run.hitGuard ? expandChildren(decision, actionsNeeded) : childPlans;

    return {
        itemHrid,
        itemName,
        quantity,
        strategy,
        unitCost,
        totalCost: unitCost * quantity,
        buyPrice,
        isOutlier: buyPriceOutlier,
        craftCost: craftCostPerUnit,
        actionHrid: strategy === 'craft' ? actionHrid : null,
        actionsNeeded: strategy === 'craft' ? actionsNeeded : 0,
        children,
    };
}
