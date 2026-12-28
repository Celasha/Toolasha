/**
 * Networth Exclusions
 * Manages the list of assets to exclude from net worth calculation.
 * Persisted per character to IndexedDB (settings store).
 *
 * Exclusion types:
 *   assetType  - entire section ('houses', 'abilities', 'abilityBooks', 'listings', 'equipped', 'guildShrines')
 *   category   - all items in an inventory category ('/item_categories/food', etc.)
 *   item       - all stacks of a specific item type ('/items/...')
 *   houseRoom  - one specific house room ('/house_rooms/...')
 *   ability    - one specific ability ('/abilities/...')
 *   guildBuff  - one specific guild shrine buff ('/guild_buffs/...')
 *   loadout    - all equipment items in a named loadout snapshot
 */

import storage from '../../core/storage.js';
import dataManager from '../../core/data-manager.js';

const STORAGE_KEY_PREFIX = 'networth_exclusions';

/** @type {Array<{type: string, value: string}>|null} In-memory cache */
let cache = null;
let cacheKey = null;
const byType = new Map();

// Preserve the ordered storage format, but do not scan it twice per inventory item.
function replaceCache(list) {
    cache = list;
    byType.clear();
    for (const { type, value } of list || []) {
        if (!byType.has(type)) byType.set(type, new Set());
        byType.get(type).add(value);
    }
}

/**
 * Get the character-scoped storage key.
 * @returns {string}
 */
function getStorageKey() {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${STORAGE_KEY_PREFIX}_${charId}`;
}

/**
 * Load exclusions from storage into memory.
 * @returns {Promise<Array<{type: string, value: string}>|null>} Null when a different character took over
 */
async function loadExclusions() {
    const key = getStorageKey();
    if (cacheKey !== key) {
        cacheKey = key;
        replaceCache(null);
    }
    if (cache === null) {
        const list = await storage.getJSON(key, 'settings', []);
        if (cacheKey !== key) return null;
        if (cache === null) replaceCache(list || []);
    }
    return cache;
}

/**
 * Initialize exclusions — call at feature startup to warm the cache.
 * @returns {Promise<void>}
 */
export async function initExclusions() {
    await loadExclusions();
}

/**
 * Get all current exclusions synchronously (may be empty before initExclusions completes).
 * @returns {Array<{type: string, value: string}>}
 */
export function getExclusions() {
    return cache ?? [];
}

/**
 * Check whether a given type/value pair is currently excluded.
 * @param {string} type - 'assetType' | 'category' | 'item' | 'houseRoom' | 'ability' | 'guildBuff' | 'loadout'
 * @param {string} value - HRID or loadout name
 * @returns {boolean}
 */
export function isExcluded(type, value) {
    return byType.get(type)?.has(value) ?? false;
}

/**
 * Add an exclusion if it does not already exist. Persists to storage.
 * @param {string} type
 * @param {string} value
 * @returns {Promise<void>}
 */
export async function addExclusion(type, value) {
    const list = await loadExclusions();
    if (!list || list !== cache || cacheKey !== getStorageKey()) return;
    if (!isExcluded(type, value)) {
        list.push({ type, value });
        replaceCache(list);
        // Fire-and-forget: persist in background so the UI updates instantly
        storage.setJSON(cacheKey, list, 'settings');
    }
}

/**
 * Remove an exclusion. Persists to storage.
 * @param {string} type
 * @param {string} value
 * @returns {Promise<void>}
 */
export async function removeExclusion(type, value) {
    const list = await loadExclusions();
    if (!list || list !== cache || cacheKey !== getStorageKey()) return;
    const idx = list.findIndex((e) => e.type === type && e.value === value);
    if (idx !== -1) {
        list.splice(idx, 1);
        replaceCache(list);
        // Fire-and-forget: persist in background so the UI updates instantly
        storage.setJSON(cacheKey, list, 'settings');
    }
}

/**
 * Remove all exclusions. Persists to storage.
 * @returns {Promise<void>}
 */
export async function clearExclusions() {
    cacheKey = getStorageKey();
    replaceCache([]);
    storage.setJSON(cacheKey, [], 'settings');
}
