/**
 * Formatting Utilities
 * Pure functions for formatting numbers and time
 */

import config from '../core/config.js';
import i18n from '../core/i18n.js';
import { getNumberLocale, getSeparators } from './number-parser.js';

// Construct one formatter per precision instead of one per item or table cell.
const numberFormats = new Map();
let numberLocale;

/**
 * Put the browser's decimal separator into a plain number string.
 * @param {string} text - e.g. the output of toFixed()
 * @returns {string} "1.5" → "1,5" in a German browser
 */
export function localizeDecimal(text) {
    return String(text).replace('.', getSeparators().decimal);
}

/**
 * toFixed() for display: the browser's decimal separator, no thousands separators.
 * Not for values that are parsed, stored, or used in CSS.
 * @param {number} num
 * @param {number} digits
 * @returns {string}
 */
export function formatFixed(num, digits) {
    return localizeDecimal(num.toFixed(digits));
}

/**
 * Check if number abbreviation (K/M/B) is enabled based on user settings.
 * Returns true for both 'compact' and 'threshold' modes, false for 'full'.
 * Also handles legacy boolean values from old settings.
 * @returns {boolean}
 */
export function isAbbreviationEnabled() {
    const mode = config.getSettingValue('formatting_useKMBFormat', 'compact');
    if (mode === false || mode === 'full') return false;
    return true;
}

/**
 * Format numbers with thousand separators
 * @param {number} num - The number to format
 * @param {number} digits - Number of decimal places (default: 0 for whole numbers)
 * @returns {string} Formatted number (e.g., "1,500", "1,500,000")
 *
 * @example
 * numberFormatter(1500) // "1,500"
 * numberFormatter(1500000) // "1,500,000"
 * numberFormatter(1500.5, 1) // "1,500.5"
 */
export function numberFormatter(num, digits = 0) {
    if (num === null || num === undefined) {
        return null;
    }

    // Round to specified decimal places
    const rounded = digits > 0 ? num.toFixed(digits) : Math.round(num);

    // Format with thousand separators
    return formatWithSeparator(rounded);
}

/**
 * Convert seconds to human-readable time format
 * @param {number} sec - Seconds to convert
 * @returns {string} Formatted time (e.g., "1h 23m 45s" or "3 years 5 months 3 days")
 *
 * @example
 * timeReadable(3661) // "1h 01m 01s"
 * timeReadable(90000) // "1 day"
 * timeReadable(31536000) // "1 year"
 * timeReadable(100000000) // "3 years 2 months 3 days"
 */
export function timeReadable(sec) {
    // For times >= 1 year, show in years/months/days
    if (sec >= 31536000) {
        // 365 days
        const years = Math.floor(sec / 31536000);
        const remainingAfterYears = sec - years * 31536000;
        const months = Math.floor(remainingAfterYears / 2592000); // 30 days
        const remainingAfterMonths = remainingAfterYears - months * 2592000;
        const days = Math.floor(remainingAfterMonths / 86400);

        const parts = [];
        if (years > 0) parts.push(i18n.t('timeUnits.years', { n: years }));
        if (months > 0) parts.push(i18n.t('timeUnits.months', { n: months }));
        if (days > 0) parts.push(i18n.t('timeUnits.days', { n: days }));

        return parts.join(i18n.t('timeUnits.separator'));
    }

    // For times >= 1 day, show in days/hours/minutes
    if (sec >= 86400) {
        const days = Math.floor(sec / 86400);
        const remainingAfterDays = sec - days * 86400;
        const hours = Math.floor(remainingAfterDays / 3600);
        const remainingAfterHours = remainingAfterDays - hours * 3600;
        const minutes = Math.floor(remainingAfterHours / 60);

        const parts = [];
        if (days > 0) parts.push(i18n.t('timeUnits.days', { n: days }));
        if (hours > 0) parts.push(i18n.t('timeUnits.hoursShort', { n: hours }));
        if (minutes > 0) parts.push(i18n.t('timeUnits.minutesShort', { n: minutes }));

        return parts.join(i18n.t('timeUnits.separator'));
    }

    // For times < 1 day, show as HH:MM:SS
    const d = new Date(Math.round(sec * 1000));
    function pad(i) {
        return ('0' + i).slice(-2);
    }

    const hours = d.getUTCHours();
    const minutes = d.getUTCMinutes();
    const seconds = d.getUTCSeconds();

    // For times < 1 minute, just show seconds
    if (hours === 0 && minutes === 0) {
        return i18n.t('timeUnits.secondsShort', { n: seconds });
    }

    return i18n.t('timeUnits.hms', { h: hours, m: pad(minutes), s: pad(seconds) });
}

