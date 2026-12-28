/**
 * Inventory Sort Module
 * Sorts inventory items by Ask/Bid price with optional stack value badges
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import marketAPI from '../../api/marketplace.js';
import storage from '../../core/storage.js';
import { t } from '../../core/i18n.js';
import { formatKMB } from '../../utils/formatters.js';
import dataManager from '../../core/data-manager.js';
import inventoryBadgeManager from './inventory-badge-manager.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { getItemCategoryName } from '../../utils/game-i18n.js';

// Locale-aware sets of category labels. The English label is always included;
// if the game's i18n returns a translated label we include that too.
let equipmentLabels = null;
let lootsLabels = null;
export function isEquipmentCategoryName(name) {
    if (!equipmentLabels) {
        const en = 'Equipment';
        const translated = getItemCategoryName('/item_categories/equipment', en);
        equipmentLabels = new Set([en, translated]);
    }
    return equipmentLabels.has(name);
}
export function isLootsCategoryName(name) {
    if (!lootsLabels) {
        const en = 'Loots';
        const translated = getItemCategoryName('/item_categories/loots', en);
        lootsLabels = new Set([en, translated]);
    }
    return lootsLabels.has(name);
}

/**
 * InventorySort class manages inventory sorting and price badges
 */
class InventorySort {
    constructor() {
        this.currentMode = 'none'; // 'ask', 'bid', 'none'
        this.modeChangeListeners = [];
        this.unregisterHandlers = [];
        this.currentInventoryElem = null;
        this.warnedItems = new Set(); // Track items we've already warned about
        this.isCalculating = false; // Guard flag to prevent recursive calls
        this.isInitialized = false;
        this.itemsUpdatedHandler = null;
        this.itemsUpdatedDebounceTimer = null; // Debounce timer for items_updated events
        this.priceUpdateHandler = null; // Handler for market price updates
        this.priceUpdateDebounceTimer = null; // Debounce timer for price updates
        this.DEBOUNCE_DELAY = 300; // 300ms debounce for event handlers
        this.timerRegistry = createTimerRegistry();
    }

    /**
     * Setup settings listeners for feature toggle and color changes
     */
    setupSettingListener() {
        config.onSettingChange('invSort', async (value) => {
            if (value) {
                await this.initialize();
            } else {
                this.disable();
            }
        });

        config.onSettingChange('color_accent', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });

        config.onSettingChange('invSort_showBadges', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });

        config.onSettingChange('invSort_collapseAll', (value) => {
            if (!this.isInitialized) return;
            document.querySelectorAll('.mwi-inventory-sort-controls').forEach((controls) => {
                controls.querySelector('.mwi-inventory-collapse-all')?.remove();
                const inventoryElem = controls.nextElementSibling;
                if (value && inventoryElem) controls.appendChild(this.createCollapseButton(inventoryElem));
            });
        });

        config.onSettingChange('invSort_badgesOnNone', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });
    }

    /**
     * Initialize inventory sort feature
     */
    async initialize() {
        if (!config.getSetting('invSort')) {
            return;
        }

        if (this.unregisterHandlers.length > 0) {
            return;
        }

        // Load persisted settings
        await this.loadSettings();

        // Register with badge manager for coordinated rendering (MUST BE BEFORE checking existing inventory)
        inventoryBadgeManager.registerProvider(
            'inventory-stack-price',
            (itemElem) => this.renderBadgesForItem(itemElem),
            50 // Priority: render before bid/ask badges (lower = earlier)
        );

        // Check if inventory is already open
        // The game can have more than one inventory in the page at once (a hidden copy in the side
        // panel and a visible one in the main panel, depending on the window width), so every copy
        // gets its own controls.
        const existingInventories = document.querySelectorAll('[class*="Inventory_items"]');
        if (existingInventories.length > 0) {
            existingInventories.forEach((existingInv) => this.injectSortControls(existingInv));
            this.applyCurrentSort();
        }

        // Watch for inventory panel (for future opens/reloads)
        const unregister = domObserver.onClass('InventorySort', 'Inventory_items', (elem) => {
            this.currentInventoryElem = elem;
            this.injectSortControls(elem);
            this.applyCurrentSort();
        });
        this.unregisterHandlers.push(unregister);

        // Store handler reference for cleanup with debouncing
        this.itemsUpdatedHandler = () => {
            clearTimeout(this.itemsUpdatedDebounceTimer);
            this.itemsUpdatedDebounceTimer = setTimeout(() => {
                if (this.currentInventoryElem) {
                    inventoryBadgeManager.invalidateCache();
                    this.applyCurrentSort();
                }
            }, this.DEBOUNCE_DELAY);
        };

        // Listen for inventory changes to recalculate prices
        dataManager.on('items_updated', this.itemsUpdatedHandler);

        // Listen for market data updates to refresh badges
        this.setupMarketDataListener();

        this.isInitialized = true;
    }

    /**
     * Setup listener for market data updates
     */
    setupMarketDataListener() {
        // Listen for market price updates
        const priceUpdateHandler = () => {
            // Debounce price updates to avoid excessive recalculation
            clearTimeout(this.priceUpdateDebounceTimer);
            this.priceUpdateDebounceTimer = setTimeout(() => {
                if (this.currentInventoryElem && this.isInitialized) {
                    this.applyCurrentSort();
                }
            }, 500); // 500ms debounce for price updates
        };

        marketAPI.on(priceUpdateHandler);

        // Store handler for cleanup
        this.priceUpdateHandler = priceUpdateHandler;

        // If market data isn't loaded yet, retry periodically
        if (!marketAPI.isLoaded()) {
            let retryCount = 0;
            const maxRetries = 10;
            const retryInterval = 500; // 500ms between retries

            const retryCheck = setInterval(() => {
                retryCount++;

                if (marketAPI.isLoaded()) {
                    clearInterval(retryCheck);

                    // Refresh if inventory is still open
                    if (this.currentInventoryElem) {
                        this.applyCurrentSort();
                    }
                } else if (retryCount >= maxRetries) {
                    console.warn('[InventorySort] Market data still not available after', maxRetries, 'retries');
                    clearInterval(retryCheck);
                }
            }, retryInterval);

            this.timerRegistry.registerInterval(retryCheck);
        }
    }

    /**
     * Load settings from storage
     */
    async loadSettings() {
        try {
            const settings = await storage.getJSON('inventorySort', 'settings');
            if (settings && settings.mode) {
                this.currentMode = settings.mode;
            }
        } catch (error) {
            console.error('[InventorySort] Failed to load settings:', error);
        }
    }

    /**
     * Save settings to storage
     */
    saveSettings() {
        try {
            storage.setJSON(
                'inventorySort',
                {
                    mode: this.currentMode,
                },
                'settings',
                true // immediate write for user preference
            );
        } catch (error) {
            console.error('[InventorySort] Failed to save settings:', error);
        }
    }

    /**
     * Inject sort controls into inventory panel
     * @param {Element} inventoryElem - Inventory items container
     */
    injectSortControls(inventoryElem) {
        // Set current inventory element
        this.currentInventoryElem = inventoryElem;

        // Check if this inventory already has its controls
        if (inventoryElem.previousElementSibling?.classList.contains('mwi-inventory-sort-controls')) {
            return;
        }

        // Create controls container
        const controlsContainer = document.createElement('div');
        controlsContainer.className = 'mwi-inventory-sort-controls';
        controlsContainer.style.cssText = `
            color: ${config.COLOR_ACCENT};
            font-size: 0.875rem;
            text-align: left;
            margin-top: -8px;
            margin-bottom: 0;
            display: flex;
            align-items: center;
            gap: 3px;
        `;

        // Sort label and buttons
        const sortLabel = document.createElement('span');
        sortLabel.textContent = t('inventorySort.sortLabel');

        const askButton = this.createSortButton(t('inventorySort.askButtonLabel'), 'ask');
        const bidButton = this.createSortButton(t('inventorySort.bidButtonLabel'), 'bid');
        const noneButton = this.createSortButton(t('inventorySort.noneButtonLabel'), 'none');

        // Assemble controls
        controlsContainer.appendChild(sortLabel);
        controlsContainer.appendChild(askButton);
        controlsContainer.appendChild(bidButton);
        controlsContainer.appendChild(noneButton);
        if (config.getSetting('invSort_collapseAll')) {
            controlsContainer.appendChild(this.createCollapseButton(inventoryElem));
        }

        // Insert before inventory
        inventoryElem.insertAdjacentElement('beforebegin', controlsContainer);

        // Update button states
        this.updateButtonStates();
    }

    /**
     * Create a sort button
     * @param {string} label - Button label
     * @param {string} mode - Sort mode
     * @returns {Element} Button element
     */
    createSortButton(label, mode) {
        const button = document.createElement('button');
        button.textContent = label;
        button.dataset.mode = mode;
        button.style.cssText = `
            border-radius: 4px;
            padding: 2px 8px;
            border: none;
            cursor: pointer;
            font-size: 12px;
            transition: all 0.2s;
        `;

        button.addEventListener('click', () => {
            this.setSortMode(mode);
        });

        return button;
    }

    /**
     * The game's own category headings in the tab being shown, split by whether they are folded. A folded
     * heading reads "+ Name (count)" in the game's own text. Headings that are hidden (Toolasha's flattened
     * custom-tab layout hides them) are left out, so folding never changes what that layout shows.
     * @param {Element} inventoryElem - Inventory items container
     * @returns {{expanded: Element[], collapsed: Element[]}}
     */
    getCategoryToggles(inventoryElem) {
        const headings = inventoryElem.querySelectorAll(
            '[class*="TabPanel_tabPanel"]:not([class*="TabPanel_hidden"]) [class*="Inventory_categoryButton"]'
        );
        const toggles = { expanded: [], collapsed: [] };
        for (const heading of headings) {
            if (window.getComputedStyle(heading).display === 'none') continue;
            // The "+ " is hard-coded in the game's client, not a translated string
            const isCollapsed = heading.textContent.trim().startsWith('+');
            (isCollapsed ? toggles.collapsed : toggles.expanded).push(heading);
        }
        return toggles;
    }

    /**
     * A button that folds every open category heading, or opens them all again once none is open. It clicks
     * the game's own headings, so the game keeps the folded state itself (saved in the browser, not sent
     * anywhere).
     * @param {Element} inventoryElem - Inventory items container
     * @returns {Element} Button element
     */
    createCollapseButton(inventoryElem) {
        const button = document.createElement('button');
        button.className = 'mwi-inventory-collapse-all';
        button.style.cssText = `
            border-radius: 4px;
            padding: 2px 8px;
            margin-left: 6px;
            border: none;
            cursor: pointer;
            font-size: 12px;
            background-color: #444;
            color: #aaa;
        `;

        const updateLabel = () => {
            const { expanded, collapsed } = this.getCategoryToggles(inventoryElem);
            const opens = expanded.length === 0 && collapsed.length > 0;
            button.textContent = t(
                opens ? 'inventorySort.expandAllButtonLabel' : 'inventorySort.collapseAllButtonLabel'
            );
        };
        updateLabel();

        button.addEventListener('mouseenter', updateLabel);
        button.addEventListener('click', () => {
            const { expanded, collapsed } = this.getCategoryToggles(inventoryElem);
            const targets = expanded.length > 0 ? expanded : collapsed;
            targets.forEach((heading) => heading.click());
            // The game redraws the headings a moment after the clicks
            this.timerRegistry.registerTimeout(setTimeout(updateLabel, 100));
        });

        return button;
    }

    /**
     * Update button visual states based on current mode
     */
    updateButtonStates() {
        const buttons = document.querySelectorAll('.mwi-inventory-sort-controls button[data-mode]');
        buttons.forEach((button) => {
            const isActive = button.dataset.mode === this.currentMode;

            if (isActive) {
                button.style.backgroundColor = config.COLOR_ACCENT;
                button.style.color = 'black';
                button.style.fontWeight = 'bold';
            } else {
                button.style.backgroundColor = '#444';
                button.style.color = '#aaa';
                button.style.fontWeight = 'normal';
            }
        });
    }

    /**
     * Set sort mode and apply sorting
     * @param {string} mode - Sort mode ('ask', 'bid', 'none')
     */
    setSortMode(mode) {
        this.currentMode = mode;
        this.saveSettings();
        this.updateButtonStates();

        // Clear badge manager's processed tracking to force re-render with new mode
        inventoryBadgeManager.clearProcessedTracking();

        // Remove all existing stack price badges so they can be recreated with new settings
        const badges = document.querySelectorAll('.mwi-stack-price');
        badges.forEach((badge) => badge.remove());

        this.modeChangeListeners.forEach((fn) => fn(mode));
        this.applyCurrentSort();
    }

    /**
     * Register a callback to be called when sort mode changes.
     * Returns an unregister function.
     * @param {Function} fn
     * @returns {Function}
     */
    onModeChange(fn) {
        this.modeChangeListeners.push(fn);
        return () => {
            this.modeChangeListeners = this.modeChangeListeners.filter((f) => f !== fn);
        };
    }

    /**
     * Apply current sort mode to inventory
     */
    async applyCurrentSort() {
        if (!this.currentInventoryElem) return;

        // Prevent recursive calls (guard against DOM observer triggering during calculation)
        if (this.isCalculating) return;
        this.isCalculating = true;
        try {
            await inventoryBadgeManager.renderAllBadges();

            // Narrow screens can have both a visible and a hidden inventory. Drop
            // detached references so an absent panel costs no further page scans.
            const inventoryElems = document.querySelectorAll('[class*="Inventory_items"]');
            if (!this.currentInventoryElem?.isConnected) this.currentInventoryElem = inventoryElems[0] ?? null;
            for (const inventoryElem of inventoryElems) this.sortInventoryElem(inventoryElem);
        } finally {
            this.isCalculating = false;
        }
    }

    /**
     * Apply the current sort mode to one inventory element
     * @param {Element} inventoryElem - Inventory items container
     */
    sortInventoryElem(inventoryElem) {
        // Skip order assignments when custom tabs has taken over the layout -
        // badges are still updated, but tile order is managed by custom tabs.
        if (inventoryElem.classList.contains('toolasha-ct-active')) return;

        // Process each category
        for (const categoryDiv of inventoryElem.children) {
            // Get category name
            const categoryButton = categoryDiv.querySelector('[class*="Inventory_categoryButton"]');
            if (!categoryButton) continue;

            const categoryName = categoryButton.textContent.trim();

            // Equipment category: check setting for whether to enable sorting
            // Loots category: always disable sorting (but allow badges)
            const isEquipmentCategory = isEquipmentCategoryName(categoryName);
            const isLootsCategory = isLootsCategoryName(categoryName);
            const shouldSort = isLootsCategory
                ? false
                : isEquipmentCategory
                  ? config.getSetting('invSort_sortEquipment')
                  : true;

            // Ensure category label stays at top
            const label = categoryDiv.querySelector('[class*="Inventory_label"]');
            if (label) {
                label.style.order = Number.MIN_SAFE_INTEGER;
            }

            // Get all item elements
            const itemElems = categoryDiv.querySelectorAll('[class*="Item_itemContainer"]');

            if (shouldSort && this.currentMode !== 'none') {
                // Sort by price (prices already calculated by badge manager)
                this.sortItemsByPrice(itemElems, this.currentMode);
            } else {
                // Reset to default order
                itemElems.forEach((itemElem) => {
                    if (itemElem.style.order !== '0') itemElem.style.order = '0';
                });
            }
        }
    }

    /**
     * Sort items by price (ask or bid)
     * @param {NodeList} itemElems - Item elements
     * @param {string} mode - 'ask' or 'bid'
     */
    sortItemsByPrice(itemElems, mode) {
        // Convert NodeList to array with values
        const items = Array.from(itemElems).map((elem) => ({
            elem,
            value: parseFloat(elem.dataset[mode + 'Value']) || 0,
        }));

        // Sort by value descending (highest first)
        items.sort((a, b) => b.value - a.value);

        // Assign sequential order values (0, 1, 2, 3...)
        items.forEach((item, index) => {
            if (item.elem.style.order !== String(index)) item.elem.style.order = index;
        });
    }

    /**
     * Render stack price badge for a single item (called by badge manager)
     * @param {Element} itemElem - Item container element
     */
    renderBadgesForItem(itemElem) {
        // Determine if badges should be shown and which value to use
        let showBadges = false;
        let badgeValueKey = null;

        if (this.currentMode === 'none') {
            // When sort mode is 'none', check invSort_badgesOnNone setting
            const badgesOnNone = config.getSettingValue('invSort_badgesOnNone', 'None');
            if (badgesOnNone !== 'None') {
                showBadges = true;
                badgeValueKey = badgesOnNone.toLowerCase() + 'Value'; // 'askValue' or 'bidValue'
            }
        } else {
            // When sort mode is 'ask' or 'bid', check invSort_showBadges setting
            const showBadgesSetting = config.getSetting('invSort_showBadges');
            if (showBadgesSetting) {
                showBadges = true;
                badgeValueKey = this.currentMode + 'Value'; // 'askValue' or 'bidValue'
            }
        }

        // Show badge if enabled
        if (showBadges && badgeValueKey) {
            const stackValue = parseFloat(itemElem.dataset[badgeValueKey]) || 0;
            const existingBadge = itemElem.querySelector('.mwi-stack-price');

            if (stackValue > 0) {
                const isOutlier = itemElem.dataset.priceOutlier === '1';
                const outlierSuffix = isOutlier ? ' ⚠' : '';
                const outlierTitle = isOutlier ? t('marketData.outlierPriceWarningTooltip') : '';
                if (existingBadge) {
                    // Preserves this update path's existing precision (0), distinct from the
                    // newly-created badge's precision (2) below - a pre-existing inconsistency,
                    // not something to unify here.
                    const text = formatKMB(stackValue, 0) + outlierSuffix;
                    if (existingBadge.textContent !== text) existingBadge.textContent = text;
                    if (existingBadge.title !== outlierTitle) existingBadge.title = outlierTitle;
                } else {
                    this.renderPriceBadge(itemElem, stackValue, outlierSuffix, outlierTitle);
                }
            } else if (existingBadge) {
                existingBadge.remove();
            }
        }
    }

    /**
     * Update price badges on all items (legacy method - now delegates to manager)
     */
    updatePriceBadges() {
        inventoryBadgeManager.renderAllBadges();
    }

    /**
     * Render price badge on item
     * @param {Element} itemElem - Item container element
     * @param {number} stackValue - Total stack value
     * @param {string} [outlierSuffix] - Appended to the badge text when flagged (e.g. ' ⚠')
     * @param {string} [outlierTitle] - Tooltip text when flagged, empty string otherwise
     */
    renderPriceBadge(itemElem, stackValue, outlierSuffix = '', outlierTitle = '') {
        // Ensure item has relative positioning
        itemElem.style.position = 'relative';

        // Create badge element
        const badge = document.createElement('div');
        badge.className = 'mwi-stack-price';
        badge.style.cssText = `
            position: absolute;
            top: 2px;
            right: 2px;
            z-index: 1;
            color: ${config.COLOR_ACCENT};
            font-size: 0.7rem;
            font-weight: bold;
            text-align: right;
            pointer-events: none;
            text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000;
        `;
        badge.textContent = formatKMB(stackValue, 2) + outlierSuffix;
        badge.title = outlierTitle;

        // Insert into item
        const itemInner = itemElem.querySelector('[class*="Item_item"]');
        if (itemInner) {
            itemInner.appendChild(badge);
        }
    }

    /**
     * Refresh badges (called when badge setting changes)
     */
    refresh() {
        // Update controls container color
        document.querySelectorAll('.mwi-inventory-sort-controls').forEach((controls) => {
            controls.style.color = config.COLOR_ACCENT;
        });

        // Update button states (which includes colors)
        this.updateButtonStates();

        // Update all price badge colors
        document.querySelectorAll('.mwi-stack-price').forEach((badge) => {
            badge.style.color = config.COLOR_ACCENT;
        });
    }

    /**
     * Disable and cleanup
     */
    disable() {
        // Clear debounce timers
        clearTimeout(this.itemsUpdatedDebounceTimer);
        this.itemsUpdatedDebounceTimer = null;
        clearTimeout(this.priceUpdateDebounceTimer);
        this.priceUpdateDebounceTimer = null;

        if (this.itemsUpdatedHandler) {
            dataManager.off('items_updated', this.itemsUpdatedHandler);
            this.itemsUpdatedHandler = null;
        }

        if (this.priceUpdateHandler) {
            marketAPI.off(this.priceUpdateHandler);
            this.priceUpdateHandler = null;
        }

        this.timerRegistry.clearAll();

        // Unregister from badge manager
        inventoryBadgeManager.unregisterProvider('inventory-stack-price');

        // Remove controls
        document.querySelectorAll('.mwi-inventory-sort-controls').forEach((controls) => controls.remove());

        // Remove all badges
        const badges = document.querySelectorAll('.mwi-stack-price');
        badges.forEach((badge) => badge.remove());

        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];

        // Clear caches and state
        this.warnedItems.clear();
        this.currentInventoryElem = null;
        this.isInitialized = false;
    }
}

const inventorySort = new InventorySort();
inventorySort.setupSettingListener();

export default inventorySort;
