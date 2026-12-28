/**
 * Pricing Helper Utility
 * Shared logic for selecting market prices based on pricing mode settings
 */

import { resolvePricingSide } from './token-valuation.js';

/**
 * Select appropriate price from market data based on pricing mode settings
 * @param {Object} priceData - Market price data with bid/ask properties
 * @param {string} modeSetting - Config setting key for pricing mode (default: 'profitCalc_pricingMode')
 * @param {string} respectSetting - Config setting key for respect pricing mode flag (default: 'expectedValue_respectPricingMode')
 * @returns {number} Selected price (bid or ask)
 */
export function selectPrice(
    priceData,
    modeSetting = 'profitCalc_pricingMode',
    respectSetting = 'expectedValue_respectPricingMode'
) {
    if (!priceData) return 0;

    return priceData[resolvePricingSide(modeSetting, respectSetting)] || 0;
}
