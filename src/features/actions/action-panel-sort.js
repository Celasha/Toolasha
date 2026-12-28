/**
 * Action Panel Sort Manager
 *
 * Centralized sorting logic for action panels.
 * Handles both profit-based sorting and pin priority.
 * Used by max-produceable and gathering-stats features.
 */

import storage from '../../core/storage.js';
import dataManager from '../../core/data-manager.js';
import { dismissTooltips } from '../../utils/dom.js';

function descending(a, b) {
    if (a === null) return b === null ? 0 : 1;
    return b === null ? -1 : b - a;
}

class ActionPanelSort {
    constructor() {
        this.panels = new Map(); // actionPanel → {actionHrid, profitPerHour, expPerHour, maxProduceable}
        this.pinnedActions = new Set(); // Set of pinned action HRIDs
        this.cachedStats = {}; // actionHrid → { profitPerHour, expPerHour }
        this.sortMode = 'default'; // 'default' | 'profit' | 'xp' | 'coinsPerXp' | 'craftable'
        this.sortTimeout = null; // Debounce timer
        this.initialized = false;
        this.handlers = {};
        this.pinChangeListeners = [];
        this.sortModeListeners = [];
    }

    /**
     * Get character-scoped storage key for sort mode.
     * @returns {string}
     */
    _getSortStorageKey() {
        const charId = dataManager.getCurrentCharacterId() || 'default';
        return `actionSortMode_${charId}`;
    }

    /**
     * Get character-scoped storage key for pinned actions.
     * @returns {string}
     */
    _getPinnedStorageKey() {
        const charId = dataManager.getCurrentCharacterId() || 'default';
        return `pinnedActions_${charId}`;
    }

    /**
     * Initialize - load pinned actions from storage
     */
    async initialize() {
        if (this.initialized) return;

        await this.onCharacterInitialized();

        // Listen for character switch to clear character-specific data
        if (!this.handlers.characterSwitch) {
            this.handlers.characterSwitch = () => this.onCharacterSwitching();
            dataManager.on('character_switching', this.handlers.characterSwitch);
        }

        // Listen for character initialized to reload pins for the new character
        if (!this.handlers.characterInit) {
            this.handlers.characterInit = (data) => {
                if (data?._isCharacterSwitch) this.onCharacterInitialized();
            };
            dataManager.on('character_initialized', this.handlers.characterInit);
        }
    }

    /**
     * Handle character switching - clear cached data only (character ID is still old)
     */
    onCharacterSwitching() {
        this.clearAllPanels();
        this.pinnedActions.clear();
        this.cachedStats = {};
        this.initialized = false;
    }

    /**
     * Handle character initialized - reload pins for the new character
     */
    async onCharacterInitialized() {
        const pinnedData = await storage.getJSON(this._getPinnedStorageKey(), 'settings', []);
        this.pinnedActions = new Set(pinnedData);
        this.sortMode = await storage.get(this._getSortStorageKey(), 'settings', 'default');
        this.initialized = true;
        this._notifySortModeListeners();
    }

    /**
     * Disable - cleanup event listeners
     */
    disable() {
        this.clearAllPanels();
        if (this.handlers.characterSwitch) {
            dataManager.off('character_switching', this.handlers.characterSwitch);
            this.handlers.characterSwitch = null;
        }
        if (this.handlers.characterInit) {
            dataManager.off('character_initialized', this.handlers.characterInit);
            this.handlers.characterInit = null;
        }
        this.initialized = false;
    }

    /**
     * Register a panel for sorting
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {string} actionHrid - The action HRID
     * @param {number|null} profitPerHour - Profit per hour (null if not calculated yet)
     */
    registerPanel(actionPanel, actionHrid, profitPerHour = null) {
        this.panels.set(actionPanel, {
            actionHrid: actionHrid,
            profitPerHour: profitPerHour,
            expPerHour: null,
            maxProduceable: null,
        });
    }

