/**
 * Enhancement Tooltip Module
 *
 * Provides enhancement analysis for item tooltips.
 * Calculates optimal enhancement path and total costs for reaching current enhancement level.
 *
 * This module is part of Phase 2 of Option D (Hybrid Approach):
 * - Enhancement panel: Shows 20-level enhancement table
 * - Item tooltips: Shows optimal path to reach current enhancement level
 */

import { calculateEnhancement } from '../../utils/enhancement-calculator.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
const toolashaConfig = config;
import dataManager from '../../core/data-manager.js';
import { findProductionRecipe } from '../../utils/action-output-index.js';
import {
    formatLargeNumber,
    numberFormatter,
    formatKMB,
    formatKMB3Digits,
    isAbbreviationEnabled,
    formatFixed,
} from '../../utils/formatters.js';
import { getItemPrice, getItemPrices, getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { getItemName } from '../../utils/game-i18n.js';
import { parseArtisanBonus, getDrinkConcentration } from '../../utils/tea-parser.js';
import { parseItemCount } from '../../utils/number-parser.js';
import { MARKET_TAX } from '../../utils/profit-constants.js';
import marketAPI from '../../api/marketplace.js';
import marketValuesAPI from '../../api/market-values.js';
import { calculateTooltipCraftCost, isCraftCostIncludingSubMaterials } from '../../utils/profit-helpers.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import {
    getCapeBaseValue,
    getCapeBaseValueMode,
    isRefinedCape,
    isUntradableCape,
} from '../../utils/untradable-cape.js';

const _costCache = new Map();
const _chainTimeCache = new Map();
const _craftCostCache = new Map();

let cachedActionMap;
let cachedCharacterId;

function clearCostCaches() {
    _costCache.clear();
    _chainTimeCache.clear();
    _craftCostCache.clear();
    cachedActionMap = null;
}

marketAPI.on(clearCostCaches);

// A patch or character switch can invalidate previously computed costs and
// chain times before the next price event. Keep lookups local to this bundle.
function getCurrentRecipeData() {
    const gameData = dataManager.getInitClientData();
    const characterId = dataManager.getCurrentCharacterId?.();
    if (gameData?.actionDetailMap !== cachedActionMap || characterId !== cachedCharacterId) {
        clearCostCaches();
        cachedActionMap = gameData?.actionDetailMap;
        cachedCharacterId = characterId;
    }
    return gameData;
}

/**
 * Calculate optimal enhancement path for an item
 * Matches Enhancelator's algorithm exactly:
 * 1. Test all protection strategies for each level
 * 2. Pick minimum cost for each level (mixed strategies)
 * 3. Apply mirror optimization to mixed array
 *
 * @param {string} itemHrid - Item HRID (e.g., '/items/cheese_sword')
 * @param {number} currentEnhancementLevel - Current enhancement level (1-20)
 * @param {Object} config - Enhancement configuration from enhancement-config.js
 * @param {Object} [strategyStats] - Worker results indexed by item level, target, and protection level
 * @returns {Object|null} Enhancement analysis or null if not enhanceable
 */
