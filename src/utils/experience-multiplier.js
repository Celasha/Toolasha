/**
 * Combine Wisdom with Action Experience (skill-specific XP from equipment). The game multiplies
 * the two: (1 + wisdom) × (1 + action experience).
 * @param {number} wisdomPercent - Total Wisdom as a percentage (e.g. 20 for 20%)
 * @param {number} actionPercent - Total Action Experience as a percentage
 * @returns {number} XP multiplier
 */
export function combineExperienceMultiplier(wisdomPercent, actionPercent) {
    return (1 + (wisdomPercent || 0) / 100) * (1 + (actionPercent || 0) / 100);
}
