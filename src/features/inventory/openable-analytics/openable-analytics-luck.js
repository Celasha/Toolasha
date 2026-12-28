/**
 * Check that every valued record contributes a trustworthy Luck figure.
 * @param {Object} aggregate
 * @returns {boolean}
 */
export function isLuckEligible(aggregate) {
    return (
        (aggregate?.valuationRecordCount || 0) > 0 &&
        aggregate.luckEligibleRecordCount === aggregate.valuationRecordCount
    );
}

/**
 * A complete zero Expected still allows an absolute gain, but has no percentage.
 * @param {Object} aggregate
 * @returns {{luckEligible:boolean,luckValue:number|null,luckPercent:number|null}}
 */
export function aggregateLuck(aggregate) {
    const luckEligible = isLuckEligible(aggregate);
    const luckValue = luckEligible ? aggregate.actualValueTotal - aggregate.expectedValueTotal : null;
    const luckPercent =
        luckEligible && aggregate.expectedValueTotal > 0 ? (luckValue / aggregate.expectedValueTotal) * 100 : null;
    return { luckEligible, luckValue, luckPercent };
}