export function calculateEnhancementPath(itemHrid, currentEnhancementLevel, config, strategyStats) {
    // Validate inputs
    if (!itemHrid || currentEnhancementLevel < 1 || currentEnhancementLevel > 20) {
        return null;
    }

    // Get item details
    const gameData = dataManager.getInitClientData();
    if (!gameData) return null;

    const itemDetails = gameData.itemDetailMap[itemHrid];
    if (!itemDetails) return null;

    // Check if item is enhanceable
    if (!itemDetails.enhancementCosts || itemDetails.enhancementCosts.length === 0) {
        return null;
    }

    const itemLevel = itemDetails.itemLevel || 1;
    const useCraftingCost = toolashaConfig.getSetting('enhanceSim_baseItemCraftingCost');
    const priceCache = new Map();
    const readPrices = (hrid) => {
        if (!priceCache.has(hrid)) priceCache.set(hrid, getItemPrices(hrid, 0));
        return priceCache.get(hrid);
    };
    const realisticPrices = new Map();
    const realisticPrice = (hrid) => {
        if (!realisticPrices.has(hrid)) realisticPrices.set(hrid, resolveRealisticBasePrice(hrid, readPrices(hrid)));
        return realisticPrices.get(hrid);
    };
    const pricing = prepareEnhancementPricing(
        itemHrid,
        itemDetails,
        gameData,
        useCraftingCost,
        currentEnhancementLevel > 2,
        readPrices,
        realisticPrice
    );

    // Step 1: Build 2D matrix like Enhancelator (all_results)
    // For each target level (1 to currentEnhancementLevel)
    // Test all protection strategies (0, 2, 3, ..., targetLevel)
    // Result: allResults[targetLevel][protectFrom] = cost data

    const allResults = [];

    for (let targetLevel = 1; targetLevel <= currentEnhancementLevel; targetLevel++) {
        const resultsForLevel = [];

        // Test "never protect" (0)
        const neverProtect = calculateCostForStrategy(targetLevel, 0, itemLevel, config, pricing, strategyStats);
        if (neverProtect) {
            resultsForLevel.push({ protectFrom: 0, ...neverProtect });
        }

        // Test all "protect from X" strategies (2 through targetLevel)
        for (let protectFrom = 2; protectFrom <= targetLevel; protectFrom++) {
            const result = calculateCostForStrategy(
                targetLevel,
                protectFrom,
                itemLevel,
                config,
                pricing,
                strategyStats
            );
            if (result) {
                resultsForLevel.push({ protectFrom, ...result });
            }
        }

        allResults.push(resultsForLevel);
    }

    // Step 2: Build target_costs and target_times arrays (minimum cost/time for each level)
    // Like Enhancelator line 451-453
    const targetCosts = new Array(currentEnhancementLevel + 1);
    const targetTimes = new Array(currentEnhancementLevel + 1);
    const targetAttempts = new Array(currentEnhancementLevel + 1);
    targetCosts[0] = pricing.levelZeroCost; // Level 0: base item
    targetTimes[0] = 0; // Level 0: no time needed
    targetAttempts[0] = 0; // Level 0: no attempts needed

    for (let level = 1; level <= currentEnhancementLevel; level++) {
        const resultsForLevel = allResults[level - 1];
        // Find the result with minimum cost
        const minResult = resultsForLevel.reduce((best, curr) => (curr.totalCost < best.totalCost ? curr : best));
        targetCosts[level] = minResult.totalCost;
        targetTimes[level] = minResult.totalTime;
        targetAttempts[level] = minResult.expectedAttempts;
    }

    const mirrorTargetCosts = targetCosts;
    const mirrorTargetTimes = targetTimes;
    const mirrorTargetAttempts = targetAttempts;

    // Step 3: Apply Philosopher's Mirror optimization (single pass, in-place)
    // Like Enhancelator lines 456-465
    const mirrorPrice = realisticPrice('/items/philosophers_mirror');
    let mirrorStartLevel = null;
    let refinedFodder = null;

    // Refined items (e.g. "Furious Spear (R)") can never be produced via Mirror combination --
    // the game only lets Transmute create a refined copy. Per the live client's
    // getPhilosophersMirrorCost formula, Mirror-protecting a refined item's enhancement always
    // consumes one NON-refined copy of its base item at (currentLevel - 1); the refined item itself
    // is never "rebuilt" from two lower copies the way ordinary (fungible) items are. That means the
    // Fibonacci multi-level cascade below -- which assumes both combine components can themselves be
    // products of earlier combines -- doesn't apply to refined items. Only the single final step
    // (fodder at targetLevel-2, primary already at targetLevel-1) is modeled here.
    const isRefined = itemHrid.includes('_refined');
    const baseItemHrid = isRefined ? itemDetails.baseItemHrids?.[0] : null;

    if (mirrorPrice > 0 && isRefined && baseItemHrid) {
        const fodderLevel = currentEnhancementLevel - 2;
        if (fodderLevel >= 0) {
            const baseItemDetails = gameData.itemDetailMap[baseItemHrid];
            const baseItemLevel = baseItemDetails?.itemLevel || itemLevel;

            let fodderCost, fodderTime, fodderAttempts;
            if (fodderLevel === 0) {
                fodderCost = useCraftingCost
                    ? Math.min(
                          getTooltipCraftCostCached(baseItemHrid) || Infinity,
                          readPrices(baseItemHrid)?.ask || Infinity
                      ) || realisticPrice(baseItemHrid)
                    : realisticPrice(baseItemHrid);
                fodderTime = 0;
                fodderAttempts = 0;
            } else if (baseItemDetails) {
                const fodderPricing = prepareEnhancementPricing(
                    baseItemHrid,
                    baseItemDetails,
                    gameData,
                    useCraftingCost,
                    fodderLevel > 2,
                    readPrices,
                    realisticPrice
                );
                const fodderResults = [];
                const neverProtect = calculateCostForStrategy(
                    fodderLevel,
                    0,
                    baseItemLevel,
                    config,
                    fodderPricing,
                    strategyStats
                );
                if (neverProtect) fodderResults.push({ protectFrom: 0, ...neverProtect });
                for (let protectFrom = 2; protectFrom <= fodderLevel; protectFrom++) {
                    const result = calculateCostForStrategy(
                        fodderLevel,
                        protectFrom,
                        baseItemLevel,
                        config,
                        fodderPricing,
                        strategyStats
                    );
                    if (result) fodderResults.push({ protectFrom, ...result });
                }
                if (fodderResults.length > 0) {
                    const bestFodder = fodderResults.reduce((best, curr) =>
                        curr.totalCost < best.totalCost ? curr : best
                    );
                    fodderCost = bestFodder.totalCost;
                    fodderTime = bestFodder.totalTime;
                    fodderAttempts = bestFodder.expectedAttempts;
                }
            }

            if (typeof fodderCost === 'number') {
                const traditionalCost = targetCosts[currentEnhancementLevel];
                const mirrorCost = targetCosts[currentEnhancementLevel - 1] + fodderCost + mirrorPrice;

                if (mirrorCost < traditionalCost) {
                    mirrorStartLevel = currentEnhancementLevel;
                    targetCosts[currentEnhancementLevel] = mirrorCost;
                    refinedFodder = { hrid: baseItemHrid, level: fodderLevel, fodderCost, fodderTime, fodderAttempts };
                }
            }
        }
    } else if (mirrorPrice > 0 && !isRefined) {
        for (let level = 3; level <= currentEnhancementLevel; level++) {
            const traditionalCost = targetCosts[level];
            const mirrorCost = targetCosts[level - 2] + targetCosts[level - 1] + mirrorPrice;

            if (mirrorCost < traditionalCost) {
                if (mirrorStartLevel === null) {
                    mirrorStartLevel = level;
                }
                targetCosts[level] = mirrorCost;
            }
        }
    }

    // Step 4: Build final result with breakdown
    const _finalCost = targetCosts[currentEnhancementLevel];

    // Find which protection strategy was optimal for final level (before mirrors)
    const finalLevelResults = allResults[currentEnhancementLevel - 1];
    const optimalTraditional = finalLevelResults.reduce((best, curr) =>
        curr.totalCost < best.totalCost ? curr : best
    );

    let optimalStrategy;

    if (refinedFodder !== null) {
        // Refined item, single-step Mirror protection: one non-refined fodder copy consumed,
        // no Fibonacci cascade (see comment above where refinedFodder is computed).
        optimalStrategy = buildRefinedMirrorResult(
            itemHrid,
            currentEnhancementLevel,
            targetCosts,
            targetTimes,
            targetAttempts,
            refinedFodder,
            optimalTraditional,
            mirrorPrice
        );
    } else if (mirrorStartLevel !== null) {
        // Mirror was used - build mirror-optimized result
        optimalStrategy = buildMirrorOptimizedResult(
            itemHrid,
            currentEnhancementLevel,
            mirrorStartLevel,
            targetCosts,
            itemHrid,
            mirrorTargetCosts,
            mirrorTargetTimes,
            mirrorTargetAttempts,
            optimalTraditional,
            mirrorPrice,
            config
        );
    } else {
        // No mirror used - return traditional result
        optimalStrategy = {
            protectFrom: optimalTraditional.protectFrom,
            label:
                optimalTraditional.protectFrom === 0
                    ? t('tooltipEnhancement.neverProtectionLabel')
                    : `+${optimalTraditional.protectFrom}`,
            expectedAttempts: optimalTraditional.expectedAttempts,
            totalTime: optimalTraditional.totalTime,
            baseCost: optimalTraditional.baseCost,
            baseAskPrice: optimalTraditional.baseAskPrice,
            baseBidPrice: optimalTraditional.baseBidPrice,
            baseAskIsCrafted: optimalTraditional.baseAskIsCrafted,
            baseBidIsCrafted: optimalTraditional.baseBidIsCrafted,
            materialCost: optimalTraditional.materialCost,
            materialBreakdown: optimalTraditional.materialBreakdown,
            protectionCost: optimalTraditional.protectionCost,
            protectionItemHrid: optimalTraditional.protectionItemHrid,
            protectionCount: optimalTraditional.protectionCount,
            protectionAskPrice: optimalTraditional.protectionAskPrice,
            protectionBidPrice: optimalTraditional.protectionBidPrice,
            totalCost: optimalTraditional.totalCost,
            usedMirror: false,
            mirrorStartLevel: null,
        };
    }

    // Calculate XP/hr for the optimal path
    let xpPerHour = null;
    let totalExpectedXP = null;
    try {
        const xpCalc = strategyStats
            ? strategyStats[itemLevel]?.[currentEnhancementLevel]?.[optimalStrategy.protectFrom]
            : calculateEnhancement({
                  enhancingLevel: config.enhancingLevel,
                  houseLevel: config.houseLevel,
                  toolBonus: config.toolBonus || 0,
                  speedBonus: config.speedBonus || 0,
                  itemLevel,
                  targetLevel: currentEnhancementLevel,
                  protectFrom: optimalStrategy.protectFrom,
                  blessedTea: config.teas.blessed,
                  guzzlingBonus: config.guzzlingBonus,
              });

        if (xpCalc && xpCalc.visitCounts && xpCalc.totalTime > 0) {
            const wisdomDecimal = (config.experienceBonus || 0) / 100;
            const xpBaseLevel = itemDetails.level || itemDetails.equipmentDetail?.levelRequirements?.[0]?.level || 0;
            let totalXP = 0;
            for (let i = 0; i < currentEnhancementLevel; i++) {
                const visits = xpCalc.visitCounts[i];
                const successRate = xpCalc.successRates[i].actualRate / 100;
                const enhMult = i === 0 ? 1.0 : i + 1;
                const successXP = Math.floor(1.4 * (1 + wisdomDecimal) * enhMult * (10 + xpBaseLevel));
                const failXP = Math.floor(successXP * 0.1);
                totalXP += visits * (successRate * successXP + (1 - successRate) * failXP);
            }
            xpPerHour = Math.round((totalXP / xpCalc.totalTime) * 3600);
            totalExpectedXP = Math.round(totalXP);
        }
    } catch {
        // XP data is optional; don't let it break the tooltip
    }

    return {
        itemHrid,
        targetLevel: currentEnhancementLevel,
        itemLevel,
        optimalStrategy,
        allStrategies: [optimalStrategy], // Only return optimal
        xpPerHour,
        totalExpectedXP,
    };
}

/**
 * Calculate cost for a single protection strategy to reach a target level
 * @private
 */
function calculateCostForStrategy(targetLevel, protectFrom, itemLevel, config, pricing, strategyStats) {
    try {
        const params = {
            enhancingLevel: config.enhancingLevel,
            houseLevel: config.houseLevel,
            toolBonus: config.toolBonus || 0,
            speedBonus: config.speedBonus || 0,
            itemLevel,
            targetLevel,
            protectFrom,
            blessedTea: config.teas.blessed,
            guzzlingBonus: config.guzzlingBonus,
        };

        // Calculate enhancement statistics
        const result = strategyStats
            ? strategyStats[itemLevel]?.[targetLevel]?.[protectFrom]
            : calculateEnhancement(params);

        if (!result || typeof result.attempts !== 'number' || typeof result.totalTime !== 'number') {
            console.error('[Enhancement Tooltip] Invalid result from calculateEnhancement:', result);
            return null;
        }

        // Calculate costs
        const costs = calculateTotalCost(result, protectFrom, pricing);

        return {
            expectedAttempts: result.attempts,
            totalTime: result.totalTime,
            ...costs,
        };
    } catch (error) {
        console.error('[Enhancement Tooltip] Strategy calculation error:', error);
        return null;
    }
}

