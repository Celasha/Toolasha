/**
 * Expected Value Calculator Module
 * Calculates expected value for openable containers
 */

import marketAPI from '../../api/marketplace.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { calculateDungeonTokenValue } from '../../utils/token-valuation.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { resolveShopRedemptionValue, resolveCurrencyValue } from '../../utils/shop-redemption-valuation.js';
import { getCustomPrice } from '../settings/custom-price-overrides.js';
import { calculatePriceAfterTax } from '../../utils/profit-helpers.js';
import { calculateEVBatch } from '../../utils/ev-worker-manager.js';
import { MARKET_TAX } from '../../utils/profit-constants.js';
import { getItemName } from '../../utils/game-i18n.js';
import { getCapeBaseValue, isRefinedCape, isUntradableCape } from '../../utils/untradable-cape.js';

/**
 * ExpectedValueCalculator class handles EV calculations for openable containers
 */
class ExpectedValueCalculator {
    constructor() {
        // Constants
        this.MARKET_TAX = MARKET_TAX;
        this.CONVERGENCE_ITERATIONS = 4; // Nested container convergence

        // Cache for container EVs
        this.containerCache = new Map();

        // Special item HRIDs
        this.COIN_HRID = '/items/coin';
        this.COWBELL_HRID = '/items/cowbell';
        this.COWBELL_BAG_HRID = '/items/bag_of_10_cowbells';

        // Dungeon token HRIDs
        this.DUNGEON_TOKENS = [
            '/items/chimerical_token',
            '/items/sinister_token',
            '/items/enchanted_token',
            '/items/pirate_token',
            '/items/constellation_token',
        ];

        // Flag to track if initialized
        this.isInitialized = false;

        // Retry handler reference for cleanup
        this.retryHandler = null;
    }

    /**
     * Initialize the calculator
     * Pre-calculates all openable containers with nested convergence
     */
    async initialize() {
        if (this.isInitialized) {
            return true;
        }

        if (!dataManager.getInitClientData()) {
            // Init data not yet available - set up retry on next character update
            if (!this.retryHandler) {
                this.retryHandler = () => {
                    this.initialize(); // Retry initialization
                };
                dataManager.on('character_initialized', this.retryHandler);
            }
            return false;
        }

        // Data is available - remove retry handler if it exists
        if (this.retryHandler) {
            dataManager.off('character_initialized', this.retryHandler);
            this.retryHandler = null;
        }

        // Wait for market data to load
        if (!marketAPI.isLoaded()) {
            await marketAPI.fetch(true); // Force fresh fetch on init
        }

        // Calculate all containers with 4-iteration convergence for nesting (now async with workers)
        await this.calculateNestedContainers();

        this.isInitialized = true;

        // Notify listeners that calculator is ready
        dataManager.emit('expected_value_initialized', { timestamp: Date.now() });

        return true;
    }

    /**
     * Calculate all containers with nested convergence using workers
     * Iterates 4 times to resolve nested container values
     */
    async calculateNestedContainers() {
        const initData = dataManager.getInitClientData();
        if (!initData || !initData.openableLootDropMap) {
            return;
        }

        // Get all openable container HRIDs
        const containerHrids = Object.keys(initData.openableLootDropMap);

        // Iterate 4 times for convergence (handles nesting depth)
        for (let iteration = 0; iteration < this.CONVERGENCE_ITERATIONS; iteration++) {
            // Build price map for all items (includes cached container EVs from previous iterations)
            const priceMap = this.buildPriceMap(containerHrids, initData);

            // Prepare container data for workers
            const containerData = containerHrids.map((containerHrid) => ({
                containerHrid,
                dropTable: initData.openableLootDropMap[containerHrid],
                priceMap,
                MARKET_TAX: this.MARKET_TAX,
            }));

            // Calculate all containers in parallel using workers
            try {
                const results = await calculateEVBatch(containerData);

                // Update cache with results
                for (const result of results) {
                    if (result.ev !== null) {
                        this.containerCache.set(result.containerHrid, result.ev);
                    }
                }
            } catch (error) {
                // Worker failed, fall back to main thread calculation
                console.warn('[ExpectedValueCalculator] Worker failed, falling back to main thread:', error);
                for (const containerHrid of containerHrids) {
                    const ev = this.calculateSingleContainer(containerHrid, initData);
                    if (ev !== null) {
                        this.containerCache.set(containerHrid, ev);
                    }
                }
            }
        }
    }

