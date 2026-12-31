/**
 * Inventory-Aware Missing Materials Fulfillment (TLA-042)
 *
 * The displayed plan compares production costs independently of items already owned.
 *
 * "Buy Missing Materials" answers a different question: for the exact selected root action count
 * and the inventory already owned, what still needs to be acquired to execute the chosen route?
 * That requires inventory awareness at *every* intermediate node, not just the final raw-material
 * leaves — otherwise an owned intermediate (e.g. Umbral Leather) gets re-expanded into its own raw
 * materials (e.g. Umbral Hide) as if none of it were owned at all.
 *
 * This walks the same buy-vs-craft decisions `computeBestCraftingPlan` would make (reusing it as a
 * quantity-independent strategy oracle, since a given item's buy/craft decision is memoized and
 * does not depend on the quantity requested), but drives its own recursion with one shared,
 * mutable projected inventory ledger: every requirement first consumes from the ledger, only the
 * remaining deficit is priced/recursed, and any batch surplus from an intermediate craft is
 * credited back to the ledger for later branches to reuse.
 */

import dataManager from '../../core/data-manager.js';
import { computeBestCraftingPlan, getArtisanBonus, MAX_DEPTH } from './crafting-plan-calculator.js';
import { calculateTotalRequired, getArtisanMaterialMode } from '../../utils/material-calculator.js';

/**
 * Build the initial projected inventory ledger from the player's current unenhanced inventory.
 * @returns {Map<string, number>}
 */
export function buildInventoryLedger() {
    const ledger = new Map();
    const inventory = dataManager.getInventory() || [];
    for (const invItem of inventory) {
        if (invItem.itemLocationHrid !== '/item_locations/inventory' || invItem.enhancementLevel) continue;
        ledger.set(invItem.itemHrid, (ledger.get(invItem.itemHrid) || 0) + (invItem.count || 0));
    }
    return ledger;
}

/**
 * Gear the player holds that the unenhanced inventory ledger does not count: worn items and enhanced
 * copies in the inventory. Either can be fed into an upgrade recipe. A worn item wins, then the
 * lowest enhancement.
 * @returns {Map<string, {level: number, equipped: boolean}>}
 */
export function findHeldUpgradeItems() {
    const held = new Map();
    for (const item of dataManager.getEquipment()?.values() || []) {
        if (item?.itemHrid) held.set(item.itemHrid, { level: item.enhancementLevel || 0, equipped: true });
    }
    for (const item of dataManager.getInventory() || []) {
        if (item.itemLocationHrid !== '/item_locations/inventory' || !item.enhancementLevel || !item.count) continue;
        const current = held.get(item.itemHrid);
        if (current && (current.equipped || current.level <= item.enhancementLevel)) continue;
        held.set(item.itemHrid, { level: item.enhancementLevel, equipped: false });
    }
    return held;
}

function scaleNode(node, factor) {
    return {
        ...node,
        quantity: node.quantity * factor,
        totalCost: node.totalCost * factor,
        actionsNeeded: Math.ceil(node.actionsNeeded * factor),
        children: node.children.map((child) => scaleNode(child, factor)),
    };
}

/**
 * Copy a crafting plan without the upgrade items the player already holds, so the shopping list and
 * steps leave them and their materials out. The given plan is not changed.
 * @param {Object} plan - CraftingPlanNode (root)
 * @param {Map<string, {level: number, equipped: boolean}>} held - From findHeldUpgradeItems
 * @param {Map<string, number>} owned - Unenhanced inventory counts, which are used first
 * @returns {{plan: Object, used: Map<string, {level: number, equipped: boolean}>}}
 */
