/**
 * The equipped list has no slot numbers. Use learned slots where known and
 * keep the server order when a pair cannot be compared.
 * @param {Object[]} abilities
 * @param {Object<string, number>} slotNumberByHrid
 * @returns {Object[]} Ordered copy
 */
export function sortCombatAbilities(abilities, slotNumberByHrid) {
    return [...abilities].sort((a, b) => {
        const slotA = slotNumberByHrid[a?.abilityHrid];
        const slotB = slotNumberByHrid[b?.abilityHrid];
        if (slotA == null || slotB == null) return 0;
        return slotA - slotB;
    });
}
