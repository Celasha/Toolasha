/**
 * Networth Calculator
 * Calculates total character networth including:
 * - Equipped items
 * - Inventory items
 * - Market listings
 * - Houses (all 17)
 * - Abilities (equipped + others)
 */

import dataManager from '../../core/data-manager.js';
import marketAPI from '../../api/marketplace.js';
import marketValuesAPI from '../../api/market-values.js';
import { applyOutlierGuardToPriceCache } from '../../utils/price-cache-outlier-guard.js';
import { t } from '../../core/i18n.js';
import { calculateAbilityCost } from '../../utils/ability-cost-calculator.js';
import { calculateHouseBuildCost } from '../../utils/house-cost-calculator.js';
import { calculateEnhancementPath } from '../enhancement/tooltip-enhancement.js';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import { isUntradableCape } from '../../utils/untradable-cape.js';
import { getUntradableCapeValue } from '../enhancement/untradable-cape-value.js';
import { calculateTaskTokenValue } from '../tasks/task-profit-calculator.js';
import {
    calculateDungeonTokenValue,
    calculateLabyrinthItemValue,
    LABYRINTH_VALUED_HRIDS,
} from '../../utils/token-valuation.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import config from '../../core/config.js';
import networthCache from './networth-cache.js';
import { getItemPrice, getItemPrices, getMarketPriceCacheKey } from '../../utils/market-data.js';
import { calculateEnhancementStatsBatch, calculateItemValueBatch } from '../../utils/networth-worker-manager.js';
import { DUNGEON_CHEST_CHEST_KEYS } from '../combat-stats/combat-stats-calculator.js';
import { getKeyPriceInfo } from '../../utils/dungeon-key-cost.js';
import { getShopCoinCost } from '../../utils/game-lookups.js';
import { isExcluded, getExclusions } from './networth-exclusions.js';
import loadoutState from '../../core/loadout-state.js';
import { MARKET_TAX, COWBELL_BAG_HRID, COWBELL_BAG_TAX } from '../../utils/profit-constants.js';
import {
    buildCheapestPerCredit,
    getGuildCreditValue,
    GUILD_CREDIT_HRIDS,
    GUILD_TOKEN_HRID,
} from '../../utils/guild-credit-conversion.js';
import { getItemName, getAbilityName, getHouseRoomName, getItemCategoryName } from '../../utils/game-i18n.js';

// Net Worth owns these tables. Other consumers still build their own with their own exclusions.
const guildCreditTables = new WeakMap();

function getCachedGuildCreditTable(itemDetailMap, excludeToken) {
    const priceKey = getMarketPriceCacheKey();
    let entry = guildCreditTables.get(itemDetailMap);
    if (!entry || !priceKey.every((input, i) => Object.is(input, entry.priceKey[i]))) {
        entry = { priceKey };
        guildCreditTables.set(itemDetailMap, entry);
    }
    const key = excludeToken ? 'held' : 'shrine';
    entry[key] ??= buildCheapestPerCredit(itemDetailMap, excludeToken ? [GUILD_TOKEN_HRID] : []);
    return entry[key];
}

/**
 * Translated display label for a guild shrine hrid, mirroring the labels already
 * used by src/features/guild/guild-credit-value.js (guildCreditValue.shrine* keys).
 * Built at call time (not module scope) so it stays correct if the locale changes.
 * @param {string} shrineHrid - e.g. '/guild_shrines/force'
 * @returns {string|undefined}
 */
function getGuildShrineLabel(shrineHrid) {
    const labels = {
        '/guild_shrines/force': t('guildCreditValue.shrineForce'),
        '/guild_shrines/tempo': t('guildCreditValue.shrineTempo'),
        '/guild_shrines/rarity': t('guildCreditValue.shrineRarity'),
        '/guild_shrines/scholar': t('guildCreditValue.shrineScholar'),
        '/guild_shrines/spirit': t('guildCreditValue.shrineSpirit'),
    };
    return labels[shrineHrid];
}

/**
 * Calculate the value of a single item
 * @param {Object} item - Item data {itemHrid, enhancementLevel, count}
 * @param {Map} priceCache - Optional price cache from getPricesBatch()
 * @param {Function} [getCreditTable] - Lazy Guild Credit conversion table shared by this pass
 * @param {Object} [strategyStats] - Precomputed enhancement strategy results from a worker
 * @returns {number} Total value in coins
 */