export function removeHeldUpgrades(plan, held, owned) {
    const actionDetailMap = dataManager.getInitClientData()?.actionDetailMap || {};
    const used = new Map();

    function walk(node) {
        const upgradeHrid = actionDetailMap[node.actionHrid]?.upgradeItemHrid;
        const children = [];
        for (let child of node.children) {
            const isHeld =
                child.itemHrid === upgradeHrid &&
                held.has(child.itemHrid) &&
                !used.has(child.itemHrid) &&
                (owned.get(child.itemHrid) || 0) < Math.ceil(child.quantity);
            if (isHeld) {
                used.set(child.itemHrid, held.get(child.itemHrid));
                if (child.quantity <= 1) continue;
                child = scaleNode(child, (child.quantity - 1) / child.quantity);
            }
            children.push(walk(child));
        }
        return { ...node, children };
    }

    return { plan: walk(plan), used };
}

/**
 * Resolve one level of recipe data for a craft node from real action data.
 * @param {Object} actionDetailMap
 * @param {string} actionHrid
 * @param {string} itemHrid
 * @returns {{outputCount: number, artisanBonus: number, inputItems: Array, upgradeItemHrid: string|null}|null}
 */
function resolveRecipe(actionDetailMap, actionHrid, itemHrid) {
    const actionDetail = actionDetailMap[actionHrid];
    if (!actionDetail) return null;

    const outputItem = actionDetail.outputItems?.find((o) => o.itemHrid === itemHrid) || actionDetail.outputItems?.[0];
    return {
        outputCount: outputItem?.count || 1,
        artisanBonus: getArtisanBonus(actionDetail.type),
        inputItems: actionDetail.inputItems || [],
        upgradeItemHrid: actionDetail.upgradeItemHrid || null,
    };
}

/**
 * Compute the inventory-aware missing-materials leaf list for a Best Crafting Plan root selection.
 *
 * The root is always crafted for the exact requested `numActions` — owning finished copies of the
 * root output must never reduce the player's requested production actions (they explicitly asked
 * to craft this many).
 *
 * @param {Object} params
 * @param {string} params.rootActionHrid - Action producing the selected root item
 * @param {string} params.rootItemHrid - Root output item
 * @param {number} params.rootOutputCount - Output count per root action
 * @param {number} params.numActions - Exact selected root action count
 * @param {string} params.mode - Pricing mode passed through to the strategy oracle
 * @param {boolean} params.buyRawOnly - "Buy raw materials only" setting
 * @param {number} params.timeCostPerHour - Gold value per hour of player time (0 = disabled)
 * @param {boolean} params.skipProcessing - "No processing" setting
 * @param {Map<string, number>} [params.owned] - Unenhanced inventory counts shared with the progress display
 * @param {Map<string, number>} [params.craftQuantities] - Filled with how many of each item still
 *   have to be crafted, after what is already owned
 * @param {Map<string, {level: number, equipped: boolean}>} [params.heldUpgrades] - Worn or enhanced
 *   items that may each fill one upgrade slot
 * @returns {{itemHrid: string, itemName: string, required: number, missing: number, isTradeable: boolean}[]}
 */
