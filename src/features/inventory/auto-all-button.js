/**
 * Auto All Button Feature
 * Automatically clicks the "All" button when opening loot boxes/containers
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import tooltipObserver from '../../core/tooltip-observer.js';
import { getItemName, translateGameName } from '../../utils/game-i18n.js';
import { isScrollRunActive } from './scroll-planner/scroll-planner-state.js';

class AutoAllButton {
    constructor() {
        this.processedContainers = new WeakSet();
        this.itemNameToHridCache = null;
    }

    /**
     * Initialize the feature
     */
    initialize() {
        if (!config.getSetting('autoAllButton')) {
            return;
        }

        tooltipObserver.subscribe('auto-all-button', (element, eventType) => {
            if (eventType === 'opened') {
                this.handleContainer(element);
            }
        });
    }

    /**
     * Handle container appearance (tooltip/popper)
     * @param {Element} container - Container element
     */
    handleContainer(container) {
        if (this.processedContainers.has(container)) {
            return;
        }

        this.processedContainers.add(container);

        // Small delay to let content fully render
        const owner = this.processedContainers;
        setTimeout(() => {
            if (owner !== this.processedContainers || !container.isConnected) return;
            try {
                this.processContainer(container);
            } catch (error) {
                console.error('[AutoAllButton] Error processing container:', error);
            }
        }, 50);
    }

    /**
     * Process the container - check if it's for a loot box and click All button
     * @param {Element} container - Container element
     */
    processContainer(container) {
        let itemName = null;

        // Method 1: Look for span with Item_name class
        const nameSpan = container.querySelector('[class*="Item_name"]');
        if (nameSpan) {
            itemName = nameSpan.textContent.trim();
        }

        // Method 2: Try SVG aria-label (fallback for other UI types)
        if (!itemName) {
            const svg = container.querySelector('svg[aria-label]');
            if (svg) {
                itemName = svg.getAttribute('aria-label');
            }
        }

        if (!itemName) {
            return;
        }

        const gameData = dataManager.getInitClientData();
        if (!gameData || !gameData.itemDetailMap) {
            return;
        }

        const itemHrid = this.findItemHrid(itemName, gameData);
        if (!itemHrid) {
            return;
        }

        const itemDetails = gameData.itemDetailMap[itemHrid];
        const isOpenable = itemDetails?.isOpenable;
        const isAbilityBook = itemDetails?.categoryHrid === '/item_categories/ability_book';
        if (!isOpenable && !isAbilityBook) {
            return;
        }

        // A guided scroll run owns the quantity field of Scroll of... menus
        if (
            itemHrid.startsWith('/items/seal_of_') &&
            (isScrollRunActive() || config.getSetting('autoAllButton_excludeSeals'))
        )
            return;

        this.clickAllButton(container);
    }

    /**
     * Find and click the "All" button in the container
     * @param {Element} container - Container element
     */
    clickAllButton(container) {
        const buttons = container.querySelectorAll('button');

        // The button label is localized by the game (zh: 全部), so match both.
        const allLabels = new Set(['All', translateGameName('item', 'all', 'All')]);

        for (const button of buttons) {
            if (allLabels.has(button.textContent.trim()) && !button.disabled) {
                button.click();
                break;
            }
        }
    }

    /**
     * Find item HRID by name
     * @param {string} itemName - Item name
     * @param {Object} gameData - Game data
     * @returns {string|null} Item HRID or null if not found
     */
    findItemHrid(itemName, gameData) {
        // Build cache on first use. Index both the English data name and the
        // game's translated display name so the lookup works in any locale.
        if (!this.itemNameToHridCache) {
            this.itemNameToHridCache = new Map();
            for (const [hrid, item] of Object.entries(gameData.itemDetailMap)) {
                if (item.name) {
                    this.itemNameToHridCache.set(item.name, hrid);
                    this.itemNameToHridCache.set(getItemName(hrid, item.name), hrid);
                }
            }
        }

        return this.itemNameToHridCache.get(itemName) || null;
    }

    /**
     * Disable the feature
     */
    disable() {
        tooltipObserver.unsubscribe('auto-all-button');
        this.processedContainers = new WeakSet();
        this.itemNameToHridCache = null;
    }
}

const autoAllButton = new AutoAllButton();

export default {
    name: 'Auto All Button',
    initialize: () => autoAllButton.initialize(),
    cleanup: () => autoAllButton.disable(),
};