/**
 * Build mirror-optimized result for a refined item's single protected step.
 * A refined item is a unique owned instance -- it's never "rebuilt" by combining two lower
 * copies, so (unlike buildMirrorOptimizedResult) there is no Fibonacci cascade here: exactly one
 * non-refined fodder copy is consumed, at (targetLevel - 2), while the refined item's own climb to
 * (targetLevel - 1) is shown as its own row in its own (refined) species.
 * @private
 */
function buildRefinedMirrorResult(
    itemHrid,
    targetLevel,
    targetCosts,
    targetTimes,
    targetAttempts,
    refinedFodder,
    optimalTraditional,
    mirrorPrice
) {
    const { hrid: fodderHrid, level: fodderLevel, fodderCost, fodderTime, fodderAttempts } = refinedFodder;

    const upperLevel = targetLevel - 1;
    const upperCost = targetCosts[upperLevel];
    const upperTime = targetTimes[upperLevel];
    const upperAttempts = targetAttempts[upperLevel];

    return {
        protectFrom: optimalTraditional.protectFrom,
        label:
            optimalTraditional.protectFrom === 0
                ? t('tooltipEnhancement.neverProtectionLabel')
                : t('tooltipEnhancement.fromLevelLabel', { level: optimalTraditional.protectFrom }),
        expectedAttempts: upperAttempts + fodderAttempts,
        totalTime: upperTime + fodderTime,
        baseCost: 0, // Not applicable for mirror phase
        materialCost: 0, // Not applicable for mirror phase
        protectionCost: 0, // Not applicable for mirror phase
        protectionItemHrid: null,
        protectionCount: 0,
        consumedItemsCost: upperCost + fodderCost,
        philosopherMirrorCost: mirrorPrice,
        totalCost: targetCosts[targetLevel],
        mirrorStartLevel: targetLevel,
        usedMirror: true,
        traditionalCost: optimalTraditional.totalCost,
        consumedItems: [
            {
                hrid: itemHrid,
                level: upperLevel,
                quantity: 1,
                costEach: upperCost,
                totalCost: upperCost,
            },
            {
                hrid: fodderHrid,
                level: fodderLevel,
                quantity: 1,
                costEach: fodderCost,
                totalCost: fodderCost,
            },
        ],
        mirrorCount: 1,
        consumedItemHrid: itemHrid,
    };
}

/**
 * Build mirror-optimized result with Fibonacci quantities
 * @private
 */
function buildMirrorOptimizedResult(
    itemHrid,
    targetLevel,
    mirrorStartLevel,
    targetCosts,
    consumedItemHrid,
    mirrorTargetCosts,
    mirrorTargetTimes,
    mirrorTargetAttempts,
    optimalTraditional,
    mirrorPrice,
    _config
) {
    const gameData = dataManager.getInitClientData();
    const _itemDetails = gameData.itemDetailMap[itemHrid];

    // Calculate Fibonacci quantities for consumed items
    const n = targetLevel - mirrorStartLevel;
    const numLowerTier = fib(n); // Quantity of (mirrorStartLevel - 2) items
    const numUpperTier = fib(n + 1); // Quantity of (mirrorStartLevel - 1) items
    const numMirrors = mirrorFib(n); // Quantity of Philosopher's Mirrors

    const lowerTierLevel = mirrorStartLevel - 2;
    const upperTierLevel = mirrorStartLevel - 1;

    // Get cost of one item at each level from mirrorTargetCosts (base item for refined items)
    const costLowerTier = mirrorTargetCosts[lowerTierLevel];
    const costUpperTier = mirrorTargetCosts[upperTierLevel];

    // Get time to make one item at each level from mirrorTargetTimes
    const timeLowerTier = mirrorTargetTimes[lowerTierLevel];
    const timeUpperTier = mirrorTargetTimes[upperTierLevel];

    // Get attempts to make one item at each level from mirrorTargetAttempts
    const attemptsLowerTier = mirrorTargetAttempts[lowerTierLevel];
    const attemptsUpperTier = mirrorTargetAttempts[upperTierLevel];

    // Calculate total costs for consumed items and mirrors
    const totalLowerTierCost = numLowerTier * costLowerTier;
    const totalUpperTierCost = numUpperTier * costUpperTier;
    const totalMirrorsCost = numMirrors * mirrorPrice;

    // Calculate total time for mirror strategy
    // Time = (numLowerTier × time per lower tier) + (numUpperTier × time per upper tier)
    // Mirror combinations are instant (no additional time)
    const totalTime = numLowerTier * timeLowerTier + numUpperTier * timeUpperTier;

    // Calculate total attempts for mirror strategy
    const totalAttempts = numLowerTier * attemptsLowerTier + numUpperTier * attemptsUpperTier;

    // Build consumed items array for display
    const consumedItems = [
        {
            level: lowerTierLevel,
            quantity: numLowerTier,
            costEach: costLowerTier,
            totalCost: totalLowerTierCost,
        },
        {
            level: upperTierLevel,
            quantity: numUpperTier,
            costEach: costUpperTier,
            totalCost: totalUpperTierCost,
        },
    ];

    // For mirror phase: ONLY consumed items + mirrors
    // The consumed item costs from targetCosts already include base/materials/protection
    // NO separate base/materials/protection for main item!

    return {
        protectFrom: optimalTraditional.protectFrom,
        label:
            optimalTraditional.protectFrom === 0
                ? t('tooltipEnhancement.neverProtectionLabel')
                : t('tooltipEnhancement.fromLevelLabel', { level: optimalTraditional.protectFrom }),
        expectedAttempts: totalAttempts,
        totalTime: totalTime,
        baseCost: 0, // Not applicable for mirror phase
        materialCost: 0, // Not applicable for mirror phase
        protectionCost: 0, // Not applicable for mirror phase
        protectionItemHrid: null,
        protectionCount: 0,
        consumedItemsCost: totalLowerTierCost + totalUpperTierCost,
        philosopherMirrorCost: totalMirrorsCost,
        totalCost: targetCosts[targetLevel], // Use recursive formula result for consistency
        mirrorStartLevel: mirrorStartLevel,
        usedMirror: true,
        traditionalCost: optimalTraditional.totalCost,
        consumedItems: consumedItems,
        mirrorCount: numMirrors,
        consumedItemHrid: consumedItemHrid,
    };
}

