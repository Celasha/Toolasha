/**
 * Transmute Rates Module
 * Shows transmutation success rate percentages in Item Dictionary modal
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import dataManager from '../../core/data-manager.js';
import { getItemName } from '../../utils/game-i18n.js';
import { formatFixed } from '../../utils/formatters.js';

class TransmuteRates {
    constructor() {
        this.unregisterObserver = null;
        this.isInitialized = false;
        this.injectTimeout = null;
        this.nameToHridCache = new Map();
    }

    /**
     * Setup setting change listener
     */
    setupSettingListener() {
        config.onSettingChange('itemDictionary_transmuteRates', (enabled) => {
            if (enabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });

        const refresh = () => {
            if (this.isInitialized) this.refreshRates();
        };
        config.onSettingChange('itemDictionary_transmuteIncludeBaseRate', refresh);
        config.onSettingChange('color_transmute', refresh);
    }

    /**
     * Initialize transmute rates feature
     */
    initialize() {
        if (config.getSetting('itemDictionary_transmuteRates') !== true) {
            return;
        }

        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;

        // Watch for individual source items being added to the dictionary
        this.unregisterObserver = domObserver.onClass('TransmuteRates', 'ItemDictionary_item', (elem) => {
            // When a new source item appears, find the parent section and inject rates
            const section = elem.closest('[class*="ItemDictionary_transmutedFrom"]');

            if (section) {
                // Debounce to avoid injecting multiple times as items are added
                clearTimeout(this.injectTimeout);
                this.injectTimeout = setTimeout(() => {
                    this.injectRates(section);
                }, 50);
            }
        });

        this._injectVisibleSection();
    }

    _injectVisibleSection() {
        const existingSection = document.querySelector('[class*="ItemDictionary_transmutedFrom"]');
        if (existingSection) {
            this.injectRates(existingSection);
        }
    }

    /**
     * Inject transmutation success rates into the dictionary
     * @param {HTMLElement} transmutedFromSection - The "Transmuted From" section
     */
    injectRates(transmutedFromSection) {
        const titleElem = document.querySelector('[class*="ItemDictionary_title"]');
        if (!titleElem) {
            return;
        }

        const currentItemName = titleElem.textContent.trim();
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            return;
        }

        // Build name->HRID cache once for O(1) lookups. Index both the English data
        // name and the game's translated display name (the dictionary title and item
        // rows are localized, e.g. zh), plus ★ ↔ (R) variants of each, so the lookup
        // works in any locale.
        if (this.nameToHridCache.size === 0) {
            for (const [hrid, item] of Object.entries(gameData.itemDetailMap)) {
                const names = new Set([item.name, getItemName(hrid, item.name)]);
                for (const name of names) {
                    if (!name) continue;
                    this.nameToHridCache.set(name, hrid);
                    // Add ★ ↔ (R) variants so both display formats resolve
                    if (name.includes('(R)')) {
                        this.nameToHridCache.set(name.replace(/\s*\(R\)/, ' ★'), hrid);
                    } else if (name.includes('★')) {
                        this.nameToHridCache.set(name.replace(/\s*★/, ' (R)'), hrid);
                    }
                }
            }
        }

        const currentItemHrid = this.nameToHridCache.get(currentItemName);

        if (!currentItemHrid) {
            return;
        }

        const sourceItems = transmutedFromSection.querySelectorAll('[class*="ItemDictionary_item"]');

        for (const sourceItemElem of sourceItems) {
            // Remove any existing rate first (in case React re-rendered this item)
            const existingRate = sourceItemElem.querySelector('.mwi-transmute-rate');
            if (existingRate) {
                existingRate.remove();
            }

            const nameElem = sourceItemElem.querySelector('[class*="Item_name"]');
            if (!nameElem) {
                continue;
            }

            const sourceItemName = nameElem.textContent.trim();

            const sourceItemHrid = this.nameToHridCache.get(sourceItemName);

            if (!sourceItemHrid) {
                continue;
            }

            const sourceItem = gameData.itemDetailMap[sourceItemHrid];
            if (!sourceItem.alchemyDetail || !sourceItem.alchemyDetail.transmuteDropTable) {
                continue;
            }

            const transmuteSuccessRate = sourceItem.alchemyDetail.transmuteSuccessRate;

            const dropEntry = sourceItem.alchemyDetail.transmuteDropTable.find(
                (entry) => entry.itemHrid === currentItemHrid
            );

            if (!dropEntry) {
                continue;
            }

            // Calculate effective rate based on setting
            const includeBaseRate = config.getSetting('itemDictionary_transmuteIncludeBaseRate') !== false;
            const effectiveRate = includeBaseRate
                ? transmuteSuccessRate * dropEntry.dropRate // Total probability
                : dropEntry.dropRate; // Conditional probability
            const percentageText = `${formatFixed(effectiveRate * 100, (effectiveRate * 100) % 1 === 0 ? 1 : 2)}%`;

            const rateElem = document.createElement('span');
            rateElem.className = 'mwi-transmute-rate';
            rateElem.textContent = ` ~${percentageText}`;
            rateElem.style.cssText = `
                position: absolute;
                right: 0;
                top: 50%;
                transform: translateY(-50%);
                color: ${config.COLOR_TRANSMUTE};
                font-size: 0.9em;
                pointer-events: none;
            `;

            // Make parent container position: relative so absolute positioning works
            sourceItemElem.style.position = 'relative';

            // Insert as sibling after item box (outside React's control)
            sourceItemElem.appendChild(rateElem);
        }
    }

    /**
     * Refresh all displayed rates (e.g., after color change)
     */
    refreshRates() {
        document.querySelectorAll('.mwi-transmute-rate').forEach((elem) => elem.remove());

        this._injectVisibleSection();
    }

    /**
     * Disable the feature and clean up
     */
    disable() {
        clearTimeout(this.injectTimeout);

        this.unregisterObserver?.();
        this.unregisterObserver = null;

        document.querySelectorAll('.mwi-transmute-rate').forEach((elem) => elem.remove());

        this.nameToHridCache.clear();

        this.isInitialized = false;
    }
}

const transmuteRates = new TransmuteRates();

// Setup setting listener (always active, even when feature is disabled)
transmuteRates.setupSettingListener();

export default transmuteRates;
