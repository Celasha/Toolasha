/**
 * Inventory Badge Manager
 * Centralized management for all inventory item badges
 * Prevents race conditions with React re-renders by coordinating all badge rendering
 */

import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import marketAPI from '../../api/marketplace.js';
import { applyOutlierGuardToPriceCache } from '../../utils/price-cache-outlier-guard.js';
import dataManager from '../../core/data-manager.js';
import { findProductionRecipe } from '../../utils/action-output-index.js';
import { calculateEnhancementPath } from '../enhancement/tooltip-enhancement.js';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import networthCache from '../networth/networth-cache.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import { getItemPrice } from '../../utils/market-data.js';
import { parseItemCount } from '../../utils/number-parser.js';
import { MARKET_TAX, COWBELL_BAG_HRID, COWBELL_BAG_TAX } from '../../utils/profit-constants.js';
import { DUNGEON_CHEST_CHEST_KEYS } from '../combat-stats/combat-stats-calculator.js';
import { getKeyPriceInfo } from '../../utils/dungeon-key-cost.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import {
    calculateDungeonTokenValue,
    calculateLabyrinthItemValue,
    DUNGEON_TOKEN_HRIDS,
    LABYRINTH_VALUED_HRIDS,
} from '../../utils/token-valuation.js';
import { GUILD_CREDIT_HRIDS, getGuildCreditValue } from '../../utils/guild-credit-conversion.js';

// Reassigning a dataset property, even to the same value, generates an attribute mutation.
// Most items in a refresh retain both their prices and their counts.
function setItemPrices(itemElem, ask, bid, count, outlier) {
    const data = itemElem.dataset;
    if (data.askPrice !== String(ask)) data.askPrice = ask;
    if (data.bidPrice !== String(bid)) data.bidPrice = bid;
    if (data.askValue !== String(ask * count)) data.askValue = ask * count;
    if (data.bidValue !== String(bid * count)) data.bidValue = bid * count;
    if (outlier !== undefined) {
        const flag = outlier ? '1' : '0';
        if (data.priceOutlier !== flag) data.priceOutlier = flag;
    }
}

/**
 * InventoryBadgeManager class manages all inventory item badges from multiple features
 */
class InventoryBadgeManager {
    constructor() {
        this.providers = new Map(); // name -> { renderFn, priority }
        this.currentInventoryElem = null;
        this.unregisterHandlers = [];
        this.isInitialized = false;
        this.processedItems = new WeakSet(); // Track processed item containers
        this.warnedItems = new Set(); // Track items we've already warned about
        this.isCalculating = false; // Guard flag to prevent recursive calls
        this.lastCalculationTime = 0; // Timestamp of last calculation
        this.CALCULATION_COOLDOWN = 250; // 250ms minimum between calculations
        this.isRendering = false; // Guard flag for renderAllBadges
        this.lastRenderTime = 0; // Timestamp of last render
        this.RENDER_COOLDOWN = 100; // 100ms minimum between render calls
        this.inventoryLookupCache = null; // Cached inventory lookup map
        this.inventoryLookupCacheTime = 0; // Timestamp when cache was built
        this.INVENTORY_CACHE_TTL = 500; // 500ms cache lifetime
    }

