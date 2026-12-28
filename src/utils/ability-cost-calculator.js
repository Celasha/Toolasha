/**
 * Ability Cost Calculator Utility
 * Calculates the cost to reach a specific ability level
 * Extracted from ability-book-calculator.js for reuse in combat score
 */

import dataManager from '../core/data-manager.js';
import { getItemPrices, getItemPriceOutlierInfo } from './market-data.js';

/**
 * List of starter abilities that give 50 XP per book (others give 500)
 */
const STARTER_ABILITIES = [
    'poke',
    'scratch',
    'smack',
    'quick_shot',
    'water_strike',
    'fireball',
    'entangle',
    'minor_heal',
];

/**
 * Check if an ability is a starter ability (50 XP per book)
 * @param {string} abilityHrid - Ability HRID
 * @returns {boolean} True if starter ability
 */
export function isStarterAbility(abilityHrid) {
    return STARTER_ABILITIES.some((skill) => abilityHrid.includes(skill));
}

/**
 * Calculate the cost to reach a specific ability level from level 0
 * @param {string} abilityHrid - Ability HRID (e.g., '/abilities/fireball')
 * @param {number} targetLevel - Target level to reach
 * @returns {{cost: number, isOutlier: boolean}} Total cost in coins, plus whether the book's
 *   price was substituted by the market-data outlier guard
 */
export function calculateAbilityCost(abilityHrid, targetLevel) {
    const levelXpTable = dataManager.getInitClientData()?.levelExperienceTable;
    if (!levelXpTable) return { cost: 0, isOutlier: false };
    const books = booksForXp(abilityHrid, levelXpTable[targetLevel] || 0) + 1; // initial unlock
    return priceBooks(abilityHrid, books);
}

function booksForXp(abilityHrid, xp) {
    // Books are whole purchases (CSIM-AUD-017).
    return Math.ceil(xp / (isStarterAbility(abilityHrid) ? 50 : 500));
}

function priceBooks(abilityHrid, booksNeeded) {
    const itemHrid = abilityHrid.replace('/abilities/', '/items/');
    const prices = getItemPrices(itemHrid, 0);

    if (!prices) return { cost: 0, isOutlier: false };

    // Match MCS behavior: if one price is positive and other is negative, use positive for both
    let ask = prices.ask;
    let bid = prices.bid;
    let isOutlier = prices.askOutlier;

    if (ask > 0 && bid < 0) {
        bid = ask;
    }
    if (bid > 0 && ask < 0) {
        ask = bid;
        isOutlier = prices.bidOutlier;
    }

    return { cost: booksNeeded * ((ask + bid) / 2), isOutlier };
}

/**
 * Calculate the cost to level up an ability from current level to target level
 * @param {string} abilityHrid - Ability HRID
 * @param {number} currentLevel - Current ability level
 * @param {number} currentXp - Current ability XP
 * @param {number} targetLevel - Target ability level
 * @returns {{cost: number, isOutlier: boolean}} Cost in coins, plus whether the book's price
 *   was substituted by the market-data outlier guard
 */
export function calculateAbilityLevelUpCost(abilityHrid, currentLevel, currentXp, targetLevel) {
    const levelXpTable = dataManager.getInitClientData()?.levelExperienceTable;
    if (!levelXpTable) return { cost: 0, isOutlier: false };
    const remainingXp = (levelXpTable[targetLevel] || 0) - currentXp;
    const books = Math.max(0, booksForXp(abilityHrid, remainingXp)) + (currentLevel === 0 ? 1 : 0);
    return priceBooks(abilityHrid, books);
}

/**
 * Calculate the cost to reach a specific ability level from level 0, reading real per-item
 * `abilityBookDetail.experienceGain` instead of a hardcoded starter/non-starter split, and
 * pricing the book with pure Ask (TLA-041 / F-11). Never falls back to 0 silently — a missing
 * `experienceGain` or Ask price marks the result incomplete.
 * @param {string} abilityHrid - Ability HRID
 * @param {number} targetLevel - Target level to reach
 * @returns {{cost: number|null, complete: boolean, isOutlier: boolean}}
 */
export function calculateAbilityBookCostDataDriven(abilityHrid, targetLevel) {
    const gameData = dataManager.getInitClientData();
    const levelXpTable = gameData?.levelExperienceTable;
    if (!levelXpTable) return { cost: null, complete: false, isOutlier: false };

    const itemHrid = abilityHrid.replace('/abilities/', '/items/');
    const xpPerBook = gameData.itemDetailMap?.[itemHrid]?.abilityBookDetail?.experienceGain;
    if (!(xpPerBook > 0)) return { cost: null, complete: false, isOutlier: false };

    const targetXp = levelXpTable[targetLevel] || 0;
    const booksNeeded = Math.ceil(targetXp / xpPerBook) + 1; // +1 = initial learn book

    const askInfo = getItemPriceOutlierInfo(itemHrid, { mode: 'ask' });
    const ask = askInfo.value;
    if (!(ask > 0)) return { cost: null, complete: false, isOutlier: false };

    return { cost: booksNeeded * ask, complete: true, isOutlier: askInfo.isOutlier };
}
