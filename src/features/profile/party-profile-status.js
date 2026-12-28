/**
 * What is held of each party member for the Metz party import.
 *
 * The party import takes each teammate from the profile cached when their profile window was opened,
 * and their group combat loadout from the last "View Loadout" of theirs. These rows say, per party
 * member, whether each is held and how old it is, so a player can see in the game that one was taken,
 * and who is still missing.
 *
 * Pure: no DOM, no storage, no module state.
 */

/**
 * @param {Object} params
 * @param {Object} params.characterData - Your own character data, with partyInfo
 * @param {Array<Object>} params.profileList - Cached profiles ({ characterID, characterName, timestamp })
 * @param {Object|null} [params.viewed] - The profile shown right now ({ characterID, characterName }).
 *     It is being written to the cache as it is shown, so it counts as held even before the list has it.
 * @param {Object<string, {viewedAt: number, changed: boolean}>} [params.groupLoadouts] - The group loadout
 *     held for a teammate, by character id: when it was viewed, and whether their party slot has named
 *     another loadout since
 * @param {string|null} [params.ownGroupLoadoutName] - Your own saved loadout selected for the party
 * @param {number} [params.now] - Current time in ms
 * @returns {Array<{name: string|null, state: 'you'|'held'|'missing', ageMs: number|null, loadout: Object}>}
 *     Your own row first, then one per teammate in slot order. Empty when you are not in a party with
 *     someone else. `loadout` is { state, ageMs, name }: 'held' (viewed, with its age; your own, with its
 *     name), 'changed' (they picked another since the viewing), 'missing' (their slot names a loadout that
 *     has not been viewed) or 'none' (their slot names no loadout, so they fight in what they wear).
 */
export function buildPartyProfileRows({
    characterData,
    profileList,
    viewed = null,
    groupLoadouts = {},
    ownGroupLoadoutName = null,
    now = Date.now(),
}) {
    const selfId = characterData?.character?.id;
    const partyInfo = characterData?.partyInfo;
    const members = Object.values(partyInfo?.partySlotMap || {}).filter(
        (member) => member?.characterID && member.characterID !== selfId
    );
    if (members.length === 0) return [];

    const ownSlot = Object.values(partyInfo.partySlotMap).find((member) => member?.characterID === selfId);
    const ownLoadout = ownGroupLoadoutName
        ? { state: 'held', ageMs: null, name: ownGroupLoadoutName }
        : { state: ownSlot?.characterLoadoutID ? 'missing' : 'none', ageMs: null, name: null };
    const rows = [{ name: characterData?.character?.name || null, state: 'you', ageMs: null, loadout: ownLoadout }];
    for (const member of members) {
        const held = groupLoadouts?.[member.characterID];
        const loadout = held
            ? {
                  state: held.changed ? 'changed' : 'held',
                  ageMs: Math.max(0, now - (held.viewedAt || 0)),
                  name: null,
              }
            : { state: member.characterLoadoutID ? 'missing' : 'none', ageMs: null, name: null };
        const cached = (Array.isArray(profileList) ? profileList : []).find(
            (profile) => profile?.characterID === member.characterID
        );
        const isViewed = viewed?.characterID === member.characterID;
        const slotName = partyInfo.sharableCharacterMap?.[member.characterID]?.name || member.characterName || null;
        if (isViewed) {
            rows.push({
                name: viewed.characterName || cached?.characterName || slotName,
                state: 'held',
                ageMs: 0,
                loadout,
            });
        } else if (cached) {
            rows.push({
                name: cached.characterName || slotName,
                state: 'held',
                ageMs: Math.max(0, now - (cached.timestamp || 0)),
                loadout,
            });
        } else {
            rows.push({ name: slotName, state: 'missing', ageMs: null, loadout });
        }
    }
    return rows;
}