    /**
     * Build price map for all items needed for container calculations
     * @param {Array} containerHrids - Array of container HRIDs
     * @param {Object} initData - Game data
     * @returns {Object} Map of itemHrid to {price, needsTax}
     */
    buildPriceMap(containerHrids, initData) {
        const priceMap = {};
        const processedItems = new Set();

        // Collect all unique items from all containers
        for (const containerHrid of containerHrids) {
            const dropTable = initData.openableLootDropMap[containerHrid];
            if (!dropTable) continue;

            for (const drop of dropTable) {
                const itemHrid = drop.itemHrid;
                if (processedItems.has(itemHrid)) continue;
                processedItems.add(itemHrid);

                // Resolve price together with the tax contract - tax strictly follows needsTax,
                // never item tradability (real game data omits isTradable for untradeable items).
                // allowIndirect lets task tokens (and other shop currencies priced only through
                // openable outputs) enter the worker's price map, so per-iteration container EVs
                // and token prices converge together.
                const resolved = this.resolveSellSideValue(itemHrid, 0, { allowIndirect: true });

                priceMap[itemHrid] = {
                    price: resolved ? resolved.value : null,
                    needsTax: resolved ? resolved.needsTax || false : false,
                };
            }
        }

        return priceMap;
    }

    /**
     * Calculate expected value for a single container
     * @param {string} containerHrid - Container item HRID
     * @param {Object} initData - Cached game data (optional, will fetch if not provided)
     * @returns {number|null} Expected value or null if unavailable
     */
    calculateSingleContainer(containerHrid, initData = null) {
        // Use cached data if provided, otherwise fetch
        if (!initData) {
            initData = dataManager.getInitClientData();
        }
        if (!initData || !initData.openableLootDropMap) {
            return null;
        }

        // Get drop table for this container
        const dropTable = initData.openableLootDropMap[containerHrid];
        if (!dropTable || dropTable.length === 0) {
            return null;
        }

        let totalExpectedValue = 0;
        let _missingDataCount = 0;

        // Calculate expected value for each drop
        for (const drop of dropTable) {
            const itemHrid = drop.itemHrid;
            const dropRate = drop.dropRate || 0;
            const minCount = drop.minCount || 0;
            const maxCount = drop.maxCount || 0;

            // Skip invalid drops
            if (dropRate <= 0 || (minCount === 0 && maxCount === 0)) {
                continue;
            }

            // Calculate average drop count
            const avgCount = (minCount + maxCount) / 2;

            // Resolve price together with the tax contract - tax strictly follows needsTax,
            // never item tradability (real game data omits isTradable for untradeable items).
            // allowIndirect: same resolver and formula as the worker path - the fallback pass
            // (worker unavailable) must price identically, including tier-3 container-EV chains.
            const resolved = this.resolveSellSideValue(itemHrid, 0, { allowIndirect: true });

            if (!resolved) {
                _missingDataCount++;
                continue; // Skip drops with missing data
            }

            const dropValue = resolved.needsTax
                ? calculatePriceAfterTax(avgCount * dropRate * resolved.value, this.MARKET_TAX)
                : avgCount * dropRate * resolved.value;
            totalExpectedValue += dropValue;
        }

        // Cache the result for future lookups
        if (totalExpectedValue > 0) {
            this.containerCache.set(containerHrid, totalExpectedValue);
        }

        return totalExpectedValue;
    }

