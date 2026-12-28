/**
 * Find the front action of one type even when queue reordering has reshuffled the array.
 * @param {Array} actions - Character actions
 * @param {string} actionHrid - Alchemy action to track
 * @returns {Object|null} Lowest ordinal match
 */
export function findFrontAction(actions, actionHrid) {
    let front = null;
    for (const action of actions) {
        if (action.actionHrid === actionHrid && (!front || action.ordinal < front.ordinal)) front = action;
    }
    return front;
}

/**
 * @param {number} current - Cumulative action count
 * @param {number|null} previous - Last count observed for this session
 * @param {number} successes - Successful actions in this update
 * @returns {number} Attempt delta, or at least one attempt on first tick and counter reset
 */
export function countAttempts(current, previous, successes) {
    return previous !== null && current > previous ? current - previous : Math.max(successes, 1);
}

/**
 * @param {string} hash - Character, location, item and optional enhancement separated by ::
 * @returns {string|null} The item HRID if present
 */
export function extractItemHrid(hash) {
    const hrid = hash && hash.split('::')[2];
    return hrid?.startsWith('/items/') ? hrid : null;
}

/**
 * @param {string} hash - Primary item hash
 * @returns {number} Non-negative level from the final segment, defaulting to zero
 */
export function extractEnhancementLevel(hash) {
    if (!hash) return 0;
    const level = parseInt(hash.split('::').pop(), 10);
    return level >= 0 ? level : 0;
}