/**
 * Compact variant of timeReadable: always at most 2 abbreviated units, no seconds precision past
 * a minute. Intended for table/column contexts (e.g. a "Payback" column) where timeReadable's
 * full "3 years 2 months 3 days" wording is too long to keep a column narrow.
 * @param {number} sec - Seconds to convert
 * @returns {string} Formatted time (e.g., "1h 05m", "3d 4h", "2y 1mo")
 *
 * @example
 * timeReadableCompact(45) // "45s"
 * timeReadableCompact(3661) // "1h 01m"
 * timeReadableCompact(90000) // "1d 1h"
 * timeReadableCompact(31536000) // "1y"
 * timeReadableCompact(100000000) // "3y 2mo"
 */
export function timeReadableCompact(sec) {
    if (sec >= 31536000) {
        const years = Math.floor(sec / 31536000);
        const months = Math.floor((sec - years * 31536000) / 2592000);
        return months > 0 ? `${years}y ${months}mo` : `${years}y`;
    }

    if (sec >= 86400) {
        const days = Math.floor(sec / 86400);
        const hours = Math.floor((sec - days * 86400) / 3600);
        return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }

    if (sec >= 3600) {
        const hours = Math.floor(sec / 3600);
        const minutes = Math.floor((sec - hours * 3600) / 60);
        return minutes > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${hours}h`;
    }

    if (sec >= 60) {
        return `${Math.floor(sec / 60)}m`;
    }

    return `${Math.round(sec)}s`;
}

/**
 * Format a number with thousand separators based on locale
 * @param {number} num - The number to format
 * @param {number} [decimals] - Fixed number of decimal places (omit for locale default, integers)
 * @returns {string} Formatted number with separators
 *
 * @example
 * formatWithSeparator(1000000) // "1,000,000" (US locale)
 * formatWithSeparator(1234.5, 3) // "1,234.500" (US locale)
 */
export function formatWithSeparator(num, decimals) {
    const locale = getNumberLocale();
    if (locale !== numberLocale) {
        numberFormats.clear();
        numberLocale = locale;
    }
    let formatter = numberFormats.get(decimals);
    if (!formatter) {
        const options =
            decimals !== undefined ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : undefined;
        formatter = new Intl.NumberFormat(locale, options);
        numberFormats.set(decimals, formatter);
    }
    return formatter.format(num);
}

/**
 * Format large numbers in K/M/B notation
 * @param {number} num - The number to format
 * @param {number} decimals - Number of decimal places (default: 1)
 * @returns {string} Formatted number (e.g., "1.5K", "2.3M", "1.2B")
 *
 * @example
 * formatKMB(1500) // "1.5K"
 * formatKMB(2300000) // "2.3M"
 * formatKMB(1234567890) // "1.2B"
 */
export function formatKMB(num, decimals = 1) {
    if (num === null || num === undefined) {
        return null;
    }

    const absNum = Math.abs(num);
    const sign = num < 0 ? '-' : '';

    if (absNum >= 1e9) {
        return sign + formatFixed(absNum / 1e9, decimals) + 'B';
    } else if (absNum >= 1e6) {
        return sign + formatFixed(absNum / 1e6, decimals) + 'M';
    } else if (absNum >= 1e3) {
        return sign + formatFixed(absNum / 1e3, decimals) + 'K';
    } else {
        return sign + absNum.toFixed(0);
    }
}

/**
 * Format an item count: one decimal below 1,000 (fractional counts matter), compact K/M/B above.
 * @param {number} count
 * @returns {string} e.g. "8.9", "159.7K"
 */
export function formatItemCount(count) {
    if (count === null || count === undefined) {
        return null;
    }
    return Math.abs(count) >= 1000 ? formatKMB(count) : formatFixed(count, 1);
}

/**
 * Format large numbers in K/M/B notation with 3 significant digits
 * @param {number} num - The number to format
 * @returns {string} Formatted number (e.g., "999", "1.25K", "82.1K", "825K", "1.25M")
 *
 * Handles rounding edge cases properly:
 * - 9999 rounds to "10.0K" (not "10.00K")
 * - 99999 rounds to "100K" (not "100.0K")
 * - 999999 promotes to "1.00M" (not "1000K")
 *
 * @example
 * formatKMB3Digits(999) // "999"
 * formatKMB3Digits(1250) // "1.25K"
 * formatKMB3Digits(8210) // "8.21K"
 * formatKMB3Digits(9999) // "10.0K"
 * formatKMB3Digits(82100) // "82.1K"
 * formatKMB3Digits(99999) // "100K"
 * formatKMB3Digits(825000) // "825K"
 * formatKMB3Digits(999999) // "1.00M"
 * formatKMB3Digits(1250000) // "1.25M"
 * formatKMB3Digits(82300000) // "82.3M"
 */
export function formatKMB3Digits(num) {
    if (num === null || num === undefined) {
        return null;
    }

    const absNum = Math.abs(num);
    const sign = num < 0 ? '-' : '';

    if (absNum >= 1e9) {
        const value = absNum / 1e9;
        // Round to 2 decimals first to check actual display value
        const rounded = parseFloat(value.toFixed(2));
        let decimals = 2;
        if (rounded >= 100) decimals = 0;
        else if (rounded >= 10) decimals = 1;
        return sign + formatFixed(value, decimals) + 'B';
    } else if (absNum >= 1e6) {
        const value = absNum / 1e6;
        const rounded = parseFloat(value.toFixed(2));
        if (rounded >= 1000) {
            // Promote to B (e.g., 999999999 -> 1.00B not 1000M)
            return sign + formatFixed(value / 1000, 2) + 'B';
        }
        let decimals = 2;
        if (rounded >= 100) decimals = 0;
        else if (rounded >= 10) decimals = 1;
        return sign + formatFixed(value, decimals) + 'M';
    } else if (absNum >= 1e3) {
        const value = absNum / 1e3;
        const rounded = parseFloat(value.toFixed(2));
        if (rounded >= 1000) {
            // Promote to M (e.g., 999999 -> 1.00M not 1000K)
            return sign + formatFixed(value / 1000, 2) + 'M';
        }
        let decimals = 2;
        if (rounded >= 100) decimals = 0;
        else if (rounded >= 10) decimals = 1;
        return sign + formatFixed(value, decimals) + 'K';
    } else {
        return sign + Math.floor(absNum).toString();
    }
}

/**
 * Format numbers using game-style coin notation (4-digit maximum display)
 * @param {number} num - The number to format
 * @returns {string} Formatted number (e.g., "999", "1,000", "10K", "9,999K", "10M")
 *
 * Game formatting rules (4-digit bounded notation):
 * - 0-999: Raw number (no formatting)
 * - 1,000-9,999: Comma format
 * - 10,000-9,999,999: K suffix (10K to 9,999K)
 * - 10,000,000-9,999,999,999: M suffix (10M to 9,999M)
 * - 10,000,000,000-9,999,999,999,999: B suffix (10B to 9,999B)
 * - 10,000,000,000,000+: T suffix (10T+)
 *
 * Key rule: Display never exceeds 4 numeric digits. When a 5th digit is needed,
 * promote to the next unit (K→M→B→T).
 *
 * @example
 * coinFormatter(999) // "999"
 * coinFormatter(1000) // "1,000"
 * coinFormatter(9999) // "9,999"
 * coinFormatter(10000) // "10K"
 * coinFormatter(999999) // "999K"
 * coinFormatter(1000000) // "1,000K"
 * coinFormatter(9999999) // "9,999K"
 * coinFormatter(10000000) // "10M"
 */
export function coinFormatter(num) {
    if (num === null || num === undefined) {
        return null;
    }

    const absNum = Math.abs(num);
    const sign = num < 0 ? '-' : '';

    // 0-999: raw number
    if (absNum < 1000) {
        return sign + Math.floor(absNum).toString();
    }
    // 1,000-9,999: comma format
    if (absNum < 10000) {
        return sign + formatWithSeparator(Math.floor(absNum));
    }
    // 10K-9,999K (10,000 to 9,999,999)
    if (absNum < 10000000) {
        const val = Math.floor(absNum / 1000);
        const formatted = val >= 1000 ? formatWithSeparator(val) : val;
        return sign + formatted + 'K';
    }
    // 10M-9,999M (10,000,000 to 9,999,999,999)
    if (absNum < 10000000000) {
        const val = Math.floor(absNum / 1000000);
        const formatted = val >= 1000 ? formatWithSeparator(val) : val;
        return sign + formatted + 'M';
    }
    // 10B-9,999B (10,000,000,000 to 9,999,999,999,999)
    if (absNum < 10000000000000) {
        const val = Math.floor(absNum / 1000000000);
        const formatted = val >= 1000 ? formatWithSeparator(val) : val;
        return sign + formatted + 'B';
    }
    // 10T+ (10,000,000,000,000+)
    const val = Math.floor(absNum / 1000000000000);
    const formatted = val >= 1000 ? formatWithSeparator(val) : val;
    return sign + formatted + 'T';
}

/**
 * Format milliseconds as relative time
 * @param {number} ageMs - Age in milliseconds
 * @returns {string} Formatted relative time (e.g., "5m", "2h 30m", "3d 12h", "14d")
 *
 * @example
 * formatRelativeTime(30000) // "Just now" (< 1 min)
 * formatRelativeTime(300000) // "5m" (5 minutes)
 * formatRelativeTime(7200000) // "2h 0m" (2 hours)
 * formatRelativeTime(93600000) // "1d 2h" (26 hours)
 * formatRelativeTime(864000000) // "10d" (10 days)
 * formatRelativeTime(2678400000) // "30+ days" (31 days)
 */
export function formatRelativeTime(ageMs) {
    const minutes = Math.floor(ageMs / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    // Edge cases
    if (minutes < 1) return i18n.t('timeUnits.justNow');
    if (days > 30) return i18n.t('timeUnits.moreThan30Days');

    // Format based on age
    if (days > 7) return `${days}d`;
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    return `${minutes}m`;
}

/**
 * Format numbers for networth display with decimal precision
 * Uses 2 decimal places for better readability in detailed breakdowns
 * @param {number} num - The number to format
 * @returns {string} Formatted number (e.g., "1.23K", "45.67M", "89.01B")
 *
 * @example
 * networthFormatter(1234) // "1.23K"
 * networthFormatter(45678) // "45.68K"
 * networthFormatter(1234567) // "1.23M"
 * networthFormatter(89012345) // "89.01M"
 * networthFormatter(1234567890) // "1.23B"
 */
export function networthFormatter(num) {
    if (num === null || num === undefined) {
        return null;
    }

    const absNum = Math.abs(num);
    const sign = num < 0 ? '-' : '';

    // 0-999: raw number (no decimals needed)
    if (absNum < 1000) {
        return sign + Math.floor(absNum).toString();
    }
    // 1,000-999,999: K with 2 decimals
    if (absNum < 1000000) {
        return sign + formatFixed(absNum / 1000, 2) + 'K';
    }
    // 1M-999,999,999: M with 2 decimals
    if (absNum < 1000000000) {
        return sign + formatFixed(absNum / 1000000, 2) + 'M';
    }
    // 1B+: B with 2 decimals
    return sign + formatFixed(absNum / 1000000000, 2) + 'B';
}

/**
 * Format a decimal value as a percentage
 * @param {number} value - The decimal value to format (e.g., 0.05 for 5%)
 * @param {number} decimals - Number of decimal places (default: 1)
 * @returns {string} Formatted percentage (e.g., "5.0%", "12.5%")
 *
 * @example
 * formatPercentage(0.05) // "5.0%"
 * formatPercentage(0.125, 1) // "12.5%"
 * formatPercentage(0.00123, 2) // "0.12%"
 * formatPercentage(0.00123, 3) // "0.123%"
 */
export function formatPercentage(value, decimals = 1) {
    if (value === null || value === undefined) {
        return null;
    }

    const percentage = value * 100;
    const formatted = formatWithSeparator(percentage, decimals);

    return formatted + '%';
}

/**
 * Format currency/coin amounts intelligently based on context
 * @param {number} amount - The amount to format
 * @param {Object} options - Formatting options
 * @param {string} options.style - 'game' (4-digit), 'compact' (K/M/B), 'full' (thousand separators), 'networth' (2 decimals)
 * @param {number} options.decimals - Decimal places for compact style (default: 1)
 * @returns {string} Formatted currency string
 *
 * @example
 * formatCurrency(1500, {style: 'game'}) // "1,500"
 * formatCurrency(1500000, {style: 'game'}) // "1,500K"
 * formatCurrency(1500000, {style: 'compact'}) // "1.5M"
 * formatCurrency(1500000, {style: 'full'}) // "1,500,000"
 * formatCurrency(1234, {style: 'networth'}) // "1.23K"
 */
export function formatCurrency(amount, options = {}) {
    const style = options.style || 'game';
    const decimals = options.decimals !== undefined ? options.decimals : 1;

    switch (style) {
        case 'game':
            return coinFormatter(amount);
        case 'compact':
            return formatKMB(amount, decimals);
        case 'networth':
            return networthFormatter(amount);
        case 'full':
            return formatWithSeparator(amount);
        default:
            return coinFormatter(amount);
    }
}

/**
 * Format numbers in compact notation (K/M/B)
 * Alias for formatKMB for clearer naming
 * @param {number} value - The number to format
 * @param {number} decimals - Number of decimal places (default: 1)
 * @returns {string} Formatted number (e.g., "1.5K", "2.3M", "1.2B")
 *
 * @example
 * formatCompactNumber(1500) // "1.5K"
 * formatCompactNumber(2300000) // "2.3M"
 * formatCompactNumber(1234567890) // "1.2B"
 */
export function formatCompactNumber(value, decimals = 1) {
    return formatKMB(value, decimals);
}

/**
 * Format large numbers with threshold-based abbreviation.
 * Keeps full comma-separated digits until the number exceeds 4 display digits,
 * then abbreviates with the configured precision.
 * @param {number} num - The number to format
 * @param {number} decimals - Number of decimal places (default: user setting)
 * @returns {string} Formatted number (e.g., "9,999" or "10.0K" or "1.25M")
 *
 * @example
 * formatThreshold(9999, 2) // "9,999"
 * formatThreshold(10000, 2) // "10.00K"
 * formatThreshold(1250000, 2) // "1.25M"
 */
export function formatThreshold(num, decimals = 1) {
    if (num === null || num === undefined) {
        return null;
    }

    const absNum = Math.abs(num);
    const sign = num < 0 ? '-' : '';

    if (absNum < 10000) {
        return sign + formatWithSeparator(Math.round(absNum));
    }

    return sign + _abbreviate(absNum, decimals);
}

/**
 * Internal: abbreviate a positive number with K/M/B suffix.
 * @private
 */
function _abbreviate(absNum, decimals) {
    if (absNum >= 1e9) {
        return formatFixed(absNum / 1e9, decimals) + 'B';
    } else if (absNum >= 1e6) {
        return formatFixed(absNum / 1e6, decimals) + 'M';
    } else if (absNum >= 1e3) {
        return formatFixed(absNum / 1e3, decimals) + 'K';
    }
    return absNum.toFixed(0);
}

/**
 * Format large numbers based on user preference
 * Dispatches to full, threshold, or compact format based on settings
 * @param {number} value - The number to format
 * @param {number} [decimals] - Override decimal places (if omitted, uses user setting)
 * @returns {string} Formatted number
 *
 * @example
 * // compact mode, precision 2: formatLargeNumber(1500000) → "1.50M"
 * // threshold mode, precision 2: formatLargeNumber(9999) → "9,999", formatLargeNumber(10000) → "10.00K"
 * // full mode: formatLargeNumber(1500000) → "1,500,000"
 */
export function formatLargeNumber(value, decimals) {
    const mode = config.getSettingValue('formatting_useKMBFormat', 'compact');

    if (mode === 'full' || mode === false) {
        return formatWithSeparator(value);
    }

    const precision = decimals !== undefined ? decimals : Number(config.getSettingValue('formatting_precision', '2'));

    if (mode === 'threshold') {
        return formatThreshold(value, precision);
    }

    return formatKMB(value, precision);
}

/**
 * Format a price the way the game's marketplace does: whole numbers below 100,000, then K / M / B / T with two
 * decimals below 100, one below 1,000 and none above, always rounded down and without trailing zeros.
 * @param {number} num
 * @returns {?string} e.g. 80100 -> "80100", 150500 -> "150.5K", 2800000 -> "2800K"; "Lots!" past 1,000T
 */
export function formatMarketplacePrice(num) {
    if (num === null || num === undefined) {
        return null;
    }

    const EPSILON = 1e-9;
    const absNum = Math.abs(num);
    const sign = num < 0 ? -1 : 1;
    if (absNum < 1e5) return String(sign * Math.floor(absNum + EPSILON));

    let scaled;
    let suffix;
    if (absNum < 1e7) [scaled, suffix] = [absNum / 1e3, 'K'];
    else if (absNum < 1e10) [scaled, suffix] = [absNum / 1e6, 'M'];
    else if (absNum < 1e13) [scaled, suffix] = [absNum / 1e9, 'B'];
    else if (absNum <= 1e15) [scaled, suffix] = [absNum / 1e12, 'T'];
    else return 'Lots!';

    const decimals = scaled < 100 ? 2 : scaled < 1000 ? 1 : 0;
    const factor = Math.pow(10, decimals);
    return String((sign * Math.floor((scaled + EPSILON) * factor)) / factor) + suffix;
}

// Reuse the formatter across a synchronous list render. Release it afterwards so a
// system timezone change is visible on the next refresh, even in long-running tabs.
let clockFormat;
function getLocalClock(use24h, includeSeconds) {
    const locale = i18n.getLocale();
    if (
        !clockFormat ||
        clockFormat.locale !== locale ||
        clockFormat.use24h !== use24h ||
        clockFormat.seconds !== includeSeconds
    ) {
        const options = { hour: 'numeric', minute: '2-digit', hour12: !use24h };
        if (includeSeconds) options.second = '2-digit';
        if (!clockFormat)
            queueMicrotask(() => {
                clockFormat = null;
            });
        const formatter = new Intl.DateTimeFormat(locale, options);
        clockFormat = {
            locale,
            use24h,
            seconds: includeSeconds,
            format: (date) =>
                Number.isFinite(date.getTime()) ? formatter.format(date).trim() : date.toLocaleString(locale),
        };
    }
    return clockFormat.format;
}

function shortDate(date, dateFormat) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return dateFormat === 'DD-MM' ? `${day}-${month}` : `${month}-${day}`;
}

/**
 * Snapshot the default date and clock preferences once for a synchronous list render.
 * @returns {(date: Date) => string} Equivalent to formatDateTime(date) with default options.
 */
export function createDateTimeFormatter() {
    const dateFormat = config.getSettingValue('market_listingDateFormat', 'MM-DD');
    const clock = getLocalClock(config.getSettingValue('market_listingTimeFormat', '24hour') === '24hour', true);
    return (date) => `${shortDate(date, dateFormat)} ${clock(date)}`;
}

/**
 * Format a Date using the user's date/time format settings.
 * @param {Date} date - The date to format
 * @param {Object} [options]
 * @param {boolean} [options.includeDate=true] - Include the date portion (MM-DD or DD-MM)
 * @param {boolean} [options.includeTime=true] - Include the time portion
 * @param {boolean} [options.includeSeconds=true] - Include seconds in time
 * @returns {string}
 */
export function formatDateTime(date, options = {}) {
    const { includeDate = true, includeTime = true, includeSeconds = true, includeYear = false } = options;
    const use24h = config.getSettingValue('market_listingTimeFormat', '24hour') === '24hour';
    const dateFormat = config.getSettingValue('market_listingDateFormat', 'MM-DD');

    const parts = [];

    if (includeDate) {
        let datePart = shortDate(date, dateFormat);
        if (includeYear) datePart += `-${String(date.getFullYear()).slice(-2)}`;
        parts.push(datePart);
    }

    if (includeTime) parts.push(getLocalClock(use24h, includeSeconds)(date));

    return parts.join(' ');
}

/**
 * True if two timestamps fall on the same local calendar day.
 * @param {number} a - Epoch ms
 * @param {number} b - Epoch ms
 * @returns {boolean}
 */
export function isSameLocalDay(a, b) {
    const dateA = new Date(a);
    const dateB = new Date(b);
    return (
        dateA.getFullYear() === dateB.getFullYear() &&
        dateA.getMonth() === dateB.getMonth() &&
        dateA.getDate() === dateB.getDate()
    );
}

/**
 * Format a timestamp for Character Activity Status on Character Select, where there is no
 * active character and therefore no per-character `config` settings context - callers must pass
 * the account-level preference mirror explicitly rather than relying on `config.getSettingValue`
 * silently returning schema defaults. Same-day shows time only; a different day shows a short
 * date + time. Seconds are never shown here.
 * @param {number} timestamp - Epoch ms to format
 * @param {{dateFormat?: string, timeFormat?: string}} prefs - `dateFormat`: 'MM-DD'|'DD-MM'; `timeFormat`: '12hour'|'24hour'
 * @param {number} [now] - Epoch ms to compare against (defaults to `Date.now()`)
 * @returns {string}
 */
export function formatActivityStatusTime(timestamp, prefs = {}, now = Date.now()) {
    const { dateFormat = 'MM-DD', timeFormat = '24hour' } = prefs;
    const date = new Date(timestamp);
    const use24h = timeFormat === '24hour';

    const timePart = getLocalClock(use24h, false)(date);

    if (isSameLocalDay(timestamp, now)) {
        return timePart;
    }

    const datePart = shortDate(date, dateFormat);

    return `${datePart} ${timePart}`;
}
