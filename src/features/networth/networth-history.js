/**
 * Networth History Tracker
 * Records hourly snapshots of networth breakdown to IndexedDB.
 * Used by the networth history chart for trend visualization.
 */

import storage from '../../core/storage.js';
import dataManager from '../../core/data-manager.js';
import connectionState from '../../core/connection-state.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';

const STORE_NAME = 'networthHistory';
const SNAPSHOT_INTERVAL = 60 * 60 * 1000; // 1 hour
const MAX_DETAIL_SNAPSHOTS = 25; // ~24h of hourly snapshots + 1 buffer

/** Gap threshold for chart line breaks (2 hours) */
export const GAP_THRESHOLD_MS = 2 * 60 * 60 * 1000;

function historyKey(characterId) {
    return 'networth_' + characterId;
}

function detailHistoryKey(characterId) {
    return 'networthDetail_' + characterId;
}

/**
 * Build the compact hourly item map. The live breakdown also needs display names.
 * @param {Object} data - Calculated net worth
 * @param {string} [goldLabel] - Supply a localized label to include display names
 * @returns {Object} Item, asset and listing entries keyed as in stored history
 */
export function buildDetailItems(data, goldLabel) {
    const record = (count, amount, name) => {
        const entry = { count, value: Math.round(amount) };
        if (goldLabel !== undefined) entry.name = name;
        return entry;
    };
    const items = {};

    const coins = Math.round(data.coins);
    items['/items/coin:0'] = record(coins, coins, goldLabel);

    for (const item of data.currentAssets.inventory.breakdown) {
        if (!item.itemHrid) continue;
        const key = `${item.itemHrid}:${item.enhancementLevel || 0}`;
        items[key] = record(item.count || 0, item.value || 0, item.name);
    }

    for (const item of data.currentAssets.equipped.breakdown) {
        if (!item.itemHrid) continue;
        const key = `${item.itemHrid}:${item.enhancementLevel || 0}`;
        items[key] = record(1, item.value || 0, item.name);
    }

    for (const room of data.fixedAssets.houses.breakdown) {
        items[`house:${room.hrid}`] = record(room.level, room.cost, room.name);
    }

    for (const ability of data.fixedAssets.abilities.breakdown) {
        items[`ability:${ability.hrid}`] = record(1, ability.cost, ability.name);
    }

    for (const book of data.fixedAssets.abilityBooks.breakdown) {
        if (!book.itemHrid) continue;
        items[`abilitybook:${book.itemHrid}`] = record(book.count || 1, book.value || 0, book.name);
    }

    for (const listing of data.currentAssets.listings.breakdown) {
        if (!listing.itemHrid) continue;
        const dir = listing.isSell ? 'sell' : 'buy';
        const key = `listing:${dir}:${listing.itemHrid}:${listing.enhancementLevel || 0}`;
        if (items[key]) {
            items[key].value += Math.round(listing.value);
            items[key].count += 1;
        } else {
            items[key] = record(1, listing.value, listing.name);
        }
    }
    return items;
}

/**
 * @param {Array} history - Chronological hourly or detail snapshots
 * @param {number} targetTs - Timestamp to compare
 * @returns {Object|null} Closest snapshot, keeping the first entry on ties
 */
export function closestSnapshot(history, targetTs) {
    if (history.length === 0) return null;

    let closest = history[0];
    let closestDiff = Math.abs(closest.t - targetTs);

    for (let i = 1; i < history.length; i++) {
        const diff = Math.abs(history[i].t - targetTs);
        if (diff < closestDiff) {
            closest = history[i];
            closestDiff = diff;
        }
    }

    return closest;
}
class NetworthHistory {
    constructor() {
        this.generation = 0;
        this.history = [];
        this.detailHistory = [];
        this.characterId = null;
        this.timerRegistry = createTimerRegistry();
        this.networthFeature = null;
    }

    /**
     * Initialize the history tracker
     * @param {Object} networthFeature - Reference to NetworthFeature instance (for currentData)
     */
    async initialize(networthFeature) {
        this.disable();
        const generation = this.generation;
        this.networthFeature = networthFeature;
        this.characterId = dataManager.getCurrentCharacterId();

        if (!this.characterId) {
            console.warn('[NetworthHistory] No character ID available');
            return;
        }

        const storageKey = historyKey(this.characterId);
        const detailKey = detailHistoryKey(this.characterId);
        const [history, details] = await Promise.all([
            storage.get(storageKey, STORE_NAME, []),
            storage.get(detailKey, STORE_NAME, []),
        ]);
        if (generation !== this.generation) return;
        this.history = history;
        this.detailHistory = details;

        await this.takeSnapshot();
        if (generation !== this.generation) return;

        const intervalId = setInterval(() => this.takeSnapshot(), SNAPSHOT_INTERVAL);
        this.timerRegistry.registerInterval(intervalId);
    }

