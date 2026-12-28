/**
 * Decompose History Tracker
 * Records decompose sessions via WebSocket and persists to IndexedDB.
 *
 * Session lifecycle:
 * - Start: actions_updated with actionHrid === '/actions/alchemy/decompose'
 * - Result: action_completed with same actionHrid
 * - End: actions_updated with no decompose action, or different input item/enhancement level
 *
 * Result detection:
 * - Success: endCharacterItems contains items listed in the input item's decomposeItems
 * - Failure: no items from decomposeItems appear in endCharacterItems
 * - Incidental drops (essences, artisan's crates) are excluded
 *   because they are not listed in the input item's decomposeItems
 */

import config from '../../core/config.js';
import { findFrontAction, countAttempts, extractItemHrid, extractEnhancementLevel } from './alchemy-history-utils.js';
import storage from '../../core/storage.js';
import webSocketHook from '../../core/websocket.js';
import dataManager from '../../core/data-manager.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';

const DECOMPOSE_ACTION_HRID = '/actions/alchemy/decompose';
const CATALYST_OF_DECOMPOSITION_HRID = '/items/catalyst_of_decomposition';
const PRIME_CATALYST_HRID = '/items/prime_catalyst';
const COIN_ITEM_HRID = '/items/coin';
const STORAGE_KEY = 'decomposeSessions';
const STORAGE_STORE = 'alchemyHistory';

class DecomposeHistoryTracker {
    constructor() {
        this.isInitialized = false;
        this.characterId = null;
        this.activeSession = null;
        this.handlers = {
            actionsUpdated: (data) => this.handleActionsUpdated(data),
            actionCompleted: (data) => this.handleActionCompleted(data),
            initCharacterData: () => this.handleReconnect(),
            characterSwitched: (data) => this.handleCharacterSwitched(data),
        };
    }

    getStorageKey() {
        return this.characterId ? `${STORAGE_KEY}_${this.characterId}` : STORAGE_KEY;
    }

    /**
     * Initialize the tracker
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('alchemy_decomposeHistory')) {
            return;
        }

        this.isInitialized = true;
        this.characterId = dataManager.getCurrentCharacterId();

        webSocketHook.on('actions_updated', this.handlers.actionsUpdated);
        webSocketHook.on('action_completed', this.handlers.actionCompleted);
        webSocketHook.on('init_character_data', this.handlers.initCharacterData);
        dataManager.on('character_switched', this.handlers.characterSwitched);

        this.pruneEmptySessions();
    }

    /**
     * Prune old 0-attempt sessions when initializing or switching characters.
     * (queue reorders were mistaken for action changes, creating empty session rows)
     */
    async pruneEmptySessions() {
        try {
            const sessions = await this.loadSessions();
            const pruned = sessions.filter((s) => s.totalAttempts > 0);
            if (pruned.length !== sessions.length) {
                await storage.setJSON(this.getStorageKey(), pruned, STORAGE_STORE, true);
            }
        } catch (error) {
            console.error('[DecomposeHistoryTracker] Failed to prune empty sessions:', error);
        }
    }

    /**
     * Disable the tracker
     */
    disable() {
        webSocketHook.off('actions_updated', this.handlers.actionsUpdated);
        webSocketHook.off('action_completed', this.handlers.actionCompleted);
        webSocketHook.off('init_character_data', this.handlers.initCharacterData);
        dataManager.off('character_switched', this.handlers.characterSwitched);

        if (this.activeSession) {
            this.endSession();
        }

        this.isInitialized = false;
        this.characterId = null;
    }

    /**
     * Handle actions_updated — detect session start or end
     * @param {Object} data - WebSocket message data
     */
    async handleActionsUpdated(data) {
        const decomposeAction = findFrontAction(data.endCharacterActions || [], DECOMPOSE_ACTION_HRID);

        if (decomposeAction) {
            const inputItemHrid = this.extractItemHrid(decomposeAction.primaryItemHash);
            const enhancementLevel = this.extractEnhancementLevel(decomposeAction.primaryItemHash);

            if (!inputItemHrid) {
                return;
            }

            if (!this.activeSession) {
                await this.startSession(inputItemHrid, enhancementLevel, Date.now());
            } else if (
                this.activeSession.inputItemHrid !== inputItemHrid ||
                this.activeSession.enhancementLevel !== enhancementLevel
            ) {
                await this.endSession();
                await this.startSession(inputItemHrid, enhancementLevel, Date.now());
            }
        } else if (this.activeSession) {
            await this.endSession();
        }
    }

