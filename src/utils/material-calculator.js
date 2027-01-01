/**
 * Material Calculator Utility
 * Shared calculation logic for material requirements with artisan bonus
 */

import config from '../core/config.js';
import dataManager from '../core/data-manager.js';
import { parseArtisanBonus, getDrinkConcentration } from './tea-parser.js';
import { getDrinkEffectConcentration } from './talisman-effects.js';
import { getEnhancingParams } from './enhancement-config.js';
import { calculateEnhancement } from './enhancement-calculator.js';
import { resolveActionContext } from './action-context.js';
import { materialRow } from './material-row.js';

export const ARTISAN_MATERIAL_MODE = {
    EXPECTED: 'expected',
    WORST_CASE: 'worst-case',
    HYBRID: 'hybrid',
};

const HYBRID_WORST_CASE_MAX_ACTIONS = 100;

function normalizeArtisanMode(mode) {
    if (mode === ARTISAN_MATERIAL_MODE.WORST_CASE || mode === ARTISAN_MATERIAL_MODE.HYBRID) {
        return mode;
    }
    return ARTISAN_MATERIAL_MODE.EXPECTED;
}

/**
 * Get artisan material mode setting.
 * @returns {string}
 */
export function getArtisanMaterialMode() {
    const setting = config.getSettingValue('actions_artisanMaterialMode', ARTISAN_MATERIAL_MODE.EXPECTED);
    return normalizeArtisanMode(setting);
}
/**
 * Calculate total materials required, optionally using conservative per-action rounding.
 * @param {number} basePerAction
 * @param {number} artisanBonus
 * @param {number} numActions
 * @param {string} artisanMode
 * @returns {number}
 */
export function calculateTotalRequired(basePerAction, artisanBonus, numActions, artisanMode) {
    const materialsPerAction = basePerAction * (1 - artisanBonus);
    const useWorstCase =
        artisanMode === ARTISAN_MATERIAL_MODE.WORST_CASE ||
        (artisanMode === ARTISAN_MATERIAL_MODE.HYBRID && numActions < HYBRID_WORST_CASE_MAX_ACTIONS);
    if (useWorstCase) {
        return Math.ceil(materialsPerAction) * numActions;
    }
    return Math.ceil(materialsPerAction * numActions);
}

/**
 * Calculate materials reserved by queued actions
 * @param {string} actionHrid - Action HRID to check queue for (optional - if null, calculates for ALL queued actions)
 * @returns {Map<string, number>} Map of itemHrid -> queued quantity
 */
export function calculateQueuedMaterialsForAction(actionHrid = null) {
    const queuedMaterials = new Map();
    const gameData = dataManager.getInitClientData();

    if (!gameData) {
        return queuedMaterials;
    }

    const queuedActions = dataManager.getCurrentActions();

    if (!queuedActions || queuedActions.length === 0) {
        return queuedMaterials;
    }

    const artisanMode = getArtisanMaterialMode();

    for (const queuedAction of queuedActions) {
        if (actionHrid && queuedAction.actionHrid !== actionHrid) {
            continue;
        }

        const actionDetails = dataManager.getActionDetails(queuedAction.actionHrid);
        if (!actionDetails) {
            continue;
        }

        // Infinite actions have no fixed reservation.
        if (!queuedAction.hasMaxCount) continue;
        const actionCount = queuedAction.maxCount - queuedAction.currentCount;
        if (actionCount <= 0) {
            continue;
        }

        const artisanBonus = calculateArtisanBonus(actionDetails);

        if (actionDetails.inputItems && actionDetails.inputItems.length > 0) {
            for (const input of actionDetails.inputItems) {
                const basePerAction = input.count || input.amount || 1;

                const totalForAction = calculateTotalRequired(basePerAction, artisanBonus, actionCount, artisanMode);

                const currentQueued = queuedMaterials.get(input.itemHrid) || 0;
                queuedMaterials.set(input.itemHrid, currentQueued + totalForAction);
            }
        }

        if (actionDetails.upgradeItemHrid) {
            // Upgrade items always need exactly 1 per action, no artisan reduction
            const currentQueued = queuedMaterials.get(actionDetails.upgradeItemHrid) || 0;
            queuedMaterials.set(actionDetails.upgradeItemHrid, currentQueued + actionCount);
        }
    }

    return queuedMaterials;
}

