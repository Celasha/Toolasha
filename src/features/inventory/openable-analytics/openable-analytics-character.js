/**
 * Openable Analytics Character Luck
 * Rolls every container's aggregate up into one character-wide Actual / Expected / Luck figure, plus
 * how many standard deviations of normal variance that Luck is. Only containers whose own Luck is
 * trustworthy are included, so a partially priced container never leaks a partial sum into the total.
 */

import { calculatePerOpeningVariance } from './openable-analytics-variance.js';

import { isLuckEligible } from './openable-analytics-luck.js';

/**
 * Character-wide Luck across containers.
 *
 * The spread assumes independent openings, so variances add: the character's standard deviation is
 * sqrt(sum of openings * per-opening variance) over the included containers. It is null when any
 * included container has no drop table to model, rather than understating the spread.
 * @param {Array<{containerHrid: string, aggregate: Object}>} entries
 * @returns {{
 *   includedCount: number, excludedCount: number, openings: number,
 *   actualTotal: number, expectedTotal: number,
 *   luckValue: number|null, luckPercent: number|null,
 *   stdDev: number|null, sigma: number|null
 * }}
 */
export function calculateCharacterLuck(entries) {
    let includedCount = 0;
    let excludedCount = 0;
    let openings = 0;
    let actualTotal = 0;
    let expectedTotal = 0;
    let variance = 0;
    let varianceKnown = true;

    for (const { containerHrid, aggregate } of entries || []) {
        if (!isLuckEligible(aggregate)) {
            excludedCount += 1;
            continue;
        }

        includedCount += 1;
        openings += aggregate.containersOpened;
        actualTotal += aggregate.actualValueTotal;
        expectedTotal += aggregate.expectedValueTotal;

        const perOpening = calculatePerOpeningVariance(containerHrid);
        if (perOpening === null) {
            varianceKnown = false;
        } else {
            variance += perOpening * aggregate.containersOpened;
        }
    }

    const luckValue = includedCount > 0 ? actualTotal - expectedTotal : null;
    const luckPercent = expectedTotal > 0 ? (luckValue / expectedTotal) * 100 : null;
    const stdDev = includedCount > 0 && varianceKnown ? Math.sqrt(variance) : null;
    const sigma = stdDev > 0 ? luckValue / stdDev : null;

    return {
        includedCount,
        excludedCount,
        openings,
        actualTotal,
        expectedTotal,
        luckValue,
        luckPercent,
        stdDev,
        sigma,
    };
}
