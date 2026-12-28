/**
 * Build a requirement from unenhanced stock. Enhanced copies cannot satisfy a crafting input.
 * @param {Array} inventory
 * @param {string} itemHrid
 * @param {Object} details
 * @param {number} required
 * @param {Object} [options] Queue reservations and any earlier input sharing an upgrade item
 * @returns {Object} Stock, shortfall and display fields for one material
 */
export function materialRow(
    inventory,
    itemHrid,
    details,
    required,
    { queued, isUpgradeItem = false, usedByInputRow = 0 } = {}
) {
    const have = inventory
        .filter((item) => item.itemHrid === itemHrid && !item.enhancementLevel)
        .reduce((sum, item) => sum + (item.count || 0), 0);
    const available = queued === undefined ? have : Math.max(0, have - queued);
    const remaining = isUpgradeItem ? Math.max(0, available - usedByInputRow) : available;
    return {
        itemHrid,
        itemName: details.name,
        required,
        have,
        queued: queued ?? 0,
        available,
        missing: Math.max(0, required - remaining),
        isTradeable: details.isTradable === true,
        isUpgradeItem,
    };
}