    /**
     * Initialize badge manager
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;

        // Check if inventory is already open
        const existingInv = document.querySelector('[class*="Inventory_items"]');
        if (existingInv) {
            this.currentInventoryElem = existingInv;
        }

        // Watch for inventory panel
        const unregister = domObserver.onClass('InventoryBadgeManager', 'Inventory_items', (elem) => {
            this.currentInventoryElem = elem;
        });
        this.unregisterHandlers.push(unregister);

        // Watch for MuiTooltip-popperInteractive closing (item click popup) and re-render badges.
        // When an inventory item is clicked, the game shows an interactive popper.
        // When that popper closes, React may have re-rendered the item container, wiping badges.
        const unwatchPopper = createMutationWatcher(
            document.body,
            (mutations) => {
                for (const mutation of mutations) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE) continue;
                        if (node.classList?.contains('MuiTooltip-popperInteractive')) {
                            setTimeout(() => this.renderAllBadges(), 50);
                            return;
                        }
                    }
                    for (const node of mutation.removedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE) continue;
                        if (node.classList?.contains('MuiTooltip-popperInteractive')) {
                            setTimeout(() => this.renderAllBadges(), 50);
                            return;
                        }
                    }
                }
            },
            { childList: true }
        );
        this.unregisterHandlers.push(unwatchPopper);
    }

    /**
     * Register a badge provider
     * @param {string} name - Unique provider name
     * @param {Function} renderFn - Function(itemElem) that renders badges for an item
     * @param {number} priority - Render order (lower = earlier, default 100)
     */
    registerProvider(name, renderFn, priority = 100) {
        this.providers.set(name, { renderFn, priority });

        // Clear processed tracking when new provider registers
        // This ensures items get re-rendered with all providers
        this.clearProcessedTracking();
    }

    /**
     * Unregister a badge provider
     * @param {string} name - Provider name
     */
    unregisterProvider(name) {
        this.providers.delete(name);
    }

    /**
     * Clear processed tracking (forces re-render on next pass)
     */
    clearProcessedTracking() {
        this.processedItems = new WeakSet();
    }

    /**
     * Invalidate caches so next renderAllBadges() uses fresh data.
     * Call this when inventory contents change (items_updated events).
     */
    invalidateCache() {
        this.inventoryLookupCache = null;
        this.inventoryLookupCacheTime = 0;
        this.clearProcessedTracking();
    }

    /**
     * Render all badges on all items from all providers
     */
    async renderAllBadges() {
        if (!this.currentInventoryElem) return;
        // A hidden inventory can still be mounted after the other copy closes.
        if (!this.currentInventoryElem.isConnected) {
            this.currentInventoryElem = document.querySelector('[class*="Inventory_items"]');
            if (!this.currentInventoryElem) return;
        }

        // Cooldown check for renderAllBadges
        const now = Date.now();
        const timeSinceLastRender = now - this.lastRenderTime;
        if (timeSinceLastRender < this.RENDER_COOLDOWN) {
            return;
        }
        this.lastRenderTime = now;

        // Prevent concurrent renders
        if (this.isRendering) {
            return;
        }
        this.isRendering = true;
        const inventoryElem = this.currentInventoryElem;
        try {
            const itemElems = inventoryElem.querySelectorAll('[class*="Item_itemContainer"]');
            if (!itemElems.length) return;
            await this.calculatePricesForAllItems(itemElems);
            if (this.currentInventoryElem === inventoryElem && inventoryElem.isConnected) {
                this.renderItemBadges(itemElems);
            }
        } finally {
            this.isRendering = false;
        }

        // A React remount during the await above can miss both cooldown windows.
        // Price the replacement itself instead of rendering its predecessor's snapshot.
        if (this.currentInventoryElem !== inventoryElem && this.currentInventoryElem?.isConnected) {
            this.lastCalculationTime = 0;
            this.lastRenderTime = 0;
            await this.renderAllBadges();
        }
    }

    /** @private */
    renderItemBadges(itemElems) {
        // Sort providers by priority
        const sortedProviders = Array.from(this.providers.entries()).sort((a, b) => a[1].priority - b[1].priority);

        for (const itemElem of itemElems) {
            // Check if already processed AND badges still exist
            // React can destroy inner content while keeping container reference
            if (this.processedItems.has(itemElem) && this.itemHasBadges(itemElem)) {
                continue;
            }

            // Call each provider's render function for this item
            for (const [name, { renderFn }] of sortedProviders) {
                try {
                    renderFn(itemElem);
                } catch (error) {
                    console.error(`[InventoryBadgeManager] Error in provider "${name}":`, error);
                }
            }

            // Mark as processed
            this.processedItems.add(itemElem);
        }
    }

