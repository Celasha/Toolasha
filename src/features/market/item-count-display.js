/**
 * Market Item Count Display Module
 *
 * Shows inventory count on market item tiles
 * Ported from Ranged Way Idle's visibleItemCountMarket feature
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';

const MARKET_ROOT_CLASS = 'MarketplacePanel_marketplacePanel';
const MARKET_CONTAINER_CLASS = 'MarketplacePanel_marketItems';
const MARKET_ROOT = `[class*="${MARKET_ROOT_CLASS}"]`;
const MARKET_CONTAINER = `[class*="${MARKET_CONTAINER_CLASS}"]`;

class ItemCountDisplay {
    constructor() {
        this.unregisterObservers = [];
        this.isInitialized = false;
        this.itemsUpdatedHandler = null;
        this.roots = new Set();
        this.containers = new Set();
        this.debounceTimer = null;
    }

    /**
     * Initialize the item count display
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('market_visibleItemCount')) {
            return;
        }

        this.isInitialized = true;
        this.setupObserver();
        this.setupInventoryListener();
    }

    /**
     * Setup DOM observer to watch for market panels
     */
    setupObserver() {
        const trackContainer = (container) => {
            if (!container.isConnected) return;
            this.pruneContainers();
            this.containers.add(container);
            this.updateItemCounts(container);
        };
        const trackRoot = (root) => {
            if (!root.isConnected) return;
            this.pruneContainers();
            this.roots.add(root);
        };
        this.unregisterObservers.push(
            domObserver.onClass('ItemCountDisplay', MARKET_CONTAINER_CLASS, trackContainer),
            domObserver.onClass('ItemCountDisplay-Root', MARKET_ROOT_CLASS, trackRoot),
            domObserver.onReady('ItemCountDisplay', () => {
                document.querySelectorAll(MARKET_ROOT).forEach(trackRoot);
                document.querySelectorAll(MARKET_CONTAINER).forEach(trackContainer);
            })
        );
    }

    /** @private */
    pruneContainers() {
        for (const root of this.roots) if (!root.isConnected) this.roots.delete(root);
        for (const container of this.containers) if (!container.isConnected) this.containers.delete(container);
    }

    /**
     * Listen for inventory changes and refresh counts
     */
    setupInventoryListener() {
        this.itemsUpdatedHandler = () => {
            if (this.debounceTimer !== null) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = null;
            }
            this.pruneContainers();
            if (!this.containers.size && !this.roots.size) return;
            this.debounceTimer = setTimeout(() => {
                this.debounceTimer = null;
                this.pruneContainers();
                // React can reuse a mounted element by changing only its class.
                // Look for a newly active grid only within an open marketplace.
                const active = [...this.containers].filter((container) => container.matches(MARKET_CONTAINER));
                for (const root of this.roots) {
                    if (!root.matches(MARKET_ROOT) || active.some((grid) => root.contains(grid))) continue;
                    const grid = root.querySelector(MARKET_CONTAINER);
                    if (grid) {
                        this.containers.add(grid);
                        active.push(grid);
                    }
                }
                for (const container of active) this.updateItemCounts(container);
            }, 250);
        };
        dataManager.on('items_updated', this.itemsUpdatedHandler);
    }

    /**
     * Update item counts for all items in market container
     * @param {HTMLElement} marketContainer - The market items container
     */
    updateItemCounts(marketContainer) {
        // Build item count map from inventory
        const itemCountMap = this.buildItemCountMap();

        // Find all clickable item tiles
        const itemTiles = marketContainer.querySelectorAll('[class*="Item_clickable"]');

        const dimOpacity = String(config.getSettingValue('market_visibleItemCountOpacity', 0.25));
        for (const itemTile of itemTiles) {
            this.updateSingleItem(itemTile, itemCountMap, dimOpacity);
        }
    }

    /**
     * Build a map of itemHrid → count from inventory
     * @returns {Object} Map of item HRIDs to counts
     */
    buildItemCountMap() {
        const itemCountMap = {};
        const inventory = dataManager.getInventory();
        const includeEquipped = config.getSetting('market_visibleItemCountIncludeEquipped');

        if (!inventory) {
            return itemCountMap;
        }

        // Count inventory items only (sum across all enhancement levels)
        for (const item of inventory) {
            if (!item.itemHrid || item.itemLocationHrid !== '/item_locations/inventory') continue;
            itemCountMap[item.itemHrid] = (itemCountMap[item.itemHrid] || 0) + (item.count || 0);
        }

        // Optionally include equipped items
        if (includeEquipped) {
            const equipment = dataManager.getEquipment();
            if (equipment) {
                for (const slot of equipment.values()) {
                    if (slot && slot.itemHrid) {
                        itemCountMap[slot.itemHrid] = (itemCountMap[slot.itemHrid] || 0) + 1;
                    }
                }
            }
        }

        return itemCountMap;
    }

    /**
     * Update a single item tile with count
     * @param {HTMLElement} itemTile - The item tile element
     * @param {Object} itemCountMap - Map of item HRIDs to counts
     * @param {string} dimOpacity - Opacity when an item is not owned
     */
    updateSingleItem(itemTile, itemCountMap, dimOpacity) {
        // Extract item HRID from SVG use element
        const useElement = itemTile.querySelector('use');
        if (!useElement || !useElement.href || !useElement.href.baseVal) {
            return;
        }

        // Extract item ID from href (e.g., "#iron_bar" -> "iron_bar")
        const itemId = useElement.href.baseVal.split('#')[1];
        if (!itemId) {
            return;
        }

        const itemHrid = `/items/${itemId}`;
        const itemCount = itemCountMap[itemHrid] || 0;

        // Find or create count display element
        let countDiv = itemTile.querySelector('.mwi-item-count');
        if (!countDiv) {
            countDiv = document.createElement('div');
            countDiv.className = 'mwi-item-count';
            itemTile.appendChild(countDiv);

            // Set positioning (only on first creation)
            itemTile.style.position = 'relative';
            countDiv.style.position = 'absolute';
            countDiv.style.bottom = '-1px';
            countDiv.style.right = '2px';
            countDiv.style.textAlign = 'right';
            countDiv.style.fontSize = '0.85em';
            countDiv.style.fontWeight = 'bold';
            countDiv.style.pointerEvents = 'none';
        }

        const opacity = itemCount === 0 ? dimOpacity : '1';
        const text = itemCount === 0 ? '' : String(itemCount);
        if (itemTile.style.opacity !== opacity) itemTile.style.opacity = opacity;
        if (countDiv.textContent !== text) countDiv.textContent = text;
    }

    /**
     * Disable the item count display
     */
    disable() {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = null;
        this.containers.clear();
        this.roots.clear();
        this.unregisterObservers.forEach((unregister) => unregister());
        this.unregisterObservers = [];

        if (this.itemsUpdatedHandler) {
            dataManager.off('items_updated', this.itemsUpdatedHandler);
            this.itemsUpdatedHandler = null;
        }

        // Remove all injected count displays and reset opacity
        document.querySelectorAll('.mwi-item-count').forEach((el) => el.remove());
        document.querySelectorAll('[class*="Item_clickable"]').forEach((tile) => {
            tile.style.opacity = '1.0';
        });

        this.isInitialized = false;
    }
}

const itemCountDisplay = new ItemCountDisplay();

export default itemCountDisplay;
