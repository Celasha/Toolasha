/**
 * Which party members' profiles are held for the Metz party import.
 *
 * The party import takes each teammate from the profile cached when their profile window was opened.
 * These rows say, per party member, whether that profile is held and how old it is, so a player can
 * see in the game that a profile was taken, and who is still missing.
 *
 * Pure: no DOM, no storage, no module state.
 */

/**
 * @param {Object} params
 * @param {Object} params.characterData - Your own character data, with partyInfo
 * @param {Array<Object>} params.profileList - Cached profiles ({ characterID, characterName, timestamp })
 * @param {Object|null} [params.viewed] - The profile shown right now ({ characterID, characterName }).
 *     It is being written to the cache as it is shown, so it counts as held even before the list has it.
 * @param {number} [params.now] - Current time in ms
 * @returns {Array<{name: string|null, state: 'you'|'held'|'missing', ageMs: number|null}>} Your own row
 *     first, then one per teammate in slot order. Empty when you are not in a party with someone else.
 */
export function buildPartyProfileRows({ characterData, profileList, viewed = null, now = Date.now() }) {
    const selfId = characterData?.character?.id;
    const partyInfo = characterData?.partyInfo;
    const members = Object.values(partyInfo?.partySlotMap || {}).filter(
        (member) => member?.characterID && member.characterID !== selfId
    );
    if (members.length === 0) return [];

    const rows = [{ name: characterData?.character?.name || null, state: 'you', ageMs: null }];
    for (const member of members) {
        const cached = (Array.isArray(profileList) ? profileList : []).find(
            (profile) => profile?.characterID === member.characterID
        );
        const isViewed = viewed?.characterID === member.characterID;
        const slotName = partyInfo.sharableCharacterMap?.[member.characterID]?.name || member.characterName || null;
        if (isViewed) {
            rows.push({ name: viewed.characterName || cached?.characterName || slotName, state: 'held', ageMs: 0 });
        } else if (cached) {
            rows.push({
                name: cached.characterName || slotName,
                state: 'held',
                ageMs: Math.max(0, now - (cached.timestamp || 0)),
            });
        } else {
            rows.push({ name: slotName, state: 'missing', ageMs: null });
        }
    }
    return rows;
}
