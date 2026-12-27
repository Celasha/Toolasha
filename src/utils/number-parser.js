/**
 * Number Parser Utility
 * Shared utilities for parsing numeric values from text, including item counts
 */

/**
 * Parse item count from text
 * Handles various formats including:
 * - Plain numbers: "100", "1000"
 * - K/M/B/T suffixes: "1.5K", "2M", "3B", "1.2T"
 * - International formats with separators: "1,000", "1 000", "1.000"
 * - Mixed decimal formats: "1.234,56" (European) or "1,234.56" (US)
 * - Prefixed formats: "x5", "Amount: 1000", "Amount: 1 000"
 *
 * @param {string} text - Text containing a number
 * @param {number} defaultValue - Value to return if parsing fails (default: 1)
 * @returns {number} Parsed numeric value
 */
export function parseItemCount(text, defaultValue = 1) {
    if (!text) {
        return defaultValue;
    }

    // Convert to string and normalize
    text = String(text).toLowerCase().trim();

    // Extract number from common patterns like "x5", "Amount: 1000"
    const prefixMatch = text.match(/x([\d,\s.kmb]+)|amount:\s*([\d,\s.kmb]+)/i);
    if (prefixMatch) {
        text = prefixMatch[1] || prefixMatch[2];
    }

    // Determine whether periods and commas are thousands separators or decimal points.
    // Rules:
    // 1. If both exist: the one appearing first (or multiple times) is the thousands separator.
    //    e.g. "1.234,56" → period is thousands, comma is decimal → 1234.56
    //    e.g. "1,234.56" → comma is thousands, period is decimal → 1234.56
    // 2. If only commas exist and comma is followed by exactly 3 digits at end: thousands separator.
    //    e.g. "1,234" → 1234
    // 3. If only periods exist and period is followed by exactly 3 digits at end: thousands separator.
    //    e.g. "1.234" → 1234
    // 4. Otherwise treat as decimal separator.
    //    e.g. "1.5" → 1.5,  "1,5" → 1.5

    const hasPeriod = text.includes('.');
    const hasComma = text.includes(',');

    if (hasPeriod && hasComma) {
        // Both present — whichever comes last is the decimal separator
        const lastPeriod = text.lastIndexOf('.');
        const lastComma = text.lastIndexOf(',');
        if (lastPeriod > lastComma) {
            // Period is decimal: remove commas as thousands separators
            text = text.replace(/,/g, '');
        } else {
            // Comma is decimal: remove periods as thousands separators, replace comma with period
            text = text.replace(/\./g, '').replace(',', '.');
        }
    } else if (hasComma) {
        // Only commas: thousands separator if followed by exactly 3 digits at end, else decimal
        if (/,\d{3}$/.test(text)) {
            text = text.replace(/,/g, '');
        } else {
            text = text.replace(',', '.');
        }
    } else if (hasPeriod) {
        // Only periods: thousands separator if followed by exactly 3 digits at end, else decimal
        if (/\.\d{3}$/.test(text)) {
            text = text.replace(/\./g, '');
        }
        // else leave as-is (valid decimal like "1.5")
    }

    // Remove remaining whitespace separators
    text = text.replace(/\s/g, '');

    // Handle K/M/B/T suffixes (must end with the suffix letter)
    if (/\d[kmbt]$/.test(text)) {
        if (text.endsWith('k')) {
            return parseFloat(text) * 1000;
        } else if (text.endsWith('m')) {
            return parseFloat(text) * 1000000;
        } else if (text.endsWith('b')) {
            return parseFloat(text) * 1000000000;
        } else if (text.endsWith('t')) {
            return parseFloat(text) * 1000000000000;
        }
    }

    // Parse plain number
    const parsed = parseFloat(text);
    return isNaN(parsed) ? defaultValue : parsed;
}

const separatorCache = new Map();
let localeOverride;

/**
 * Pin the number locale, for tests. Omit to go back to the browser's default.
 * @param {string} [locale]
 */
export function setNumberLocale(locale) {
    localeOverride = locale;
}

/**
 * The locale numbers are shown and read in: the browser's default, as in the game. This is not the
 * language of Toolasha's words, which follows the game's language setting.
 * @returns {string|undefined}
 */
export function getNumberLocale() {
    return localeOverride;
}

/**
 * @param {string} [locale] - Omit for the browser's default, which is what the game formats with
 * @returns {{group: string, decimal: string}}
 */
export function getSeparators(locale = localeOverride) {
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
 * Rewrite the numbers in game-displayed (or typed) text to plain form, "1.234,5K" → "1234.5K" in a
 * German browser, so that they can be read with parseFloat. Surrounding text is left alone.
 *
 * A mark only counts as a thousands separator when a full group of digits follows it, so Toolasha's
 * own period decimals ("7.29%") survive in a comma-decimal browser.
 *
 * @param {string} text - Text containing numbers
 * @param {string} [locale] - Omit for the browser's default
 * @returns {string}
 */
export function normalizeGameNumbers(text, locale) {
    if (!text) return '';

    const { group, decimal } = getSeparators(locale);
    let result = String(text);

    if (group) {
        // Space and apostrophe separators each have look-alikes that mean the same thing
        const mark = /\s/.test(group) ? '[\\u00a0\\u202f]' : group === '’' ? "[’']" : group.replace('.', '\\.');
        // The optional pairs cover lakh grouping ("12,34,567")
        result = result.replace(new RegExp(`(?<=\\d)${mark}(?=(?:\\d{2}${mark})*\\d{3}(?!\\d))`, 'g'), '');
    }

    return decimal === '.' ? result : result.replace(new RegExp(`(?<=\\d)${decimal}(?=\\d)`, 'g'), '.');
}