    /**
     * Calculate prices once across all wrappers, including duplicated tiles in other tabs.
     * @param {NodeList} [itemElems] - Snapshot shared with the badge render pass
     */
    async calculatePricesForAllItems(itemElems) {
        if (!this.currentInventoryElem) return;

        // Prevent recursive calls
        if (this.isCalculating) {
            return;
        }

        // Cooldown check - prevent spamming during rapid events
        const now = Date.now();
        const timeSinceLastCalc = now - this.lastCalculationTime;
        if (timeSinceLastCalc < this.CALCULATION_COOLDOWN) {
            return;
        }
        this.lastCalculationTime = now;

        this.isCalculating = true;

        try {
            const tiles = itemElems ?? this.currentInventoryElem.querySelectorAll('[class*="Item_itemContainer"]');
            const { inventory, lookup } = this.getInventoryLookup(now);
            if (inventory) await this.calculateItemPrices(tiles, inventory, lookup);
        } finally {
            this.isCalculating = false;
        }
    }

    /** @private */
    getInventoryLookup(now) {
        if (this.inventoryLookupCache && now - this.inventoryLookupCacheTime < this.INVENTORY_CACHE_TTL) {
            return this.inventoryLookupCache;
        }
        const inventory = dataManager.getInventory();
        if (!inventory) return {};

        const lookup = new Map();
        for (const item of inventory) {
            if (item.itemLocationHrid === '/item_locations/inventory') {
                const key = `${item.itemHrid}|${item.count}|${item.enhancementLevel || 0}`;
                lookup.set(key, item);
            }
        }
        this.inventoryLookupCache = { inventory, lookup };
        this.inventoryLookupCacheTime = now;
        return this.inventoryLookupCache;
    }