    /**
     * Resolve a sell-side economic value for an item, applying the same special-case rules
     * (Coin, Cowbell, dungeon tokens, cached container EV, ordinary market item) used for drop
     * plus metadata describing the source and whether market tax still needs to be
     * applied by the caller. `needsTax` is the sole tax authority: callers valuing an actual
     * sale (e.g. drop valuation, offline gains) should apply `calculatePriceAfterTax` exactly
     * when it is true - never gate on item tradability, which real game data omits entirely
     * for untradeable items.
     * @param {string} itemHrid - Item HRID
     * @param {number} [enhancementLevel=0] - Enhancement level (ignored for special currencies)
     * @param {Object} [options] - Options
     * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for
     *     items with no direct market price. Default off keeps existing behavior untouched.
     * @param {boolean} [options.allowOtherSide=false] - Opt into valuing an item with no price on
     *     the configured sell side at the other side of the book (bid, then ask). Only consulted
     *     together with `allowIndirect`. Default off keeps existing behavior untouched.
     * @returns {{value: number, source: string, needsTax: boolean, otherSide?: string}|null} Resolved
     *     value or null
     */
    resolveSellSideValue(itemHrid, enhancementLevel = 0, { allowIndirect = false, allowOtherSide = false } = {}) {
        // Special case: Coin (face value = 1, never taxed)
        if (itemHrid === this.COIN_HRID) {
            return { value: 1, source: 'coin', needsTax: false, isOutlier: false };
        }

        // Special case: Cowbell (use bag price ÷ 10, with 18% tax)
        if (itemHrid === this.COWBELL_HRID) {
            if (!config.getSetting('expectedValue_includeCowbells')) {
                return { value: 0, source: 'cowbell', needsTax: false, isOutlier: false };
            }
            // Get Cowbell Bag price using profit context (sell side - you're selling the bag)
            const bagPriceInfo = getItemPriceOutlierInfo(this.COWBELL_BAG_HRID, { context: 'profit', side: 'sell' });
            const bagValue = bagPriceInfo.value || 0;

            if (bagValue > 0) {
                // Apply 18% market tax (Cowbell Bag only), then divide by 10
                return {
                    value: calculatePriceAfterTax(bagValue, 0.18) / 10,
                    source: 'cowbell',
                    needsTax: false,
                    isOutlier: bagPriceInfo.isOutlier,
                };
            }
            return null; // No bag price available
        }

        // Special case: Dungeon Tokens (calculate value from shop items). A token only turns into
        // gold by buying a shop item and selling it on the market, so that sale pays market tax.
        if (this.DUNGEON_TOKENS.includes(itemHrid)) {
            const token = calculateDungeonTokenValue(
                itemHrid,
                'profitCalc_pricingMode',
                'expectedValue_respectPricingMode'
            );
            return token
                ? { value: token.value, source: 'dungeonToken', needsTax: true, isOutlier: token.isOutlier }
                : null;
        }

        // Check if this is a nested container (use cached EV, already tax-adjusted per-drop)
        if (this.containerCache.has(itemHrid)) {
            return {
                value: this.containerCache.get(itemHrid),
                source: 'expectedValue',
                needsTax: false,
                isOutlier: false,
            };
        }

        // Regular market item - get price based on pricing mode (sell side - you're selling drops)
        const dropPriceInfo = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, context: 'profit', side: 'sell' });
        const dropPrice = dropPriceInfo.value;
        if (!(dropPrice > 0)) {
            // Opt-in fallback: derive an implied value through the official special-currency shop
            // redemption chain (e.g. a seal bought with labyrinth tokens). Never consulted unless
            // the caller explicitly passes `allowIndirect` (opt-in: Openable Analytics' calculator
            // wiring is the intended consumer).
            if (!allowIndirect) return null;
            // A drop priced on only one side of the book (e.g. a rare weapon with asks but no buy
            // orders) is still worth something; without this one such drop leaves a container's
            // Expected partial and blanks Luck. A market price beats a derived one, so this runs
            // before the shop chain. (Idea and original patch by Metzli.)
            if (allowOtherSide) {
                for (const otherMode of ['bid', 'ask']) {
                    const otherSide = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, mode: otherMode });
                    if (otherSide.value > 0) {
                        return {
                            value: otherSide.value,
                            source: 'market',
                            needsTax: true,
                            isOutlier: otherSide.isOutlier,
                            otherSide: otherMode,
                        };
                    }
                }
            }
            // Tier-3 hook: let the shop chain value openable, unpriced outputs (e.g. task chests)
            // from the converged container cache - a plain map read, never a recursive valuation.
            const containerValueLookup = (hrid) => this.containerCache.get(hrid) ?? 0;
            const indirect = resolveShopRedemptionValue(itemHrid, { containerValueLookup });
            if (indirect) {
                return {
                    value: indirect.value,
                    source: 'shopRedemption',
                    needsTax: false,
                    isOutlier: indirect.isOutlier || false,
                    currencyHrid: indirect.currencyHrid,
                    tokenCost: indirect.tokenCost,
                    outputCount: indirect.outputCount,
                };
            }
            // Mirror case: the dropped item is itself a shop currency (e.g. labyrinth tokens from
            // Purdora's boxes) - value it at its own best tradeable redemption. Shop currencies are
            // not market-relistable, so no tax applies (same contract as shopRedemption above).
            const currency = resolveCurrencyValue(itemHrid, { containerValueLookup });
            if (!currency) {
                // Last resort for an untradable cape whose shop redemption could not be valued:
                // the cape setting's assumed value (nothing by default). Never taxed - it can't be sold.
                const capeValue = isUntradableCape(itemHrid) && !isRefinedCape(itemHrid) ? getCapeBaseValue('sell') : 0;
                return capeValue > 0
                    ? { value: capeValue, source: 'untradableCape', needsTax: false, isOutlier: false }
                    : null;
            }
            return {
                value: currency.value,
                source: 'specialCurrency',
                needsTax: false,
                isOutlier: currency.isOutlier || false,
            };
        }
        const hasOverride = getCustomPrice(itemHrid, enhancementLevel, 'sell') !== null;
        return {
            value: dropPrice,
            source: hasOverride ? 'custom' : 'market',
            needsTax: true,
            isOutlier: hasOverride ? false : dropPriceInfo.isOutlier,
        };
    }

    /**
     * Resolve a buy-side economic value for an item - the mirror of `resolveSellSideValue` for
     * valuing something being consumed/lost rather than gained. Never taxed (buying, not
     * selling). Openable containers are valued at their ordinary buy price here, not their
     * expected value - consuming a container means losing/re-buying it, not opening it.
     * @param {string} itemHrid - Item HRID
     * @param {number} [enhancementLevel=0] - Enhancement level (ignored for special currencies)
     * @returns {{value: number, source: string}|null} Resolved value or null
     */
    resolveBuySideValue(itemHrid, enhancementLevel = 0) {
        if (itemHrid === this.COIN_HRID) {
            return { value: 1, source: 'coin', isOutlier: false };
        }

        if (itemHrid === this.COWBELL_HRID) {
            if (!config.getSetting('expectedValue_includeCowbells')) {
                return { value: 0, source: 'cowbell', isOutlier: false };
            }
            const bagPriceInfo = getItemPriceOutlierInfo(this.COWBELL_BAG_HRID, { context: 'profit', side: 'buy' });
            const bagValue = bagPriceInfo.value || 0;
            return bagValue > 0 ? { value: bagValue / 10, source: 'cowbell', isOutlier: bagPriceInfo.isOutlier } : null;
        }

        if (this.DUNGEON_TOKENS.includes(itemHrid)) {
            const token = calculateDungeonTokenValue(
                itemHrid,
                'profitCalc_pricingMode',
                'expectedValue_respectPricingMode'
            );
            return token ? { value: token.value, source: 'dungeonToken', isOutlier: token.isOutlier } : null;
        }

        // Ordinary market item (including a consumed openable - valued as a purchase, not an
        // opening) - get price based on pricing mode (buy side - you're re-acquiring this)
        const buyPriceInfo = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, context: 'profit', side: 'buy' });
        const buyPrice = buyPriceInfo.value;
        if (!(buyPrice > 0)) return null;
        const hasOverride = getCustomPrice(itemHrid, enhancementLevel, 'buy') !== null;
        return {
            value: buyPrice,
            source: hasOverride ? 'custom' : 'market',
            isOutlier: hasOverride ? false : buyPriceInfo.isOutlier,
        };
    }

    /**
     * Get price for a drop item
     * Handles special cases (Coin, Cowbell, Dungeon Tokens, nested containers)
     * @param {string} itemHrid - Item HRID
     * @param {Object} [opts] - Options forwarded to resolveSellSideValue (e.g. { allowIndirect })
     * @returns {number|null} Price or null if unavailable
     */
    getDropPrice(itemHrid, opts) {
        return this.resolveSellSideValue(itemHrid, 0, opts)?.value ?? null;
    }

    /**
     * Get price, outlier-guard status, and tax contract for a drop item - the mirror of
     * `getDropPrice()` for callers that want to show a warning icon when the price was
     * substituted, or to apply tax consistently with the resolver's contract.
     * @param {string} itemHrid - Item HRID
     * @param {Object} [opts] - Options forwarded to resolveSellSideValue (e.g. { allowIndirect })
     * @returns {{value: number|null, isOutlier: boolean, needsTax: boolean}}
     */
    getDropPriceInfo(itemHrid, opts) {
        const resolved = this.resolveSellSideValue(itemHrid, 0, opts);
        return resolved
            ? { value: resolved.value, isOutlier: resolved.isOutlier || false, needsTax: resolved.needsTax || false }
            : { value: null, isOutlier: false, needsTax: false };
    }

    /**
     * Calculate expected value for an openable container
     * @param {string} itemHrid - Container item HRID
     * @param {Object} [options] - Options
     * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for drops
     *     with no direct market price. Default off keeps existing behavior untouched.
     * @param {boolean} [options.allowOtherSide=false] - Opt into valuing a drop with no price on the
     *     sell side at the other side of the book (see resolveSellSideValue).
     * @returns {Object|null} EV data or null
     */
    calculateExpectedValue(itemHrid, { allowIndirect = false, allowOtherSide = false } = {}) {
        if (!this.isInitialized) {
            console.warn('[ExpectedValueCalculator] Not initialized');
            return null;
        }

        // Get item details
        const itemDetails = dataManager.getItemDetails(itemHrid);
        if (!itemDetails) {
            return null;
        }

        // Verify this is an openable container
        if (!itemDetails.isOpenable) {
            return null; // Not an openable container
        }

        // Get detailed drop breakdown (calculates with fresh market prices)
        const drops = this.getDropBreakdown(itemHrid, { allowIndirect, allowOtherSide });

        // Calculate total expected value from fresh drop data
        const expectedReturn = drops.reduce((sum, drop) => sum + drop.expectedValue, 0);

        return {
            itemName: getItemName(itemHrid, itemDetails.name),
            itemHrid,
            expectedValue: expectedReturn,
            drops,
            hasOutlierPrices: drops.some((drop) => drop.isOutlier),
        };
    }

    /**
     * Get cached expected value for a container (for use by other modules)
     * @param {string} itemHrid - Container item HRID
     * @returns {number|null} Cached EV or null
     */
    getCachedValue(itemHrid) {
        return this.containerCache.get(itemHrid) || null;
    }

    /**
     * Get detailed drop breakdown for display
     * @param {string} containerHrid - Container HRID
     * @param {Object} [options] - Options
     * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for drops
     *     with no direct market price. Default off keeps existing behavior untouched.
     * @param {boolean} [options.allowOtherSide=false] - Opt into valuing a drop with no price on the
     *     sell side at the other side of the book (see resolveSellSideValue).
     * @returns {Array} Array of drop objects
     */
    getDropBreakdown(containerHrid, { allowIndirect = false, allowOtherSide = false } = {}) {
        const initData = dataManager.getInitClientData();
        if (!initData || !initData.openableLootDropMap) {
            return [];
        }

        const dropTable = initData.openableLootDropMap[containerHrid];
        if (!dropTable) {
            return [];
        }

        const drops = [];

        for (const drop of dropTable) {
            const itemHrid = drop.itemHrid;
            const dropRate = drop.dropRate || 0;
            const minCount = drop.minCount || 0;
            const maxCount = drop.maxCount || 0;

            if (dropRate <= 0) {
                continue;
            }

            // Get item details
            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) {
                continue;
            }

            // Calculate average count
            const avgCount = (minCount + maxCount) / 2;

            // Get price
            const priceInfo = this.getDropPriceInfo(itemHrid, { allowIndirect, allowOtherSide });
            const price = priceInfo.value;

            // Tax strictly follows the resolver's needsTax contract - never item tradability,
            // which real game data omits entirely for untradeable items.
            const dropValue =
                price !== null
                    ? priceInfo.needsTax
                        ? calculatePriceAfterTax(avgCount * dropRate * price, this.MARKET_TAX)
                        : avgCount * dropRate * price
                    : 0;

            drops.push({
                itemHrid,
                itemName: getItemName(itemHrid, itemDetails.name),
                dropRate,
                avgCount,
                priceEach: price || 0,
                isOutlier: priceInfo.isOutlier,
                expectedValue: dropValue,
                hasPriceData: price !== null,
            });
        }

        // Sort by expected value (highest first)
        drops.sort((a, b) => b.expectedValue - a.expectedValue);

        return drops;
    }

    /**
     * Market tax already taken off inside a container's expected value: the tax on every drop that
     * is sold on the market, and on the same inside any container it holds. Expected value plus
     * this is the container's value before tax.
     * @param {string} containerHrid - Container item HRID
     * @param {Set<string>} [seen] - Containers already on this path (guards a drop table loop)
     * @returns {number} Tax in gold for one container, 0 when it cannot be valued
     */
    getContainerTax(containerHrid, seen = new Set()) {
        const dropTable = dataManager.getInitClientData()?.openableLootDropMap?.[containerHrid];
        if (!dropTable || seen.has(containerHrid)) {
            return 0;
        }
        const path = new Set(seen).add(containerHrid);

        let tax = 0;
        for (const drop of dropTable) {
            const dropRate = drop.dropRate || 0;
            const avgCount = ((drop.minCount || 0) + (drop.maxCount || 0)) / 2;
            if (dropRate <= 0 || avgCount <= 0) continue;

            // Same resolver and options as calculateSingleContainer, so the two always agree
            const resolved = this.resolveSellSideValue(drop.itemHrid, 0, { allowIndirect: true });
            if (!resolved) continue;

            if (resolved.needsTax) {
                tax += avgCount * dropRate * resolved.value * this.MARKET_TAX;
            } else if (resolved.source === 'expectedValue') {
                tax += avgCount * dropRate * this.getContainerTax(drop.itemHrid, path);
            }
        }
        return tax;
    }

    /**
     * Invalidate cache (call when market data refreshes)
     */
    invalidateCache() {
        this.containerCache.clear();
        this.isInitialized = false;

        // Re-initialize if data is available
        if (dataManager.getInitClientData() && marketAPI.isLoaded()) {
            this.initialize();
        }
    }

    /**
     * Cleanup calculator state and handlers
     */
    cleanup() {
        if (this.retryHandler) {
            dataManager.off('character_initialized', this.retryHandler);
            this.retryHandler = null;
        }

        this.containerCache.clear();
        this.isInitialized = false;
    }

    disable() {
        this.cleanup();
    }
}

const expectedValueCalculator = new ExpectedValueCalculator();

export default expectedValueCalculator;
