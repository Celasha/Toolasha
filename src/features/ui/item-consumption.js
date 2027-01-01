/**
 * Item Consumption
 * Works out how long an item lasts under what the character is doing right now: the materials a
 * running or queued action uses up, slotted skilling drinks, and combat food/drinks while fighting.
 *
 * Nothing is invented. The queue walk reuses Action Time Display's per-action timing and the
 * Character Activity projection's fail-closed rules, so an action whose outcome cannot be predicted
 * (enhancing, labyrinth, an unresolved loadout, a random drop that could change the stock) yields no
 * result instead of a guess. Only the figures that rest on an assumption are flagged `approximate`:
 * alchemy catalysts (a base success rate) and combat (the observed use rate).
 */

import dataManager from '../../core/data-manager.js';
import actionTimeDisplay from '../actions/action-time-display.js';
import combatStatsDataCollector from '../combat-stats/combat-stats-data-collector.js';
import {
    classifyUncertainty,
    getLimitHrid,
    getSegmentInventoryFootprint,
    isInfiniteCombat,
    isTrustworthyTimingResult,
    projectOrdinaryDeterministicInventory,
    resolveProjectionActionContext,
} from '../character-activity/character-activity-projection.js';
import dungeonTracker from '../combat/dungeon-tracker.js';
import dungeonTrackerStorage from '../combat/dungeon-tracker-storage.js';
import { estimateKeyRunway, selectKeyClears } from '../combat/dungeon-key-runway.js';
import { resolveActionContext } from '../../utils/action-context.js';
import { getAlchemyCatalystRate, getAlchemyCoinCost } from '../../utils/alchemy-costs.js';
import { calculateDrinkRemainingSeconds } from '../../utils/drink-calculator.js';
import { parseArtisanBonus } from '../../utils/tea-parser.js';
import { getDrinkEffectConcentration, getSkillingTalismanEffects } from '../../utils/talisman-effects.js';

const COIN_HRID = '/items/coin';

/**
 * How many of one item a single run of an action uses, or null when the run does not use it.
 * Mirrors the inputs `calculateMaterialLimit` checks, so the two always agree.
 * @param {Object} actionDetails
 * @param {Object} actionObj - Queued action (alchemy reads its item hashes)
 * @param {number} artisanBonus - Artisan material reduction (0-1)
 * @param {string} itemHrid
 * @param {number} level - Enhancement level of the item being asked about
 * @param {number} [conservation=0] - Conservation chance to keep a catalyst
 * @returns {{perRun: number, approximate: boolean}|null}
 */
export function getPerRunUse(actionDetails, actionObj, artisanBonus, itemHrid, level, conservation = 0) {
    if (actionDetails.type === '/action_types/alchemy' && actionObj.primaryItemHash) {
        const primary = actionTimeDisplay.parseItemHash(actionObj.primaryItemHash);
        const primaryDetails = dataManager.getItemDetails(primary.itemHrid);

        if (primary.itemHrid === itemHrid && (primary.level || 0) === level) {
            return { perRun: primaryDetails?.alchemyDetail?.bulkMultiplier || 1, approximate: false };
        }
        if (itemHrid === COIN_HRID) {
            const coinCost = getAlchemyCoinCost(actionDetails, primaryDetails);
            return coinCost > 0 ? { perRun: coinCost, approximate: false } : null;
        }
        if (actionObj.secondaryItemHash) {
            const catalyst = actionTimeDisplay.parseItemHash(actionObj.secondaryItemHash);
            if (catalyst.itemHrid === itemHrid) {
                const perRun = getAlchemyCatalystRate(actionDetails, primaryDetails) * (1 - conservation);
                return { perRun, approximate: true };
            }
        }
        return null;
    }

    // Ordinary recipe items are always base items
    if (level !== 0) return null;

    const input = (actionDetails.inputItems || []).find((candidate) => candidate.itemHrid === itemHrid);
    if (input) return { perRun: input.count * (1 - artisanBonus), approximate: false };
    if (actionDetails.upgradeItemHrid === itemHrid) return { perRun: 1, approximate: false };
    if (itemHrid === COIN_HRID && actionDetails.coinCost > 0) {
        return { perRun: actionDetails.coinCost, approximate: false };
    }
    return null;
}