export function computeInventoryAwareMissingMaterials({
    rootActionHrid,
    rootItemHrid,
    rootOutputCount,
    numActions,
    mode,
    buyRawOnly,
    timeCostPerHour,
    skipProcessing,
    owned,
    craftQuantities,
    heldUpgrades,
}) {
    const gameData = dataManager.getInitClientData();
    const actionDetailMap = gameData?.actionDetailMap || {};
    const artisanMode = getArtisanMaterialMode();

    // The progress display needs the original counts even after consumption and batch credits.
    const ledger = owned ? new Map(owned) : buildInventoryLedger();
    const buyRequirements = new Map(); // itemHrid -> total missing
    const consumedByItem = new Map(); // itemHrid -> total consumed from the ledger
    const strategyMemo = new Map(); // shared across every computeBestCraftingPlan probe call
    const strategyRun = { strategyOnly: true };
    const usedHeld = new Set();

    function consume(itemHrid, quantity) {
        const have = ledger.get(itemHrid) || 0;
        const used = Math.min(have, quantity);
        ledger.set(itemHrid, have - used);
        if (used > 0) consumedByItem.set(itemHrid, (consumedByItem.get(itemHrid) || 0) + used);
        return quantity - used;
    }

    function credit(itemHrid, quantity) {
        if (!(quantity > 0)) return;
        ledger.set(itemHrid, (ledger.get(itemHrid) || 0) + quantity);
    }

    function addBuyRequirement(itemHrid, missingQuantity) {
        buyRequirements.set(itemHrid, (buyRequirements.get(itemHrid) || 0) + missingQuantity);
    }

    const visited = new Set();
    function fulfill(itemHrid, quantity, depth) {
        const isRoot = depth === 0;
        if (!(quantity > 0)) return;

        let remaining = quantity;
        if (!isRoot) {
            remaining = consume(itemHrid, quantity);
            if (!(remaining > 0)) return;
        }

        // Circular dependency or depth limit — must buy, matching computeBestCraftingPlan's guard.
        if (!isRoot && (visited.has(itemHrid) || depth >= MAX_DEPTH)) {
            addBuyRequirement(itemHrid, remaining);
            return;
        }

        let actionHrid;
        if (isRoot) {
            actionHrid = rootActionHrid;
        } else {
            // Buy-vs-craft is a quantity-independent decision (memoized by computeBestCraftingPlan),
            // so probing at quantity 1 yields the same strategy this item would get at any quantity.
            const probe = computeBestCraftingPlan(
                itemHrid,
                1,
                mode,
                new Set(),
                strategyMemo,
                depth,
                MAX_DEPTH,
                buyRawOnly,
                false,
                timeCostPerHour,
                skipProcessing,
                strategyRun
            );
            actionHrid = probe.strategy === 'craft' ? probe.actionHrid : null;
        }

        const recipe = actionHrid ? resolveRecipe(actionDetailMap, actionHrid, itemHrid) : null;
        if (!recipe) {
            addBuyRequirement(itemHrid, remaining);
            return;
        }

        const actionsNeeded = isRoot ? numActions : Math.ceil(remaining / recipe.outputCount);

        craftQuantities?.set(itemHrid, (craftQuantities.get(itemHrid) || 0) + actionsNeeded * recipe.outputCount);

        visited.add(itemHrid);
        for (const input of recipe.inputItems) {
            // Match the artisan mode selected on the Best Crafting Plan panel, so purchase
            // quantities agree with what's displayed there.
            const required = calculateTotalRequired(input.count || 1, recipe.artisanBonus, actionsNeeded, artisanMode);
            fulfill(input.itemHrid, required, depth + 1);
        }
        if (recipe.upgradeItemHrid) {
            // Upgrade item is one per action and is never Artisan-reduced.
            const upgradeHrid = recipe.upgradeItemHrid;
            let upgradesNeeded = actionsNeeded;
            if (
                heldUpgrades?.has(upgradeHrid) &&
                !usedHeld.has(upgradeHrid) &&
                (ledger.get(upgradeHrid) || 0) < upgradesNeeded
            ) {
                usedHeld.add(upgradeHrid);
                upgradesNeeded -= 1;
            }
            fulfill(upgradeHrid, upgradesNeeded, depth + 1);
        }
        visited.delete(itemHrid);

        if (!isRoot) {
            const produced = actionsNeeded * recipe.outputCount;
            credit(itemHrid, produced - remaining);
        }
    }

    fulfill(rootItemHrid, numActions * rootOutputCount, 0);

    const materials = [];
    for (const [itemHrid, missing] of buyRequirements) {
        const itemDetails = dataManager.getItemDetails(itemHrid);
        materials.push({
            itemHrid,
            itemName: itemDetails?.name || itemHrid.split('/').pop(),
            required: missing + (consumedByItem.get(itemHrid) || 0),
            missing,
            isTradeable: itemDetails?.isTradable === true,
        });
    }
    return materials;
}
