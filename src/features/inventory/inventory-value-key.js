import config from '../../core/config.js';

/**
 * Pick the dataset value for the active sort side. Unsorted totals default to
 * Ask, while an unconfigured badge stays hidden.
 * @param {string} mode
 * @param {string|null} fallback
 * @returns {string|null}
 */
export function inventoryValueKey(mode, fallback) {
    if (mode !== 'none') return mode + 'Value';
    const setting = config.getSettingValue('invSort_badgesOnNone', 'None');
    return setting === 'None' ? fallback : setting.toLowerCase() + 'Value';
}
