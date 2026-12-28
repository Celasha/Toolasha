/**
 * Base XP before success rate and experience modifiers.
 * @param {string} actionType
 * @param {number} itemLevel
 * @returns {number}
 */
export function getAlchemyBaseXP(actionType, itemLevel) {
    switch (actionType) {
        case 'coinify':
            return itemLevel + 10;
        case 'decompose':
            return itemLevel * 1.4 + 14;
        case 'transmute':
            return itemLevel * 1.6 + 16;
        default:
            return 0;
    }
}
