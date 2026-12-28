/**
 * Consumable Tooltips Feature
 * Adds HP/MP restoration stats to food/drink tooltips
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import marketAPI from '../../api/marketplace.js';
import dataManager from '../../core/data-manager.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import { numberFormatter } from '../../utils/formatters.js';
import dom from '../../utils/dom.js';
import domObserver from '../../core/dom-observer.js';
import { getItemName } from '../../utils/game-i18n.js';

/**
 * TooltipConsumables class handles injecting consumable stats into item tooltips
 */
class TooltipConsumables {
    constructor() {
        this.unregisterObserver = null;
        this.isActive = false;
        this.isInitialized = false;
        this.itemNameToHridCache = null; // Lazy-loaded reverse lookup cache
        this.itemNameToHridCacheSource = null; // Track source for invalidation
    }

    /**
     * Initialize the consumable tooltips feature
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('showConsumTips')) {
            return;
        }

        this.isInitialized = true;

        // Wait for market data to load (needed for cost calculations)
        if (!marketAPI.isLoaded()) {
            await marketAPI.fetch(true);
        }

        this.setupObserver();
    }

    /**
     * Set up observer to watch for tooltip elements
     */
    setupObserver() {
        this.unregisterObserver = domObserver.onClass('TooltipConsumables', 'MuiTooltip-popper', (tooltipElement) => {
            this.handleTooltip(tooltipElement);
        });

        this.isActive = true;
    }

    /**
     * Handle a tooltip element
     * @param {Element} tooltipElement - The tooltip popper element
     */
    async handleTooltip(tooltipElement) {
        if (tooltipElement.dataset.consumablesProcessed) {
            return;
        }
        tooltipElement.dataset.consumablesProcessed = 'true';
        const itemHrid = this.extractItemHrid(tooltipElement);

        if (!itemHrid) {
            return;
        }

        const itemDetails = dataManager.getItemDetails(itemHrid);

        if (!itemDetails) {
            return; // Not a consumable
        }

        const consumableStats = this.calculateConsumableStats(itemHrid, itemDetails);

        if (!consumableStats) {
            return; // No stats to show
        }

        this.injectConsumableDisplay(tooltipElement, consumableStats);

        // Fix tooltip overflow (ensure it stays in viewport)
        dom.fixTooltipOverflow(tooltipElement);
    }

    /**
     * Extract item HRID from tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @returns {string|null} Item HRID or null
     */
    extractItemHrid(tooltipElement) {
        const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
        if (!nameElement) {
            return null;
        }

        const itemName = nameElement.textContent.trim();

        const initData = dataManager.getInitClientData();
        if (!initData || !initData.itemDetailMap) {
            return null;
        }

        // Return cached map if source data hasn't changed (handles character switch)
        if (this.itemNameToHridCache && this.itemNameToHridCacheSource === initData.itemDetailMap) {
            return this.itemNameToHridCache.get(itemName) || null;
        }

        const map = new Map();
        for (const [hrid, item] of Object.entries(initData.itemDetailMap)) {
            map.set(item.name, hrid);
            const localizedName = getItemName(hrid, item.name);
            if (localizedName && localizedName !== item.name) {
                map.set(localizedName, hrid);
            }
        }

        // Only cache if we got actual entries (avoid poisoning with empty map)
        if (map.size > 0) {
            this.itemNameToHridCache = map;
            this.itemNameToHridCacheSource = initData.itemDetailMap;
        }

        return map.get(itemName) || null;
    }