export async function calculateItemValue(item, priceCache = null, getCreditTable, strategyStats) {
    const { itemHrid, enhancementLevel = 0, count = 1 } = item;

    // Untradable capes have no market: value them at base value + refinement + the average cost of
    // enhancing them with the player's own stats. Not in networthCache - that is only invalidated by
    // market data, while this depends on current gear too; getUntradableCapeValue keeps its own cache.
    if (isUntradableCape(itemHrid)) {
        return (getUntradableCapeValue(itemHrid, enhancementLevel) ?? 0) * count;
    }

    let itemValue = 0;

    // Check if high enhancement cost mode is enabled
    const useHighEnhancementCost = config.getSetting('networth_highEnhancementUseCost');
    const minLevel = config.getSetting('networth_highEnhancementMinLevel') || 13;

    // For enhanced items (1+)
    if (enhancementLevel >= 1) {
        // For high enhancement levels, use cost instead of market price (if enabled)
        if (useHighEnhancementCost && enhancementLevel >= minLevel) {
            // Check cache first
            const cachedCost = networthCache.get(itemHrid, enhancementLevel);
            if (cachedCost !== null) {
                itemValue = cachedCost;
            } else {
                // Calculate enhancement cost (ignore market price)
                const enhancementParams = getEnhancingParams();
                const enhancementPath = calculateEnhancementPath(
                    itemHrid,
                    enhancementLevel,
                    enhancementParams,
                    strategyStats
                );

                if (enhancementPath && enhancementPath.optimalStrategy) {
                    itemValue = enhancementPath.optimalStrategy.totalCost;
                    // Cache the result
                    networthCache.set(itemHrid, enhancementLevel, itemValue);
                } else {
                    // Enhancement calculation failed, fallback to base item price
                    console.warn('[Networth] Enhancement calculation failed for:', itemHrid, '+' + enhancementLevel);
                    itemValue = getMarketPrice(itemHrid, 0, priceCache, getCreditTable);
                }
            }
        } else {
            // Normal logic for lower enhancement levels: try market price first, then calculate
            const marketPrice = getMarketPrice(itemHrid, enhancementLevel, priceCache, getCreditTable);

            if (marketPrice > 0) {
                itemValue = marketPrice;
            } else {
                // No market data, calculate enhancement cost
                const cachedCost = networthCache.get(itemHrid, enhancementLevel);
                if (cachedCost !== null) {
                    itemValue = cachedCost;
                } else {
                    const enhancementParams = getEnhancingParams();
                    const enhancementPath = calculateEnhancementPath(
                        itemHrid,
                        enhancementLevel,
                        enhancementParams,
                        strategyStats
                    );

                    if (enhancementPath && enhancementPath.optimalStrategy) {
                        itemValue = enhancementPath.optimalStrategy.totalCost;
                        networthCache.set(itemHrid, enhancementLevel, itemValue);
                    } else {
                        console.warn(
                            '[Networth] Enhancement calculation failed for:',
                            itemHrid,
                            '+' + enhancementLevel
                        );
                        itemValue = getMarketPrice(itemHrid, 0, priceCache, getCreditTable);
                    }
                }
            }
        }
    } else {
        // Unenhanced items: use market price or crafting cost
        itemValue = getMarketPrice(itemHrid, enhancementLevel, priceCache, getCreditTable);
    }

    return itemValue * count;
}

/**
 * Get market price for an item
 * @param {string} itemHrid - Item HRID
 * @param {number} enhancementLevel - Enhancement level
 * @param {Map} priceCache - Optional price cache from getPricesBatch()
 * @param {Function} [getCreditTable] - Lazy Guild Credit conversion table
 * @returns {number} Price per item (uses networth pricing mode setting)
 */
function getMarketPrice(itemHrid, enhancementLevel, priceCache = null, getCreditTable) {
    // Special handling for currencies
    const currencyValue = calculateCurrencyValue(itemHrid, getCreditTable);
    if (currencyValue !== null) {
        return currencyValue;
    }

    // Determine which price field to use based on networth pricing mode
    const pricingMode = config.getSettingValue('networth_pricingMode') || 'ask';

    let prices;

    // Use cache if provided, otherwise fetch directly
    if (priceCache) {
        const key = `${itemHrid}:${enhancementLevel}`;
        prices = priceCache.get(key);
    } else {
        prices = getItemPrices(itemHrid, enhancementLevel);
    }

    // Try selected pricing mode first
    const price = prices?.[pricingMode];
    if (price && price > 0) {
        return price;
    }

    // No valid price - try fallbacks (only for base items)
    // Enhanced items should calculate via enhancement path, not crafting cost
    if (enhancementLevel === 0) {
        // Check if it's an openable container (crates, caches, chests)
        const itemDetails = dataManager.getItemDetails(itemHrid);
        if (itemDetails?.isOpenable && expectedValueCalculator.isInitialized) {
            const evData = expectedValueCalculator.calculateExpectedValue(itemHrid);
            if (evData && evData.expectedValue > 0) {
                let netValue = evData.expectedValue;

                // Deduct chest key cost for dungeon chests
                const chestKeyHrid = DUNGEON_CHEST_CHEST_KEYS[itemHrid];
                if (chestKeyHrid) {
                    netValue -= getKeyPriceInfo(chestKeyHrid).price ?? 0;
                }

                return netValue;
            }
        }

        // Try crafting cost as fallback
        const craftingCost = calculateCraftingCost(itemHrid, getCreditTable);
        if (craftingCost > 0) {
            return craftingCost;
        }

        // Try shop cost as final fallback (for shop-only items)
        const shopCost = getShopCoinCost(itemHrid);
        if (shopCost > 0) {
            return shopCost;
        }

        // Still nothing - fall back to the game's own reference market value. Enhanced items
        // deliberately do NOT reach this: calculateItemValue() already recomputes their value via
        // the enhancement path (replacement cost) whenever this returns 0, which is a more
        // accurate estimate than this generic reference value would be.
        const referenceValue = marketValuesAPI.getValue(itemHrid, 0);
        if (referenceValue && referenceValue > 0) {
            return referenceValue;
        }
    }

    return 0;
}

/**
 * Calculate value for currency items
 * @param {string} itemHrid - Item HRID
 * @param {Function} [getCreditTable] - Lazy Guild Credit conversion table
 * @returns {number|null} Currency value per unit, or null if not a currency
 */