    /**
     * Calculate and store prices for all items (populates dataset.askValue/bidValue)
     * @param {NodeList} itemElems - Item elements
     * @param {Array} cachedInventory - Optional cached inventory data
     * @param {Map} cachedInventoryLookup - Optional cached inventory lookup map
     */
    async calculateItemPrices(itemElems, cachedInventory = null, cachedInventoryLookup = null) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            console.warn('[InventoryBadgeManager] Game data not available yet');
            return;
        }

        // Use cached inventory if provided, otherwise fetch fresh
        let inventory = cachedInventory;
        let inventoryLookup = cachedInventoryLookup;

        if (!inventory || !inventoryLookup) {
            // Get inventory data for enhancement level matching
            inventory = dataManager.getInventory();
            if (!inventory) {
                console.warn('[InventoryBadgeManager] Inventory data not available yet');
                return;
            }

            // Build lookup map: itemHrid|count -> inventory item
            inventoryLookup = new Map();
            for (const item of inventory) {
                if (item.itemLocationHrid === '/item_locations/inventory') {
                    const key = `${item.itemHrid}|${item.count}|${item.enhancementLevel || 0}`;
                    inventoryLookup.set(key, item);
                }
            }
        }

        // OPTIMIZATION: Pre-fetch all market prices in one batch
        const itemsToPrice = [];
        for (const item of inventory) {
            if (item.itemLocationHrid === '/item_locations/inventory') {
                itemsToPrice.push({
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel || 0,
                });
            }
        }
        const priceCache = marketAPI.getPricesBatch(itemsToPrice);
        const outlierKeys = applyOutlierGuardToPriceCache(priceCache);

        // Get settings for high enhancement cost mode. The expensive
        // calculateEnhancementPath path only runs when the Net Worth feature
        // is enabled — disabling that feature skips the per-item enhancement
        // simulation that can take 100+ ms for each +20 piece and freeze the
        // tab during init when the inventory has many high-enhancement items.
        const useHighEnhancementCost =
            config.getSetting('networth_highEnhancementUseCost') && config.isFeatureEnabled('networth');
        const minLevel = config.getSetting('networth_highEnhancementMinLevel') || 13;

        // Currency items to skip (actual currencies, not category) - dungeon tokens are handled
        // separately below since, unlike these, they have a derivable gold-equivalent value.
        const currencyHrids = new Set(['/items/gold_coin', '/items/cowbell', '/items/task_token']);

        for (const itemElem of itemElems) {
            // Get item HRID from the icon's <use> sprite reference, not the translatable
            // aria-label - the label is rendered in whatever language the player has selected
            // in-game, while the sprite href is a stable internal asset ID (e.g. #radiant_fiber),
            // so this works regardless of locale.
            const itemHrid = this.getItemHridFromContainer(itemElem);
            if (!itemHrid) {
                console.warn('[InventoryBadgeManager] Could not find HRID for item container:', itemElem);
                continue;
            }

            // Skip actual currency items
            if (currencyHrids.has(itemHrid)) {
                setItemPrices(itemElem, 0, 0, 0);
                continue;
            }

            // Get item count
            const countElem = itemElem.querySelector('[class*="Item_count"]');
            if (!countElem) continue;

            const itemCount = parseItemCount(countElem.textContent, 0);

            // Dungeon tokens (Pirate/Chimerical/Sinister/Enchanted): no direct market listing,
            // but each is spendable in its Token Shop for an item that does trade - use the same
            // best gold-per-token valuation Net Worth already relies on (calculateDungeonTokenValue),
            // instead of leaving these at 0 like an actual non-convertible currency.
            if (DUNGEON_TOKEN_HRIDS.has(itemHrid)) {
                const tokenValue = calculateDungeonTokenValue(itemHrid, 'profitCalc_pricingMode', null);
                const perToken = tokenValue?.value > 0 ? tokenValue.value : 0;
                setItemPrices(itemElem, perToken, perToken, itemCount, Boolean(perToken > 0 && tokenValue.isOutlier));
                continue;
            }

            // Guild Credits: no market listing, valued at the cheapest tradeable item that converts
            // into them (ask-based for the ask total, bid-based for the bid total). Opt-out setting
            // shared with Net Worth.
            if (GUILD_CREDIT_HRIDS.has(itemHrid) && config.getSetting('networth_includeGuildCredits') !== false) {
                const askCredit = getGuildCreditValue(itemHrid, gameData.itemDetailMap, 'sell');
                const bidCredit = getGuildCreditValue(itemHrid, gameData.itemDetailMap, 'buy');
                const askPerCredit = askCredit?.value || 0;
                const bidPerCredit = bidCredit?.value || 0;
                setItemPrices(
                    itemElem,
                    askPerCredit,
                    bidPerCredit,
                    itemCount,
                    Boolean(askCredit?.isOutlier || bidCredit?.isOutlier)
                );
                continue;
            }

            // Labyrinth Tokens and scrolls: no market listing, valued through the Labyrinth shop (best
            // gold per token). Opt-out setting shared with Net Worth.
            if (
                LABYRINTH_VALUED_HRIDS.has(itemHrid) &&
                config.getSetting('networth_includeLabyrinthValues') !== false
            ) {
                const labyrinthValue = calculateLabyrinthItemValue(itemHrid);
                const perItem = labyrinthValue?.value > 0 ? labyrinthValue.value : 0;
                setItemPrices(itemElem, perItem, perItem, itemCount, Boolean(perItem > 0 && labyrinthValue.isOutlier));
                continue;
            }

            // Get item details (reused throughout)
            const itemDetails = gameData.itemDetailMap[itemHrid];

            // Handle trainee items (untradeable, no market data)
            if (itemHrid.includes('trainee_')) {
                // EXCEPTION: Trainee charms should use vendor price
                const equipmentType = itemDetails?.equipmentDetail?.type;
                const isCharm = equipmentType === '/equipment_types/charm';
                const sellPrice = itemDetails?.sellPrice;

                const price = isCharm && sellPrice ? sellPrice : 0;
                setItemPrices(itemElem, price, price, itemCount);
                continue;
            }

            // Handle openable containers (chests, crates, caches)
            if (itemDetails?.isOpenable && expectedValueCalculator.isInitialized) {
                const evData = expectedValueCalculator.calculateExpectedValue(itemHrid);
                if (evData && evData.expectedValue > 0) {
                    let netValue = evData.expectedValue;
                    let isOutlier = evData.hasOutlierPrices || false;

                    const chestKeyHrid = DUNGEON_CHEST_CHEST_KEYS[itemHrid];
                    if (chestKeyHrid) {
                        const keyPriceInfo = getKeyPriceInfo(chestKeyHrid);
                        netValue -= keyPriceInfo.price ?? 0;
                        isOutlier = isOutlier || keyPriceInfo.isOutlier;
                    }

                    setItemPrices(itemElem, netValue, netValue, itemCount, isOutlier);
                    continue;
                }
            }

            // Match to inventory item to get enhancement level
            const enhEl = itemElem.querySelector('[class*="Item_enhancementLevel"]');
            const domEnhancementLevel = enhEl ? parseInt(enhEl.textContent.trim().replace('+', ''), 10) || 0 : 0;
            const key = `${itemHrid}|${itemCount}|${domEnhancementLevel}`;
            const inventoryItem = inventoryLookup.get(key);
            const enhancementLevel = inventoryItem?.enhancementLevel || 0;

            // Check if item is equipment
            const isEquipment = !!itemDetails?.equipmentDetail;

            let askPrice = 0;
            let bidPrice = 0;

            // Determine pricing method
            if (isEquipment && useHighEnhancementCost && enhancementLevel >= minLevel) {
                // Use enhancement cost calculation for high-level equipment
                const cachedCost = networthCache.get(itemHrid, enhancementLevel);

                if (cachedCost !== null) {
                    // Use cached value for both ask and bid
                    askPrice = cachedCost;
                    bidPrice = cachedCost;
                } else {
                    // Calculate enhancement cost
                    const enhancementParams = getEnhancingParams();
                    const enhancementPath = calculateEnhancementPath(itemHrid, enhancementLevel, enhancementParams);

                    if (enhancementPath && enhancementPath.optimalStrategy) {
                        const enhancementCost = enhancementPath.optimalStrategy.totalCost;

                        // Cache the result
                        networthCache.set(itemHrid, enhancementLevel, enhancementCost);

                        // Use enhancement cost for both ask and bid
                        askPrice = enhancementCost;
                        bidPrice = enhancementCost;
                    } else {
                        // Enhancement calculation failed, fallback to market price
                        const key = `${itemHrid}:${enhancementLevel}`;
                        const marketPrice = priceCache.get(key);
                        if (marketPrice) {
                            askPrice = marketPrice.ask > 0 ? marketPrice.ask : 0;
                            bidPrice = marketPrice.bid > 0 ? marketPrice.bid : 0;
                        }
                    }
                }
            } else {
                // Use market price (for non-equipment or low enhancement levels)
                const key = `${itemHrid}:${enhancementLevel}`;
                const marketPrice = priceCache.get(key);

                // Start with whatever market data exists
                if (marketPrice) {
                    askPrice = marketPrice.ask > 0 ? marketPrice.ask : 0;
                    bidPrice = marketPrice.bid > 0 ? marketPrice.bid : 0;
                }

                // For enhanced equipment, fill in missing prices with enhancement cost.
                // Same gate as the primary high-enhancement branch above: this fallback
                // runs calculateEnhancementPath per item, which is the actual freeze
                // source for +20 inventories. Skip it when Net Worth is disabled.
                if (
                    useHighEnhancementCost &&
                    isEquipment &&
                    enhancementLevel > 0 &&
                    (askPrice === 0 || bidPrice === 0)
                ) {
                    // Check cache first
                    const cachedCost = networthCache.get(itemHrid, enhancementLevel);
                    let enhancementCost = cachedCost;

                    if (cachedCost === null) {
                        // Calculate enhancement cost
                        const enhancementParams = getEnhancingParams();
                        const enhancementPath = calculateEnhancementPath(itemHrid, enhancementLevel, enhancementParams);

                        if (enhancementPath && enhancementPath.optimalStrategy) {
                            enhancementCost = enhancementPath.optimalStrategy.totalCost;
                            networthCache.set(itemHrid, enhancementLevel, enhancementCost);
                        } else {
                            enhancementCost = null;
                        }
                    }

                    // Fill in missing prices
                    if (enhancementCost !== null) {
                        if (askPrice === 0) askPrice = enhancementCost;
                        if (bidPrice === 0) bidPrice = enhancementCost;
                    }
                } else if (isEquipment && enhancementLevel === 0 && askPrice === 0 && bidPrice === 0) {
                    // For unenhanced equipment with no market data, use crafting cost
                    const craftingCost = this.calculateCraftingCost(itemHrid);
                    if (craftingCost > 0) {
                        askPrice = craftingCost;
                        bidPrice = craftingCost;
                    } else if (!this.warnedItems.has(itemHrid)) {
                        // No crafting recipe found (likely drop-only item) - silently skip
                        this.warnedItems.add(itemHrid);
                    }
                } else if (!isEquipment && askPrice === 0 && bidPrice === 0) {
                    // Non-equipment with no market data - silently skip
                    if (!this.warnedItems.has(itemHrid)) {
                        this.warnedItems.add(itemHrid);
                    }
                    // Leave values at 0 (no badge will be shown)
                }
            }

            // Apply market tax if setting is enabled
            if (config.getSetting('invSort_netOfTax')) {
                const taxRate = itemHrid === COWBELL_BAG_HRID ? COWBELL_BAG_TAX : MARKET_TAX;
                askPrice *= 1 - taxRate;
                bidPrice *= 1 - taxRate;
            }

            setItemPrices(itemElem, askPrice, bidPrice, itemCount, outlierKeys.has(`${itemHrid}:${enhancementLevel}`));
        }
    }

    /**
     * Calculate crafting cost for an item (used for unenhanced equipment with no market data)
     * @param {string} itemHrid - Item HRID
     * @returns {number} Total material cost or 0 if not craftable
     */
    calculateCraftingCost(itemHrid) {
        const recipe = findProductionRecipe(dataManager.getInitClientData()?.actionDetailMap, itemHrid);
        if (!recipe) return 0;
        const { action, output } = recipe;
        let inputCost = 0;
        for (const input of action.inputItems || []) {
            const inputPrice = getItemPrice(input.itemHrid, { mode: 'ask' }) || 0;
            inputCost += inputPrice * input.count;
        }
        // Artisan Tea applies only to materials, never to the upgrade item.
        const upgradeCost = action.upgradeItemHrid ? getItemPrice(action.upgradeItemHrid, { mode: 'ask' }) || 0 : 0;
        return (inputCost * 0.9 + upgradeCost) / (output.count || 1);
    }

    /**
     * Get an item's HRID from its inventory container's icon sprite reference — locale
     * independent, unlike the translatable aria-label text.
     * @param {HTMLElement} itemContainer - Inventory item container element
     * @returns {string|null} Item HRID or null
     */
    getItemHridFromContainer(itemContainer) {
        const useElement = itemContainer.querySelector('svg use');
        if (!useElement) return null;

        const href = useElement.getAttribute('href');
        const match = href?.match(/#(.+)$/);
        return match ? `/items/${match[1]}` : null;
    }

    /**
     * Check if item has any badges
     * @param {Element} itemElem - Item container element
     * @returns {boolean} True if item has any badge elements
     */
    itemHasBadges(itemElem) {
        return !!itemElem.querySelector('.mwi-badge-price-bid, .mwi-badge-price-ask, .mwi-stack-price');
    }

    /**
     * Disable and cleanup
     */
    disable() {
        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];
        this.providers.clear();
        this.invalidateCache();
        this.currentInventoryElem = null;
        this.isInitialized = false;
    }
}

const inventoryBadgeManager = new InventoryBadgeManager();

export default inventoryBadgeManager;