/**
 * Calculate material requirements for an action
 * @param {string} actionHrid - Action HRID (e.g., "/actions/crafting/celestial_enhancer")
 * @param {number} numActions - Number of actions to perform
 * @param {boolean} accountForQueue - Whether to subtract queued materials from available inventory (default: false)
 * @returns {Array<Object>} Array of material requirement objects (includes upgrade items)
 */
export function calculateMaterialRequirements(actionHrid, numActions, accountForQueue = false) {
    const actionDetails = dataManager.getActionDetails(actionHrid);
    const inventory = dataManager.getInventory();
    const gameData = dataManager.getInitClientData();

    if (!actionDetails) {
        return [];
    }

    const artisanMode = getArtisanMaterialMode();

    // Calculate artisan bonus (material reduction from Artisan Tea)
    const artisanBonus = calculateArtisanBonus(actionDetails);

    // Pass null to get materials for ALL queued actions (not just matching actionHrid)
    const queuedMaterialsMap = accountForQueue ? calculateQueuedMaterialsForAction(null) : new Map();

    const materials = [];

    if (actionDetails.inputItems && actionDetails.inputItems.length > 0) {
        for (const input of actionDetails.inputItems) {
            const basePerAction = input.count || input.amount || 1;

            const totalRequired = calculateTotalRequired(basePerAction, artisanBonus, numActions, artisanMode);

            const itemDetails = gameData.itemDetailMap[input.itemHrid];
            if (!itemDetails) continue;

            const queued = queuedMaterialsMap.get(input.itemHrid) || 0;
            materials.push(materialRow(inventory, input.itemHrid, itemDetails, totalRequired, { queued }));
        }
    }

    if (actionDetails.upgradeItemHrid) {
        // Upgrade items always need exactly 1 per action, no artisan reduction
        const queued = queuedMaterialsMap.get(actionDetails.upgradeItemHrid) || 0;

        // Charms need the previous tier both as an input and as the upgrade item. Both rows draw on
        // the same stock, so the input row's share is gone before the upgrade row looks at it;
        // otherwise each row compares against the full stock and the missing amounts undercount.
        const usedByInputRow = materials
            .filter((material) => material.itemHrid === actionDetails.upgradeItemHrid)
            .reduce((sum, material) => sum + material.required, 0);

        const itemDetails = gameData.itemDetailMap[actionDetails.upgradeItemHrid];
        if (itemDetails) {
            materials.push(
                materialRow(inventory, actionDetails.upgradeItemHrid, itemDetails, numActions, {
                    queued,
                    isUpgradeItem: true,
                    usedByInputRow,
                })
            );
        }
    }

    return materials;
}

/**
 * Combine rows for the same item into one, for workflows that buy each item once. A recipe can list an
 * item twice (charms need the previous tier as an input and as the upgrade item); the rows already
 * share one stock (see calculateMaterialRequirements), so required and missing simply add up.
 * @param {Array<Object>} materials - Rows from calculateMaterialRequirements (or a sibling calculator)
 * @returns {Array<Object>} One row per item, in first-seen order
 */
export function mergeMaterialsByItem(materials) {
    const merged = new Map();
    for (const material of materials) {
        const existing = merged.get(material.itemHrid);
        if (!existing) {
            merged.set(material.itemHrid, { ...material });
            continue;
        }
        existing.required += material.required;
        existing.missing += material.missing;
        existing.isUpgradeItem = Boolean(existing.isUpgradeItem && material.isUpgradeItem);
    }
    return [...merged.values()];
}

/**
 * Calculate artisan bonus (material reduction) for an action
 * @param {Object} actionDetails - Action details from game data
 * @returns {number} Artisan bonus (0-1 decimal, e.g., 0.1129 for 11.29% reduction)
 */
export function calculateArtisanBonus(actionDetails) {
    try {
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            return 0;
        }

        const context = resolveActionContext(actionDetails.type);
        const itemDetailMap = gameData.itemDetailMap || {};
        const drinkConcentration = getDrinkEffectConcentration(actionDetails.type, context, itemDetailMap);
        const activeDrinks = context.drinks;

        return parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);
    } catch (error) {
        console.error('[Material Calculator] Error calculating artisan bonus:', error);
        return 0;
    }
}

