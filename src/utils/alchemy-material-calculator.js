/**
 * Alchemy Material Calculator
 * Missing-material math for the Alchemy panel: the selected item is consumed
 * `bulkMultiplier` times per action, and the Repeat count already includes efficiency repeats.
 */

import dataManager from '../core/data-manager.js';
import { calculateQueuedMaterialsForAction } from './material-calculator.js';
import { materialRow } from './material-row.js';

/**
 * Split an inventory item hash ("{characterId}::{location}::{itemHrid}::{level}").
 * @param {string} itemHash - Inventory item hash
 * @returns {{itemHrid: string, enhancementLevel: number}|null} Parsed parts, or null if malformed
 */
export function parseInventoryItemHash(itemHash) {
    const parts = typeof itemHash === 'string' ? itemHash.split('::') : [];
    if (parts.length < 4) return null;
    const enhancementLevel = Number.parseInt(parts.at(-1), 10);
    if (!parts.at(-2) || !Number.isInteger(enhancementLevel)) return null;
    return { itemHrid: parts.at(-2), enhancementLevel };
}

/**
 * Items consumed per Alchemy action for an item.
 * @param {string} itemHrid - Item HRID
 * @returns {number} Items consumed per action (at least 1)
 */
export function getAlchemyItemsPerAction(itemHrid) {
    return bulkMultiplier(dataManager.getItemDetails(itemHrid));
}

function bulkMultiplier(details) {
    const bulk = Number(details?.alchemyDetail?.bulkMultiplier);
    return Number.isFinite(bulk) && bulk >= 1 ? bulk : 1;
}

/**
 * Items already reserved by finite queued Alchemy actions on the same unenhanced item.
 * @param {string} itemHrid - Item HRID
 * @param {number} bulk - Items consumed per action
 * @returns {number} Reserved item count
 */
function calculateQueuedAlchemyItems(itemHrid, bulk) {
    let reserved = 0;
    for (const queued of dataManager.getCurrentActions() || []) {
        if (!queued.hasMaxCount || !queued.primaryItemHash) continue;
        const parsed = parseInventoryItemHash(queued.primaryItemHash);
        if (!parsed || parsed.itemHrid !== itemHrid || parsed.enhancementLevel !== 0) continue;
        const remaining = (queued.maxCount ?? 0) - (queued.currentCount ?? 0);
        if (remaining > 0) reserved += remaining * bulk;
    }
    return reserved;
}

/**
 * Material requirements for repeating an Alchemy action on one unenhanced item.
 * Coins are not included. A catalyst is added only when one is passed in.
 * @param {string} itemHrid - Item being processed
 * @param {number} numActions - Repeat count
 * @param {boolean} [accountForQueue=false] - Subtract items already reserved by the queue
 * @param {{catalystHrid: string|null, successRate: number}|null} [catalyst=null] - Catalyst to include;
 *   it is consumed once per success, so the amount is an estimate (Repeat count x success rate, rounded up)
 * @returns {Array<Object>} Material entries (same shape as calculateMaterialRequirements), or [] if unknown
 */
export function calculateAlchemyMaterialRequirements(itemHrid, numActions, accountForQueue = false, catalyst = null) {
    const itemDetails = dataManager.getItemDetails(itemHrid);
    if (!itemDetails || !(numActions > 0)) return [];

    const bulk = bulkMultiplier(itemDetails);
    const inventory = dataManager.getInventory() || [];
    const queued = accountForQueue
        ? (calculateQueuedMaterialsForAction(null).get(itemHrid) || 0) + calculateQueuedAlchemyItems(itemHrid, bulk)
        : 0;
    const materials = [materialRow(inventory, itemHrid, itemDetails, numActions * bulk, { queued })];

    const catalystDetails = catalyst?.catalystHrid ? dataManager.getItemDetails(catalyst.catalystHrid) : null;
    if (catalystDetails && catalyst.successRate > 0) {
        const catalystRequired = Math.ceil(numActions * catalyst.successRate);
        materials.push({
            ...materialRow(inventory, catalyst.catalystHrid, catalystDetails, catalystRequired),
            isEstimate: true,
        });
    }

    return materials;
}
