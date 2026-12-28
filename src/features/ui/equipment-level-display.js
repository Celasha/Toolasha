/**
 * Equipment Level Display
 * Shows item level in bottom left corner of equipment icons
 * Based on original MWI Tools implementation
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';

const keyMap = new Map([
    // Key fragments (zones where they drop)
    ['/items/blue_key_fragment', 'Z3'],
    ['/items/green_key_fragment', 'Z4'],
    ['/items/purple_key_fragment', 'Z5'],
    ['/items/white_key_fragment', 'Z6'],
    ['/items/orange_key_fragment', 'Z7'],
    ['/items/brown_key_fragment', 'Z8'],
    ['/items/stone_key_fragment', 'Z9'],
    ['/items/dark_key_fragment', 'Z10'],
    ['/items/burning_key_fragment', 'Z11'],

    // Entry keys (dungeon identifiers)
    ['/items/chimerical_entry_key', 'D1'],
    ['/items/sinister_entry_key', 'D2'],
    ['/items/enchanted_entry_key', 'D3'],
    ['/items/pirate_entry_key', 'D4'],

    // Chest keys (zones where they drop)
    ['/items/chimerical_chest_key', '3.4.5.6'],
    ['/items/sinister_chest_key', '5.7.8.10'],
    ['/items/enchanted_chest_key', '7.8.9.11'],
    ['/items/pirate_chest_key', '6.9.10.11'],
]);

class EquipmentLevelDisplay {
    constructor() {
        this.unregisterHandler = null;
        this.isActive = false;
        this.processedHrefs = new WeakMap(); // Track last href per div
        this.isInitialized = false;
    }

    /**
     * Setup setting change listener (always active, even when feature is disabled)
     */
    setupSettingListener() {
        config.onSettingChange('itemIconLevel', (enabled) => {
            if (enabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });

        config.onSettingChange('showsKeyInfoInIcon', () => {
            if (this.isInitialized) {
                this.processedHrefs = new WeakMap();
                this.addItemLevels();
            }
        });

        config.onSettingChange('color_accent', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });
    }

    /**
     * Initialize the equipment level display
     */
    initialize() {
        if (!config.getSetting('itemIconLevel')) {
            return;
        }

        if (this.isInitialized) {
            return;
        }

        this.unregisterHandler = domObserver.register(
            'EquipmentLevelDisplay',
            () => {
                this.addItemLevels();
            },
            {
                debounce: true,
                debounceDelay: 150,
                // Only when an item was added; other page changes have nothing to annotate
                filter: (node) => domObserver.touchesSelector(node, '[class*="Item_item"]'),
            }
        );

        this.addItemLevels();

        this.isActive = true;
        this.isInitialized = true;
    }

    /**
     * Clean up
     */
    cleanup() {
        this.disable();
    }

    /**
     * Add item levels to all equipment icons
     * Matches original MWI Tools logic with dungeon key zone info
     */
    addItemLevels() {
        const iconDivs = document.querySelectorAll(
            'div.Item_itemContainer__x7kH1 div.Item_item__2De2O.Item_clickable__3viV6'
        );

        for (const div of iconDivs) {
            const useElement = div.querySelector('use');
            if (!useElement) {
                continue;
            }

            const href = useElement.getAttribute('href');
            if (!href) {
                continue;
            }

            // Skip if this div already has the correct overlay for this href
            if (this.processedHrefs.get(div) === href) {
                continue;
            }

            // Only new or changed icons need the tooltip exclusion query.
            if (div.querySelector('div.Item_name__2C42x')) {
                continue;
            }

            const existingOverlay = div.querySelector('div.script_itemLevel');
            if (existingOverlay) {
                existingOverlay.remove();
            }

            // Extract item HRID (e.g., "#cheese_sword" -> "/items/cheese_sword")
            const hrefName = href.split('#')[1];
            const itemHrid = `/items/${hrefName}`;

            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) continue;

            // For equipment, show the level requirement (not itemLevel)
            // For ability books, show the ability level requirement
            // For dungeon entry keys, show zone index
            let displayText = null;

            const detail = itemDetails.equipmentDetail || itemDetails.abilityBookDetail;
            if (detail) {
                const level = detail.levelRequirements?.[0]?.level;
                if (level > 0) displayText = level.toString();
            } else if (config.getSetting('showsKeyInfoInIcon')) {
                displayText = this.getKeyDisplayText(itemHrid);
            }

            if (displayText) {
                div.style.position = 'relative';

                // Position: bottom left for all items (matches market value style)
                const position = 'bottom: 2px; left: 2px; text-align: left;';

                div.insertAdjacentHTML(
                    'beforeend',
                    `<div class="script_itemLevel" style="z-index: 1; position: absolute; ${position} color: ${config.SCRIPT_COLOR_MAIN}; text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000;">${displayText}</div>`
                );
            }

            this.processedHrefs.set(div, href);
        }
    }

    /**
     * Check if item is a key or fragment
     * @param {string} itemHrid - Item HRID
     * @returns {boolean} True if item is a key or fragment
     */
    isKeyOrFragment(itemHrid) {
        return itemHrid.includes('_key') || itemHrid.includes('_fragment');
    }

    /**
     * Get display text for keys and fragments
     * Uses hardcoded mapping like MWI Tools
     * @param {string} itemHrid - Key/fragment HRID
     * @returns {string|null} Display text (e.g., "D1", "Z3", "3.4.5.6") or null
     */
    getKeyDisplayText(itemHrid) {
        return keyMap.get(itemHrid) || null;
    }

    /**
     * Refresh colors (called when settings change)
     */
    refresh() {
        const overlays = document.querySelectorAll('div.script_itemLevel');
        overlays.forEach((overlay) => {
            overlay.style.color = config.COLOR_ACCENT;
        });
    }

    /**
     * Disable the feature
     */
    disable() {
        if (this.unregisterHandler) {
            this.unregisterHandler();
            this.unregisterHandler = null;
        }

        const overlays = document.querySelectorAll('div.script_itemLevel');
        for (const overlay of overlays) {
            overlay.remove();
        }

        this.processedHrefs = new WeakMap();

        this.isActive = false;
        this.isInitialized = false;
    }
}

const equipmentLevelDisplay = new EquipmentLevelDisplay();

equipmentLevelDisplay.setupSettingListener();

export default equipmentLevelDisplay;