/**
 * Returns true if artisan tea is selected in a drink slot but has 0 quantity in inventory.
 * Used to warn the user that material counts reflect no artisan reduction.
 * @param {string} actionHrid
 * @returns {boolean}
 */
export function isArtisanTeaOutOfStock(actionHrid) {
    try {
        const actionDetails = dataManager.getActionDetails(actionHrid);
        if (!actionDetails) return false;

        const gameData = dataManager.getInitClientData();
        if (!gameData) return false;

        const itemDetailMap = gameData.itemDetailMap || {};

        // Raw slotted drinks (ignoring stock)
        const rawDrinks = dataManager.getActionDrinkSlots(actionDetails.type);
        if (!rawDrinks?.length) return false;

        const context = resolveActionContext(actionDetails.type);

        // A saved loadout can only be selected for calculation when every one of its
        // consumable slots is confirmed available (Core fails the whole selection closed
        // to current gear otherwise). So a saved loadout's own configured drinks can never
        // be "out of stock" here — comparing the character's live drink slots against a
        // different, independently-configured loadout's drinks is not a stock check.
        if (context.source === 'saved-loadout') return false;

        // In-stock drinks come from resolveActionContext (already filtered)
        const { equipment, drinks: inStockDrinks } = context;
        const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);

        return (
            parseArtisanBonus(rawDrinks, itemDetailMap, drinkConcentration) > 0 &&
            parseArtisanBonus(inStockDrinks, itemDetailMap, drinkConcentration) === 0
        );
    } catch (error) {
        console.error('[Material Calculator] Error checking artisan tea stock:', error);
        return false;
    }
}

/**
 * Calculate material requirements for enhancement actions
 * Uses Markov chain statistics to determine expected materials needed
 * @param {string} itemHrid - Item HRID being enhanced
 * @param {number} startLevel - Current enhancement level (0-19)
 * @param {number} targetLevel - Target enhancement level (1-20)
 * @param {string|null} protectionItemHrid - Protection item HRID or null
 * @param {number} protectFromLevel - Level at which protection begins (0 = never)
 * @returns {Array<Object>} Array of material requirement objects (same format as calculateMaterialRequirements)
 */
export function calculateEnhancementMaterialRequirements(
    itemHrid,
    startLevel,
    targetLevel,
    protectionItemHrid,
    protectFromLevel,
    repeatCount
) {
    const gameData = dataManager.getInitClientData();
    if (!gameData) {
        return [];
    }

    const itemDetails = gameData.itemDetailMap[itemHrid];
    if (!itemDetails) {
        return [];
    }

    const enhancementCosts = itemDetails.enhancementCosts || [];
    if (enhancementCosts.length === 0) {
        return [];
    }

    const params = getEnhancingParams();
    const effectiveProtect = protectFromLevel >= 2 && protectFromLevel <= targetLevel ? protectFromLevel : 0;

    // Single Markov chain call for the full level range
    const calc = calculateEnhancement({
        enhancingLevel: params.enhancingLevel,
        toolBonus: params.toolBonus,
        speedBonus: params.speedBonus,
        itemLevel: itemDetails.itemLevel || 1,
        targetLevel: targetLevel,
        startLevel: startLevel,
        protectFrom: effectiveProtect,
        blessedTea: params.teas.blessed,
        guzzlingBonus: params.guzzlingBonus,
        conservation: params.conservation,
    });

    const inventory = dataManager.getInventory();
    const materials = [];

    for (const cost of enhancementCosts) {
        // Skip coins — not tradeable, auto-deducted by the game
        if (cost.itemHrid === '/items/coin') {
            continue;
        }

        const matDetails = gameData.itemDetailMap[cost.itemHrid];
        if (!matDetails) {
            continue;
        }

        const totalQuantity = Math.ceil(cost.count * (repeatCount ?? calc.attempts));
        materials.push(materialRow(inventory, cost.itemHrid, matDetails, totalQuantity));
    }

    // Skip Philosopher's Mirror — special mechanic, not consumed as standard protection
    if (calc.protectionCount > 0 && protectionItemHrid && protectionItemHrid !== '/items/philosophers_mirror') {
        const totalProtection = Math.ceil(calc.protectionCount);
        const protDetails = gameData.itemDetailMap[protectionItemHrid];

        if (protDetails) {
            materials.push(materialRow(inventory, protectionItemHrid, protDetails, totalProtection));
        }
    }

    return materials;
}