    /**
     * Handle action_completed — record one attempt result
     * @param {Object} data - WebSocket message data
     */
    async handleActionCompleted(data) {
        const action = data.endCharacterAction;
        if (!action || action.actionHrid !== DECOMPOSE_ACTION_HRID) {
            return;
        }

        const inputItemHrid = this.extractItemHrid(action.primaryItemHash);
        const enhancementLevel = this.extractEnhancementLevel(action.primaryItemHash);

        if (!inputItemHrid) {
            return;
        }

        // Ensure we have an active session for this item and level
        if (
            !this.activeSession ||
            this.activeSession.inputItemHrid !== inputItemHrid ||
            this.activeSession.enhancementLevel !== enhancementLevel
        ) {
            await this.startSession(inputItemHrid, enhancementLevel, Date.now());
        }

        const itemDetails = dataManager.getItemDetails(inputItemHrid);
        const bulkMultiplier = itemDetails?.alchemyDetail?.bulkMultiplier ?? 1;

        // Restrict output to the recipe, excluding incidental drops such as crates and essences.
        const decomposeItems = itemDetails?.alchemyDetail?.decomposeItems || [];
        const expectedCountMap = new Map(decomposeItems.map((entry) => [entry.itemHrid, entry.count || 1]));

        // Filter to only valid decompose outputs (exclude coins and incidentals)
        const validOutputItems = (data.endCharacterItems || []).filter(
            (item) => item.itemHrid !== COIN_ITEM_HRID && expectedCountMap.has(item.itemHrid)
        );

        // One success can yield several materials. Count the most frequent output
        // rather than adding all entries from a batched update.
        const occurrences = new Map();
        let successCount = 0;
        for (const { itemHrid } of validOutputItems) {
            const count = (occurrences.get(itemHrid) || 0) + 1;
            occurrences.set(itemHrid, count);
            successCount = Math.max(successCount, count);
        }

        // Derive actual attempt count from currentCount delta (handles batched efficiency procs)
        const currentCount = action.currentCount || 0;
        const attemptCount = countAttempts(currentCount, this.lastCurrentCount, successCount);
        this.lastCurrentCount = currentCount;

        this.activeSession.totalAttempts += attemptCount;

        if (successCount > 0) {
            this.activeSession.totalSuccesses += successCount;

            for (const outputItem of validOutputItems) {
                const outputItemHrid = outputItem.itemHrid;
                const expectedCount = expectedCountMap.get(outputItemHrid);

                if (!this.activeSession.results[outputItemHrid]) {
                    this.activeSession.results[outputItemHrid] = {
                        count: 0,
                        totalValue: 0,
                        priceEach: 0,
                        isOutlier: false,
                    };
                }

                // Each entry represents bulkMultiplier × expectedCount items received
                this.activeSession.results[outputItemHrid].count += bulkMultiplier * expectedCount;

                // Record market price at time of result
                const { value: price, isOutlier } = getItemPriceOutlierInfo(outputItemHrid, {
                    context: 'profit',
                    side: 'sell',
                });
                this.activeSession.results[outputItemHrid].priceEach = price || 0;
                this.activeSession.results[outputItemHrid].isOutlier = isOutlier;
                this.activeSession.results[outputItemHrid].totalValue += (price || 0) * bulkMultiplier * expectedCount;
            }

            // Track catalyst usage — catalysts are only consumed on success
            const secondaryHrid = this.extractItemHrid(action.secondaryItemHash);
            if (secondaryHrid === CATALYST_OF_DECOMPOSITION_HRID) {
                this.activeSession.catalystOfDecompositionUsed += successCount;
            } else if (secondaryHrid === PRIME_CATALYST_HRID) {
                this.activeSession.primeCatalystUsed += successCount;
            }
        }

        await this.saveActiveSession();
    }