    /**
     * Update profit for a registered panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {number|null} profitPerHour - Profit per hour
     */
    updateProfit(actionPanel, profitPerHour) {
        const data = this.panels.get(actionPanel);
        if (data) {
            data.profitPerHour = profitPerHour;
            if (!this.cachedStats[data.actionHrid]) this.cachedStats[data.actionHrid] = {};
            this.cachedStats[data.actionHrid].profitPerHour = profitPerHour;
        }
    }

    /**
     * Update exp/hr for a registered panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {number|null} expPerHour - Experience per hour
     */
    updateExpPerHour(actionPanel, expPerHour) {
        const data = this.panels.get(actionPanel);
        if (data) {
            data.expPerHour = expPerHour;
            if (!this.cachedStats[data.actionHrid]) this.cachedStats[data.actionHrid] = {};
            this.cachedStats[data.actionHrid].expPerHour = expPerHour;
        }
    }

    /**
     * Update max produceable count for a registered panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {number|null} maxProduceable - Max times this action can be performed with current inventory
     */
    updateMaxProduceable(actionPanel, maxProduceable) {
        const data = this.panels.get(actionPanel);
        if (data) {
            data.maxProduceable = maxProduceable;
        }
    }

    /**
     * Set the active sort mode
     * @param {'default'|'profit'|'xp'|'coinsPerXp'|'craftable'} mode
     */
    setSortMode(mode) {
        this.sortMode = mode;
        storage.set(this._getSortStorageKey(), mode, 'settings');
        this._notifySortModeListeners();
    }

    /**
     * Get the active sort mode
     * @returns {'default'|'profit'|'xp'|'coinsPerXp'|'craftable'}
     */
    getSortMode() {
        return this.sortMode;
    }

    onSortModeChange(callback) {
        if (!this.sortModeListeners.includes(callback)) {
            this.sortModeListeners.push(callback);
        }

        return () => {
            const index = this.sortModeListeners.indexOf(callback);
            if (index !== -1) this.sortModeListeners.splice(index, 1);
        };
    }

    _notifySortModeListeners() {
        for (const cb of this.sortModeListeners) cb(this.sortMode);
    }

    /**
     * Unregister a panel (cleanup when panel removed from DOM)
     * @param {HTMLElement} actionPanel - The action panel element
     */
    unregisterPanel(actionPanel) {
        this.panels.delete(actionPanel);
    }

    /**
     * Toggle pin state for an action
     * @param {string} actionHrid - Action HRID to toggle
     * @returns {boolean} New pin state
     */
    async togglePin(actionHrid) {
        if (this.pinnedActions.has(actionHrid)) {
            this.pinnedActions.delete(actionHrid);
        } else {
            this.pinnedActions.add(actionHrid);
        }

        await storage.setJSON(this._getPinnedStorageKey(), Array.from(this.pinnedActions), 'settings', true);

        for (const cb of this.pinChangeListeners) {
            try {
                cb();
            } catch (error) {
                console.error('[ActionPanelSort] Pin change listener failed', error);
            }
        }

        return this.pinnedActions.has(actionHrid);
    }

    /**
     * Check if action is pinned
     * @param {string} actionHrid - Action HRID
     * @returns {boolean}
     */
    isPinned(actionHrid) {
        return this.pinnedActions.has(actionHrid);
    }

    onPinChange(cb) {
        this.pinChangeListeners.push(cb);
    }

    offPinChange(cb) {
        const idx = this.pinChangeListeners.indexOf(cb);
        if (idx > -1) this.pinChangeListeners.splice(idx, 1);
    }

    /**
     * Get all pinned actions
     * @returns {Set<string>}
     */
    getPinnedActions() {
        return this.pinnedActions;
    }

    /**
     * Get cached profit/xp stats for an action
     * @param {string} actionHrid - Action HRID
     * @returns {Object|null} { profitPerHour, expPerHour } or null
     */
    getCachedStats(actionHrid) {
        return this.cachedStats[actionHrid] || null;
    }

    /**
     * Clear all panel references (called during character switch to prevent memory leaks)
     */
    clearAllPanels() {
        if (this.sortTimeout) {
            clearTimeout(this.sortTimeout);
            this.sortTimeout = null;
        }

        this.panels.clear();
    }

