/**
 * Alchemy Costs
 * Per-run coin cost and catalyst use of the alchemy actions. Shared by the material-limit math and
 * the item tooltip consumption line so both always agree.
 */

/**
 * Coins spent per alchemy run.
 * @param {Object} actionDetails - Alchemy action details
 * @param {Object|null} itemDetails - Details of the item being processed
 * @returns {number} 0 when the action costs no coins
 */
export function getAlchemyCoinCost(actionDetails, itemDetails) {
    const bulkMultiplier = itemDetails?.alchemyDetail?.bulkMultiplier || 1;

    if (actionDetails.hrid?.includes('decompose') || actionDetails.hrid?.includes('unrefine')) {
        const itemLevel = itemDetails?.itemLevel || 1;
        return (10 + itemLevel) * 5 * bulkMultiplier;
    }
    if (actionDetails.hrid?.includes('transmute')) {
        const sellPrice = itemDetails?.sellPrice || 0;
        return Math.max(50, Math.floor(sellPrice / 5)) * bulkMultiplier;
    }
    return 0;
}

/**
 * Base success rate the catalyst use is estimated from: the catalyst is only used up on a
 * success, so a run uses about this many.
 * @param {Object} actionDetails - Alchemy action details
 * @param {Object|null} itemDetails - Details of the item being processed
 * @returns {number}
 */
export function getAlchemyCatalystRate(actionDetails, itemDetails) {
    if (actionDetails.hrid?.includes('decompose')) {
        return 0.6;
    }
    if (actionDetails.hrid?.includes('transmute')) {
        return itemDetails?.alchemyDetail?.transmuteSuccessRate || 0.5;
    }
    return 0.7;
}