/** Resolve prices that do not depend on the target level or protection strategy. */
function prepareEnhancementPricing(
    itemHrid,
    itemDetails,
    gameData,
    useCraftingCost,
    needsProtection,
    readPrices,
    realisticPrice
) {
    let perActionCost = 0;
    const materials = [];
    if (itemDetails.enhancementCosts) {
        for (const material of itemDetails.enhancementCosts) {
            const materialDetail = gameData.itemDetailMap[material.itemHrid];
            let price;
            let bidPrice = 0;
            let askOutlier = false;
            let bidOutlier = false;

            // Special case: Trainee charms have fixed 250k price (untradeable)
            if (material.itemHrid.startsWith('/items/trainee_')) {
                price = 250000;
                bidPrice = 250000;
            } else if (material.itemHrid === '/items/coin') {
                price = 1; // Coins have face value of 1
                bidPrice = 1;
            } else {
                const marketPrice = readPrices(material.itemHrid);
                if (marketPrice) {
                    let ask = marketPrice.ask;
                    let bid = marketPrice.bid;

                    // Match MCS behavior: if one price is positive and other is negative, use positive for both
                    if (ask > 0 && bid < 0) {
                        bid = ask;
                    }
                    if (bid > 0 && ask < 0) {
                        ask = bid;
                    }

                    // MCS uses just ask for material prices
                    price = ask;
                    bidPrice = bid;
                    askOutlier = marketPrice.askOutlier;
                    bidOutlier = marketPrice.bidOutlier;
                } else {
                    // Fallback: production cost, then NPC sell price
                    price = getProductionCost(material.itemHrid, 'ask') || materialDetail?.sellPrice || 0;
                    bidPrice = getProductionCost(material.itemHrid, 'bid') || materialDetail?.sellPrice || 0;
                }
            }
            perActionCost += price * material.count;

            materials.push({
                itemHrid: material.itemHrid,
                name: materialDetail?.name || material.itemHrid,
                countPerAction: material.count,
                unitPrice: price,
                bidPrice,
                askOutlier,
                bidOutlier,
            });
        }
    }

    const craftingCostAsk = getTooltipCraftCostCached(itemHrid, 'ask');
    const craftingCostBid = getTooltipCraftCostCached(itemHrid, 'bid');
    const baseItemPrices = readPrices(itemHrid);
    const marketAsk = baseItemPrices?.ask > 0 ? baseItemPrices.ask : 0;
    const marketBid = baseItemPrices?.bid > 0 ? baseItemPrices.bid : 0;
    const protection = needsProtection
        ? findCheapestProtectionPrice(itemHrid, itemDetails, realisticPrice, useCraftingCost ? craftingCostAsk : 0)
        : null;
    const protectionPrices = protection?.itemHrid && !protection.isCrafted ? readPrices(protection.itemHrid) : null;
    const levelZeroCost = useCraftingCost
        ? Math.min(craftingCostAsk || Infinity, baseItemPrices?.ask || Infinity) || realisticPrice(itemHrid)
        : realisticPrice(itemHrid);
    // Ask drives the decision: use crafted if ask is missing OR crafted ask is cheaper
    // An untradable cape is always priced by getRealisticBaseItemPrice so the cape setting applies
    // to its base cape too (the crafting-cost helpers know nothing about it).
    const isUntradable = isUntradableCape(itemHrid);
    const askIsCrafted =
        !isUntradable && useCraftingCost && craftingCostAsk > 0 && (marketAsk === 0 || craftingCostAsk < marketAsk);
    const baseAskPrice = askIsCrafted ? craftingCostAsk : marketAsk || realisticPrice(itemHrid);
    const baseBidPrice = askIsCrafted
        ? craftingCostBid || craftingCostAsk
        : marketBid || (isUntradable ? 0 : craftingCostBid) || realisticPrice(itemHrid);
    // Outlier flags only apply when the live market value is the one actually displayed -
    // not when a crafted/fallback cost took its place instead.
    const baseAskOutlier = !askIsCrafted && marketAsk > 0 && baseItemPrices?.askOutlier;
    const baseBidOutlier = !askIsCrafted && marketBid > 0 && baseItemPrices?.bidOutlier;

    return {
        levelZeroCost,
        base: {
            baseCost: baseAskPrice,
            baseAskPrice,
            baseBidPrice,
            baseAskIsCrafted: askIsCrafted,
            baseBidIsCrafted: askIsCrafted,
            baseAskOutlier,
            baseBidOutlier,
        },
        materials,
        perActionCost,
        protection,
        protectionBidPrice: protection?.isCrafted
            ? craftingCostBid || protection.price
            : protectionPrices?.bid > 0
              ? protectionPrices.bid
              : protection?.price,
        protectionBidOutlier: protectionPrices?.bid > 0 ? protectionPrices.bidOutlier : false,
    };
}

/** Scale the prepared prices by a strategy's expected attempts and protections. */
function calculateTotalCost(pathResult, protectFrom, pricing) {
    const { base, perActionCost, materials, protection } = pricing;
    const materialCost = perActionCost * pathResult.attempts;
    const materialBreakdown = materials.map((material) => {
        const totalQuantity = material.countPerAction * pathResult.attempts;
        return { ...material, totalQuantity, totalCost: material.unitPrice * totalQuantity };
    });
    const usesProtection = protectFrom > 0 && pathResult.protectionCount > 0 && protection?.price > 0;
    const protectionCount = usesProtection ? pathResult.protectionCount : 0;
    const protectionCost = usesProtection ? protection.price * protectionCount : 0;

    return {
        ...base,
        materialCost,
        materialBreakdown,
        protectionCost,
        protectionItemHrid: usesProtection ? protection.itemHrid : null,
        protectionCount,
        protectionAskPrice: usesProtection ? protection.price : 0,
        protectionBidPrice: usesProtection ? pricing.protectionBidPrice : 0,
        protectionBidOutlier: usesProtection ? pricing.protectionBidOutlier : false,
        totalCost: base.baseCost + materialCost + protectionCost,
    };
}

/**
 * Get realistic base item price with production cost fallback
 * Matches original MWI Tools v25.0 getRealisticBaseItemPrice logic
 * @private
 */
export function getRealisticBaseItemPrice(itemHrid) {
    return resolveRealisticBasePrice(itemHrid, getItemPrices(itemHrid, 0));
}

function resolveRealisticBasePrice(itemHrid, marketPrice) {
    const ask = marketPrice?.ask > 0 ? marketPrice.ask : 0;
    const bid = marketPrice?.bid > 0 ? marketPrice.bid : 0;

    // Calculate production cost as fallback
    const productionCost = getProductionCost(itemHrid);

    // If both ask and bid exist
    if (ask > 0 && bid > 0) {
        // If ask is significantly higher than bid (>30% markup), use max(bid, production)
        if (ask / bid > 1.3) {
            return Math.max(bid, productionCost);
        }
        // Otherwise use ask (normal market)
        return ask;
    }

    // If only ask exists
    if (ask > 0) {
        // If ask is inflated compared to production, use production
        if (productionCost > 0 && ask / productionCost > 1.3) {
            return productionCost;
        }
        // Otherwise use max of ask and production
        return Math.max(ask, productionCost);
    }

    // If only bid exists, use max(bid, production)
    if (bid > 0) {
        return Math.max(bid, productionCost);
    }

    // No market data - use production cost as fallback, then the game's own reference market
    // value for items with neither a market nor a computable recipe (e.g. loot-only equipment).
    if (productionCost > 0) {
        return productionCost;
    }
    // An unrefined untradable cape has no market, recipe or reference value: use the cape setting.
    // (A refined cape always has a recipe, so its upgrade item is priced inside getProductionCost.)
    if (isUntradableCape(itemHrid) && !isRefinedCape(itemHrid)) {
        return getCapeBaseValue();
    }
    return marketValuesAPI.getValue(itemHrid, 0) || 0;
}

/**
 * Calculate production cost from crafting recipe
 * Matches original MWI Tools v25.0 getBaseItemProductionCost logic
 * @param {string} itemHrid
 * @param {'ask'|'bid'} [mode='ask'] - Pricing side to use for input materials
 * @private
 */
export function getProductionCost(itemHrid, mode = 'ask') {
    const gameData = getCurrentRecipeData();
    const cacheKey = `${itemHrid}|${mode}|${getCapeBaseValueMode()}`;
    if (_costCache.has(cacheKey)) return _costCache.get(cacheKey);
    const result = _computeProductionCost(itemHrid, mode, gameData);
    _costCache.set(cacheKey, result);
    return result;
}

function _computeProductionCost(itemHrid, mode, gameData) {
    const itemDetails = gameData?.itemDetailMap?.[itemHrid];

    if (!itemDetails || !itemDetails.name) {
        return 0;
    }

    const recipe = findProductionRecipe(gameData.actionDetailMap, itemHrid, true);
    if (!recipe) return 0;
    const { action, output } = recipe;
    const outputCount = output.count || 1;
    let totalPrice = 0;

    // Compute artisan tea reduction dynamically (same approach as material-calculator.js)
    let artisanBonus = 0;
    try {
        const equipment = dataManager.getEquipment();
        const itemDetailMap = gameData.itemDetailMap || {};
        const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);
        const activeDrinks = dataManager.getActionDrinkSlots(action.type);
        artisanBonus = parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);
    } catch {
        // Fall back to no reduction if data unavailable
    }

    // Sum up input material costs (artisan tea reduces material quantities, not upgrade items)
    if (action.inputItems) {
        for (const input of action.inputItems) {
            if (input.itemHrid === '/items/coin') {
                totalPrice += input.count * (1 - artisanBonus);
                continue;
            }
            let inputPrice = getItemPrice(input.itemHrid, { mode }) || 0;
            if (inputPrice === 0) {
                inputPrice = getProductionCost(input.itemHrid, mode);
            }
            totalPrice += inputPrice * input.count * (1 - artisanBonus);
        }
    }

    // Add upgrade item cost if this is an upgrade recipe (not affected by artisan tea)
    // Use min(market, craft) so refined items reflect the cheapest way to obtain the base item
    if (action.upgradeItemHrid) {
        const upgradeMarketPrice = getItemPrice(action.upgradeItemHrid, { mode }) || 0;
        const upgradeCraftPrice = getProductionCost(action.upgradeItemHrid, mode);
        let upgradePrice;
        if (upgradeMarketPrice > 0 && upgradeCraftPrice > 0) {
            upgradePrice = Math.min(upgradeMarketPrice, upgradeCraftPrice);
        } else {
            upgradePrice = upgradeMarketPrice || upgradeCraftPrice;
        }
        // An untradable cape has no market and no recipe; it is worth what the cape setting assumes.
        if (!(upgradePrice > 0) && isUntradableCape(action.upgradeItemHrid)) {
            upgradePrice = getCapeBaseValue();
        }
        totalPrice += upgradePrice;
    }

    return totalPrice / outputCount;
}

