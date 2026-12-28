/**
 * Toolasha Utils Library
 * All utility modules
 * Version: 3.43.0
 * License: CC-BY-NC-SA-4.0
 */

(function (config, i18n, dataManager, loadoutState, marketAPI, marketValuesAPI, storage, domObserver) {
    'use strict';

    /**
     * Number Parser Utility
     * Shared utilities for parsing numeric values from text, including item counts
     */


    const separatorCache = new Map();
    let localeOverride;

    /**
     * The locale numbers are shown and read in: the browser's default, as in the game. This is not the
     * language of Toolasha's words, which follows the game's language setting.
     * @returns {string|undefined}
     */
    function getNumberLocale() {
        return localeOverride;
    }

    /**
     * @param {string} [locale] - Omit for the browser's default, which is what the game formats with
     * @returns {{group: string, decimal: string}}
     */
    function getSeparators(locale = localeOverride) {
        let separators = separatorCache.get(locale);
        if (!separators) {
            const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
            separators = {
                group: parts.find((part) => part.type === 'group')?.value ?? '',
                decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
            };
            separatorCache.set(locale, separators);
        }
        return separators;
    }

    /**
     * Formatting Utilities
     * Pure functions for formatting numbers and time
     */


    // Construct one formatter per precision instead of one per item or table cell.
    const numberFormats = new Map();

    /**
     * Put the browser's decimal separator into a plain number string.
     * @param {string} text - e.g. the output of toFixed()
     * @returns {string} "1.5" → "1,5" in a German browser
     */
    function localizeDecimal(text) {
        return String(text).replace('.', getSeparators().decimal);
    }

    /**
     * toFixed() for display: the browser's decimal separator, no thousands separators.
     * Not for values that are parsed, stored, or used in CSS.
     * @param {number} num
     * @param {number} digits
     * @returns {string}
     */
    function formatFixed(num, digits) {
        return localizeDecimal(num.toFixed(digits));
    }

    /**
     * Check if number abbreviation (K/M/B) is enabled based on user settings.
     * Returns true for both 'compact' and 'threshold' modes, false for 'full'.
     * Also handles legacy boolean values from old settings.
     * @returns {boolean}
     */
    function isAbbreviationEnabled() {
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
    function numberFormatter(num, digits = 0) {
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
    function timeReadable(sec) {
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
    function timeReadableCompact(sec) {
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
    function formatWithSeparator(num, decimals) {
        const locale = getNumberLocale();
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
    function formatKMB(num, decimals = 1) {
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
    function formatItemCount(count) {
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
    function formatKMB3Digits(num) {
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
    function coinFormatter(num) {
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
    function formatRelativeTime(ageMs) {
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
    function networthFormatter(num) {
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
    function formatPercentage(value, decimals = 1) {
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
    function formatCurrency(amount, options = {}) {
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
    function formatCompactNumber(value, decimals = 1) {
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
    function formatThreshold(num, decimals = 1) {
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
    function formatLargeNumber(value, decimals) {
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
    function formatMarketplacePrice(num) {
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
    function createDateTimeFormatter() {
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
    function formatDateTime(date, options = {}) {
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
    function isSameLocalDay(a, b) {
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
    function formatActivityStatusTime(timestamp, prefs = {}, now = Date.now()) {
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

    var formatters = /*#__PURE__*/Object.freeze({
        __proto__: null,
        coinFormatter: coinFormatter,
        createDateTimeFormatter: createDateTimeFormatter,
        formatActivityStatusTime: formatActivityStatusTime,
        formatCompactNumber: formatCompactNumber,
        formatCurrency: formatCurrency,
        formatDateTime: formatDateTime,
        formatFixed: formatFixed,
        formatItemCount: formatItemCount,
        formatKMB: formatKMB,
        formatKMB3Digits: formatKMB3Digits,
        formatLargeNumber: formatLargeNumber,
        formatMarketplacePrice: formatMarketplacePrice,
        formatPercentage: formatPercentage,
        formatRelativeTime: formatRelativeTime,
        formatThreshold: formatThreshold,
        formatWithSeparator: formatWithSeparator,
        isAbbreviationEnabled: isAbbreviationEnabled,
        isSameLocalDay: isSameLocalDay,
        localizeDecimal: localizeDecimal,
        networthFormatter: networthFormatter,
        numberFormatter: numberFormatter,
        timeReadable: timeReadable,
        timeReadableCompact: timeReadableCompact
    });

    /**
     * Action context resolver
     *
     * Returns the equipment and active drinks to use when predicting an action's
     * outcome (XP, time, profit, materials). When automatic saved-loadout use is
     * enabled and a saved loadout matches the action type, the canonical Core
     * loadout state is resolved against current ownership at read time.
     *
     * Resolution priority (handled inside loadoutState.findSnapshotForActionType):
     *   1. Skill-specific default loadout
     *   2. All-skills default loadout
     *   3. Skill-specific non-default
     *   4. All-skills non-default
     *   5. Fall back to currently-equipped gear / current drinks
     *
     * Intentional empty state is preserved: a matching skill-specific saved loadout with no
     * equipment or no drinks resolves to an empty Map/array rather than falling through to the
     * character's currently equipped setup. An All Skills loadout (actionTypeHrid === '') is the one
     * exception for drinks: the game never lets that loadout type carry drink slots at all, so its
     * always-blank drinks are a structural void, not a player choice, and fall back to the
     * character's current drinks for that action type instead.
     *
     * resolveCurrentActionContext() is the separate live-state counterpart: it always ignores
     * saved-loadout prediction and returns the character's actual current setup, for surfaces (like
     * the Current Action Bar) that describe what is actually running now rather than a prediction.
     */


    /**
     * Resolve the character's proven current live setup, ignoring saved-loadout prediction settings.
     * Equipment and drinks are returned as one atomic context so callers cannot accidentally mix
     * current equipment with saved-loadout consumables (or vice versa). Used by live-state surfaces
     * (e.g. the Current Action Bar) that describe the action actually running now, as opposed to
     * predictive action cards/future queue entries which use resolveActionContext().
     * @param {string} actionTypeHrid - e.g. "/action_types/cooking"
     * @returns {{equipment: Map, drinks: Array, source: string, loadoutSelection: null}}
     */
    function resolveCurrentActionContext(actionTypeHrid) {
        const rawDrinks = dataManager.getActionDrinkSlots(actionTypeHrid);
        const inventory = dataManager.getInventory();
        const drinks = (rawDrinks || []).filter(
            (drink) => drink?.itemHrid && inventory?.some((item) => item.itemHrid === drink.itemHrid && item.count !== 0)
        );

        return {
            equipment: dataManager.getEquipment(),
            drinks,
            source: 'current',
            loadoutSelection: null,
        };
    }

    /**
     * @param {string} actionTypeHrid - e.g. "/action_types/cooking"
     * @returns {{equipment: Map, drinks: Array, source: string, loadoutSelection: Object|null}}
     */
    function resolveActionContext(actionTypeHrid) {
        const selection = config.getSetting('loadoutSnapshot')
            ? loadoutState.findCalculationSelectionForActionType(actionTypeHrid)
            : { status: 'disabled', snapshot: null };
        const snapshot = selection.status === 'usable' ? selection.snapshot : null;

        // A matching-but-unavailable saved loadout is not equivalent to "no loadout" semantically.
        // We fail closed to the character's proven current setup rather than inventing how the MWI
        // server would execute missing loadout items. The returned selection metadata lets UIs make
        // that fallback visible instead of silently claiming the saved loadout was used.
        let drinks;
        if (snapshot && snapshot.drinksApplicable) {
            // Core already resolved saved consumables against live inventory and blanked unavailable
            // slots. Do not rescan the full inventory again on every action calculation.
            drinks = (snapshot.drinks || []).filter((entry) => entry.itemHrid);
        } else {
            drinks = resolveCurrentActionContext(actionTypeHrid).drinks;
        }

        return {
            equipment: snapshot
                ? new Map((snapshot.equipment || []).map((entry) => [entry.itemLocationHrid, entry]))
                : dataManager.getEquipment(),
            drinks,
            source: snapshot ? 'saved-loadout' : 'current',
            loadoutSelection: selection,
        };
    }

    /**
     * Equipment Parser Utility
     * Parses equipment bonuses for action calculations
     *
     * PART OF EFFICIENCY SYSTEM (Phase 1 of 3):
     * - Phase 1 ✅: Equipment speed bonuses (this module) + level advantage
     * - Phase 2 ✅: Community buffs + house rooms (WebSocket integration)
     * - Phase 3 ✅: Consumable buffs (tea parser integration)
     *
     * Speed bonuses are MULTIPLICATIVE with time (reduce duration).
     * Efficiency bonuses are ADDITIVE with each other, then MULTIPLICATIVE with time.
     *
     * Formula: actionTime = baseTime / (1 + totalEfficiency + totalSpeed)
     */

    /**
     * Map action type HRID to equipment field name
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/cheesesmithing")
     * @param {string} suffix - Field suffix (e.g., "Speed", "Efficiency", "RareFind")
     * @param {Array<string>} validFields - Array of valid field names
     * @returns {string|null} Field name (e.g., "cheesesmithingSpeed") or null
     */
    function getFieldForActionType(actionTypeHrid, suffix, validFields) {
        if (!actionTypeHrid) {
            return null;
        }

        // Extract skill name from action type HRID
        // e.g., "/action_types/cheesesmithing" -> "cheesesmithing"
        const skillName = actionTypeHrid.replace('/action_types/', '');

        // Map to field name with suffix
        // e.g., "cheesesmithing" + "Speed" -> "cheesesmithingSpeed"
        const fieldName = skillName + suffix;

        return validFields.includes(fieldName) ? fieldName : null;
    }

    /**
     * Enhancement percentage table (based on game mechanics)
     * Each enhancement level provides a percentage boost to base stats
     */
    const ENHANCEMENT_PERCENTAGES = {
        0: 0.0,
        1: 0.02, // 2.0%
        2: 0.042, // 4.2%
        3: 0.066, // 6.6%
        4: 0.092, // 9.2%
        5: 0.12, // 12.0%
        6: 0.15, // 15.0%
        7: 0.182, // 18.2%
        8: 0.216, // 21.6%
        9: 0.252, // 25.2%
        10: 0.29, // 29.0%
        11: 0.334, // 33.4%
        12: 0.384, // 38.4%
        13: 0.44, // 44.0%
        14: 0.502, // 50.2%
        15: 0.57, // 57.0%
        16: 0.644, // 64.4%
        17: 0.724, // 72.4%
        18: 0.81, // 81.0%
        19: 0.902, // 90.2%
        20: 1.0, // 100.0%
    };

    /**
     * Slot multipliers for enhancement bonuses
     * Accessories get 5× bonus, weapons/armor get 1× bonus
     * Keys use item_locations (not equipment_types) to match characterEquipment map keys
     */
    const SLOT_MULTIPLIERS = {
        '/item_locations/neck': 5, // Necklace
        '/item_locations/ring': 5, // Ring
        '/item_locations/earrings': 5, // Earrings
        '/item_locations/back': 5, // Back/Cape
        '/item_locations/trinket': 5, // Trinket
        '/item_locations/charm': 5, // Charm
        '/item_locations/main_hand': 1, // Main hand weapon
        '/item_locations/two_hand': 1, // Two-handed weapon
        '/item_locations/off_hand': 1, // Off-hand/shield
        '/item_locations/head': 1, // Head armor
        '/item_locations/body': 1, // Body armor
        '/item_locations/legs': 1, // Leg armor
        '/item_locations/hands': 1, // Hand armor
        '/item_locations/feet': 1, // Feet armor
        '/item_locations/pouch': 1, // Pouch
    };

    /**
     * Calculate enhancement scaling for equipment stats
     * Uses percentage-based enhancement system with slot multipliers
     *
     * Formula: base × (1 + enhancementPercentage × slotMultiplier)
     *
     * @param {number} baseValue - Base stat value from item data
     * @param {number} enhancementLevel - Enhancement level (0-20)
     * @param {string} slotHrid - Equipment slot HRID (e.g., "/equipment_types/neck")
     * @returns {number} Scaled stat value
     *
     * @example
     * // Philosopher's Necklace +4 (4% base speed, neck slot 5×)
     * calculateEnhancementScaling(0.04, 4, '/equipment_types/neck')
     * // = 0.04 × (1 + 0.092 × 5) = 0.04 × 1.46 = 0.0584 (5.84%)
     *
     * // Lumberjack's Top +10 (10% base efficiency, body slot 1×)
     * calculateEnhancementScaling(0.10, 10, '/equipment_types/body')
     * // = 0.10 × (1 + 0.290 × 1) = 0.10 × 1.29 = 0.129 (12.9%)
     */
    function calculateEnhancementScaling(baseValue, enhancementLevel, slotHrid) {
        if (enhancementLevel === 0) {
            return baseValue;
        }

        // Get enhancement percentage from table
        const enhancementPercentage = ENHANCEMENT_PERCENTAGES[enhancementLevel] || 0;

        // Get slot multiplier (default to 1× if slot not found)
        const slotMultiplier = SLOT_MULTIPLIERS[slotHrid] || 1;

        // Apply formula: base × (1 + percentage × multiplier)
        return baseValue * (1 + enhancementPercentage * slotMultiplier);
    }

    /**
     * Generic equipment stat parser - handles all noncombat stats with consistent logic
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {Object} config - Parser configuration
     * @param {string|null} config.skillSpecificField - Skill-specific field (e.g., "brewingSpeed")
     * @param {string|null} config.genericField - Generic skilling field (e.g., "skillingSpeed")
     * @param {boolean} config.returnAsPercentage - Whether to convert to percentage (multiply by 100)
     * @returns {number} Total stat bonus
     *
     * @example
     * // Parse speed bonuses for brewing
     * parseEquipmentStat(equipment, items, {
     *   skillSpecificField: "brewingSpeed",
     *   genericField: "skillingSpeed",
     *   returnAsPercentage: false
     * })
     */
    function parseEquipmentStat(characterEquipment, itemDetailMap, config) {
        if (!characterEquipment || characterEquipment.size === 0) {
            return 0; // No equipment
        }

        if (!itemDetailMap) {
            return 0; // Missing item data
        }

        const { skillSpecificField, genericField, returnAsPercentage } = config;

        let totalBonus = 0;

        // Iterate through all equipped items
        for (const [slotHrid, equippedItem] of characterEquipment) {
            // Get item details from game data
            const itemDetails = itemDetailMap[equippedItem.itemHrid];

            if (!itemDetails || !itemDetails.equipmentDetail) {
                continue; // Not an equipment item
            }

            // Check if item has noncombat stats
            const noncombatStats = itemDetails.equipmentDetail.noncombatStats;

            if (!noncombatStats) {
                continue; // No noncombat stats
            }

            // Get enhancement level from equipped item
            const enhancementLevel = equippedItem.enhancementLevel || 0;

            // Check for skill-specific stat (e.g., brewingSpeed, brewingEfficiency, brewingRareFind)
            if (skillSpecificField) {
                const baseValue = noncombatStats[skillSpecificField];

                if (baseValue && baseValue > 0) {
                    const scaledValue = calculateEnhancementScaling(baseValue, enhancementLevel, slotHrid);
                    totalBonus += scaledValue;
                }
            }

            // Check for generic skilling stat (e.g., skillingSpeed, skillingEfficiency, skillingRareFind, skillingEssenceFind)
            if (genericField) {
                const baseValue = noncombatStats[genericField];

                if (baseValue && baseValue > 0) {
                    const scaledValue = calculateEnhancementScaling(baseValue, enhancementLevel, slotHrid);
                    totalBonus += scaledValue;
                }
            }
        }

        // Convert to percentage if requested (0.15 -> 15%)
        return returnAsPercentage ? totalBonus * 100 : totalBonus;
    }

    /**
     * Valid speed fields from game data
     */
    const VALID_SPEED_FIELDS = [
        'milkingSpeed',
        'foragingSpeed',
        'woodcuttingSpeed',
        'cheesesmithingSpeed',
        'craftingSpeed',
        'tailoringSpeed',
        'brewingSpeed',
        'cookingSpeed',
        'alchemySpeed',
        'enhancingSpeed',
        'taskSpeed',
    ];

    /**
     * Parse equipment speed bonuses for a specific action type
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {string} actionTypeHrid - Action type HRID
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total speed bonus as decimal (e.g., 0.15 for 15%)
     *
     * @example
     * parseEquipmentSpeedBonuses(equipment, "/action_types/brewing", items)
     * // Cheese Pot (base 0.15, bonus 0.003) +0: 0.15 (15%)
     * // Cheese Pot (base 0.15, bonus 0.003) +10: 0.18 (18%)
     * // Azure Pot (base 0.3, bonus 0.006) +10: 0.36 (36%)
     */
    function parseEquipmentSpeedBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Speed', VALID_SPEED_FIELDS);

        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField,
            genericField: 'skillingSpeed',
            returnAsPercentage: false,
        });
    }

    /**
     * Valid efficiency fields from game data
     */
    const VALID_EFFICIENCY_FIELDS = [
        'milkingEfficiency',
        'foragingEfficiency',
        'woodcuttingEfficiency',
        'cheesesmithingEfficiency',
        'craftingEfficiency',
        'tailoringEfficiency',
        'brewingEfficiency',
        'cookingEfficiency',
        'alchemyEfficiency',
    ];

    /**
     * Parse equipment efficiency bonuses for a specific action type
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {string} actionTypeHrid - Action type HRID
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total efficiency bonus as percentage (e.g., 12 for 12%)
     *
     * @example
     * parseEquipmentEfficiencyBonuses(equipment, "/action_types/brewing", items)
     * // Brewer's Top (base 0.1, bonus 0.002) +0: 10%
     * // Brewer's Top (base 0.1, bonus 0.002) +10: 12%
     * // Philosopher's Necklace (skillingEfficiency 0.02, bonus 0.002) +10: 4%
     * // Total: 16%
     */
    function parseEquipmentEfficiencyBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Efficiency', VALID_EFFICIENCY_FIELDS);

        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField,
            genericField: 'skillingEfficiency',
            returnAsPercentage: true,
        });
    }

    /**
     * Valid success fields from game data
     */
    const VALID_SUCCESS_FIELDS = ['enhancingSuccess'];

    /**
     * Parse equipment success chance bonuses for a specific action type
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {string} actionTypeHrid - Action type HRID
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total success bonus as decimal (e.g., 0.042 for Celestial Enhancer +0)
     *
     * @example
     * parseEquipmentSuccessBonuses(equipment, "/action_types/enhancing", items)
     * // Celestial Enhancer (base 0.042) +0: 0.042 (4.2%)
     * // Celestial Enhancer (base 0.042) +12: scaled by enhancement level
     */
    function parseEquipmentSuccessBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Success', VALID_SUCCESS_FIELDS);

        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField,
            genericField: null,
            returnAsPercentage: false,
        });
    }

    /**
     * Parse Labyrinth/guild trial challenge stats from equipment
     * @param {Map} characterEquipment - Equipment map
     * @param {string} actionTypeHrid - e.g. "/action_types/woodcutting"
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {{success: number, doubleProgress: number}} Bonuses as decimals
     */
    function parseEquipmentChallengeBonuses(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillId = actionTypeHrid.replace('/action_types/', '');

        return {
            success: parseEquipmentStat(characterEquipment, itemDetailMap, {
                skillSpecificField: `${skillId}ChallengeSuccess`,
                genericField: 'skillingChallengeSuccess',
                returnAsPercentage: false,
            }),
            doubleProgress: parseEquipmentStat(characterEquipment, itemDetailMap, {
                skillSpecificField: null,
                genericField: 'skillingChallengeDoubleProgress',
                returnAsPercentage: false,
            }),
        };
    }

    /**
     * Parse Essence Find bonus from equipment
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total essence find bonus as percentage (e.g., 15 for 15%)
     *
     * @example
     * parseEssenceFindBonus(equipment, items)
     * // Ring of Essence Find (base 0.15, bonus 0.015) +0: 15%
     * // Ring of Essence Find (base 0.15, bonus 0.015) +10: 30%
     */
    function parseEssenceFindBonus(characterEquipment, itemDetailMap) {
        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField: null, // No skill-specific essence find
            genericField: 'skillingEssenceFind',
            returnAsPercentage: true,
        });
    }

    /**
     * Get total gathering quantity bonus from equipment.
     * @param {Map} characterEquipment - Equipment map
     * @param {Object} itemDetailMap - Item details
     * @returns {number} Total gathering quantity bonus (decimal, e.g. 0.02)
     */
    function parseGatheringQuantityBonus(characterEquipment, itemDetailMap) {
        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField: null,
            genericField: 'gatheringQuantity',
            returnAsPercentage: false,
        });
    }

    /**
     * Valid rare find fields from game data
     */
    const VALID_RARE_FIND_FIELDS = [
        'milkingRareFind',
        'foragingRareFind',
        'woodcuttingRareFind',
        'cheesesmithingRareFind',
        'craftingRareFind',
        'tailoringRareFind',
        'brewingRareFind',
        'cookingRareFind',
        'alchemyRareFind',
        'enhancingRareFind',
    ];

    /**
     * Parse Rare Find bonus from equipment
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {string} actionTypeHrid - Action type HRID (for skill-specific rare find)
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total rare find bonus as percentage (e.g., 15 for 15%)
     *
     * @example
     * parseRareFindBonus(equipment, "/action_types/brewing", items)
     * // Brewer's Top (base 0.15, bonus 0.003) +0: 15%
     * // Brewer's Top (base 0.15, bonus 0.003) +10: 18%
     * // Earrings of Rare Find (base 0.08, bonus 0.002) +0: 8%
     * // Total: 26%
     */
    function parseRareFindBonus(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'RareFind', VALID_RARE_FIND_FIELDS);

        return parseEquipmentStat(characterEquipment, itemDetailMap, {
            skillSpecificField,
            genericField: 'skillingRareFind',
            returnAsPercentage: true,
        });
    }

    /**
     * Generic per-item equipment stat breakdown
     * @param {Map} characterEquipment - Equipment map
     * @param {Object} itemDetailMap - Item details
     * @param {string|null} skillSpecificField - e.g. "foragingEfficiency"
     * @param {string|null} genericField - e.g. "skillingEfficiency"
     * @param {boolean} returnAsPercentage - Multiply by 100
     * @returns {Array<{name, enhancementLevel, value}>}
     */
    function parseEquipmentStatBreakdown(
        characterEquipment,
        itemDetailMap,
        skillSpecificField,
        genericField,
        returnAsPercentage
    ) {
        if (!characterEquipment || characterEquipment.size === 0) return [];
        if (!itemDetailMap) return [];

        const items = [];

        for (const [slotHrid, equippedItem] of characterEquipment) {
            const itemDetails = itemDetailMap[equippedItem.itemHrid];
            if (!itemDetails?.equipmentDetail?.noncombatStats) continue;

            const noncombatStats = itemDetails.equipmentDetail.noncombatStats;
            const enhancementLevel = equippedItem.enhancementLevel || 0;
            let value = 0;

            if (skillSpecificField) {
                const base = noncombatStats[skillSpecificField];
                if (base > 0) value += calculateEnhancementScaling(base, enhancementLevel, slotHrid);
            }
            if (genericField) {
                const base = noncombatStats[genericField];
                if (base > 0) value += calculateEnhancementScaling(base, enhancementLevel, slotHrid);
            }

            if (value > 0) {
                items.push({
                    itemHrid: equippedItem.itemHrid,
                    name: itemDetails.name,
                    enhancementLevel,
                    value: value * 100 ,
                });
            }
        }

        return items;
    }

    /**
     * Get per-item efficiency bonus breakdown for an action type
     * @param {Map} characterEquipment - Equipment map
     * @param {string} actionTypeHrid - Action type HRID
     * @param {Object} itemDetailMap - Item details
     * @returns {Array<{name, enhancementLevel, value}>}
     */
    function parseEquipmentEfficiencyBreakdown(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'Efficiency', VALID_EFFICIENCY_FIELDS);
        return parseEquipmentStatBreakdown(
            characterEquipment,
            itemDetailMap,
            skillSpecificField,
            'skillingEfficiency');
    }

    /**
     * Get per-item rare find bonus breakdown for an action type
     * @param {Map} characterEquipment - Equipment map
     * @param {string} actionTypeHrid - Action type HRID
     * @param {Object} itemDetailMap - Item details
     * @returns {Array<{name, enhancementLevel, value}>}
     */
    function parseRareFindBreakdown(characterEquipment, actionTypeHrid, itemDetailMap) {
        const skillSpecificField = getFieldForActionType(actionTypeHrid, 'RareFind', VALID_RARE_FIND_FIELDS);
        return parseEquipmentStatBreakdown(characterEquipment, itemDetailMap, skillSpecificField, 'skillingRareFind');
    }

    /**
     * Get all speed bonuses for debugging
     * @param {Map} characterEquipment - Equipment map
     * @param {Object} itemDetailMap - Item details
     * @returns {Array} Array of speed bonus objects
     */
    function debugEquipmentSpeedBonuses(characterEquipment, itemDetailMap) {
        if (!characterEquipment || characterEquipment.size === 0) {
            return [];
        }

        const bonuses = [];

        for (const [slotHrid, equippedItem] of characterEquipment) {
            const itemDetails = itemDetailMap[equippedItem.itemHrid];

            if (!itemDetails || !itemDetails.equipmentDetail) {
                continue;
            }

            const noncombatStats = itemDetails.equipmentDetail.noncombatStats;

            if (!noncombatStats) {
                continue;
            }

            // Find all speed bonuses on this item
            for (const [statName, value] of Object.entries(noncombatStats)) {
                if (statName.endsWith('Speed') && value > 0) {
                    const enhancementLevel = equippedItem.enhancementLevel || 0;
                    const scaledValue = calculateEnhancementScaling(value, enhancementLevel, slotHrid);

                    bonuses.push({
                        itemName: itemDetails.name,
                        itemHrid: equippedItem.itemHrid,
                        slot: slotHrid,
                        speedType: statName,
                        baseBonus: value,
                        enhancementLevel,
                        scaledBonus: scaledValue,
                    });
                }
            }
        }

        return bonuses;
    }

    var equipmentParser = /*#__PURE__*/Object.freeze({
        __proto__: null,
        debugEquipmentSpeedBonuses: debugEquipmentSpeedBonuses,
        parseEquipmentChallengeBonuses: parseEquipmentChallengeBonuses,
        parseEquipmentEfficiencyBonuses: parseEquipmentEfficiencyBonuses,
        parseEquipmentEfficiencyBreakdown: parseEquipmentEfficiencyBreakdown,
        parseEquipmentSpeedBonuses: parseEquipmentSpeedBonuses,
        parseEquipmentSuccessBonuses: parseEquipmentSuccessBonuses,
        parseEssenceFindBonus: parseEssenceFindBonus,
        parseGatheringQuantityBonus: parseGatheringQuantityBonus,
        parseRareFindBonus: parseRareFindBonus,
        parseRareFindBreakdown: parseRareFindBreakdown
    });

    /**
     * Enhancement Multiplier System
     *
     * Handles enhancement bonus calculations for equipment.
     * Different equipment slots have different multipliers:
     * - Accessories (neck/ring/earring), Back, Trinket, Charm: 5× multiplier
     * - All other slots (weapons, armor, pouch): 1× multiplier
     */

    /**
     * Enhancement multiplier by equipment slot type
     */
    const ENHANCEMENT_MULTIPLIERS = {
        '/equipment_types/neck': 5,
        '/equipment_types/ring': 5,
        '/equipment_types/earring': 5,
        '/equipment_types/back': 5,
        '/equipment_types/trinket': 5,
        '/equipment_types/charm': 5,
        // All other slots: 1× (default)
    };

    /**
     * Enhancement bonus table
     * Maps enhancement level to percentage bonus
     */
    const ENHANCEMENT_BONUSES = {
        1: 0.02,
        2: 0.042,
        3: 0.066,
        4: 0.092,
        5: 0.12,
        6: 0.15,
        7: 0.182,
        8: 0.216,
        9: 0.252,
        10: 0.29,
        11: 0.334,
        12: 0.384,
        13: 0.44,
        14: 0.502,
        15: 0.57,
        16: 0.644,
        17: 0.724,
        18: 0.81,
        19: 0.902,
        20: 1.0,
    };

    /**
     * Get enhancement multiplier for an item
     * @param {Object} itemDetails - Item details from itemDetailMap
     * @param {number} enhancementLevel - Current enhancement level of item
     * @returns {number} Multiplier to apply to bonuses
     */
    function getEnhancementMultiplier(itemDetails, enhancementLevel) {
        if (enhancementLevel === 0) {
            return 1;
        }

        const equipmentType = itemDetails?.equipmentDetail?.type;
        const slotMultiplier = ENHANCEMENT_MULTIPLIERS[equipmentType] || 1;
        const enhancementBonus = ENHANCEMENT_BONUSES[enhancementLevel] || 0;

        return 1 + enhancementBonus * slotMultiplier;
    }

    var enhancementMultipliers = /*#__PURE__*/Object.freeze({
        __proto__: null,
        ENHANCEMENT_BONUSES: ENHANCEMENT_BONUSES,
        ENHANCEMENT_MULTIPLIERS: ENHANCEMENT_MULTIPLIERS,
        getEnhancementMultiplier: getEnhancementMultiplier
    });

    /**
     * Tea Buff Parser Utility
     * Calculates efficiency bonuses from active tea buffs
     *
     * Tea efficiency comes from two buff types:
     * 1. /buff_types/efficiency - Generic efficiency (e.g., Efficiency Tea: 10%)
     * 2. /buff_types/{skill}_level - Skill level bonuses (e.g., Brewing Tea: +3 levels)
     *
     * All tea effects scale with Drink Concentration equipment stat.
     */


    /**
     * Generic tea buff parser - handles all tea buff types with consistent logic
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @param {Object} config - Parser configuration
     * @param {Array<string>} config.buffTypeHrids - Buff type HRIDs to check (e.g., ['/buff_types/artisan'])
     * @returns {number} Total buff bonus
     *
     * @example
     * // Parse artisan bonus
     * parseTeaBuff(drinks, items, 0.12, { buffTypeHrids: ['/buff_types/artisan'] })
     */
    function parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, config) {
        if (!activeDrinks || activeDrinks.length === 0) {
            return 0; // No active teas
        }

        if (!itemDetailMap) {
            return 0; // Missing required data
        }

        const { buffTypeHrids } = config;
        let totalBonus = 0;

        // Process each active tea/drink
        for (const drink of activeDrinks) {
            if (!drink || !drink.itemHrid) {
                continue; // Empty slot
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails || !itemDetails.consumableDetail || !itemDetails.consumableDetail.buffs) {
                continue; // Not a consumable or has no buffs
            }

            // Check each buff on this tea
            for (const buff of itemDetails.consumableDetail.buffs) {
                // Check if this buff matches any of the target types
                if (buffTypeHrids.includes(buff.typeHrid)) {
                    const baseValue = buff.flatBoost;
                    const scaledValue = baseValue * (1 + drinkConcentration);
                    totalBonus += scaledValue;
                }
            }
        }

        return totalBonus;
    }

    /**
     * Parse tea efficiency bonuses for a specific action type
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Total tea efficiency bonus as percentage (e.g., 12 for 12%)
     *
     * @example
     * // With Efficiency Tea (10% base) and 12% Drink Concentration:
     * parseTeaEfficiency("/action_types/brewing", activeDrinks, items, 0.12)
     * // Returns: 11.2 (10% × 1.12 = 11.2%)
     */
    function parseTeaEfficiency(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
        if (!activeDrinks || activeDrinks.length === 0) {
            return 0; // No active teas
        }

        if (!actionTypeHrid || !itemDetailMap) {
            return 0; // Missing required data
        }

        let totalEfficiency = 0;

        // Process each active tea/drink
        for (const drink of activeDrinks) {
            if (!drink || !drink.itemHrid) {
                continue; // Empty slot
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails || !itemDetails.consumableDetail || !itemDetails.consumableDetail.buffs) {
                continue; // Not a consumable or has no buffs
            }

            // Check each buff on this tea
            for (const buff of itemDetails.consumableDetail.buffs) {
                // Generic efficiency buff (e.g., Efficiency Tea)
                if (buff.typeHrid === '/buff_types/efficiency') {
                    const baseEfficiency = buff.flatBoost * 100; // Convert to percentage
                    const scaledEfficiency = baseEfficiency * (1 + drinkConcentration);
                    totalEfficiency += scaledEfficiency;
                }
                // Note: Skill-specific level buffs are NOT counted here
                // They affect Level Bonus calculation, not Tea Bonus
            }
        }

        return totalEfficiency;
    }

    /**
     * Parse tea efficiency bonuses with breakdown by individual tea
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {Array<{name: string, efficiency: number, baseEfficiency: number, dcContribution: number}>} Array of tea contributions
     *
     * @example
     * // With Efficiency Tea (10% base) and Ultra Cheesesmithing Tea (6% base) with 12% DC:
     * parseTeaEfficiencyBreakdown("/action_types/cheesesmithing", activeDrinks, items, 0.12)
     * // Returns: [
     * //   { name: "Efficiency Tea", efficiency: 11.2, baseEfficiency: 10.0, dcContribution: 1.2 },
     * //   { name: "Ultra Cheesesmithing Tea", efficiency: 6.72, baseEfficiency: 6.0, dcContribution: 0.72 }
     * // ]
     */
    function parseTeaEfficiencyBreakdown(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
        if (!activeDrinks || activeDrinks.length === 0) {
            return []; // No active teas
        }

        if (!actionTypeHrid || !itemDetailMap) {
            return []; // Missing required data
        }

        const teaBreakdown = [];

        // Process each active tea/drink
        for (const drink of activeDrinks) {
            if (!drink || !drink.itemHrid) {
                continue; // Empty slot
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails || !itemDetails.consumableDetail || !itemDetails.consumableDetail.buffs) {
                continue; // Not a consumable or has no buffs
            }

            let baseEfficiency = 0;
            let totalEfficiency = 0;

            // Check each buff on this tea
            for (const buff of itemDetails.consumableDetail.buffs) {
                // Generic efficiency buff (e.g., Efficiency Tea)
                if (buff.typeHrid === '/buff_types/efficiency') {
                    const baseValue = buff.flatBoost * 100; // Convert to percentage
                    const scaledValue = baseValue * (1 + drinkConcentration);
                    baseEfficiency += baseValue;
                    totalEfficiency += scaledValue;
                }
                // Note: Skill-specific level buffs are NOT counted here
                // They affect Level Bonus calculation, not Tea Bonus
            }

            // Only add to breakdown if this tea contributes efficiency
            if (totalEfficiency > 0) {
                teaBreakdown.push({
                    itemHrid: drink.itemHrid,
                    name: itemDetails.name,
                    efficiency: totalEfficiency,
                    baseEfficiency: baseEfficiency,
                    dcContribution: totalEfficiency - baseEfficiency,
                });
            }
        }

        return teaBreakdown;
    }

    /**
     * Get Drink Concentration stat from equipped items
     * @param {Map} characterEquipment - Equipment map from dataManager.getEquipment()
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @returns {number} Total drink concentration as decimal (e.g., 0.12 for 12%)
     *
     * @example
     * getDrinkConcentration(equipment, items)
     * // Returns: 0.12 (if wearing items with 12% total drink concentration)
     */
    function getDrinkConcentration(characterEquipment, itemDetailMap) {
        if (!characterEquipment || characterEquipment.size === 0) {
            return 0; // No equipment
        }

        if (!itemDetailMap) {
            return 0; // Missing item data
        }

        let totalDrinkConcentration = 0;

        // Iterate through all equipped items
        for (const [_slotHrid, equippedItem] of characterEquipment) {
            const itemDetails = itemDetailMap[equippedItem.itemHrid];

            if (!itemDetails || !itemDetails.equipmentDetail) {
                continue; // Not an equipment item
            }

            const noncombatStats = itemDetails.equipmentDetail.noncombatStats;
            if (!noncombatStats) {
                continue; // No noncombat stats
            }

            // Check for drink concentration stat
            const baseDrinkConcentration = noncombatStats.drinkConcentration;
            if (!baseDrinkConcentration || baseDrinkConcentration <= 0) {
                continue; // No drink concentration on this item
            }

            // Get enhancement level from equipped item
            const enhancementLevel = equippedItem.enhancementLevel || 0;

            // Calculate scaled drink concentration with enhancement
            // Uses enhancement multiplier table (e.g., +10 = 1.29× for 1× slots like pouch)
            const enhancementMultiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
            const scaledDrinkConcentration = baseDrinkConcentration * enhancementMultiplier;

            totalDrinkConcentration += scaledDrinkConcentration;
        }

        return totalDrinkConcentration;
    }

    /**
     * Parse Artisan bonus from active tea buffs
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Artisan material reduction as decimal (e.g., 0.112 for 11.2% reduction)
     *
     * @example
     * // With Artisan Tea (10% base) and 12% Drink Concentration:
     * parseArtisanBonus(activeDrinks, items, 0.12)
     * // Returns: 0.112 (10% × 1.12 = 11.2% reduction)
     */
    function parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, {
            buffTypeHrids: ['/buff_types/artisan'],
        });
    }

    /**
     * Parse Gourmet bonus from active tea buffs
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Gourmet bonus chance as decimal (e.g., 0.1344 for 13.44% bonus items)
     *
     * @example
     * // With Gourmet Tea (12% base) and 12% Drink Concentration:
     * parseGourmetBonus(activeDrinks, items, 0.12)
     * // Returns: 0.1344 (12% × 1.12 = 13.44% bonus items)
     */
    function parseGourmetBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, {
            buffTypeHrids: ['/buff_types/gourmet'],
        });
    }

    /**
     * Parse Processing bonus from active tea buffs
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Processing conversion chance as decimal (e.g., 0.168 for 16.8% conversion chance)
     *
     * @example
     * // With Processing Tea (15% base) and 12% Drink Concentration:
     * parseProcessingBonus(activeDrinks, items, 0.12)
     * // Returns: 0.168 (15% × 1.12 = 16.8% conversion chance)
     */
    function parseProcessingBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, {
            buffTypeHrids: ['/buff_types/processing'],
        });
    }

    /**
     * Parse Action Level bonus from active tea buffs
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Action Level bonus as flat number (e.g., 5.645 for +5.645 levels, floored to 5 when used)
     *
     * @example
     * // With Artisan Tea (+5 Action Level base) and 12% Drink Concentration:
     * parseActionLevelBonus(activeDrinks, items, 0.129)
     * // Returns: 5.645 (scales with DC, but game floors this to 5 when calculating requirement)
     */
    function parseActionLevelBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        // Action Level DOES scale with DC (like all other buffs)
        // However, the game floors the result when calculating effective requirement
        return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, {
            buffTypeHrids: ['/buff_types/action_level'],
        });
    }

    /**
     * Parse Action Level bonus with breakdown by individual tea
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {Array<{name: string, actionLevel: number, baseActionLevel: number, dcContribution: number}>} Array of tea contributions
     *
     * @example
     * // With Artisan Tea (+5 Action Level base) and 12.9% Drink Concentration:
     * parseActionLevelBonusBreakdown(activeDrinks, items, 0.129)
     * // Returns: [{ name: "Artisan Tea", actionLevel: 5.645, baseActionLevel: 5.0, dcContribution: 0.645 }]
     * // Note: Game floors actionLevel to 5 when calculating requirement, but we show full precision
     */
    function parseActionLevelBonusBreakdown(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        if (!activeDrinks || activeDrinks.length === 0) {
            return []; // No active teas
        }

        if (!itemDetailMap) {
            return []; // Missing required data
        }

        const teaBreakdown = [];

        // Process each active tea/drink
        for (const drink of activeDrinks) {
            if (!drink || !drink.itemHrid) {
                continue; // Empty slot
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails || !itemDetails.consumableDetail || !itemDetails.consumableDetail.buffs) {
                continue; // Not a consumable or has no buffs
            }

            let baseActionLevel = 0;
            let totalActionLevel = 0;

            // Check each buff on this tea
            for (const buff of itemDetails.consumableDetail.buffs) {
                // Action Level buff (e.g., Artisan Tea: +5 Action Level)
                if (buff.typeHrid === '/buff_types/action_level') {
                    const baseValue = buff.flatBoost;
                    // Action Level DOES scale with DC (like all other buffs)
                    const scaledValue = baseValue * (1 + drinkConcentration);
                    baseActionLevel += baseValue;
                    totalActionLevel += scaledValue;
                }
            }

            // Only add to breakdown if this tea contributes action level
            if (totalActionLevel > 0) {
                teaBreakdown.push({
                    itemHrid: drink.itemHrid,
                    name: itemDetails.name,
                    actionLevel: totalActionLevel,
                    baseActionLevel: baseActionLevel,
                    dcContribution: totalActionLevel - baseActionLevel,
                });
            }
        }

        return teaBreakdown;
    }

    /**
     * Parse Gathering bonus from active tea buffs
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.12 for 12%)
     * @returns {number} Gathering quantity bonus as decimal (e.g., 0.168 for 16.8% more items)
     *
     * @example
     * // With Gathering Tea (+15% base) and 12% Drink Concentration:
     * parseGatheringBonus(activeDrinks, items, 0.12)
     * // Returns: 0.168 (15% × 1.12 = 16.8% gathering quantity)
     */
    function parseGatheringBonus(activeDrinks, itemDetailMap, drinkConcentration = 0) {
        return parseTeaBuff(activeDrinks, itemDetailMap, drinkConcentration, {
            buffTypeHrids: ['/buff_types/gathering'],
        });
    }

    /**
     * Parse skill level bonus from active tea buffs for a specific action type
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/cheesesmithing")
     * @param {Array} activeDrinks - Array of active drink items from actionTypeDrinkSlotsMap
     * @param {Object} itemDetailMap - Item details from init_client_data
     * @param {number} drinkConcentration - Drink Concentration stat (as decimal, e.g., 0.129 for 12.9%)
     * @returns {number} Total skill level bonus (e.g., 9.032 for +8 base × 1.129 DC)
     *
     * @example
     * // With Ultra Cheesesmithing Tea (+8 Cheesesmithing base) and 12.9% DC:
     * parseTeaSkillLevelBonus("/action_types/cheesesmithing", activeDrinks, items, 0.129)
     * // Returns: 9.032 (8 × 1.129 = 9.032 levels)
     */
    function parseTeaSkillLevelBonus(actionTypeHrid, activeDrinks, itemDetailMap, drinkConcentration = 0) {
        if (!activeDrinks || activeDrinks.length === 0) {
            return 0; // No active teas
        }

        if (!actionTypeHrid || !itemDetailMap) {
            return 0; // Missing required data
        }

        // Extract skill name from action type HRID
        // "/action_types/cheesesmithing" -> "cheesesmithing"
        const skillName = actionTypeHrid.split('/').pop();
        const skillLevelBuffType = `/buff_types/${skillName}_level`;

        let totalLevelBonus = 0;

        // Process each active tea/drink
        for (const drink of activeDrinks) {
            if (!drink || !drink.itemHrid) {
                continue; // Empty slot
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails || !itemDetails.consumableDetail || !itemDetails.consumableDetail.buffs) {
                continue; // Not a consumable or has no buffs
            }

            // Check each buff on this tea
            for (const buff of itemDetails.consumableDetail.buffs) {
                // Skill-specific level buff (e.g., "/buff_types/cheesesmithing_level")
                if (buff.typeHrid === skillLevelBuffType) {
                    const baseValue = buff.flatBoost;
                    const scaledValue = baseValue * (1 + drinkConcentration);
                    totalLevelBonus += scaledValue;
                }
            }
        }

        return totalLevelBonus;
    }

    var teaParser = {
        parseTeaEfficiency,
        getDrinkConcentration,
        parseArtisanBonus,
        parseGourmetBonus,
        parseProcessingBonus,
        parseActionLevelBonus,
        parseGatheringBonus,
        parseTeaSkillLevelBonus,
    };

    var teaParser$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        default: teaParser,
        getDrinkConcentration: getDrinkConcentration,
        parseActionLevelBonus: parseActionLevelBonus,
        parseActionLevelBonusBreakdown: parseActionLevelBonusBreakdown,
        parseArtisanBonus: parseArtisanBonus,
        parseGatheringBonus: parseGatheringBonus,
        parseGourmetBonus: parseGourmetBonus,
        parseProcessingBonus: parseProcessingBonus,
        parseTeaEfficiency: parseTeaEfficiency,
        parseTeaEfficiencyBreakdown: parseTeaEfficiencyBreakdown,
        parseTeaSkillLevelBonus: parseTeaSkillLevelBonus
    });

    /**
     * House Efficiency Utility
     * Calculates efficiency bonuses from house rooms
     *
     * PART OF EFFICIENCY SYSTEM (Phase 2):
     * - House rooms provide +1.5% efficiency per level to matching actions
     * - Formula: houseLevel × 1.5%
     * - Data source: WebSocket (characterHouseRoomMap)
     */


    /**
     * Map action type HRID to house room HRID
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
     * @returns {string|null} House room HRID or null
     */
    function getHouseRoomForActionType(actionTypeHrid) {
        // Mapping matches original MWI Tools
        const actionTypeToHouseRoomMap = {
            '/action_types/brewing': '/house_rooms/brewery',
            '/action_types/cheesesmithing': '/house_rooms/forge',
            '/action_types/cooking': '/house_rooms/kitchen',
            '/action_types/crafting': '/house_rooms/workshop',
            '/action_types/foraging': '/house_rooms/garden',
            '/action_types/milking': '/house_rooms/dairy_barn',
            '/action_types/tailoring': '/house_rooms/sewing_parlor',
            '/action_types/woodcutting': '/house_rooms/log_shed',
            '/action_types/alchemy': '/house_rooms/laboratory',
        };

        return actionTypeToHouseRoomMap[actionTypeHrid] || null;
    }

    /**
     * Calculate house efficiency bonus for an action type
     * @param {string} actionTypeHrid - Action type HRID
     * @param {{hrid: string, level: number}|null} [roomLevelOverride=null] - Hypothetical level for
     *   one specific house room (e.g. the Skilling Optimizer scoring "what if this room were
     *   level+1"), substituted in place of that room's live level - never mutates real state.
     * @returns {number} Efficiency bonus percentage (e.g., 12 for 12%)
     *
     * @example
     * calculateHouseEfficiency("/action_types/brewing")
     * // Returns: 12 (if brewery is level 8: 8 × 1.5% = 12%)
     */
    function calculateHouseEfficiency(actionTypeHrid, roomLevelOverride = null) {
        // Get the house room for this action type
        const houseRoomHrid = getHouseRoomForActionType(actionTypeHrid);

        if (!houseRoomHrid) {
            return 0; // No house room for this action type
        }

        // Get house room level from game data (via dataManager), unless a hypothetical override for
        // this exact room was supplied.
        const roomLevel =
            roomLevelOverride?.hrid === houseRoomHrid
                ? roomLevelOverride.level
                : dataManager.getHouseRoomLevel(houseRoomHrid);

        // Formula: houseLevel × 1.5%
        // Returns as percentage (e.g., 12 for 12%)
        return roomLevel * 1.5;
    }

    /**
     * Get friendly name for house room
     * @param {string} houseRoomHrid - House room HRID
     * @returns {string} Friendly name
     */
    function getHouseRoomName(houseRoomHrid) {
        const names = {
            '/house_rooms/brewery': 'Brewery',
            '/house_rooms/forge': 'Forge',
            '/house_rooms/kitchen': 'Kitchen',
            '/house_rooms/workshop': 'Workshop',
            '/house_rooms/garden': 'Garden',
            '/house_rooms/dairy_barn': 'Dairy Barn',
            '/house_rooms/sewing_parlor': 'Sewing Parlor',
            '/house_rooms/log_shed': 'Log Shed',
            '/house_rooms/laboratory': 'Laboratory',
        };

        return names[houseRoomHrid] || 'Unknown';
    }

    /**
     * Calculate total Rare Find bonus from all house rooms
     * @param {{hrid: string, level: number}|null} [roomLevelOverride=null] - Hypothetical level for
     *   one specific house room, substituted in place of that room's live level - never mutates real
     *   state. Applies whether or not the room currently has a nonzero entry in the live map.
     * @returns {number} Total rare find bonus as percentage (e.g., 1.6 for 1.6%)
     *
     * @example
     * calculateHouseRareFind()
     * // Returns: 1.6 (if total house room levels = 8: 8 × 0.2% per level = 1.6%)
     *
     * Formula from game data:
     * - flatBoostLevelBonus: 0.2% per level
     * - Total: totalLevels × 0.2%
     * - Max: 8 rooms × 8 levels = 64 × 0.2% = 12.8%
     */
    function calculateHouseRareFind(roomLevelOverride = null) {
        // Get all house rooms
        const houseRooms = dataManager.getHouseRooms();

        // Sum all house room levels, substituting the override's level for its one matching room.
        let totalLevels = 0;
        let overrideApplied = false;
        if (houseRooms) {
            for (const [hrid, room] of houseRooms) {
                if (roomLevelOverride?.hrid === hrid) {
                    totalLevels += roomLevelOverride.level;
                    overrideApplied = true;
                } else {
                    totalLevels += room.level || 0;
                }
            }
        }
        if (roomLevelOverride && !overrideApplied) totalLevels += roomLevelOverride.level;

        // Formula: totalLevels × flatBoostLevelBonus
        // flatBoostLevelBonus: 0.2% per level (no base bonus)
        const flatBoostLevelBonus = 0.2;

        return totalLevels * flatBoostLevelBonus;
    }

    var houseEfficiency = {
        calculateHouseEfficiency,
        getHouseRoomName,
        getHouseRoomForActionType,
        calculateHouseRareFind,
    };

    var houseEfficiency$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateHouseEfficiency: calculateHouseEfficiency,
        calculateHouseRareFind: calculateHouseRareFind,
        default: houseEfficiency,
        getHouseRoomForActionType: getHouseRoomForActionType,
        getHouseRoomName: getHouseRoomName
    });

    /**
     * Profit Calculation Constants
     * Shared constants used across profit calculators
     */

    /**
     * Marketplace tax rate (4%)
     */
    const MARKET_TAX = 0.04;

    /**
     * Bag of 10 Cowbells item HRID (subject to 18% market tax)
     */
    const COWBELL_BAG_HRID = '/items/bag_of_10_cowbells';

    /**
     * Bag of 10 Cowbells market tax rate (18%)
     */
    const COWBELL_BAG_TAX = 0.18;

    /**
     * Base drink consumption rate per hour (before Drink Concentration)
     */
    const DRINKS_PER_HOUR_BASE = 12;

    /**
     * Seconds per hour (for rate conversions)
     */
    const SECONDS_PER_HOUR = 3600;

    /**
     * Minimum action time in seconds (game-enforced cap)
     */
    const MIN_ACTION_TIME_SECONDS = 3;

    /**
     * Hours per day (for daily profit calculations)
     */
    const HOURS_PER_DAY = 24;

    /**
     * Gathering skill action types
     * Skills that gather raw materials from the world
     */
    const GATHERING_TYPES = ['/action_types/foraging', '/action_types/woodcutting', '/action_types/milking'];

    /**
     * Production skill action types
     * Skills that craft items from materials
     */
    const PRODUCTION_TYPES = [
        '/action_types/brewing',
        '/action_types/cooking',
        '/action_types/cheesesmithing',
        '/action_types/crafting',
        '/action_types/tailoring',
    ];

    /**
     * All non-combat skill action types
     */
    const ALL_SKILL_TYPES = [...GATHERING_TYPES, ...PRODUCTION_TYPES];

    var profitConstants = {
        MARKET_TAX,
        COWBELL_BAG_HRID,
        COWBELL_BAG_TAX,
        DRINKS_PER_HOUR_BASE,
        SECONDS_PER_HOUR,
        MIN_ACTION_TIME_SECONDS,
        HOURS_PER_DAY,
        GATHERING_TYPES,
        PRODUCTION_TYPES,
        ALL_SKILL_TYPES,
    };

    var profitConstants$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        ALL_SKILL_TYPES: ALL_SKILL_TYPES,
        COWBELL_BAG_HRID: COWBELL_BAG_HRID,
        COWBELL_BAG_TAX: COWBELL_BAG_TAX,
        DRINKS_PER_HOUR_BASE: DRINKS_PER_HOUR_BASE,
        GATHERING_TYPES: GATHERING_TYPES,
        HOURS_PER_DAY: HOURS_PER_DAY,
        MARKET_TAX: MARKET_TAX,
        MIN_ACTION_TIME_SECONDS: MIN_ACTION_TIME_SECONDS,
        PRODUCTION_TYPES: PRODUCTION_TYPES,
        SECONDS_PER_HOUR: SECONDS_PER_HOUR,
        default: profitConstants
    });

    /**
     * Efficiency Utilities Module
     * Calculations for efficiency stacking and breakdowns
     */


    /**
     * Stack additive bonuses (most game bonuses)
     * @param {number[]} bonuses - Array of bonus percentages
     * @returns {number} Total stacked bonus percentage
     *
     * @example
     * stackAdditive([10, 20, 5])
     * // Returns: 35
     * // Because: 10% + 20% + 5% = 35%
     */
    function stackAdditive(...bonuses) {
        return bonuses.reduce((total, bonus) => total + bonus, 0);
    }

    /**
     * Calculate efficiency multiplier from efficiency percentage
     * Efficiency gives bonus action completions per time-consuming action
     *
     * @param {number} efficiencyPercent - Efficiency as percentage (e.g., 150 for 150%)
     * @returns {number} Multiplier (e.g., 2.5 for 150% efficiency)
     *
     * @example
     * calculateEfficiencyMultiplier(0)   // Returns 1.0 (no bonus)
     * calculateEfficiencyMultiplier(50)  // Returns 1.5
     * calculateEfficiencyMultiplier(150) // Returns 2.5
     */
    function calculateEfficiencyMultiplier(efficiencyPercent) {
        return 1 + (efficiencyPercent || 0) / 100;
    }

    /**
     * Calculate efficiency breakdown from supplied sources
     * @param {Object} params - Efficiency inputs
     * @param {number} params.requiredLevel - Action required level
     * @param {number} params.skillLevel - Player skill level
     * @param {number} [params.teaSkillLevelBonus=0] - Bonus skill levels from tea
     * @param {number} [params.actionLevelBonus=0] - Action level bonus from tea (affects requirement)
     * @param {number} [params.houseEfficiency=0] - House room efficiency bonus
     * @param {number} [params.equipmentEfficiency=0] - Equipment efficiency bonus
     * @param {number} [params.teaEfficiency=0] - Tea efficiency bonus
     * @param {number} [params.communityEfficiency=0] - Community buff efficiency bonus
     * @param {number} [params.achievementEfficiency=0] - Achievement efficiency bonus
     * @param {number} [params.personalEfficiency=0] - Personal buff (seal) efficiency bonus
     * @returns {Object} Efficiency breakdown
     */
    function calculateEfficiencyBreakdown({
        requiredLevel,
        skillLevel,
        teaSkillLevelBonus = 0,
        actionLevelBonus = 0,
        houseEfficiency = 0,
        equipmentEfficiency = 0,
        teaEfficiency = 0,
        communityEfficiency = 0,
        achievementEfficiency = 0,
        personalEfficiency = 0,
        guildEfficiency = 0,
    }) {
        // Published MWI evidence (calcGatheringProductionLevelEfficiencyBuff) computes level
        // efficiency from the real boosted skill level versus the effective requirement directly -
        // it never clamps a below-requirement base skill level up to the requirement before adding
        // a tea/buff level bonus. A tea that doesn't close the whole gap on its own must not be
        // credited as if it did (e.g. skill 18, requirement 20, tea +3 -> boosted level 21 -> only
        // +1% level efficiency, not +3%).
        const effectiveRequirement = (requiredLevel || 0) + actionLevelBonus;
        const effectiveLevel = (skillLevel || 0) + teaSkillLevelBonus;
        const levelEfficiency = Math.max(0, effectiveLevel - effectiveRequirement);
        const totalEfficiency = stackAdditive(
            levelEfficiency,
            houseEfficiency,
            equipmentEfficiency,
            teaEfficiency,
            communityEfficiency,
            achievementEfficiency,
            personalEfficiency,
            guildEfficiency
        );

        return {
            totalEfficiency,
            levelEfficiency,
            effectiveRequirement,
            effectiveLevel,
            breakdown: {
                houseEfficiency,
                equipmentEfficiency,
                teaEfficiency,
                communityEfficiency,
                achievementEfficiency,
                personalEfficiency,
                guildEfficiency,
                actionLevelBonus,
                teaSkillLevelBonus,
            },
        };
    }

    /**
     * Build the shared efficiency context for a production or gathering action.
     * Consolidates equipment lookup, tea parsing, house bonus, skill level, and
     * efficiency breakdown calculation that would otherwise be duplicated across
     * profit-calculator.js (production) and gathering-profit.js (gathering).
     *
     * @param {Object} actionDetails - Action detail object from dataManager
     * @param {Object} [options={}] - Configuration flags
     * @param {boolean} [options.isProduction=false] - True for production actions.
     *   When true: includes artisanBonus, actionLevelBonus, uses calculateHouseEfficiency.
     *   When false (gathering): uses inline houseRooms loop, includes gatheringQuantity.
     * @param {Object} [options.gameData=null] - Pre-fetched gameData (required for gathering path).
     * @param {number} [options.communityEfficiency=0] - Community buff efficiency (production only).
     *   Caller computes this via their own method (e.g. calculateCommunityBuffBonus) and passes it in.
     * @param {{equipment: Map, drinks: Array}|null} [options.actionContextOverride=null] - Exact proven
     *   live context supplied by a caller such as the Current Action Bar (see resolveCurrentActionContext).
     *   Takes priority over equipmentOverride/drinksOverride and the live/saved resolveActionContext()
     *   path - keeps a caller's atomic current-equipment+current-drinks pairing intact.
     * @param {Map|null} [options.equipmentOverride=null] - When provided (together with
     *   drinksOverride), scores this exact hypothetical equipment instead of resolving the
     *   live/saved action context - for a what-if scenario (e.g. the Skilling Optimizer/Simulator),
     *   never for live play. All current/global modifiers below (house, community, achievement,
     *   personal, guild) still apply as-is; only equipment/drinks/skill level become hypothetical.
     * @param {Array|null} [options.drinksOverride=null] - Hypothetical drink slots
     *   (`[{itemHrid}, ...]`) to use instead of the live/saved action context's drinks. Only takes
     *   effect together with equipmentOverride.
     * @param {number|null} [options.skillLevelOverride=null] - Hypothetical skill level (e.g. a
     *   Simulator "Level" field) instead of the character's real current level for this skill.
     * @param {{hrid: string, level: number}|null} [options.houseRoomLevelOverride=null] - Hypothetical
     *   level for one specific house room (e.g. the Skilling Optimizer scoring "what if this room were
     *   level+1"), substituted in place of that room's live level. Every other room's live level (and
     *   every other efficiency source) is unaffected - never mutates real dataManager state.
     * @returns {Object} Efficiency context with all computed values
     */
    function getActionEfficiencyContext(actionDetails, options = {}) {
        const {
            isProduction = false,
            gameData = null,
            communityEfficiency = 0,
            actionContextOverride = null,
            equipmentOverride = null,
            drinksOverride = null,
            skillLevelOverride = null,
            houseRoomLevelOverride = null,
        } = options;

        const skills = dataManager.getSkills();
        // A hypothetical scenario (Optimizer/Simulator) supplies its own equipment+drinks and must
        // never fall through to resolveActionContext()'s live/saved resolution - that would silently
        // mix real character state into a what-if calculation.
        const isHypothetical = equipmentOverride != null || drinksOverride != null;
        const { equipment, drinks: drinkSlots } = actionContextOverride
            ? actionContextOverride
            : isHypothetical
              ? { equipment: equipmentOverride ?? new Map(), drinks: drinksOverride ?? [] }
              : resolveActionContext(actionDetails.type);
        const itemDetailMap = gameData?.itemDetailMap ?? dataManager.getInitClientData()?.itemDetailMap ?? {};

        // Drink concentration
        const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);

        // Action time (nanoseconds → seconds)
        const baseTimePerActionSec = actionDetails.baseTimeCost / 1e9;
        const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap);
        const personalSpeedBonus = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/action_speed');

        const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionDetails.type] || [];
        const guildSpeedBonus = guildBuffs.reduce(
            (sum, b) => (b.typeHrid === '/buff_types/action_speed' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
            0
        );
        const guildEfficiency = guildBuffs.reduce(
            (sum, b) =>
                b.typeHrid === '/buff_types/efficiency' ? sum + ((b.flatBoost || 0) + (b.ratioBoost || 0)) * 100 : sum,
            0
        );

        const actionTime = baseTimePerActionSec / (1 + speedBonus + personalSpeedBonus + guildSpeedBonus);

        // Skill level
        const baseRequirement = actionDetails.levelRequirement?.level || 1;
        const skillHrid = actionDetails.levelRequirement?.skillHrid;
        let skillLevel = baseRequirement;
        if (skillLevelOverride != null) {
            skillLevel = skillLevelOverride;
        } else if (skills) {
            for (const skill of skills) {
                if (skill.skillHrid === skillHrid) {
                    skillLevel = skill.level;
                    break;
                }
            }
        }

        // Tea bonuses (shared by both paths)
        const teaSkillLevelBonus = parseTeaSkillLevelBonus(
            actionDetails.type,
            drinkSlots,
            itemDetailMap,
            drinkConcentration
        );
        const teaEfficiency = parseTeaEfficiency(actionDetails.type, drinkSlots, itemDetailMap, drinkConcentration);
        const processingBonus = GATHERING_TYPES.includes(actionDetails.type)
            ? parseProcessingBonus(drinkSlots, itemDetailMap, drinkConcentration) +
              dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/processing')
            : 0;
        const gourmetBonus = PRODUCTION_TYPES.includes(actionDetails.type)
            ? parseGourmetBonus(drinkSlots, itemDetailMap, drinkConcentration) +
              dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/gourmet')
            : 0;

        // Equipment efficiency
        const equipmentEfficiency = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap);
        const equipmentEfficiencyItems = parseEquipmentEfficiencyBreakdown(equipment, actionDetails.type, itemDetailMap);
        const achievementEfficiency =
            dataManager.getAchievementBuffFlatBoost(actionDetails.type, '/buff_types/efficiency') * 100;
        const personalEfficiency = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/efficiency') * 100;

        // Production-specific: artisan bonus, action level bonus, house via calculateHouseEfficiency
        // Gathering-specific: house via inline houseRooms loop
        let artisanBonus = 0;
        let actionLevelBonus = 0;
        let houseEfficiency = 0;

        if (isProduction) {
            artisanBonus = parseArtisanBonus(drinkSlots, itemDetailMap, drinkConcentration);
            actionLevelBonus = parseActionLevelBonus(drinkSlots, itemDetailMap, drinkConcentration);
            houseEfficiency = calculateHouseEfficiency(actionDetails.type, houseRoomLevelOverride);
        } else {
            // Gathering: compute house efficiency from houseRooms + houseRoomDetailMap
            const houseRooms = Array.from(dataManager.getHouseRooms().values());
            const initData = gameData ?? dataManager.getInitClientData();
            let overrideApplied = false;
            for (const room of houseRooms) {
                const roomDetail = initData?.houseRoomDetailMap?.[room.houseRoomHrid];
                if (!roomDetail?.usableInActionTypeMap?.[actionDetails.type]) continue;
                if (houseRoomLevelOverride?.hrid === room.houseRoomHrid) {
                    houseEfficiency += houseRoomLevelOverride.level * 1.5;
                    overrideApplied = true;
                } else {
                    houseEfficiency += (room.level || 0) * 1.5;
                }
            }
            // The overridden room may not appear in the live map at all yet (e.g. currently level 0).
            if (houseRoomLevelOverride && !overrideApplied) {
                const overrideRoomDetail = initData?.houseRoomDetailMap?.[houseRoomLevelOverride.hrid];
                if (overrideRoomDetail?.usableInActionTypeMap?.[actionDetails.type]) {
                    houseEfficiency += houseRoomLevelOverride.level * 1.5;
                }
            }
        }

        // Gathering-only: gathering quantity bonuses
        let totalGathering = 0;
        let gatheringDetails = null;

        if (!isProduction && GATHERING_TYPES.includes(actionDetails.type)) {
            const gatheringTea = parseGatheringBonus(drinkSlots, itemDetailMap, drinkConcentration);
            const communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/gathering_quantity');
            const communityGathering = communityBuffLevel ? 0.2 + (communityBuffLevel - 1) * 0.005 : 0;
            const achievementGathering = dataManager.getAchievementBuffFlatBoost(
                actionDetails.type,
                '/buff_types/gathering'
            );
            const personalGathering = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/gathering');
            totalGathering = gatheringTea + communityGathering + achievementGathering + personalGathering;
            gatheringDetails = { gatheringTea, communityGathering, achievementGathering, personalGathering };
        }

        // Build efficiency breakdown
        const efficiencyBreakdown = calculateEfficiencyBreakdown({
            requiredLevel: baseRequirement,
            skillLevel,
            teaSkillLevelBonus,
            actionLevelBonus,
            houseEfficiency,
            equipmentEfficiency,
            teaEfficiency,
            communityEfficiency,
            achievementEfficiency,
            personalEfficiency,
            guildEfficiency,
        });

        const efficiencyMultiplier = calculateEfficiencyMultiplier(efficiencyBreakdown.totalEfficiency);

        return {
            // Equipment / drinks
            equipment,
            drinkSlots,
            drinkConcentration,
            itemDetailMap,
            // Timing
            actionTime,
            speedBonus,
            personalSpeedBonus,
            guildSpeedBonus,
            baseTimePerActionSec,
            // Skill
            skillLevel,
            baseRequirement,
            // Tea bonuses
            teaSkillLevelBonus,
            teaEfficiency,
            processingBonus,
            gourmetBonus,
            // Equipment efficiency
            equipmentEfficiency,
            equipmentEfficiencyItems,
            achievementEfficiency,
            personalEfficiency,
            guildEfficiency,
            // Production-only (zero for gathering)
            artisanBonus,
            actionLevelBonus,
            houseEfficiency,
            communityEfficiency,
            // Gathering-only (zero/null for production)
            totalGathering,
            gatheringDetails,
            // Final efficiency results
            efficiencyBreakdown,
            efficiencyMultiplier,
        };
    }

    var efficiency = {
        stackAdditive,
        calculateEfficiencyMultiplier,
        calculateEfficiencyBreakdown,
        getActionEfficiencyContext,
    };

    var efficiency$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateEfficiencyBreakdown: calculateEfficiencyBreakdown,
        calculateEfficiencyMultiplier: calculateEfficiencyMultiplier,
        default: efficiency,
        getActionEfficiencyContext: getActionEfficiencyContext,
        stackAdditive: stackAdditive
    });

    /**
     * Static client data is replaced as a unit on a new init_client_data payload.
     * Share its reverse lookups across features without retaining obsolete maps.
     * Prices, equipment, buffs and localized names are resolved by each caller.
     */
    const indexes = new WeakMap();
    const gatheringTypes = new Set(['/action_types/foraging', '/action_types/woodcutting', '/action_types/milking']);

    function getIndex(actions) {
        if (!actions || typeof actions !== 'object') return null;
        const existing = indexes.get(actions);
        if (existing) return existing;

        const all = new Map();
        const primary = new Map();
        const gathering = new Map();
        for (const [actionHrid, action] of Object.entries(actions)) {
            if (!action) continue;
            // Preserve the insertion order and first matching slot of the original
            // scans. A secondary output can precede another recipe's primary output.
            const outputs = action.outputItems;
            for (let slot = 0; slot < (outputs?.length ?? 0); slot++) {
                const output = outputs[slot];
                if (!output?.itemHrid) continue;
                const recipe = { actionHrid, action, output };
                if (!all.has(output.itemHrid)) all.set(output.itemHrid, recipe);
                if (slot === 0 && !primary.has(output.itemHrid)) primary.set(output.itemHrid, recipe);
            }

            if (!gatheringTypes.has(action.type)) continue;
            const seen = new Set();
            for (const table of [action.dropTable, action.rareDropTable]) {
                if (!Array.isArray(table)) continue;
                for (const drop of table) {
                    if (!drop?.itemHrid || seen.has(drop.itemHrid)) continue;
                    seen.add(drop.itemHrid);
                    let sources = gathering.get(drop.itemHrid);
                    if (!sources) {
                        sources = [];
                        gathering.set(drop.itemHrid, sources);
                    }
                    sources.push({ actionHrid, action, drop, isSolo: table === action.dropTable && drop.dropRate === 1 });
                }
            }
        }
        const index = { all, primary, gathering };
        if (all.size || gathering.size) indexes.set(actions, index);
        return index;
    }

    /**
     * Get the first production recipe in client order, or null for an unknown item.
     * @param {Object} actions - Current client actionDetailMap
     * @param {string} itemHrid - Output item
     * @param {boolean} [primaryOnly=false] - Restrict matches to the first output slot
     * @returns {{actionHrid: string, action: Object, output: Object}|null} Read-only source references
     */
    function findProductionRecipe(actions, itemHrid, primaryOnly = false) {
        const index = getIndex(actions);
        return (primaryOnly ? index?.primary : index?.all)?.get(itemHrid) ?? null;
    }

    /**
     * Find all gathering actions yielding an item, with normal drops taking precedence over rare ones.
     * @param {Object} actions - Current client actionDetailMap
     * @param {string} itemHrid - Dropped item
     * @returns {ReadonlyArray<{actionHrid: string, action: Object, drop: Object, isSolo: boolean}>} Read-only source references
     */
    function getGatheringSources(actions, itemHrid) {
        return getIndex(actions)?.gathering.get(itemHrid) ?? [];
    }

    var actionOutputIndex = /*#__PURE__*/Object.freeze({
        __proto__: null,
        findProductionRecipe: findProductionRecipe,
        getGatheringSources: getGatheringSources
    });

    /**
     * Custom Price Overrides
     * Manages user-defined buy/sell price overrides for profit calculations.
     * Overrides are stored in IndexedDB and cached in memory.
     */


    const STORAGE_KEY = 'Toolasha_customPriceOverrides';
    const EMPTY_OVERRIDES = Object.freeze({});

    /** @type {Object|null} In-memory cache of overrides */
    let overridesCache = null;
    let loadingOverrides = null;

    /**
     * Load overrides from storage into cache
     * @returns {Promise<Object>} The overrides object
     */
    async function loadOverrides() {
        if (overridesCache !== null) return overridesCache;

        loadingOverrides ??= readOverrides();
        return loadingOverrides;
    }

    async function readOverrides() {
        try {
            overridesCache = (await storage.getJSON(STORAGE_KEY, 'settings', {})) || {};
            return overridesCache;
        } finally {
            loadingOverrides = null;
        }
    }

    /**
     * Get all custom price overrides
     * @returns {Object} The overrides object (may be empty if not yet loaded)
     */
    function getCustomPriceOverrides() {
        if (overridesCache === null) {
            // Trigger async load but return empty for now
            loadOverrides();
            return EMPTY_OVERRIDES;
        }
        return overridesCache;
    }

    /**
     * Get all custom price overrides (async version, guaranteed loaded)
     * @returns {Promise<Object>} The overrides object
     */
    async function getCustomPriceOverridesAsync() {
        return loadOverrides();
    }

    /**
     * Get a custom price for a specific item, enhancement level, and transaction side.
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (default 0)
     * @param {string} side - Transaction side ('buy' or 'sell')
     * @returns {number|null} Custom price or null if no override exists
     */
    function getCustomPrice(itemHrid, enhancementLevel = 0, side = 'sell') {
        const overrides = getCustomPriceOverrides();
        const key = `${itemHrid}:${enhancementLevel}`;
        const override = overrides[key];
        if (!override) {
            return null;
        }
        const price = override[side];
        if (price === undefined || price === null || price === '') {
            return null;
        }
        return price;
    }

    /**
     * Set a custom price override for an item
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level
     * @param {number|null} buy - Buy price override (null to clear)
     * @param {number|null} sell - Sell price override (null to clear)
     */
    async function setCustomPriceOverride(itemHrid, enhancementLevel, buy, sell) {
        await loadOverrides();
        const overrides = { ...overridesCache };
        const key = `${itemHrid}:${enhancementLevel}`;

        const entry = {};
        if (buy !== null && buy !== undefined && buy !== '') {
            entry.buy = Number(buy);
        }
        if (sell !== null && sell !== undefined && sell !== '') {
            entry.sell = Number(sell);
        }

        if (Object.keys(entry).length === 0) {
            // Both empty — remove the override
            delete overrides[key];
        } else {
            overrides[key] = entry;
        }

        overridesCache = overrides;
        await storage.setJSON(STORAGE_KEY, overrides, 'settings', true);
    }

    /**
     * Remove a custom price override
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level
     */
    async function removeCustomPriceOverride(itemHrid, enhancementLevel) {
        await loadOverrides();
        const overrides = { ...overridesCache };
        const key = `${itemHrid}:${enhancementLevel}`;
        delete overrides[key];
        overridesCache = overrides;
        await storage.setJSON(STORAGE_KEY, overrides, 'settings', true);
    }

    /**
     * Initialize the module by loading overrides from storage
     */
    async function initCustomPriceOverrides() {
        await loadOverrides();
    }

    /**
     * Market Data Utility
     * Centralized access to market prices with smart pricing mode handling
     */


    // Track logged warnings to prevent console spam
    const loggedWarnings = new Set();

    /** Snapshot the inputs that affect price lookups with an explicit ask or bid mode. */
    function getMarketPriceCacheKey() {
        return [
            marketAPI.marketData,
            marketAPI.lastFetchTimestamp,
            marketAPI.pricePatchs,
            marketAPI.pricePatchRevision,
            marketValuesAPI.marketItemValues,
            config.getSetting('marketData_outlierGuardEnabled'),
            config.getSettingValue('marketData_outlierBandMultiplier', 3),
            getCustomPriceOverrides(),
        ];
    }

    /**
     * Get item price based on pricing mode and context
     * @param {string} itemHrid - Item HRID
     * @param {Object} options - Configuration options
     * @param {number} [options.enhancementLevel=0] - Enhancement level
     * @param {string} [options.mode] - Pricing mode ('ask'|'bid'|'average'). If not provided, uses context or user settings
     * @param {string} [options.context] - Context hint ('profit'|'networth'|null). Used to determine pricing mode from settings
     * @param {string} [options.side='sell'] - Transaction side ('buy'|'sell') - used with 'profit' context to determine correct price
     * @returns {number|null} Price in gold, or null if no market data
     */
    function getItemPrice(itemHrid, options = {}) {
        return resolveItemPrice$1(itemHrid, options).value;
    }

    /**
     * Resolve an item price along with whether the market-data outlier guard substituted it.
     * Same resolution logic/options as getItemPrice(), for callers that want to show a warning
     * icon when a live price was replaced by the reference market value.
     * @param {string} itemHrid
     * @param {Object} options - Same shape as getItemPrice()
     * @returns {{value: number|null, isOutlier: boolean}}
     */
    function getItemPriceOutlierInfo(itemHrid, options = {}) {
        return resolveItemPrice$1(itemHrid, options);
    }

    function resolveItemPrice$1(itemHrid, options = {}) {
        // Validate inputs
        if (!itemHrid || typeof itemHrid !== 'string') {
            return { value: null, isOutlier: false };
        }

        // Handle case where someone passes enhancementLevel as second arg (old API)
        if (typeof options === 'number') {
            options = { enhancementLevel: options };
        }

        // Ensure options is an object
        if (typeof options !== 'object' || options === null) {
            options = {};
        }

        const { enhancementLevel = 0, mode, context, side = 'sell' } = options;

        // Check for custom price override - a user-set price is never second-guessed
        const customPrice = getCustomPrice(itemHrid, enhancementLevel, side);
        if (customPrice !== null) {
            return { value: customPrice, isOutlier: false };
        }

        // Get raw price data from API
        const priceData = marketAPI.getPrice(itemHrid, enhancementLevel);

        if (!priceData) {
            return { value: null, isOutlier: false };
        }

        // Determine pricing mode
        const pricingMode = mode || getPricingMode(context, side);

        const resolveSide = (value) => {
            if (typeof value !== 'number' || value < 0) {
                return { value: null, isOutlier: false };
            }

            return marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, value);
        };

        // Validate pricing mode
        const validModes = ['ask', 'bid', 'average'];
        if (!validModes.includes(pricingMode)) {
            const warningKey = `mode:${pricingMode}`;
            if (!loggedWarnings.has(warningKey)) {
                console.warn(`[Market Data] Unknown pricing mode: ${pricingMode}, defaulting to ask`);
                loggedWarnings.add(warningKey);
            }
            return marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, priceData.ask || 0);
        }

        // Return price based on mode
        switch (pricingMode) {
            case 'ask':
                return resolveSide(priceData.ask);
            case 'bid':
                return resolveSide(priceData.bid);
            case 'average': {
                if (typeof priceData.ask !== 'number' || typeof priceData.bid !== 'number') {
                    return { value: null, isOutlier: false };
                }

                if (priceData.ask < 0 || priceData.bid < 0) {
                    return { value: null, isOutlier: false };
                }

                const askResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, priceData.ask);
                const bidResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, priceData.bid);
                return {
                    value: (askResult.value + bidResult.value) / 2,
                    isOutlier: askResult.isOutlier || bidResult.isOutlier,
                };
            }
            default:
                return resolveSide(priceData.ask);
        }
    }

    /**
     * Get all price variants for an item
     * @param {string} itemHrid - Item HRID
     * @param {number} [enhancementLevel=0] - Enhancement level
     * @returns {Object|null} Object with {ask, bid, average, askOutlier, bidOutlier} or null
     */
    function getItemPrices(itemHrid, enhancementLevel = 0) {
        const priceData = marketAPI.getPrice(itemHrid, enhancementLevel);

        if (!priceData) {
            return null;
        }

        const askResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, priceData.ask);
        const bidResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, priceData.bid);

        return {
            ask: askResult.value,
            bid: bidResult.value,
            average: (askResult.value + bidResult.value) / 2,
            askOutlier: askResult.isOutlier,
            bidOutlier: bidResult.isOutlier,
        };
    }

    /**
     * Format price with K/M/B suffixes
     * @param {number} amount - Amount to format
     * @param {Object} options - Formatting options
     * @param {number} [options.decimals=1] - Number of decimal places
     * @param {boolean} [options.showZero=true] - Whether to show '0' for zero values
     * @returns {string} Formatted price string
     */
    function formatPrice(amount, options = {}) {
        const { decimals = 1, showZero = true } = options;

        if (amount === null || amount === undefined) {
            return '--';
        }

        if (amount === 0) {
            return showZero ? '0' : '--';
        }

        const absAmount = Math.abs(amount);
        const sign = amount < 0 ? '-' : '';

        if (absAmount >= 1_000_000_000) {
            return `${sign}${formatFixed(absAmount / 1_000_000_000, decimals)}B`;
        } else if (absAmount >= 1_000_000) {
            return `${sign}${formatFixed(absAmount / 1_000_000, decimals)}M`;
        } else if (absAmount >= 1_000) {
            return `${sign}${formatFixed(absAmount / 1_000, decimals)}K`;
        } else {
            return `${sign}${formatFixed(absAmount, decimals)}`;
        }
    }

    /**
     * Determine pricing mode from context and user settings
     * @param {string} [context] - Context hint ('profit'|'networth'|null)
     * @param {string} [side='sell'] - Transaction side ('buy'|'sell') - used with 'profit' context
     * @returns {string} Pricing mode ('ask'|'bid'|'average')
     */
    function getPricingMode(context, side = 'sell') {
        // If no context, default to 'ask'
        if (!context) {
            return 'ask';
        }

        // Validate context is a string
        if (typeof context !== 'string') {
            return 'ask';
        }

        // Get pricing mode from settings based on context
        switch (context) {
            case 'profit': {
                const profitMode = config.getSettingValue('profitCalc_pricingMode');

                // Convert profit calculation modes to price types based on transaction side
                // Conservative: Ask/Bid (instant buy materials, instant sell output)
                // Hybrid: Ask/Ask (instant buy materials, patient sell output)
                // Optimistic: Bid/Ask (patient buy materials, patient sell output)
                // Patient Buy: Bid/Bid (patient buy materials, instant sell output)
                let selectedPriceType;
                switch (profitMode) {
                    case 'conservative':
                        selectedPriceType = side === 'buy' ? 'ask' : 'bid';
                        break;
                    case 'hybrid':
                        selectedPriceType = 'ask'; // Ask for both buy and sell
                        break;
                    case 'optimistic':
                        selectedPriceType = side === 'buy' ? 'bid' : 'ask';
                        break;
                    case 'patientBuy':
                        selectedPriceType = 'bid'; // Bid for both buy and sell
                        break;
                    default:
                        selectedPriceType = 'ask';
                }
                return selectedPriceType;
            }
            case 'networth': {
                return config.getSettingValue('networth_pricingMode') || 'ask';
            }
            default: {
                const warningKey = `context:${context}`;
                if (!loggedWarnings.has(warningKey)) {
                    console.warn(`[Market Data] Unknown context: ${context}, defaulting to ask`);
                    loggedWarnings.add(warningKey);
                }
                return 'ask';
            }
        }
    }

    /**
     * Get prices for multiple items in batch
     * @param {Array<{itemHrid: string, enhancementLevel?: number}>} items - Array of items to price
     * @param {Object} options - Configuration options
     * @param {string} [options.mode] - Pricing mode ('ask'|'bid'|'average')
     * @param {string} [options.context] - Context hint ('profit'|'networth'|null)
     * @param {string} [options.side='sell'] - Transaction side ('buy'|'sell')
     * @returns {Map<string, number>} Map of itemHrid+enhancementLevel to price
     */
    function getItemPricesBatch(items, options = {}) {
        const result = new Map();

        for (const item of items) {
            const key = `${item.itemHrid}:${item.enhancementLevel || 0}`;
            const price = getItemPrice(item.itemHrid, {
                enhancementLevel: item.enhancementLevel || 0,
                mode: options.mode,
                context: options.context,
                side: options.side,
            });

            if (price !== null) {
                result.set(key, price);
            }
        }

        return result;
    }

    var marketData = {
        getItemPrice,
        getItemPriceOutlierInfo,
        getItemPrices,
        formatPrice,
        getPricingMode,
        getItemPricesBatch,
    };

    var marketData$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        default: marketData,
        formatPrice: formatPrice,
        getCustomPrice: getCustomPrice,
        getCustomPriceOverrides: getCustomPriceOverrides,
        getCustomPriceOverridesAsync: getCustomPriceOverridesAsync,
        getItemPrice: getItemPrice,
        getItemPriceOutlierInfo: getItemPriceOutlierInfo,
        getItemPrices: getItemPrices,
        getItemPricesBatch: getItemPricesBatch,
        getMarketPriceCacheKey: getMarketPriceCacheKey,
        getPricingMode: getPricingMode,
        initCustomPriceOverrides: initCustomPriceOverrides,
        removeCustomPriceOverride: removeCustomPriceOverride,
        setCustomPriceOverride: setCustomPriceOverride
    });

    /**
     * Game i18n Bridge
     *
     * Obtains the game's i18next instance from the React fiber tree and provides
     * locale-independent translation of game data names (items, actions, monsters,
     * skills, etc.). Falls back to the English name when the i18n instance is
     * unavailable or the key is missing.
     */

    let cachedI18n = null;
    let missingRoot = null;

    /**
     * Walk the React fiber tree from #root to find the i18next instance.
     * @returns {import('i18next').i18n | null}
     */
    function getGameI18n() {
        if (cachedI18n) return cachedI18n;
        if (typeof document === 'undefined') return null;

        const root = document.getElementById('root');
        const fiber = root?._reactRootContainer?.current || root?._reactRootContainer?._internalRoot?.current;
        if (!fiber || fiber === missingRoot) return null;

        const stack = [fiber];
        while (stack.length > 0) {
            const f = stack.pop();
            if (!f) continue;
            try {
                const props = f.memoizedProps || {};
                if (props.i18n && typeof props.i18n.t === 'function') {
                    cachedI18n = props.i18n;
                    return cachedI18n;
                }
                if (props.value?.i18n && typeof props.value.i18n.t === 'function') {
                    cachedI18n = props.value.i18n;
                    return cachedI18n;
                }
            } catch (error) {
                console.error('[GameI18n] Fiber access error during tree walk:', error);
            }
            if (f.sibling) stack.push(f.sibling);
            if (f.child) stack.push(f.child);
        }

        // A single render can ask for thousands of item names before the game provides
        // its translator. Retry after this synchronous pass or as soon as the root changes.
        missingRoot = fiber;
        queueMicrotask(() => {
            missingRoot = null;
        });
        return null;
    }

    /**
     * Translate a game data name via the game's i18next instance.
     * @param {string} namespace - i18n namespace (e.g. 'itemNames')
     * @param {string} hrid - Game data HRID (e.g. '/items/abyssal_essence')
     * @param {string} [fallback=''] - English name to fall back to
     * @returns {string} Translated name or fallback
     */
    function translateGameName(namespace, hrid, fallback = '') {
        if (!hrid) return fallback;
        const i18n = getGameI18n();
        if (!i18n) return fallback;

        const key = `${namespace}.${hrid}`;
        try {
            const translated = i18n.t(key);
            // i18next returns the key itself when no translation exists
            if (translated === key) return fallback;
            return translated;
        } catch (error) {
            console.error('[GameI18n] i18n.t() failed for key:', key, error);
            return fallback;
        }
    }

    const getItemName = (hrid, fallback = '') => translateGameName('itemNames', hrid, fallback);

    /**
     * Game Data Lookup Utilities
     *
     * Centralized functions for resolving display names to HRIDs, plus locale-independent
     * resolution via icon sprite references (see below) - prefer the sprite-based functions
     * over the name-based ones wherever a `<use>` element is reachable, since display names are
     * translated client-side and the name-based functions below only ever match the client's
     * English-language data, silently failing on any other game locale.
     */


    /**
     * Get the coin cost of an item from the in-game shop.
     * Returns 0 if the item is not available in the shop or not purchasable with coins.
     * @param {string} itemHrid - Item HRID
     * @returns {number} Coin cost, or 0 if not available in shop
     */
    function getShopCoinCost(itemHrid) {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.shopItemDetailMap) return 0;

        for (const shopItem of Object.values(gameData.shopItemDetailMap)) {
            if (shopItem.itemHrid === itemHrid) {
                if (shopItem.costs && shopItem.costs.length > 0) {
                    const coinCost = shopItem.costs.find((cost) => cost.itemHrid === '/items/coin');
                    if (coinCost) {
                        return coinCost.count;
                    }
                }
            }
        }

        return 0;
    }

    /**
     * Enhancement Calculator
     *
     * Uses Markov Chain matrix math to calculate exact expected values for enhancement attempts.
     * Based on the original MWI Tools Enhancelate() function.
     *
     * Math.js library is loaded via userscript @require header.
     */


    let warnedMathJsMissing = false;

    /**
     * math.js is loaded via the userscript's `@require` header from an external CDN, not bundled -
     * a blocked/failed fetch (ad blocker, DNS filtering, offline CDN) leaves the global `math` object
     * undefined. Every caller of calculateEnhancement() already wraps it in try/catch and treats a
     * thrown error the same as "no data available", which silently degrades enhancement time/cost/XP
     * displays to 0 or hidden instead of surfacing the real cause. Call this before touching `math` so
     * that failure is at least logged once with an actionable message.
     * @returns {boolean}
     */
    function isMathJsAvailable() {
        if (typeof math !== 'undefined') return true;
        if (!warnedMathJsMissing) {
            warnedMathJsMissing = true;
            console.error(
                '[Toolasha] math.js failed to load (required for enhancement calculations). ' +
                    'Enhancement time/cost/XP estimates will be unavailable. This is usually caused by an ' +
                    'ad blocker or network filter blocking cdnjs.cloudflare.com.'
            );
        }
        return false;
    }

    /**
     * Base success rates by enhancement level (before bonuses)
     */
    const BASE_SUCCESS_RATES = [
        50, // +1
        45, // +2
        45, // +3
        40, // +4
        40, // +5
        40, // +6
        35, // +7
        35, // +8
        35, // +9
        35, // +10
        30, // +11
        30, // +12
        30, // +13
        30, // +14
        30, // +15
        30, // +16
        30, // +17
        30, // +18
        30, // +19
        30, // +20
    ];

    /**
     * Calculate total success rate bonus multiplier
     * @param {Object} params - Enhancement parameters
     * @param {number} params.enhancingLevel - Effective enhancing level (base + tea bonus)
     * @param {number} params.toolBonus - Tool success bonus % (already includes equipment + house bonus)
     * @param {number} params.itemLevel - Item level being enhanced
     * @returns {number} Success rate multiplier (e.g., 1.0519 = 105.19% of base rates)
     */
    function calculateSuccessMultiplier(params) {
        const { enhancingLevel, toolBonus, itemLevel } = params;

        // Total bonus calculation
        // toolBonus already includes equipment + house success bonus from config
        // We only need to add level advantage here

        let totalBonus;

        if (enhancingLevel >= itemLevel) {
            // Above or at item level: +0.05% per level above item level
            const levelAdvantage = 0.05 * (enhancingLevel - itemLevel);
            totalBonus = 1 + (toolBonus + levelAdvantage) / 100;
        } else {
            // Below item level: Penalty based on level deficit
            totalBonus = 1 - 0.5 * (1 - enhancingLevel / itemLevel) + toolBonus / 100;
        }

        return totalBonus;
    }

    /**
     * Calculate the expected success chance for a single enhancement attempt, without the Markov
     * chain machinery calculateEnhancement() needs (no math.js dependency) - just the base rate for
     * this level scaled by the success multiplier. Used to compare an attempt's actual outcome
     * against the chance the game modeled for it (Enhancing Luck).
     * @param {number} level - Current enhancement level being attempted (0-indexed, e.g. 0 = a +0→+1 attempt)
     * @param {number} enhancingLevel - Effective enhancing level (base + tea bonus)
     * @param {number} toolBonus - Tool success bonus % (already includes equipment + house bonus)
     * @param {number} itemLevel - Item level being enhanced
     * @returns {number|null} Success chance in [0, 1], or null if this level has no base rate (e.g. beyond +20)
     */
    function calculateSingleLevelSuccessChance(level, enhancingLevel, toolBonus, itemLevel) {
        const baseRate = BASE_SUCCESS_RATES[level];
        if (baseRate === undefined) {
            return null;
        }

        const successMultiplier = calculateSuccessMultiplier({ enhancingLevel, toolBonus, itemLevel });
        return Math.max(0, Math.min(1, (baseRate / 100) * successMultiplier));
    }

    /**
     * Calculate per-action time for enhancement
     * Simple calculation that doesn't require Markov chain analysis
     * @param {number} enhancingLevel - Effective enhancing level (includes tea bonus)
     * @param {number} itemLevel - Item level being enhanced
     * @param {number} speedBonus - Speed bonus % (for action time calculation)
     * @returns {number} Per-action time in seconds
     */
    function calculatePerActionTime(enhancingLevel, itemLevel, speedBonus = 0) {
        const baseActionTime = 12; // seconds
        let speedMultiplier;

        if (enhancingLevel > itemLevel) {
            // Above item level: Get speed bonus from level advantage + equipment + house
            // Note: speedBonus already includes house level bonus (1% per level)
            speedMultiplier = 1 + (enhancingLevel - itemLevel + speedBonus) / 100;
        } else {
            // Below item level: Only equipment + house speed bonus
            // Note: speedBonus already includes house level bonus (1% per level)
            speedMultiplier = 1 + speedBonus / 100;
        }

        return Math.max(MIN_ACTION_TIME_SECONDS, baseActionTime / speedMultiplier);
    }

    /**
     * Calculate enhancement statistics using Markov Chain matrix inversion
     * @param {Object} params - Enhancement parameters
     * @param {number} params.enhancingLevel - Effective enhancing level (includes tea bonus)
     * @param {number} params.houseLevel - Observatory house room level (used for speed calculation only)
     * @param {number} params.toolBonus - Tool success bonus % (already includes equipment + house success bonus from config)
     * @param {number} params.speedBonus - Speed bonus % (for action time calculation)
     * @param {number} params.itemLevel - Item level being enhanced
     * @param {number} params.targetLevel - Target enhancement level (1-20)
     * @param {number} params.startLevel - Starting enhancement level (0-19, default 0)
     * @param {number} params.protectFrom - Start using protection items at this level (0 = never)
     * @param {boolean} params.blessedTea - Whether Blessed Tea is active (1% double jump)
     * @param {number} params.guzzlingBonus - Drink concentration multiplier (1.0 = no bonus, scales blessed tea)
     * @returns {Object} Enhancement statistics
     */
    function calculateEnhancement(params) {
        const {
            enhancingLevel,
            _houseLevel,
            toolBonus,
            speedBonus = 0,
            itemLevel,
            targetLevel,
            startLevel = 0,
            protectFrom = 0,
            blessedTea = false,
            guzzlingBonus = 1.0,
        } = params;

        if (!isMathJsAvailable()) {
            const error = new Error('math.js is not loaded');
            error.code = 'MATH_JS_UNAVAILABLE';
            throw error;
        }

        // Validate inputs
        if (targetLevel < 1 || targetLevel > 20) {
            throw new Error('Target level must be between 1 and 20');
        }
        if (!Number.isInteger(startLevel) || startLevel < 0 || startLevel >= targetLevel) {
            throw new Error('Start level must be an integer between 0 and target level - 1');
        }
        if (protectFrom < 0 || protectFrom > targetLevel) {
            throw new Error('Protection level must be between 0 and target level');
        }

        // Calculate success rate multiplier
        const successMultiplier = calculateSuccessMultiplier({
            enhancingLevel,
            toolBonus,
            itemLevel,
        });

        // States are enhancement levels 0..targetLevel inclusive. A target of +20
        // therefore needs 21 states; the previous fixed 20×20 matrix wrote outside
        // its bounds at the top level.
        const markov = math.zeros(targetLevel + 1, targetLevel + 1);

        for (let i = 0; i < targetLevel; i++) {
            const baseSuccessRate = BASE_SUCCESS_RATES[i] / 100.0;
            const successChance = Math.max(0, Math.min(1, baseSuccessRate * successMultiplier));

            // Where do we go on failure?
            // Protection only applies when protectFrom > 0 AND we're at or above that level
            const failureDestination = protectFrom > 0 && i >= protectFrom ? i - 1 : 0;

            if (blessedTea) {
                // Blessed Tea: 1% base chance to jump +2, scaled by guzzling bonus.
                // Reaching or overshooting the requested target is the same absorbing
                // completion. At target - 1 both success branches therefore merge.
                const skipRatio = Math.max(0, Math.min(1, 0.01 * guzzlingBonus));
                const skipChance = successChance * skipRatio;
                const remainingSuccess = successChance - skipChance;
                const normalDestination = Math.min(targetLevel, i + 1);
                const skipDestination = Math.min(targetLevel, i + 2);

                if (normalDestination === skipDestination) {
                    markov.set([i, normalDestination], successChance);
                } else {
                    markov.set([i, skipDestination], skipChance);
                    markov.set([i, normalDestination], remainingSuccess);
                }
                markov.set([i, failureDestination], 1 - successChance);
            } else {
                // Normal: Success goes to +1, failure goes to destination.
                markov.set([i, Math.min(targetLevel, i + 1)], successChance);
                markov.set([i, failureDestination], 1.0 - successChance);
            }
        }

        // Absorbing state at target level
        markov.set([targetLevel, targetLevel], 1.0);

        // Extract transient matrix Q (all states before target)
        const Q = markov.subset(math.index(math.range(0, targetLevel), math.range(0, targetLevel)));

        // Fundamental matrix: M = (I - Q)^-1
        const I = math.identity(targetLevel);
        const M = math.inv(math.subtract(I, Q));

        // Expected attempts from startLevel to target. A failure can send an
        // already-enhanced item below its starting level (usually back to +0), so
        // every transient state must be counted, not only startLevel..targetLevel.
        let attempts = 0;
        for (let i = 0; i < targetLevel; i++) {
            attempts += M.get([startLevel, i]);
        }

        // Expected protection item uses
        let protects = 0;
        if (protectFrom > 0 && protectFrom < targetLevel) {
            for (let i = protectFrom; i < targetLevel; i++) {
                const timesAtLevel = M.get([startLevel, i]);
                const failureChance = markov.get([i, i - 1]);
                protects += timesAtLevel * failureChance;
            }
        }

        // Action time calculation
        const baseActionTime = 12; // seconds
        let speedMultiplier;

        if (enhancingLevel > itemLevel) {
            // Above item level: Get speed bonus from level advantage + equipment + house
            // Note: speedBonus already includes house level bonus (1% per level)
            speedMultiplier = 1 + (enhancingLevel - itemLevel + speedBonus) / 100;
        } else {
            // Below item level: Only equipment + house speed bonus
            // Note: speedBonus already includes house level bonus (1% per level)
            speedMultiplier = 1 + speedBonus / 100;
        }

        const perActionTime = Math.max(MIN_ACTION_TIME_SECONDS, baseActionTime / speedMultiplier);
        const totalTime = perActionTime * attempts;

        return {
            attempts: attempts, // Keep exact decimal value for calculations
            attemptsRounded: Math.round(attempts), // Rounded for display
            protectionCount: protects, // Keep decimal precision
            perActionTime: perActionTime,
            totalTime: totalTime,
            successMultiplier: successMultiplier,

            // Detailed success rates for each level
            successRates: BASE_SUCCESS_RATES.slice(0, targetLevel).map((base, i) => {
                return {
                    level: i + 1,
                    baseRate: base,
                    actualRate: Math.min(100, base * successMultiplier),
                };
            }),

            // Expected number of times each state is visited (from fundamental matrix M)
            visitCounts: Array.from({ length: targetLevel }, (_, i) => M.get([startLevel, i])),
        };
    }

    var enhancementCalculator = /*#__PURE__*/Object.freeze({
        __proto__: null,
        BASE_SUCCESS_RATES: BASE_SUCCESS_RATES,
        calculateEnhancement: calculateEnhancement,
        calculatePerActionTime: calculatePerActionTime,
        calculateSingleLevelSuccessChance: calculateSingleLevelSuccessChance,
        calculateSuccessMultiplier: calculateSuccessMultiplier,
        isMathJsAvailable: isMathJsAvailable
    });

    /**
     * Shared warning-icon helper
     * Produces the inline ⚠ markup used throughout Toolasha to flag estimated/overridden values,
     * matching the existing pattern (orange COLOR_WARNING span with a title tooltip).
     */


    /**
     * Build a bare ⚠ warning icon span with a tooltip.
     * @param {string} tooltipText
     * @returns {string} HTML string, e.g. `<span style="color: #ffa500;" title="...">⚠</span>`
     */
    function buildWarningIcon(tooltipText) {
        return `<span style="color: ${config.COLOR_WARNING};" title="${tooltipText}">⚠</span>`;
    }

    /**
     * Build the icon (with a leading space, ready to append after a displayed value) flagging that
     * a price was substituted by the market-data outlier guard, or an empty string when it wasn't.
     * @param {boolean} isOutlier
     * @returns {string}
     */
    function buildOutlierPriceWarningIcon(isOutlier) {
        if (!isOutlier) {
            return '';
        }
        return ' ' + buildWarningIcon(i18n.t('marketData.outlierPriceWarningTooltip'));
    }

    var warningIcon = /*#__PURE__*/Object.freeze({
        __proto__: null,
        buildOutlierPriceWarningIcon: buildOutlierPriceWarningIcon,
        buildWarningIcon: buildWarningIcon
    });

    /**
     * Untradable Cape Value
     *
     * Capes (Chance, Gatherer, Artificer, Culinary, Sinister), the Chimerical Quiver, the Enchanted
     * Cloak and their refined versions cannot be traded, so they never have a market price. Anything that prices a cape (alchemy profit, the
     * enhancement path, net worth, chest EV) would otherwise drop it or treat it as free by accident.
     * This module owns the single decision of what an unrefined cape's base value is: nothing (the
     * default, matching how the enhancement path already behaved) or the price of a Mirror of
     * Protection, which functions as a copy of any equipment.
     *
     * Refined and enhanced values are built on top of this base by the callers (base value + refinement
     * cost + average enhancement cost); see features/enhancement/untradable-cape-value.js.
     */


    const CAPE_BASE_VALUE_SETTING = 'untradableCapeBaseValue';
    const CAPE_BASE_VALUE_ZERO = 'zero';
    const CAPE_BASE_VALUE_MIRROR = 'mirror';

    const MIRROR_OF_PROTECTION_HRID = '/items/mirror_of_protection';
    // The Chimerical Quiver and Enchanted Cloak are the ranged and magic equivalents of the capes
    const CAPE_HRID_PATTERN = /^\/items\/[a-z]+_(cape|quiver|cloak)(_refined)?$/;
    const REFINED_CAPE_PATTERN = /_(cape|quiver|cloak)_refined$/;

    /**
     * @param {string} itemHrid
     * @returns {boolean} True for a cape that has no market because it cannot be traded
     */
    function isUntradableCape(itemHrid) {
        if (typeof itemHrid !== 'string' || !CAPE_HRID_PATTERN.test(itemHrid)) {
            return false;
        }
        return dataManager.getItemDetails(itemHrid)?.isTradable !== true;
    }

    /**
     * @param {string} itemHrid
     * @returns {boolean} True for the refined version of a cape
     */
    function isRefinedCape(itemHrid) {
        return typeof itemHrid === 'string' && REFINED_CAPE_PATTERN.test(itemHrid);
    }

    /**
     * Value assumed for one unrefined, unenhanced cape.
     * @param {'buy'|'sell'} [side='buy'] - Price side used when the Mirror of Protection is the stand-in
     * @returns {number} 0, or the Mirror of Protection price when the setting is on "mirror"
     */
    function getCapeBaseValue(side = 'buy') {
        if (config.getSettingValue(CAPE_BASE_VALUE_SETTING, CAPE_BASE_VALUE_ZERO) !== CAPE_BASE_VALUE_MIRROR) {
            return 0;
        }
        return getItemPrice(MIRROR_OF_PROTECTION_HRID, { context: 'profit', side }) || 0;
    }

    /**
     * Current setting value, for use in cache keys.
     * @returns {string}
     */
    function getCapeBaseValueMode() {
        return config.getSettingValue(CAPE_BASE_VALUE_SETTING, CAPE_BASE_VALUE_ZERO) === CAPE_BASE_VALUE_MIRROR
            ? CAPE_BASE_VALUE_MIRROR
            : CAPE_BASE_VALUE_ZERO;
    }

    /**
     * Enhancement Tooltip Module
     *
     * Provides enhancement analysis for item tooltips.
     * Calculates optimal enhancement path and total costs for reaching current enhancement level.
     *
     * This module is part of Phase 2 of Option D (Hybrid Approach):
     * - Enhancement panel: Shows 20-level enhancement table
     * - Item tooltips: Shows optimal path to reach current enhancement level
     */


    const _costCache = new Map();
    const _chainTimeCache = new Map();
    const _craftCostCache = new Map();

    let cachedActionMap;
    let cachedCharacterId;

    function clearCostCaches() {
        _costCache.clear();
        _chainTimeCache.clear();
        _craftCostCache.clear();
        cachedActionMap = null;
    }

    marketAPI.on(clearCostCaches);

    // A patch or character switch can invalidate previously computed costs and
    // chain times before the next price event. Keep lookups local to this bundle.
    function getCurrentRecipeData() {
        const gameData = dataManager.getInitClientData();
        const characterId = dataManager.getCurrentCharacterId?.();
        if (gameData?.actionDetailMap !== cachedActionMap || characterId !== cachedCharacterId) {
            clearCostCaches();
            cachedActionMap = gameData?.actionDetailMap;
            cachedCharacterId = characterId;
        }
        return gameData;
    }

    /**
     * Calculate production cost from crafting recipe
     * Matches original MWI Tools v25.0 getBaseItemProductionCost logic
     * @param {string} itemHrid
     * @param {'ask'|'bid'} [mode='ask'] - Pricing side to use for input materials
     * @private
     */
    function getProductionCost(itemHrid, mode = 'ask') {
        const gameData = getCurrentRecipeData();
        const cacheKey = `${itemHrid}|${mode}|${getCapeBaseValueMode()}`;
        if (_costCache.has(cacheKey)) return _costCache.get(cacheKey);
        const result = _computeProductionCost(itemHrid, mode, gameData);
        _costCache.set(cacheKey, result);
        return result;
    }

    function _computeProductionCost(itemHrid, mode, gameData) {
        const itemDetails = gameData?.itemDetailMap?.[itemHrid];

        if (!itemDetails || !itemDetails.name) {
            return 0;
        }

        const recipe = findProductionRecipe(gameData.actionDetailMap, itemHrid, true);
        if (!recipe) return 0;
        const { action, output } = recipe;
        const outputCount = output.count || 1;
        let totalPrice = 0;

        // Compute artisan tea reduction dynamically (same approach as material-calculator.js)
        let artisanBonus = 0;
        try {
            const equipment = dataManager.getEquipment();
            const itemDetailMap = gameData.itemDetailMap || {};
            const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);
            const activeDrinks = dataManager.getActionDrinkSlots(action.type);
            artisanBonus = parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);
        } catch {
            // Fall back to no reduction if data unavailable
        }

        // Sum up input material costs (artisan tea reduces material quantities, not upgrade items)
        if (action.inputItems) {
            for (const input of action.inputItems) {
                if (input.itemHrid === '/items/coin') {
                    totalPrice += input.count * (1 - artisanBonus);
                    continue;
                }
                let inputPrice = getItemPrice(input.itemHrid, { mode }) || 0;
                if (inputPrice === 0) {
                    inputPrice = getProductionCost(input.itemHrid, mode);
                }
                totalPrice += inputPrice * input.count * (1 - artisanBonus);
            }
        }

        // Add upgrade item cost if this is an upgrade recipe (not affected by artisan tea)
        // Use min(market, craft) so refined items reflect the cheapest way to obtain the base item
        if (action.upgradeItemHrid) {
            const upgradeMarketPrice = getItemPrice(action.upgradeItemHrid, { mode }) || 0;
            const upgradeCraftPrice = getProductionCost(action.upgradeItemHrid, mode);
            let upgradePrice;
            if (upgradeMarketPrice > 0 && upgradeCraftPrice > 0) {
                upgradePrice = Math.min(upgradeMarketPrice, upgradeCraftPrice);
            } else {
                upgradePrice = upgradeMarketPrice || upgradeCraftPrice;
            }
            // An untradable cape has no market and no recipe; it is worth what the cape setting assumes.
            if (!(upgradePrice > 0) && isUntradableCape(action.upgradeItemHrid)) {
                upgradePrice = getCapeBaseValue();
            }
            totalPrice += upgradePrice;
        }

        return totalPrice / outputCount;
    }

    /**
     * Skill Gear Detector
     *
     * Auto-detects gear and buffs from character equipment for any skill.
     * Originally designed for enhancing, now works generically for all skills.
     */


    /**
     * Detect best gear for a specific skill by equipment slot
     * @param {string} skillName - Skill name (e.g., 'enhancing', 'cooking', 'milking')
     * @param {Map} equipment - Character equipment map (equipped items only)
     * @param {Object} itemDetailMap - Item details map from init_client_data
     * @returns {Object} Best gear per slot with bonuses
     */
    function detectSkillGear(skillName, equipment, itemDetailMap) {
        const gear = {
            // Totals for calculations
            toolBonus: 0,
            speedBonus: 0,
            rareFindBonus: 0,
            experienceBonus: 0,
            actionExperienceBonus: 0,

            // Per-slot breakdown for display
            slotBreakdown: [],

            // Best items per slot for display
            toolSlot: null, // main_hand or two_hand
            bodySlot: null, // body
            legsSlot: null, // legs
            handsSlot: null, // hands
        };

        // Get items to scan - only use equipment map (already filtered to equipped items only)
        let itemsToScan = [];

        if (equipment) {
            // Scan only equipped items from equipment map
            itemsToScan = Array.from(equipment.values()).filter((item) => item && item.itemHrid);
        }

        // Track best item per slot (by item level, then enhancement level)
        const slotCandidates = {
            tool: [], // main_hand or two_hand or skill-specific tool
            body: [], // body
            legs: [], // legs
            hands: [], // hands
            neck: [], // neck (accessories have 5× multiplier)
            ring: [], // ring (accessories have 5× multiplier)
            earrings: [], // earrings (accessories have 5× multiplier)
            back: [], // back (capes)
            charm: [], // charm (5× multiplier)
        };

        // Dynamic stat names based on skill
        const successStat = `${skillName}Success`;
        const speedStat = `${skillName}Speed`;
        const rareFindStat = `${skillName}RareFind`;
        const experienceStat = `${skillName}Experience`;

        // Search all items for skill-related bonuses and group by slot
        for (const item of itemsToScan) {
            const itemDetails = itemDetailMap[item.itemHrid];
            if (!itemDetails?.equipmentDetail?.noncombatStats) {
                continue;
            }

            const stats = itemDetails.equipmentDetail.noncombatStats;
            const enhancementLevel = item.enhancementLevel || 0;
            const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
            const equipmentType = itemDetails.equipmentDetail.type;

            // Generic stat calculation: Loop over ALL stats and apply multiplier
            const allStats = {};
            for (const [statName, statValue] of Object.entries(stats)) {
                if (typeof statValue !== 'number') continue; // Skip non-numeric values
                allStats[statName] = statValue * 100 * multiplier;
            }

            // Check if item has any skill-related stats (including universal skills)
            const hasSkillStats =
                allStats[successStat] ||
                allStats[speedStat] ||
                allStats[rareFindStat] ||
                allStats[experienceStat] ||
                allStats.skillingSpeed ||
                allStats.skillingRareFind ||
                allStats.skillingExperience;

            if (!hasSkillStats) {
                continue;
            }

            // Calculate bonuses for this item (backward-compatible output)
            const itemBonuses = {
                item: item,
                itemDetails: itemDetails,
                itemLevel: itemDetails.itemLevel || 0,
                enhancementLevel: enhancementLevel,
                // Named bonuses (dynamic based on skill)
                toolBonus: allStats[successStat] || 0,
                speedBonus: (allStats[speedStat] || 0) + (allStats.skillingSpeed || 0), // Combine speed sources
                rareFindBonus: (allStats[rareFindStat] || 0) + (allStats.skillingRareFind || 0),
                experienceBonus: (allStats[experienceStat] || 0) + (allStats.skillingExperience || 0), // Combine experience sources
                actionExperienceBonus: allStats[experienceStat] || 0, // Multiplies with Wisdom
                // Generic access to all stats
                allStats: allStats,
            };

            // Group by slot
            // Tool slots: skill-specific tools (e.g., enhancing_tool, cooking_tool) plus main_hand/two_hand
            const skillToolType = `/equipment_types/${skillName}_tool`;
            if (
                equipmentType === skillToolType ||
                equipmentType === '/equipment_types/main_hand' ||
                equipmentType === '/equipment_types/two_hand'
            ) {
                slotCandidates.tool.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/body') {
                slotCandidates.body.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/legs') {
                slotCandidates.legs.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/hands') {
                slotCandidates.hands.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/neck') {
                slotCandidates.neck.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/ring') {
                slotCandidates.ring.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/earrings') {
                slotCandidates.earrings.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/back') {
                slotCandidates.back.push(itemBonuses);
            } else if (equipmentType === '/equipment_types/charm') {
                slotCandidates.charm.push(itemBonuses);
            }
        }

        // Select best item per slot (highest item level, then highest enhancement level)
        const selectBest = (candidates) => {
            if (candidates.length === 0) return null;

            return candidates.reduce((best, current) => {
                // Compare by item level first
                if (current.itemLevel > best.itemLevel) return current;
                if (current.itemLevel < best.itemLevel) return best;

                // If item levels are equal, compare by enhancement level
                if (current.enhancementLevel > best.enhancementLevel) return current;
                return best;
            });
        };

        const bestTool = selectBest(slotCandidates.tool);
        const bestBody = selectBest(slotCandidates.body);
        const bestLegs = selectBest(slotCandidates.legs);
        const bestHands = selectBest(slotCandidates.hands);
        const bestNeck = selectBest(slotCandidates.neck);
        const bestRing = selectBest(slotCandidates.ring);
        const bestEarrings = selectBest(slotCandidates.earrings);
        const bestBack = selectBest(slotCandidates.back);
        const bestCharm = selectBest(slotCandidates.charm);

        // Add bonuses from best items in each slot
        const addSlot = (best) => {
            if (!best) return;
            gear.toolBonus += best.toolBonus;
            gear.speedBonus += best.speedBonus;
            gear.rareFindBonus += best.rareFindBonus;
            gear.experienceBonus += best.experienceBonus;
            gear.actionExperienceBonus += best.actionExperienceBonus;
            gear.slotBreakdown.push({
                itemHrid: best.item?.itemHrid || best.itemDetails?.hrid || '',
                name: best.itemDetails.name,
                enhancementLevel: best.enhancementLevel,
                success: best.toolBonus,
                speed: best.speedBonus,
                rareFind: best.rareFindBonus,
                experience: best.experienceBonus,
            });
            return {
                itemHrid: best.item?.itemHrid || best.itemDetails?.hrid || '',
                name: best.itemDetails.name,
                enhancementLevel: best.enhancementLevel,
            };
        };

        gear.toolSlot = addSlot(bestTool) || null;
        gear.bodySlot = addSlot(bestBody) || null;
        gear.legsSlot = addSlot(bestLegs) || null;
        gear.handsSlot = addSlot(bestHands) || null;
        addSlot(bestNeck);
        addSlot(bestRing);
        addSlot(bestEarrings);
        addSlot(bestBack);
        addSlot(bestCharm);

        return gear;
    }

    /**
     * Detect active enhancing teas from drink slots
     * @param {Array} drinkSlots - Active drink slots for enhancing action type
     * @param {Object} itemDetailMap - Item details map from init_client_data
     * @returns {Object} Active teas { enhancing, superEnhancing, ultraEnhancing, blessed }
     */
    function detectEnhancingTeas(drinkSlots, _itemDetailMap) {
        const teas = {
            enhancing: false, // Enhancing Tea (+3 levels)
            superEnhancing: false, // Super Enhancing Tea (+6 levels)
            ultraEnhancing: false, // Ultra Enhancing Tea (+8 levels)
            blessed: false, // Blessed Tea (1% double jump)
        };

        if (!drinkSlots || drinkSlots.length === 0) {
            return teas;
        }

        // Tea HRIDs to check for
        const teaMap = {
            '/items/enhancing_tea': 'enhancing',
            '/items/super_enhancing_tea': 'superEnhancing',
            '/items/ultra_enhancing_tea': 'ultraEnhancing',
            '/items/blessed_tea': 'blessed',
        };

        for (const drink of drinkSlots) {
            if (!drink || !drink.itemHrid) continue;

            const teaKey = teaMap[drink.itemHrid];
            if (teaKey) {
                teas[teaKey] = true;
            }
        }

        return teas;
    }

    /**
     * Get enhancing tea level bonus
     * @param {Object} teas - Active teas from detectEnhancingTeas()
     * @returns {number} Total level bonus from teas
     */
    function getEnhancingTeaLevelBonus(teas) {
        // Teas don't stack - highest one wins
        if (teas.ultraEnhancing) return 8;
        if (teas.superEnhancing) return 6;
        if (teas.enhancing) return 3;

        return 0;
    }

    /**
     * Get enhancing tea speed bonus (base, before concentration)
     * @param {Object} teas - Active teas from detectEnhancingTeas()
     * @returns {number} Base speed bonus % from teas
     */
    function getEnhancingTeaSpeedBonus(teas) {
        // Teas don't stack - highest one wins
        // Base speed bonuses (before drink concentration):
        if (teas.ultraEnhancing) return 6; // +6% base
        if (teas.superEnhancing) return 4; // +4% base
        if (teas.enhancing) return 2; // +2% base

        return 0;
    }

    /**
     * Backward-compatible wrapper for enhancing gear detection
     * @param {Map} equipment - Character equipment map (equipped items only)
     * @param {Object} itemDetailMap - Item details map from init_client_data
     * @returns {Object} Best enhancing gear per slot with bonuses
     */
    function detectEnhancingGear(equipment, itemDetailMap) {
        return detectSkillGear('enhancing', equipment, itemDetailMap);
    }

    var enhancementGearDetector = /*#__PURE__*/Object.freeze({
        __proto__: null,
        detectEnhancingGear: detectEnhancingGear,
        detectEnhancingTeas: detectEnhancingTeas,
        detectSkillGear: detectSkillGear,
        getEnhancingTeaLevelBonus: getEnhancingTeaLevelBonus,
        getEnhancingTeaSpeedBonus: getEnhancingTeaSpeedBonus
    });

    /**
     * Combine Wisdom with Action Experience (skill-specific XP from equipment). The game multiplies
     * the two: (1 + wisdom) × (1 + action experience).
     * @param {number} wisdomPercent - Total Wisdom as a percentage (e.g. 20 for 20%)
     * @param {number} actionPercent - Total Action Experience as a percentage
     * @returns {number} XP multiplier
     */
    function combineExperienceMultiplier(wisdomPercent, actionPercent) {
        return (1 + (wisdomPercent || 0) / 100) * (1 + (actionPercent || 0) / 100);
    }

    /**
     * Enhancement Configuration Manager
     *
     * Combines auto-detected enhancing parameters with manual overrides from settings.
     * Provides single source of truth for enhancement simulator inputs.
     */


    /**
     * Get enhancing parameters (auto-detected or manual)
     * @returns {Object} Enhancement parameters for simulator
     */
    function getEnhancingParams() {
        const autoDetect = config.getSettingValue('enhanceSim_autoDetect', false);

        if (autoDetect) {
            return getAutoDetectedParams();
        } else {
            return getManualParams();
        }
    }

    /**
     * Get auto-detected enhancing parameters from character data
     * @returns {Object} Auto-detected parameters
     */
    function getAutoDetectedParams() {
        // Get character data
        const equipment = dataManager.getEquipment();
        const skills = dataManager.getSkills();
        const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};

        // Detect gear from equipped items only
        const gear = detectEnhancingGear(equipment, itemDetailMap);

        // Detect drink concentration from equipment (Guzzling Pouch)
        // IMPORTANT: Only scan equipped items, not entire inventory
        let drinkConcentration = 0;
        const itemsToScan = equipment ? Array.from(equipment.values()).filter((item) => item && item.itemHrid) : [];

        for (const item of itemsToScan) {
            const itemDetails = itemDetailMap[item.itemHrid];
            if (!itemDetails?.equipmentDetail?.noncombatStats?.drinkConcentration) continue;

            const concentration = itemDetails.equipmentDetail.noncombatStats.drinkConcentration;
            const enhancementLevel = item.enhancementLevel || 0;
            const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
            const scaledConcentration = concentration * 100 * multiplier;

            // Only keep the highest concentration (shouldn't have multiple, but just in case)
            if (scaledConcentration > drinkConcentration) {
                drinkConcentration = scaledConcentration;
            }
        }

        // Detect teas
        const teas = detectEnhancingTeas(drinkSlots);

        // Get tea level bonus (base, then scale with concentration)
        const baseTeaLevel = getEnhancingTeaLevelBonus(teas);
        const teaLevelBonus = baseTeaLevel > 0 ? baseTeaLevel * (1 + drinkConcentration / 100) : 0;

        // Get tea speed bonus (base, then scale with concentration)
        const baseTeaSpeed = getEnhancingTeaSpeedBonus(teas);
        const teaSpeedBonus = baseTeaSpeed > 0 ? baseTeaSpeed * (1 + drinkConcentration / 100) : 0;

        // Get tea wisdom bonus (base, then scale with concentration)
        // Wisdom Tea/Coffee provide 12% wisdom, scales with drink concentration
        let baseTeaWisdom = 0;
        if (drinkSlots && drinkSlots.length > 0) {
            for (const drink of drinkSlots) {
                if (!drink || !drink.itemHrid) continue;
                const drinkDetails = itemDetailMap[drink.itemHrid];
                if (!drinkDetails?.consumableDetail?.buffs) continue;

                const wisdomBuff = drinkDetails.consumableDetail.buffs.find(
                    (buff) => buff.typeHrid === '/buff_types/wisdom'
                );

                if (wisdomBuff && wisdomBuff.flatBoost) {
                    baseTeaWisdom += wisdomBuff.flatBoost * 100; // Convert to percentage
                }
            }
        }
        const teaWisdomBonus = baseTeaWisdom > 0 ? baseTeaWisdom * (1 + drinkConcentration / 100) : 0;

        // Get Enhancing skill level
        const enhancingSkill = skills?.find((s) => s.skillHrid === '/skills/enhancing');
        if (!enhancingSkill) {
            console.error('[EnhancementConfig] Skill not found: /skills/enhancing');
        }
        const enhancingLevel = enhancingSkill?.level || 1;

        // Get Observatory house room level (enhancing uses observatory, NOT laboratory!)
        const houseLevel = dataManager.getHouseRoomLevel('/house_rooms/observatory');

        // Calculate global house buffs from ALL house rooms
        // Rare Find: 0.2% base + 0.2% per level (per room, only if level >= 1)
        // Wisdom: 0.05% base + 0.05% per level (per room, only if level >= 1)
        const houseRooms = dataManager.getHouseRooms();
        let houseRareFindBonus = 0;
        let houseWisdomBonus = 0;

        for (const [_hrid, room] of houseRooms) {
            const level = room.level || 0;
            if (level >= 1) {
                // Each room: 0.2% per level (NOT 0.2% base + 0.2% per level)
                houseRareFindBonus += 0.2 * level;
                // Each room: 0.05% per level (NOT 0.05% base + 0.05% per level)
                houseWisdomBonus += 0.05 * level;
            }
        }

        // Get Enhancing Speed community buff level
        const communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
        // Formula: 20% base + 0.5% per level
        const communitySpeedBonus = communityBuffLevel > 0 ? 20 + (communityBuffLevel - 1) * 0.5 : 0;

        // Get Experience (Wisdom) community buff level
        const communityWisdomLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
        // Formula: 20% base + 0.5% per level (same as other community buffs)
        const communityWisdomBonus = communityWisdomLevel > 0 ? 20 + (communityWisdomLevel - 1) * 0.5 : 0;

        const achievementWisdomBonus =
            dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/wisdom') * 100;
        const achievementRareFindBonus =
            dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/rare_find') * 100;

        // Calculate total success rate bonus
        // Equipment + house + achievement
        const houseSuccessBonus = houseLevel * 0.05; // 0.05% per level for success
        const equipmentSuccessBonus = gear.toolBonus;
        const achievementSuccessBonus =
            dataManager.getAchievementBuffRatioBoost('/action_types/enhancing', '/buff_types/enhancing_success') * 100;
        const totalSuccessBonus = equipmentSuccessBonus + houseSuccessBonus + achievementSuccessBonus;

        // Calculate total speed bonus
        // Speed bonus (from equipment) + house bonus (1% per level) + community buff + tea speed
        const houseSpeedBonus = houseLevel * 1.0; // 1% per level for action speed
        const totalSpeedBonus = gear.speedBonus + houseSpeedBonus + communitySpeedBonus + teaSpeedBonus;

        // Calculate total experience bonus
        // Wisdom (equipment + house + tea + community + achievement), multiplied by Action Experience
        const actionExperience = gear.actionExperienceBonus || 0;
        const wisdomBonus =
            gear.experienceBonus -
            actionExperience +
            houseWisdomBonus +
            teaWisdomBonus +
            communityWisdomBonus +
            achievementWisdomBonus;
        const totalExperienceBonus = (combineExperienceMultiplier(wisdomBonus, actionExperience) - 1) * 100;

        // Calculate guzzling bonus multiplier (1.0 at level 0, scales with drink concentration)
        const guzzlingBonus = 1 + drinkConcentration / 100;

        return {
            // Core values for calculations
            enhancingLevel: enhancingLevel + teaLevelBonus, // Base level + tea bonus
            houseLevel: houseLevel,
            toolBonus: totalSuccessBonus, // Tool + house combined
            speedBonus: totalSpeedBonus, // Speed + house + community + tea combined
            rareFindBonus: gear.rareFindBonus + houseRareFindBonus + achievementRareFindBonus, // Rare find (equipment + house rooms + achievements)
            experienceBonus: totalExperienceBonus, // Experience (equipment + house + tea + community wisdom)
            guzzlingBonus: guzzlingBonus, // Drink concentration multiplier for blessed tea
            teas: teas,

            // Display info (for UI) - show best item per slot
            toolSlot: gear.toolSlot,
            bodySlot: gear.bodySlot,
            legsSlot: gear.legsSlot,
            handsSlot: gear.handsSlot,
            detectedTeaBonus: teaLevelBonus,
            communityBuffLevel: communityBuffLevel, // For display (speed)
            communitySpeedBonus: communitySpeedBonus, // For display
            communityWisdomLevel: communityWisdomLevel, // For display
            communityWisdomBonus: communityWisdomBonus, // For display
            achievementWisdomBonus: achievementWisdomBonus, // For display
            teaSpeedBonus: teaSpeedBonus, // For display
            teaWisdomBonus: teaWisdomBonus, // For display
            drinkConcentration: drinkConcentration, // For display
            houseRareFindBonus: houseRareFindBonus, // For display
            achievementRareFindBonus: achievementRareFindBonus, // For display
            houseWisdomBonus: houseWisdomBonus, // For display
            equipmentRareFind: gear.rareFindBonus, // For display
            equipmentExperience: gear.experienceBonus, // For display
            equipmentSuccessBonus: equipmentSuccessBonus, // For display
            houseSuccessBonus: houseSuccessBonus, // For display
            achievementSuccessBonus: achievementSuccessBonus, // For display
            equipmentSpeedBonus: gear.speedBonus, // For display
            houseSpeedBonus: houseSpeedBonus, // For display
            slotBreakdown: gear.slotBreakdown || [], // Per-item breakdown for display
        };
    }

    /**
     * Detect current character's enhancing gear and return values mapped to setting keys.
     * Used by settings UI to populate gear inputs when auto-detect is toggled on.
     * @returns {Object} Map of settingId → detected value
     */
    function getDetectedGearSettings() {
        const equipment = dataManager.getEquipment();
        const skills = dataManager.getSkills();
        const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');

        const result = {};

        // Enhancing level
        const enhancingSkill = skills?.find((s) => s.skillHrid === '/skills/enhancing');
        result.enhanceSim_enhancingLevel = enhancingSkill?.level || 1;

        // Observatory
        result.enhanceSim_houseLevel = dataManager.getHouseRoomLevel('/house_rooms/observatory');

        // Community buff
        const communityLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
        result.enhanceSim_communityBuff = { enabled: true, level: communityLevel };

        // Achievement
        const achievementBonus = dataManager.getAchievementBuffRatioBoost(
            '/action_types/enhancing',
            '/buff_types/enhancing_success'
        );
        result.enhanceSim_achievement = achievementBonus > 0;

        // Tea detection
        const teaMap = {
            '/items/ultra_enhancing_tea': 'ultra',
            '/items/super_enhancing_tea': 'super',
            '/items/enhancing_tea': 'basic',
        };
        let detectedTea = 'none';
        let hasBlessed = false;
        if (drinkSlots) {
            for (const drink of drinkSlots) {
                if (!drink?.itemHrid) continue;
                if (teaMap[drink.itemHrid]) detectedTea = teaMap[drink.itemHrid];
                if (drink.itemHrid === '/items/blessed_tea') hasBlessed = true;
            }
        }
        result.enhanceSim_tea = detectedTea;
        result.enhanceSim_blessedTea = hasBlessed;

        // Gear detection — match equipped items to known gear HRIDs
        const ENHANCER_HRIDS = {
            '/items/cheese_enhancer': 'cheese',
            '/items/verdant_enhancer': 'verdant',
            '/items/azure_enhancer': 'azure',
            '/items/burble_enhancer': 'burble',
            '/items/crimson_enhancer': 'crimson',
            '/items/rainbow_enhancer': 'rainbow',
            '/items/holy_enhancer': 'holy',
            '/items/celestial_enhancer': 'celestial',
        };
        const CAPE_HRIDS = {
            '/items/chance_cape': 'normal',
            '/items/chance_cape_refined': 'refined',
        };
        const CHARM_HRIDS = {
            '/items/trainee_enhancing_charm': 'trainee',
            '/items/basic_enhancing_charm': 'basic',
            '/items/advanced_enhancing_charm': 'advanced',
            '/items/expert_enhancing_charm': 'expert',
            '/items/master_enhancing_charm': 'master',
            '/items/grandmaster_enhancing_charm': 'grandmaster',
        };
        const FIXED_HRIDS = {
            '/items/enchanted_gloves': 'gloves',
            '/items/enhancers_top': 'top',
            '/items/enhancers_bottoms': 'bottoms',
            '/items/guzzling_pouch': 'guzzling',
        };
        const NECK_HRIDS = {
            '/items/philosophers_necklace': 'philo',
            '/items/necklace_of_speed': 'speed',
        };
        const RING_HRIDS = {
            '/items/philosophers_ring': 'philo',
            '/items/ring_of_rare_find': 'rarefind',
        };
        const EARRING_HRIDS = {
            '/items/philosophers_earrings': 'philo',
            '/items/earrings_of_rare_find': 'rarefind',
        };

        // Default all gear to disabled (not detected)
        result.enhanceSim_gear_enhancer = { enabled: false, tier: 'celestial', level: 0 };
        result.enhanceSim_gear_gloves = { enabled: false, level: 0 };
        result.enhanceSim_gear_top = { enabled: false, level: 0 };
        result.enhanceSim_gear_bottoms = { enabled: false, level: 0 };
        result.enhanceSim_gear_neck = { enabled: false, tier: 'philo', level: 0 };
        result.enhanceSim_gear_ring = { enabled: false, tier: 'philo', level: 0 };
        result.enhanceSim_gear_earring = { enabled: false, tier: 'philo', level: 0 };
        result.enhanceSim_gear_cape = { enabled: false, tier: 'normal', level: 0 };
        result.enhanceSim_gear_guzzling = { enabled: false, level: 0 };
        result.enhanceSim_gear_charm = { enabled: false, tier: 'grandmaster', level: 0 };

        if (equipment) {
            for (const item of equipment.values()) {
                if (!item?.itemHrid) continue;
                const hrid = item.itemHrid;
                const enhLevel = item.enhancementLevel || 0;

                if (ENHANCER_HRIDS[hrid]) {
                    result.enhanceSim_gear_enhancer = { enabled: true, tier: ENHANCER_HRIDS[hrid], level: enhLevel };
                } else if (CAPE_HRIDS[hrid]) {
                    result.enhanceSim_gear_cape = { enabled: true, tier: CAPE_HRIDS[hrid], level: enhLevel };
                } else if (CHARM_HRIDS[hrid]) {
                    result.enhanceSim_gear_charm = { enabled: true, tier: CHARM_HRIDS[hrid], level: enhLevel };
                } else if (NECK_HRIDS[hrid]) {
                    result.enhanceSim_gear_neck = { enabled: true, tier: NECK_HRIDS[hrid], level: enhLevel };
                } else if (RING_HRIDS[hrid]) {
                    result.enhanceSim_gear_ring = { enabled: true, tier: RING_HRIDS[hrid], level: enhLevel };
                } else if (EARRING_HRIDS[hrid]) {
                    result.enhanceSim_gear_earring = { enabled: true, tier: EARRING_HRIDS[hrid], level: enhLevel };
                } else if (FIXED_HRIDS[hrid]) {
                    const slot = FIXED_HRIDS[hrid];
                    result[`enhanceSim_gear_${slot}`] = { enabled: true, level: enhLevel };
                }
            }
        }

        return result;
    }

    /**
     * Get manual enhancing parameters from gear-based config settings
     * @returns {Object} Manual parameters
     */
    function getManualParams() {
        const getValue = (key, defaultValue) => {
            return config.getSettingValue(key, defaultValue);
        };

        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};

        // --- ENHANCING ---
        const houseLevel = getValue('enhanceSim_houseLevel', 8);
        const baseEnhancingLevel = getValue('enhanceSim_enhancingLevel', 140);

        // --- TEA ---
        const teaSelection = getValue('enhanceSim_tea', 'ultra');
        const teas = {
            enhancing: teaSelection === 'basic',
            superEnhancing: teaSelection === 'super',
            ultraEnhancing: teaSelection === 'ultra',
            blessed: getValue('enhanceSim_blessedTea', true),
        };
        const teaLevelBonus =
            teaSelection === 'ultra' ? 8 : teaSelection === 'super' ? 6 : teaSelection === 'basic' ? 3 : 0;
        const teaSpeedBonus =
            teaSelection === 'ultra' ? 6 : teaSelection === 'super' ? 4 : teaSelection === 'basic' ? 2 : 0;

        // --- GEAR ---
        const ENHANCER_TIERS = {
            cheese: '/items/cheese_enhancer',
            verdant: '/items/verdant_enhancer',
            azure: '/items/azure_enhancer',
            burble: '/items/burble_enhancer',
            crimson: '/items/crimson_enhancer',
            rainbow: '/items/rainbow_enhancer',
            holy: '/items/holy_enhancer',
            celestial: '/items/celestial_enhancer',
        };
        const CAPE_TIERS = {
            normal: '/items/chance_cape',
            refined: '/items/chance_cape_refined',
        };
        const CHARM_TIERS = {
            trainee: '/items/trainee_enhancing_charm',
            basic: '/items/basic_enhancing_charm',
            advanced: '/items/advanced_enhancing_charm',
            expert: '/items/expert_enhancing_charm',
            master: '/items/master_enhancing_charm',
            grandmaster: '/items/grandmaster_enhancing_charm',
        };
        const FIXED_GEAR = {
            gloves: '/items/enchanted_gloves',
            top: '/items/enhancers_top',
            bottoms: '/items/enhancers_bottoms',
            guzzling: '/items/guzzling_pouch',
        };
        const NECK_TIERS = {
            philo: '/items/philosophers_necklace',
            speed: '/items/necklace_of_speed',
        };
        const RING_TIERS = {
            philo: '/items/philosophers_ring',
            rarefind: '/items/ring_of_rare_find',
        };
        const EARRING_TIERS = {
            philo: '/items/philosophers_earrings',
            rarefind: '/items/earrings_of_rare_find',
        };

        // Helper to read compound gear setting
        const getGear = (key, defaults) => {
            const val = getValue(key, defaults);
            // Handle both object (new format) and missing/null
            if (val && typeof val === 'object') return val;
            return defaults;
        };

        // Calculate bonuses from each gear slot
        let equipmentSuccessBonus = 0;
        let equipmentSpeedBonus = 0;
        let equipmentRareFind = 0;
        let equipmentExperience = 0;
        let equipmentActionExperience = 0;
        let drinkConcentration = 0;
        const slotBreakdown = [];

        // Enhancer
        const enhancer = getGear('enhanceSim_gear_enhancer', { enabled: true, tier: 'celestial', level: 13 });
        if (enhancer.enabled) {
            const hrid = ENHANCER_TIERS[enhancer.tier] || ENHANCER_TIERS.celestial;
            const bonus = getGearSlotBonus(hrid, enhancer.level, itemDetailMap);
            equipmentSuccessBonus += bonus.success;
            equipmentSpeedBonus += bonus.speed;
            equipmentRareFind += bonus.rareFind;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Enhancer',
                enhancementLevel: enhancer.level,
                success: bonus.success,
                speed: bonus.speed,
                rareFind: bonus.rareFind,
                experience: bonus.experience,
            });
        }

        // Gloves
        const gloves = getGear('enhanceSim_gear_gloves', { enabled: true, level: 10 });
        if (gloves.enabled) {
            const bonus = getGearSlotBonus(FIXED_GEAR.gloves, gloves.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[FIXED_GEAR.gloves];
            slotBreakdown.push({
                name: details?.name || 'Gloves',
                enhancementLevel: gloves.level,
                success: 0,
                speed: bonus.speed,
                rareFind: 0,
                experience: bonus.experience,
            });
        }

        // Top
        const top = getGear('enhanceSim_gear_top', { enabled: true, level: 10 });
        if (top.enabled) {
            const bonus = getGearSlotBonus(FIXED_GEAR.top, top.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentRareFind += bonus.rareFind;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[FIXED_GEAR.top];
            slotBreakdown.push({
                name: details?.name || 'Top',
                enhancementLevel: top.level,
                success: 0,
                speed: bonus.speed,
                rareFind: bonus.rareFind,
                experience: bonus.experience,
            });
        }

        // Bottoms
        const bottoms = getGear('enhanceSim_gear_bottoms', { enabled: true, level: 10 });
        if (bottoms.enabled) {
            const bonus = getGearSlotBonus(FIXED_GEAR.bottoms, bottoms.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[FIXED_GEAR.bottoms];
            slotBreakdown.push({
                name: details?.name || 'Bottoms',
                enhancementLevel: bottoms.level,
                success: 0,
                speed: bonus.speed,
                rareFind: 0,
                experience: bonus.experience,
            });
        }

        // Neck
        const neck = getGear('enhanceSim_gear_neck', { enabled: true, tier: 'philo', level: 10 });
        if (neck.enabled) {
            const hrid = NECK_TIERS[neck.tier] || NECK_TIERS.philo;
            const bonus = getGearSlotBonus(hrid, neck.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentRareFind += bonus.rareFind;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Necklace',
                enhancementLevel: neck.level,
                success: 0,
                speed: bonus.speed,
                rareFind: bonus.rareFind,
                experience: bonus.experience,
            });
        }

        // Ring
        const ring = getGear('enhanceSim_gear_ring', { enabled: true, tier: 'philo', level: 10 });
        if (ring.enabled) {
            const hrid = RING_TIERS[ring.tier] || RING_TIERS.philo;
            const bonus = getGearSlotBonus(hrid, ring.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentRareFind += bonus.rareFind;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Ring',
                enhancementLevel: ring.level,
                success: 0,
                speed: bonus.speed,
                rareFind: bonus.rareFind,
                experience: bonus.experience,
            });
        }

        // Earring
        const earring = getGear('enhanceSim_gear_earring', { enabled: true, tier: 'philo', level: 10 });
        if (earring.enabled) {
            const hrid = EARRING_TIERS[earring.tier] || EARRING_TIERS.philo;
            const bonus = getGearSlotBonus(hrid, earring.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentRareFind += bonus.rareFind;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Earrings',
                enhancementLevel: earring.level,
                success: 0,
                speed: bonus.speed,
                rareFind: bonus.rareFind,
                experience: bonus.experience,
            });
        }

        // Cape
        const cape = getGear('enhanceSim_gear_cape', { enabled: true, tier: 'normal', level: 5 });
        if (cape.enabled) {
            const hrid = CAPE_TIERS[cape.tier] || CAPE_TIERS.normal;
            const bonus = getGearSlotBonus(hrid, cape.level, itemDetailMap);
            equipmentSpeedBonus += bonus.speed;
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Cape',
                enhancementLevel: cape.level,
                success: 0,
                speed: bonus.speed,
                rareFind: 0,
                experience: bonus.experience,
            });
        }

        // Guzzling Pouch (provides drink concentration)
        const guzzling = getGear('enhanceSim_gear_guzzling', { enabled: true, level: 10 });
        if (guzzling.enabled) {
            const bonus = getGearSlotBonus(FIXED_GEAR.guzzling, guzzling.level, itemDetailMap);
            drinkConcentration = bonus.drinkConc;
        }

        // Charm (provides experience/wisdom bonus)
        const charm = getGear('enhanceSim_gear_charm', { enabled: true, tier: 'grandmaster', level: 0 });
        if (charm.enabled) {
            const hrid = CHARM_TIERS[charm.tier] || CHARM_TIERS.grandmaster;
            const bonus = getGearSlotBonus(hrid, charm.level, itemDetailMap);
            equipmentExperience += bonus.experience;
            equipmentActionExperience += bonus.actionExperience;
            const details = itemDetailMap[hrid];
            slotBreakdown.push({
                name: details?.name || 'Charm',
                enhancementLevel: charm.level,
                success: 0,
                speed: 0,
                rareFind: 0,
                experience: bonus.experience,
            });
        }

        // --- COMMUNITY BUFF ---
        const communityBuff = getGear('enhanceSim_communityBuff', { enabled: true, level: 1 });
        let communityBuffLevel;
        if (communityBuff.enabled) {
            // Checked = auto-detect from game
            communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
        } else {
            communityBuffLevel = communityBuff.level;
        }
        const communitySpeedBonus = communityBuffLevel > 0 ? 20 + (communityBuffLevel - 1) * 0.5 : 0;

        // --- ACHIEVEMENT ---
        const achievementEnabled = getValue('enhanceSim_achievement', false);
        const achievementSuccessBonus = achievementEnabled ? 0.2 : 0;

        // --- HOUSE BONUSES ---
        const houseSpeedBonus = houseLevel * 1.0;
        const houseSuccessBonus = houseLevel * 0.05;

        // House wisdom: 0.05% per level per room (same as auto-detect)
        const houseRooms = dataManager.getHouseRooms();
        let houseWisdomBonus = 0;
        for (const [_hrid, room] of houseRooms) {
            const level = room.level || 0;
            if (level >= 1) {
                houseWisdomBonus += 0.05 * level;
            }
        }

        // --- SCALE TEA BONUSES WITH DRINK CONCENTRATION ---
        const scaledTeaLevelBonus = teaLevelBonus > 0 ? teaLevelBonus * (1 + drinkConcentration / 100) : 0;
        const scaledTeaSpeedBonus = teaSpeedBonus > 0 ? teaSpeedBonus * (1 + drinkConcentration / 100) : 0;

        // Tea wisdom bonus (Wisdom Tea/Coffee provide 12% wisdom, scales with drink concentration)
        let baseTeaWisdom = 0;
        const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');
        if (drinkSlots && drinkSlots.length > 0) {
            for (const drink of drinkSlots) {
                if (!drink || !drink.itemHrid) continue;
                const drinkDetails = itemDetailMap[drink.itemHrid];
                if (!drinkDetails?.consumableDetail?.buffs) continue;
                const wisdomBuff = drinkDetails.consumableDetail.buffs.find(
                    (buff) => buff.typeHrid === '/buff_types/wisdom'
                );
                if (wisdomBuff && wisdomBuff.flatBoost) {
                    baseTeaWisdom += wisdomBuff.flatBoost * 100;
                }
            }
        }
        const teaWisdomBonus = baseTeaWisdom > 0 ? baseTeaWisdom * (1 + drinkConcentration / 100) : 0;

        // Community wisdom buff
        const communityWisdomLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
        const communityWisdomBonus = communityWisdomLevel > 0 ? 20 + (communityWisdomLevel - 1) * 0.5 : 0;

        // Achievement wisdom buff
        const achievementWisdomBonus =
            dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/wisdom') * 100;

        // --- TOTALS ---
        const totalToolBonus = equipmentSuccessBonus + houseSuccessBonus + achievementSuccessBonus;
        const totalSpeedBonus = equipmentSpeedBonus + houseSpeedBonus + communitySpeedBonus + scaledTeaSpeedBonus;
        const wisdomBonus =
            equipmentExperience -
            equipmentActionExperience +
            houseWisdomBonus +
            teaWisdomBonus +
            communityWisdomBonus +
            achievementWisdomBonus;
        const totalExperienceBonus = (combineExperienceMultiplier(wisdomBonus, equipmentActionExperience) - 1) * 100;
        const guzzlingBonus = 1 + drinkConcentration / 100;

        return {
            enhancingLevel: baseEnhancingLevel + scaledTeaLevelBonus,
            houseLevel: houseLevel,
            toolBonus: totalToolBonus,
            speedBonus: totalSpeedBonus,
            rareFindBonus: equipmentRareFind,
            experienceBonus: totalExperienceBonus,
            equipmentExperience: equipmentExperience,
            guzzlingBonus: guzzlingBonus,
            teas: teas,

            // Display info for manual mode
            toolSlot: null,
            bodySlot: null,
            legsSlot: null,
            handsSlot: null,
            detectedTeaBonus: scaledTeaLevelBonus,
            communityBuffLevel: communityBuffLevel,
            communitySpeedBonus: communitySpeedBonus,
            teaSpeedBonus: scaledTeaSpeedBonus,
            equipmentSpeedBonus: equipmentSpeedBonus,
            houseSpeedBonus: houseSpeedBonus,
            equipmentSuccessBonus: equipmentSuccessBonus,
            houseSuccessBonus: houseSuccessBonus,
            achievementSuccessBonus: achievementSuccessBonus,
            slotBreakdown: slotBreakdown,
        };
    }

    /**
     * Calculate enhancing bonuses from a single gear slot
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level (0-20)
     * @param {Object} itemDetailMap - Item details map
     * @returns {Object} { success, speed, rareFind, experience, drinkConc }
     */
    function getGearSlotBonus(itemHrid, enhancementLevel, itemDetailMap) {
        const itemDetails = itemDetailMap[itemHrid];
        if (!itemDetails) return { success: 0, speed: 0, rareFind: 0, experience: 0, drinkConc: 0 };

        const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
        const stats = itemDetails.equipmentDetail?.noncombatStats || {};

        return {
            success: (stats.enhancingSuccess || 0) * 100 * multiplier,
            speed: ((stats.enhancingSpeed || 0) + (stats.skillingSpeed || 0)) * 100 * multiplier,
            rareFind: ((stats.enhancingRareFind || 0) + (stats.skillingRareFind || 0)) * 100 * multiplier,
            experience: ((stats.enhancingExperience || 0) + (stats.skillingExperience || 0)) * 100 * multiplier,
            actionExperience: (stats.enhancingExperience || 0) * 100 * multiplier,
            drinkConc: (stats.drinkConcentration || 0) * 100 * multiplier,
        };
    }

    var enhancementConfig = /*#__PURE__*/Object.freeze({
        __proto__: null,
        getAutoDetectedParams: getAutoDetectedParams,
        getDetectedGearSettings: getDetectedGearSettings,
        getEnhancingParams: getEnhancingParams
    });

    /**
     * Material Calculator Utility
     * Shared calculation logic for material requirements with artisan bonus
     */


    const ARTISAN_MATERIAL_MODE = {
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
    function getArtisanMaterialMode() {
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
    function calculateTotalRequired(basePerAction, artisanBonus, numActions, artisanMode) {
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
    function calculateQueuedMaterialsForAction(actionHrid = null) {
        const queuedMaterials = new Map();
        const gameData = dataManager.getInitClientData();

        if (!gameData) {
            return queuedMaterials;
        }

        // Get all queued actions
        const queuedActions = dataManager.getCurrentActions();

        if (!queuedActions || queuedActions.length === 0) {
            return queuedMaterials;
        }

        const artisanMode = getArtisanMaterialMode();

        // Process each queued action
        for (const queuedAction of queuedActions) {
            // If actionHrid is specified, only process matching actions
            if (actionHrid && queuedAction.actionHrid !== actionHrid) {
                continue;
            }

            const actionDetails = dataManager.getActionDetails(queuedAction.actionHrid);
            if (!actionDetails) {
                continue;
            }

            // Calculate remaining actions for this queued action
            // Finite actions: maxCount is target, currentCount is progress
            // Infinite actions: Skip for now (would require material limit calculation which is complex)
            let actionCount = 0;
            if (queuedAction.hasMaxCount) {
                actionCount = queuedAction.maxCount - queuedAction.currentCount;
            } else {
                // Infinite action - skip for now (materials for infinite actions are complex)
                // User can use the "Ignore queue" setting if they queue many infinite actions
                continue;
            }

            if (actionCount <= 0) {
                continue;
            }

            // Calculate artisan bonus for this action type
            const artisanBonus = calculateArtisanBonus(actionDetails);

            // Process regular input items
            if (actionDetails.inputItems && actionDetails.inputItems.length > 0) {
                for (const input of actionDetails.inputItems) {
                    const basePerAction = input.count || input.amount || 1;

                    // Calculate total materials needed for this queued action
                    const totalForAction = calculateTotalRequired(basePerAction, artisanBonus, actionCount, artisanMode);

                    // Add to queued total
                    const currentQueued = queuedMaterials.get(input.itemHrid) || 0;
                    queuedMaterials.set(input.itemHrid, currentQueued + totalForAction);
                }
            }

            // Process upgrade item (if exists)
            if (actionDetails.upgradeItemHrid) {
                // Upgrade items always need exactly 1 per action, no artisan reduction
                const totalForAction = actionCount;

                const currentQueued = queuedMaterials.get(actionDetails.upgradeItemHrid) || 0;
                queuedMaterials.set(actionDetails.upgradeItemHrid, currentQueued + totalForAction);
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
    function calculateMaterialRequirements(actionHrid, numActions, accountForQueue = false) {
        const actionDetails = dataManager.getActionDetails(actionHrid);
        const inventory = dataManager.getInventory();
        const gameData = dataManager.getInitClientData();

        if (!actionDetails) {
            return [];
        }

        const artisanMode = getArtisanMaterialMode();

        // Calculate artisan bonus (material reduction from Artisan Tea)
        const artisanBonus = calculateArtisanBonus(actionDetails);

        // Get queued materials if accounting for queue
        // Pass null to get materials for ALL queued actions (not just matching actionHrid)
        const queuedMaterialsMap = accountForQueue ? calculateQueuedMaterialsForAction(null) : new Map();

        const materials = [];

        // Process regular input items first
        if (actionDetails.inputItems && actionDetails.inputItems.length > 0) {
            for (const input of actionDetails.inputItems) {
                const basePerAction = input.count || input.amount || 1;

                // Calculate total materials needed for requested actions
                const totalRequired = calculateTotalRequired(basePerAction, artisanBonus, numActions, artisanMode);

                // Only count unenhanced items — enhanced copies are distinct items the player
                // would not want consumed as crafting materials
                const have = inventory
                    .filter((i) => i.itemHrid === input.itemHrid && !i.enhancementLevel)
                    .reduce((sum, i) => sum + (i.count || 0), 0);

                // Calculate queued and available amounts
                const queued = queuedMaterialsMap.get(input.itemHrid) || 0;
                const available = Math.max(0, have - queued);
                const missingAmount = Math.max(0, totalRequired - available);

                const itemDetails = gameData.itemDetailMap[input.itemHrid];
                if (!itemDetails) {
                    continue;
                }

                materials.push({
                    itemHrid: input.itemHrid,
                    itemName: itemDetails.name,
                    required: totalRequired,
                    have: have,
                    queued: queued,
                    available: available,
                    missing: missingAmount,
                    isTradeable: itemDetails.isTradable === true, // British spelling
                    isUpgradeItem: false,
                });
            }
        }

        // Process upgrade item at the end (if exists)
        if (actionDetails.upgradeItemHrid) {
            // Upgrade items always need exactly 1 per action, no artisan reduction
            const totalRequired = numActions;

            const have = inventory
                .filter((i) => i.itemHrid === actionDetails.upgradeItemHrid && !i.enhancementLevel)
                .reduce((sum, i) => sum + (i.count || 0), 0);

            // Calculate queued and available amounts
            const queued = queuedMaterialsMap.get(actionDetails.upgradeItemHrid) || 0;
            const available = Math.max(0, have - queued);

            // Charms need the previous tier both as an input and as the upgrade item. Both rows draw on
            // the same stock, so the input row's share is gone before the upgrade row looks at it;
            // otherwise each row compares against the full stock and the missing amounts undercount.
            const usedByInputRow = materials
                .filter((material) => material.itemHrid === actionDetails.upgradeItemHrid)
                .reduce((sum, material) => sum + material.required, 0);
            const missingAmount = Math.max(0, totalRequired - Math.max(0, available - usedByInputRow));

            const itemDetails = gameData.itemDetailMap[actionDetails.upgradeItemHrid];
            if (itemDetails) {
                materials.push({
                    itemHrid: actionDetails.upgradeItemHrid,
                    itemName: itemDetails.name,
                    required: totalRequired,
                    have: have,
                    queued: queued,
                    available: available,
                    missing: missingAmount,
                    isTradeable: itemDetails.isTradable === true, // British spelling
                    isUpgradeItem: true, // Flag to identify upgrade items
                });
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
    function mergeMaterialsByItem(materials) {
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
    function calculateArtisanBonus(actionDetails) {
        try {
            const gameData = dataManager.getInitClientData();
            if (!gameData) {
                return 0;
            }

            const { equipment, drinks: activeDrinks } = resolveActionContext(actionDetails.type);
            const itemDetailMap = gameData.itemDetailMap || {};
            const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);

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
    function isArtisanTeaOutOfStock(actionHrid) {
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
    function calculateEnhancementMaterialRequirements(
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

        // Get enhancing parameters (level, tool bonus, teas, etc.)
        const params = getEnhancingParams();
        const effectiveProtect = protectFromLevel >= 2 && protectFromLevel <= targetLevel ? protectFromLevel : 0;

        // Single Markov chain call for the full level range
        const calc = calculateEnhancement({
            enhancingLevel: params.enhancingLevel,
            houseLevel: params.houseLevel,
            toolBonus: params.toolBonus,
            speedBonus: params.speedBonus,
            itemLevel: itemDetails.itemLevel || 1,
            targetLevel: targetLevel,
            startLevel: startLevel,
            protectFrom: effectiveProtect,
            blessedTea: params.teas.blessed,
            guzzlingBonus: params.guzzlingBonus,
        });

        const inventory = dataManager.getInventory();
        const materials = [];

        // Process enhancement cost materials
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
            const have = inventory
                .filter((i) => i.itemHrid === cost.itemHrid && !i.enhancementLevel)
                .reduce((sum, i) => sum + (i.count || 0), 0);
            const missing = Math.max(0, totalQuantity - have);

            materials.push({
                itemHrid: cost.itemHrid,
                itemName: matDetails.name,
                required: totalQuantity,
                have: have,
                queued: 0,
                available: have,
                missing: missing,
                isTradeable: matDetails.isTradable === true,
                isUpgradeItem: false,
            });
        }

        // Add protection item if applicable
        // Skip Philosopher's Mirror — special mechanic, not consumed as standard protection
        if (calc.protectionCount > 0 && protectionItemHrid && protectionItemHrid !== '/items/philosophers_mirror') {
            const totalProtection = Math.ceil(calc.protectionCount);
            const protDetails = gameData.itemDetailMap[protectionItemHrid];

            if (protDetails) {
                const have = inventory
                    .filter((i) => i.itemHrid === protectionItemHrid && !i.enhancementLevel)
                    .reduce((sum, i) => sum + (i.count || 0), 0);
                const missing = Math.max(0, totalProtection - have);

                materials.push({
                    itemHrid: protectionItemHrid,
                    itemName: protDetails.name,
                    required: totalProtection,
                    have: have,
                    queued: 0,
                    available: have,
                    missing: missing,
                    isTradeable: protDetails.isTradable === true,
                    isUpgradeItem: false,
                });
            }
        }

        return materials;
    }

    var materialCalculator = /*#__PURE__*/Object.freeze({
        __proto__: null,
        ARTISAN_MATERIAL_MODE: ARTISAN_MATERIAL_MODE,
        calculateArtisanBonus: calculateArtisanBonus,
        calculateEnhancementMaterialRequirements: calculateEnhancementMaterialRequirements,
        calculateMaterialRequirements: calculateMaterialRequirements,
        calculateQueuedMaterialsForAction: calculateQueuedMaterialsForAction,
        calculateTotalRequired: calculateTotalRequired,
        getArtisanMaterialMode: getArtisanMaterialMode,
        isArtisanTeaOutOfStock: isArtisanTeaOutOfStock,
        mergeMaterialsByItem: mergeMaterialsByItem
    });

    /**
     * Action Calculator
     * Shared calculation logic for action time and efficiency
     * Used by action-time-display.js and quick-input-buttons.js
     */


    /**
     * Calculate complete action statistics (time + efficiency)
     * @param {Object} actionDetails - Action detail object from game data
     * @param {Object} options - Configuration options
     * @param {Array} options.skills - Character skills array
     * @param {Array|Map} options.equipment - Character equipment for legacy callers
     * @param {{equipment: Map, drinks: Array}|null} [options.actionContext=null] - Atomic equipment+drinks
     *   context. When provided, both fields are used together and no second live/saved context is
     *   resolved for drinks - prevents mixing e.g. current equipment with saved-loadout drinks.
     * @param {Object} options.itemDetailMap - Item detail map from game data
     * @param {string} options.actionHrid - Action HRID for task detection (optional)
     * @param {boolean} options.includeCommunityBuff - Include community buff in efficiency (default: false)
     * @param {boolean} options.includeBreakdown - Include detailed breakdown data (default: false)
     * @param {number} options.levelRequirementOverride - Override base level requirement (e.g., item level for alchemy)
     * @returns {Object} { actionTime, totalEfficiency, breakdown? }
     */
    function calculateActionStats(actionDetails, options = {}) {
        const {
            skills,
            equipment: equipmentOption,
            actionContext = null,
            itemDetailMap,
            actionHrid,
            includeCommunityBuff = false,
            includeBreakdown = false,
            levelRequirementOverride,
        } = options;

        try {
            const equipment = actionContext?.equipment ?? equipmentOption;
            // Calculate base action time
            const baseTime = actionDetails.baseTimeCost / 1e9; // nanoseconds to seconds

            // Get equipment speed bonus
            const speedBonus = parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap);
            const personalSpeedBonus = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/action_speed');

            const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionDetails.type] || [];
            const guildSpeedBonus = guildBuffs.reduce(
                (sum, b) =>
                    b.typeHrid === '/buff_types/action_speed' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum,
                0
            );
            const guildEfficiency = guildBuffs.reduce(
                (sum, b) =>
                    b.typeHrid === '/buff_types/efficiency' ? sum + ((b.flatBoost || 0) + (b.ratioBoost || 0)) * 100 : sum,
                0
            );

            // Calculate action time with equipment speed
            let actionTime = baseTime / (1 + speedBonus + personalSpeedBonus + guildSpeedBonus);

            // Apply task speed multiplicatively (if action is an active task)
            if (actionHrid && dataManager.isTaskAction(actionHrid)) {
                const taskSpeedBonus = dataManager.getTaskSpeedBonus(); // Returns percentage (e.g., 15 for 15%)
                actionTime = actionTime / (1 + taskSpeedBonus / 100); // Apply multiplicatively
            }

            // Enforce game minimum action time
            actionTime = Math.max(MIN_ACTION_TIME_SECONDS, actionTime);

            // Calculate efficiency
            const skillLevel = getSkillLevel(skills, actionDetails.type);
            const baseRequirement = levelRequirementOverride ?? actionDetails.levelRequirement?.level ?? 1;

            // Get drink concentration
            const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);

            // Keep equipment and drinks atomic when the caller supplied an explicit context. Legacy
            // callers without actionContext retain the existing loadout-aware drink behavior.
            const activeDrinks = actionContext?.drinks ?? resolveActionContext(actionDetails.type).drinks;

            // Calculate Action Level bonus from teas
            const actionLevelBonus = parseActionLevelBonus(activeDrinks, itemDetailMap, drinkConcentration);

            // Get Action Level bonus breakdown (if requested)
            let actionLevelBreakdown = null;
            if (includeBreakdown) {
                actionLevelBreakdown = parseActionLevelBonusBreakdown(activeDrinks, itemDetailMap, drinkConcentration);
            }

            // Calculate effective requirement
            // Game uses full fractional action level bonus (no flooring)
            const effectiveRequirement = baseRequirement + actionLevelBonus;

            // Calculate tea skill level bonus (e.g., +8 Cheesesmithing from Ultra Cheesesmithing Tea)
            const teaSkillLevelBonus = parseTeaSkillLevelBonus(
                actionDetails.type,
                activeDrinks,
                itemDetailMap,
                drinkConcentration
            );

            // Calculate efficiency components
            // Apply tea skill level bonus to effective player level
            const effectiveLevel = skillLevel + teaSkillLevelBonus;
            const levelEfficiency = Math.max(0, effectiveLevel - effectiveRequirement);
            const houseEfficiency = calculateHouseEfficiency(actionDetails.type);
            const equipmentEfficiency = parseEquipmentEfficiencyBonuses(equipment, actionDetails.type, itemDetailMap);
            const achievementEfficiency =
                dataManager.getAchievementBuffFlatBoost(actionDetails.type, '/buff_types/efficiency') * 100;
            const personalEfficiency =
                dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/efficiency') * 100;

            // Calculate tea efficiency
            let teaEfficiency;
            let teaBreakdown = null;
            if (includeBreakdown) {
                // Get detailed breakdown
                teaBreakdown = parseTeaEfficiencyBreakdown(
                    actionDetails.type,
                    activeDrinks,
                    itemDetailMap,
                    drinkConcentration
                );
                teaEfficiency = teaBreakdown.reduce((sum, tea) => sum + tea.efficiency, 0);
            } else {
                // Simple total
                teaEfficiency = parseTeaEfficiency(actionDetails.type, activeDrinks, itemDetailMap, drinkConcentration);
            }

            // Get community buff efficiency (if requested)
            let communityEfficiency = 0;
            if (includeCommunityBuff) {
                // Production Efficiency buff applies to production skills and alchemy
                const productionSkills = [
                    '/action_types/alchemy',
                    '/action_types/brewing',
                    '/action_types/cheesesmithing',
                    '/action_types/cooking',
                    '/action_types/crafting',
                    '/action_types/tailoring',
                ];

                if (productionSkills.includes(actionDetails.type)) {
                    const communityBuffLevel = dataManager.getCommunityBuffLevel(
                        '/community_buff_types/production_efficiency'
                    );
                    communityEfficiency = communityBuffLevel ? (0.14 + (communityBuffLevel - 1) * 0.003) * 100 : 0;
                }
            }

            // Total efficiency (stack all components additively)
            const totalEfficiency = stackAdditive(
                levelEfficiency,
                houseEfficiency,
                equipmentEfficiency,
                teaEfficiency,
                communityEfficiency,
                achievementEfficiency,
                personalEfficiency,
                guildEfficiency
            );

            // Build result object
            const result = {
                actionTime,
                totalEfficiency,
            };

            // Add breakdown if requested
            if (includeBreakdown) {
                result.efficiencyBreakdown = {
                    levelEfficiency,
                    houseEfficiency,
                    equipmentEfficiency,
                    teaEfficiency,
                    teaBreakdown,
                    communityEfficiency,
                    achievementEfficiency,
                    personalEfficiency,
                    guildEfficiency,
                    skillLevel,
                    baseRequirement,
                    actionLevelBonus,
                    actionLevelBreakdown,
                    effectiveRequirement,
                };
            }

            return result;
        } catch (error) {
            console.error('[Action Calculator] Error calculating action stats:', error);
            return null;
        }
    }

    /**
     * Get character skill level for a skill type
     * @param {Array} skills - Character skills array
     * @param {string} skillType - Skill type HRID (e.g., "/action_types/cheesesmithing")
     * @returns {number} Skill level
     */
    function getSkillLevel(skills, skillType) {
        // Combat/labyrinth/special (e.g. Party Ready) actions don't map to a single skill — efficiency scaling
        // doesn't apply
        if (
            skillType === '/action_types/combat' ||
            skillType === '/action_types/labyrinth' ||
            skillType === '/action_types/special'
        ) {
            return 1;
        }
        // Map action type to skill HRID
        const skillHrid = skillType.replace('/action_types/', '/skills/');
        const skill = skills.find((s) => s.skillHrid === skillHrid);
        if (!skill) {
            console.error(`[ActionCalculator] Skill not found: ${skillHrid}`);
        }
        return skill?.level || 1;
    }

    var actionCalculator = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateActionStats: calculateActionStats
    });

    /**
     * Crafting Plan Calculator
     * Computes the optimal buy-vs-craft plan for a target item by recursively
     * comparing market price against crafting cost at each material tier.
     */


    const MAX_DEPTH = 15;

    /**
     * Index all outputs once per calculation. Keep the first matching action and count,
     * including secondary outputs, in the same order as the catalog scan.
     */
    function indexProductionActions() {
        const byItem = new Map();
        const actions = dataManager.getInitClientData()?.actionDetailMap;
        for (const [actionHrid, action] of Object.entries(actions || {})) {
            for (const output of action.outputItems || []) {
                if (!byItem.has(output.itemHrid)) {
                    byItem.set(output.itemHrid, { actionHrid, action, outputCount: output.count || 1 });
                }
            }
        }
        return byItem;
    }

    /**
     * Get artisan tea material reduction bonus for an action type.
     * @param {string} actionType - e.g. '/action_types/brewing'
     * @returns {number} Reduction as decimal (e.g. 0.112 for 11.2%)
     */
    function getArtisanBonus(actionType) {
        try {
            const gameData = dataManager.getInitClientData();
            const equipment = dataManager.getEquipment();
            const itemDetailMap = gameData?.itemDetailMap || {};
            const drinkConcentration = getDrinkConcentration(equipment, itemDetailMap);
            const activeDrinks = dataManager.getActionDrinkSlots(actionType);
            return parseArtisanBonus(activeDrinks, itemDetailMap, drinkConcentration);
        } catch {
            return 0;
        }
    }

    /**
     * Compute the optimal crafting plan for an item.
     * At each node, decides whether buying from market or crafting is cheaper.
     *
     * @param {string} itemHrid - Target item
     * @param {number} quantity - How many needed
     * @param {string} [mode='ask'] - Pricing mode for market lookups
     * @param {Set} [visited] - Circular dependency guard
     * @param {Map} [memo] - Memoization cache (unit cost per itemHrid)
     * @param {number} [depth=0] - Current recursion depth
     * @param {number} [maxDepth=MAX_DEPTH] - Maximum recursion depth (1 = buy all sub-materials)
     * @param {boolean} [buyRawOnly=false] - When true, always craft items that have a recipe; only buy uncraftable items
     * @param {boolean} [forceRootCraft=false] - When true, forces the root item (depth 0) to be crafted
     * @param {number} [timeCostPerHour=0] - Gold value per hour of player time (0 = disabled)
     * @param {boolean} [skipProcessing=false] - When true, forces buy for processing actions (single input, no upgrade)
     * @param {Object} [run] - Scratch state shared only within a synchronous plan or fulfillment pass
     * @param {boolean} [run.strategyOnly] - Fulfillment probes may return the cached decision without a display tree
     * @returns {CraftingPlanNode|{strategy: string, actionHrid: string|null, unitCost: number}}
     */
    function computeBestCraftingPlan(
        itemHrid,
        quantity = 1,
        mode = 'ask',
        visited = new Set(),
        memo = new Map(),
        depth = 0,
        maxDepth = MAX_DEPTH,
        buyRawOnly = false,
        forceRootCraft = false,
        timeCostPerHour = 0,
        skipProcessing = false,
        run = {}
    ) {
        // Fulfillment only needs the unit decision. A cutoff can leave part of a memoized
        // recipe unresolved until a shallower visit, so keep normal expansion in that case.
        if (run.strategyOnly && !run.hitGuard && memo.has(itemHrid)) return memo.get(itemHrid);

        const itemDetails = dataManager.getItemDetails(itemHrid);
        const itemName = itemDetails?.name || itemHrid.split('/').pop();
        const isTradable = itemDetails?.isTradable ?? false;
        const artisanMode = getArtisanMaterialMode();

        // Get market buy price (min of market ask and shop cost)
        let buyPrice = null;
        let buyPriceOutlier = false;
        if (isTradable) {
            const marketPriceInfo = getItemPriceOutlierInfo(itemHrid, { mode, context: 'profit', side: 'buy' });
            if (marketPriceInfo.value !== null && marketPriceInfo.value > 0) {
                buyPrice = marketPriceInfo.value;
                buyPriceOutlier = marketPriceInfo.isOutlier;
            }
        }
        const shopCost = getShopCoinCost(itemHrid);
        if (shopCost > 0 && (buyPrice === null || shopCost < buyPrice)) {
            buyPrice = shopCost;
            buyPriceOutlier = false; // Shop cost is a fixed vendor price, never a market outlier
        }

        // Coins always cost 1 each
        if (itemHrid === '/items/coin') {
            return {
                itemHrid,
                itemName: i18n.t('craftingPlanCalculator.coinItemName'),
                quantity,
                strategy: 'buy',
                unitCost: 1,
                totalCost: quantity,
                buyPrice: 1,
                isOutlier: false,
                craftCost: null,
                actionHrid: null,
                actionsNeeded: 0,
                children: [],
            };
        }

        const planChild = (hrid, count) =>
            computeBestCraftingPlan(
                hrid,
                count,
                mode,
                visited,
                memo,
                depth + 1,
                maxDepth,
                buyRawOnly,
                forceRootCraft,
                timeCostPerHour,
                skipProcessing,
                run
            );

        const expandChildren = (decision, actions) =>
            decision.childrenTemplate.map((child) =>
                planChild(
                    child.itemHrid,
                    child.isUpgrade
                        ? actions
                        : calculateTotalRequired(child.basePerAction, decision.artisanBonus, actions, artisanMode)
                )
            );

        // Check memo for previously computed unit cost
        if (memo.has(itemHrid)) {
            const cachedUnitCost = memo.get(itemHrid);
            const actionsNeeded =
                cachedUnitCost.strategy === 'craft' ? Math.ceil(quantity / (cachedUnitCost.outputCount || 1)) : 0;
            return {
                itemHrid,
                itemName,
                quantity,
                strategy: cachedUnitCost.strategy,
                unitCost: cachedUnitCost.unitCost,
                totalCost: cachedUnitCost.unitCost * quantity,
                buyPrice,
                isOutlier: buyPriceOutlier,
                craftCost: cachedUnitCost.craftCost,
                actionHrid: cachedUnitCost.actionHrid,
                actionsNeeded,
                children: cachedUnitCost.strategy === 'craft' ? expandChildren(cachedUnitCost, actionsNeeded) : [],
            };
        }

        // Circular dependency or depth limit — must buy
        if (visited.has(itemHrid) || depth >= maxDepth) {
            run.hitGuard = true;
            return {
                itemHrid,
                itemName,
                quantity,
                strategy: 'buy',
                unitCost: buyPrice ?? Infinity,
                totalCost: (buyPrice ?? Infinity) * quantity,
                buyPrice,
                isOutlier: buyPriceOutlier,
                craftCost: null,
                actionHrid: null,
                actionsNeeded: 0,
                children: [],
            };
        }

        // Find production action
        run.productionByItem ??= indexProductionActions();
        const production = run.productionByItem.get(itemHrid);
        if (!production) {
            // No recipe — must buy
            const unitCost = buyPrice ?? 0;
            memo.set(itemHrid, {
                strategy: 'buy',
                unitCost,
                craftCost: null,
                actionHrid: null,
                outputCount: 1,
                childrenTemplate: [],
            });
            return {
                itemHrid,
                itemName,
                quantity,
                strategy: 'buy',
                unitCost,
                totalCost: unitCost * quantity,
                buyPrice,
                isOutlier: buyPriceOutlier,
                craftCost: null,
                actionHrid: null,
                actionsNeeded: 0,
                children: [],
            };
        }

        // Skip processing actions if flag is set
        // Processing = material conversion actions (milk → cheese, fiber → fabric, log → lumber)
        // Identified by category ending in /material or /lumber (vs equipment crafting like /feet, /crossbow)
        const isProcessingAction =
            production.action.category?.endsWith('/material') || production.action.category?.endsWith('/lumber');
        if (skipProcessing && isProcessingAction) {
            const unitCost = buyPrice ?? Infinity;
            memo.set(itemHrid, {
                strategy: 'buy',
                unitCost,
                craftCost: null,
                actionHrid: null,
                outputCount: 1,
                childrenTemplate: [],
            });
            return {
                itemHrid,
                itemName,
                quantity,
                strategy: 'buy',
                unitCost,
                totalCost: unitCost * quantity,
                buyPrice,
                isOutlier: buyPriceOutlier,
                craftCost: null,
                actionHrid: null,
                actionsNeeded: 0,
                children: [],
            };
        }

        // Recurse into crafting
        visited.add(itemHrid);
        const { actionHrid, action, outputCount } = production;
        const artisanBonus = getArtisanBonus(action.type);
        const actionsForOne = 1 / outputCount; // actions per 1 output item
        const actionsNeeded = Math.ceil(quantity / outputCount);

        let craftCostPerUnit = 0;
        const childPlans = [];
        const childrenTemplate = []; // { itemHrid, basePerAction, isUpgrade } for memo reconstruction

        // Input items (affected by artisan bonus)
        if (action.inputItems) {
            for (const input of action.inputItems) {
                const inputCountPerAction = input.count || 1;
                const qtyPerUnit = inputCountPerAction * (1 - artisanBonus) * actionsForOne;

                const inputQty = calculateTotalRequired(inputCountPerAction, artisanBonus, actionsNeeded, artisanMode);
                const childPlan = planChild(input.itemHrid, inputQty);
                childPlans.push(childPlan);
                craftCostPerUnit += childPlan.unitCost * qtyPerUnit;
                childrenTemplate.push({ itemHrid: input.itemHrid, basePerAction: inputCountPerAction, isUpgrade: false });
            }
        }

        // Upgrade item (NOT affected by artisan bonus)
        if (action.upgradeItemHrid) {
            const qtyPerUnit = actionsForOne; // 1 upgrade per action
            const upgradePlan = planChild(action.upgradeItemHrid, actionsNeeded);
            childPlans.push(upgradePlan);
            craftCostPerUnit += upgradePlan.unitCost * qtyPerUnit;
            childrenTemplate.push({ itemHrid: action.upgradeItemHrid, basePerAction: 1, isUpgrade: true });
        }

        visited.delete(itemHrid);

        // Add time cost to craft cost if enabled
        if (timeCostPerHour > 0) {
            const gameData = dataManager.getInitClientData();
            const actionDetails = gameData?.actionDetailMap?.[actionHrid];
            if (actionDetails) {
                const stats = calculateActionStats(actionDetails, {
                    skills: dataManager.getSkills(),
                    equipment: dataManager.getEquipment(),
                    itemDetailMap: gameData.itemDetailMap,
                });
                const effMultiplier = calculateEfficiencyMultiplier(stats.totalEfficiency);
                const timePerUnit = (stats.actionTime / effMultiplier) * actionsForOne;
                craftCostPerUnit += timePerUnit * (timeCostPerHour / 3600);
            }
        }

        // Buy vs craft decision
        // When buyRawOnly is true, always craft (we only reach here if a recipe exists)
        // When forceRootCraft is true and depth === 0, always craft the root item
        const shouldBuy =
            !buyRawOnly && !(forceRootCraft && depth === 0) && buyPrice !== null && buyPrice <= craftCostPerUnit;
        const strategy = shouldBuy ? 'buy' : 'craft';
        const unitCost = shouldBuy ? buyPrice : craftCostPerUnit;

        // Cache the decision
        const decision = {
            strategy,
            unitCost,
            craftCost: craftCostPerUnit,
            actionHrid: strategy === 'craft' ? actionHrid : null,
            outputCount,
            artisanBonus,
            childrenTemplate: strategy === 'craft' ? childrenTemplate : [],
        };
        memo.set(itemHrid, decision);

        // Pricing already used the actual quantities for this branch, including upgrades.
        // Only a guard can leave a node unresolved that a later sibling may have since
        // filled in. Preserve the original memo reconstruction in that uncommon case.
        const children = shouldBuy ? [] : run.hitGuard ? expandChildren(decision, actionsNeeded) : childPlans;

        return {
            itemHrid,
            itemName,
            quantity,
            strategy,
            unitCost,
            totalCost: unitCost * quantity,
            buyPrice,
            isOutlier: buyPriceOutlier,
            craftCost: craftCostPerUnit,
            actionHrid: strategy === 'craft' ? actionHrid : null,
            actionsNeeded: strategy === 'craft' ? actionsNeeded : 0,
            children,
        };
    }

    /**
     * Profit Calculation Helpers
     * Pure functions for profit/rate calculations used across features
     *
     * These functions consolidate duplicated calculations from:
     * - profit-calculator.js
     * - gathering-profit.js
     * - task-profit-calculator.js
     * - action-time-display.js
     * - tooltip-prices.js
     */


    /**
     * Calculate actions per hour from action time
     * @param {number} actionTimeSeconds - Time per action in seconds
     * @returns {number} Actions per hour (0 if invalid input)
     *
     * @example
     * calculateActionsPerHour(6) // Returns 600 (3600 / 6)
     * calculateActionsPerHour(0) // Returns 0 (invalid)
     */
    function calculateActionsPerHour(actionTimeSeconds) {
        if (!actionTimeSeconds || actionTimeSeconds <= 0) {
            return 0;
        }
        return SECONDS_PER_HOUR / Math.max(MIN_ACTION_TIME_SECONDS, actionTimeSeconds);
    }

    /**
     * Calculate effective actions per hour after efficiency
     * @param {number} actionsPerHour - Base actions per hour (without efficiency)
     * @param {number} [efficiencyMultiplier=1] - Efficiency multiplier (1 + efficiencyPercent/100)
     * @returns {number} Effective actions per hour (0 if invalid input)
     *
     * @example
     * calculateEffectiveActionsPerHour(600, 1.2) // Returns 720
     */
    function calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier = 1) {
        if (!actionsPerHour || actionsPerHour <= 0) {
            return 0;
        }
        if (!efficiencyMultiplier || efficiencyMultiplier <= 0) {
            return 0;
        }
        return actionsPerHour * efficiencyMultiplier;
    }

    /**
     * Calculate hours needed for a number of actions
     * @param {number} actionCount - Number of queued actions
     * @param {number} actionsPerHour - Actions per hour rate
     * @returns {number} Hours needed (0 if invalid input)
     *
     * @example
     * calculateHoursForActions(600, 600) // Returns 1
     * calculateHoursForActions(1200, 600) // Returns 2
     */
    function calculateHoursForActions(actionCount, actionsPerHour) {
        if (!actionsPerHour || actionsPerHour <= 0) {
            return 0;
        }
        return actionCount / actionsPerHour;
    }

    /**
     * Calculate seconds needed for a number of actions
     * @param {number} actionCount - Number of queued actions
     * @param {number} actionsPerHour - Actions per hour rate
     * @returns {number} Seconds needed (0 if invalid input)
     *
     * @example
     * calculateSecondsForActions(100, 600) // Returns 600 (100/600 * 3600)
     */
    function calculateSecondsForActions(actionCount, actionsPerHour) {
        return calculateHoursForActions(actionCount, actionsPerHour) * SECONDS_PER_HOUR;
    }

    /**
     * Calculate profit per action from hourly profit data
     *
     * IMPORTANT: This assumes profitPerHour already includes efficiency.
     * The formula works because:
     * - profitPerHour = actionsPerHour × efficiencyMultiplier × profitPerItem
     * - profitPerHour / actionsPerHour = efficiencyMultiplier × profitPerItem
     * - This gives profit per ATTEMPT (what the queue shows)
     *
     * @param {number} profitPerHour - Profit per hour (includes efficiency)
     * @param {number} actionsPerHour - Base actions per hour (without efficiency)
     * @returns {number} Profit per action (0 if invalid input)
     *
     * @example
     * // With 150% efficiency (2.5x), 600 actions/hr, 50 profit/item:
     * // profitPerHour = 600 × 2.5 × 50 = 75,000
     * calculateProfitPerAction(75000, 600) // Returns 125 (profit per action)
     */
    function calculateProfitPerAction(profitPerHour, actionsPerHour) {
        if (!actionsPerHour || actionsPerHour <= 0) {
            return 0;
        }
        return profitPerHour / actionsPerHour;
    }

    /**
     * Calculate total profit for a number of actions
     *
     * @param {number} profitPerHour - Profit per hour (includes efficiency)
     * @param {number} actionsPerHour - Base actions per hour (without efficiency)
     * @param {number} actionCount - Number of queued actions
     * @returns {number} Total profit (0 if invalid input)
     *
     * @example
     * // Queue shows "Produce 100 times" with 75,000 profit/hr and 600 actions/hr
     * calculateTotalProfitForActions(75000, 600, 100) // Returns 12,500
     */
    function calculateTotalProfitForActions(profitPerHour, actionsPerHour, actionCount) {
        const profitPerAction = calculateProfitPerAction(profitPerHour, actionsPerHour);
        return profitPerAction * actionCount;
    }

    /**
     * Calculate profit per day from hourly profit
     * @param {number} profitPerHour - Profit per hour
     * @returns {number} Profit per day
     *
     * @example
     * calculateProfitPerDay(10000) // Returns 240,000
     */
    function calculateProfitPerDay(profitPerHour) {
        return profitPerHour * HOURS_PER_DAY;
    }

    /**
     * Calculate drink consumption rate with Drink Concentration
     * @param {number} drinkConcentration - Drink Concentration stat as decimal (e.g., 0.15 for 15%)
     * @returns {number} Drinks consumed per hour
     *
     * @example
     * calculateDrinksPerHour(0)    // Returns 12 (base rate)
     * calculateDrinksPerHour(0.15) // Returns 13.8 (12 × 1.15)
     */
    function calculateDrinksPerHour(drinkConcentration = 0) {
        return DRINKS_PER_HOUR_BASE * (1 + drinkConcentration);
    }

    /**
     * Calculate tea consumption costs per hour
     * @param {Object} params - Tea cost inputs
     * @param {Array} params.drinkSlots - Equipped drink slots
     * @param {number} params.drinkConcentration - Drink Concentration stat as decimal
     * @param {Object} params.itemDetailMap - Item detail map for names
     * @param {Function} params.getItemPrice - Price resolver function
     * @param {Function} [params.getItemPriceOutlierInfo] - Optional outlier-aware resolver
     *   ((itemHrid, options) => {value, isOutlier}); when omitted, isOutlier is always false
     * @returns {Object} Tea costs breakdown
     */
    function calculateTeaCostsPerHour({
        drinkSlots = [],
        drinkConcentration = 0,
        itemDetailMap = {},
        getItemPrice,
        getItemPriceOutlierInfo,
    }) {
        if (!Array.isArray(drinkSlots) || drinkSlots.length === 0) {
            return {
                costs: [],
                totalCostPerHour: 0,
                hasMissingPrices: false,
                hasOutlierPrices: false,
                drinksPerHour: calculateDrinksPerHour(drinkConcentration),
            };
        }

        const drinksPerHour = calculateDrinksPerHour(drinkConcentration);

        const costs = drinkSlots.reduce((entries, drink) => {
            if (!drink || !drink.itemHrid) {
                return entries;
            }

            const itemDetails = itemDetailMap[drink.itemHrid];
            const itemName = getItemName(drink.itemHrid, itemDetails?.name || 'Unknown');
            const price =
                typeof getItemPrice === 'function'
                    ? getItemPrice(drink.itemHrid, { context: 'profit', side: 'buy' })
                    : null;
            const isPriceMissing = price === null;
            const resolvedPrice = isPriceMissing ? 0 : price;
            const totalCost = resolvedPrice * drinksPerHour;
            const isOutlier =
                !isPriceMissing && typeof getItemPriceOutlierInfo === 'function'
                    ? getItemPriceOutlierInfo(drink.itemHrid, { context: 'profit', side: 'buy' }).isOutlier
                    : false;

            entries.push({
                itemHrid: drink.itemHrid,
                itemName,
                pricePerDrink: resolvedPrice,
                drinksPerHour,
                totalCost,
                missingPrice: isPriceMissing,
                isOutlier,
            });

            return entries;
        }, []);

        const totalCostPerHour = costs.reduce((sum, entry) => sum + entry.totalCost, 0);
        const hasMissingPrices = costs.some((entry) => entry.missingPrice);
        const hasOutlierPrices = costs.some((entry) => entry.isOutlier);

        return {
            costs,
            totalCostPerHour,
            hasMissingPrices,
            hasOutlierPrices,
            drinksPerHour,
        };
    }

    /**
     * Calculate price after marketplace tax
     * @param {number} price - Price before tax
     * @param {number} [taxRate=MARKET_TAX] - Tax rate (e.g., 0.04 for 4%)
     * @returns {number} Price after tax deduction
     *
     * @example
     * calculatePriceAfterTax(100) // Returns 96
     */
    function calculatePriceAfterTax(price, taxRate = MARKET_TAX) {
        return price * (1 - taxRate);
    }

    /**
     * Create a memoized price lookup closure backed by a fresh Map per calculation.
     * Caches results keyed on itemHrid + side + enhancementLevel to avoid redundant
     * market API calls within a single profit calculation pass.
     *
     * @param {Function} getItemPriceFn - Price resolver function (itemHrid, options) => number|null
     * @returns {Function} getCachedPrice(itemHrid, options) closure
     *
     * @example
     * const getCachedPrice = createPriceCache(getItemPrice);
     * const price = getCachedPrice('/items/cotton', { context: 'profit', side: 'sell' });
     */
    function createPriceCache(getItemPriceFn) {
        const priceCache = new Map();

        return function getCachedPrice(itemHrid, options) {
            const side = options?.side || '';
            const enhancementLevel = options?.enhancementLevel ?? '';
            const cacheKey = `${itemHrid}|${side}|${enhancementLevel}`;

            if (priceCache.has(cacheKey)) {
                return priceCache.get(cacheKey);
            }

            const price = getItemPriceFn(itemHrid, options);
            priceCache.set(cacheKey, price);
            return price;
        };
    }

    /**
     * Calculate action-based totals for production actions
     * Uses per-action base inputs (efficiency only affects time)
     *
     * @param {Object} params - Calculation parameters
     * @param {number} params.actionsCount - Number of queued actions
     * @param {number} params.actionsPerHour - Base actions per hour
     * @param {number} params.outputAmount - Items produced per action
     * @param {number} params.outputPrice - Output price per item (pre-tax)
     * @param {number} params.gourmetBonus - Gourmet bonus as decimal (e.g., 0.1 for 10%)
     * @param {Array} [params.bonusDrops] - Bonus drop entries with revenuePerAction
     * @param {Array} [params.materialCosts] - Material cost entries per action
     * @param {number} params.totalTeaCostPerHour - Tea cost per hour
     * @param {number} [params.efficiencyMultiplier=1] - Efficiency multiplier for time scaling
     * @returns {Object} Totals and time values
     */
    function calculateProductionActionTotalsFromBase({
        actionsCount,
        actionsPerHour,
        outputAmount,
        outputPrice,
        gourmetBonus,
        bonusDrops = [],
        materialCosts = [],
        totalTeaCostPerHour,
        efficiencyMultiplier = 1,
        excludeSellTax = false,
    }) {
        const effectiveActionsPerHour = calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier);
        if (!effectiveActionsPerHour || effectiveActionsPerHour <= 0) {
            return {
                totalBaseItems: 0,
                totalGourmetItems: 0,
                totalBaseRevenue: 0,
                totalGourmetRevenue: 0,
                totalBonusRevenue: 0,
                totalRevenue: 0,
                totalMarketTax: 0,
                totalMaterialCost: 0,
                totalTeaCost: 0,
                totalCosts: 0,
                totalProfit: 0,
                hoursNeeded: 0,
            };
        }
        // actionsCount represents completed actions (including efficiency repeats), so no
        // additional efficiencyMultiplier scaling is needed — it's already baked into the count.
        const totalBaseItems = outputAmount * actionsCount;
        const totalGourmetItems = outputAmount * gourmetBonus * actionsCount;
        const totalBaseRevenue = totalBaseItems * outputPrice;
        const totalGourmetRevenue = totalGourmetItems * outputPrice;
        const totalBonusRevenue = bonusDrops.reduce((sum, drop) => sum + (drop.revenuePerAction || 0) * actionsCount, 0);
        const totalRevenue = totalBaseRevenue + totalGourmetRevenue + totalBonusRevenue;
        const totalMarketTax = excludeSellTax ? 0 : totalRevenue * MARKET_TAX;
        const totalMaterialCost = materialCosts.reduce((sum, material) => sum + material.totalCost * actionsCount, 0);
        const hoursNeeded = calculateHoursForActions(actionsCount, effectiveActionsPerHour);
        const totalTeaCost = totalTeaCostPerHour * hoursNeeded;
        const totalCosts = totalMaterialCost + totalTeaCost + totalMarketTax;
        const totalProfit = totalRevenue - totalCosts;

        return {
            totalBaseItems,
            totalGourmetItems,
            totalBaseRevenue,
            totalGourmetRevenue,
            totalBonusRevenue,
            totalRevenue,
            totalMarketTax,
            totalMaterialCost,
            totalTeaCost,
            totalCosts,
            totalProfit,
            hoursNeeded,
        };
    }

    /**
     * Calculate action-based totals for gathering actions
     * Uses per-action base inputs (efficiency only affects time)
     *
     * @param {Object} params - Calculation parameters
     * @param {number} params.actionsCount - Number of queued actions
     * @param {number} params.actionsPerHour - Base actions per hour
     * @param {Array} [params.baseOutputs] - Base outputs with revenuePerAction
     * @param {Array} [params.bonusDrops] - Bonus drop entries with revenuePerAction
     * @param {number} params.processingRevenueBonusPerAction - Processing bonus per action
     * @param {number} params.gourmetRevenueBonusPerAction - Gourmet bonus revenue per action
     * @param {number} params.drinkCostPerHour - Drink costs per hour
     * @param {number} [params.efficiencyMultiplier=1] - Efficiency multiplier for time scaling
     * @returns {Object} Totals and time values
     */
    function calculateGatheringActionTotalsFromBase({
        actionsCount,
        actionsPerHour,
        baseOutputs = [],
        bonusDrops = [],
        processingRevenueBonusPerAction,
        gourmetRevenueBonusPerAction,
        drinkCostPerHour,
        efficiencyMultiplier = 1,
        excludeSellTax = false,
    }) {
        const effectiveActionsPerHour = calculateEffectiveActionsPerHour(actionsPerHour, efficiencyMultiplier);
        if (!effectiveActionsPerHour || effectiveActionsPerHour <= 0) {
            return {
                totalBaseRevenue: 0,
                totalBonusRevenue: 0,
                totalProcessingRevenue: 0,
                totalGourmetRevenue: 0,
                totalRevenue: 0,
                totalMarketTax: 0,
                totalDrinkCost: 0,
                totalCosts: 0,
                totalProfit: 0,
                hoursNeeded: 0,
            };
        }
        const totalBaseRevenue = baseOutputs.reduce(
            (sum, output) => sum + (output.revenuePerAction || 0) * actionsCount,
            0
        );
        const totalBonusRevenue = bonusDrops.reduce((sum, drop) => sum + (drop.revenuePerAction || 0) * actionsCount, 0);
        const totalProcessingRevenue = (processingRevenueBonusPerAction || 0) * actionsCount;
        const totalGourmetRevenue = (gourmetRevenueBonusPerAction || 0) * actionsCount;
        const totalRevenue = totalBaseRevenue + totalGourmetRevenue + totalBonusRevenue + totalProcessingRevenue;
        const totalMarketTax = excludeSellTax ? 0 : totalRevenue * MARKET_TAX;
        const hoursNeeded = calculateHoursForActions(actionsCount, effectiveActionsPerHour);
        const totalDrinkCost = drinkCostPerHour * hoursNeeded;
        const totalCosts = totalDrinkCost + totalMarketTax;
        const totalProfit = totalRevenue - totalCosts;

        return {
            totalBaseRevenue,
            totalBonusRevenue,
            totalProcessingRevenue,
            totalGourmetRevenue,
            totalRevenue,
            totalMarketTax,
            totalDrinkCost,
            totalCosts,
            totalProfit,
            hoursNeeded,
        };
    }

    /**
     * Resolve the best available price for an item through the full resolution chain:
     * custom override → shop floor → market price → production cost fallback (+0 only - see below)
     *
     * @param {string} itemHrid - Item HRID
     * @param {Object} options - Configuration options
     * @param {number} [options.enhancementLevel=0] - Enhancement level. The production-cost fallback
     *   only ever prices a fresh +0 craft, so it's skipped for any other level - reporting `missing`
     *   instead of silently substituting a cheaper base-level cost for the level actually requested.
     * @param {string} [options.mode] - Pricing mode ('ask'|'bid'|'average')
     * @param {string} [options.context] - Context for pricing mode ('profit'|'networth')
     * @param {string} [options.side='sell'] - Transaction side ('buy'|'sell')
     * @returns {{ price: number, custom: boolean, missing: boolean }}
     */
    function resolveItemPrice(itemHrid, options = {}) {
        const { enhancementLevel = 0, mode, context, side = 'sell' } = options;

        // 1. Custom override — absolute priority
        const customPrice = getCustomPrice(itemHrid, enhancementLevel, side);
        if (customPrice !== null) {
            return { price: customPrice, custom: true, missing: false, isOutlier: false };
        }

        // 2. Market price (via getItemPriceOutlierInfo, which handles pricing mode and reports
        // whether the market-data outlier guard substituted the reference value for this price)
        const marketResult = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, mode, context, side });
        const marketPrice = marketResult.value;

        // 3. Shop price floor (buy-side only)
        if (side === 'buy') {
            const shopCost = getShopCoinCost(itemHrid);
            if (shopCost > 0 && (marketPrice === null || shopCost < marketPrice)) {
                return { price: shopCost, custom: false, missing: false, isOutlier: false };
            }
        }

        if (marketPrice !== null) {
            return { price: marketPrice, custom: false, missing: false, isOutlier: marketResult.isOutlier };
        }

        // 4. Production cost fallback - getProductionCost has no notion of enhancement level, it
        // only ever prices a fresh +0 craft. Applying it when a specific enhancementLevel was
        // requested would silently substitute the (much cheaper) base-level cost and label it
        // complete, mismatching the level actually being priced - so this fallback only applies at
        // +0, where a base craft cost genuinely is the right substitute.
        if (enhancementLevel === 0) {
            const prodCost = getProductionCost(itemHrid, mode || 'ask');
            if (prodCost > 0) {
                return { price: prodCost, custom: false, missing: false, isOutlier: false };
            }
        }

        // 5. No price found
        return { price: 0, custom: false, missing: true, isOutlier: false };
    }

    var profitHelpers = {
        // Rate conversions
        calculateActionsPerHour,
        calculateEffectiveActionsPerHour,
        calculateHoursForActions,
        calculateSecondsForActions,

        // Profit
        calculateProfitPerAction,
        calculateTotalProfitForActions,
        calculateProfitPerDay,

        // Costs
        calculateDrinksPerHour,
        calculateTeaCostsPerHour,
        calculatePriceAfterTax,
        createPriceCache,
        resolveItemPrice,

        calculateProductionActionTotalsFromBase,
        calculateGatheringActionTotalsFromBase,
    };

    /**
     * Rows for an upgrade item's own crafting chain, one per tier, each priced at its direct cost.
     * A tier that is cheaper to buy than craft ends the chain.
     * @param {string} itemHrid - The item whose recipe's upgrade item is expanded
     * @param {number} depth - Indent level of the first row
     * @returns {Array<{itemName: string, amount: number, askPrice: number, bidPrice: number, depth: number}>}
     */
    function getUpgradeChainRows(itemHrid, depth) {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.actionDetailMap) return [];

        const action = findProductionRecipe(gameData.actionDetailMap, itemHrid, true)?.action;
        if (!action || !action.upgradeItemHrid) return [];

        const upgradeHrid = action.upgradeItemHrid;
        const upgradeDetails = dataManager.getItemDetails(upgradeHrid);
        if (!upgradeDetails) return [];

        let askPrice = resolveItemPrice(upgradeHrid, { mode: 'ask', side: 'buy' }).price;
        let bidPrice = resolveItemPrice(upgradeHrid, { mode: 'bid', side: 'buy' }).price;

        const craftAsk = getProductionCost(upgradeHrid, 'ask');
        const craftBid = getProductionCost(upgradeHrid, 'bid');
        const isCrafted = craftAsk > 0 && (askPrice === 0 || craftAsk < askPrice);

        if (isCrafted) {
            const deeperRows = getUpgradeChainRows(upgradeHrid, depth + 1);
            const deeperAsk = deeperRows.reduce((sum, row) => sum + row.askPrice * row.amount, 0);
            const deeperBid = deeperRows.reduce((sum, row) => sum + row.bidPrice * row.amount, 0);
            askPrice = craftAsk - deeperAsk;
            bidPrice = (craftBid || craftAsk) - deeperBid;
            return [
                {
                    itemName: i18n.t('tooltipPrices.craftItemName', {
                        itemName: getItemName(upgradeHrid, upgradeDetails.name),
                    }),
                    amount: 1,
                    askPrice,
                    bidPrice,
                    depth,
                },
                ...deeperRows,
            ];
        }

        if (craftBid > 0 && (bidPrice === 0 || craftBid < bidPrice)) bidPrice = craftBid;
        return [
            {
                itemName: i18n.t('tooltipPrices.buyItemName', { itemName: getItemName(upgradeHrid, upgradeDetails.name) }),
                amount: 1,
                askPrice,
                bidPrice,
                depth,
            },
        ];
    }

    /**
     * Price the materials of a craft, deciding for the upgrade item whether it is crafted or bought.
     * This is the single place that rule lives: the item tooltip's PROFIT table renders these rows and
     * `calculateTooltipCraftCost` sums them, so every tooltip that quotes a craft cost quotes the same number.
     * @param {Array<{itemHrid: string, itemName: string, amount: number, isUpgradeItem?: boolean}>} materialCosts
     * @returns {Array<Object>} The materials with `askPrice` / `bidPrice` and, for a crafted upgrade item, `subRows`
     */
    function resolveCraftMaterialRows(materialCosts) {
        return materialCosts.map((material) => {
            if (material.itemHrid === '/items/coin') {
                return { ...material, askPrice: 1, bidPrice: 1 };
            }

            let askPrice = resolveItemPrice(material.itemHrid, { mode: 'ask', side: 'buy' }).price;
            let bidPrice = resolveItemPrice(material.itemHrid, { mode: 'bid', side: 'buy' }).price;

            if (material.isUpgradeItem) {
                const craftEnabled = config.getSetting('profitCalc_craftUpgradeItems');
                const craftAsk = craftEnabled ? getProductionCost(material.itemHrid, 'ask') : 0;
                const craftBid = craftEnabled ? getProductionCost(material.itemHrid, 'bid') : 0;
                const isCrafted = craftAsk > 0 && (askPrice === 0 || craftAsk < askPrice);
                if (isCrafted) {
                    // Split: show only direct inputs cost on this row, sub-rows handle deeper chain
                    const subRows = getUpgradeChainRows(material.itemHrid, 1);
                    const subAskTotal = subRows.reduce((sum, row) => sum + row.askPrice * row.amount, 0);
                    const subBidTotal = subRows.reduce((sum, row) => sum + row.bidPrice * row.amount, 0);
                    askPrice = craftAsk - subAskTotal;
                    bidPrice = (craftBid || craftAsk) - subBidTotal;
                    return {
                        ...material,
                        itemName: i18n.t('tooltipPrices.craftItemName', { itemName: material.itemName }),
                        askPrice,
                        bidPrice,
                        subRows,
                    };
                }
                if (craftBid > 0 && (bidPrice === 0 || craftBid < bidPrice)) bidPrice = craftBid;
                return {
                    ...material,
                    itemName: i18n.t('tooltipPrices.buyItemName', { itemName: material.itemName }),
                    askPrice,
                    bidPrice,
                };
            }

            return { ...material, askPrice, bidPrice };
        });
    }

    /**
     * Whether tooltips quote the whole-tree craft cost (crafting sub-materials when cheaper) instead of
     * the one-level cost.
     * @returns {boolean}
     */
    function isCraftCostIncludingSubMaterials() {
        return config.getSetting('itemTooltip_craftCostSubMaterials');
    }

    /**
     * One-level cost to craft an item once, as the item tooltip's PROFIT table totals it: direct inputs at
     * market (reduced by Artisan Tea) plus the upgrade item, built through `resolveCraftMaterialRows`.
     * This is also the cost the profit calculator's Net per hour uses.
     * @param {string} itemHrid
     * @param {'ask'|'bid'} [mode='ask'] - Which side of the market prices the materials
     * @returns {number} Total cost, or 0 when the item has no recipe
     */
    function calculateOneLevelCraftCost(itemHrid, mode = 'ask') {
        const action = findProductionActionFor(itemHrid);
        if (!action) return 0;

        const artisanBonus = calculateArtisanBonus(action);
        const materialCosts = (action.inputItems || []).map((input) => ({
            itemHrid: input.itemHrid,
            itemName: input.itemHrid,
            amount: (input.count || input.amount || 1) * (1 - artisanBonus),
        }));
        if (action.upgradeItemHrid) {
            // Upgrade items are not affected by Artisan Tea
            materialCosts.push({
                itemHrid: action.upgradeItemHrid,
                itemName: action.upgradeItemHrid,
                amount: 1,
                isUpgradeItem: true,
            });
        }

        const priceKey = mode === 'bid' ? 'bidPrice' : 'askPrice';
        let total = 0;
        for (const material of resolveCraftMaterialRows(materialCosts)) {
            total += material[priceKey] * material.amount;
            for (const sub of material.subRows || []) {
                total += sub[priceKey] * sub.amount;
            }
        }
        return total;
    }

    /**
     * Whole-tree cost to craft an item once: each ingredient is bought or crafted, whichever is cheaper,
     * all the way down (the Best Crafting Plan). The item itself is always crafted. Honors the plan's
     * "buy raw only" and "no processing" settings, which decide what counts as craftable, and ignores
     * task mode and time cost, which are about the player's time and goals, not material cost.
     * @param {string} itemHrid
     * @param {'ask'|'bid'} [mode='ask']
     * @returns {number} Total cost, or 0 when the item has no recipe or cannot be priced
     */
    function calculateCraftPlanCost(itemHrid, mode = 'ask') {
        if (!findProductionActionFor(itemHrid)) return 0;

        const plan = computeBestCraftingPlan(
            itemHrid,
            1,
            mode,
            new Set(),
            new Map(),
            0,
            undefined,
            config.getSetting('actionPanel_craftingPlanBuyIntermediates'),
            true,
            0,
            config.getSetting('actionPanel_craftingPlanNoProcessing')
        );
        return Number.isFinite(plan?.totalCost) && plan.totalCost > 0 ? plan.totalCost : 0;
    }

    /**
     * The craft cost every tooltip quotes for an item: the whole-tree cost or the one-level cost,
     * according to `itemTooltip_craftCostSubMaterials`.
     * @param {string} itemHrid
     * @param {'ask'|'bid'} [mode='ask']
     * @returns {number} Total cost, or 0 when the item has no recipe
     */
    function calculateTooltipCraftCost(itemHrid, mode = 'ask') {
        if (isCraftCostIncludingSubMaterials()) {
            const planCost = calculateCraftPlanCost(itemHrid, mode);
            if (planCost > 0) return planCost;
        }
        return calculateOneLevelCraftCost(itemHrid, mode);
    }

    function findProductionActionFor(itemHrid) {
        const actionDetailMap = dataManager.getInitClientData()?.actionDetailMap;
        if (!actionDetailMap) return null;
        return findProductionRecipe(actionDetailMap, itemHrid, true)?.action || null;
    }

    var profitHelpers$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateActionsPerHour: calculateActionsPerHour,
        calculateCraftPlanCost: calculateCraftPlanCost,
        calculateDrinksPerHour: calculateDrinksPerHour,
        calculateEffectiveActionsPerHour: calculateEffectiveActionsPerHour,
        calculateGatheringActionTotalsFromBase: calculateGatheringActionTotalsFromBase,
        calculateHoursForActions: calculateHoursForActions,
        calculateOneLevelCraftCost: calculateOneLevelCraftCost,
        calculatePriceAfterTax: calculatePriceAfterTax,
        calculateProductionActionTotalsFromBase: calculateProductionActionTotalsFromBase,
        calculateProfitPerAction: calculateProfitPerAction,
        calculateProfitPerDay: calculateProfitPerDay,
        calculateSecondsForActions: calculateSecondsForActions,
        calculateTeaCostsPerHour: calculateTeaCostsPerHour,
        calculateTooltipCraftCost: calculateTooltipCraftCost,
        calculateTotalProfitForActions: calculateTotalProfitForActions,
        createPriceCache: createPriceCache,
        default: profitHelpers,
        getUpgradeChainRows: getUpgradeChainRows,
        isCraftCostIncludingSubMaterials: isCraftCostIncludingSubMaterials,
        resolveCraftMaterialRows: resolveCraftMaterialRows,
        resolveItemPrice: resolveItemPrice
    });

    /**
     * DOM Utilities Module
     * Helpers for DOM manipulation and element creation
     */


    // Compiled regex pattern (created once, reused for performance)
    // Popper.js writes translate3d(x, y, 0) when devicePixelRatio is above 1 and plain translate(x, y)
    // otherwise (e.g. 100% zoom on a standard display), so both forms must be handled.
    const REGEX_POPPER_TRANSFORM = /translate(3d)?\(\s*([^,]+),\s*([^,)]+)(?:,\s*([^)]+))?\)/;

    /**
     * Wait for an element to appear in the DOM
     * @param {string} selector - CSS selector
     * @param {number} timeout - Max wait time in ms (default: 10000)
     * @param {number} interval - Check interval in ms (default: 100)
     * @returns {Promise<Element|null>} The element or null if timeout
     */
    function waitForElement(selector, timeout = 10000, interval = 100) {
        return new Promise((resolve) => {
            const startTime = Date.now();

            const check = () => {
                const element = document.querySelector(selector);

                if (element) {
                    resolve(element);
                } else if (Date.now() - startTime >= timeout) {
                    console.warn(`[DOM] Timeout waiting for: ${selector}`);
                    resolve(null);
                } else {
                    setTimeout(check, interval);
                }
            };

            check();
        });
    }

    /**
     * Wait for multiple elements to appear
     * @param {string} selector - CSS selector
     * @param {number} minCount - Minimum number of elements to wait for (default: 1)
     * @param {number} timeout - Max wait time in ms (default: 10000)
     * @returns {Promise<NodeList|null>} The elements or null if timeout
     */
    function waitForElements(selector, minCount = 1, timeout = 10000) {
        return new Promise((resolve) => {
            const startTime = Date.now();

            const check = () => {
                const elements = document.querySelectorAll(selector);

                if (elements.length >= minCount) {
                    resolve(elements);
                } else if (Date.now() - startTime >= timeout) {
                    console.warn(`[DOM] Timeout waiting for ${minCount}× ${selector}`);
                    resolve(null);
                } else {
                    setTimeout(check, 100);
                }
            };

            check();
        });
    }

    /**
     * Create a styled div element
     * @param {Object} styles - CSS styles object
     * @param {string} text - Optional text content
     * @param {string} className - Optional class name
     * @returns {HTMLDivElement} Created div
     */
    function createStyledDiv(styles = {}, text = '', className = '') {
        const div = document.createElement('div');

        if (className) {
            div.className = className;
        }

        if (text) {
            div.textContent = text;
        }

        Object.assign(div.style, styles);

        return div;
    }

    /**
     * Create a styled span element
     * @param {Object} styles - CSS styles object
     * @param {string} text - Text content
     * @param {string} className - Optional class name
     * @returns {HTMLSpanElement} Created span
     */
    function createStyledSpan(styles = {}, text = '', className = '') {
        const span = document.createElement('span');

        if (className) {
            span.className = className;
        }

        if (text) {
            span.textContent = text;
        }

        Object.assign(span.style, styles);

        return span;
    }

    /**
     * Create a colored text span (uses script colors from config)
     * @param {string} text - Text content
     * @param {string} colorType - 'main', 'tooltip', or 'alert' (default: 'main')
     * @returns {HTMLSpanElement} Created span with color
     */
    function createColoredText(text, colorType = 'main') {
        let color;

        switch (colorType) {
            case 'main':
                color = config.SCRIPT_COLOR_MAIN;
                break;
            case 'tooltip':
                color = config.SCRIPT_COLOR_TOOLTIP;
                break;
            case 'alert':
                color = config.SCRIPT_COLOR_ALERT;
                break;
            default:
                color = config.SCRIPT_COLOR_MAIN;
        }

        return createStyledSpan({ color }, text);
    }

    /**
     * Insert element before another element
     * @param {Element} newElement - Element to insert
     * @param {Element} referenceElement - Element to insert before
     */
    function insertBefore(newElement, referenceElement) {
        if (!referenceElement?.parentNode) {
            console.warn('[DOM] Cannot insert: reference element has no parent');
            return;
        }

        referenceElement.parentNode.insertBefore(newElement, referenceElement);
    }

    /**
     * Insert element after another element
     * @param {Element} newElement - Element to insert
     * @param {Element} referenceElement - Element to insert after
     */
    function insertAfter(newElement, referenceElement) {
        if (!referenceElement?.parentNode) {
            console.warn('[DOM] Cannot insert: reference element has no parent');
            return;
        }

        referenceElement.parentNode.insertBefore(newElement, referenceElement.nextSibling);
    }

    /**
     * Remove all elements matching selector
     * @param {string} selector - CSS selector
     * @returns {number} Number of elements removed
     */
    function removeElements(selector) {
        const elements = document.querySelectorAll(selector);
        elements.forEach((el) => el.parentNode?.removeChild(el));
        return elements.length;
    }

    /**
     * Get original text from element (strips our injected content)
     * @param {Element} element - Element to get text from
     * @returns {string} Original text content
     */
    function getOriginalText(element) {
        if (!element) return '';

        // Clone element to avoid modifying original
        const clone = element.cloneNode(true);

        // Remove inserted spans/divs (our injected content)
        clone.querySelectorAll('.insertedSpan, .script-injected').forEach((el) => el.remove());

        return clone.textContent.trim();
    }

    /**
     * Add CSS to page
     * @param {string} css - CSS rules to add
     * @param {string} id - Optional style element ID (for removal later)
     */
    function addStyles(css, id = '') {
        const style = document.createElement('style');

        if (id) {
            style.id = id;
        }

        style.textContent = css;
        document.head.appendChild(style);
    }

    /**
     * Remove CSS by ID
     * @param {string} id - Style element ID to remove
     */
    function removeStyles(id) {
        const style = document.getElementById(id);
        if (style) {
            style.remove();
        }
    }

    /**
     * Dismiss all open MUI tooltips by dispatching mouseleave events
     * Useful when DOM elements are reordered (e.g., sorting action panels)
     * which can cause tooltips to get "stuck" since no natural mouseleave fires
     */
    function dismissTooltips() {
        const tooltips = document.querySelectorAll('.MuiTooltip-popper');
        tooltips.forEach((tooltip) => {
            // Find the element that triggered this tooltip and dispatch mouseleave
            // MUI tooltips listen for mouseleave on the trigger element
            const triggerId = tooltip.id?.replace('-tooltip', '');
            if (triggerId) {
                const trigger = document.querySelector(`[aria-describedby="${tooltip.id}"]`);
                if (trigger) {
                    if (trigger.matches(':hover')) {
                        return;
                    }
                    trigger.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
                    trigger.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
                }
            }
        });
    }

    /**
     * Set up scroll listener to dismiss tooltips when scrolling
     * Prevents tooltips from getting stuck when scrolling quickly
     * @returns {Function} Cleanup function to remove the listener
     */
    function setupScrollTooltipDismissal() {
        let scrollTimeout = null;
        let lastUserScrollTime = 0;
        const USER_SCROLL_WINDOW_MS = 200;

        const markUserScroll = () => {
            lastUserScrollTime = Date.now();
        };

        const handleUserKeyScroll = (event) => {
            const key = event.key;
            if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'PageUp' || key === 'PageDown' || key === ' ') {
                markUserScroll();
            }
        };

        const handleScroll = (event) => {
            const target = event.target;
            if (target?.closest?.('.MuiTooltip-tooltip, .MuiTooltip-popper')) {
                return;
            }

            if (Date.now() - lastUserScrollTime > USER_SCROLL_WINDOW_MS) {
                return;
            }

            // Early exit: skip if no tooltips are visible
            if (!document.querySelector('.MuiTooltip-popper')) {
                return;
            }

            // Debounce: only dismiss after scrolling stops for 50ms
            // This prevents excessive calls during continuous scrolling
            if (scrollTimeout) {
                clearTimeout(scrollTimeout);
            }
            scrollTimeout = setTimeout(() => {
                dismissTooltips();
                scrollTimeout = null;
            }, 50);
        };

        // Listen on document with capture to catch all scroll events
        // (including scrolls in nested containers)
        document.addEventListener('scroll', handleScroll, { capture: true, passive: true });

        // Track user-driven scrolling intent
        document.addEventListener('wheel', markUserScroll, { capture: true, passive: true });
        document.addEventListener('touchmove', markUserScroll, { capture: true, passive: true });
        document.addEventListener('keydown', handleUserKeyScroll, { capture: true });

        // Return cleanup function
        return () => {
            document.removeEventListener('scroll', handleScroll, { capture: true });
            document.removeEventListener('wheel', markUserScroll, { capture: true });
            document.removeEventListener('touchmove', markUserScroll, { capture: true });
            document.removeEventListener('keydown', handleUserKeyScroll, { capture: true });
            if (scrollTimeout) {
                clearTimeout(scrollTimeout);
            }
        };
    }

    /** Smallest scale a too-tall tooltip is shrunk to; below this it is unreadable, so the bottom is cut instead */
    const TOOLTIP_MIN_SCALE = 0.5;
    const TOOLTIP_VIEWPORT_MARGIN = 10;

    /**
     * Shrink a tooltip's content so it fits the viewport height. The game's tooltips are
     * non-interactive (pointer-events: none), so they cannot be scrolled - scaling is the only way to
     * show all of a tall one. Measured from the layout height, which a scale() does not change, so
     * calling this again as more content arrives always starts from the true size.
     * @param {Element|null} tooltipContent - The .MuiTooltip-tooltip element
     * @param {number} viewportHeight - Viewport height in px
     * @param {string} origin - CSS transform-origin for the scale
     * @returns {number} The applied scale (1 when no shrinking is needed)
     */
    function fitTooltipContentScale(tooltipContent, viewportHeight, origin) {
        if (!tooltipContent) return 1;

        const contentHeight = tooltipContent.offsetHeight;
        const available = viewportHeight - 2 * TOOLTIP_VIEWPORT_MARGIN;
        const scale =
            contentHeight > available && contentHeight > 0 ? Math.max(TOOLTIP_MIN_SCALE, available / contentHeight) : 1;

        if (scale < 1) {
            tooltipContent.style.maxHeight = 'none';
            tooltipContent.style.overflow = 'visible';
            tooltipContent.style.transformOrigin = origin;
            tooltipContent.style.transform = `scale(${scale})`;
        } else if (tooltipContent.style.transform) {
            tooltipContent.style.transform = '';
            tooltipContent.style.transformOrigin = '';
        }
        return scale;
    }

    /**
     * Fix tooltip overflow to ensure it stays within viewport. A tooltip taller than the viewport is
     * scaled down to fit (see fitTooltipContentScale) and pinned to the top.
     * @param {Element} tooltipElement - The tooltip popper element
     * @param {Object} [options={}]
     * @param {boolean} [options.forceTop=false] - Pin the tooltip centered at the top of the viewport
     */
    function fixTooltipOverflow(tooltipElement, { forceTop = false } = {}) {
        // Use triple requestAnimationFrame to ensure MUI positioning is complete
        // Frame 1: MUI does initial positioning
        // Frame 2: Content finishes rendering (especially for long lists)
        // Frame 3: We check and fix overflow
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    if (!tooltipElement.isConnected) {
                        return; // Tooltip already removed
                    }

                    const bBox = tooltipElement.getBoundingClientRect();
                    const viewportHeight = window.innerHeight;
                    const viewportWidth = window.innerWidth;

                    // Find the actual tooltip content element (child of popper)
                    const tooltipContent = tooltipElement.querySelector('.MuiTooltip-tooltip');

                    if (forceTop) {
                        // Use position:fixed to place tooltip at top-center, bypassing
                        // MUI's transform-based positioning which breaks at low browser
                        // zoom levels (the offset parent may not be at viewport origin).
                        fitTooltipContentScale(tooltipContent, viewportHeight, 'top center');
                        const targetTop = TOOLTIP_VIEWPORT_MARGIN;
                        const targetLeft = Math.round((viewportWidth - bBox.width) / 2);

                        tooltipElement.style.position = 'fixed';
                        tooltipElement.style.top = `${targetTop}px`;
                        tooltipElement.style.left = `${targetLeft}px`;
                        tooltipElement.style.transform = 'none';
                        return;
                    }

                    const scale = fitTooltipContentScale(tooltipContent, viewportHeight, 'top left');
                    // The popper's own box keeps its unscaled size; the scaled content is what is visible
                    const contentHeight = tooltipContent ? tooltipContent.offsetHeight : bBox.height;
                    const visibleHeight = bBox.height - contentHeight + contentHeight * scale;
                    const visibleBottom = bBox.top + visibleHeight;

                    // Check if tooltip extends beyond viewport
                    if (bBox.top < 0 || visibleBottom > viewportHeight) {
                        // Get current transform
                        const transformString = tooltipElement.style.transform;

                        if (transformString) {
                            // Parse translate3d(x, y, z) or translate(x, y)
                            const match = transformString.match(REGEX_POPPER_TRANSFORM);

                            if (match) {
                                const is3d = match[1] === '3d';
                                const x = match[2].trim();
                                const currentY = parseFloat(match[3]);
                                const z = (match[4] || '0').trim();

                                // Calculate how much to adjust Y
                                let newY;

                                if (visibleHeight >= viewportHeight - 2 * TOOLTIP_VIEWPORT_MARGIN) {
                                    // Still taller than viewport at the smallest scale - position at top
                                    newY = 0;
                                } else if (bBox.top < 0) {
                                    // Tooltip extends above viewport - move it down
                                    newY = currentY - bBox.top;
                                } else if (visibleBottom > viewportHeight) {
                                    // Tooltip extends below viewport - move it up
                                    newY = currentY - (visibleBottom - viewportHeight) - 10;
                                }

                                if (newY !== undefined) {
                                    // Ensure tooltip never goes above viewport (minimum y=0)
                                    newY = Math.max(0, newY);
                                    tooltipElement.style.transform = is3d
                                        ? `translate3d(${x}, ${newY}px, ${z})`
                                        : `translate(${x}, ${newY}px)`;
                                }
                            }
                        }
                    }
                });
            });
        });
    }

    var dom = {
        waitForElement,
        waitForElements,
        createStyledDiv,
        createStyledSpan,
        createColoredText,
        insertBefore,
        insertAfter,
        removeElements,
        getOriginalText,
        addStyles,
        removeStyles,
        dismissTooltips,
        setupScrollTooltipDismissal,
        fixTooltipOverflow,
    };

    var dom$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        addStyles: addStyles,
        createColoredText: createColoredText,
        createStyledDiv: createStyledDiv,
        createStyledSpan: createStyledSpan,
        default: dom,
        dismissTooltips: dismissTooltips,
        fixTooltipOverflow: fixTooltipOverflow,
        getOriginalText: getOriginalText,
        insertAfter: insertAfter,
        insertBefore: insertBefore,
        removeElements: removeElements,
        removeStyles: removeStyles,
        setupScrollTooltipDismissal: setupScrollTooltipDismissal,
        waitForElement: waitForElement,
        waitForElements: waitForElements
    });

    /**
     * DOM Observer Helper Utilities
     * Standardized wrappers around domObserver to reduce boilerplate
     */


    /**
     * Create a singleton observer that automatically prevents duplicate processing
     * Uses an internal WeakSet to track processed elements
     *
     * @param {string} name - Observer name for debugging
     * @param {string|string[]} classNames - Class name(s) to watch for
     * @param {Function} handler - Handler function (receives element)
     * @param {Object} options - Optional configuration
     * @param {boolean} options.debounce - Enable debouncing
     * @param {number} options.debounceDelay - Debounce delay in ms
     * @returns {Function} Unregister function
     *
     * @example
     * // Before (20 lines)
     * this.processedDivs = new WeakSet();
     * this.unregister = domObserver.onClass('MyFeature', 'selector', (elem) => {
     *     if (this.processedDivs.has(elem)) return;
     *     this.processedDivs.add(elem);
     *     // do work
     * });
     *
     * // After (5 lines)
     * this.unregister = createSingletonObserver('MyFeature', 'selector', (elem) => {
     *     // do work (processed flag automatic)
     * });
     */
    function createSingletonObserver(name, classNames, handler, options = {}) {
        const processedElements = new WeakSet();

        return domObserver.onClass(
            name,
            classNames,
            (element) => {
                if (processedElements.has(element)) {
                    return;
                }

                // Mark as processed
                processedElements.add(element);

                // Call user handler
                handler(element);
            },
            options
        );
    }

    /**
     * Create a tracked observer that manages cleanup functions for processed elements
     * Uses an internal Map to track element → cleanup function pairs
     * Automatically calls cleanup functions when unregistered
     *
     * @param {string} name - Observer name for debugging
     * @param {string|string[]} classNames - Class name(s) to watch for
     * @param {Function} handler - Handler function (receives element, should return cleanup function or null)
     * @param {Object} options - Optional configuration
     * @param {boolean} options.debounce - Enable debouncing
     * @param {number} options.debounceDelay - Debounce delay in ms
     * @returns {Function} Unregister function (also calls all cleanup functions)
     *
     * @example
     * // Before (15 lines)
     * this.trackedElements = new Map();
     * this.unregister = domObserver.onClass('MyFeature', 'selector', (elem) => {
     *     if (this.trackedElements.has(elem)) return;
     *     const cleanup = attachListeners(...);
     *     this.trackedElements.set(elem, cleanup);
     * });
     *
     * // After (5 lines)
     * this.unregister = createTrackedObserver('MyFeature', 'selector', (elem) => {
     *     return attachListeners(...); // Return cleanup function
     * });
     */
    function createTrackedObserver(name, classNames, handler, options = {}) {
        const trackedElements = new Map();

        const unregister = domObserver.onClass(
            name,
            classNames,
            (element) => {
                // Skip if already tracked
                if (trackedElements.has(element)) {
                    return;
                }

                // Call user handler and store cleanup function
                const cleanup = handler(element);
                if (cleanup && typeof cleanup === 'function') {
                    trackedElements.set(element, cleanup);
                } else {
                    // Mark as tracked even if no cleanup function returned
                    trackedElements.set(element, null);
                }
            },
            options
        );

        // Return enhanced unregister that also calls all cleanup functions
        return () => {
            // Call all cleanup functions
            for (const [_element, cleanup] of trackedElements.entries()) {
                if (cleanup && typeof cleanup === 'function') {
                    try {
                        cleanup();
                    } catch (error) {
                        console.error(`[DOM Observer Helpers] Cleanup error for ${name}:`, error);
                    }
                }
            }

            // Clear tracked elements
            trackedElements.clear();

            unregister();
        };
    }

    /**
     * Create a simplified MutationObserver with automatic cleanup
     * Wrapper around native MutationObserver that returns unwatch function
     *
     * @param {Element} element - Element to observe
     * @param {Function} callback - Callback function (receives mutations, observer)
     * @param {Object} options - MutationObserver options (default: { childList: true, subtree: true })
     * @returns {Function} Unwatch function (disconnects observer)
     *
     * @example
     * // Before (25 lines)
     * let observer = null;
     * const cleanup = () => {
     *     if (observer) {
     *         observer.disconnect();
     *         observer = null;
     *     }
     * };
     * observer = new MutationObserver(() => { ... });
     * observer.observe(element, { childList: true });
     *
     * // After (5 lines)
     * const unwatch = createMutationWatcher(element, () => {
     *     // callback
     * }, { childList: true });
     */
    function createMutationWatcher(element, callback, options = null) {
        if (!element) {
            console.warn('[DOM Observer Helpers] createMutationWatcher called with null element');
            return () => {}; // Return no-op unwatch function
        }

        // Default options
        const observerOptions = options || {
            childList: true,
            subtree: true,
        };

        const observer = new MutationObserver((mutations) => {
            callback(mutations, observer);
        });

        observer.observe(element, observerOptions);

        // Return unwatch function
        return () => {
            observer.disconnect();
        };
    }

    /**
     * Create a persistent display helper
     * Handles cleanup and re-creation of DOM elements on re-render
     *
     * @param {string} name - Helper name for debugging
     * @param {string|string[]} classNames - Class name(s) to watch for
     * @param {Function} createFn - Function to create display element (receives container)
     * @param {Object} options - Optional configuration
     * @param {boolean} options.debounce - Enable debouncing
     * @param {number} options.debounceDelay - Debounce delay in ms
     * @returns {Function} Unregister function
     *
     * @example
     * this.unregister = createPersistentDisplay(
     *     'MyDisplay',
     *     'container-class',
     *     (container) => {
     *         const display = document.createElement('div');
     *         display.className = 'my-display';
     *         display.textContent = 'Hello';
     *         container.appendChild(display);
     *     }
     * );
     */
    function createPersistentDisplay(name, classNames, createFn, options = {}) {
        return createSingletonObserver(
            name,
            classNames,
            (container) => {
                try {
                    createFn(container);
                } catch (error) {
                    console.error(`[DOM Observer Helpers] createPersistentDisplay error for ${name}:`, error);
                }
            },
            options
        );
    }

    var domObserverHelpers = /*#__PURE__*/Object.freeze({
        __proto__: null,
        createMutationWatcher: createMutationWatcher,
        createPersistentDisplay: createPersistentDisplay,
        createSingletonObserver: createSingletonObserver,
        createTrackedObserver: createTrackedObserver
    });

    /**
     * Timer Registry Utility
     * Centralized registration for intervals and timeouts.
     */

    /**
     * Create a timer registry for deterministic teardown.
     * @returns {{
     *   registerInterval: (intervalId: number) => void,
     *   registerTimeout: (timeoutId: number) => void,
     *   clearAll: () => void
     * }} Timer registry API
     */
    function createTimerRegistry() {
        const intervals = [];
        const timeouts = [];

        const registerInterval = (intervalId) => {
            if (!intervalId) {
                console.warn('[TimerRegistry] registerInterval called with invalid interval id');
                return;
            }

            intervals.push(intervalId);
        };

        const registerTimeout = (timeoutId) => {
            if (!timeoutId) {
                console.warn('[TimerRegistry] registerTimeout called with invalid timeout id');
                return;
            }

            timeouts.push(timeoutId);
        };

        const clearAll = () => {
            intervals.forEach((intervalId) => {
                try {
                    clearInterval(intervalId);
                } catch (error) {
                    console.error('[TimerRegistry] Failed to clear interval:', error);
                }
            });
            intervals.length = 0;

            timeouts.forEach((timeoutId) => {
                try {
                    clearTimeout(timeoutId);
                } catch (error) {
                    console.error('[TimerRegistry] Failed to clear timeout:', error);
                }
            });
            timeouts.length = 0;
        };

        return {
            registerInterval,
            registerTimeout,
            clearAll,
        };
    }

    var timerRegistry = /*#__PURE__*/Object.freeze({
        __proto__: null,
        createTimerRegistry: createTimerRegistry
    });

    /**
     * Token Valuation Utility
     * Shared logic for calculating dungeon token and task token values
     */


    /**
     * The dungeon currency tokens (Pirate Cove, Chimerical Dungeon, Sinister Dungeon, Enchanted
     * Dungeon, Constellation Temple) - none trade directly on the market, but each is spendable in its
     * own Token Shop for an item that does, so calculateDungeonTokenValue can derive a gold-per-token
     * rate for each.
     */
    const DUNGEON_TOKEN_HRIDS = new Set([
        '/items/chimerical_token',
        '/items/sinister_token',
        '/items/enchanted_token',
        '/items/pirate_token',
        '/items/constellation_token',
    ]);

    /**
     * Resolve which market price side the current pricing-mode settings select: bid for
     * Conservative/Patient Buy (buy-side-cheap convention), ask for Hybrid/Optimistic - or always
     * bid when mode-respect is disabled.
     * @param {string} pricingModeSetting - Config setting key for pricing mode
     * @param {string|null} respectModeSetting - Config setting key for the respect-mode flag (an unknown key or
     *     absent setting falls back to true, i.e. the pricing mode is respected)
     * @returns {'bid'|'ask'} The selected market price side
     */
    function resolvePricingSide(pricingModeSetting, respectModeSetting) {
        const pricingMode = config.getSettingValue(pricingModeSetting, 'conservative');
        const respectPricingMode = config.getSettingValue(respectModeSetting, true);
        return !respectPricingMode ? 'bid' : pricingMode === 'conservative' || pricingMode === 'patientBuy' ? 'bid' : 'ask';
    }

    /**
     * Calculate dungeon token value based on best shop item value
     * Uses "best market value per token" approach: finds the shop item with highest (market price / token cost)
     * @param {string} tokenHrid - Token HRID (e.g., '/items/chimerical_token')
     * @param {string} pricingModeSetting - Config setting key for pricing mode (default: 'profitCalc_pricingMode')
     * @param {string} respectModeSetting - Config setting key for respect pricing mode flag (default: 'expectedValue_respectPricingMode')
     * @returns {{value: number, isOutlier: boolean}|null} Value per token (outlier-guard clamped) and whether the
     *   winning shop item's/essence's price was substituted by the outlier guard, or null if no data
     */
    function calculateDungeonTokenValue(
        tokenHrid,
        pricingModeSetting = 'profitCalc_pricingMode',
        respectModeSetting = 'expectedValue_respectPricingMode'
    ) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return null;

        // Get all shop items for this token type
        const shopItems = Object.values(gameData.shopItemDetailMap || {}).filter(
            (item) => item.costs && item.costs[0]?.itemHrid === tokenHrid
        );

        if (shopItems.length === 0) return null;

        let bestValuePerToken = 0;
        let bestIsOutlier = false;

        // For each shop item, calculate market price / token cost
        for (const shopItem of shopItems) {
            const itemHrid = shopItem.itemHrid;
            const tokenCost = shopItem.costs[0].count;

            const mode = resolvePricingSide(pricingModeSetting, respectModeSetting);
            const priceInfo = getItemPriceOutlierInfo(itemHrid, { mode });
            const marketPrice = priceInfo.value || 0;
            if (marketPrice <= 0) continue;

            // Calculate value per token
            const valuePerToken = marketPrice / tokenCost;

            // Keep track of best value
            if (valuePerToken > bestValuePerToken) {
                bestValuePerToken = valuePerToken;
                bestIsOutlier = priceInfo.isOutlier;
            }
        }

        // Fallback to essence price if no shop items found
        if (bestValuePerToken === 0) {
            const essenceMap = {
                '/items/chimerical_token': '/items/chimerical_essence',
                '/items/sinister_token': '/items/sinister_essence',
                '/items/enchanted_token': '/items/enchanted_essence',
                '/items/pirate_token': '/items/pirate_essence',
                '/items/constellation_token': '/items/constellation_essence',
            };

            const essenceHrid = essenceMap[tokenHrid];
            if (essenceHrid) {
                const mode = resolvePricingSide(pricingModeSetting, respectModeSetting);
                const essencePriceInfo = getItemPriceOutlierInfo(essenceHrid, { mode });
                const marketPrice = essencePriceInfo.value || 0;

                return marketPrice > 0 ? { value: marketPrice, isOutlier: essencePriceInfo.isOutlier } : null;
            }
        }

        return bestValuePerToken > 0 ? { value: bestValuePerToken, isOutlier: bestIsOutlier } : null;
    }

    const LABYRINTH_TOKEN_HRID = '/items/labyrinth_token';

    /**
     * The Labyrinth scrolls ("seals"). They cannot be traded, but each costs SCROLL_TOKEN_COST
     * Labyrinth Tokens in the Labyrinth shop.
     */
    const SCROLL_HRIDS = new Set([
        '/items/seal_of_action_speed',
        '/items/seal_of_attack_speed',
        '/items/seal_of_cast_speed',
        '/items/seal_of_combat_drop',
        '/items/seal_of_critical_rate',
        '/items/seal_of_damage',
        '/items/seal_of_efficiency',
        '/items/seal_of_gathering',
        '/items/seal_of_gourmet',
        '/items/seal_of_processing',
        '/items/seal_of_rare_find',
        '/items/seal_of_wisdom',
    ]);

    const SCROLL_TOKEN_COST = 30;

    /** Items valued through the Labyrinth shop: the token itself and the scrolls. */
    const LABYRINTH_VALUED_HRIDS = new Set([LABYRINTH_TOKEN_HRID, ...SCROLL_HRIDS]);

    /**
     * Value of one Labyrinth Token: the best market value per token among the Labyrinth shop's items
     * (price x output count / token cost), on the side the profit pricing mode selects.
     * @returns {{value: number, isOutlier: boolean}|null} null when no shop item has a market price
     */
    function calculateLabyrinthTokenValue() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return null;

        const mode = resolvePricingSide('profitCalc_pricingMode', null);
        let best = null;
        for (const shopItem of Object.values(gameData.labyrinthShopItemDetailMap || {})) {
            const tokenCost = shopItem.cost?.count || 0;
            if (tokenCost <= 0) continue;

            const priceInfo = getItemPriceOutlierInfo(shopItem.itemHrid, { mode });
            const marketPrice = priceInfo.value || 0;
            if (marketPrice <= 0) continue;

            const valuePerToken = (marketPrice * (shopItem.outputCount || 1)) / tokenCost;
            if (!best || valuePerToken > best.value) {
                best = { value: valuePerToken, isOutlier: priceInfo.isOutlier };
            }
        }
        return best;
    }

    /**
     * Value of one Labyrinth Token or one Labyrinth scroll (SCROLL_TOKEN_COST tokens' worth).
     * @param {string} itemHrid - A member of LABYRINTH_VALUED_HRIDS
     * @returns {{value: number, isOutlier: boolean}|null} null for other items or when there is no data
     */
    function calculateLabyrinthItemValue(itemHrid) {
        if (!LABYRINTH_VALUED_HRIDS.has(itemHrid)) return null;
        const token = calculateLabyrinthTokenValue();
        if (!token) return null;
        return itemHrid === LABYRINTH_TOKEN_HRID
            ? token
            : { value: token.value * SCROLL_TOKEN_COST, isOutlier: token.isOutlier };
    }

    /**
     * Calculate task token value based on best chest expected value
     * @returns {number} Value per token, or 0 if no data
     */
    function calculateTaskTokenValue() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return 0;

        // Get all chest items (Large Artisan's Crate, Large Meteorite Cache, Large Treasure Chest)
        const chestHrids = ['/items/large_artisans_crate', '/items/large_meteorite_cache', '/items/large_treasure_chest'];

        const bestChestValue = 0;

        for (const chestHrid of chestHrids) {
            const itemDetails = dataManager.getItemDetails(chestHrid);
            if (!itemDetails || !itemDetails.isOpenable) continue;

            // Calculate expected value for this chest
            // Note: This would require expectedValueCalculator, but to avoid circular dependency,
            // we'll let the caller handle this or import it locally where needed
            // For now, return 0 as placeholder
        }

        // Task Token cost for chests is 30
        const tokenCost = 30;

        return bestChestValue / tokenCost;
    }

    var tokenValuation = /*#__PURE__*/Object.freeze({
        __proto__: null,
        DUNGEON_TOKEN_HRIDS: DUNGEON_TOKEN_HRIDS,
        LABYRINTH_TOKEN_HRID: LABYRINTH_TOKEN_HRID,
        LABYRINTH_VALUED_HRIDS: LABYRINTH_VALUED_HRIDS,
        SCROLL_HRIDS: SCROLL_HRIDS,
        SCROLL_TOKEN_COST: SCROLL_TOKEN_COST,
        calculateDungeonTokenValue: calculateDungeonTokenValue,
        calculateLabyrinthItemValue: calculateLabyrinthItemValue,
        calculateTaskTokenValue: calculateTaskTokenValue,
        resolvePricingSide: resolvePricingSide
    });

    /**
     * Special-Currency Shop Data (TLA-041E)
     *
     * Pure data normalization over the game's official special-currency shops
     * (`shopItemDetailMap` for dungeon tokens, `taskShopItemDetailMap`, `labyrinthShopItemDetailMap`).
     * No valuation logic lives here (no Ask/EV/opportunity math) - just "what can be bought, with which
     * currency, at what cost/outputCount" - so both Profile Score's acquisition resolver and the
     * existing Token Tooltip feature can read the same shop facts without duplicating the map-scanning.
     */


    let cachedEntries = null;
    let cachedSource = null;

    /**
     * @param {Object} shopItem
     * @param {string} costItemHrid
     * @param {number} costCount
     * @param {number} outputCount
     * @param {Object} itemDetailMap
     * @returns {{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}}
     */
    function normalizeEntry(shopItem, costItemHrid, costCount, outputCount, itemDetailMap) {
        return {
            itemHrid: shopItem.itemHrid,
            currencyHrid: costItemHrid,
            tokenCost: costCount,
            outputCount: outputCount || 1,
            isOpenable: !!itemDetailMap?.[shopItem.itemHrid]?.isOpenable,
        };
    }

    /**
     * @param {Object} gameData
     * @returns {Array<{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}>}
     */
    function computeEntries(gameData) {
        const itemDetailMap = gameData.itemDetailMap || {};
        const entries = [];

        for (const shopItem of Object.values(gameData.shopItemDetailMap || {})) {
            const cost = shopItem.costs?.[0];
            if (!cost || !cost.itemHrid || cost.itemHrid === '/items/coin' || !(cost.count > 0)) continue;
            entries.push(normalizeEntry(shopItem, cost.itemHrid, cost.count, shopItem.outputCount, itemDetailMap));
        }

        for (const shopItem of Object.values(gameData.taskShopItemDetailMap || {})) {
            const cost = shopItem.cost;
            if (!cost?.itemHrid || !(cost.count > 0)) continue;
            entries.push(normalizeEntry(shopItem, cost.itemHrid, cost.count, shopItem.outputCount, itemDetailMap));
        }

        for (const shopItem of Object.values(gameData.labyrinthShopItemDetailMap || {})) {
            const cost = shopItem.cost;
            if (!cost?.itemHrid || !(cost.count > 0)) continue;
            entries.push(normalizeEntry(shopItem, cost.itemHrid, cost.count, shopItem.outputCount, itemDetailMap));
        }

        return entries;
    }

    /**
     * All official special-currency shop outputs across dungeon/task/labyrinth shops, normalized to one
     * shape. Cached per game-data snapshot (invalidated automatically when `dataManager` hands out a new
     * client-data object, e.g. on character switch), since these are static shop facts, not market prices.
     * @returns {Array<{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}>}
     */
    function getAllSpecialCurrencyShopEntries() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return [];

        if (cachedSource === gameData) return cachedEntries;

        cachedEntries = computeEntries(gameData);
        cachedSource = gameData;
        return cachedEntries;
    }

    /**
     * @param {string} currencyHrid - e.g. '/items/task_token'
     * @returns {Array<{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}>}
     */
    function getShopEntriesForCurrency(currencyHrid) {
        return getAllSpecialCurrencyShopEntries().filter((entry) => entry.currencyHrid === currencyHrid);
    }

    /**
     * Look up an item's own official special-currency purchase, if it is directly buyable from any of
     * the three special-currency shops.
     * @param {string} itemHrid
     * @returns {{currencyHrid: string, tokenCost: number, outputCount: number}|null}
     */
    function findShopPurchaseInfo(itemHrid) {
        const entry = getAllSpecialCurrencyShopEntries().find((e) => e.itemHrid === itemHrid);
        if (!entry) return null;
        return { currencyHrid: entry.currencyHrid, tokenCost: entry.tokenCost, outputCount: entry.outputCount };
    }

    /**
     * Shop Redemption Valuation
     * Indirect pricing for items with no direct market price but an official special-currency shop
     * purchase (e.g. seals bought with labyrinth tokens): implied value = currency value × tokenCost
     * ÷ outputCount, where the currency itself is valued at its best tradeable redemption across the
     * special-currency shops. `resolveCurrencyValue` is also exported for the mirror case - a dropped
     * item that is itself a shop currency (e.g. labyrinth tokens from Purdora's boxes). Consumers opt
     * in through expected-value-calculator's `allowIndirect` flag. This module must never import
     * expected-value-calculator (circular dependency: it already imports token-valuation).
     */


    const PRICING_MODE_SETTING = 'profitCalc_pricingMode';
    const RESPECT_MODE_SETTING = 'expectedValue_respectPricingMode';

    /**
     * Value one special currency at its best tradeable redemption across the special-currency shops.
     * Dungeon tokens reuse `calculateDungeonTokenValue` (outlier clamping + essence fallback); every
     * other currency takes the highest (price × outputCount ÷ tokenCost) over its own shop entries -
     * the same shape as the dungeon-token formula, which omits outputCount only because every dungeon
     * shop entry yields a single output. Exported so expected-value-calculator can price a dropped
     * item that is itself a shop currency (e.g. labyrinth tokens). Currencies whose every redemption
     * output is itself unpriced fall back to `containerValueLookup` for openable outputs (e.g. task
     * tokens, whose chests are valued by the caller's converged container cache); without a lookup,
     * or when the lookup also yields nothing, they stay null.
     * @param {string} currencyHrid - e.g. '/items/labyrinth_token'
     * @param {{containerValueLookup?: (itemHrid: string) => number}} [opts] - tier-3 hook: value of an
     *   openable, unpriced shop output (container EV), injected to avoid a circular import
     * @returns {{value: number, isOutlier: boolean}|null} Value per currency unit, or null
     */
    function resolveCurrencyValue(currencyHrid, { containerValueLookup } = {}) {
        if (DUNGEON_TOKEN_HRIDS.has(currencyHrid)) {
            return calculateDungeonTokenValue(currencyHrid, PRICING_MODE_SETTING, RESPECT_MODE_SETTING);
        }

        const mode = resolvePricingSide(PRICING_MODE_SETTING, RESPECT_MODE_SETTING);
        let bestValuePerToken = 0;
        let bestIsOutlier = false;

        for (const entry of getShopEntriesForCurrency(currencyHrid)) {
            const priceInfo = getItemPriceOutlierInfo(entry.itemHrid, { mode });
            let outputValue = priceInfo.value || 0;
            let isOutlier = priceInfo.isOutlier;
            // Tier-3 fallback: an openable output with no market price (e.g. a task chest) is valued
            // by the injected lookup - a plain cache read on the caller side, never a recursive call.
            if (!(outputValue > 0) && entry.isOpenable && containerValueLookup) {
                const containerValue = containerValueLookup(entry.itemHrid);
                if (containerValue > 0) {
                    outputValue = containerValue;
                    isOutlier = false;
                }
            }
            if (!(outputValue > 0)) continue;
            const valuePerToken = (outputValue * (entry.outputCount || 1)) / entry.tokenCost;
            if (valuePerToken > bestValuePerToken) {
                bestValuePerToken = valuePerToken;
                bestIsOutlier = isOutlier;
            }
        }

        return bestValuePerToken > 0 ? { value: bestValuePerToken, isOutlier: bestIsOutlier } : null;
    }

    /**
     * Resolve an item's implied value through its official special-currency shop purchase. Returns
     * null (never a fake zero) when the item is not shop-purchased or its currency cannot be priced.
     * The implied value is not taxed - shop-redeemed items cannot be relisted on the market, mirroring
     * how the dungeon-token special case is treated upstream.
     * @param {string} itemHrid - e.g. '/items/seal_of_efficiency'
     * @param {{containerValueLookup?: (itemHrid: string) => number}} [opts] - forwarded to
     *   `resolveCurrencyValue` for the tier-3 container-EV fallback
     * @returns {{value: number, isOutlier: boolean, currencyHrid: string, tokenCost: number, outputCount: number}|null}
     */
    function resolveShopRedemptionValue(itemHrid, opts = {}) {
        const purchase = findShopPurchaseInfo(itemHrid);
        if (!purchase) return null;

        const currencyValue = resolveCurrencyValue(purchase.currencyHrid, opts);
        if (!currencyValue || !(currencyValue.value > 0)) return null;

        const outputCount = purchase.outputCount || 1;
        return {
            value: (currencyValue.value * purchase.tokenCost) / outputCount,
            isOutlier: currencyValue.isOutlier || false,
            currencyHrid: purchase.currencyHrid,
            tokenCost: purchase.tokenCost,
            outputCount,
        };
    }

    /**
     * Worker Pool Manager
     * Manages a pool of Web Workers for parallel task execution
     */

    class WorkerPool {
        constructor(workerScript, poolSize = null) {
            // Auto-detect optimal pool size (max 4 workers)
            this.poolSize = poolSize || Math.min(navigator.hardwareConcurrency || 2, 4);
            this.workerScript = workerScript;
            this.workers = [];
            this.taskQueue = [];
            this.activeWorkers = new Set();
            this.nextTaskId = 0;
            this.initialized = false;
        }

        /**
         * Initialize the worker pool
         */
        async initialize() {
            if (this.initialized) {
                return;
            }

            try {
                // Create workers
                for (let i = 0; i < this.poolSize; i++) {
                    const worker = new Worker(URL.createObjectURL(this.workerScript));
                    this.workers.push({
                        id: i,
                        worker,
                        busy: false,
                        currentTask: null,
                    });
                }

                this.initialized = true;
            } catch (error) {
                console.error('[WorkerPool] Failed to initialize:', error);
                throw error;
            }
        }

        /**
         * Execute a task in the worker pool
         * @param {Object} taskData - Data to send to worker
         * @returns {Promise} Promise that resolves with worker result
         */
        async execute(taskData) {
            if (!this.initialized) {
                await this.initialize();
            }

            return new Promise((resolve, reject) => {
                const taskId = this.nextTaskId++;
                const task = {
                    id: taskId,
                    data: taskData,
                    resolve,
                    reject,
                    timestamp: Date.now(),
                };

                // Try to assign to an available worker immediately
                const availableWorker = this.workers.find((w) => !w.busy);

                if (availableWorker) {
                    this.assignTask(availableWorker, task);
                } else {
                    // Queue the task if all workers are busy
                    this.taskQueue.push(task);
                }
            });
        }

        /**
         * Execute multiple tasks in parallel
         * @param {Array} taskDataArray - Array of task data objects
         * @returns {Promise<Array>} Promise that resolves with array of results
         */
        async executeAll(taskDataArray) {
            if (!this.initialized) {
                await this.initialize();
            }

            const promises = taskDataArray.map((taskData) => this.execute(taskData));
            return Promise.all(promises);
        }

        /**
         * Assign a task to a worker
         * @private
         */
        assignTask(workerWrapper, task) {
            workerWrapper.busy = true;
            workerWrapper.currentTask = task;

            // Set up message handler for this specific task
            const messageHandler = (e) => {
                const { taskId, result, error } = e.data;

                if (taskId === task.id) {
                    // Clean up
                    workerWrapper.worker.removeEventListener('message', messageHandler);
                    workerWrapper.worker.removeEventListener('error', errorHandler);
                    workerWrapper.busy = false;
                    workerWrapper.currentTask = null;

                    // Resolve or reject the promise
                    if (error) {
                        task.reject(new Error(error));
                    } else {
                        task.resolve(result);
                    }

                    // Process next task in queue
                    this.processQueue();
                }
            };

            const errorHandler = (error) => {
                console.error('[WorkerPool] Worker error:', error);
                workerWrapper.worker.removeEventListener('message', messageHandler);
                workerWrapper.worker.removeEventListener('error', errorHandler);
                workerWrapper.busy = false;
                workerWrapper.currentTask = null;

                task.reject(error);

                // Process next task in queue
                this.processQueue();
            };

            workerWrapper.worker.addEventListener('message', messageHandler);
            workerWrapper.worker.addEventListener('error', errorHandler);

            // Send task to worker
            workerWrapper.worker.postMessage({
                taskId: task.id,
                data: task.data,
            });
        }

        /**
         * Process the next task in the queue
         * @private
         */
        processQueue() {
            if (this.taskQueue.length === 0) {
                return;
            }

            const availableWorker = this.workers.find((w) => !w.busy);
            if (availableWorker) {
                const task = this.taskQueue.shift();
                this.assignTask(availableWorker, task);
            }
        }

        /**
         * Get pool statistics
         */
        getStats() {
            return {
                poolSize: this.poolSize,
                busyWorkers: this.workers.filter((w) => w.busy).length,
                queuedTasks: this.taskQueue.length,
                totalWorkers: this.workers.length,
            };
        }

        /**
         * Terminate all workers and clean up
         */
        terminate() {
            for (const workerWrapper of this.workers) {
                workerWrapper.worker.terminate();
            }

            this.workers = [];
            this.taskQueue = [];
            this.initialized = false;
        }
    }

    /**
     * Expected Value Calculator Worker Manager
     * Manages a worker pool for parallel EV container calculations
     */


    // Worker pool instance
    let workerPool = null;

    // Worker script as inline string
    const WORKER_SCRIPT = `
// Cache for EV calculation results
const evCache = new Map();

/**
 * Calculate expected value for a single container
 * @param {Object} data - Container calculation data
 * @returns {Object} {containerHrid, ev}
 */
function calculateContainerEV(data) {
    const { containerHrid, dropTable, priceMap, MARKET_TAX } = data;

    if (!dropTable || dropTable.length === 0) {
        return { containerHrid, ev: null };
    }

    let totalExpectedValue = 0;

    // Calculate expected value for each drop
    for (const drop of dropTable) {
        const itemHrid = drop.itemHrid;
        const dropRate = drop.dropRate || 0;
        const minCount = drop.minCount || 0;
        const maxCount = drop.maxCount || 0;

        // Skip invalid drops
        if (dropRate <= 0 || (minCount === 0 && maxCount === 0)) {
            continue;
        }

        // Calculate average drop count
        const avgCount = (minCount + maxCount) / 2;

        // Get price for this drop
        const priceData = priceMap[itemHrid];
        if (!priceData || priceData.price === null) {
            continue; // Skip drops with missing data
        }

        const price = priceData.price;
        const needsTax = priceData.needsTax;

        // Tax strictly follows the resolver's needsTax contract - never item tradability
        // (real game data omits isTradable for untradeable items like dungeon tokens/cowbells).
        const dropValue = needsTax
            ? avgCount * dropRate * price * (1 - MARKET_TAX)
            : avgCount * dropRate * price;

        totalExpectedValue += dropValue;
    }

    return { containerHrid, ev: totalExpectedValue };
}

/**
 * Calculate EV for a batch of containers
 * @param {Array} containers - Array of container data objects
 * @returns {Array} Array of {containerHrid, ev} results
 */
function calculateBatchEV(containers) {
    const results = [];

    for (const container of containers) {
        const result = calculateContainerEV(container);
        if (result.ev !== null) {
            evCache.set(result.containerHrid, result.ev);
        }
        results.push(result);
    }

    return results;
}

self.onmessage = function (e) {
    const { taskId, data } = e.data;
    try {
        const { action, params } = data;

        if (action === 'calculateBatch') {
            const results = calculateBatchEV(params.containers);
            self.postMessage({ taskId, result: results });
        } else if (action === 'clearCache') {
            evCache.clear();
            self.postMessage({ taskId, result: { success: true, message: 'Cache cleared' } });
        } else {
            throw new Error(\`Unknown action: \${action}\`);
        }
    } catch (error) {
        self.postMessage({ taskId, error: error.message || String(error) });
    }
};
`;

    /**
     * Get or create the worker pool instance
     */
    async function getWorkerPool() {
        if (workerPool) {
            return workerPool;
        }

        try {
            // Create worker blob from inline script
            const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });

            // Initialize worker pool with 2-4 workers
            workerPool = new WorkerPool(blob);
            await workerPool.initialize();

            return workerPool;
        } catch (error) {
            throw error;
        }
    }

    /**
     * Calculate EV for multiple containers in parallel
     * @param {Array} containers - Array of container data objects
     * @returns {Promise<Array>} Array of {containerHrid, ev} results
     */
    async function calculateEVBatch(containers) {
        const pool = await getWorkerPool();

        // Split containers into chunks for parallel processing
        const chunkSize = Math.ceil(containers.length / pool.getStats().poolSize);
        const chunks = [];

        for (let i = 0; i < containers.length; i += chunkSize) {
            chunks.push(containers.slice(i, i + chunkSize));
        }

        // Process chunks in parallel
        const tasks = chunks.map((chunk) => ({
            action: 'calculateBatch',
            params: { containers: chunk },
        }));

        const results = await pool.executeAll(tasks);

        // Flatten results
        return results.flat();
    }

    /**
     * Expected Value Calculator Module
     * Calculates expected value for openable containers
     */


    /**
     * ExpectedValueCalculator class handles EV calculations for openable containers
     */
    class ExpectedValueCalculator {
        constructor() {
            // Constants
            this.MARKET_TAX = MARKET_TAX;
            this.CONVERGENCE_ITERATIONS = 4; // Nested container convergence

            // Cache for container EVs
            this.containerCache = new Map();

            // Special item HRIDs
            this.COIN_HRID = '/items/coin';
            this.COWBELL_HRID = '/items/cowbell';
            this.COWBELL_BAG_HRID = '/items/bag_of_10_cowbells';

            // Dungeon token HRIDs
            this.DUNGEON_TOKENS = [
                '/items/chimerical_token',
                '/items/sinister_token',
                '/items/enchanted_token',
                '/items/pirate_token',
                '/items/constellation_token',
            ];

            // Flag to track if initialized
            this.isInitialized = false;

            // Retry handler reference for cleanup
            this.retryHandler = null;
        }

        /**
         * Initialize the calculator
         * Pre-calculates all openable containers with nested convergence
         */
        async initialize() {
            if (this.isInitialized) {
                return true;
            }

            if (!dataManager.getInitClientData()) {
                // Init data not yet available - set up retry on next character update
                if (!this.retryHandler) {
                    this.retryHandler = () => {
                        this.initialize(); // Retry initialization
                    };
                    dataManager.on('character_initialized', this.retryHandler);
                }
                return false;
            }

            // Data is available - remove retry handler if it exists
            if (this.retryHandler) {
                dataManager.off('character_initialized', this.retryHandler);
                this.retryHandler = null;
            }

            // Wait for market data to load
            if (!marketAPI.isLoaded()) {
                await marketAPI.fetch(true); // Force fresh fetch on init
            }

            // Calculate all containers with 4-iteration convergence for nesting (now async with workers)
            await this.calculateNestedContainers();

            this.isInitialized = true;

            // Notify listeners that calculator is ready
            dataManager.emit('expected_value_initialized', { timestamp: Date.now() });

            return true;
        }

        /**
         * Calculate all containers with nested convergence using workers
         * Iterates 4 times to resolve nested container values
         */
        async calculateNestedContainers() {
            const initData = dataManager.getInitClientData();
            if (!initData || !initData.openableLootDropMap) {
                return;
            }

            // Get all openable container HRIDs
            const containerHrids = Object.keys(initData.openableLootDropMap);

            // Iterate 4 times for convergence (handles nesting depth)
            for (let iteration = 0; iteration < this.CONVERGENCE_ITERATIONS; iteration++) {
                // Build price map for all items (includes cached container EVs from previous iterations)
                const priceMap = this.buildPriceMap(containerHrids, initData);

                // Prepare container data for workers
                const containerData = containerHrids.map((containerHrid) => ({
                    containerHrid,
                    dropTable: initData.openableLootDropMap[containerHrid],
                    priceMap,
                    MARKET_TAX: this.MARKET_TAX,
                }));

                // Calculate all containers in parallel using workers
                try {
                    const results = await calculateEVBatch(containerData);

                    // Update cache with results
                    for (const result of results) {
                        if (result.ev !== null) {
                            this.containerCache.set(result.containerHrid, result.ev);
                        }
                    }
                } catch (error) {
                    // Worker failed, fall back to main thread calculation
                    console.warn('[ExpectedValueCalculator] Worker failed, falling back to main thread:', error);
                    for (const containerHrid of containerHrids) {
                        const ev = this.calculateSingleContainer(containerHrid, initData);
                        if (ev !== null) {
                            this.containerCache.set(containerHrid, ev);
                        }
                    }
                }
            }
        }

        /**
         * Build price map for all items needed for container calculations
         * @param {Array} containerHrids - Array of container HRIDs
         * @param {Object} initData - Game data
         * @returns {Object} Map of itemHrid to {price, needsTax}
         */
        buildPriceMap(containerHrids, initData) {
            const priceMap = {};
            const processedItems = new Set();

            // Collect all unique items from all containers
            for (const containerHrid of containerHrids) {
                const dropTable = initData.openableLootDropMap[containerHrid];
                if (!dropTable) continue;

                for (const drop of dropTable) {
                    const itemHrid = drop.itemHrid;
                    if (processedItems.has(itemHrid)) continue;
                    processedItems.add(itemHrid);

                    // Resolve price together with the tax contract - tax strictly follows needsTax,
                    // never item tradability (real game data omits isTradable for untradeable items).
                    // allowIndirect lets task tokens (and other shop currencies priced only through
                    // openable outputs) enter the worker's price map, so per-iteration container EVs
                    // and token prices converge together.
                    const resolved = this.resolveSellSideValue(itemHrid, 0, { allowIndirect: true });

                    priceMap[itemHrid] = {
                        price: resolved ? resolved.value : null,
                        needsTax: resolved ? resolved.needsTax || false : false,
                    };
                }
            }

            return priceMap;
        }

        /**
         * Calculate expected value for a single container
         * @param {string} containerHrid - Container item HRID
         * @param {Object} initData - Cached game data (optional, will fetch if not provided)
         * @returns {number|null} Expected value or null if unavailable
         */
        calculateSingleContainer(containerHrid, initData = null) {
            // Use cached data if provided, otherwise fetch
            if (!initData) {
                initData = dataManager.getInitClientData();
            }
            if (!initData || !initData.openableLootDropMap) {
                return null;
            }

            // Get drop table for this container
            const dropTable = initData.openableLootDropMap[containerHrid];
            if (!dropTable || dropTable.length === 0) {
                return null;
            }

            let totalExpectedValue = 0;

            // Calculate expected value for each drop
            for (const drop of dropTable) {
                const itemHrid = drop.itemHrid;
                const dropRate = drop.dropRate || 0;
                const minCount = drop.minCount || 0;
                const maxCount = drop.maxCount || 0;

                // Skip invalid drops
                if (dropRate <= 0 || (minCount === 0 && maxCount === 0)) {
                    continue;
                }

                // Calculate average drop count
                const avgCount = (minCount + maxCount) / 2;

                // Resolve price together with the tax contract - tax strictly follows needsTax,
                // never item tradability (real game data omits isTradable for untradeable items).
                // allowIndirect: same resolver and formula as the worker path - the fallback pass
                // (worker unavailable) must price identically, including tier-3 container-EV chains.
                const resolved = this.resolveSellSideValue(itemHrid, 0, { allowIndirect: true });

                if (!resolved) {
                    continue; // Skip drops with missing data
                }

                const dropValue = resolved.needsTax
                    ? calculatePriceAfterTax(avgCount * dropRate * resolved.value, this.MARKET_TAX)
                    : avgCount * dropRate * resolved.value;
                totalExpectedValue += dropValue;
            }

            // Cache the result for future lookups
            if (totalExpectedValue > 0) {
                this.containerCache.set(containerHrid, totalExpectedValue);
            }

            return totalExpectedValue;
        }

        /**
         * Resolve a sell-side economic value for an item, applying the same special-case rules
         * (Coin, Cowbell, dungeon tokens, cached container EV, ordinary market item) used for drop
         * plus metadata describing the source and whether market tax still needs to be
         * applied by the caller. `needsTax` is the sole tax authority: callers valuing an actual
         * sale (e.g. drop valuation, offline gains) should apply `calculatePriceAfterTax` exactly
         * when it is true - never gate on item tradability, which real game data omits entirely
         * for untradeable items.
         * @param {string} itemHrid - Item HRID
         * @param {number} [enhancementLevel=0] - Enhancement level (ignored for special currencies)
         * @param {Object} [options] - Options
         * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for
         *     items with no direct market price. Default off keeps existing behavior untouched.
         * @param {boolean} [options.allowOtherSide=false] - Opt into valuing an item with no price on
         *     the configured sell side at the other side of the book (bid, then ask). Only consulted
         *     together with `allowIndirect`. Default off keeps existing behavior untouched.
         * @returns {{value: number, source: string, needsTax: boolean, otherSide?: string}|null} Resolved
         *     value or null
         */
        resolveSellSideValue(itemHrid, enhancementLevel = 0, { allowIndirect = false, allowOtherSide = false } = {}) {
            // Special case: Coin (face value = 1, never taxed)
            if (itemHrid === this.COIN_HRID) {
                return { value: 1, source: 'coin', needsTax: false, isOutlier: false };
            }

            // Special case: Cowbell (use bag price ÷ 10, with 18% tax)
            if (itemHrid === this.COWBELL_HRID) {
                if (!config.getSetting('expectedValue_includeCowbells')) {
                    return { value: 0, source: 'cowbell', needsTax: false, isOutlier: false };
                }
                // Get Cowbell Bag price using profit context (sell side - you're selling the bag)
                const bagPriceInfo = getItemPriceOutlierInfo(this.COWBELL_BAG_HRID, { context: 'profit', side: 'sell' });
                const bagValue = bagPriceInfo.value || 0;

                if (bagValue > 0) {
                    // Apply 18% market tax (Cowbell Bag only), then divide by 10
                    return {
                        value: calculatePriceAfterTax(bagValue, 0.18) / 10,
                        source: 'cowbell',
                        needsTax: false,
                        isOutlier: bagPriceInfo.isOutlier,
                    };
                }
                return null; // No bag price available
            }

            // Special case: Dungeon Tokens (calculate value from shop items). A token only turns into
            // gold by buying a shop item and selling it on the market, so that sale pays market tax.
            if (this.DUNGEON_TOKENS.includes(itemHrid)) {
                const token = calculateDungeonTokenValue(
                    itemHrid,
                    'profitCalc_pricingMode',
                    'expectedValue_respectPricingMode'
                );
                return token
                    ? { value: token.value, source: 'dungeonToken', needsTax: true, isOutlier: token.isOutlier }
                    : null;
            }

            // Check if this is a nested container (use cached EV, already tax-adjusted per-drop)
            if (this.containerCache.has(itemHrid)) {
                return {
                    value: this.containerCache.get(itemHrid),
                    source: 'expectedValue',
                    needsTax: false,
                    isOutlier: false,
                };
            }

            // Regular market item - get price based on pricing mode (sell side - you're selling drops)
            const dropPriceInfo = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, context: 'profit', side: 'sell' });
            const dropPrice = dropPriceInfo.value;
            if (!(dropPrice > 0)) {
                // Opt-in fallback: derive an implied value through the official special-currency shop
                // redemption chain (e.g. a seal bought with labyrinth tokens). Never consulted unless
                // the caller explicitly passes `allowIndirect` (opt-in: Openable Analytics' calculator
                // wiring is the intended consumer).
                if (!allowIndirect) return null;
                // A drop priced on only one side of the book (e.g. a rare weapon with asks but no buy
                // orders) is still worth something; without this one such drop leaves a container's
                // Expected partial and blanks Luck. A market price beats a derived one, so this runs
                // before the shop chain. (Idea and original patch by Metzli.)
                if (allowOtherSide) {
                    for (const otherMode of ['bid', 'ask']) {
                        const otherSide = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, mode: otherMode });
                        if (otherSide.value > 0) {
                            return {
                                value: otherSide.value,
                                source: 'market',
                                needsTax: true,
                                isOutlier: otherSide.isOutlier,
                                otherSide: otherMode,
                            };
                        }
                    }
                }
                // Tier-3 hook: let the shop chain value openable, unpriced outputs (e.g. task chests)
                // from the converged container cache - a plain map read, never a recursive valuation.
                const containerValueLookup = (hrid) => this.containerCache.get(hrid) ?? 0;
                const indirect = resolveShopRedemptionValue(itemHrid, { containerValueLookup });
                if (indirect) {
                    return {
                        value: indirect.value,
                        source: 'shopRedemption',
                        needsTax: false,
                        isOutlier: indirect.isOutlier || false,
                        currencyHrid: indirect.currencyHrid,
                        tokenCost: indirect.tokenCost,
                        outputCount: indirect.outputCount,
                    };
                }
                // Mirror case: the dropped item is itself a shop currency (e.g. labyrinth tokens from
                // Purdora's boxes) - value it at its own best tradeable redemption. Shop currencies are
                // not market-relistable, so no tax applies (same contract as shopRedemption above).
                const currency = resolveCurrencyValue(itemHrid, { containerValueLookup });
                if (!currency) {
                    // Last resort for an untradable cape whose shop redemption could not be valued:
                    // the cape setting's assumed value (nothing by default). Never taxed - it can't be sold.
                    const capeValue = isUntradableCape(itemHrid) && !isRefinedCape(itemHrid) ? getCapeBaseValue('sell') : 0;
                    return capeValue > 0
                        ? { value: capeValue, source: 'untradableCape', needsTax: false, isOutlier: false }
                        : null;
                }
                return {
                    value: currency.value,
                    source: 'specialCurrency',
                    needsTax: false,
                    isOutlier: currency.isOutlier || false,
                };
            }
            const hasOverride = getCustomPrice(itemHrid, enhancementLevel, 'sell') !== null;
            return {
                value: dropPrice,
                source: hasOverride ? 'custom' : 'market',
                needsTax: true,
                isOutlier: hasOverride ? false : dropPriceInfo.isOutlier,
            };
        }

        /**
         * Resolve a buy-side economic value for an item - the mirror of `resolveSellSideValue` for
         * valuing something being consumed/lost rather than gained. Never taxed (buying, not
         * selling). Openable containers are valued at their ordinary buy price here, not their
         * expected value - consuming a container means losing/re-buying it, not opening it.
         * @param {string} itemHrid - Item HRID
         * @param {number} [enhancementLevel=0] - Enhancement level (ignored for special currencies)
         * @returns {{value: number, source: string}|null} Resolved value or null
         */
        resolveBuySideValue(itemHrid, enhancementLevel = 0) {
            if (itemHrid === this.COIN_HRID) {
                return { value: 1, source: 'coin', isOutlier: false };
            }

            if (itemHrid === this.COWBELL_HRID) {
                if (!config.getSetting('expectedValue_includeCowbells')) {
                    return { value: 0, source: 'cowbell', isOutlier: false };
                }
                const bagPriceInfo = getItemPriceOutlierInfo(this.COWBELL_BAG_HRID, { context: 'profit', side: 'buy' });
                const bagValue = bagPriceInfo.value || 0;
                return bagValue > 0 ? { value: bagValue / 10, source: 'cowbell', isOutlier: bagPriceInfo.isOutlier } : null;
            }

            if (this.DUNGEON_TOKENS.includes(itemHrid)) {
                const token = calculateDungeonTokenValue(
                    itemHrid,
                    'profitCalc_pricingMode',
                    'expectedValue_respectPricingMode'
                );
                return token ? { value: token.value, source: 'dungeonToken', isOutlier: token.isOutlier } : null;
            }

            // Ordinary market item (including a consumed openable - valued as a purchase, not an
            // opening) - get price based on pricing mode (buy side - you're re-acquiring this)
            const buyPriceInfo = getItemPriceOutlierInfo(itemHrid, { enhancementLevel, context: 'profit', side: 'buy' });
            const buyPrice = buyPriceInfo.value;
            if (!(buyPrice > 0)) return null;
            const hasOverride = getCustomPrice(itemHrid, enhancementLevel, 'buy') !== null;
            return {
                value: buyPrice,
                source: hasOverride ? 'custom' : 'market',
                isOutlier: hasOverride ? false : buyPriceInfo.isOutlier,
            };
        }

        /**
         * Get price for a drop item
         * Handles special cases (Coin, Cowbell, Dungeon Tokens, nested containers)
         * @param {string} itemHrid - Item HRID
         * @param {Object} [opts] - Options forwarded to resolveSellSideValue (e.g. { allowIndirect })
         * @returns {number|null} Price or null if unavailable
         */
        getDropPrice(itemHrid, opts) {
            return this.resolveSellSideValue(itemHrid, 0, opts)?.value ?? null;
        }

        /**
         * Get price, outlier-guard status, and tax contract for a drop item - the mirror of
         * `getDropPrice()` for callers that want to show a warning icon when the price was
         * substituted, or to apply tax consistently with the resolver's contract.
         * @param {string} itemHrid - Item HRID
         * @param {Object} [opts] - Options forwarded to resolveSellSideValue (e.g. { allowIndirect })
         * @returns {{value: number|null, isOutlier: boolean, needsTax: boolean}}
         */
        getDropPriceInfo(itemHrid, opts) {
            const resolved = this.resolveSellSideValue(itemHrid, 0, opts);
            return resolved
                ? { value: resolved.value, isOutlier: resolved.isOutlier || false, needsTax: resolved.needsTax || false }
                : { value: null, isOutlier: false, needsTax: false };
        }

        /**
         * Calculate expected value for an openable container
         * @param {string} itemHrid - Container item HRID
         * @param {Object} [options] - Options
         * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for drops
         *     with no direct market price. Default off keeps existing behavior untouched.
         * @param {boolean} [options.allowOtherSide=false] - Opt into valuing a drop with no price on the
         *     sell side at the other side of the book (see resolveSellSideValue).
         * @returns {Object|null} EV data or null
         */
        calculateExpectedValue(itemHrid, { allowIndirect = false, allowOtherSide = false } = {}) {
            if (!this.isInitialized) {
                console.warn('[ExpectedValueCalculator] Not initialized');
                return null;
            }

            // Get item details
            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) {
                return null;
            }

            // Verify this is an openable container
            if (!itemDetails.isOpenable) {
                return null; // Not an openable container
            }

            // Get detailed drop breakdown (calculates with fresh market prices)
            const drops = this.getDropBreakdown(itemHrid, { allowIndirect, allowOtherSide });

            // Calculate total expected value from fresh drop data
            const expectedReturn = drops.reduce((sum, drop) => sum + drop.expectedValue, 0);

            return {
                itemName: getItemName(itemHrid, itemDetails.name),
                itemHrid,
                expectedValue: expectedReturn,
                drops,
                hasOutlierPrices: drops.some((drop) => drop.isOutlier),
            };
        }

        /**
         * Get cached expected value for a container (for use by other modules)
         * @param {string} itemHrid - Container item HRID
         * @returns {number|null} Cached EV or null
         */
        getCachedValue(itemHrid) {
            return this.containerCache.get(itemHrid) || null;
        }

        /**
         * Get detailed drop breakdown for display
         * @param {string} containerHrid - Container HRID
         * @param {Object} [options] - Options
         * @param {boolean} [options.allowIndirect=false] - Opt into the shop-redemption fallback for drops
         *     with no direct market price. Default off keeps existing behavior untouched.
         * @param {boolean} [options.allowOtherSide=false] - Opt into valuing a drop with no price on the
         *     sell side at the other side of the book (see resolveSellSideValue).
         * @returns {Array} Array of drop objects
         */
        getDropBreakdown(containerHrid, { allowIndirect = false, allowOtherSide = false } = {}) {
            const initData = dataManager.getInitClientData();
            if (!initData || !initData.openableLootDropMap) {
                return [];
            }

            const dropTable = initData.openableLootDropMap[containerHrid];
            if (!dropTable) {
                return [];
            }

            const drops = [];

            for (const drop of dropTable) {
                const itemHrid = drop.itemHrid;
                const dropRate = drop.dropRate || 0;
                const minCount = drop.minCount || 0;
                const maxCount = drop.maxCount || 0;

                if (dropRate <= 0) {
                    continue;
                }

                // Get item details
                const itemDetails = dataManager.getItemDetails(itemHrid);
                if (!itemDetails) {
                    continue;
                }

                // Calculate average count
                const avgCount = (minCount + maxCount) / 2;

                // Get price
                const priceInfo = this.getDropPriceInfo(itemHrid, { allowIndirect, allowOtherSide });
                const price = priceInfo.value;

                // Tax strictly follows the resolver's needsTax contract - never item tradability,
                // which real game data omits entirely for untradeable items.
                const dropValue =
                    price !== null
                        ? priceInfo.needsTax
                            ? calculatePriceAfterTax(avgCount * dropRate * price, this.MARKET_TAX)
                            : avgCount * dropRate * price
                        : 0;

                drops.push({
                    itemHrid,
                    itemName: getItemName(itemHrid, itemDetails.name),
                    dropRate,
                    avgCount,
                    priceEach: price || 0,
                    isOutlier: priceInfo.isOutlier,
                    expectedValue: dropValue,
                    hasPriceData: price !== null,
                });
            }

            // Sort by expected value (highest first)
            drops.sort((a, b) => b.expectedValue - a.expectedValue);

            return drops;
        }

        /**
         * Market tax already taken off inside a container's expected value: the tax on every drop that
         * is sold on the market, and on the same inside any container it holds. Expected value plus
         * this is the container's value before tax.
         * @param {string} containerHrid - Container item HRID
         * @param {Set<string>} [seen] - Containers already on this path (guards a drop table loop)
         * @returns {number} Tax in gold for one container, 0 when it cannot be valued
         */
        getContainerTax(containerHrid, seen = new Set()) {
            const dropTable = dataManager.getInitClientData()?.openableLootDropMap?.[containerHrid];
            if (!dropTable || seen.has(containerHrid)) {
                return 0;
            }
            const path = new Set(seen).add(containerHrid);

            let tax = 0;
            for (const drop of dropTable) {
                const dropRate = drop.dropRate || 0;
                const avgCount = ((drop.minCount || 0) + (drop.maxCount || 0)) / 2;
                if (dropRate <= 0 || avgCount <= 0) continue;

                // Same resolver and options as calculateSingleContainer, so the two always agree
                const resolved = this.resolveSellSideValue(drop.itemHrid, 0, { allowIndirect: true });
                if (!resolved) continue;

                if (resolved.needsTax) {
                    tax += avgCount * dropRate * resolved.value * this.MARKET_TAX;
                } else if (resolved.source === 'expectedValue') {
                    tax += avgCount * dropRate * this.getContainerTax(drop.itemHrid, path);
                }
            }
            return tax;
        }

        /**
         * Invalidate cache (call when market data refreshes)
         */
        invalidateCache() {
            this.containerCache.clear();
            this.isInitialized = false;

            // Re-initialize if data is available
            if (dataManager.getInitClientData() && marketAPI.isLoaded()) {
                this.initialize();
            }
        }

        /**
         * Cleanup calculator state and handlers
         */
        cleanup() {
            if (this.retryHandler) {
                dataManager.off('character_initialized', this.retryHandler);
                this.retryHandler = null;
            }

            this.containerCache.clear();
            this.isInitialized = false;
        }

        disable() {
            this.cleanup();
        }
    }

    const expectedValueCalculator = new ExpectedValueCalculator();

    /**
     * Bonus Revenue Calculator Utility
     * Calculates revenue from essence and rare find drops
     * Shared by both gathering and production profit calculators
     */


    /**
     * Calculate bonus revenue from essence and rare find drops
     * @param {Object} actionDetails - Action details from game data
     * @param {number} actionsPerHour - Base actions per hour (efficiency not applied)
     * @param {Map} characterEquipment - Equipment map
     * @param {Object} itemDetailMap - Item details map
     * @param {{hrid: string, level: number}|null} [houseRoomLevelOverride=null] - Hypothetical level
     *   for one specific house room (Skilling Optimizer house-room upgrade candidate scoring) -
     *   never mutates real dataManager state.
     * @returns {Object} Bonus revenue data with essence and rare find drops
     */
    function calculateBonusRevenue(
        actionDetails,
        actionsPerHour,
        characterEquipment,
        itemDetailMap,
        houseRoomLevelOverride = null
    ) {
        // Get Essence Find bonus from equipment
        const essenceFindBonus = parseEssenceFindBonus(characterEquipment, itemDetailMap);

        // Get Rare Find bonus from BOTH equipment and house rooms
        const equipmentRareFindBonus = parseRareFindBonus(characterEquipment, actionDetails.type, itemDetailMap);
        const houseRareFindBonus = calculateHouseRareFind(houseRoomLevelOverride);
        const achievementRareFindBonus =
            dataManager.getAchievementBuffFlatBoost(actionDetails.type, '/buff_types/rare_find') * 100;
        const personalRareFindBonus =
            dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/rare_find') * 100;

        const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionDetails.type] || [];
        const guildRareFindBonus =
            guildBuffs.reduce(
                (sum, b) => (b.typeHrid === '/buff_types/rare_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
                0
            ) * 100;
        const guildEssenceFindBonus =
            guildBuffs.reduce(
                (sum, b) =>
                    b.typeHrid === '/buff_types/essence_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum,
                0
            ) * 100;

        const totalEssenceFindBonus = essenceFindBonus + guildEssenceFindBonus;
        const rareFindBonus =
            equipmentRareFindBonus +
            houseRareFindBonus +
            achievementRareFindBonus +
            personalRareFindBonus +
            guildRareFindBonus;
        const equipmentRareFindItems = parseRareFindBreakdown(characterEquipment, actionDetails.type, itemDetailMap);
        const rareFindBreakdown = {
            equipment: equipmentRareFindBonus,
            equipmentItems: equipmentRareFindItems,
            house: houseRareFindBonus,
            achievement: achievementRareFindBonus,
            personal: personalRareFindBonus,
            guild: guildRareFindBonus,
        };

        const bonusDrops = [];
        let totalBonusRevenue = 0;
        let hasMissingPrices = false;

        // Process essence drops
        if (actionDetails.essenceDropTable && actionDetails.essenceDropTable.length > 0) {
            for (const drop of actionDetails.essenceDropTable) {
                const itemDetails = itemDetailMap[drop.itemHrid];
                if (!itemDetails) continue;

                // Calculate average drop count
                const avgCount = (drop.minCount + drop.maxCount) / 2;

                // Apply Essence Find multiplier to drop rate
                const finalDropRate = drop.dropRate * (1 + totalEssenceFindBonus / 100);

                // Expected drops per hour
                const dropsPerHour = actionsPerHour * finalDropRate * avgCount;

                // Get price: Check if openable container (use EV), otherwise market price
                let itemPrice = 0;
                let isMissingPrice = false;
                let isOutlier = false;
                if (itemDetails.isOpenable) {
                    // Use expected value for openable containers (with on-demand fallback)
                    itemPrice =
                        expectedValueCalculator.getCachedValue(drop.itemHrid) ||
                        expectedValueCalculator.calculateSingleContainer(drop.itemHrid) ||
                        0;
                    if (itemPrice === 0) {
                        console.warn(`[BonusRevenue] EV lookup returned 0 for openable container: ${drop.itemHrid}`);
                        isMissingPrice = true;
                    }
                } else {
                    // Use market price for regular items
                    const priceInfo = getItemPriceOutlierInfo(drop.itemHrid, { mode: 'bid' });
                    itemPrice = priceInfo.value ?? 0; // Use bid price (instant sell)
                    isMissingPrice = priceInfo.value === null || priceInfo.value === undefined;
                    isOutlier = isMissingPrice ? false : priceInfo.isOutlier;
                }

                // Revenue per hour from this drop
                const revenuePerHour = dropsPerHour * itemPrice;
                const dropsPerAction = actionsPerHour > 0 ? dropsPerHour / actionsPerHour : 0;
                const revenuePerAction = actionsPerHour > 0 ? revenuePerHour / actionsPerHour : 0;

                bonusDrops.push({
                    itemHrid: drop.itemHrid,
                    itemName: getItemName(drop.itemHrid, itemDetails.name),
                    dropRate: finalDropRate,
                    dropsPerHour,
                    dropsPerAction,
                    priceEach: itemPrice,
                    revenuePerHour,
                    revenuePerAction,
                    type: 'essence',
                    missingPrice: isMissingPrice,
                    isOutlier,
                });

                totalBonusRevenue += revenuePerHour;
                if (isMissingPrice) {
                    hasMissingPrices = true;
                }
            }
        }

        // Process rare find drops
        if (actionDetails.rareDropTable && actionDetails.rareDropTable.length > 0) {
            for (const drop of actionDetails.rareDropTable) {
                const itemDetails = itemDetailMap[drop.itemHrid];
                if (!itemDetails) continue;

                // Calculate average drop count
                const avgCount = (drop.minCount + drop.maxCount) / 2;

                // Apply Rare Find multiplier to drop rate
                const finalDropRate = drop.dropRate * (1 + rareFindBonus / 100);

                // Expected drops per hour
                const dropsPerHour = actionsPerHour * finalDropRate * avgCount;

                // Get price: Check if openable container (use EV), otherwise market price
                let itemPrice = 0;
                let isMissingPrice = false;
                let isOutlier = false;
                if (itemDetails.isOpenable) {
                    // Use expected value for openable containers (with on-demand fallback)
                    itemPrice =
                        expectedValueCalculator.getCachedValue(drop.itemHrid) ||
                        expectedValueCalculator.calculateSingleContainer(drop.itemHrid) ||
                        0;
                    if (itemPrice === 0) {
                        console.warn(`[BonusRevenue] EV lookup returned 0 for openable container: ${drop.itemHrid}`);
                        isMissingPrice = true;
                    }
                } else {
                    // Use market price for regular items
                    const priceInfo = getItemPriceOutlierInfo(drop.itemHrid, { mode: 'bid' });
                    itemPrice = priceInfo.value ?? 0; // Use bid price (instant sell)
                    isMissingPrice = priceInfo.value === null || priceInfo.value === undefined;
                    isOutlier = isMissingPrice ? false : priceInfo.isOutlier;
                }

                // Revenue per hour from this drop
                const revenuePerHour = dropsPerHour * itemPrice;
                const dropsPerAction = actionsPerHour > 0 ? dropsPerHour / actionsPerHour : 0;
                const revenuePerAction = actionsPerHour > 0 ? revenuePerHour / actionsPerHour : 0;

                bonusDrops.push({
                    itemHrid: drop.itemHrid,
                    itemName: getItemName(drop.itemHrid, itemDetails.name),
                    dropRate: finalDropRate,
                    dropsPerHour,
                    dropsPerAction,
                    priceEach: itemPrice,
                    revenuePerHour,
                    revenuePerAction,
                    type: 'rare_find',
                    missingPrice: isMissingPrice,
                    isOutlier,
                });

                totalBonusRevenue += revenuePerHour;
                if (isMissingPrice) {
                    hasMissingPrices = true;
                }
            }
        }

        return {
            essenceFindBonus: totalEssenceFindBonus, // Essence Find % from equipment + guild
            rareFindBonus, // Rare Find % from equipment + house rooms + achievements (combined)
            rareFindBreakdown,
            bonusDrops, // Array of all bonus drops with details
            totalBonusRevenue, // Total revenue/hour from all bonus drops
            hasMissingPrices,
        };
    }

    var bonusRevenueCalculator = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateBonusRevenue: calculateBonusRevenue
    });

    /**
     * Experience Parser Utility
     * Parses wisdom and experience bonuses from all sources
     *
     * Experience Formula (Skilling):
     * Final XP = Base XP × (1 + Wisdom) × (1 + Charm Experience)
     *
     * Where Wisdom and Charm Experience are ADDITIVE
     */


    /**
     * Parse equipment wisdom bonus (skillingExperience stat)
     * @param {Map} equipment - Character equipment map
     * @param {Object} itemDetailMap - Item details from game data
     * @returns {Object} {total: number, breakdown: Array} Total wisdom and item breakdown
     */
    function parseEquipmentWisdom(equipment, itemDetailMap) {
        let totalWisdom = 0;
        const breakdown = [];

        for (const [_slot, item] of equipment) {
            const itemDetails = itemDetailMap[item.itemHrid];
            if (!itemDetails?.equipmentDetail) continue;

            const noncombatStats = itemDetails.equipmentDetail.noncombatStats || {};

            // Get base skillingExperience
            const baseWisdom = noncombatStats.skillingExperience || 0;
            if (baseWisdom === 0) continue;

            const enhancementLevel = item.enhancementLevel || 0;
            const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
            const itemWisdom = baseWisdom * multiplier * 100;
            totalWisdom += itemWisdom;

            // Add to breakdown
            breakdown.push({
                name: itemDetails.name,
                itemHrid: item.itemHrid,
                value: itemWisdom,
                enhancementLevel: enhancementLevel,
            });
        }

        return {
            total: totalWisdom,
            breakdown: breakdown,
        };
    }

    /**
     * Parse skill-specific charm experience (e.g., foragingExperience)
     * @param {Map} equipment - Character equipment map
     * @param {string} skillHrid - Skill HRID (e.g., "/skills/foraging")
     * @param {Object} itemDetailMap - Item details from game data
     * @returns {Object} {total: number, breakdown: Array} Total charm XP and item breakdown
     */
    function parseCharmExperience(equipment, skillHrid, itemDetailMap) {
        let totalCharmXP = 0;
        const breakdown = [];

        // Convert skill HRID to stat name (e.g., "/skills/foraging" → "foragingExperience")
        const skillName = skillHrid.replace('/skills/', '');
        const statName = `${skillName}Experience`;

        for (const [_slot, item] of equipment) {
            const itemDetails = itemDetailMap[item.itemHrid];
            if (!itemDetails?.equipmentDetail) continue;

            const noncombatStats = itemDetails.equipmentDetail.noncombatStats || {};

            // Get base charm experience
            const baseCharmXP = noncombatStats[statName] || 0;
            if (baseCharmXP === 0) continue;

            const enhancementLevel = item.enhancementLevel || 0;
            const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
            const itemCharmXP = baseCharmXP * multiplier * 100;
            totalCharmXP += itemCharmXP;

            // Add to breakdown
            breakdown.push({
                name: itemDetails.name,
                itemHrid: item.itemHrid,
                value: itemCharmXP,
                enhancementLevel: enhancementLevel,
            });
        }

        return {
            total: totalCharmXP,
            breakdown: breakdown,
        };
    }

    /**
     * Parse house room wisdom bonus
     * All house rooms provide +0.05% wisdom per level
     * @param {{hrid: string, level: number}|null} [roomLevelOverride=null] - Hypothetical level for
     *   one specific house room, substituted in place of that room's live level - never mutates real
     *   state. Applies whether or not the room currently has a nonzero entry in the live map.
     * @returns {number} Total wisdom from house rooms (e.g., 0.4 for 8 total levels)
     */
    function parseHouseRoomWisdom(roomLevelOverride = null) {
        const houseRooms = dataManager.getHouseRooms();

        // Sum all house room levels, substituting the override's level for its one matching room.
        let totalLevels = 0;
        let overrideApplied = false;
        if (houseRooms) {
            for (const [hrid, room] of houseRooms) {
                if (roomLevelOverride?.hrid === hrid) {
                    totalLevels += roomLevelOverride.level;
                    overrideApplied = true;
                } else {
                    totalLevels += room.level || 0;
                }
            }
        }
        if (roomLevelOverride && !overrideApplied) totalLevels += roomLevelOverride.level;

        // Formula: totalLevels × 0.05% per level
        return totalLevels * 0.05;
    }

    /**
     * Parse community buff wisdom bonus
     * Formula: 20% + ((level - 1) × 0.5%)
     * @returns {number} Wisdom percentage from community buff (e.g., 29.5 for T20)
     */
    function parseCommunityBuffWisdom() {
        const buffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
        if (!buffLevel) {
            return 0;
        }

        // Formula: 20% base + 0.5% per level above 1
        return 20 + (buffLevel - 1) * 0.5;
    }

    /**
     * Parse MooPass wisdom bonus
     * MooPass provides a flat 5% wisdom boost
     * @returns {number} Wisdom percentage from MooPass (5% if active, 0 if not)
     */
    function parseMooPassWisdom() {
        const mooPassBuffs = dataManager.getMooPassBuffs();
        if (!mooPassBuffs || mooPassBuffs.length === 0) {
            return 0;
        }

        // Check for wisdom buff from MooPass
        const wisdomBuff = mooPassBuffs.find((buff) => buff.typeHrid === '/buff_types/wisdom');

        if (!wisdomBuff || !wisdomBuff.flatBoost) {
            return 0;
        }

        // Convert to percentage (0.05 → 5%)
        return wisdomBuff.flatBoost * 100;
    }

    /**
     * Parse wisdom from active consumables (Wisdom Tea/Coffee)
     * @param {Array} drinkSlots - Active drink slots for the action type
     * @param {Object} itemDetailMap - Item details from game data
     * @param {number} drinkConcentration - Drink concentration bonus (e.g., 12.16 for 12.16%)
     * @returns {number} Wisdom percentage from consumables (e.g., 13.46 for 12% × 1.1216)
     */
    function parseConsumableWisdom(drinkSlots, itemDetailMap, drinkConcentration) {
        if (!drinkSlots || drinkSlots.length === 0) {
            return 0;
        }

        let totalWisdom = 0;

        for (const drink of drinkSlots) {
            if (!drink || !drink.itemHrid) continue; // Skip empty slots

            const itemDetails = itemDetailMap[drink.itemHrid];
            if (!itemDetails?.consumableDetail) continue;

            // Check for wisdom buff (typeHrid === "/buff_types/wisdom")
            const buffs = itemDetails.consumableDetail.buffs || [];
            for (const buff of buffs) {
                // Check if this is a wisdom buff by typeHrid
                if (buff.typeHrid === '/buff_types/wisdom' && buff.flatBoost) {
                    // Base wisdom (e.g., 0.12 for 12%)
                    const baseWisdom = buff.flatBoost * 100;

                    // Scale with drink concentration
                    const scaledWisdom = baseWisdom * (1 + drinkConcentration / 100);

                    totalWisdom += scaledWisdom;
                }
            }
        }

        return totalWisdom;
    }

    /**
     * Calculate total experience multiplier and breakdown
     * @param {string} skillHrid - Skill HRID (e.g., "/skills/foraging")
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/foraging")
     * @param {{equipment: Map, drinks: Array, houseRoomLevelOverride?: {hrid: string, level: number}}|null} [scenarioOverride] - When provided, use this
     *   explicit equipment/drinks instead of resolving the live/saved action context. For hypothetical
     *   calculations (Skilling Simulator/Optimizer) so candidate gear's Wisdom/Charm XP is scored
     *   instead of the character's actual current/saved gear. Global sources (house, community,
     *   achievement, MooPass, personal, guild) still reflect the real current character - only
     *   equipment/drinks are hypothetical, unless `houseRoomLevelOverride` is also supplied, in which
     *   case only that one specific house room's level becomes hypothetical too.
     * @returns {Object} Experience data with breakdown
     */
    function calculateExperienceMultiplier(skillHrid, actionTypeHrid, scenarioOverride = null) {
        const { equipment, drinks: activeDrinks } = scenarioOverride
            ? { equipment: scenarioOverride.equipment ?? new Map(), drinks: scenarioOverride.drinks ?? [] }
            : resolveActionContext(actionTypeHrid);
        const gameData = dataManager.getInitClientData();
        const itemDetailMap = gameData?.itemDetailMap || {};

        // Get drink concentration
        const drinkConcentration = equipment ? calculateDrinkConcentration(equipment, itemDetailMap) : 0;

        // Parse wisdom from all sources
        const equipmentWisdomData = parseEquipmentWisdom(equipment, itemDetailMap);
        const equipmentWisdom = equipmentWisdomData.total;
        const houseWisdom = parseHouseRoomWisdom(scenarioOverride?.houseRoomLevelOverride ?? null);
        const communityWisdom = parseCommunityBuffWisdom();
        const consumableWisdom = parseConsumableWisdom(activeDrinks, itemDetailMap, drinkConcentration);
        const achievementWisdom = dataManager.getAchievementBuffFlatBoost(actionTypeHrid, '/buff_types/wisdom') * 100;
        const mooPassWisdom = parseMooPassWisdom();
        const personalWisdom = dataManager.getPersonalBuffFlatBoost(actionTypeHrid, '/buff_types/wisdom') * 100;
        const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionTypeHrid] || [];
        const guildWisdom =
            guildBuffs.reduce(
                (sum, b) => (b.typeHrid === '/buff_types/wisdom' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
                0
            ) * 100;

        const totalWisdom =
            equipmentWisdom +
            houseWisdom +
            communityWisdom +
            consumableWisdom +
            achievementWisdom +
            mooPassWisdom +
            personalWisdom +
            guildWisdom;

        // Parse charm experience (skill-specific) - now returns object with total and breakdown
        const charmData = parseCharmExperience(equipment, skillHrid, itemDetailMap);
        const charmExperience = charmData.total;

        const totalMultiplier = combineExperienceMultiplier(totalWisdom, charmExperience);

        return {
            totalMultiplier,
            totalWisdom,
            charmExperience,
            charmBreakdown: charmData.breakdown,
            wisdomBreakdown: equipmentWisdomData.breakdown,
            breakdown: {
                equipmentWisdom,
                houseWisdom,
                communityWisdom,
                consumableWisdom,
                achievementWisdom,
                mooPassWisdom,
                personalWisdom,
                guildWisdom,
                charmExperience,
            },
        };
    }

    /**
     * Calculate drink concentration from Guzzling Pouch
     * @param {Map} equipment - Character equipment map
     * @param {Object} itemDetailMap - Item details from game data
     * @returns {number} Drink concentration percentage (e.g., 12.16 for 12.16%)
     */
    function calculateDrinkConcentration(equipment, itemDetailMap) {
        // Find Guzzling Pouch in equipment
        const pouchItem = equipment.get('/item_locations/pouch');
        if (!pouchItem || !pouchItem.itemHrid.includes('guzzling_pouch')) {
            return 0;
        }

        const itemDetails = itemDetailMap[pouchItem.itemHrid];
        if (!itemDetails?.equipmentDetail) {
            return 0;
        }

        // Get base drink concentration
        const noncombatStats = itemDetails.equipmentDetail.noncombatStats || {};
        const baseDrinkConcentration = noncombatStats.drinkConcentration || 0;

        if (baseDrinkConcentration === 0) {
            return 0;
        }

        const enhancementLevel = pouchItem.enhancementLevel || 0;
        const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
        return baseDrinkConcentration * multiplier * 100;
    }

    var experienceParser = {
        parseEquipmentWisdom,
        parseCharmExperience,
        parseHouseRoomWisdom,
        parseCommunityBuffWisdom,
        parseMooPassWisdom,
        parseConsumableWisdom,
        calculateExperienceMultiplier,
    };

    var experienceParser$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateExperienceMultiplier: calculateExperienceMultiplier,
        default: experienceParser,
        parseCharmExperience: parseCharmExperience,
        parseCommunityBuffWisdom: parseCommunityBuffWisdom,
        parseConsumableWisdom: parseConsumableWisdom,
        parseEquipmentWisdom: parseEquipmentWisdom,
        parseHouseRoomWisdom: parseHouseRoomWisdom,
        parseMooPassWisdom: parseMooPassWisdom
    });

    /**
     * Merge market listing updates into the current list.
     * @param {Array} currentListings - Existing market listings.
     * @param {Array} updatedListings - Updated listings from WebSocket.
     * @returns {Array} New merged listings array.
     */
    const mergeMarketListings = (currentListings = [], updatedListings = []) => {
        const safeCurrent = Array.isArray(currentListings) ? currentListings : [];
        const safeUpdates = Array.isArray(updatedListings) ? updatedListings : [];

        if (safeUpdates.length === 0) {
            return [...safeCurrent];
        }

        const indexById = new Map();
        safeCurrent.forEach((listing, index) => {
            if (!listing || listing.id === undefined || listing.id === null) {
                return;
            }
            indexById.set(listing.id, index);
        });

        const merged = [...safeCurrent];

        for (const listing of safeUpdates) {
            if (!listing || listing.id === undefined || listing.id === null) {
                continue;
            }

            const existingIndex = indexById.get(listing.id);
            if (existingIndex !== undefined) {
                merged[existingIndex] = listing;
            } else {
                merged.push(listing);
            }
        }

        // Remove dead listings: cancelled/expired immediately, filled once fully claimed
        return merged.filter((listing) => {
            if (!listing) return false;
            if (
                listing.status === '/market_listing_status/cancelled' ||
                listing.status === '/market_listing_status/expired'
            ) {
                return false;
            }
            if (
                listing.status === '/market_listing_status/filled' &&
                (listing.unclaimedItemCount || 0) === 0 &&
                (listing.unclaimedCoinCount || 0) === 0
            ) {
                return false;
            }
            return true;
        });
    };

    var marketListings = /*#__PURE__*/Object.freeze({
        __proto__: null,
        mergeMarketListings: mergeMarketListings
    });

    /**
     * Action Panel Display Helper
     * Utilities for working with action detail panels (gathering, production, enhancement)
     */

    /**
     * Find the action count input field within a panel
     * @param {HTMLElement} panel - The action detail panel
     * @returns {HTMLInputElement|null} The input element or null if not found
     */
    function findActionInput(panel) {
        const inputContainer = panel.querySelector('[class*="maxActionCountInput"]');
        if (!inputContainer) {
            return null;
        }

        const inputField = inputContainer.querySelector('input');
        return inputField || null;
    }

    /**
     * Attach input listeners to an action panel for tracking value changes
     * Sets up three listeners:
     * - keyup: For manual typing
     * - input: For quick input button clicks (React dispatches input events)
     * - panel click: For any panel interactions with 50ms delay
     *
     * @param {HTMLElement} panel - The action detail panel
     * @param {HTMLInputElement} input - The input element
     * @param {Function} updateCallback - Callback function(value) called on input changes
     * @param {Object} options - Optional configuration
     * @param {number} options.clickDelay - Delay in ms for panel click handler (default: 50)
     * @returns {Function} Cleanup function to remove all listeners
     */
    function attachInputListeners(panel, input, updateCallback, options = {}) {
        const { clickDelay = 50 } = options;

        // Handler for keyup and input events
        const updateHandler = () => {
            updateCallback(input.value);
        };

        // Handler for panel clicks (with delay to allow React updates)
        const panelClickHandler = (event) => {
            // Skip if click is on the input box itself
            if (event.target === input) {
                return;
            }
            setTimeout(() => {
                updateCallback(input.value);
            }, clickDelay);
        };

        // Attach all listeners
        input.addEventListener('keyup', updateHandler);
        input.addEventListener('input', updateHandler);
        panel.addEventListener('click', panelClickHandler);

        // Return cleanup function
        return () => {
            input.removeEventListener('keyup', updateHandler);
            input.removeEventListener('input', updateHandler);
            panel.removeEventListener('click', panelClickHandler);
        };
    }

    /**
     * Perform initial update if input already has a valid value
     * @param {HTMLInputElement} input - The input element
     * @param {Function} updateCallback - Callback function(value) called if valid
     * @returns {boolean} True if initial update was performed
     */
    function performInitialUpdate(input, updateCallback) {
        if (input.value) {
            updateCallback(input.value);
            return true;
        }
        return false;
    }

    /**
     * Re-run updateCallback for every currently-mounted action panel using its existing input
     * value. For data events (e.g. dataManager's 'actions_updated') that invalidate a panel's
     * queue-aware calculation without the input itself changing, so the visible display doesn't
     * wait for an incidental click/edit/remount to catch up.
     * @param {Function} updateCallback - (panel, value) => void, same shape passed to attachInputListeners
     */
    function refreshActionPanels(updateCallback) {
        const panels = document.querySelectorAll('[class*="SkillActionDetail_skillActionDetail"]');
        panels.forEach((panel) => {
            const inputField = findActionInput(panel);
            if (!inputField) return;
            updateCallback(panel, inputField.value);
        });
    }

    var actionPanelHelper = /*#__PURE__*/Object.freeze({
        __proto__: null,
        attachInputListeners: attachInputListeners,
        findActionInput: findActionInput,
        performInitialUpdate: performInitialUpdate,
        refreshActionPanels: refreshActionPanels
    });

    /**
     * Buff Parser Utilities
     * Parse active buffs from character data
     */


    /**
     * Get alchemy success rate bonus from active buffs
     * @returns {number} Alchemy success rate bonus (0-1, e.g., 0.087 for 8.7% multiplicative bonus)
     */
    function getAlchemySuccessBonus() {
        try {
            const characterData = dataManager.characterData;
            if (!characterData || !characterData.consumableActionTypeBuffsMap) {
                return 0;
            }

            const alchemyBuffs = characterData.consumableActionTypeBuffsMap['/action_types/alchemy'];
            if (!Array.isArray(alchemyBuffs)) {
                return 0;
            }

            let bonus = 0;
            for (const buff of alchemyBuffs) {
                if (buff.typeHrid === '/buff_types/alchemy_success') {
                    // ratioBoost is already scaled with drink concentration by the game
                    bonus += buff.ratioBoost || 0;
                }
            }

            return bonus;
        } catch (error) {
            console.error('[BuffParser] Failed to get alchemy success bonus:', error);
            return 0;
        }
    }

    var buffParser = /*#__PURE__*/Object.freeze({
        __proto__: null,
        getAlchemySuccessBonus: getAlchemySuccessBonus
    });

    /**
     * DOM Selector Constants
     * Centralized selector strings for querying game elements
     * If game class names change, update here only
     */

    /**
     * Game UI Selectors (class names from game code)
     */
    const GAME = {
        // Header
        TOTAL_LEVEL: '[class*="Header_totalLevel"]',

        // Settings Panel
        SETTINGS_PANEL_TITLE: '[class*="SettingsPanel_title"]',
        SETTINGS_TABS_CONTAINER: 'div[class*="SettingsPanel_tabsComponentContainer"]',
        TABS_FLEX_CONTAINER: '[class*="MuiTabs-flexContainer"]',
        TAB_PANELS_CONTAINER: '[class*="TabsComponent_tabPanelsContainer"]',
        TAB_PANEL: '[class*="TabPanel_tabPanel"]',

        // Game Panel
        GAME_PANEL: 'div[class*="GamePage_gamePanel"]',

        // Skill Action Detail
        SKILL_ACTION_DETAIL: '[class*="SkillActionDetail_skillActionDetail"]',
        SKILL_ACTION_NAME: '[class*="SkillActionDetail_name"]',
        ENHANCING_COMPONENT: 'div.SkillActionDetail_enhancingComponent__17bOx',

        // Action Queue
        QUEUED_ACTIONS: '[class*="QueuedActions_action"]',
        MAX_ACTION_COUNT_INPUT: '[class*="maxActionCountInput"]',

        // Tasks
        TASK_PANEL: '[class*="TasksPanel_taskSlotCount"]',
        TASK_LIST: '[class*="TasksPanel_taskList"]',
        TASK_CARD: '[class*="RandomTask_randomTask"]',
        TASK_NAME: '[class*="RandomTask_name"]',
        TASK_INFO: '.RandomTask_taskInfo__1uasf',
        TASK_ACTION: '.RandomTask_action__3eC6o',
        TASK_REWARDS: '.RandomTask_rewards__YZk7D',
        TASK_CONTENT: '[class*="RandomTask_content"]',
        TASK_NAME_DIV: 'div[class*="RandomTask_name"]',

        // House Panel
        HOUSE_HEADER: '[class*="HousePanel_header"]',
        HOUSE_COSTS: '[class*="HousePanel_costs"]',
        HOUSE_ITEM_REQUIREMENTS: '[class*="HousePanel_itemRequirements"]',

        // Loot Log
        LOOT_LOG_CONTAINER: '.LootLogPanel_actionLoots__3oTid',
        LOOT_LOG_ENTRY: '.LootLogPanel_actionLoot__32gl_',

        // Inventory
        INVENTORY_ITEMS: '[class*="Inventory_items"]',
        INVENTORY_CATEGORY_BUTTON: '.Inventory_categoryButton__35s1x',
        INVENTORY_LABEL: '.Inventory_label__XEOAx',

        // Items
        ITEM_CONTAINER: '.Item_itemContainer__x7kH1',
        ITEM_ITEM: '.Item_item__2De2O',
        ITEM_COUNT: '.Item_count__1HVvv',
        ITEM_TOOLTIP_TEXT: '.ItemTooltipText_itemTooltipText__zFq3A',

        // Navigation/Experience Bars
        NAV_LEVEL: '[class*="NavigationBar_level"]',
        NAV_CURRENT_EXPERIENCE: '[class*="NavigationBar_currentExperience"]',

        // Enhancement
        PROTECTION_ITEM_INPUT: '[class*="protectionItemInputContainer"]',

        // Tooltips
        MUI_TOOLTIP: '.MuiTooltip-tooltip',
    };

    /**
     * Toolasha-specific selectors (our injected elements)
     */
    const TOOLASHA = {
        // Settings
        SETTINGS_TAB: '#toolasha-settings-tab',
        SETTING_WITH_DEPS: '.toolasha-setting[data-dependencies]',

        // Task features
        TASK_PROFIT: '.mwi-task-profit',
        REROLL_COST_DISPLAY: '.mwi-reroll-cost-display',
        TASK_STATS_BTN: '.toolasha-task-stats-btn',
        TASK_STATS_OVERLAY: '.toolasha-task-stats-overlay',

        // Action features
        QUEUE_TOTAL_TIME: '#mwi-queue-total-time',
        FORAGING_PROFIT: '#mwi-foraging-profit',
        PRODUCTION_PROFIT: '#mwi-production-profit',

        // House features
        HOUSE_PRICING: '.mwi-house-pricing',
        HOUSE_PRICING_EMPTY: '.mwi-house-pricing-empty',
        HOUSE_TOTAL: '.mwi-house-total',
        HOUSE_TO_LEVEL: '.mwi-house-to-level',

        // Profile/Combat Score
        SCORE_CLOSE_BTN: '#mwi-score-close-btn',
        SCORE_TOGGLE: '#mwi-score-toggle',
        SCORE_DETAILS: '#mwi-score-details',
        HOUSE_TOGGLE: '#mwi-house-toggle',
        HOUSE_BREAKDOWN: '#mwi-house-breakdown',
        ABILITY_TOGGLE: '#mwi-ability-toggle',
        ABILITY_BREAKDOWN: '#mwi-ability-breakdown',
        EQUIPMENT_TOGGLE: '#mwi-equipment-toggle',
        EQUIPMENT_BREAKDOWN: '#mwi-equipment-breakdown',

        // Market features
        MARKET_PRICE_INJECTED: '.market-price-injected',
        MARKET_PROFIT_INJECTED: '.market-profit-injected',
        MARKET_EV_INJECTED: '.market-ev-injected',
        MARKET_ENHANCEMENT_INJECTED: '.market-enhancement-injected',

        // UI features
        ALCHEMY_DIMMED: '.mwi-alchemy-dimmed',
        EXP_PERCENTAGE: '.mwi-exp-percentage',
        STACK_PRICE: '.mwi-stack-price',
        NETWORTH_HEADER: '.mwi-networth-header',

        // Enhancement
        ENHANCEMENT_STATS: '#mwi-enhancement-stats',

        // Generic
        COLLAPSIBLE_SECTION: '.mwi-collapsible-section',
        EXPANDABLE_HEADER: '.mwi-expandable-header',
        SECTION_HEADER_NEXT: '.mwi-section-header + div',

        // Legacy/cleanup markers
        INSERTED_SPAN: '.insertedSpan',
        SCRIPT_INJECTED: '.script-injected',
        CONSUMABLE_STATS_INJECTED: '.consumable-stats-injected',
    };

    /**
     * Enhancement-specific input IDs
     */
    const ENHANCEMENT = {
        TILL_LEVEL: '#tillLevel',
        TILL_LEVEL_INPUT: '#tillLevelInput',
        TILL_LEVEL_NUMBER: '#tillLevelNumber',
    };

    /**
     * Combat Sim Integration
     */
    const COMBAT_SIM = {
        GROUP_COMBAT_TAB: 'a#group-combat-tab',
        GET_PRICES_BUTTON: 'button#buttonGetPrices',
    };

    var selectors = /*#__PURE__*/Object.freeze({
        __proto__: null,
        COMBAT_SIM: COMBAT_SIM,
        ENHANCEMENT: ENHANCEMENT,
        GAME: GAME,
        TOOLASHA: TOOLASHA
    });

    /**
     * Experience Calculator
     * Shared utility for calculating experience per hour across features
     *
     * Calculates accurate XP/hour including:
     * - Base experience from action
     * - Experience multipliers (Wisdom + Charm Experience)
     * - Action time with speed bonuses
     * - Efficiency repeats (critical for accuracy)
     */


    /**
     * Calculate experience per hour for an action
     * @param {string} actionHrid - The action HRID (e.g., "/actions/cheesesmithing/cheese")
     * @returns {Object|null} Experience data or null if not applicable
     *   {
     *     expPerHour: number,           // Total XP per hour (with all bonuses)
     *     baseExp: number,              // Base XP per action
     *     modifiedXP: number,           // XP per action after multipliers
     *     actionsPerHour: number,       // Actions per hour (with efficiency)
     *     xpMultiplier: number,         // Total XP multiplier (Wisdom + Charm)
     *     actionTime: number,           // Time per action in seconds
     *     totalEfficiency: number       // Total efficiency percentage
     *   }
     */
    function calculateExpPerHour(actionHrid) {
        const actionDetails = dataManager.getActionDetails(actionHrid);

        // Validate action has experience gain
        if (!actionDetails || !actionDetails.experienceGain || !actionDetails.experienceGain.value) {
            return null;
        }

        // Get character data
        const skills = dataManager.getSkills();
        const { equipment } = resolveActionContext(actionDetails.type);
        const gameData = dataManager.getInitClientData();

        if (!gameData || !skills || !equipment) {
            return null;
        }

        // Calculate action stats (time + efficiency)
        const stats = calculateActionStats(actionDetails, {
            skills,
            equipment,
            itemDetailMap: gameData.itemDetailMap,
            includeCommunityBuff: true,
            includeBreakdown: false,
        });

        if (!stats) {
            return null;
        }

        const { actionTime, totalEfficiency } = stats;

        // Calculate actions per hour (base rate)
        const baseActionsPerHour = calculateActionsPerHour(actionTime);

        // Calculate average queued actions completed per time-consuming action
        // Efficiency gives guaranteed repeats + chance for extra
        const avgActionsPerBaseAction = calculateEfficiencyMultiplier(totalEfficiency);

        // Calculate actions per hour WITH efficiency (total completions including instant repeats)
        const actionsPerHourWithEfficiency = calculateEffectiveActionsPerHour(baseActionsPerHour, avgActionsPerBaseAction);

        // Calculate experience multiplier (Wisdom + Charm Experience)
        const skillHrid = actionDetails.experienceGain.skillHrid;
        const xpData = calculateExperienceMultiplier(skillHrid, actionDetails.type);

        // Calculate exp per hour with all bonuses
        const baseExp = actionDetails.experienceGain.value;
        const modifiedXP = baseExp * xpData.totalMultiplier;
        const expPerHour = actionsPerHourWithEfficiency * modifiedXP;

        return {
            expPerHour: Math.floor(expPerHour),
            baseExp,
            modifiedXP,
            actionsPerHour: actionsPerHourWithEfficiency,
            xpMultiplier: xpData.totalMultiplier,
            actionTime,
            totalEfficiency,
        };
    }

    /**
     * Calculate actions and time needed to reach a target level
     * Accounts for progressive efficiency gains (+1% per level)
     * @param {number} currentLevel - Current skill level
     * @param {number} currentXP - Current experience points
     * @param {number} targetLevel - Target skill level
     * @param {number} baseEfficiency - Starting efficiency percentage
     * @param {number} actionTime - Time per action in seconds
     * @param {number} xpPerAction - Modified XP per action (with multipliers, success rate, etc.)
     * @param {Object} levelExperienceTable - XP requirements per level
     * @returns {{ actionsNeeded: number, timeNeeded: number }}
     */
    function calculateMultiLevelProgress(
        currentLevel,
        currentXP,
        targetLevel,
        baseEfficiency,
        actionTime,
        xpPerAction,
        levelExperienceTable
    ) {
        let totalActions = 0;
        let totalTime = 0;

        for (let level = currentLevel; level < targetLevel; level++) {
            let xpNeeded;
            if (level === currentLevel) {
                xpNeeded = levelExperienceTable[level + 1] - currentXP;
            } else {
                xpNeeded = levelExperienceTable[level + 1] - levelExperienceTable[level];
            }

            // Progressive efficiency: +1% per level gained during grind
            const levelsGained = level - currentLevel;
            const progressiveEfficiency = baseEfficiency + levelsGained;
            const efficiencyMultiplier = 1 + progressiveEfficiency / 100;

            const xpPerPerformedAction = xpPerAction * efficiencyMultiplier;
            const baseActionsForLevel = Math.ceil(xpNeeded / xpPerPerformedAction);
            const actionsToQueue = Math.round(baseActionsForLevel * efficiencyMultiplier);
            totalActions += actionsToQueue;
            totalTime += baseActionsForLevel * actionTime;
        }

        return { actionsNeeded: totalActions, timeNeeded: totalTime };
    }

    /**
     * Calculate the level/xp reached after performing a given number of actions.
     * Reverse of calculateMultiLevelProgress: instead of actions needed to reach a target level,
     * this walks the same per-level progressive-efficiency formula forward, spending a fixed action
     * budget, so the two stay consistent (feeding calculateMultiLevelProgress's actionsNeeded back in
     * here returns exactly its target level).
     * @param {number} currentLevel - Current skill level
     * @param {number} currentXP - Current experience points
     * @param {number} actionCount - Number of actions to spend
     * @param {number} baseEfficiency - Starting efficiency percentage
     * @param {number} actionTime - Time per action in seconds
     * @param {number} xpPerAction - Modified XP per action (with multipliers, success rate, etc.)
     * @param {Object} levelExperienceTable - XP requirements per level
     * @returns {{ finalLevel: number, finalXP: number, xpGained: number, timeElapsed: number, percentToNext: number }}
     */
    function calculateLevelFromActions(
        currentLevel,
        currentXP,
        actionCount,
        baseEfficiency,
        actionTime,
        xpPerAction,
        levelExperienceTable
    ) {
        let remainingActions = actionCount;
        let level = currentLevel;
        let xp = currentXP;
        let timeElapsed = 0;

        while (remainingActions > 0 && levelExperienceTable[level + 1] !== undefined) {
            const xpForNextLevel = levelExperienceTable[level + 1];
            const xpNeeded = xpForNextLevel - xp;

            // Progressive efficiency: +1% per level gained during grind (mirrors calculateMultiLevelProgress)
            const levelsGained = level - currentLevel;
            const progressiveEfficiency = baseEfficiency + levelsGained;
            const efficiencyMultiplier = 1 + progressiveEfficiency / 100;

            const xpPerPerformedAction = xpPerAction * efficiencyMultiplier;
            const baseActionsForLevel = Math.ceil(xpNeeded / xpPerPerformedAction);
            const actionsToClearLevel = Math.round(baseActionsForLevel * efficiencyMultiplier);

            if (actionsToClearLevel <= remainingActions) {
                remainingActions -= actionsToClearLevel;
                timeElapsed += baseActionsForLevel * actionTime;
                level += 1;
                xp = xpForNextLevel;
            } else {
                const fractionUsed = remainingActions / actionsToClearLevel;
                xp += xpNeeded * fractionUsed;
                timeElapsed += baseActionsForLevel * actionTime * fractionUsed;
                remainingActions = 0;
            }
        }

        const xpForLevel = levelExperienceTable[level] || 0;
        const xpForNextLevel = levelExperienceTable[level + 1];
        const percentToNext =
            xpForNextLevel !== undefined ? ((xp - xpForLevel) / (xpForNextLevel - xpForLevel)) * 100 : 100;

        return {
            finalLevel: level,
            finalXP: xp,
            xpGained: xp - currentXP,
            timeElapsed,
            percentToNext,
        };
    }

    var experienceCalculator = {
        calculateExpPerHour,
        calculateMultiLevelProgress,
        calculateLevelFromActions,
    };

    var experienceCalculator$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateExpPerHour: calculateExpPerHour,
        calculateLevelFromActions: calculateLevelFromActions,
        calculateMultiLevelProgress: calculateMultiLevelProgress,
        default: experienceCalculator
    });

    /**
     * Ability Cost Calculator Utility
     * Calculates the cost to reach a specific ability level
     * Extracted from ability-book-calculator.js for reuse in combat score
     */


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
    function isStarterAbility(abilityHrid) {
        return STARTER_ABILITIES.some((skill) => abilityHrid.includes(skill));
    }

    /**
     * Calculate the cost to reach a specific ability level from level 0
     * @param {string} abilityHrid - Ability HRID (e.g., '/abilities/fireball')
     * @param {number} targetLevel - Target level to reach
     * @returns {{cost: number, isOutlier: boolean}} Total cost in coins, plus whether the book's
     *   price was substituted by the market-data outlier guard
     */
    function calculateAbilityCost(abilityHrid, targetLevel) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return { cost: 0, isOutlier: false };

        const levelXpTable = gameData.levelExperienceTable;
        if (!levelXpTable) return { cost: 0, isOutlier: false };

        // Get XP needed to reach target level from level 0
        const targetXp = levelXpTable[targetLevel] || 0;

        // Determine XP per book (50 for starters, 500 for advanced)
        const xpPerBook = isStarterAbility(abilityHrid) ? 50 : 500;

        // Calculate books needed - always an integer purchase, never fractional (CSIM-AUD-017)
        let booksNeeded = Math.ceil(targetXp / xpPerBook);
        booksNeeded += 1; // +1 book to learn the ability initially

        // Get market price for ability book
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

        // Use weighted average
        const weightedPrice = (ask + bid) / 2;

        return { cost: booksNeeded * weightedPrice, isOutlier };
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
    function calculateAbilityLevelUpCost(abilityHrid, currentLevel, currentXp, targetLevel) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return { cost: 0, isOutlier: false };

        const levelXpTable = gameData.levelExperienceTable;
        if (!levelXpTable) return { cost: 0, isOutlier: false };

        // Calculate XP needed
        const targetXp = levelXpTable[targetLevel] || 0;
        const xpNeeded = targetXp - currentXp;

        // Determine XP per book
        const xpPerBook = isStarterAbility(abilityHrid) ? 50 : 500;

        // Calculate books needed - always an integer purchase, never fractional (CSIM-AUD-017)
        let booksNeeded = Math.max(0, Math.ceil(xpNeeded / xpPerBook));

        // If starting from level 0, need +1 book to learn initially
        if (currentLevel === 0) {
            booksNeeded += 1;
        }

        // Get market price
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

        // Weighted average
        const weightedPrice = (ask + bid) / 2;

        return { cost: booksNeeded * weightedPrice, isOutlier };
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
    function calculateAbilityBookCostDataDriven(abilityHrid, targetLevel) {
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

    var abilityCalc = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateAbilityBookCostDataDriven: calculateAbilityBookCostDataDriven,
        calculateAbilityCost: calculateAbilityCost,
        calculateAbilityLevelUpCost: calculateAbilityLevelUpCost,
        isStarterAbility: isStarterAbility
    });

    /**
     * Shared UI Components
     *
     * Reusable UI component builders for MWI Tools
     */

    /**
     * Create a collapsible section with expand/collapse functionality
     * @param {string} icon - Icon/emoji for the section (optional, pass empty string to omit)
     * @param {string} title - Section title
     * @param {string} summary - Summary text shown when collapsed (optional)
     * @param {HTMLElement} content - Content element to show/hide
     * @param {boolean} defaultOpen - Whether section starts open (default: false)
     * @param {number} indent - Indentation level: 0 = root, 1 = nested, etc. (default: 0)
     * @returns {HTMLElement} Section container
     */
    function createCollapsibleSection(icon, title, summary, content, defaultOpen = false, indent = 0) {
        const section = document.createElement('div');
        section.className = 'mwi-collapsible-section';
        section.style.cssText = `
        margin-top: ${indent > 0 ? '4px' : '8px'};
        margin-bottom: ${indent > 0 ? '4px' : '8px'};
        margin-left: ${indent * 16}px;
    `;

        // Create header
        const header = document.createElement('div');
        header.className = 'mwi-section-header';
        header.style.cssText = `
        display: flex;
        align-items: center;
        cursor: pointer;
        user-select: none;
        padding: 4px 0;
        color: var(--text-color-primary, #fff);
        font-weight: ${indent === 0 ? '500' : '400'};
        font-size: ${indent > 0 ? '0.9em' : '1em'};
    `;

        const arrow = document.createElement('span');
        arrow.textContent = defaultOpen ? '▼' : '▶';
        arrow.style.cssText = `
        margin-right: 6px;
        font-size: 0.7em;
        transition: transform 0.2s;
    `;

        const label = document.createElement('span');
        if (icon) {
            // Emojis that need spacing fix (stopwatch has rendering issues in some browsers)
            const needsSpacingFix = icon === '⏱';
            if (needsSpacingFix) {
                label.innerHTML = `<span style="display: inline-block; margin-right: 0.25em;">${icon}</span> ${title}`;
            } else {
                label.textContent = `${icon} ${title}`;
            }
        } else {
            label.textContent = title;
        }

        header.appendChild(arrow);
        header.appendChild(label);

        // Create summary (shown when collapsed)
        const summaryDiv = document.createElement('div');
        summaryDiv.style.cssText = `
        margin-left: 16px;
        margin-top: 2px;
        color: var(--text-color-secondary, #888);
        font-size: 0.9em;
        display: ${defaultOpen ? 'none' : 'block'};
    `;
        if (summary) {
            summaryDiv.textContent = summary;
        }

        // Create content wrapper
        const contentWrapper = document.createElement('div');
        contentWrapper.className = 'mwi-section-content';
        contentWrapper.style.cssText = `
        display: ${defaultOpen ? 'block' : 'none'};
        margin-left: ${indent === 0 ? '16px' : '0px'};
        margin-top: 4px;
        color: var(--text-color-secondary, #888);
        font-size: 0.9em;
        line-height: 1.6;
        text-align: left;
    `;
        contentWrapper.appendChild(content);

        // Toggle functionality
        header.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent event from bubbling to parent collapsible sections
            const isOpen = contentWrapper.style.display === 'block';
            contentWrapper.style.display = isOpen ? 'none' : 'block';
            if (summary) {
                summaryDiv.style.display = isOpen ? 'block' : 'none';
            }
            arrow.textContent = isOpen ? '▶' : '▼';
        });

        section.appendChild(header);
        if (summary) {
            section.appendChild(summaryDiv);
        }
        section.appendChild(contentWrapper);

        return section;
    }

    var uiComponents = {
        createCollapsibleSection,
    };

    var uiComponents$1 = /*#__PURE__*/Object.freeze({
        __proto__: null,
        createCollapsibleSection: createCollapsibleSection,
        default: uiComponents
    });

    /**
     * Shared outlier-guard helper for consumers that bypass market-data.js and batch-fetch prices
     * directly via marketAPI.getPricesBatch() for performance (net worth, inventory badges - both
     * price hundreds of items per render and can't afford a per-item market-data.js round trip).
     * Runs every entry through the market-data outlier guard, mutating ask/bid in place when either
     * side is substituted, and returns the set of flagged "itemHrid:enhancementLevel" keys so
     * callers can show a warning icon on the affected rows/badges.
     */


    /**
     * @param {Map<string, {ask: number, bid: number}>} priceCache - From marketAPI.getPricesBatch()
     * @returns {Set<string>} The "itemHrid:enhancementLevel" keys that were flagged
     */
    function applyOutlierGuardToPriceCache(priceCache) {
        const outlierKeys = new Set();

        for (const [key, prices] of priceCache.entries()) {
            if (!prices || typeof prices !== 'object') {
                continue;
            }

            const colonIndex = key.lastIndexOf(':');
            const itemHrid = key.slice(0, colonIndex);
            const enhancementLevel = Number(key.slice(colonIndex + 1)) || 0;

            const askResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, prices.ask);
            const bidResult = marketValuesAPI.checkOutlier(itemHrid, enhancementLevel, prices.bid);

            if (askResult.isOutlier || bidResult.isOutlier) {
                outlierKeys.add(key);
            }

            prices.ask = askResult.value;
            prices.bid = bidResult.value;
        }

        return outlierKeys;
    }

    var priceCacheOutlierGuard = /*#__PURE__*/Object.freeze({
        __proto__: null,
        applyOutlierGuardToPriceCache: applyOutlierGuardToPriceCache
    });

    /**
     * React Input Utility
     * Handles programmatic updates to React-controlled input elements
     *
     * React uses an internal _valueTracker to detect changes. When setting
     * input values programmatically, we must manipulate this tracker to
     * ensure React recognizes the change and updates its state.
     */

    /**
     * Set value on a React-controlled input element
     * This is the critical pattern for making React recognize programmatic changes
     *
     * @param {HTMLInputElement} input - Input element (text, number, etc.)
     * @param {string|number} value - Value to set
     * @param {Object} options - Optional configuration
     * @param {boolean} options.focus - Whether to focus the input after setting (default: true)
     * @param {boolean} options.dispatchInput - Whether to dispatch input event (default: true)
     * @param {boolean} options.dispatchChange - Whether to dispatch change event (default: false)
     */
    function setReactInputValue(input, value, options = {}) {
        const { focus = true, dispatchInput = true, dispatchChange = false } = options;

        if (!input) {
            console.warn('[React Input] No input element provided');
            return;
        }

        // Save the current value
        const lastValue = input.value;

        // Set the new value directly on the DOM
        input.value = value;

        // This is the critical part: React stores an internal _valueTracker
        // We need to set it to the old value before dispatching the event
        // so React sees the difference and updates its state
        const tracker = input._valueTracker;
        if (tracker) {
            tracker.setValue(lastValue);
        }

        // Dispatch events based on options
        if (dispatchInput) {
            const inputEvent = new Event('input', { bubbles: true });
            inputEvent.simulated = true;
            input.dispatchEvent(inputEvent);
        }

        if (dispatchChange) {
            const changeEvent = new Event('change', { bubbles: true });
            changeEvent.simulated = true;
            input.dispatchEvent(changeEvent);
        }

        // Focus the input to show the value
        if (focus) {
            input.focus();
        }
    }

    /**
     * Simulate a real user fully retyping an input's value: focus, clear via the native value
     * setter, then type each character with a full keydown/keypress/input(insertText)/keyup event
     * sequence, finishing with an Enter keypress (many numeric inputs only commit on Enter, a
     * distinct code path from blur), 'change', and blur. Some React inputs commit their value to
     * internal state only in response to genuine keystroke-driven input events rather than
     * setReactInputValue's value+_valueTracker trick - that trick can leave the DOM's raw `.value`
     * reading back correctly while React's own controlled state (what a Save handler actually reads)
     * never updates, silently reverting to the old value once React next re-renders. Prefer
     * setReactInputValue for inputs that are confirmed to work with it; reach for this only when that
     * trick is confirmed insufficient.
     * @param {HTMLInputElement} input
     * @param {string|number} value - Final value to type
     */
    function typeIntoReactInput(input, value) {
        if (!input) {
            console.warn('[React Input] No input element provided');
            return;
        }

        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        const setValue = (v) => {
            if (nativeSetter) {
                nativeSetter.call(input, v);
            } else {
                input.value = v;
            }
        };

        input.focus();

        // Clear existing content first, mirroring a user selecting-all then deleting before retyping.
        setValue('');
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));

        let typed = '';
        for (const char of String(value)) {
            typed += char;
            input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: char }));
            input.dispatchEvent(new KeyboardEvent('keypress', { bubbles: true, key: char }));
            setValue(typed);
            input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: char }));
            input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: char }));
        }

        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
        input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
    }

    /**
     * Check if an input element is React-controlled
     * React-controlled inputs have an internal _valueTracker property
     *
     * @param {HTMLInputElement} input - Input element to check
     * @returns {boolean} True if React-controlled
     */
    function isReactControlledInput(input) {
        return input && input._valueTracker !== undefined;
    }

    /**
     * Set value on a select element (non-React pattern, for completeness)
     *
     * @param {HTMLSelectElement} select - Select element
     * @param {string} value - Value to select
     * @param {boolean} dispatchChange - Whether to dispatch change event (default: true)
     */
    function setSelectValue(select, value, dispatchChange = true) {
        if (!select) {
            console.warn('[React Input] No select element provided');
            return;
        }

        // Find and select the option
        for (let i = 0; i < select.options.length; i++) {
            if (select.options[i].value === value) {
                select.options[i].selected = true;
                break;
            }
        }

        // Dispatch change event
        if (dispatchChange) {
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    /**
     * Set checked state on a checkbox/radio input (non-React pattern, for completeness)
     *
     * @param {HTMLInputElement} input - Checkbox or radio input
     * @param {boolean} checked - Checked state
     * @param {boolean} dispatchChange - Whether to dispatch change event (default: true)
     */
    function setCheckboxValue(input, checked, dispatchChange = true) {
        if (!input) {
            console.warn('[React Input] No input element provided');
            return;
        }

        input.checked = checked;

        // Dispatch change event
        if (dispatchChange) {
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    var reactInput = /*#__PURE__*/Object.freeze({
        __proto__: null,
        isReactControlledInput: isReactControlledInput,
        setCheckboxValue: setCheckboxValue,
        setReactInputValue: setReactInputValue,
        setSelectValue: setSelectValue,
        typeIntoReactInput: typeIntoReactInput
    });

    /**
     * Pricing Helper Utility
     * Shared logic for selecting market prices based on pricing mode settings
     */


    /**
     * Select appropriate price from market data based on pricing mode settings
     * @param {Object} priceData - Market price data with bid/ask properties
     * @param {string} modeSetting - Config setting key for pricing mode (default: 'profitCalc_pricingMode')
     * @param {string} respectSetting - Config setting key for respect pricing mode flag (default: 'expectedValue_respectPricingMode')
     * @returns {number} Selected price (bid or ask)
     */
    function selectPrice(
        priceData,
        modeSetting = 'profitCalc_pricingMode',
        respectSetting = 'expectedValue_respectPricingMode'
    ) {
        if (!priceData) return 0;

        const pricingMode = config.getSettingValue(modeSetting, 'conservative');
        const respectPricingMode = config.getSettingValue(respectSetting, true);

        // If not respecting mode or mode is conservative/patientBuy, always use bid
        if (!respectPricingMode || pricingMode === 'conservative' || pricingMode === 'patientBuy') {
            return priceData.bid || 0;
        }

        // Hybrid/Optimistic: Use ask
        return priceData.ask || 0;
    }

    var pricingHelper = /*#__PURE__*/Object.freeze({
        __proto__: null,
        selectPrice: selectPrice
    });

    /**
     * Cleanup Registry Utility
     * Centralized registration for listeners, observers, timers, and custom cleanup.
     */

    /**
     * Create a cleanup registry for deterministic teardown.
     * @returns {{
     *   registerListener: (target: EventTarget, event: string, handler: Function, options?: Object) => (() => void),
     *   registerObserver: (observer: MutationObserver|{ disconnect: Function }) => (() => void),
     *   registerInterval: (intervalId: number) => (() => void),
     *   registerTimeout: (timeoutId: number) => (() => void),
     *   registerCleanup: (cleanupFn: Function) => (() => void),
     *   cleanupAll: () => void
     * }} Cleanup registry API. Each register* function returns an unregister function that reverses
     *   just that one registration (removes the listener/disconnects the observer/clears the
     *   timer/runs the cleanup) and removes it from the registry, so a caller that replaces one
     *   element-scoped registration with another (e.g. on DOM remount) can release the old one
     *   immediately instead of waiting for cleanupAll().
     */
    function createCleanupRegistry() {
        const listeners = [];
        const observers = [];
        const intervals = [];
        const timeouts = [];
        const customCleanups = [];

        const removeFrom = (array, entry) => {
            const index = array.indexOf(entry);
            if (index > -1) array.splice(index, 1);
        };

        const registerListener = (target, event, handler, options) => {
            if (!target || !event || !handler) {
                console.warn('[CleanupRegistry] registerListener called with invalid arguments');
                return () => {};
            }

            target.addEventListener(event, handler, options);
            const entry = { target, event, handler, options };
            listeners.push(entry);

            return () => {
                try {
                    target.removeEventListener(event, handler, options);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to remove listener:', error);
                }
                removeFrom(listeners, entry);
            };
        };

        const registerObserver = (observer) => {
            if (!observer || typeof observer.disconnect !== 'function') {
                console.warn('[CleanupRegistry] registerObserver called with invalid observer');
                return () => {};
            }

            observers.push(observer);

            return () => {
                try {
                    observer.disconnect();
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to disconnect observer:', error);
                }
                removeFrom(observers, observer);
            };
        };

        const registerInterval = (intervalId) => {
            if (!intervalId) {
                console.warn('[CleanupRegistry] registerInterval called with invalid interval id');
                return () => {};
            }

            intervals.push(intervalId);

            return () => {
                try {
                    clearInterval(intervalId);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to clear interval:', error);
                }
                removeFrom(intervals, intervalId);
            };
        };

        const registerTimeout = (timeoutId) => {
            if (!timeoutId) {
                console.warn('[CleanupRegistry] registerTimeout called with invalid timeout id');
                return () => {};
            }

            timeouts.push(timeoutId);

            return () => {
                try {
                    clearTimeout(timeoutId);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to clear timeout:', error);
                }
                removeFrom(timeouts, timeoutId);
            };
        };

        const registerCleanup = (cleanupFn) => {
            if (typeof cleanupFn !== 'function') {
                console.warn('[CleanupRegistry] registerCleanup called with invalid function');
                return () => {};
            }

            customCleanups.push(cleanupFn);

            return () => {
                try {
                    cleanupFn();
                } catch (error) {
                    console.error('[CleanupRegistry] Custom cleanup failed:', error);
                }
                removeFrom(customCleanups, cleanupFn);
            };
        };

        const cleanupAll = () => {
            listeners.forEach(({ target, event, handler, options }) => {
                try {
                    target.removeEventListener(event, handler, options);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to remove listener:', error);
                }
            });
            listeners.length = 0;

            observers.forEach((observer) => {
                try {
                    observer.disconnect();
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to disconnect observer:', error);
                }
            });
            observers.length = 0;

            intervals.forEach((intervalId) => {
                try {
                    clearInterval(intervalId);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to clear interval:', error);
                }
            });
            intervals.length = 0;

            timeouts.forEach((timeoutId) => {
                try {
                    clearTimeout(timeoutId);
                } catch (error) {
                    console.error('[CleanupRegistry] Failed to clear timeout:', error);
                }
            });
            timeouts.length = 0;

            customCleanups.forEach((cleanupFn) => {
                try {
                    cleanupFn();
                } catch (error) {
                    console.error('[CleanupRegistry] Custom cleanup failed:', error);
                }
            });
            customCleanups.length = 0;
        };

        return {
            registerListener,
            registerObserver,
            registerInterval,
            registerTimeout,
            registerCleanup,
            cleanupAll,
        };
    }

    var cleanupRegistry = /*#__PURE__*/Object.freeze({
        __proto__: null,
        createCleanupRegistry: createCleanupRegistry
    });

    /**
     * House Cost Calculator Utility
     * Calculates the total cost to build house rooms to specific levels
     * Used for combat score calculation
     */


    /**
     * Calculate the total cost to build a house room to a specific level
     * @param {string} houseRoomHrid - House room HRID (e.g., '/house_rooms/dojo')
     * @param {number} currentLevel - Target level (1-8)
     * @returns {{cost: number, isOutlier: boolean}} Total build cost in coins, and whether any
     *   contributing material price was substituted by the market-data outlier guard
     */
    function calculateHouseBuildCost(houseRoomHrid, currentLevel) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return { cost: 0, isOutlier: false };

        const houseRoomDetailMap = gameData.houseRoomDetailMap;
        if (!houseRoomDetailMap) return { cost: 0, isOutlier: false };

        const houseDetail = houseRoomDetailMap[houseRoomHrid];
        if (!houseDetail) return { cost: 0, isOutlier: false };

        const upgradeCostsMap = houseDetail.upgradeCostsMap;
        if (!upgradeCostsMap) return { cost: 0, isOutlier: false };

        let totalCost = 0;
        let isOutlier = false;

        // Sum costs for all levels from 1 to current
        for (let level = 1; level <= currentLevel; level++) {
            const levelUpgrades = upgradeCostsMap[level];
            if (!levelUpgrades) continue;

            // Add cost for each material required at this level
            for (const item of levelUpgrades) {
                // Special case: Coins have face value of 1 (no market price)
                if (item.itemHrid === '/items/coin') {
                    const itemCost = item.count * 1;
                    totalCost += itemCost;
                    continue;
                }

                const rawPrices = marketAPI.getPrice(item.itemHrid, 0);
                if (!rawPrices) continue;

                // Match MCS behavior: if one price is positive and other is negative, use positive for both
                let ask = rawPrices.ask;
                let bid = rawPrices.bid;

                if (ask > 0 && bid < 0) {
                    bid = ask;
                }
                if (bid > 0 && ask < 0) {
                    ask = bid;
                }

                const askResult = marketValuesAPI.checkOutlier(item.itemHrid, 0, ask);
                const bidResult = marketValuesAPI.checkOutlier(item.itemHrid, 0, bid);
                if (askResult.isOutlier || bidResult.isOutlier) {
                    isOutlier = true;
                }

                // Use weighted average
                const weightedPrice = (askResult.value + bidResult.value) / 2;

                const itemCost = item.count * weightedPrice;
                totalCost += itemCost;
            }
        }

        return { cost: totalCost, isOutlier };
    }

    /**
     * Calculate total cost for all battle houses
     * @param {Object} characterHouseRooms - Map of character house rooms from profile data
     * @returns {Object} {totalCost, breakdown: [{name, level, cost, isOutlier}]}
     */
    function calculateBattleHousesCost(characterHouseRooms) {
        const battleHouses = ['dining_room', 'library', 'dojo', 'gym', 'armory', 'archery_range', 'mystical_study'];

        const gameData = dataManager.getInitClientData();
        if (!gameData) return { totalCost: 0, breakdown: [] };

        const houseRoomDetailMap = gameData.houseRoomDetailMap;
        if (!houseRoomDetailMap) return { totalCost: 0, breakdown: [] };

        let totalCost = 0;
        const breakdown = [];

        for (const [houseRoomHrid, houseData] of Object.entries(characterHouseRooms)) {
            // Check if this is a battle house
            const isBattleHouse = battleHouses.some((battleHouse) => houseRoomHrid.includes(battleHouse));

            if (!isBattleHouse) continue;

            const level = houseData.level || 0;
            if (level === 0) continue;

            const { cost, isOutlier } = calculateHouseBuildCost(houseRoomHrid, level);
            totalCost += cost;

            // Get human-readable name
            const houseDetail = houseRoomDetailMap[houseRoomHrid];
            const houseName = houseDetail?.name || houseRoomHrid.replace('/house_rooms/', '');

            breakdown.push({
                name: houseName,
                level: level,
                cost: cost,
                isOutlier,
            });
        }

        // Sort by cost descending
        breakdown.sort((a, b) => b.cost - a.cost);

        return { totalCost, breakdown };
    }

    /**
     * Determine whether a house room is Combat or Skiller domain, from actual game data
     * (`usableInActionTypeMap`) rather than a hardcoded room-name list (TLA-041 / PB-08).
     * @param {string} houseRoomHrid - House room HRID
     * @returns {'combat'|'skilling'|null} null if the room is unknown
     */
    function getHouseRoomDomain(houseRoomHrid) {
        const gameData = dataManager.getInitClientData();
        const houseDetail = gameData?.houseRoomDetailMap?.[houseRoomHrid];
        if (!houseDetail) return null;

        const usableInActionTypeMap = houseDetail.usableInActionTypeMap || {};
        return usableInActionTypeMap['/action_types/combat'] ? 'combat' : 'skilling';
    }

    /**
     * Calculate the cost to build a house room to a specific level using pure Ask pricing
     * (never `(ask+bid)/2` — TLA-041 / F-10). A required material with no positive Ask marks the
     * whole room incomplete instead of silently contributing 0.
     * @param {string} houseRoomHrid - House room HRID
     * @param {number} currentLevel - Target level
     * @returns {{cost: number, complete: boolean, isOutlier: boolean}}
     */
    function calculateHouseRoomCostAskOnly(houseRoomHrid, currentLevel) {
        const gameData = dataManager.getInitClientData();
        const upgradeCostsMap = gameData?.houseRoomDetailMap?.[houseRoomHrid]?.upgradeCostsMap;
        if (!upgradeCostsMap) return { cost: 0, complete: false, isOutlier: false };

        let cost = 0;
        let complete = true;
        let isOutlier = false;

        for (let level = 1; level <= currentLevel; level++) {
            const levelUpgrades = upgradeCostsMap[level];
            if (!levelUpgrades) {
                complete = false;
                continue;
            }

            for (const item of levelUpgrades) {
                if (item.itemHrid === '/items/coin') {
                    cost += item.count;
                    continue;
                }

                const askInfo = getItemPriceOutlierInfo(item.itemHrid, { mode: 'ask' });
                if (!(askInfo.value > 0)) {
                    complete = false;
                    continue;
                }
                if (askInfo.isOutlier) isOutlier = true;
                cost += item.count * askInfo.value;
            }
        }

        return { cost, complete, isOutlier };
    }

    /**
     * Sum Ask-only build cost across every owned room in the given domain.
     * @param {Object} characterHouseRooms - Map of character house rooms from profile data
     * @param {'combat'|'skilling'} domain
     * @returns {{totalCost: number, complete: boolean, breakdown: Array<{name: string, level: number, cost: number, isOutlier: boolean}>}}
     */
    function calculateHousesCostByDomain(characterHouseRooms, domain) {
        const gameData = dataManager.getInitClientData();
        const houseRoomDetailMap = gameData?.houseRoomDetailMap || {};

        let totalCost = 0;
        let complete = true;
        const breakdown = [];

        for (const [houseRoomHrid, houseData] of Object.entries(characterHouseRooms || {})) {
            const level = houseData.level || 0;
            if (level === 0) continue;
            if (getHouseRoomDomain(houseRoomHrid) !== domain) continue;

            const { cost, complete: roomComplete, isOutlier } = calculateHouseRoomCostAskOnly(houseRoomHrid, level);
            totalCost += cost;
            complete = complete && roomComplete;

            const houseName = houseRoomDetailMap[houseRoomHrid]?.name || houseRoomHrid.replace('/house_rooms/', '');
            breakdown.push({ name: houseName, level, cost, complete: roomComplete, isOutlier });
        }

        breakdown.sort((a, b) => b.cost - a.cost);
        return { totalCost, complete, breakdown };
    }

    var houseCostCalculator = /*#__PURE__*/Object.freeze({
        __proto__: null,
        calculateBattleHousesCost: calculateBattleHousesCost,
        calculateHouseBuildCost: calculateHouseBuildCost,
        calculateHouseRoomCostAskOnly: calculateHouseRoomCostAskOnly,
        calculateHousesCostByDomain: calculateHousesCostByDomain,
        getHouseRoomDomain: getHouseRoomDomain
    });

    /**
     * Foundation Utils Library
     * All utility modules
     *
     * Exports to: window.Toolasha.Utils
     */


    // Export to global namespace
    const toolashaRoot = window.Toolasha || {};
    window.Toolasha = toolashaRoot;

    if (typeof unsafeWindow !== 'undefined') {
        unsafeWindow.Toolasha = toolashaRoot;
    }

    toolashaRoot.Utils = {
        formatters,
        efficiency: efficiency$1,
        actionOutputIndex,
        profitHelpers: profitHelpers$1,
        profitConstants: profitConstants$1,
        dom: dom$1,
        domObserverHelpers,
        timerRegistry,
        bonusRevenueCalculator,
        enhancementMultipliers,
        experienceParser: experienceParser$1,
        marketListings,
        actionCalculator,
        actionPanelHelper,
        teaParser: teaParser$1,
        buffParser,
        selectors,
        houseEfficiency: houseEfficiency$1,
        experienceCalculator: experienceCalculator$1,
        marketData: marketData$1,
        abilityCalc,
        equipmentParser,
        uiComponents: uiComponents$1,
        enhancementConfig,
        warningIcon,
        priceCacheOutlierGuard,
        enhancementGearDetector,
        reactInput,
        materialCalculator,
        tokenValuation,
        pricingHelper,
        cleanupRegistry,
        houseCostCalculator,
        enhancementCalculator,
    };

    console.log('[Toolasha] Utils library loaded');

})(Toolasha.Core.config, Toolasha.Core.i18n, Toolasha.Core.dataManager, Toolasha.Core.loadoutState, Toolasha.Core.marketAPI, Toolasha.Core.marketValuesAPI, Toolasha.Core.storage, Toolasha.Core.domObserver);
