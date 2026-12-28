/**
 * Talismans, as a sim player carries them.
 *
 * The game sends a character's talismans in init_character_data (characterTalismans, a worn one has a
 * slotIndex above 0) and a profile's worn ones in profile.slottedTalismans. A sim player keeps the worn
 * ones as [{ slotIndex, modifiers: [{ hrid, grade }] }], in slot order. Only the Metz kernel reads them.
 *
 * Pure: no DOM, no network, no module state.
 */

const MODIFIER_HRID = /^\/talisman_modifiers\/[a-z0-9_]+$/;

/**
 * @param {Array<Object>} talismans - Talismans as the game sends them
 * @param {Object} [options]
 * @param {boolean} [options.wornOnly] - Keep only talismans with a slotIndex above 0
 * @returns {Array<{slotIndex: number, modifiers: Array<{hrid: string, grade: number}>}>}
 */
export function toSimTalismans(talismans, options = {}) {
    const out = [];
    for (const talisman of Array.isArray(talismans) ? talismans : []) {
        if (!talisman || typeof talisman !== 'object') continue;
        const slotIndex = Math.floor(Number(talisman.slotIndex) || 0);
        if (options.wornOnly && !(slotIndex > 0)) continue;
        const modifiers = [];
        for (const modifier of Array.isArray(talisman.modifiers) ? talisman.modifiers : []) {
            const hrid = String(modifier?.hrid || modifier?.modifierHrid || '');
            const grade = Math.floor(Number(modifier?.grade) || 0);
            if (MODIFIER_HRID.test(hrid) && grade >= 1) modifiers.push({ hrid, grade });
        }
        if (modifiers.length > 0) out.push({ slotIndex, modifiers });
    }
    return out.sort((a, b) => a.slotIndex - b.slotIndex);
}

/**
 * The talismans a saved loadout holds. The game keeps them as talismanIdMap (belt slot -> talisman id,
 * 0 for an empty slot) and the talismans themselves in the character's own list.
 * @param {Object} talismanIdMap - { [slotIndex]: talismanId }
 * @param {Array<Object>} characterTalismans - The character's talismans as the game sends them
 * @returns {Array<{slotIndex: number, modifiers: Array<{hrid: string, grade: number}>}>}
 */
export function talismansForIdMap(talismanIdMap, characterTalismans) {
    if (!talismanIdMap || typeof talismanIdMap !== 'object') return [];
    const byId = new Map();
    for (const talisman of Array.isArray(characterTalismans) ? characterTalismans : []) {
        if (talisman?.id !== undefined && talisman?.id !== null) byId.set(String(talisman.id), talisman);
    }
    const slotted = [];
    for (const [slot, id] of Object.entries(talismanIdMap)) {
        const talisman = id ? byId.get(String(id)) : null;
        if (talisman) slotted.push({ ...talisman, slotIndex: Number(slot) });
    }
    return toSimTalismans(slotted, { wornOnly: true });
}

/**
 * A character's talismans after a talismans_updated message: the ones it ends with replace or join the
 * list by id, the deleted ids leave it.
 * @param {Array<Object>} current
 * @param {Object} message - { endCharacterTalismans, deletedTalismanIds }
 * @returns {Array<Object>}
 */
export function mergeCharacterTalismans(current, message) {
    const byId = new Map();
    for (const talisman of Array.isArray(current) ? current : []) {
        if (talisman?.id !== undefined && talisman?.id !== null) byId.set(String(talisman.id), talisman);
    }
    for (const talisman of Array.isArray(message?.endCharacterTalismans) ? message.endCharacterTalismans : []) {
        if (talisman?.id !== undefined && talisman?.id !== null) byId.set(String(talisman.id), talisman);
    }
    for (const id of Array.isArray(message?.deletedTalismanIds) ? message.deletedTalismanIds : []) {
        byId.delete(String(id));
    }
    return [...byId.values()];
}