/**
 * Cost to craft the base item, as the item tooltip's PROFIT table shows it. Delegates to the
 * shared helper so the enhancement path's "Craft Item" and the item tooltip's total can never
 * disagree, whichever tooltip is looked at. Cached until the next price update.
 * @param {string} itemHrid
 * @param {'ask'|'bid'} [mode='ask']
 * @private
 */
function getTooltipCraftCostCached(itemHrid, mode = 'ask') {
    getCurrentRecipeData();
    const cacheKey = `${itemHrid}|${mode}|${isCraftCostIncludingSubMaterials()}`;
    if (_craftCostCache.has(cacheKey)) return _craftCostCache.get(cacheKey);

    let result = 0;
    try {
        result = calculateTooltipCraftCost(itemHrid, mode);
    } catch (error) {
        console.error('[Enhancement Tooltip] craft cost failed for', itemHrid, error);
    }

    _craftCostCache.set(cacheKey, result);
    return result;
}

/**
 * Get total crafting chain time for an item's upgrade path (recursive).
 * Sums base action times through the upgrade item chain, stopping when market is cheaper.
 * @param {string} itemHrid - Item HRID to get production chain time for
 * @returns {number} Total chain time in seconds (base times, no speed bonuses applied)
 */
export function getProductionChainTime(itemHrid) {
    const gameData = getCurrentRecipeData();
    if (_chainTimeCache.has(itemHrid)) return _chainTimeCache.get(itemHrid);
    const result = _computeProductionChainTime(itemHrid, gameData);
    _chainTimeCache.set(itemHrid, result);
    return result;
}

function _computeProductionChainTime(itemHrid, gameData) {
    if (!gameData?.actionDetailMap) return 0;

    const action = findProductionRecipe(gameData.actionDetailMap, itemHrid, true)?.action;
    if (!action || !action.baseTimeCost) return 0;

    let totalTime = action.baseTimeCost / 1e9;

    if (action.upgradeItemHrid) {
        const marketPrice = getItemPrice(action.upgradeItemHrid, { mode: 'ask' }) || 0;
        const craftPrice = getProductionCost(action.upgradeItemHrid, 'ask');
        if (craftPrice > 0 && (marketPrice === 0 || craftPrice < marketPrice)) {
            totalTime += getProductionChainTime(action.upgradeItemHrid);
        }
    }

    return totalTime;
}

/**
 * Get cheapest protection item price
 * Tests: item itself, mirror of protection, and specific protection items
 * @param {string} itemHrid
 * @param {Object} [options]
 * @param {boolean} [options.useCraftingCost=false] - Price a copy of the item itself at its crafting cost when
 *     that is cheaper than the market, the same as the base item
 * @returns {{price: number, itemHrid: string|null, isCrafted: boolean}}
 * @private
 */
export function getCheapestProtectionPrice(itemHrid, { useCraftingCost = false } = {}) {
    const gameData = dataManager.getInitClientData();
    const itemDetails = gameData.itemDetailMap[itemHrid];
    const craftingCost =
        useCraftingCost && !isUntradableCape(itemHrid) ? getTooltipCraftCostCached(itemHrid, 'ask') : 0;
    return findCheapestProtectionPrice(itemHrid, itemDetails, getRealisticBaseItemPrice, craftingCost);
}

function findCheapestProtectionPrice(itemHrid, itemDetails, realisticPrice, craftingCost) {
    // Build list of protection options: [item itself, mirror, ...specific items]
    const protectionOptions = [itemHrid, '/items/mirror_of_protection'];

    // Add specific protection items if they exist
    if (itemDetails.protectionItemHrids && itemDetails.protectionItemHrids.length > 0) {
        protectionOptions.push(...itemDetails.protectionItemHrids);
    }

    // Find cheapest option
    let cheapestPrice = Infinity;
    let cheapestItemHrid = null;
    let cheapestIsCrafted = false;
    for (const protectionHrid of protectionOptions) {
        let price = realisticPrice(protectionHrid);
        let isCrafted = false;
        if (
            protectionHrid === itemHrid &&
            !isUntradableCape(itemHrid) &&
            craftingCost > 0 &&
            (!(price > 0) || craftingCost < price)
        ) {
            price = craftingCost;
            isCrafted = true;
        }
        if (price > 0 && price < cheapestPrice) {
            cheapestPrice = price;
            cheapestItemHrid = protectionHrid;
            cheapestIsCrafted = isCrafted;
        }
    }

    return {
        price: cheapestPrice === Infinity ? 0 : cheapestPrice,
        itemHrid: cheapestItemHrid,
        isCrafted: cheapestIsCrafted,
    };
}

/**
 * Calculate the gold cost of a single enhancement attempt's consumed materials (ask-side
 * market price, through the outlier guard), including any direct coin line item in
 * enhancementCosts. Materials are consumed on every attempt regardless of success/failure, and
 * this cost is the same at every enhancement level (enhancementCosts is not level-indexed).
 * @param {Object} itemDetails - Item details containing enhancementCosts.
 * @returns {{cost: number, hasCost: boolean, costPartial: boolean, isOutlier: boolean}}
 */
export function calculatePerAttemptMaterialCost(itemDetails) {
    let cost = 0;
    let hasCost = false;
    let costPartial = false;
    let isOutlier = false;

    if (!itemDetails.enhancementCosts?.length) {
        return { cost: 0, hasCost: false, costPartial: false, isOutlier: false };
    }

    for (const material of itemDetails.enhancementCosts) {
        if (material.itemHrid === '/items/coin') {
            cost += material.count;
            hasCost = true;
            continue;
        }
        const priceInfo = getItemPriceOutlierInfo(material.itemHrid, { mode: 'ask' });
        if (priceInfo.value > 0) {
            cost += material.count * priceInfo.value;
            hasCost = true;
            if (priceInfo.isOutlier) isOutlier = true;
        } else {
            costPartial = true;
        }
    }

    return { cost, hasCost, costPartial, isOutlier };
}

/**
 * Calculate the cheapest viewer-relative expected coin cost to enhance an item directly from
 * `startLevel` to `targetLevel` (K->N), sweeping protection strategies itself and calling
 * `calculateEnhancement()` with `startLevel` set on every call. Never approximates K->N via two
 * independently-optimized 0-based totals (TLA-041 / F-04). Composed entirely from already-exported
 * primitives (`calculatePerAttemptMaterialCost`, `getCheapestProtectionPrice`, `calculateEnhancement`)
 * — it does not call `calculateEnhancementPath`/`calculateCostForStrategy`/`calculateTotalCost`, so
 * no existing consumer of this file is affected by this addition.
 * @param {string} itemHrid
 * @param {number} startLevel - Current enhancement level to start from (0 <= startLevel < targetLevel)
 * @param {number} targetLevel - Desired enhancement level
 * @param {Object} enhancingParams - Viewer's own params from getEnhancingParams()
 * @returns {{cost: number|null, complete: boolean, protectFrom: number|null, isOutlier: boolean}}
 */
