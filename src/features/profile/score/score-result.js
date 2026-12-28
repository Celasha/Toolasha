/**
 * Score Result Plumbing
 *
 * Shared {score, complete, unpricedCount, breakdown} shape used by every TLA-041 Score
 * category (Houses/Abilities/Equipment/Shrines) and by the Combat/Skiller top-level totals.
 * `complete: false` means at least one contributing leaf could not be priced — the category's
 * `score` is then a lower bound, never a substituted zero.
 *
 * Every leaf is preserved in `breakdown`, priced or not (TLA-041C) - the top-level `+` alone
 * cannot tell a viewer which House room / Ability / Equipment item / Shrine caused the lower
 * bound, so a leaf with no defensible price stays visible as `value: null` ("N/A") instead of
 * silently disappearing.
 */

/**
 * @returns {{score: number, complete: boolean, unpricedCount: number, hasOutlierPrice: boolean, breakdown: Array<{name: string, value: string|null, complete: boolean, reason: string|null}>}}
 */
export function emptyCategory() {
    return { score: 0, complete: true, unpricedCount: 0, hasOutlierPrice: false, breakdown: [] };
}

/**
 * Add one leaf into a category, in place. The leaf is always preserved in `breakdown`, priced or
 * not - only its `value` (null for "no defensible price") and `complete` flag record that.
 * @param {{score: number, complete: boolean, unpricedCount: number, hasOutlierPrice: boolean, breakdown: Array}} category
 * @param {{name: string, cost: number|null, complete: boolean, reason?: string, isOutlier?: boolean}} leaf - cost is in raw coins
 */
export function attribute(category, leaf) {
    const complete = leaf.complete !== false;
    category.complete = category.complete && complete;
    if (!complete) category.unpricedCount += 1;
    if (leaf.isOutlier) category.hasOutlierPrice = true;

    const hasKnownValue = Number.isFinite(leaf.cost) && leaf.cost > 0;
    const scoreValue = hasKnownValue ? leaf.cost / 1_000_000 : null;
    if (scoreValue !== null) category.score += scoreValue;

    category.breakdown.push({
        name: leaf.name,
        value: scoreValue === null ? null : scoreValue.toFixed(1),
        complete,
        reason: leaf.reason || null,
        isOutlier: leaf.isOutlier || false,
    });
}

/**
 * Combine only the top-level fields. The panel preserves each original breakdown separately.
 * @param {Array<{score:number,complete:boolean,hasOutlierPrice:boolean}>} parts
 * @returns {{score:number,complete:boolean,hasOutlierPrice:boolean}}
 */
export function categoryTotals(parts) {
    let score = 0;
    let complete = true;
    let hasOutlierPrice = false;
    for (const part of parts) {
        score += part.score;
        complete = complete && part.complete;
        if (part.hasOutlierPrice) hasOutlierPrice = true;
    }
    return { score, complete, hasOutlierPrice };
}

/**
 * Combine several category results (e.g. Houses + Abilities + Equipment + Shrines into a
 * top-level Combat/Skiller total).
 * @param {Array<{score: number, complete: boolean, unpricedCount: number, hasOutlierPrice: boolean, breakdown: Array}>} parts
 */
export function mergeCategory(parts) {
    const merged = { ...categoryTotals(parts), unpricedCount: 0, breakdown: [] };
    for (const part of parts) {
        merged.unpricedCount += part.unpricedCount;
        merged.breakdown.push(...part.breakdown);
    }
    // N/A (value: null) leaves sink to the bottom deterministically instead of comparing via NaN.
    merged.breakdown.sort((a, b) => {
        if (a.value === null) return b.value === null ? 0 : 1;
        if (b.value === null) return -1;
        return parseFloat(b.value) - parseFloat(a.value);
    });
    return merged;
}