function calculateCurrencyValue(itemHrid, getCreditTable) {
    // Coins: Face value (1 coin = 1 value)
    if (itemHrid === '/items/coin') {
        return 1;
    }

    // Cowbells: Market value of Bag of 10 Cowbells / 10 (if enabled)
    if (itemHrid === '/items/cowbell') {
        // Check if cowbells should be included in net worth
        const includeCowbells = config.getSetting('networth_includeCowbells');
        if (!includeCowbells) {
            return null; // Don't include cowbells in net worth
        }

        const pricingMode = config.getSettingValue('networth_pricingMode') || 'ask';
        const bagPrice = getItemPrice('/items/bag_of_10_cowbells', { mode: pricingMode }) || 0;
        if (bagPrice > 0) {
            return bagPrice / 10;
        }
        // Fallback: vendor value
        return 100000;
    }

    // Guild Credits: cheapest tradeable item that converts into the credit (opt-out setting)
    if (GUILD_CREDIT_HRIDS.has(itemHrid)) {
        if (config.getSetting('networth_includeGuildCredits') === false) {
            return null;
        }
        const side = (config.getSettingValue('networth_pricingMode') || 'ask') === 'bid' ? 'buy' : 'sell';
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap;
        const credit = getGuildCreditValue(itemHrid, itemDetailMap, side, getCreditTable?.(itemDetailMap));
        return credit ? credit.value : null;
    }

    // Labyrinth Tokens and scrolls: best gold per token in the Labyrinth shop (opt-out setting).
    // Off, or no data, leaves them to the ordinary pricing below, as before.
    if (LABYRINTH_VALUED_HRIDS.has(itemHrid) && config.getSetting('networth_includeLabyrinthValues') !== false) {
        return calculateLabyrinthItemValue(itemHrid)?.value ?? null;
    }

    // Task Tokens: Expected value from Task Shop chests
    if (itemHrid === '/items/task_token') {
        const includeTaskTokens = config.getSetting('networth_includeTaskTokens');
        if (includeTaskTokens === false) {
            return null; // Don't include task tokens in net worth
        }

        const tokenData = calculateTaskTokenValue();
        if (tokenData && tokenData.tokenValue > 0) {
            return tokenData.tokenValue;
        }
        // Fallback if market data not loaded: 30K (approximate)
        return 30000;
    }

    // Dungeon tokens: Best market value per token approach
    // Calculate based on best shop item value (similar to task tokens)
    // Uses profitCalc_pricingMode which defaults to 'hybrid' (ask price)
    // Note: uses the outlier-guard clamped value for correctness, but doesn't thread isOutlier
    // into the per-item breakdown here - that breakdown's outlier flags come from a separate
    // batch ask/bid priceCache check (applyOutlierGuardToPriceCache) that dungeon tokens never
    // populate, since they have no direct market price of their own.
    if (itemHrid === '/items/chimerical_token') {
        return calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null)?.value || 0;
    }
    if (itemHrid === '/items/sinister_token') {
        return calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null)?.value || 0;
    }
    if (itemHrid === '/items/enchanted_token') {
        return calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null)?.value || 0;
    }
    if (itemHrid === '/items/pirate_token') {
        return calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null)?.value || 0;
    }
    if (itemHrid === '/items/constellation_token') {
        return calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null)?.value || 0;
    }

    return null; // Not a currency
}

/**
 * Calculate crafting cost for an item (simple version without efficiency bonuses)
 * Applies Artisan Tea reduction (0.9x) to input materials
 * @param {string} itemHrid - Item HRID
 * @param {Function} [getCreditTable] - Lazy Guild Credit conversion table
 * @returns {number} Total material cost or 0 if not craftable
 */
function calculateCraftingCost(itemHrid, getCreditTable) {
    const gameData = dataManager.getInitClientData();
    if (!gameData) return 0;

    // Find the action that produces this item
    for (const action of Object.values(gameData.actionDetailMap || {})) {
        if (action.outputItems) {
            for (const output of action.outputItems) {
                if (output.itemHrid === itemHrid) {
                    // Found the crafting action, calculate material costs
                    let inputCost = 0;

                    // Add input items
                    if (action.inputItems && action.inputItems.length > 0) {
                        for (const input of action.inputItems) {
                            const inputPrice = getMarketPrice(input.itemHrid, 0, null, getCreditTable);
                            inputCost += inputPrice * input.count;
                        }
                    }

                    // Apply Artisan Tea reduction (0.9x) to input materials
                    inputCost *= 0.9;

                    // Add upgrade item cost (not affected by Artisan Tea)
                    let upgradeCost = 0;
                    if (action.upgradeItemHrid) {
                        const upgradePrice = getMarketPrice(action.upgradeItemHrid, 0, null, getCreditTable);
                        upgradeCost = upgradePrice;
                    }

                    const totalCost = inputCost + upgradeCost;

                    // Divide by output count to get per-item cost
                    return totalCost / (output.count || 1);
                }
            }
        }
    }

    return 0;
}

/**
 * Calculate total value of all houses (all 17)
 * @param {Object} characterHouseRooms - Map of character house rooms
 * @returns {Object} {totalCost, breakdown: [{name, level, cost}]}
 */
export function calculateAllHousesCost(characterHouseRooms) {
    const gameData = dataManager.getInitClientData();
    if (!gameData) return { totalCost: 0, breakdown: [] };

    const houseRoomDetailMap = gameData.houseRoomDetailMap;
    if (!houseRoomDetailMap) return { totalCost: 0, breakdown: [] };

    let totalCost = 0;
    const breakdown = [];

    for (const [houseRoomHrid, houseData] of Object.entries(characterHouseRooms)) {
        const level = houseData.level || 0;
        if (level === 0) continue;

        const { cost, isOutlier } = calculateHouseBuildCost(houseRoomHrid, level);
        totalCost += cost;

        // Get human-readable name
        const houseDetail = houseRoomDetailMap[houseRoomHrid];
        const houseName = getHouseRoomName(
            houseRoomHrid,
            houseDetail?.name || houseRoomHrid.replace('/house_rooms/', '')
        );

        breakdown.push({
            hrid: houseRoomHrid,
            name: houseName,
            level: level,
            cost: cost,
            isOutlier,
        });
    }

    // Sort by cost descending
    breakdown.sort((a, b) => b.cost - a.cost);

    return { totalCost, breakdown };
}

/**
 * Calculate total value of all abilities
 * @param {Array} characterAbilities - Array of character abilities
 * @param {Object} abilityCombatTriggersMap - Map of equipped abilities
 * @returns {Object} {totalCost, equippedCost, breakdown, equippedBreakdown, otherBreakdown}
 */