export function calculateDirectEnhancementCost(itemHrid, startLevel, targetLevel, enhancingParams) {
    const gameData = dataManager.getInitClientData();
    const itemDetails = gameData?.itemDetailMap?.[itemHrid];
    if (!itemDetails?.enhancementCosts?.length) {
        return { cost: null, complete: false, protectFrom: null, isOutlier: false };
    }

    const {
        cost: perAttemptCost,
        hasCost,
        costPartial,
        isOutlier: materialIsOutlier,
    } = calculatePerAttemptMaterialCost(itemDetails);
    if (!hasCost || costPartial) {
        return { cost: null, complete: false, protectFrom: null, isOutlier: false };
    }

    const itemLevel = itemDetails.itemLevel || 1;
    const protectFromCandidates = [0];
    for (let pf = 2; pf <= targetLevel; pf++) protectFromCandidates.push(pf);

    let best = null;
    for (const protectFrom of protectFromCandidates) {
        let stats;
        try {
            stats = calculateEnhancement({
                enhancingLevel: enhancingParams.enhancingLevel,
                toolBonus: enhancingParams.toolBonus || 0,
                speedBonus: enhancingParams.speedBonus || 0,
                itemLevel,
                targetLevel,
                startLevel,
                protectFrom,
                blessedTea: enhancingParams.teas?.blessed,
                guzzlingBonus: enhancingParams.guzzlingBonus,
            });
        } catch {
            continue;
        }

        let protectionCost = 0;
        if (protectFrom > 0 && stats.protectionCount > 0) {
            // getCheapestProtectionPrice() has no outlier visibility of its own (same pre-existing
            // gap documented in equipment-resolver.js) - only the material leg can be flagged here.
            const { price } = getCheapestProtectionPrice(itemHrid);
            if (!(price > 0)) continue; // protection needed but unpriceable - strategy unusable
            protectionCost = price * stats.protectionCount;
        }

        const totalCost = perAttemptCost * stats.attempts + protectionCost;
        if (best === null || totalCost < best.cost) {
            best = { cost: totalCost, protectFrom };
        }
    }

    return best
        ? { ...best, complete: true, isOutlier: materialIsOutlier }
        : { cost: null, complete: false, protectFrom: null, isOutlier: false };
}

/**
 * Fibonacci calculation for item quantities (from Enhancelator)
 * @private
 */
function fib(n) {
    let a = 1,
        b = 1;
    for (let i = 2; i <= n; i++) {
        [a, b] = [b, a + b];
    }
    return b;
}

/**
 * Mirror Fibonacci calculation for mirror quantities (from Enhancelator)
 * @private
 */
function mirrorFib(n) {
    if (n === 0) return 1;
    let a = 1,
        b = 2;
    for (let i = 2; i <= n; i++) {
        [a, b] = [b, a + b + 1];
    }
    return b;
}

/**
 * Calculate the minimum sell price needed to cover total cost plus a target hourly rate
 * for time spent, optionally accounting for the marketplace seller tax.
 * @param {number} totalCost - Total cost to reach the enhancement level (one side: ask or bid)
 * @param {number} totalTimeSeconds - Total time spent enhancing, in seconds
 * @param {number} hourlyRate - Target coins/hour for time spent
 * @param {boolean} includeTax - Whether to gross up for the marketplace seller tax
 * @returns {number} Minimum sell price
 */
export function calculateMinimumSellPrice(totalCost, totalTimeSeconds, hourlyRate, includeTax) {
    const breakeven = totalCost + hourlyRate * (totalTimeSeconds / 3600);
    return includeTax ? breakeven / (1 - MARKET_TAX) : breakeven;
}

/**
 * Build HTML for enhancement tooltip section
 * @param {Object} enhancementData - Enhancement analysis from calculateEnhancementPath()
 * @returns {string} HTML string
 */
