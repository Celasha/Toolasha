/**
 * Alchemy Item Dimming
 * Dims items in alchemy panel that require higher level than player has
 * Player must have Alchemy level >= itemLevel to perform alchemy actions
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { translateGameName } from '../../utils/game-i18n.js';

class AlchemyItemDimming {
    constructor() {
        this.unregisterObserver = null;
        this.isActive = false;
        this.processedDivs = new WeakSet();
        this.isInitialized = false;
    }

    /**
     * Initialize the alchemy item dimming
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('alchemyItemDimming')) {
            return;
        }

        this.isInitialized = true;

        this.unregisterObserver = domObserver.onClass('AlchemyItemDimming', 'ItemSelector_menu__12sEM', () => {
            this.processAlchemyItems();
        });

        this.processAlchemyItems();

        this.isActive = true;
    }

    /**
     * Process all items in the alchemy panel
     */
    processAlchemyItems() {
        const alchemyPanel = this.findAlchemyPanel();
        if (!alchemyPanel) {
            return;
        }

        const skills = dataManager.getSkills();
        if (!skills) {
            return;
        }

        const alchemySkill = skills.find((s) => s.skillHrid === '/skills/alchemy');
        if (!alchemySkill) {
            console.error('[AlchemyItemDimming] Skill not found: /skills/alchemy');
        }
        const playerAlchemyLevel = alchemySkill?.level || 1;

        const iconDivs = alchemyPanel.querySelectorAll(
            'div.Item_itemContainer__x7kH1 div.Item_item__2De2O.Item_clickable__3viV6'
        );

        for (const div of iconDivs) {
            if (this.processedDivs.has(div)) {
                continue;
            }

            const useElement = div.querySelector('use');
            if (!useElement) {
                continue;
            }

            const href = useElement.getAttribute('href');
            if (!href) {
                continue;
            }

            // Extract item HRID (e.g., "#cheese_sword" -> "/items/cheese_sword")
            const hrefName = href.split('#')[1];
            const itemHrid = `/items/${hrefName}`;

            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) {
                continue;
            }

            const itemLevel = itemDetails.itemLevel || 0;

            if (playerAlchemyLevel < itemLevel) {
                div.style.opacity = '0.5';
                div.style.pointerEvents = 'auto'; // Still clickable
                div.classList.add('mwi-alchemy-dimmed');
            } else {
                // Remove dimming if level is now sufficient (player leveled up)
                div.style.opacity = '1';
                div.classList.remove('mwi-alchemy-dimmed');
            }

            this.processedDivs.add(div);
        }
    }

    /**
     * Find the alchemy panel in the DOM
     * @returns {Element|null} Alchemy panel element or null
     */
    findAlchemyPanel() {
        // The alchemy item selector is a MuiTooltip dropdown with ItemSelector_menu class
        // It appears when clicking in the "Alchemize Item" box
        const menu = document.querySelector('div.ItemSelector_menu__12sEM');
        if (!menu) return null;

        // The label is localized by the game (zh: 炼金物品), so match both languages.
        const alchemizeLabel = translateGameName('skillActionDetail', 'alchemizeItem', 'Alchemize Item');

        // The label belongs to the opener, not the menu. Preserve first-menu selection.
        const labels = document.querySelectorAll('div.ItemSelector_label__22ds9');
        for (const label of labels) {
            const text = label.textContent.trim();
            if (text === 'Alchemize Item' || text === alchemizeLabel) return menu;
        }

        return null;
    }

    /**
     * Disable the feature
     */
    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        const dimmedItems = document.querySelectorAll('.mwi-alchemy-dimmed');
        for (const item of dimmedItems) {
            item.style.opacity = '1';
            item.classList.remove('mwi-alchemy-dimmed');
        }

        this.processedDivs = new WeakSet();

        this.isActive = false;
        this.isInitialized = false;
    }
}

const alchemyItemDimming = new AlchemyItemDimming();

export default alchemyItemDimming;