    /**
     * Handle reconnect — finalize any open session
     */
    async handleReconnect() {
        if (this.activeSession) {
            await this.endSession();
        }
    }

    /**
     * Handle character switch — update character ID and clear active session
     * @param {Object} data - { newId, newName }
     */
    async handleCharacterSwitched(data) {
        if (this.activeSession) {
            await this.endSession();
        }
        this.characterId = data.newId || null;
        await this.pruneEmptySessions();
    }

    /**
     * Start a new session
     * @param {string} inputItemHrid - Input item HRID
     * @param {number} enhancementLevel - Enhancement level of input item
     * @param {number} timestamp - Start timestamp in ms
     */
    async startSession(inputItemHrid, enhancementLevel, timestamp) {
        this.activeSession = {
            id: `decompose_${timestamp}`,
            startTime: timestamp,
            inputItemHrid,
            enhancementLevel,
            totalAttempts: 0,
            totalSuccesses: 0,
            catalystOfDecompositionUsed: 0,
            primeCatalystUsed: 0,
            results: {},
        };
        this.lastCurrentCount = null;
    }

    /**
     * End the active session
     */
    async endSession() {
        if (!this.activeSession) {
            return;
        }

        await this.saveActiveSession();
        this.activeSession = null;
    }

    /**
     * Save the active session to storage (upsert by id).
     * Skips persist if no attempts recorded yet (avoids empty sessions from queue changes).
     */
    async saveActiveSession() {
        if (!this.activeSession || this.activeSession.totalAttempts === 0) {
            return;
        }

        try {
            const sessions = await this.loadSessions();
            const index = sessions.findIndex((s) => s.id === this.activeSession.id);

            if (index !== -1) {
                sessions[index] = this.activeSession;
            } else {
                sessions.push(this.activeSession);
            }

            await storage.setJSON(this.getStorageKey(), sessions, STORAGE_STORE, true);
        } catch (error) {
            console.error('[DecomposeHistoryTracker] Failed to save session:', error);
        }
    }

    /**
     * Load all sessions from storage
     * @returns {Promise<Array>} Array of session objects
     */
    async loadSessions() {
        try {
            return await storage.getJSON(this.getStorageKey(), STORAGE_STORE, []);
        } catch (error) {
            console.error('[DecomposeHistoryTracker] Failed to load sessions:', error);
            return [];
        }
    }

    /**
     * Clear all history from storage
     */
    async clearHistory() {
        try {
            this.activeSession = null;
            await storage.setJSON(this.getStorageKey(), [], STORAGE_STORE, true);
        } catch (error) {
            console.error('[DecomposeHistoryTracker] Failed to clear history:', error);
        }
    }

    /**
     * Persist a caller-supplied sessions array (used by viewer for single-row delete)
     * @param {Array} sessions - Updated sessions array to persist
     */
    async deleteSessions(sessions) {
        try {
            await storage.setJSON(this.getStorageKey(), sessions, STORAGE_STORE, true);
        } catch (error) {
            console.error('[DecomposeHistoryTracker] Failed to save sessions after delete:', error);
        }
    }

    /**
     * Extract item HRID from a primaryItemHash string
     * Format: "characterId::/item_locations/inventory::/items/item_name::N"
     * @param {string} hash - Primary item hash
     * @returns {string|null} Item HRID or null
     */
    extractItemHrid(hash) {
        return extractItemHrid(hash);
    }

    /**
     * Extract enhancement level from a primaryItemHash string
     * The level is the last segment after :: if it is a non-negative integer
     * @param {string} hash - Primary item hash
     * @returns {number} Enhancement level (0 if not present or not a number)
     */
    extractEnhancementLevel(hash) {
        return extractEnhancementLevel(hash);
    }
}

const decomposeHistoryTracker = new DecomposeHistoryTracker();

export { decomposeHistoryTracker };

export default {
    name: 'Decompose History Tracker',
    initialize: () => decomposeHistoryTracker.initialize(),
    cleanup: () => decomposeHistoryTracker.disable(),
};