    /**
     * Calculate consumable stats
     * @param {string} itemHrid - Item HRID
     * @param {Object} itemDetails - Item details from game data
     * @returns {Object|null} Consumable stats or null
     */
    calculateConsumableStats(itemHrid, itemDetails) {
        const consumable = itemDetails.consumableDetail;

        if (!consumable) {
            return null;
        }

        let restoreType = null;
        let restoreAmount = 0;

        if (consumable.hitpointRestore) {
            restoreType = 'HP';
            restoreAmount = consumable.hitpointRestore;
        } else if (consumable.manapointRestore) {
            restoreType = 'MP';
            restoreAmount = consumable.manapointRestore;
        }

        if (!restoreType) {
            return null; // No restoration stats
        }

        // Track BOTH durations separately
        const recoveryDuration = consumable.recoveryDuration ? consumable.recoveryDuration / 1e9 : 0;
        const cooldownDuration = consumable.cooldownDuration ? consumable.cooldownDuration / 1e9 : 0;

        // Restore per second (for over-time items)
        const restorePerSecond = recoveryDuration > 0 ? restoreAmount / recoveryDuration : 0;

        const priceInfo = getItemPriceOutlierInfo(itemHrid, { mode: 'ask' });
        const askPrice = priceInfo.value || 0;
        const isOutlier = askPrice > 0 ? priceInfo.isOutlier : false;

        const costPerPoint = askPrice > 0 ? askPrice / restoreAmount : 0;

        // Daily max based on COOLDOWN, not recovery duration
        const usesPerDay = cooldownDuration > 0 ? (24 * 60 * 60) / cooldownDuration : 0;
        const dailyMax = restoreAmount * usesPerDay;

        return {
            restoreType,
            restoreAmount,
            restorePerSecond,
            recoveryDuration, // How long healing takes
            cooldownDuration, // How often you can use it
            askPrice,
            costPerPoint,
            isOutlier,
            dailyMax,
            usesPerDay,
        };
    }

    /**
     * Inject consumable display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} stats - Consumable stats
     */
    injectConsumableDisplay(tooltipElement, stats) {
        const tooltipText = tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.consumable-stats-injected')) {
            return;
        }

        const consumableDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
            '',
            'consumable-stats-injected'
        );

        let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;">';

        html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipConsumables.statsHeaderLabel')}</div>`;
        html += '<div style="font-size: 0.9em; margin-left: 8px;">';

        if (stats.recoveryDuration > 0) {
            html += `<div>${t('tooltipConsumables.restoresPerSecondLine', { amount: numberFormatter(stats.restorePerSecond, 1), type: stats.restoreType })}</div>`;
        } else {
            html += `<div>${t('tooltipConsumables.restoresInstantLine', { amount: numberFormatter(stats.restoreAmount), type: stats.restoreType })}</div>`;
        }

        if (stats.costPerPoint > 0) {
            html += `<div>${t('tooltipConsumables.costPerPointLine', { cost: numberFormatter(stats.costPerPoint, 1), type: stats.restoreType })}${buildOutlierPriceWarningIcon(stats.isOutlier)}</div>`;
        } else if (stats.askPrice === 0) {
            html += `<div style="color: gray; font-style: italic;">${t('tooltipConsumables.costNoDataLabel')}</div>`;
        }

        if (stats.dailyMax > 0) {
            html += `<div>${t('tooltipConsumables.dailyMaxLine', { amount: numberFormatter(stats.dailyMax), type: stats.restoreType })}</div>`;
        }

        // Recovery duration line - ONLY for over-time items
        if (stats.recoveryDuration > 0) {
            html += `<div>${t('tooltipConsumables.recoveryTimeLine', { seconds: stats.recoveryDuration })}</div>`;
        }

        if (stats.cooldownDuration > 0) {
            html += `<div>${t('tooltipConsumables.cooldownLine', { seconds: stats.cooldownDuration, uses: numberFormatter(stats.usesPerDay) })}</div>`;
        }

        html += '</div>';
        html += '</div>';

        consumableDiv.innerHTML = html;

        tooltipText.appendChild(consumableDiv);
    }

    /**
     * Disable the feature
     */
    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        this.isActive = false;
        this.isInitialized = false;
    }
}

const tooltipConsumables = new TooltipConsumables();

export default tooltipConsumables;