    /**
     * Trigger a debounced sort
     */
    triggerSort() {
        const hasPinnedActions = this.pinnedActions.size > 0;

        // Only sort if a sort mode is active OR there are pinned actions
        if (this.sortMode === 'default' && !hasPinnedActions) {
            return;
        }

        if (this.sortTimeout) {
            clearTimeout(this.sortTimeout);
        }

        this.sortTimeout = setTimeout(() => {
            this.sortPanelsByProfit();
            this.sortTimeout = null;
        }, 300);
    }

    /**
     * Sort action panels by the active sort mode, with pinned actions at top
     */
    sortPanelsByProfit() {
        const sortMode = this.sortMode;

        // Group panels by their parent container
        const containerMap = new Map();

        // Clean up stale panels and group by container
        for (const [actionPanel, data] of this.panels.entries()) {
            const container = actionPanel.parentElement;

            // If no parent, panel is detached - clean it up
            if (!container) {
                this.panels.delete(actionPanel);
                continue;
            }

            if (!containerMap.has(container)) {
                containerMap.set(container, []);
            }

            const isPinned = this.pinnedActions.has(data.actionHrid);

            containerMap.get(container).push({
                panel: actionPanel,
                profit: data.profitPerHour ?? null,
                exp: data.expPerHour ?? null,
                maxProduceable: data.maxProduceable ?? null,
                pinned: isPinned,
                originalIndex: containerMap.get(container).length,
                actionHrid: data.actionHrid,
            });
        }

        // Dismiss any open tooltips before reordering (prevents stuck tooltips)
        // Only dismiss if a tooltip exists and its trigger is not hovered
        const openTooltip = document.querySelector('.MuiTooltip-popper');
        if (openTooltip) {
            const trigger = document.querySelector(`[aria-describedby="${openTooltip.id}"]`);
            if (!trigger || !trigger.matches(':hover')) {
                dismissTooltips();
            }
        }

        // Sort and reorder each container
        for (const [container, panels] of containerMap.entries()) {
            panels.sort((a, b) => {
                // Pinned actions always come first
                if (a.pinned && !b.pinned) return -1;
                if (!a.pinned && b.pinned) return 1;

                // Both same pin state — apply active sort mode
                return this._compareByMode(a, b, sortMode);
            });

            // Re-attaching panels counts as DOM insertions for every observer handler, so skip it
            // when the registered panels already sit at the end of the container in sorted order.
            const sortedPanels = panels.map(({ panel }) => panel);
            const trailing = Array.from(container.children).slice(-sortedPanels.length);
            if (trailing.length === sortedPanels.length && trailing.every((el, i) => el === sortedPanels[i])) {
                continue;
            }

            // Reorder DOM elements using DocumentFragment to batch reflows
            const fragment = document.createDocumentFragment();
            panels.forEach(({ panel }) => {
                fragment.appendChild(panel);
            });
            container.appendChild(fragment);
        }
    }

    /**
     * Compare two panel entries by the active sort mode
     * @private
     */
    _compareByMode(a, b, sortMode) {
        if (sortMode === 'profit') return descending(a.profit, b.profit);
        if (sortMode === 'xp') return descending(a.exp, b.exp);
        if (sortMode === 'craftable') return descending(a.maxProduceable, b.maxProduceable);
        if (sortMode === 'coinsPerXp') {
            const aRatio = a.profit !== null && a.exp ? a.profit / a.exp : null;
            const bRatio = b.profit !== null && b.exp ? b.profit / b.exp : null;
            return descending(aRatio, bRatio);
        }

        // 'default' — sort ascending by required level, falling back to insertion order
        const aLevel = dataManager.getActionDetails(a.actionHrid)?.levelRequirement?.level ?? null;
        const bLevel = dataManager.getActionDetails(b.actionHrid)?.levelRequirement?.level ?? null;
        if (aLevel === null && bLevel === null) return a.originalIndex - b.originalIndex;
        if (aLevel === null) return 1;
        if (bLevel === null) return -1;
        if (aLevel !== bLevel) return aLevel - bLevel;
        return a.originalIndex - b.originalIndex;
    }
}

const actionPanelSort = new ActionPanelSort();

export default actionPanelSort;