export function calculateAllAbilitiesCost(characterAbilities, abilityCombatTriggersMap) {
    if (!characterAbilities || characterAbilities.length === 0) {
        return {
            totalCost: 0,
            equippedCost: 0,
            breakdown: [],
            equippedBreakdown: [],
            otherBreakdown: [],
        };
    }

    let totalCost = 0;
    let equippedCost = 0;
    const breakdown = [];
    const equippedBreakdown = [];
    const otherBreakdown = [];

    // Create set of equipped ability HRIDs from abilityCombatTriggersMap keys
    const equippedHrids = new Set(Object.keys(abilityCombatTriggersMap || {}));

    const gameData = dataManager.getInitClientData();

    for (const ability of characterAbilities) {
        if (!ability.abilityHrid || ability.level === 0) continue;

        const { cost, isOutlier } = calculateAbilityCost(ability.abilityHrid, ability.level);
        totalCost += cost;

        // Localized ability name, mirroring the lookup pattern in
        // networth-exclusion-popup.js's getExclusionDisplayName for exc.type === 'ability'
        const abilityName = getAbilityName(
            ability.abilityHrid,
            gameData?.abilityDetailMap?.[ability.abilityHrid]?.name ?? ability.abilityHrid
        );

        const abilityData = {
            hrid: ability.abilityHrid,
            name: `${abilityName} ${ability.level}`,
            cost: cost,
            isOutlier,
        };

        breakdown.push(abilityData);

        // Categorize as equipped or other
        if (equippedHrids.has(ability.abilityHrid)) {
            equippedCost += cost;
            equippedBreakdown.push(abilityData);
        } else {
            otherBreakdown.push(abilityData);
        }
    }

    // Sort all breakdowns by cost descending
    breakdown.sort((a, b) => b.cost - a.cost);
    equippedBreakdown.sort((a, b) => b.cost - a.cost);
    otherBreakdown.sort((a, b) => b.cost - a.cost);

    return {
        totalCost,
        equippedCost,
        breakdown,
        equippedBreakdown,
        otherBreakdown,
    };
}

/**
 * Build the human-readable display name for a guild shrine buff.
 * @param {string} buffHrid
 * @param {Object} buff - Entry from gameData.guildBuffDetailMap
 * @returns {string}
 */
export function buildGuildBuffDisplayName(buffHrid, buff) {
    const shrineLabel =
        getGuildShrineLabel(buff?.shrineHrid) ||
        buff?.shrineHrid?.split('/').pop() ||
        t('networthCalculator.shrineFallbackLabel');
    const typeLabel = buff?.isCombat ? t('guildCreditValue.buffLabelCombat') : t('guildCreditValue.buffLabelSkilling');
    return t('networthCalculator.guildBuffDisplayName', { shrine: shrineLabel, type: typeLabel });
}

/**
 * Calculate total value of all guild shrine buffs, priced at current level (guild-shared state,
 * not personally owned — every member of the guild sees and would compute the same totals).
 * Guild Token cost has no gold-equivalent anywhere in the game and is intentionally excluded;
 * only the Guild Credit portion of each level's cost is priced, via the cheapest tradeable
 * item that converts into that credit.
 * @returns {Object} {totalCost, breakdown: [{hrid, name, level, cost}]}
 */
export function calculateAllGuildShrinesCost() {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.guildBuffDetailMap) return { totalCost: 0, breakdown: [] };

    const pricingMode = config.getSettingValue('networth_pricingMode') || 'ask';
    const itemDetailMap = gameData.itemDetailMap;
    let cheapestPerCredit;

    let totalCost = 0;
    const breakdown = [];

    for (const [buffHrid, buff] of Object.entries(gameData.guildBuffDetailMap)) {
        const level = dataManager.getCharacterGuildBuffLevel(buffHrid);
        if (level === 0) continue;

        let cost = 0;
        for (let lvl = 1; lvl <= level; lvl++) {
            const levelCost = buff.levelCosts?.[String(lvl)];
            if (!levelCost) continue;
            for (const { itemHrid, count } of levelCost.creditCosts || []) {
                if (!itemDetailMap) continue;
                cheapestPerCredit ??= getCachedGuildCreditTable(itemDetailMap, false)[
                    pricingMode === 'bid' ? 'buy' : 'sell'
                ];
                const perCredit = cheapestPerCredit[itemHrid];
                if (perCredit) cost += perCredit * count;
            }
        }

        totalCost += cost;
        breakdown.push({
            hrid: buffHrid,
            name: buildGuildBuffDisplayName(buffHrid, buff),
            level,
            cost,
        });
    }

    breakdown.sort((a, b) => b.cost - a.cost);

    return { totalCost, breakdown };
}

/**
 * Calculate values for multiple items in parallel using workers
 * @param {Array} items - Array of items to value
 * @param {Map} priceCache - Price cache
 * @param {Object} gameData - Game data
 * @param {Function} getCreditTable - Lazy Guild Credit conversion table
 * @param {boolean} [preserveListingPricing=false] - Use the same exact cost model as the original listing path
 * @returns {Promise<Array>} Array of values in same order as items
 */