export function buildEnhancementTooltipHTML(enhancementData) {
    if (!enhancementData || !enhancementData.optimalStrategy) {
        return '';
    }

    const { itemHrid, targetLevel, optimalStrategy, xpPerHour, totalExpectedXP } = enhancementData;

    // Validate required fields
    if (
        typeof optimalStrategy.expectedAttempts !== 'number' ||
        typeof optimalStrategy.totalTime !== 'number' ||
        typeof optimalStrategy.materialCost !== 'number' ||
        typeof optimalStrategy.totalCost !== 'number'
    ) {
        console.error('[Enhancement Tooltip] Missing required fields in optimal strategy:', optimalStrategy);
        return '';
    }

    let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); margin-top: 8px; padding-top: 8px;">';
    html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipEnhancement.pathHeaderLine', { targetLevel })}</div>`;
    html += '<div style="font-size: 0.9em; margin-left: 8px;">';

    // Optimal strategy
    if (optimalStrategy.protectFrom === 0) {
        html += `<div>${t('tooltipEnhancement.noProtectionNeededLine', { targetLevel })}</div>`;
    } else {
        html += `<div>${t('tooltipEnhancement.protectFromLine', { label: optimalStrategy.label })}</div>`;
    }

    // Look up the localized item name instead of hardcoding the English string
    const mirrorItemName = getItemName(
        '/items/philosophers_mirror',
        dataManager.getInitClientData()?.itemDetailMap?.['/items/philosophers_mirror']?.name || "Philosopher's Mirror"
    );

    // Show Philosopher's Mirror usage if applicable
    if (optimalStrategy.usedMirror && optimalStrategy.mirrorStartLevel) {
        html +=
            '<div style="color: ' +
            config.COLOR_MIRROR +
            ';">' +
            t('tooltipEnhancement.usesMirrorFromLine', {
                mirrorName: mirrorItemName,
                level: optimalStrategy.mirrorStartLevel,
            }) +
            '</div>';
    }

    html += `<div>${t('tooltipEnhancement.expectedAttemptsLine', { value: formatLargeNumber(optimalStrategy.expectedAttempts.toFixed(1)) })}</div>`;

    // Costs table
    html += '<div style="margin-top: 8px;">';
    html += `<table style="width: 100%; border-collapse: collapse; font-size: 0.85em; color: ${config.COLOR_TOOLTIP_INFO};">`;

    // Table header
    html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
    html += `<th style="padding: 2px 4px; text-align: left;">${t('tooltipEnhancement.materialHeader')}</th>`;
    html += `<th style="padding: 2px 4px; text-align: center;">${t('tooltipEnhancement.countHeader')}</th>`;
    html += `<th style="padding: 2px 4px; text-align: right;">${t('tooltipEnhancement.askHeader')}</th>`;
    html += `<th style="padding: 2px 4px; text-align: right;">${t('tooltipEnhancement.bidHeader')}</th>`;
    html += '</tr>';

    // Hoisted so both branches can populate them and the minimum-sell section below can read them
    let totalAsk = 0;
    let totalBid = 0;

    // Check if using mirror optimization
    if (optimalStrategy.usedMirror && optimalStrategy.consumedItems && optimalStrategy.consumedItems.length > 0) {
        // Mirror-optimized breakdown
        // Calculate totals for mirror path

        // Consumed items (enhanced items at specific levels)
        const sortedConsumed = [...optimalStrategy.consumedItems]
            .filter((item) => item.quantity > 0)
            .sort((a, b) => b.level - a.level);

        const gameData = dataManager.getInitClientData();
        const fallbackHrid = optimalStrategy.consumedItemHrid ?? itemHrid;

        const consumedRows = sortedConsumed.map((item) => {
            const rowHrid = item.hrid ?? fallbackHrid;
            const rowItemDetails = gameData?.itemDetailMap[rowHrid];
            const rowItemName = getItemName(rowHrid, rowItemDetails?.name || rowHrid);
            const prices = getItemPrices(rowHrid, item.level);
            const askPrice = prices?.ask > 0 ? prices.ask : item.costEach;
            const bidPrice = prices?.bid > 0 ? prices.bid : item.costEach;
            totalAsk += askPrice * item.quantity;
            totalBid += bidPrice * item.quantity;
            const askOutlier = prices?.ask > 0 ? prices.askOutlier : false;
            const bidOutlier = prices?.bid > 0 ? prices.bidOutlier : false;
            return {
                name: rowItemName + ' +' + item.level,
                count: item.quantity,
                askPrice,
                bidPrice,
                askOutlier,
                bidOutlier,
            };
        });

        // Philosopher's Mirror row
        if (optimalStrategy.philosopherMirrorCost > 0 && optimalStrategy.mirrorCount > 0) {
            const mirrorPrices = getItemPrices('/items/philosophers_mirror', 0);
            const mirrorAsk = mirrorPrices?.ask > 0 ? mirrorPrices.ask : 0;
            const mirrorBid = mirrorPrices?.bid > 0 ? mirrorPrices.bid : 0;
            totalAsk += mirrorAsk * optimalStrategy.mirrorCount;
            totalBid += mirrorBid * optimalStrategy.mirrorCount;
            consumedRows.push({
                name: mirrorItemName,
                count: optimalStrategy.mirrorCount,
                askPrice: mirrorAsk,
                bidPrice: mirrorBid,
                askOutlier: mirrorAsk > 0 ? mirrorPrices.askOutlier : false,
                bidOutlier: mirrorBid > 0 ? mirrorPrices.bidOutlier : false,
            });
        }

        // Color total ask/bid by comparison to market price of enhanced item
        const enhancedPrices = getItemPrices(itemHrid, targetLevel);
        const totalAskColor =
            enhancedPrices?.ask > 0
                ? totalAsk < enhancedPrices.ask
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';
        const totalBidColor =
            enhancedPrices?.bid > 0
                ? totalBid < enhancedPrices.bid
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';
        const anyRowAskOutlier = consumedRows.some((row) => row.askOutlier);
        const anyRowBidOutlier = consumedRows.some((row) => row.bidOutlier);

        // Total row
        html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
        html += `<td style="padding: 2px 4px; font-weight: bold;">${t('tooltipEnhancement.totalLabel')}</td>`;
        html += '<td style="padding: 2px 4px; text-align: center;"></td>';
        html += `<td style="padding: 2px 4px; text-align: right; font-weight: bold;${totalAskColor ? ' color: ' + totalAskColor + ';' : ''}">${formatLargeNumber(totalAsk)}${buildOutlierPriceWarningIcon(anyRowAskOutlier)}</td>`;
        html += `<td style="padding: 2px 4px; text-align: right; font-weight: bold;${totalBidColor ? ' color: ' + totalBidColor + ';' : ''}">${formatLargeNumber(totalBid)}${buildOutlierPriceWarningIcon(anyRowBidOutlier)}</td>`;
        html += '</tr>';

        // Item rows
        for (const row of consumedRows) {
            html += '<tr>';
            html += `<td style="padding: 2px 4px;">${row.name}</td>`;
            html += `<td style="padding: 2px 4px; text-align: center;">${formatKMB(row.count)}</td>`;
            html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.askPrice)}${buildOutlierPriceWarningIcon(row.askOutlier)}</td>`;
            html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.bidPrice)}${buildOutlierPriceWarningIcon(row.bidOutlier)}</td>`;
            html += '</tr>';
        }
    } else {
        // Traditional (non-mirror) breakdown
        // Calculate totals
        let totalCount = 1; // Base item counts as 1
        totalAsk = optimalStrategy.baseAskPrice || optimalStrategy.baseCost;
        totalBid = optimalStrategy.baseBidPrice || optimalStrategy.baseCost;

        const rows = [];

        // Base item row
        const craftLabelKey = isCraftCostIncludingSubMaterials()
            ? 'tooltipEnhancement.craftItemPlanLabel'
            : 'tooltipEnhancement.craftItemLabel';
        const baseItemLabel = optimalStrategy.baseAskIsCrafted
            ? t(craftLabelKey)
            : t('tooltipEnhancement.buyItemLabel');
        rows.push({
            name: toolashaConfig.getSetting('enhanceSim_baseItemCraftingCost')
                ? baseItemLabel
                : t('tooltipEnhancement.baseItemLabel'),
            count: 1,
            askPrice: optimalStrategy.baseAskPrice || optimalStrategy.baseCost,
            bidPrice: optimalStrategy.baseBidPrice || optimalStrategy.baseCost,
            askOutlier: optimalStrategy.baseAskOutlier,
            bidOutlier: optimalStrategy.baseBidOutlier,
        });

        // Material rows
        if (optimalStrategy.materialBreakdown && optimalStrategy.materialBreakdown.length > 0) {
            for (const mat of optimalStrategy.materialBreakdown) {
                const count = mat.totalQuantity;
                const askPrice = mat.unitPrice;
                const bidPrice = mat.bidPrice || mat.unitPrice;
                totalCount += count;
                totalAsk += askPrice * count;
                totalBid += bidPrice * count;
                rows.push({
                    name: getItemName(mat.itemHrid, mat.name),
                    count,
                    askPrice,
                    bidPrice,
                    isCoin: mat.itemHrid === '/items/coin',
                    askOutlier: mat.askOutlier,
                    bidOutlier: mat.bidOutlier,
                });
            }
        }

        // Protection row
        if (optimalStrategy.protectionCost > 0 && optimalStrategy.protectionCount > 0) {
            const count = optimalStrategy.protectionCount;
            const askPrice = optimalStrategy.protectionAskPrice || 0;
            const bidPrice = optimalStrategy.protectionBidPrice || askPrice;
            totalCount += count;
            totalAsk += askPrice * count;
            totalBid += bidPrice * count;

            let protName = t('tooltipEnhancement.protectionLabel');
            if (optimalStrategy.protectionItemHrid) {
                const gameData = dataManager.getInitClientData();
                const protDetails = gameData?.itemDetailMap[optimalStrategy.protectionItemHrid];
                if (protDetails?.name) {
                    protName = getItemName(optimalStrategy.protectionItemHrid, protDetails.name);
                }
            }
            rows.push({ name: protName, count, askPrice, bidPrice, bidOutlier: optimalStrategy.protectionBidOutlier });
        }

        // Color total ask/bid by comparison to market price of enhanced item
        const enhancedPrices = getItemPrices(itemHrid, targetLevel);
        const totalAskColor =
            enhancedPrices?.ask > 0
                ? totalAsk < enhancedPrices.ask
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';
        const totalBidColor =
            enhancedPrices?.bid > 0
                ? totalBid < enhancedPrices.bid
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';
        const anyRowAskOutlier = rows.some((row) => row.askOutlier);
        const anyRowBidOutlier = rows.some((row) => row.bidOutlier);

        // Total row
        html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
        html += `<td style="padding: 2px 4px; font-weight: bold;">${t('tooltipEnhancement.totalLabel')}</td>`;
        html += `<td style="padding: 2px 4px; text-align: center;">${formatKMB(totalCount)}</td>`;
        html += `<td style="padding: 2px 4px; text-align: right; font-weight: bold;${totalAskColor ? ' color: ' + totalAskColor + ';' : ''}">${formatLargeNumber(totalAsk)}${buildOutlierPriceWarningIcon(anyRowAskOutlier)}</td>`;
        html += `<td style="padding: 2px 4px; text-align: right; font-weight: bold;${totalBidColor ? ' color: ' + totalBidColor + ';' : ''}">${formatLargeNumber(totalBid)}${buildOutlierPriceWarningIcon(anyRowBidOutlier)}</td>`;
        html += '</tr>';

        // Crafting Cost / Enhancing Cost subtotals - the base item row above is the crafting
        // leg; materials + protection together are the enhancing leg. Shown separately so the
        // two don't have to be mentally picked back out of the itemized rows below.
        const craftingCostAsk = optimalStrategy.baseAskPrice || optimalStrategy.baseCost;
        const craftingCostBid = optimalStrategy.baseBidPrice || optimalStrategy.baseCost;
        const enhancingCostAsk = Math.max(0, totalAsk - craftingCostAsk);
        const enhancingCostBid = Math.max(0, totalBid - craftingCostBid);

        html += '<tr>';
        html += `<td style="padding: 2px 4px;">${t('tooltipEnhancement.craftingCostSubtotalLabel')}</td>`;
        html += '<td style="padding: 2px 4px; text-align: center;"></td>';
        html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(craftingCostAsk)}</td>`;
        html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(craftingCostBid)}</td>`;
        html += '</tr>';
        html += '<tr>';
        html += `<td style="padding: 2px 4px;">${t('tooltipEnhancement.enhancingCostSubtotalLabel')}</td>`;
        html += '<td style="padding: 2px 4px; text-align: center;"></td>';
        html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(enhancingCostAsk)}</td>`;
        html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(enhancingCostBid)}</td>`;
        html += '</tr>';

        // Item rows
        for (const row of rows) {
            html += '<tr>';
            html += `<td style="padding: 2px 4px;">${row.name}</td>`;
            if (row.isCoin) {
                html += '<td style="padding: 2px 4px; text-align: center;">—</td>';
                html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.count)}</td>`;
                html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.count)}</td>`;
            } else {
                html += `<td style="padding: 2px 4px; text-align: center;">${formatKMB(row.count)}</td>`;
                html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.askPrice)}${buildOutlierPriceWarningIcon(row.askOutlier)}</td>`;
                html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(row.bidPrice)}${buildOutlierPriceWarningIcon(row.bidOutlier)}</td>`;
            }
            html += '</tr>';
        }
    }

    html += '</table>';
    html += '</div>';

    // Time estimate
    const totalSeconds = optimalStrategy.totalTime;

    if (totalSeconds < 60) {
        // Less than 1 minute: show seconds
        html += `<div>${t('tooltipEnhancement.timeSecondsLine', { value: Math.round(totalSeconds) })}</div>`;
    } else if (totalSeconds < 3600) {
        // Less than 1 hour: show minutes
        const minutes = Math.round(totalSeconds / 60);
        html += `<div>${t('tooltipEnhancement.timeMinutesLine', { value: minutes })}</div>`;
    } else if (totalSeconds < 86400) {
        // Less than 1 day: show hours
        const hours = formatFixed(totalSeconds / 3600, 1);
        html += `<div>${t('tooltipEnhancement.timeHoursLine', { value: hours })}</div>`;
    } else {
        // 1 day or more: show days
        const days = formatFixed(totalSeconds / 86400, 1);
        html += `<div>${t('tooltipEnhancement.timeDaysLine', { value: days })}</div>`;
    }

    if (xpPerHour !== null && xpPerHour > 0) {
        html += `<div style="margin-top: 4px;">${t('tooltipEnhancement.xpPerHourLine', { value: formatLargeNumber(xpPerHour) })}</div>`;
    }
    if (totalExpectedXP !== null && totalExpectedXP > 0) {
        html += `<div>${t('tooltipEnhancement.totalXpLine', { value: formatLargeNumber(totalExpectedXP) })}</div>`;
    }

    // Target hourly rate / minimum sell price (only shown when a rate is configured)
    const hourlyRate = parseItemCount(config.getSettingValue('itemTooltip_enhancingHourlyRate', ''), 0);
    if (hourlyRate > 0) {
        const includeTax = config.getSetting('itemTooltip_enhancingHourlyRateTax');
        const minSellAsk = calculateMinimumSellPrice(totalAsk, optimalStrategy.totalTime, hourlyRate, includeTax);
        const minSellBid = calculateMinimumSellPrice(totalBid, optimalStrategy.totalTime, hourlyRate, includeTax);

        const enhancedPrices = getItemPrices(itemHrid, targetLevel);
        const askColor =
            enhancedPrices?.ask > 0
                ? enhancedPrices.ask >= minSellAsk
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';
        const bidColor =
            enhancedPrices?.bid > 0
                ? enhancedPrices.bid >= minSellBid
                    ? config.COLOR_TOOLTIP_PROFIT
                    : config.COLOR_TOOLTIP_LOSS
                : '';

        html += `<div style="margin-top: 4px;">${t('tooltipEnhancement.yourRateLine', { value: formatKMB3Digits(hourlyRate) })}</div>`;
        html += `<div>${t('tooltipEnhancement.minimumSellLabel')} `;
        html += `<span${askColor ? ` style="color: ${askColor};"` : ''}>${formatKMB3Digits(minSellAsk)}</span>${t('tooltipEnhancement.askSuffixLabel')}/`;
        html += `<span${bidColor ? ` style="color: ${bidColor};"` : ''}>${formatKMB3Digits(minSellBid)}</span>${t('tooltipEnhancement.bidSuffixLabel')}`;
        html += '</div>';
    }

    html += '</div>'; // Close margin-left div
    html += '</div>'; // Close main container

    return html;
}

