export const WINDOW_10M = 10 * 60 * 1000;
export const WINDOW_1H = 60 * 60 * 1000;
export const WINDOW_1D = 24 * 60 * 60 * 1000;
export const WINDOW_1W = 7 * 24 * 60 * 60 * 1000;

/**
 * Append an XP data point to a history array, compacting as needed.
 * @param {Array} arr - Existing history array (mutated in place)
 * @param {{t: number, xp: number}} d - New data point
 */
export function pushXP(arr, d) {
    if (arr.length === 0 || d.xp >= arr[arr.length - 1].xp) {
        arr.push(d);
    } else {
        return; // XP should never decrease
    }

    if (arr.length <= 2) return;

    // Rule 1: within the last 10 minutes, keep only first + last
    let recentLength = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
        if (d.t - arr[i].t <= WINDOW_10M) {
            recentLength++;
        } else {
            break;
        }
    }
    if (recentLength > 2) {
        arr.splice(arr.length - recentLength + 1, recentLength - 2);
    }

    // Rule 2: collapse consecutive same-XP entries within 1 hour
    let sameLength = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].xp === d.xp && d.t - arr[i].t <= WINDOW_1H) {
            sameLength++;
        } else {
            break;
        }
    }
    if (sameLength > 1) {
        arr.splice(arr.length - sameLength, sameLength - 1);
    }

    // Rule 3: drop entries older than 1 week
    let oldLength = 0;
    for (let i = 0; i < arr.length; i++) {
        if (d.t - arr[i].t > WINDOW_1W) {
            oldLength++;
        } else {
            break;
        }
    }
    if (oldLength > 0) {
        arr.splice(0, oldLength);
    }
}

/**
 * Calculate XP/hr between two data points.
 * @param {{t: number, xp: number}} prev
 * @param {{t: number, xp: number}} cur
 * @returns {number} XP per hour
 */
export function calcXPH(prev, cur) {
    const tDeltaMs = cur.t - prev.t;
    if (tDeltaMs <= 0) return 0;
    return ((cur.xp - prev.xp) / tDeltaMs) * WINDOW_1H;
}
