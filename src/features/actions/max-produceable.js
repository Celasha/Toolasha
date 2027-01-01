/**
 * Max Produceable Display Module
 *
 * Shows maximum craftable quantity on action panels based on current inventory.
 *
 * Example:
 * - Cheesy Sword requires: 10 Cheese, 5 Iron Bar
 * - Inventory: 120 Cheese, 65 Iron Bar
 * - Display: "Can produce: 12" (limited by 120/10 = 12)
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import loadoutState from '../../core/loadout-state.js';
import { t } from '../../core/i18n.js';
import marketAPI from '../../api/marketplace.js';
import actionPanelSort from './action-panel-sort.js';
import actionFilter from './action-filter.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import { calculateProductionProfit } from './production-profit.js';
import { ActionStatDisplay } from './action-stat-indicators.js';
import { formatKMB } from '../../utils/formatters.js';
import { calculateExpPerHour } from '../../utils/experience-calculator.js';
import { parseArtisanBonus } from '../../utils/tea-parser.js';
import { getDrinkEffectConcentration } from '../../utils/talisman-effects.js';
import { getWornTalismans } from '../../utils/action-context.js';
import { getActionHridFromIconHref } from '../../utils/game-lookups.js';
import { getActionName } from '../../utils/game-i18n.js';
import { GATHERING_TYPES, PRODUCTION_TYPES } from '../../utils/profit-constants.js';

/**
 * Build inventory index map for O(1) lookups. Only indexes the unenhanced (+0) stack of each
 * item: nobody spends an enhanced copy as crafting/upgrade material, so an enhanced stack must
 * never collide with (and silently replace) the +0 entry for the same itemHrid.
 * @param {Array} inventory - Inventory array from dataManager
 * @returns {Map} Map of itemHrid → inventory item
 */
function buildInventoryIndex(inventory) {
    const index = new Map();
    for (const item of inventory) {
        if (item.itemLocationHrid === '/item_locations/inventory' && !item.enhancementLevel) {
            index.set(item.itemHrid, item);
        }
    }
    return index;
}

const STAT_SETTINGS = [
    'profitCalc_pricingMode',
    'profitCalc_excludeSellTax',
    'actionPanel_maxProduceable',
    'actionPanel_showProfitPerHour_production',
    'actionPanel_showExpPerHour_production',
    'loadoutSnapshot',
];

class MaxProduceable extends ActionStatDisplay {
    constructor() {
        super({ production: true });
        this.unregisterObserver = null;
        this.itemsUpdatedHandler = null;
        this.characterSwitchingHandler = null;
        this.settingsHandler = null;
        this.profitCalcTimeout = null; // Debounce timer for deferred profit calculations
        this.actionNameToHridCache = null; // Cached reverse lookup map (name → hrid)
        this.isInitialized = false;
        this.itemsUpdatedDebounceTimer = null; // Debounce timer for items_updated events
        this.DEBOUNCE_DELAY = 300; // 300ms debounce for event handlers
    }

    /**
     * Initialize the max produceable display
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;

        // Initialize shared sort manager
        await actionPanelSort.initialize();

        this.setupObserver();

        // Store handler references for cleanup with debouncing
        this.itemsUpdatedHandler = () => {
            clearTimeout(this.itemsUpdatedDebounceTimer);
            this.itemsUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllCounts();
            }, this.DEBOUNCE_DELAY);
        };
        // House/achievement/MooPass/community/consumable/equipment/personal/guild buff changes
        // (TLA-028) don't fire items_updated/consumables_updated - route through the same
        // debounce so an achievement tier unlock etc. refreshes profit/hr and exp/hr too.
        this.characterSwitchingHandler = () => {
            this.clearAllReferences();
        };

        // Event-driven updates (no polling needed)
        dataManager.on('items_updated', this.itemsUpdatedHandler);
        dataManager.on('consumables_updated', this.itemsUpdatedHandler);
        dataManager.on('buffs_updated', this.itemsUpdatedHandler);
        dataManager.on('character_switching', this.characterSwitchingHandler);

        // Saved-loadout state can change without an items_updated event (editing a loadout,
        // changing its Exact/Highest mode, etc.). Reuse the same debounce bucket so a loadout
        // update that accompanies an inventory change coalesces into one action-card refresh.
        loadoutState.onUpdate(this.itemsUpdatedHandler);

        this.settingsHandler = () => this.updateAllCounts();
        for (const setting of STAT_SETTINGS) config.onSettingChange(setting, this.settingsHandler);
    }

    /**
     * Setup DOM observer to watch for action panels
     */
    setupObserver() {
        // Watch for skill action panels (in skill screen, not detail modal)
        this.unregisterObserver = domObserver.onClass('MaxProduceable', 'SkillAction_skillAction', (actionPanel) => {
            const isNew = !this.actionElements.has(actionPanel);
            this.injectMaxProduceable(actionPanel);

            // Only schedule a profit recalculation for genuinely new panels.
            // Panels that are already registered are being re-added by the sort
            // reorder (DocumentFragment move), not navigated to fresh — scheduling
            // updateAllCounts for them creates the sort→observer→updateAllCounts→sort
            // infinite loop that causes continuous flashing and CPU waste.
            if (!isNew) return;

            // Schedule profit calculation after panels settle
            // This prevents 20-50 simultaneous API calls during character switch
            this._scheduleProfitUpdate();
        });

        // Check for existing action panels that may already be open
        const existingPanels = document.querySelectorAll('[class*="SkillAction_skillAction"]');
        existingPanels.forEach((panel) => {
            this.injectMaxProduceable(panel);
        });

        // Calculate profits for existing panels after initial load
        if (existingPanels.length > 0) {
            this._scheduleProfitUpdate();
        }
    }