const MILESTONE_LEVELS = [5, 7, 10, 12];

/**
 * Build compact enhancement milestones HTML for unenhanced item tooltips
 * Shows expected cost and XP for +5, +7, +10, +12
 * @param {string} itemHrid - Item HRID
 * @param {Object} enhancementConfig - Enhancement configuration from getEnhancingParams()
 * @returns {string} HTML string, or empty string if item is not enhanceable
 */
export function buildEnhancementMilestonesHTML(itemHrid, enhancementConfig) {
    const gameData = dataManager.getInitClientData();
    if (!gameData) return '';

    const itemDetails = gameData.itemDetailMap[itemHrid];
    if (!itemDetails?.enhancementCosts?.length) return '';

    const showPrices = config.getSetting('itemTooltip_prices');
    const useKMB = isAbbreviationEnabled();
    const fmtXp = (n) =>
        n != null && n > 0 ? (useKMB ? formatLargeNumber(n, 0) : numberFormatter(Math.round(n))) : '—';
    const fmtCost = (n) =>
        n != null && n > 0 ? (useKMB ? formatLargeNumber(n) : numberFormatter(Math.round(n))) : '—';

    const rows = [];
    for (const level of MILESTONE_LEVELS) {
        const data = calculateEnhancementPath(itemHrid, level, enhancementConfig);
        if (!data) continue;

        const craftCost = fmtCost(data.optimalStrategy.baseCost);
        const enhanceCost = fmtCost(
            Math.max(0, (data.optimalStrategy.totalCost || 0) - (data.optimalStrategy.baseCost || 0))
        );
        const xp = data.totalExpectedXP !== null ? fmtXp(Math.round(data.totalExpectedXP)) : '—';

        let ask = '—';
        let bid = '—';
        if (showPrices) {
            const prices = getItemPrices(itemHrid, level);
            ask = fmtCost(prices?.ask) + buildOutlierPriceWarningIcon(prices?.ask > 0 && prices.askOutlier);
            bid = fmtCost(prices?.bid) + buildOutlierPriceWarningIcon(prices?.bid > 0 && prices.bidOutlier);
        }

        rows.push({ level, craftCost, enhanceCost, xp, ask, bid });
    }

    if (rows.length === 0) return '';

    const tdStyle = (align = 'right', color = '') =>
        `style="padding: 1px 6px; text-align: ${align};${color ? ` color: ${color};` : ''}"`;
    const thStyle = (align = 'right') =>
        `style="padding: 1px 6px; text-align: ${align}; opacity: 0.6; font-weight: normal;"`;

    let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); margin-top: 8px; padding-top: 8px;">';
    html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipEnhancement.milestonesHeaderLabel')}</div>`;
    html += '<table style="font-size: 0.9em; border-collapse: collapse; width: 100%;">';
    html += '<thead><tr>';
    html += `<th ${thStyle('left')}>${t('tooltipEnhancement.levelHeader')}</th>`;
    html += `<th ${thStyle()}>${t('tooltipEnhancement.craftCostHeader')}</th>`;
    html += `<th ${thStyle()}>${t('tooltipEnhancement.enhanceCostHeader')}</th>`;
    if (showPrices) html += `<th ${thStyle()}>${t('tooltipEnhancement.askBidHeader')}</th>`;
    html += `<th ${thStyle()}>${t('tooltipEnhancement.xpHeader')}</th>`;
    html += '</tr></thead><tbody>';

    for (const row of rows) {
        html += '<tr>';
        html += `<td ${tdStyle('left', config.COLOR_TOOLTIP_INFO)}>+${row.level}</td>`;
        html += `<td ${tdStyle('right', config.COLOR_TOOLTIP_INFO)}>${row.craftCost}</td>`;
        html += `<td ${tdStyle('right', config.COLOR_TOOLTIP_INFO)}>${row.enhanceCost}</td>`;
        if (showPrices) {
            html += `<td ${tdStyle('right', config.COLOR_TOOLTIP_INFO)}>${row.ask} / ${row.bid}</td>`;
        }
        html += `<td ${tdStyle('right', config.COLOR_XP_RATE)}>${row.xp}</td>`;
        html += '</tr>';
    }

    html += '</tbody></table>';
    html += '</div>';

    return html;
}
