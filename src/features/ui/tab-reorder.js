/**
 * Tab Reorder
 * Allows users to drag-and-drop reorder the character panel tabs
 * (Inventory, Toolasha, Equipment, Houses, Abilities, Loadout).
 *
 * Uses CSS `order` on flex items — does not move DOM nodes, so React
 * re-renders and click→panel mapping are unaffected.
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import { translateGameName } from '../../utils/game-i18n.js';

const STORAGE_KEY_PREFIX = 'tabOrder';

/**
 * Get character-scoped storage key.
 * @returns {string}
 */
function getStorageKey() {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${STORAGE_KEY_PREFIX}_${charId}`;
}

/**
 * Find the character panel tab list by looking for the one containing "Inventory".
 * @returns {HTMLElement|null}
 */
function findCharacterTabList() {
    const allTabLists = document.querySelectorAll('[role="tablist"]');
    // The tab label is localized by the game (zh: 库存), so match both languages.
    const inventoryLabel = translateGameName('characterManagement', 'inventory', 'Inventory');
    for (const tl of allTabLists) {
        for (const tab of tl.querySelectorAll('[role="tab"]')) {
            const tabText = tab.textContent.trim();
            if (tabText === 'Inventory' || tabText === inventoryLabel) return tl;
        }
    }
    return null;
}

function clearIndicator(tab) {
    tab.style.removeProperty('border-left');
    tab.style.removeProperty('border-right');
}

function clearIndicators(tabList) {
    tabList?.querySelectorAll('[role="tab"]').forEach(clearIndicator);
}

function isBeforeMidpoint(tab, clientX) {
    const rect = tab.getBoundingClientRect();
    return clientX < rect.left + rect.width / 2;
}

class TabReorder {
    constructor() {
        this.isInitialized = false;
        this.savedOrder = null;
        this.unregisterHandlers = [];
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('tabReorder')) return;

        this.isInitialized = true;

        this.savedOrder = await storage.getJSON(getStorageKey(), 'settings', null);

        this._applyOrder();

        // Re-apply whenever React re-renders the tab container
        const unregister = domObserver.onClass('TabReorder', 'TabsComponent_tabsContainer', () => {
            // Small delay to let Toolasha tab injection happen first
            setTimeout(() => this._applyOrder(), 50);
        });
        this.unregisterHandlers.push(unregister);
    }

    /**
     * Apply saved order and wire drag-and-drop on all character panel tabs.
     * @private
     */
    _applyOrder() {
        const tabList = findCharacterTabList();
        if (!tabList) return;

        const tabs = [...tabList.querySelectorAll('[role="tab"]')];

        if (this.savedOrder) {
            for (const tab of tabs) {
                const label = tab.textContent.trim();
                const idx = this.savedOrder.indexOf(label);
                tab.style.order = idx >= 0 ? idx : this.savedOrder.length;
            }
        }

        for (const tab of tabs) {
            if (tab.dataset.mwiTabReorder) continue;
            tab.dataset.mwiTabReorder = '1';
            this._wireDragDrop(tab);
        }
    }

    /**
     * Wire native HTML5 drag-and-drop on a tab button.
     * @param {HTMLElement} tab
     * @private
     */
    _wireDragDrop(tab) {
        tab.setAttribute('draggable', 'true');
        tab.style.cursor = 'grab';

        tab.addEventListener('dragstart', (e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', tab.textContent.trim());
            tab.style.opacity = '0.4';
        });

        tab.addEventListener('dragend', () => {
            tab.style.opacity = '';
            clearIndicators(findCharacterTabList());
        });

        tab.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';

            const isLeft = isBeforeMidpoint(tab, e.clientX);
            clearIndicators(tab.closest('[role="tablist"]'));

            if (isLeft) {
                tab.style.borderLeft = '2px solid #4a9eff';
            } else {
                tab.style.borderRight = '2px solid #4a9eff';
            }
        });

        tab.addEventListener('dragleave', () => {
            clearIndicator(tab);
        });

        tab.addEventListener('drop', (e) => {
            e.preventDefault();
            clearIndicator(tab);

            const draggedLabel = e.dataTransfer.getData('text/plain');
            const targetLabel = tab.textContent.trim();
            if (!draggedLabel || draggedLabel === targetLabel) return;

            const dropBefore = isBeforeMidpoint(tab, e.clientX);

            // Build current visual order
            const tabList = tab.closest('[role="tablist"]');
            if (!tabList) return;

            const tabs = [...tabList.querySelectorAll('[role="tab"]')];
            const currentOrder = tabs
                .map((t) => ({ label: t.textContent.trim(), order: parseInt(t.style.order) || 0 }))
                .sort((a, b) => a.order - b.order)
                .map((t) => t.label);

            const newOrder = currentOrder.filter((l) => l !== draggedLabel);

            const targetIdx = newOrder.indexOf(targetLabel);
            if (targetIdx < 0) return;
            newOrder.splice(dropBefore ? targetIdx : targetIdx + 1, 0, draggedLabel);

            this.savedOrder = newOrder;
            storage.setJSON(getStorageKey(), newOrder, 'settings', true);
            this._applyOrder();
        });
    }

    disable() {
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];

        const tabList = findCharacterTabList();
        if (tabList) {
            for (const tab of tabList.querySelectorAll('[role="tab"]')) {
                tab.style.removeProperty('order');
                tab.removeAttribute('draggable');
                tab.style.removeProperty('cursor');
                clearIndicator(tab);
                delete tab.dataset.mwiTabReorder;
            }
        }

        this.isInitialized = false;
    }
}

const tabReorder = new TabReorder();

export default {
    name: 'Tab Reorder',
    initialize: () => tabReorder.initialize(),
    cleanup: () => tabReorder.disable(),
    disable: () => tabReorder.disable(),
};