async function calculateItemValuesParallel(
    items,
    priceCache,
    gameData,
    getCreditTable,
    preserveListingPricing = false
) {
    if (!items.length) return [];
    // Prepare configuration options
    const useHighEnhancementCost = config.getSetting('networth_highEnhancementUseCost');
    const minLevel = config.getSetting('networth_highEnhancementMinLevel') || 13;
    const enhancementParams = getEnhancingParams();

    // Separate items into those that need workers vs those that don't
    const itemsNeedingWorkers = [];
    const itemsNotNeedingWorkers = [];
    const itemMapping = []; // Track which original index goes where

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const enhancementLevel = item.enhancementLevel || 0;

        // Check if this specific item needs worker processing
        let needsWorker = false;

        if (enhancementLevel >= 1 && !isUntradableCape(item.itemHrid)) {
            if (preserveListingPricing) {
                const needsCost =
                    (useHighEnhancementCost && enhancementLevel >= minLevel) ||
                    !(getMarketPrice(item.itemHrid, enhancementLevel, priceCache, getCreditTable) > 0);
                needsWorker =
                    needsCost &&
                    enhancementLevel <= 20 &&
                    !!gameData.itemDetailMap[item.itemHrid]?.enhancementCosts?.length &&
                    networthCache.get(item.itemHrid, enhancementLevel) === null;
            } else if (useHighEnhancementCost && enhancementLevel >= minLevel) {
                needsWorker = true;
            } else {
                // Check if market price is missing
                const priceKey = `${item.itemHrid}:${enhancementLevel}`;
                const prices = priceCache ? priceCache.get(priceKey) : null;
                const hasMarketPrice =
                    prices && ((typeof prices === 'number' && prices > 0) || (prices.ask && prices.ask > 0));

                if (!hasMarketPrice) {
                    needsWorker = true;
                }
            }
        }

        if (needsWorker) {
            itemMapping.push({ originalIndex: i, workerIndex: itemsNeedingWorkers.length, useWorker: true });
            itemsNeedingWorkers.push(item);
        } else {
            itemMapping.push({ originalIndex: i, sequentialIndex: itemsNotNeedingWorkers.length, useWorker: false });
            itemsNotNeedingWorkers.push(item);
        }
    }

    // Calculate both groups in parallel
    const [workerResults, sequentialResults] = await Promise.all([
        // Worker group
        itemsNeedingWorkers.length > 0
            ? (async () => {
                  if (preserveListingPricing) {
                      // The legacy item worker uses a different price and enhancement model. Only
                      // delegate the simulations here so listings keep their exact prior valuation.
                      let strategies;
                      try {
                          strategies = await calculateEnhancementStatsBatch(
                              itemsNeedingWorkers,
                              enhancementParams,
                              gameData.itemDetailMap
                          );
                      } catch (error) {
                          console.warn('[NetworthCalculator] Worker failed, falling back to sequential:', error);
                      }
                      return Promise.all(
                          itemsNeedingWorkers.map((item, i) =>
                              calculateItemValue(item, priceCache, getCreditTable, strategies?.[i])
                          )
                      );
                  }

                  const priceMap = {};
                  if (priceCache) {
                      for (const [key, prices] of priceCache.entries()) {
                          if (typeof prices === 'number') {
                              priceMap[key] = prices;
                          } else if (prices && typeof prices === 'object') {
                              // Store ask and bid WITHOUT coalescing null to 0 (preserve null for "no data" vs "0 price")
                              priceMap[key + '_ask'] = prices.ask;
                              priceMap[key + '_bid'] = prices.bid;
                              // Store selected pricing mode at the base key for worker item valuation
                              const networthMode = config.getSettingValue('networth_pricingMode') || 'ask';
                              const modePrice = prices[networthMode];
                              priceMap[key] = modePrice && modePrice > 0 ? modePrice : prices.ask;
                          } else {
                              priceMap[key] = 0;
                          }
                      }
                  }

                  try {
                      const values = await calculateItemValueBatch(
                          itemsNeedingWorkers,
                          priceMap,
                          { useHighEnhancementCost, minLevel, enhancementParams },
                          gameData
                      );
                      return values;
                  } catch (error) {
                      // Fallback to sequential for worker items
                      console.warn('[NetworthCalculator] Worker failed, falling back to sequential:', error);
                      const values = [];
                      for (const item of itemsNeedingWorkers) {
                          values.push(await calculateItemValue(item, priceCache, getCreditTable));
                      }
                      return values;
                  }
              })()
            : Promise.resolve([]),

        // Sequential group
        itemsNotNeedingWorkers.length > 0
            ? (async () => {
                  const values = [];
                  for (const item of itemsNotNeedingWorkers) {
                      const value = await calculateItemValue(item, priceCache, getCreditTable);
                      values.push(value);
                  }
                  return values;
              })()
            : Promise.resolve([]),
    ]);

    // Reconstruct results in original order
    const finalResults = new Array(items.length);
    for (const mapping of itemMapping) {
        if (mapping.useWorker) {
            finalResults[mapping.originalIndex] = workerResults[mapping.workerIndex];
        } else {
            finalResults[mapping.originalIndex] = sequentialResults[mapping.sequentialIndex];
        }
    }

    return finalResults;
}

/**
 * Calculate total networth
 * @returns {Promise<Object>} Networth data with breakdowns
 */
