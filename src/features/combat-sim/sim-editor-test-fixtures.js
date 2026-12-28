/**
 * @param {Object} [fields] - Mode-specific inputs for one player
 * @returns {Object} Fresh editor DTO
 */
export function minimalDto(fields = {}) {
    return {
        equipment: {},
        abilities: [],
        food: [],
        drinks: [],
        houseRooms: {},
        staminaLevel: 1,
        intelligenceLevel: 1,
        attackLevel: 1,
        meleeLevel: 1,
        defenseLevel: 1,
        rangedLevel: 1,
        magicLevel: 1,
        ...structuredClone(fields),
    };
}