function getArtisanBonus(context, actionTypeHrid) {
    const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};
    const concentration = getDrinkEffectConcentration(actionTypeHrid, context, itemDetailMap);
    return parseArtisanBonus(context.drinks, itemDetailMap, concentration);
}

function countHeld(lookup, itemHrid, level) {
    return level > 0 ? lookup.byEnhancedKey[`${itemHrid}::${level}`] || 0 : lookup.byHrid[itemHrid] || 0;
}

/**
 * Walk the running action and the queue in order and report what happens to one item.
 * @param {string} itemHrid
 * @param {number} [level=0] - Enhancement level of the item shown in the tooltip
 * @returns {{kind: 'depletes', seconds: number, approximate: boolean}
 *   | {kind: 'afterQueue', used: number, left: number|null, approximate: boolean}
 *   | null} null when the queue does not use the item or its outcome cannot be predicted
 */
export function getQueueUse(itemHrid, level = 0) {
    const actions = dataManager.getCurrentActions();
    if (!actions || actions.length === 0) return null;

    // Most hovered items aren't ingredients. Artisan changes quantities only, so a zero-bonus
    // recipe check can rule them out before building inventory or simulating the queue. Leave
    // alchemy's item hashes to the ordered walk, where unreachable actions are never parsed.
    const mayUseItem = actions.some((action) => {
        const details = dataManager.getActionDetails(action.actionHrid);
        return (
            details && (details.type === '/action_types/alchemy' || getPerRunUse(details, action, 0, itemHrid, level))
        );
    });
    if (!mayUseItem) return null;

    let lookup = actionTimeDisplay.buildInventoryLookup(dataManager.getInventory());
    const held = countHeld(lookup, itemHrid, level);
    if (held <= 0) return null;

    const unknownBalance = new Set();
    const possibleExtra = new Set();
    let balance = held;
    let used = 0;
    let elapsed = 0;
    let approximate = false;
    let randomlyProduced = false;
    let lastUse = null;

    for (let i = 0; i < actions.length; i++) {
        const actionObj = actions[i];
        const actionDetails = dataManager.getActionDetails(actionObj.actionHrid);
        if (!actionDetails) return null;

        // An infinite run never ends, so nothing behind it runs
        if (isInfiniteCombat(actionObj, actionDetails)) break;
        if (classifyUncertainty(actionObj, actionDetails)) return null;

        const resolved = resolveProjectionActionContext(actionObj, actionDetails, i);
        if (resolved.unresolvable) return null;

        const timing = actionTimeDisplay.calculateSingleQueueActionTime(
            actionObj,
            actionDetails,
            lookup,
            resolved.context
        );
        if (!isTrustworthyTimingResult(timing, actionObj)) return null;
        if (timing.isTrulyInfinite) break;

        const footprint = getSegmentInventoryFootprint(actionDetails, actionObj);
        for (const hrid of footprint.consumed) {
            if (unknownBalance.has(hrid)) return null;
        }

        const limitingHrid = getLimitHrid(timing.limitType);
        if (limitingHrid && possibleExtra.has(limitingHrid)) return null;

        const context = resolved.context ?? resolveActionContext(actionDetails.type);
        const { conservation } = getSkillingTalismanEffects(actionDetails.type, context);
        const artisanBonus = getArtisanBonus(context, actionDetails.type);
        const use = getPerRunUse(actionDetails, actionObj, artisanBonus, itemHrid, level, conservation);
        if (use) {
            approximate = approximate || use.approximate;

            if (limitingHrid === itemHrid) {
                return { kind: 'depletes', seconds: elapsed + timing.totalTime, approximate };
            }
            const amount = use.perRun * timing.count;
            used += amount;
            balance -= amount;
            lastUse = { perRun: use.perRun, finishesAt: elapsed + timing.totalTime };
        }

        for (const output of actionDetails.outputItems || []) {
            if (output.itemHrid === itemHrid && level === 0) balance += output.count * timing.count;
        }
        if (footprint.stochasticProduced.has(itemHrid)) randomlyProduced = true;

        const projected = projectOrdinaryDeterministicInventory(actionDetails, timing, lookup, context);
        if (projected.supported) {
            lookup = projected.inventoryLookup;
            for (const hrid of footprint.stochasticProduced) possibleExtra.add(hrid);
        } else {
            for (const hrid of footprint.consumed) unknownBalance.add(hrid);
            for (const hrid of footprint.deterministicProduced) unknownBalance.add(hrid);
            for (const hrid of footprint.stochasticProduced) unknownBalance.add(hrid);
        }

        elapsed += timing.totalTime;
    }

    if (!lastUse) return null;

    // A queue sized to the stock (or one that leaves less than a run) uses the item up, so say when
    if (!randomlyProduced && balance < lastUse.perRun) {
        return { kind: 'depletes', seconds: lastUse.finishesAt, approximate };
    }
    return {
        kind: 'afterQueue',
        used,
        left: randomlyProduced ? null : Math.max(0, balance),
        approximate,
    };
}