export async function calculateNetworth() {
    const gameData = dataManager.getCombinedData();
    if (!gameData) {
        console.error('[Networth] No game data available');
        return createEmptyNetworthData();
    }

    // Ensure market data is loaded (check in-memory first to avoid storage reads)
    if (!marketAPI.isLoaded()) {
        const marketData = await marketAPI.fetch();
        if (!marketData) {
            console.error('[Networth] Failed to fetch market data');
            return createEmptyNetworthData();
        }
    }

    // Invalidate cache if market data changed (wrap for cache compatibility)
    networthCache.checkAndInvalidate({ marketData: marketAPI.marketData });

    const characterItems = gameData.characterItems || [];
    const marketListings = gameData.myMarketListings || [];
    const characterHouseRooms = gameData.characterHouseRoomMap || {};
    const characterAbilities = gameData.characterAbilities || [];
    const abilityCombatTriggersMap = gameData.abilityCombatTriggersMap || {};
    let heldCreditTable;
    const getCreditTable = (itemDetailMap) => {
        if (!itemDetailMap) return undefined;
        heldCreditTable ??= getCachedGuildCreditTable(itemDetailMap, true);
        return heldCreditTable;
    };

    // OPTIMIZATION: Pre-fetch all market prices in one batch
    const itemsToPrice = [];
    const itemsToFetch = new Set();

    // Helper to recursively add upgrade items
    const addItemWithUpgrades = (itemHrid) => {
        if (itemsToFetch.has(itemHrid)) return; // Already added
        itemsToFetch.add(itemHrid);

        // Find the crafting action for this item
        for (const actionHrid in gameData.actionDetailMap) {
            const action = gameData.actionDetailMap[actionHrid];
            if (action.outputItems && action.outputItems.length > 0 && action.outputItems[0].itemHrid === itemHrid) {
                // Add all input materials to price fetch list
                if (action.inputItems) {
                    for (const input of action.inputItems) {
                        if (!itemsToFetch.has(input.itemHrid)) {
                            itemsToFetch.add(input.itemHrid);
                        }
                    }
                }

                // If this item has an upgrade item (e.g., refined items), recursively fetch that too
                if (action.upgradeItemHrid) {
                    addItemWithUpgrades(action.upgradeItemHrid); // Recursive call
                }
                break;
            }
        }
    };

    // Collect all items that need pricing
    for (const item of characterItems) {
        itemsToPrice.push({ itemHrid: item.itemHrid, enhancementLevel: item.enhancementLevel || 0 });
        addItemWithUpgrades(item.itemHrid); // Add upgrade chain
    }

    // Collect market listings items
    for (const listing of marketListings) {
        itemsToPrice.push({ itemHrid: listing.itemHrid, enhancementLevel: listing.enhancementLevel || 0 });
        addItemWithUpgrades(listing.itemHrid); // Add upgrade chain
    }

    // Add all collected base items at enhancement level 0
    for (const itemHrid of itemsToFetch) {
        itemsToPrice.push({ itemHrid, enhancementLevel: 0 });
    }

    // Batch fetch all prices at once (eliminates ~400 redundant lookups)
    const priceCache = marketAPI.getPricesBatch(itemsToPrice);
    const outlierKeys = applyOutlierGuardToPriceCache(priceCache);

    // Precompute loadout-excluded item hrids: Map<itemHrid → loadoutName>
    const loadoutExcludedHridToName = new Map();
    const loadoutExclusions = getExclusions().filter((e) => e.type === 'loadout');
    if (loadoutExclusions.length > 0) {
        const allSnapshots = loadoutState.getAllSnapshots();
        for (const exc of loadoutExclusions) {
            const snapshot = allSnapshots.find((s) => s.name === exc.value);
            if (snapshot) {
                // Networth loadout exclusions are identity-based, not calculation-based.
                // Preserve intended saved item identities even when an exact/highest variant
                // is currently unavailable; otherwise an unavailable loadout would silently
                // stop excluding the very item it was configured to protect.
                for (const eq of [...(snapshot.equipment || []), ...(snapshot.unavailableEquipment || [])]) {
                    if (!loadoutExcludedHridToName.has(eq.itemHrid)) {
                        loadoutExcludedHridToName.set(eq.itemHrid, exc.value);
                    }
                }
            }
        }
    }

    // Accumulate excluded amounts keyed by type:value
    const excludedByKey = new Map();
    const trackExcluded = (type, value, name, amount) => {
        const key = `${type}:${value}`;
        if (!excludedByKey.has(key)) {
            excludedByKey.set(key, { type, value, name, amount: 0 });
        }
        excludedByKey.get(key).amount += amount;
    };

    // Calculate equipped items value using workers
    let equippedValue = 0;
    const equippedBreakdown = [];

    const entireEquippedExcluded = isExcluded('assetType', 'equipped');
    const equippedItems = characterItems.filter((item) => item.itemLocationHrid !== '/item_locations/inventory');
    const equippedValues = await calculateItemValuesParallel(equippedItems, priceCache, gameData, getCreditTable);

    for (let i = 0; i < equippedItems.length; i++) {
        const item = equippedItems[i];
        const value = equippedValues[i];

        const itemDetails = gameData.itemDetailMap[item.itemHrid];
        const itemName = getItemName(item.itemHrid, itemDetails?.name || item.itemHrid.replace('/items/', ''));
        const displayName = item.enhancementLevel > 0 ? `${itemName} +${item.enhancementLevel}` : itemName;

        // Check exclusions in priority order: assetType > item > loadout
        if (entireEquippedExcluded) {
            trackExcluded('assetType', 'equipped', t('networthExclusionPopup.allEquippedItemsLabel'), value);
            continue;
        }
        if (isExcluded('item', item.itemHrid)) {
            trackExcluded('item', item.itemHrid, displayName, value);
            continue;
        }
        const loadoutName = loadoutExcludedHridToName.get(item.itemHrid);
        if (loadoutName) {
            trackExcluded(
                'loadout',
                loadoutName,
                t('networthExclusionPopup.loadoutNameLabel', { name: loadoutName }),
                value
            );
            continue;
        }

        equippedValue += value;
        equippedBreakdown.push({
            name: displayName,
            value,
            itemHrid: item.itemHrid,
            enhancementLevel: item.enhancementLevel || 0,
            isOutlier: outlierKeys.has(`${item.itemHrid}:${item.enhancementLevel || 0}`),
        });
    }

    // Calculate inventory items value using workers
    let inventoryValue = 0;
    const inventoryBreakdown = [];
    const inventoryByCategory = {};

    // Separate ability books for Fixed Assets section
    let abilityBooksValue = 0;
    const abilityBooksBreakdown = [];

    // Track gold coins separately for header display
    let coinCount = 0;

    const inventoryItems = characterItems.filter((item) => item.itemLocationHrid === '/item_locations/inventory');
    const inventoryValues = await calculateItemValuesParallel(inventoryItems, priceCache, gameData, getCreditTable);

    for (let i = 0; i < inventoryItems.length; i++) {
        const item = inventoryItems[i];
        const value = inventoryValues[i];

        // Extract coin count for header display (always track regardless of exclusion)
        if (item.itemHrid === '/items/coin') {
            coinCount = item.count || 0;
        }

        // Add to breakdown
        const itemDetails = gameData.itemDetailMap[item.itemHrid];
        const itemName = getItemName(item.itemHrid, itemDetails?.name || item.itemHrid.replace('/items/', ''));
        const displayName = item.enhancementLevel > 0 ? `${itemName} +${item.enhancementLevel}` : itemName;

        const itemData = {
            name: displayName,
            value,
            count: item.count,
            itemHrid: item.itemHrid,
            enhancementLevel: item.enhancementLevel || 0,
            isOpenable: itemDetails?.isOpenable === true,
            isOutlier: outlierKeys.has(`${item.itemHrid}:${item.enhancementLevel || 0}`),
        };

        // Check if this is an ability book
        const categoryHrid = itemDetails?.categoryHrid || '/item_categories/other';
        const isAbilityBook = categoryHrid === '/item_categories/ability_book';
        const booksAsInventory = config.getSetting('networth_abilityBooksAsInventory') === true;

        // Check item-level, loadout-identity, and category-level exclusions
        if (isExcluded('item', item.itemHrid)) {
            trackExcluded('item', item.itemHrid, displayName, value);
            continue;
        }
        const loadoutName = loadoutExcludedHridToName.get(item.itemHrid);
        if (loadoutName) {
            trackExcluded(
                'loadout',
                loadoutName,
                t('networthExclusionPopup.loadoutNameLabel', { name: loadoutName }),
                value
            );
            continue;
        }
        if (isExcluded('category', categoryHrid)) {
            const categoryName = getItemCategoryName(
                categoryHrid,
                gameData.itemCategoryDetailMap?.[categoryHrid]?.name ||
                    t('networthCalculator.otherCategoryFallbackLabel')
            );
            trackExcluded(
                'category',
                categoryHrid,
                t('networthExclusionPopup.categoryNameSuffix', { name: categoryName }),
                value
            );
            continue;
        }
        if (isAbilityBook && !booksAsInventory && isExcluded('assetType', 'abilityBooks')) {
            trackExcluded('assetType', 'abilityBooks', t('networthExclusionPopup.allAbilityBooksLabel'), value);
            continue;
        }

        if (isAbilityBook && !booksAsInventory) {
            // Add to ability books (Fixed Assets)
            abilityBooksValue += value;
            abilityBooksBreakdown.push(itemData);
        } else {
            // Add to regular inventory (Current Assets)
            inventoryValue += value;
            inventoryBreakdown.push(itemData);

            // Coin is always listed individually — never bucketed into a category
            if (item.itemHrid !== '/items/coin') {
                const categoryName = getItemCategoryName(
                    categoryHrid,
                    gameData.itemCategoryDetailMap?.[categoryHrid]?.name ||
                        t('networthCalculator.otherCategoryFallbackLabel')
                );

                if (!inventoryByCategory[categoryName]) {
                    inventoryByCategory[categoryName] = {
                        items: [],
                        totalValue: 0,
                        categoryHrid,
                    };
                }

                inventoryByCategory[categoryName].items.push(itemData);
                inventoryByCategory[categoryName].totalValue += value;
            }
        }
    }

    // Sort items within each category by value descending
    for (const category of Object.values(inventoryByCategory)) {
        category.items.sort((a, b) => b.value - a.value);
    }

    // Sort ability books by value descending
    abilityBooksBreakdown.sort((a, b) => b.value - a.value);

    // Calculate market listings value
    let listingsValue = 0;
    const listingsBreakdown = [];
    const clientData = dataManager.getInitClientData();

    const listingItems = marketListings.map((listing) => ({
        itemHrid: listing.itemHrid,
        enhancementLevel: listing.enhancementLevel || 0,
        count: listing.isSell ? listing.orderQuantity - listing.filledQuantity : listing.unclaimedItemCount,
    }));
    const listingItemValues = await calculateItemValuesParallel(
        listingItems,
        priceCache,
        gameData,
        getCreditTable,
        true
    );

    for (let i = 0; i < marketListings.length; i++) {
        const listing = marketListings[i];
        const quantity = listing.orderQuantity - listing.filledQuantity;
        const enhancementLevel = listing.enhancementLevel || 0;
        const itemName = getItemName(
            listing.itemHrid,
            clientData?.itemDetailMap?.[listing.itemHrid]?.name || listing.itemHrid
        );

        const fee = listing.itemHrid === COWBELL_BAG_HRID ? COWBELL_BAG_TAX : MARKET_TAX;
        const listingValue = listing.isSell
            ? listingItemValues[i] * (1 - fee) + listing.unclaimedCoinCount
            : quantity * listing.price + listingItemValues[i];
        listingsValue += listingValue;
        listingsBreakdown.push({
            itemHrid: listing.itemHrid,
            enhancementLevel,
            name: itemName,
            isSell: !!listing.isSell,
            value: listingValue,
            isOutlier: outlierKeys.has(`${listing.itemHrid}:${enhancementLevel}`),
        });
    }

    listingsBreakdown.sort((a, b) => b.value - a.value);

    // Apply listings exclusion
    if (isExcluded('assetType', 'listings') && listingsValue > 0) {
        trackExcluded('assetType', 'listings', t('networthExclusionPopup.allMarketListingsLabel'), listingsValue);
        listingsValue = 0;
    }

    // Calculate houses value — apply per-room and whole-section exclusions
    let housesData = calculateAllHousesCost(characterHouseRooms);
    if (isExcluded('assetType', 'houses') && housesData.totalCost > 0) {
        trackExcluded('assetType', 'houses', t('networthExclusionPopup.allHousesLabel'), housesData.totalCost);
        housesData = { totalCost: 0, breakdown: [] };
    } else {
        let excludedRoomCost = 0;
        const remainingRooms = [];
        for (const room of housesData.breakdown) {
            if (isExcluded('houseRoom', room.hrid)) {
                trackExcluded('houseRoom', room.hrid, room.name, room.cost);
                excludedRoomCost += room.cost;
            } else {
                remainingRooms.push(room);
            }
        }
        if (excludedRoomCost > 0) {
            housesData = { totalCost: housesData.totalCost - excludedRoomCost, breakdown: remainingRooms };
        }
    }

    // Calculate abilities value — apply per-ability and whole-section exclusions
    let abilitiesData = calculateAllAbilitiesCost(characterAbilities, abilityCombatTriggersMap);
    if (isExcluded('assetType', 'abilities') && abilitiesData.totalCost > 0) {
        trackExcluded('assetType', 'abilities', t('networthExclusionPopup.allAbilitiesLabel'), abilitiesData.totalCost);
        abilitiesData = {
            totalCost: 0,
            equippedCost: 0,
            breakdown: [],
            equippedBreakdown: [],
            otherBreakdown: [],
        };
    } else {
        let excludedAbilityCost = 0;
        let excludedEquippedCost = 0;
        const remainingBreakdown = [];
        const remainingEquipped = [];
        const remainingOther = [];
        const equippedHridSet = new Set(abilitiesData.equippedBreakdown.map((a) => a.hrid));
        for (const ability of abilitiesData.breakdown) {
            if (isExcluded('ability', ability.hrid)) {
                trackExcluded('ability', ability.hrid, ability.name, ability.cost);
                excludedAbilityCost += ability.cost;
                if (equippedHridSet.has(ability.hrid)) {
                    excludedEquippedCost += ability.cost;
                }
            } else {
                remainingBreakdown.push(ability);
                if (equippedHridSet.has(ability.hrid)) {
                    remainingEquipped.push(ability);
                } else {
                    remainingOther.push(ability);
                }
            }
        }
        if (excludedAbilityCost > 0) {
            abilitiesData = {
                totalCost: abilitiesData.totalCost - excludedAbilityCost,
                equippedCost: abilitiesData.equippedCost - excludedEquippedCost,
                breakdown: remainingBreakdown,
                equippedBreakdown: remainingEquipped,
                otherBreakdown: remainingOther,
            };
        }
    }

    // Calculate guild shrines value — apply per-buff and whole-section exclusions
    let guildShrinesData = calculateAllGuildShrinesCost();
    if (isExcluded('assetType', 'guildShrines') && guildShrinesData.totalCost > 0) {
        trackExcluded(
            'assetType',
            'guildShrines',
            t('networthExclusionPopup.allGuildShrinesLabel'),
            guildShrinesData.totalCost
        );
        guildShrinesData = { totalCost: 0, breakdown: [] };
    } else {
        let excludedBuffCost = 0;
        const remainingBuffs = [];
        for (const buff of guildShrinesData.breakdown) {
            if (isExcluded('guildBuff', buff.hrid)) {
                trackExcluded('guildBuff', buff.hrid, buff.name, buff.cost);
                excludedBuffCost += buff.cost;
            } else {
                remainingBuffs.push(buff);
            }
        }
        if (excludedBuffCost > 0) {
            guildShrinesData = {
                totalCost: guildShrinesData.totalCost - excludedBuffCost,
                breakdown: remainingBuffs,
            };
        }
    }

    // Build excluded summary
    const excludedItems = [...excludedByKey.values()].sort((a, b) => b.amount - a.amount);
    const excludedTotal = excludedItems.reduce((sum, e) => sum + e.amount, 0);

    // Calculate totals
    const currentAssetsTotal = equippedValue + inventoryValue + listingsValue;
    const fixedAssetsTotal =
        housesData.totalCost + abilitiesData.totalCost + abilityBooksValue + guildShrinesData.totalCost;
    const totalNetworth = currentAssetsTotal + fixedAssetsTotal;

    // Sort breakdowns by value descending
    equippedBreakdown.sort((a, b) => b.value - a.value);
    inventoryBreakdown.sort((a, b) => b.value - a.value);

    return {
        totalNetworth,
        coins: coinCount,
        excluded: { total: excludedTotal, items: excludedItems },
        currentAssets: {
            total: currentAssetsTotal,
            equipped: { value: equippedValue, breakdown: equippedBreakdown },
            inventory: {
                value: inventoryValue,
                breakdown: inventoryBreakdown,
                byCategory: inventoryByCategory,
            },
            listings: { value: listingsValue, breakdown: listingsBreakdown },
        },
        fixedAssets: {
            total: fixedAssetsTotal,
            houses: housesData,
            abilities: abilitiesData,
            abilityBooks: {
                totalCost: abilityBooksValue,
                breakdown: abilityBooksBreakdown,
            },
            guildShrines: guildShrinesData,
        },
    };
}

/**
 * Create empty networth data structure
 * @returns {Object} Empty networth data
 */
function createEmptyNetworthData() {
    return {
        totalNetworth: 0,
        coins: 0,
        excluded: { total: 0, items: [] },
        currentAssets: {
            total: 0,
            equipped: { value: 0, breakdown: [] },
            inventory: { value: 0, breakdown: [], byCategory: {} },
            listings: { value: 0, breakdown: [] },
        },
        fixedAssets: {
            total: 0,
            houses: { totalCost: 0, breakdown: [] },
            abilities: {
                totalCost: 0,
                equippedCost: 0,
                breakdown: [],
                equippedBreakdown: [],
                otherBreakdown: [],
            },
            abilityBooks: {
                totalCost: 0,
                breakdown: [],
            },
            guildShrines: { totalCost: 0, breakdown: [] },
        },
    };
}