    /**
     * Take a snapshot of the current networth data
     */
    async takeSnapshot() {
        if (!connectionState.isConnected()) return;
        if (!this.networthFeature?.currentData) return;
        if (!this.characterId) return;

        const data = this.networthFeature.currentData;

        const snapshot = {
            t: Date.now(),
            total: Math.round(data.totalNetworth + (data.excluded?.total ?? 0)),
            nonExcluded: Math.round(data.totalNetworth),
            gold: Math.round(data.coins),
            inventory: Math.round(data.currentAssets.inventory.value),
            equipment: Math.round(data.currentAssets.equipped.value),
            listings: Math.round(data.currentAssets.listings.value),
            house: Math.round(data.fixedAssets.houses.totalCost),
            abilities: Math.round(data.fixedAssets.abilities.totalCost + data.fixedAssets.abilityBooks.totalCost),
        };

        this.pushSnapshot(snapshot);

        this.takeDetailSnapshot(data);

        const storageKey = historyKey(this.characterId);
        const generation = this.generation;
        await storage.set(storageKey, this.history, STORE_NAME, true);
        if (generation !== this.generation) return;

        const detailKey = detailHistoryKey(this.characterId);
        await storage.set(detailKey, this.detailHistory, STORE_NAME, true);
    }

    /**
     * Append a snapshot and compact consecutive identical totals.
     * If 3+ consecutive entries share the same total, keep only the first and last.
     * @param {Object} snapshot - Snapshot object with t, total, and breakdown fields
     */
    pushSnapshot(snapshot) {
        this.history.push(snapshot);

        if (this.history.length < 3) return;

        const currentTotal = snapshot.total;
        let runStart = this.history.length - 1;
        while (runStart > 0 && this.history[runStart - 1].total === currentTotal) {
            runStart--;
        }

        const runLength = this.history.length - runStart;
        // Keep the first and last timestamp of an unchanged run.
        if (runLength >= 3) {
            this.history.splice(runStart + 1, runLength - 2);
        }
    }

    /**
     * Take an item-level detail snapshot for 24h breakdown diffs.
     * Stores inventory + equipped items keyed by "itemHrid:enhancementLevel".
     * Rolling window of MAX_DETAIL_SNAPSHOTS entries.
     * @param {Object} data - Current networthData from calculateNetworth()
     */
    takeDetailSnapshot(data) {
        const items = buildDetailItems(data);
        this.detailHistory.push({ t: Date.now(), items });

        if (this.detailHistory.length > MAX_DETAIL_SNAPSHOTS) {
            this.detailHistory.splice(0, this.detailHistory.length - MAX_DETAIL_SNAPSHOTS);
        }
    }

    /**
     * Get the detail snapshot closest to the target timestamp.
     * Used to find the ~24h ago snapshot for diffing.
     * @param {number} targetTs - Target timestamp to find closest snapshot to
     * @returns {Object|null} Detail snapshot { t, items } or null if none available
     */
    getDetailSnapshot(targetTs) {
        return closestSnapshot(this.detailHistory, targetTs);
    }

    /**
     * Get the full history array
     * @returns {Array} Array of snapshot objects
     */
    getHistory() {
        return this.history;
    }

    /**
     * Delete a snapshot by timestamp and persist the change to storage.
     * @param {number} timestamp - The `t` value of the snapshot to remove
     */
    async deleteSnapshot(timestamp) {
        const idx = this.history.findIndex((s) => s.t === timestamp);
        if (idx === -1) return;
        this.history.splice(idx, 1);
        const storageKey = historyKey(this.characterId);
        await storage.set(storageKey, this.history, STORE_NAME);
    }

    /**
     * Cleanup when disabled
     */
    disable() {
        this.generation++;
        this.timerRegistry.clearAll();
        this.history = [];
        this.detailHistory = [];
        this.characterId = null;
        this.networthFeature = null;
    }
}

const networthHistory = new NetworthHistory();

export default networthHistory;
