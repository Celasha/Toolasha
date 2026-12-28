/**
 * Market Filter
 * Adds filter dropdowns to marketplace to filter by level, class (skill requirement), and equipment slot
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';

function createFilterControl(id, text, options, onChange) {
    const container = document.createElement('span');
    container.style.cssText = 'display: flex; align-items: center; gap: 4px;';
    const label = document.createElement('label');
    label.textContent = text;
    label.style.cssText = 'font-size: 12px; color: rgba(255, 255, 255, 0.7);';
    const select = document.createElement('select');
    select.id = id;
    select.style.cssText =
        'padding: 4px 8px; border-radius: 4px; background: rgba(0, 0, 0, 0.3); color: #fff; border: 1px solid rgba(91, 141, 239, 0.3);';
    for (const { label, value } of options) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
    }
    select.addEventListener('change', () => onChange(select.value));
    container.append(label, select);
    return container;
}

class MarketFilter {
    constructor() {
        this.isActive = false;
        this.unregisterHandlers = [];
        this.isInitialized = false;

        this.minLevel = 1;
        this.maxLevel = 1000;
        this.skillRequirement = 'all';
        this.equipmentSlot = 'all';

        this.filterContainer = null;
    }

    /**
     * Initialize market filter
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('marketFilter')) {
            return;
        }

        this.isInitialized = true;

        this.registerDOMObservers();

        this.isActive = true;
    }

    /**
     * Register DOM observers for marketplace panel
     */
    registerDOMObservers() {
        const unregister = domObserver.onClass(
            'market-filter-container',
            'MarketplacePanel_itemFilterContainer',
            (filterContainer) => {
                this.injectFilterUI(filterContainer);
            }
        );

        this.unregisterHandlers.push(unregister);

        const unregisterItems = domObserver.onClass(
            'market-filter-items',
            'MarketplacePanel_marketItems',
            (_marketItemsContainer) => {
                this.applyFilters();
            }
        );

        this.unregisterHandlers.push(unregisterItems);

        // Also check immediately in case marketplace is already open
        const existingFilterContainer = document.querySelector('div[class*="MarketplacePanel_itemFilterContainer"]');
        if (existingFilterContainer) {
            this.injectFilterUI(existingFilterContainer);
        }
    }

    /**
     * Inject filter UI into marketplace panel
     * @param {HTMLElement} _oriFilterContainer - Original filter container
     */
    injectFilterUI(_oriFilterContainer) {
        if (document.querySelector('#toolasha-market-filters')) {
            return;
        }

        const filterDiv = document.createElement('div');
        filterDiv.id = 'toolasha-market-filters';
        filterDiv.style.cssText = 'display: flex; gap: 12px; margin-top: 8px; flex-wrap: wrap;';

        filterDiv.appendChild(this.createLevelFilter('min'));
        filterDiv.appendChild(this.createLevelFilter('max'));

        filterDiv.appendChild(this.createClassFilter());

        filterDiv.appendChild(this.createSlotFilter());

        _oriFilterContainer.parentElement.insertBefore(filterDiv, _oriFilterContainer.nextSibling);

        this.filterContainer = filterDiv;

        this.applyFilters();
    }

    /**
     * Create level filter dropdown
     * @param {string} type - 'min' or 'max'
     * @returns {HTMLElement} Filter element
     */
    createLevelFilter(type) {
        const levels = [type === 'min' ? 1 : 1000, 10, 20, 30, 40, 50, 60, 65, 70, 75, 80, 85, 90, 95, 100];
        const options = levels.map((value) => ({
            value,
            label: value === 1000 ? t('skillingOptimizer.allActionsOption') : value,
        }));
        const label = type === 'min' ? t('marketFilter.levelMinLabel') : t('marketFilter.levelMaxLabel');
        return createFilterControl(`toolasha-level-${type}`, label, options, (value) => {
            if (type === 'min') this.minLevel = parseInt(value, 10);
            else this.maxLevel = parseInt(value, 10);
            this.applyFilters();
        });
    }

    /**
     * Create class (skill requirement) filter dropdown
     * @returns {HTMLElement} Filter element
     */
    createClassFilter() {
        const classes = [
            { value: 'all', label: t('skillingOptimizer.allActionsOption') },
            { value: 'attack', label: t('simEditor.skillAttack') },
            { value: 'melee', label: t('simEditor.skillMelee') },
            { value: 'defense', label: t('simEditor.skillDefense') },
            { value: 'ranged', label: t('simEditor.skillRanged') },
            { value: 'magic', label: t('simEditor.skillMagic') },
            { value: 'others', label: t('marketFilter.othersOption') },
        ];

        return createFilterControl('toolasha-class-filter', t('marketFilter.classLabel'), classes, (value) => {
            this.skillRequirement = value;
            this.applyFilters();
        });
    }

    /**
     * Create slot (equipment type) filter dropdown
     * @returns {HTMLElement} Filter element
     */
    createSlotFilter() {
        const slots = [
            { value: 'all', label: t('skillingOptimizer.allActionsOption') },
            { value: 'main_hand', label: t('simEditor.slotMainHand') },
            { value: 'off_hand', label: t('simEditor.slotOffHand') },
            { value: 'two_hand', label: t('simEditor.slotTwoHand') },
            { value: 'head', label: t('simEditor.slotHead') },
            { value: 'body', label: t('simEditor.slotBody') },
            { value: 'hands', label: t('simEditor.slotHands') },
            { value: 'legs', label: t('simEditor.slotLegs') },
            { value: 'feet', label: t('simEditor.slotFeet') },
            { value: 'neck', label: t('simEditor.slotNeck') },
            { value: 'earrings', label: t('simEditor.slotEarrings') },
            { value: 'ring', label: t('simEditor.slotRing') },
            { value: 'pouch', label: t('simEditor.slotPouch') },
            { value: 'back', label: t('simEditor.slotBack') },
        ];

        return createFilterControl('toolasha-slot-filter', t('marketFilter.slotLabel'), slots, (value) => {
            this.equipmentSlot = value;
            this.applyFilters();
        });
    }

    /**
     * Apply filters to all market items
     */
    applyFilters() {
        const marketItemsContainer = document.querySelector('div[class*="MarketplacePanel_marketItems"]');
        if (!marketItemsContainer) {
            return;
        }

        const gameData = dataManager.getInitClientData();
        if (!gameData || !gameData.itemDetailMap) {
            return;
        }

        const itemDivs = marketItemsContainer.querySelectorAll('div[class*="Item_itemContainer"]');

        itemDivs.forEach((itemDiv) => {
            // Get item HRID from SVG use element (same as MWI Tools)
            const useElement = itemDiv.querySelector('use');
            if (!useElement) {
                return;
            }

            const href = useElement.getAttribute('href');
            if (!href) {
                return;
            }

            // Extract HRID from href (e.g., #azure_sword -> /items/azure_sword)
            const hrefName = href.split('#')[1];
            if (!hrefName) {
                return;
            }

            const itemHrid = `/items/${hrefName}`;
            const itemData = gameData.itemDetailMap[itemHrid];

            if (!itemData) {
                itemDiv.style.display = '';
                return;
            }

            if (!itemData.equipmentDetail) {
                // Not equipment, hide if any non-"all" filter is active
                if (
                    this.minLevel > 1 ||
                    this.maxLevel < 1000 ||
                    this.skillRequirement !== 'all' ||
                    this.equipmentSlot !== 'all'
                ) {
                    itemDiv.style.display = 'none';
                } else {
                    itemDiv.style.display = '';
                }
                return;
            }

            const passesFilters = this.checkItemFilters(itemData);
            itemDiv.style.display = passesFilters ? '' : 'none';
        });
    }

    /**
     * Check if item passes all current filters
     * @param {Object} itemData - Item data from game
     * @returns {boolean} True if item should be shown
     */
    checkItemFilters(itemData) {
        const itemLevel = itemData.itemLevel || 0;
        const equipmentDetail = itemData.equipmentDetail;

        // Level filter
        if (itemLevel < this.minLevel || itemLevel >= this.maxLevel) {
            return false;
        }

        // Slot filter
        if (this.equipmentSlot !== 'all') {
            const itemType = equipmentDetail.type || '';
            if (!itemType.includes(this.equipmentSlot)) {
                return false;
            }
        }

        // Class (skill requirement) filter
        if (this.skillRequirement !== 'all') {
            const levelRequirements = equipmentDetail.levelRequirements || [];

            if (this.skillRequirement === 'others') {
                // "Others" means non-combat skills
                const combatSkills = ['attack', 'melee', 'defense', 'ranged', 'magic'];
                const hasCombatReq = levelRequirements.some((req) =>
                    combatSkills.some((skill) => req.skillHrid.includes(skill))
                );
                if (hasCombatReq) {
                    return false;
                }
            } else {
                // Specific skill requirement
                const hasRequirement = levelRequirements.some((req) => req.skillHrid.includes(this.skillRequirement));
                if (!hasRequirement) {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * Cleanup on disable
     */
    disable() {
        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];

        if (this.filterContainer) {
            this.filterContainer.remove();
            this.filterContainer = null;
        }

        this.isActive = false;
        this.isInitialized = false;
    }
}

const marketFilter = new MarketFilter();

export default marketFilter;