function getStock(itemHrid) {
    return actionTimeDisplay.buildInventoryLookup(dataManager.getInventory()).byHrid[itemHrid] || 0;
}

/**
 * Slotted skilling drinks of every skill that has a running or queued action. Combat drinks are
 * covered by getCombatUse.
 * @param {string} itemHrid
 * @returns {Array<{actionTypeHrid: string, seconds: number, stock: number}>}
 */
export function getDrinkUse(itemHrid) {
    const actions = dataManager.getCurrentActions() || [];
    const actionTypes = new Set();
    for (const actionObj of actions) {
        if (actionObj.actionHrid?.includes('/combat/')) continue;
        const type = dataManager.getActionDetails(actionObj.actionHrid)?.type;
        if (type) actionTypes.add(type);
    }

    let stock;
    const results = [];
    for (const actionTypeHrid of actionTypes) {
        const drink = calculateDrinkRemainingSeconds(actionTypeHrid).find((entry) => entry.itemHrid === itemHrid);
        if (drink && drink.totalSeconds > 0) {
            stock ??= getStock(itemHrid);
            results.push({ actionTypeHrid, seconds: drink.totalSeconds, stock });
        }
    }
    return results;
}

/**
 * How long combat food or a combat drink lasts at the use rate Combat Stats has measured. Only while
 * combat is the running action, and only once Combat Stats has a use rate for the item.
 * @param {string} itemHrid
 * @returns {{seconds: number}|null}
 */
export function getCombatUse(itemHrid) {
    const current = (dataManager.getCurrentActions() || [])[0];
    if (!current?.actionHrid?.includes('/combat/')) return null;

    const self = combatStatsDataCollector.getLatestData()?.players?.find((player) => player.isCurrentPlayer);
    const consumable = self?.consumables?.find((entry) => entry.itemHrid === itemHrid);
    if (!consumable || !(consumable.consumptionRate > 0)) return null;

    const stock = getStock(itemHrid);
    return stock > 0 ? { seconds: stock / consumable.consumptionRate } : null;
}

/**
 * How long a dungeon entry key lasts at the recent clear pace, while that dungeon is being run.
 * Uses the Dungeon Tracker's own figures, so it matches the key estimate in its header: the keys you
 * hold now, and the recent clears of this dungeon by the current team (at least 3 are needed).
 * @param {string} itemHrid
 * @returns {Promise<{seconds: number, sampleSize: number}|null>}
 */
export async function getKeyUse(itemHrid) {
    const run = dungeonTracker.getCurrentRun();
    if (!run?.dungeonHrid) return null;

    const keyHrid = dataManager.getActionDetails(run.dungeonHrid)?.combatZoneInfo?.dungeonInfo?.keyItemHrid;
    if (!keyHrid || keyHrid !== itemHrid) return null;

    const keys = getStock(itemHrid);
    const teamKey = dungeonTrackerStorage.getTeamKey(Object.keys(run.keyCountsMap || {}));
    const clears = selectKeyClears(await dungeonTrackerStorage.getAllRuns(), run.dungeonName, teamKey);

    return estimateKeyRunway(clears, keys);
}

/**
 * Everything the character's current activity does to one item.
 * @param {string} itemHrid
 * @param {number} [level=0]
 * @returns {{queue: Object|null, drinks: Array, combat: Object|null}|null} null when nothing applies
 */
export function getItemConsumption(itemHrid, level = 0) {
    if (!itemHrid || itemHrid === COIN_HRID) return null;

    const queue = getQueueUse(itemHrid, level);
    const drinks = level === 0 ? getDrinkUse(itemHrid) : [];
    const combat = level === 0 ? getCombatUse(itemHrid) : null;

    return queue || drinks.length > 0 || combat ? { queue, drinks, combat } : null;
}
