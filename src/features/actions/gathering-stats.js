/**
 * Gathering Stats Display Module
 *
 * Shows profit/hr and exp/hr on gathering action tiles
 * (foraging, woodcutting, milking)
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import loadoutState from '../../core/loadout-state.js';
import { t } from '../../core/i18n.js';
import actionPanelSort from './action-panel-sort.js';
import actionFilter from './action-filter.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import { ActionStatDisplay } from './action-stat-indicators.js';
import { formatKMB } from '../../utils/formatters.js';
import { calculateExpPerHour } from '../../utils/experience-calculator.js';
import { getActionHridFromName, getActionHridFromIconHref } from '../../utils/game-lookups.js';
import { GATHERING_TYPES } from '../../utils/profit-constants.js';

const STAT_SETTINGS = [
    'profitCalc_pricingMode',
    'profitCalc_excludeSellTax',
    'actionPanel_showProfitPerHour_gathering',
    'actionPanel_showExpPerHour_gathering',
    'loadoutSnapshot',
];

class GatheringStats extends ActionStatDisplay {
    constructor() {
        super({ production: false });
        this.unregisterObserver = null;
        this.itemsUpdatedHandler = null;
        this.consumablesUpdatedHandler = null; // Handler for tea/drink changes
        this.characterSwitchingHandler = null;
        this.settingsHandler = null;
        this.isInitialized = false;
        this.itemsUpdatedDebounceTimer = null;
        this.consumablesUpdatedDebounceTimer = null;
        this.DEBOUNCE_DELAY = 300;
    }

    /**
     * Initialize the gathering stats display
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        if (
            !config.getSetting('actionPanel_showProfitPerHour_gathering') &&
            !config.getSetting('actionPanel_showExpPerHour_gathering')
        ) {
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
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };
        this.consumablesUpdatedHandler = () => {
            clearTimeout(this.consumablesUpdatedDebounceTimer);
            this.consumablesUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };

        // House/achievement/MooPass/community/consumable/equipment/personal/guild buff changes
        // (TLA-028) don't fire items_updated/consumables_updated - route through the same
        // debounce so an achievement tier unlock etc. refreshes profit/hr and exp/hr too.
        this.characterSwitchingHandler = () => {
            this.clearAllReferences();
        };

        dataManager.on('items_updated', this.itemsUpdatedHandler);
        dataManager.on('consumables_updated', this.consumablesUpdatedHandler);
        dataManager.on('buffs_updated', this.itemsUpdatedHandler);
        dataManager.on('character_switching', this.characterSwitchingHandler);

        loadoutState.onUpdate(this.itemsUpdatedHandler);

        this.settingsHandler = () => this.updateAllStats();
        for (const setting of STAT_SETTINGS) config.onSettingChange(setting, this.settingsHandler);
    }

    /**
     * Setup DOM observer to watch for action panels
     */
    setupObserver() {
        // Watch for skill action panels (in skill screen, not detail modal)
        this.unregisterObserver = domObserver.onClass('GatheringStats', 'SkillAction_skillAction', (actionPanel) => {
            this.injectGatheringStats(actionPanel);
        });

        // Check for existing action panels that may already be open
        const existingPanels = document.querySelectorAll('[class*="SkillAction_skillAction"]');
        existingPanels.forEach((panel) => {
            this.injectGatheringStats(panel);
        });
    }

    /**
     * Inject gathering stats display into an action panel
     * @param {HTMLElement} actionPanel - The action panel element
     */
    injectGatheringStats(actionPanel) {
        // Extract action HRID from panel
        const actionHrid = this.getActionHridFromPanel(actionPanel);

        if (!actionHrid) {
            return;
        }

        const actionDetails = dataManager.getActionDetails(actionHrid);

        // Only show for gathering actions (no inputItems)
        if (!actionDetails || !GATHERING_TYPES.includes(actionDetails.type)) {
            return;
        }

        // Check if already injected
        const existingDisplay = actionPanel.querySelector('.mwi-gathering-stats');
        if (existingDisplay?.style.visibility === 'hidden') this.fitLineFontSizes(actionPanel, existingDisplay);
        if (existingDisplay) {
            // If the panel is already registered in our Map, it's being re-added by a
            // sort reorder (DocumentFragment move) — not genuine navigation. Skip
            // updateStats and triggerSort to avoid the sort→observer→triggerSort loop.
            if (this.actionElements.has(actionPanel)) {
                return;
            }

            // Re-register existing display (DOM elements may be reused across navigation).
            // Use skipRender so we don't wipe innerHTML (which would erase the emoji
            // set by addBestActionIndicators and cause a visible blink).
            this.actionElements.set(actionPanel, {
                actionHrid: actionHrid,
                displayElement: existingDisplay,
            });
            this.updateStats(actionPanel, { skipRender: true }).then(() => {
                this.scheduleIndicatorUpdate();
            });
            actionPanelSort.registerPanel(actionPanel, actionHrid);
            this.scheduleStatsLayoutSync(actionPanel, existingDisplay);
            this.getResizeObserver().observe(existingDisplay);
            actionPanelSort.triggerSort();
            return;
        }

        // Create display element
        const display = document.createElement('div');
        display.className = 'mwi-gathering-stats';
        this.styleDisplay(display);

        // Make sure the action panel has relative positioning and extra bottom margin
        if (actionPanel.style.position !== 'relative' && actionPanel.style.position !== 'absolute') {
            actionPanel.style.position = 'relative';
        }
        actionPanel.style.alignSelf = 'flex-start';
        actionPanel.style.overflow = 'visible';

        actionPanel.appendChild(display);

        this.scheduleStatsLayoutSync(actionPanel, display);
        this.getResizeObserver().observe(display);

        this.actionElements.set(actionPanel, {
            actionHrid: actionHrid,
            displayElement: display,
        });

        actionPanelSort.registerPanel(actionPanel, actionHrid);

        this.updateStats(actionPanel).then(() => {
            this.scheduleIndicatorUpdate();
        });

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

        return getActionHridFromName(actionName);
    }

    /**
     * Update stats display for a single action panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {Object} [options] - Optional flags
     * @param {boolean} [options.skipRender=false] - Skip DOM rendering
     */
    async updateStats(actionPanel, options = {}) {
        const data = this.actionElements.get(actionPanel);

        if (!data) {
            return;
        }

        const { skipRender = false } = options;

        // Calculate profit/hr
        const profitData = await calculateGatheringProfit(data.actionHrid);
        const profitPerHour = profitData?.profitPerHour || null;
        const hasMissingPrices = profitData?.hasMissingPrices || false;
        const excludeSellTax = profitData?.excludeSellTax || false;

        // Calculate exp/hr using shared utility
        const expData = calculateExpPerHour(data.actionHrid);
        const expPerHour = expData?.expPerHour || null;

        // Store profit value for sorting and update shared sort manager
        data.profitPerHour = profitPerHour;
        data.excludeSellTax = excludeSellTax;
        data.expPerHour = expPerHour;
        data.hasMissingPrices = hasMissingPrices;
        actionPanelSort.updateProfit(actionPanel, profitPerHour);
        actionPanelSort.updateExpPerHour(actionPanel, expPerHour);

        // Check if we should hide actions with negative profit (unless pinned)
        const hideNegativeProfit = config.getSetting('actionPanel_hideNegativeProfit');
        const isPinned = actionPanelSort.isPinned(data.actionHrid);
        const isFilterHidden = actionFilter.isFilterHidden(actionPanel);

        if (isFilterHidden || (hideNegativeProfit && profitPerHour < 0 && !isPinned)) {
            actionPanel.style.display = 'none';
            return;
        }
        actionPanel.style.display = '';

        if (skipRender) {
            return;
        }

        this.renderIndicators(actionPanel, data);
    }

    /**
     * Update all stats
     */
    async updateAllStats() {
        if (!this.actionElements.size) return;
        // Clean up stale references and update valid ones
        const updatePromises = [];
        for (const actionPanel of [...this.actionElements.keys()]) {
            if (document.body.contains(actionPanel)) {
                // Rebuild all base lines together before ranking and adding markers.
                updatePromises.push(this.updateStats(actionPanel, { skipRender: true }));
            } else {
                // Panel no longer in DOM - remove injected elements BEFORE deleting from Map
                const data = this.actionElements.get(actionPanel);
                if (data && data.displayElement) {
                    data.displayElement.innerHTML = ''; // Clear innerHTML to break references
                    data.displayElement.remove();
                    data.displayElement = null; // Null out reference for GC
                }
                this.actionElements.delete(actionPanel);
                actionPanelSort.unregisterPanel(actionPanel);
            }
        }

        // Wait for all updates to complete
        await Promise.all(updatePromises);

        // Re-render the stat text on each panel (skipRender only updated data, not DOM)
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (document.body.contains(actionPanel) && data.displayElement) {
                this.renderIndicators(actionPanel, data);
            }
        }

        // Find best actions and add indicators
        this.scheduleIndicatorUpdate();

        // Trigger sort via shared manager
        actionPanelSort.triggerSort();
    }

    /**
     * Debounce indicator rendering to batch panel updates
     */
    scheduleIndicatorUpdate() {
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.indicatorUpdateDebounceTimer = setTimeout(() => {
            this.addBestActionIndicators();
        }, this.DEBOUNCE_DELAY);
    }

    /**
     * Render stat lines into the display element and size them to fit.
     * @param {HTMLElement} actionPanel - Action panel container
     * @param {Object} data - Stored action data
     */
    renderIndicators(actionPanel, data) {
        const { profitPerHour, expPerHour, excludeSellTax } = data;
        const showProfit = config.getSetting('actionPanel_showProfitPerHour_gathering');
        const showExp = config.getSetting('actionPanel_showExpPerHour_gathering');
        let html = '';

        if (showProfit && profitPerHour !== null) {
            const profitColor = profitPerHour >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS;
            const profitSign = profitPerHour >= 0 ? '' : '-';
            const sellTaxNote = excludeSellTax
                ? ` <span style="color: ${config.COLOR_WARNING};" title="${t('maxProduceable.sellTaxExcludedTooltip')}">⚠</span>`
                : '';
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            // Reuses maxProduceable's key (no estimatedNote for gathering actions).
            html += `<span data-stat="profit" style="color: ${profitColor};">${t('maxProduceable.profitPerHourLine', { sign: profitSign, value: formatKMB(Math.abs(profitPerHour)), note: '' })}${sellTaxNote}</span></div>`;
        }

        if (showExp && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="exp" style="color: #fff;">${t('maxProduceable.expPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        if (showProfit && showExp && profitPerHour !== null && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="overall" style="color: #fff;">${t('maxProduceable.effXpPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        this.renderStatLines(actionPanel, data, html);
    }

    /**
     * Clear all DOM references to prevent memory leaks during character switch
     */
    clearAllReferences() {
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.indicatorUpdateDebounceTimer = null;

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
            actionPanel.style.marginBottom = '';
            actionPanel.style.overflow = '';
        }

        // Clear all action element references (prevents detached DOM memory leak)
        this.actionElements.clear();

        // Clear shared sort manager's panel references
        actionPanelSort.clearAllPanels();
    }

    /**
     * Disable the gathering stats display
     */
    disable() {
        clearTimeout(this.itemsUpdatedDebounceTimer);
        clearTimeout(this.consumablesUpdatedDebounceTimer);
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.itemsUpdatedDebounceTimer = null;
        this.consumablesUpdatedDebounceTimer = null;
        this.indicatorUpdateDebounceTimer = null;

        if (this.itemsUpdatedHandler) {
            dataManager.off('items_updated', this.itemsUpdatedHandler);
            dataManager.off('buffs_updated', this.itemsUpdatedHandler);
            loadoutState.offUpdate(this.itemsUpdatedHandler);
            this.itemsUpdatedHandler = null;
        }
        if (this.consumablesUpdatedHandler) {
            dataManager.off('consumables_updated', this.consumablesUpdatedHandler);
            this.consumablesUpdatedHandler = null;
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

        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        // Remove all injected elements
        document.querySelectorAll('.mwi-gathering-stats').forEach((el) => el.remove());

        this.isInitialized = false;
    }
}

const gatheringStats = new GatheringStats();

export default gatheringStats;