    _scheduleProfitUpdate() {
        clearTimeout(this.profitCalcTimeout);
        this.profitCalcTimeout = setTimeout(() => {
            this.profitCalcTimeout = null;
            this.updateAllCounts();
        }, 50);
    }

    /**
     * Inject max produceable display and pin icon into an action panel
     * @param {HTMLElement} actionPanel - The action panel element
     */
    injectMaxProduceable(actionPanel) {
        // Extract action HRID from panel
        const actionHrid = this.getActionHridFromPanel(actionPanel);

        if (!actionHrid) {
            return;
        }

        const actionDetails = dataManager.getActionDetails(actionHrid);
        if (!actionDetails) {
            return;
        }

        // Check if production action with inputs (for max produceable display)
        const isProductionAction = actionDetails.inputItems && actionDetails.inputItems.length > 0;

        // Check if already injected
        const existingDisplay = actionPanel.querySelector('.mwi-max-produceable');
        if (existingDisplay?.style.visibility === 'hidden') this.fitLineFontSizes(actionPanel, existingDisplay);
        const existingPin = actionPanel.querySelector('.mwi-action-pin');
        // A sort can reinsert the same node with just a pin, just a display, or both.
        // Keep the fitted lines for a matching tile and avoid scheduling another sort.
        if (existingPin || existingDisplay) {
            const previous = this.actionElements.get(actionPanel);
            if (
                previous?.actionHrid !== actionHrid ||
                previous.displayElement !== existingDisplay ||
                previous.pinElement !== existingPin
            ) {
                this.actionElements.set(actionPanel, {
                    actionHrid,
                    displayElement: existingDisplay,
                    pinElement: existingPin,
                });
            }
            if (existingPin) this.updatePinIcon(existingPin, actionHrid);
            if (existingDisplay) {
                this.scheduleStatsLayoutSync(actionPanel, existingDisplay);
                this.getResizeObserver().observe(existingDisplay);
            }
            return;
        }

        // Make sure the action panel has relative positioning
        if (actionPanel.style.position !== 'relative' && actionPanel.style.position !== 'absolute') {
            actionPanel.style.position = 'relative';
        }

        let display = null;

        // Only create max produceable display for production actions
        if (isProductionAction) {
            actionPanel.style.alignSelf = 'flex-start';
            actionPanel.style.overflow = 'visible';

            display = document.createElement('div');
            display.className = 'mwi-max-produceable';
            this.styleDisplay(display);

            actionPanel.appendChild(display);

            this.scheduleStatsLayoutSync(actionPanel, display);
            this.getResizeObserver().observe(display);
        }

        // Register production panels with sort manager regardless of pin feature state.
        // Gathering panels are registered by gathering-stats.js — skip them here to avoid
        // overwriting their profit data with null.
        if (isProductionAction) {
            actionPanelSort.registerPanel(actionPanel, actionHrid);
        }

        // Create pin icon only when the pinned page feature is enabled
        if (!config.getSetting('actions_pinnedPage')) {
            this.actionElements.set(actionPanel, {
                actionHrid,
                displayElement: display,
                pinElement: null,
            });
            if (display) {
                this.updateCount(actionPanel);
            }
            actionPanelSort.triggerSort();
            return;
        }

        // Create pin icon (for ALL actions - gathering and production)
        const pinIcon = document.createElement('div');
        pinIcon.className = 'mwi-action-pin';
        pinIcon.innerHTML = '📌'; // Pin emoji
        pinIcon.style.cssText = `
            position: absolute;
            bottom: 8px;
            right: 8px;
            font-size: 1.5em;
            cursor: pointer;
            transition: all 0.2s;
            z-index: 11;
            user-select: none;
        `;

        // Pin hover effect
        pinIcon.addEventListener('mouseenter', () => {
            if (!actionPanelSort.isPinned(actionHrid)) {
                pinIcon.style.filter = 'grayscale(50%) brightness(1)';
            }
        });
        pinIcon.addEventListener('mouseleave', () => {
            this.updatePinIcon(pinIcon, actionHrid);
        });

        // Pin click handler
        pinIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            this.togglePin(actionHrid, pinIcon);
        });

        // Set initial pin state
        this.updatePinIcon(pinIcon, actionHrid);

        actionPanel.appendChild(pinIcon);

        // Store reference
        this.actionElements.set(actionPanel, {
            actionHrid: actionHrid,
            displayElement: display,
            pinElement: pinIcon,
        });

        // Note: Profit calculation is deferred to updateAllCounts() in setupObserver()
        // This prevents 20-50 simultaneous API calls during character switch

        // Trigger debounced sort after panels are loaded
        actionPanelSort.triggerSort();
    }

    /**
     * Extract action HRID from action panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @returns {string|null} Action HRID or null
     */
    getActionHridFromPanel(actionPanel) {
        // Resolve via the tile's icon sprite href first - locale-independent, unlike the
        // translated action name text used as a fallback below.
        const useEl = actionPanel.querySelector('svg use');
        const hridFromIcon = getActionHridFromIconHref(useEl?.getAttribute('href'));
        if (hridFromIcon) {
            return hridFromIcon;
        }

        // Try to find action name from panel
        const nameElement = actionPanel.querySelector('div[class*="SkillAction_name"]');

        if (!nameElement) {
            return null;
        }

        const actionName = Array.from(nameElement.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent)
            .join('')
            .trim();

        // Build reverse lookup cache on first use (name → hrid). The tile renders the
        // game's translated action name in non-English locales, so index both the
        // English data name and the translated display name.
        if (!this.actionNameToHridCache) {
            const initData = dataManager.getInitClientData();
            if (!initData) {
                return null;
            }

            const indexName = (name, hrid) => {
                this.actionNameToHridCache.set(name, hrid);
                // Add ★ ↔ (R) variants so both display formats resolve
                if (name.includes('(R)')) {
                    this.actionNameToHridCache.set(name.replace(/\s*\(R\)/, ' ★'), hrid);
                } else if (name.includes('★')) {
                    this.actionNameToHridCache.set(name.replace(/\s*★/, ' (R)'), hrid);
                }
            };

            this.actionNameToHridCache = new Map();
            for (const [hrid, action] of Object.entries(initData.actionDetailMap)) {
                indexName(action.name, hrid);
                const translatedName = getActionName(hrid, action.name);
                if (translatedName !== action.name) {
                    indexName(translatedName, hrid);
                }
            }
        }

        // O(1) lookup instead of O(n) iteration
        return this.actionNameToHridCache.get(actionName) || null;
    }

    /**
     * Calculate max produceable count for an action
     * @param {string} actionHrid - The action HRID
     * @param {Map} inventoryIndex - Inventory index map (itemHrid → item)
     * @param {Object} gameData - Game data (optional, will fetch if not provided)
     * @returns {number|null} Max produceable count or null
     */
    calculateMaxProduceable(actionHrid, inventoryIndex = null, gameData = null) {
        const actionDetails = dataManager.getActionDetails(actionHrid);

        // Get inventory index if not provided
        if (!inventoryIndex) {
            const inventory = dataManager.getInventory();
            if (!inventory) return null;
            inventoryIndex = buildInventoryIndex(inventory);
        }

        if (!actionDetails) {
            return null;
        }

        // Get Artisan Tea reduction if active (applies to input materials only, not upgrade items)
        const equipment = dataManager.getEquipment();
        const itemDetailMap = gameData?.itemDetailMap || dataManager.getInitClientData()?.itemDetailMap || {};
        const drinkConcentration = getDrinkEffectConcentration(
            actionDetails.type,
            { equipment, talismans: getWornTalismans() },
            itemDetailMap
        );
        const activeDrinks = dataManager.getActionDrinkSlots(actionDetails.type);
        const artisanBonus = parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);

        // Calculate max crafts per input (using O(1) Map lookup instead of O(n) array find)
        let upgradeAccountedFor = false;
        const maxCraftsPerInput = actionDetails.inputItems.map((input) => {
            const invItem = inventoryIndex.get(input.itemHrid);
            const invCount = invItem?.count || 0;

            // Apply Artisan reduction (10% base, scaled by Drink Concentration)
            // Materials consumed per action = base requirement × (1 - artisan bonus)
            let materialsPerAction = input.count * (1 - artisanBonus);

            // If this input item is also the upgrade item, each craft consumes 1 additional
            // unit for the upgrade slot (not affected by Artisan Tea).
            if (actionDetails.upgradeItemHrid === input.itemHrid) {
                materialsPerAction += 1;
                upgradeAccountedFor = true;
            }

            return Math.floor(invCount / materialsPerAction);
        });

        let minCrafts = Math.min(...maxCraftsPerInput);

        // Check upgrade item (e.g., Enhancement Stones)
        // NOTE: Upgrade items are NOT affected by Artisan Tea (only regular inputItems are)
        // Skip if the upgrade item was already counted as part of an input's per-craft cost.
        if (actionDetails.upgradeItemHrid && !upgradeAccountedFor) {
            const upgradeItem = inventoryIndex.get(actionDetails.upgradeItemHrid);
            const upgradeCount = upgradeItem?.count || 0;
            minCrafts = Math.min(minCrafts, upgradeCount);
        }

        return minCrafts;
    }

    /**
     * Update display count for a single action panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {Map} inventoryIndex - Inventory index map (optional)
     */
    async updateCount(actionPanel, inventoryIndex = null) {
        const data = this.actionElements.get(actionPanel);

        if (!data) {
            return;
        }

        // Only calculate max crafts for production actions with display element
        let maxCrafts = null;
        if (data.displayElement) {
            maxCrafts = this.calculateMaxProduceable(data.actionHrid, inventoryIndex, dataManager.getInitClientData());

            if (maxCrafts === null) {
                data.displayElement.style.display = 'none';
                data.lastHtml = null; // Force the next render to rewrite and re-show the element
                this.syncStatsLayout(actionPanel, data.displayElement);
                return;
            }
        }

        // Store max produceable for sorting (null for gathering actions - no inputs to count)
        actionPanelSort.updateMaxProduceable(actionPanel, maxCrafts);

        // Calculate profit/hr (for both gathering and production)
        let profitPerHour = null;
        let hasMissingPrices = false;
        let outputPriceEstimated = false;
        let excludeSellTax = false;
        const actionDetails = dataManager.getActionDetails(data.actionHrid);

        if (actionDetails) {
            if (GATHERING_TYPES.includes(actionDetails.type)) {
                const profitData = await calculateGatheringProfit(data.actionHrid);
                profitPerHour = profitData?.profitPerHour || null;
                hasMissingPrices = profitData?.hasMissingPrices || false;
                excludeSellTax = profitData?.excludeSellTax || false;
            } else if (PRODUCTION_TYPES.includes(actionDetails.type)) {
                const profitData = await calculateProductionProfit(data.actionHrid);
                profitPerHour = profitData?.profitPerHour || null;
                hasMissingPrices = profitData?.hasMissingPrices || false;
                outputPriceEstimated = profitData?.outputPriceEstimated || false;
                excludeSellTax = profitData?.excludeSellTax || false;
            }
        }

        // Store profit value for sorting and update shared sort manager
        const resolvedProfitPerHour = hasMissingPrices ? null : profitPerHour;
        data.profitPerHour = resolvedProfitPerHour;
        actionPanelSort.updateProfit(actionPanel, resolvedProfitPerHour);

        // Check if we should hide actions with negative profit (unless pinned)
        const hideNegativeProfit = config.getSetting('actionPanel_hideNegativeProfit');
        const isPinned = actionPanelSort.isPinned(data.actionHrid);
        const isFilterHidden = actionFilter.isFilterHidden(actionPanel);

        if (isFilterHidden || (hideNegativeProfit && resolvedProfitPerHour < 0 && !isPinned)) {
            actionPanel.style.display = 'none';
            return;
        }
        actionPanel.style.display = '';

        // Only update display element if it exists (production actions only)
        if (!data.displayElement) {
            return;
        }

        // Calculate exp/hr using shared utility
        const expData = calculateExpPerHour(data.actionHrid);
        const expPerHour = expData?.expPerHour || null;

        // Color coding for "Can produce"
        let canProduceColor;
        if (maxCrafts === 0) {
            canProduceColor = config.COLOR_LOSS; // Red - can't craft
        } else if (maxCrafts < 5) {
            canProduceColor = config.COLOR_WARNING; // Orange/yellow - low materials
        } else {
            canProduceColor = config.COLOR_PROFIT; // Green - plenty of materials
        }

        // Store metrics for best action comparison
        data.maxCrafts = maxCrafts;
        data.expPerHour = expPerHour;
        data.hasMissingPrices = hasMissingPrices;
        data.outputPriceEstimated = outputPriceEstimated;
        actionPanelSort.updateExpPerHour(actionPanel, expPerHour);

        // Build display HTML using .mwi-action-stat-line divs so fitLineFontSizes
        // can size each line immediately — avoids the multi-second flash of tiny
        // unsized text that occurred when sizing was deferred to addBestActionIndicators.
        const showMaxProduceable = config.getSetting('actionPanel_maxProduceable');
        const showProfit = config.getSetting('actionPanel_showProfitPerHour_production');
        const showExp = config.getSetting('actionPanel_showExpPerHour_production');

        let html = '';

        if (showMaxProduceable) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span style="color: ${canProduceColor};">${t('maxProduceable.canProduceLine', { count: maxCrafts.toLocaleString() })}</span></div>`;
        }

        if (showProfit) {
            if (hasMissingPrices) {
                html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
                html += `<span data-stat="profit" style="color: ${config.SCRIPT_COLOR_ALERT};">${t('maxProduceable.profitUnknownLine')}</span></div>`;
            } else if (resolvedProfitPerHour !== null) {
                const profitColor = resolvedProfitPerHour >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS;
                const profitSign = resolvedProfitPerHour >= 0 ? '' : '-';
                const estimatedNote = outputPriceEstimated ? ' ⚠' : '';
                const sellTaxNote = excludeSellTax
                    ? ` <span style="color: ${config.COLOR_WARNING};" title="${t('maxProduceable.sellTaxExcludedTooltip')}">⚠</span>`
                    : '';
                html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
                html += `<span data-stat="profit" style="color: ${profitColor};">${t('maxProduceable.profitPerHourLine', { sign: profitSign, value: formatKMB(Math.abs(resolvedProfitPerHour)), note: estimatedNote })}${sellTaxNote}</span></div>`;
            }
        }

        if (showExp && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="exp" style="color: #fff;">${t('maxProduceable.expPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        if (showProfit && showExp && resolvedProfitPerHour !== null && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="overall" style="color: #fff;">${t('maxProduceable.effXpPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        this.renderStatLines(actionPanel, data, html);
    }

    /**
     * Update all counts
     */
    async updateAllCounts() {
        if (!this.actionElements.size) return;
        // This prevents all 20+ calculations from triggering simultaneous fetches
        if (!marketAPI.isLoaded()) {
            await marketAPI.fetch();
        }

        // Get inventory once and build index for O(1) lookups
        const inventory = dataManager.getInventory();

        if (!inventory) {
            return;
        }

        // Build inventory index once (O(n) cost, but amortized across all panels)
        const inventoryIndex = buildInventoryIndex(inventory);

        // Clean up stale references and update valid ones
        const updatePromises = [];
        for (const actionPanel of [...this.actionElements.keys()]) {
            if (document.body.contains(actionPanel)) {
                updatePromises.push(this.updateCount(actionPanel, inventoryIndex));
            } else {
                // Panel no longer in DOM - remove injected elements BEFORE deleting from Map
                const data = this.actionElements.get(actionPanel);
                if (data) {
                    if (data.displayElement) {
                        data.displayElement.innerHTML = ''; // Clear innerHTML to break references
                        data.displayElement.remove();
                        data.displayElement = null; // Null out reference for GC
                    }
                    if (data.pinElement) {
                        data.pinElement.innerHTML = ''; // Clear innerHTML to break references
                        data.pinElement.remove();
                        data.pinElement = null; // Null out reference for GC
                    }
                }
                this.actionElements.delete(actionPanel);
                actionPanelSort.unregisterPanel(actionPanel);
            }
        }

        // Wait for all updates to complete
        await Promise.all(updatePromises);

        // Find best actions and add indicators
        this.addBestActionIndicators();

        // Trigger sort via shared manager
        actionPanelSort.triggerSort();
    }

    /**
     * Toggle pin state for an action
     * @param {string} actionHrid - Action HRID to toggle
     * @param {HTMLElement} pinIcon - Pin icon element
     */
    async togglePin(actionHrid, pinIcon) {
        await actionPanelSort.togglePin(actionHrid);

        // Update icon appearance
        this.updatePinIcon(pinIcon, actionHrid);

        // Re-sort and re-filter panels
        await this.updateAllCounts();
    }

    /**
     * Update pin icon appearance based on pinned state
     * @param {HTMLElement} pinIcon - Pin icon element
     * @param {string} actionHrid - Action HRID
     */
    updatePinIcon(pinIcon, actionHrid) {
        const isPinned = actionPanelSort.isPinned(actionHrid);
        if (isPinned) {
            // Pinned: Full color, bright, larger
            pinIcon.style.filter = 'grayscale(0%) brightness(1.2) drop-shadow(0 0 3px rgba(255, 100, 0, 0.8))';
            pinIcon.style.transform = 'scale(1.1)';
        } else {
            // Unpinned: Grayscale, dimmed, normal size
            pinIcon.style.filter = 'grayscale(100%) brightness(0.7)';
            pinIcon.style.transform = 'scale(1)';
        }
        pinIcon.title = isPinned ? t('maxProduceable.unpinTooltip') : t('maxProduceable.pinTooltip');
    }

    /**
     * Clear all DOM references to prevent memory leaks during character switch
     */
    clearAllReferences() {
        // Clear profit calculation timeout
        if (this.profitCalcTimeout) {
            clearTimeout(this.profitCalcTimeout);
            this.profitCalcTimeout = null;
        }

        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }

        // CRITICAL: Remove injected DOM elements BEFORE clearing Maps
        // This prevents detached SVG elements from accumulating
        // Note: .remove() is safe to call even if element is already detached
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (data.displayElement) {
                data.displayElement.innerHTML = ''; // Clear innerHTML to break event listener references
                data.displayElement.remove();
                data.displayElement = null; // Null out reference for GC
            }
            if (data.pinElement) {
                data.pinElement.innerHTML = ''; // Clear innerHTML to break event listener references
                data.pinElement.remove();
                data.pinElement = null; // Null out reference for GC
            }
            actionPanel.style.marginBottom = '';
            actionPanel.style.overflow = '';
        }

        // Clear all action element references (prevents detached DOM memory leak)
        this.actionElements.clear();

        // Clear action name cache
        if (this.actionNameToHridCache) {
            this.actionNameToHridCache.clear();
            this.actionNameToHridCache = null;
        }

        // Clear shared sort manager's panel references
        actionPanelSort.clearAllPanels();
    }

    /**
     * Disable the max produceable display
     */
    disable() {
        // Clear debounce timers
        clearTimeout(this.itemsUpdatedDebounceTimer);
        this.itemsUpdatedDebounceTimer = null;

        if (this.itemsUpdatedHandler) {
            dataManager.off('items_updated', this.itemsUpdatedHandler);
            dataManager.off('buffs_updated', this.itemsUpdatedHandler);
            dataManager.off('consumables_updated', this.itemsUpdatedHandler);
            loadoutState.offUpdate(this.itemsUpdatedHandler);
            this.itemsUpdatedHandler = null;
        }
        if (this.characterSwitchingHandler) {
            dataManager.off('character_switching', this.characterSwitchingHandler);
            this.characterSwitchingHandler = null;
        }
        if (this.settingsHandler) {
            for (const setting of STAT_SETTINGS) config.offSettingChange(setting, this.settingsHandler);
            this.settingsHandler = null;
        }
        this.clearAllReferences();

        // Remove DOM observer
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        // Remove all injected elements
        document.querySelectorAll('.mwi-max-produceable').forEach((el) => el.remove());
        document.querySelectorAll('.mwi-action-pin').forEach((el) => el.remove());

        this.isInitialized = false;
    }
}

const maxProduceable = new MaxProduceable();

export default maxProduceable;
