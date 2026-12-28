import config from '../../../core/config.js';
import { coinFormatter, localizeDecimal } from '../../../utils/formatters.js';

/**
 * @param {number|null} value
 * @returns {string} Rounded and localized amount or an unavailable marker.
 */
export function formatMoney(value) {
    if (value === null || value === undefined) return '—';
    return coinFormatter(Math.round(value));
}

/**
 * @param {number|null} value
 * @returns {string} Amount with an explicit plus sign for rounded positive values.
 */
export function formatSignedMoney(value) {
    return (Math.round(value) > 0 ? '+' : '') + formatMoney(value);
}

/**
 * @param {number|null} percent
 * @returns {string} Signed localized percentage with negative zero normalized.
 */
export function formatPercent(percent) {
    if (percent === null || percent === undefined) return '—';
    let rounded = percent.toFixed(1);
    if (rounded === '-0.0') rounded = '0.0';
    const sign = parseFloat(rounded) > 0 ? '+' : '';
    return `${sign}${localizeDecimal(rounded)}%`;
}

/**
 * @param {number|null} percent
 * @returns {string} Optional parenthesized suffix for an absolute amount.
 */
export function formatLuckPercent(percent) {
    return percent == null ? '' : ` (${formatPercent(percent)})`;
}

/**
 * @param {number|null} value
 * @returns {string} Configured profit, loss or neutral color.
 */
export function luckColor(value) {
    if (value > 0) return config.COLOR_PROFIT;
    if (value < 0) return config.COLOR_LOSS;
    return config.COLOR_TEXT_SECONDARY || '#888888';
}
