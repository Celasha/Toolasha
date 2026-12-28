/**
 * Production Profit Calculator
 *
 * Calculates comprehensive profit/hour for production actions (Brewing, Cooking, Crafting, Tailoring, Cheesesmithing)
 * Reuses existing profit calculator from tooltip system.
 */

import dataManager from '../../core/data-manager.js';
import profitCalculator from '../market/profit-calculator.js';
import { PRODUCTION_TYPES } from '../../utils/profit-constants.js';

/**
 * Calculate comprehensive profit for a production action
 * @param {string} actionHrid - Action HRID (e.g., "/actions/brewing/efficiency_tea")
 * @returns {Promise<Object|null>} Profit data or null if not applicable
 */
export async function calculateProductionProfit(actionHrid) {
    const gameData = dataManager.getInitClientData();
    const actionDetail = gameData.actionDetailMap[actionHrid];

    if (!actionDetail) {
        return null;
    }

    // Only process production actions with outputs
    if (!PRODUCTION_TYPES.includes(actionDetail.type)) {
        return null;
    }

    if (!actionDetail.outputItems || actionDetail.outputItems.length === 0) {
        return null; // No output - nothing to calculate
    }

    return profitCalculator.calculateProfit(actionDetail.outputItems[0].itemHrid);
}
