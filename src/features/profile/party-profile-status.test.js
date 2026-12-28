import { describe, expect, test } from 'vitest';
import { buildPartyProfileRows } from './party-profile-status.js';

const party = (slots, names = {}) => ({
    character: { id: 1, name: 'Self' },
    partyInfo: { partySlotMap: slots, sharableCharacterMap: names },
});

describe('buildPartyProfileRows', () => {
    test('lists you, then each teammate as held with its age or missing', () => {
        const characterData = party(
            { 1: { characterID: 1 }, 2: { characterID: 2 }, 3: { characterID: 3 }, 4: {} },
            { 2: { name: 'Kim' }, 3: { name: 'Star' } }
        );
        const profileList = [{ characterID: 2, characterName: 'Kim', timestamp: 4000 }];

        expect(buildPartyProfileRows({ characterData, profileList, now: 10000 })).toEqual([
            { name: 'Self', state: 'you', ageMs: null },
            { name: 'Kim', state: 'held', ageMs: 6000 },
            { name: 'Star', state: 'missing', ageMs: null },
        ]);
    });

    test('the profile on screen counts as held now, before the cache has it or while it holds an older one', () => {
        const characterData = party({ 1: { characterID: 1 }, 2: { characterID: 2 }, 3: { characterID: 3 } });
        const profileList = [{ characterID: 3, characterName: 'Star', timestamp: 1000 }];

        const rows = buildPartyProfileRows({
            characterData,
            profileList,
            viewed: { characterID: 2, characterName: 'Kim' },
            now: 10000,
        });
        expect(rows[1]).toEqual({ name: 'Kim', state: 'held', ageMs: 0 });

        const again = buildPartyProfileRows({
            characterData,
            profileList,
            viewed: { characterID: 3, characterName: 'Star' },
            now: 10000,
        });
        expect(again[2]).toEqual({ name: 'Star', state: 'held', ageMs: 0 });
    });

    test('is empty outside a party, alone in one, and for someone who is not in yours', () => {
        expect(buildPartyProfileRows({ characterData: party({}), profileList: [] })).toEqual([]);
        expect(buildPartyProfileRows({ characterData: party({ 1: { characterID: 1 } }), profileList: [] })).toEqual([]);
        expect(buildPartyProfileRows({ characterData: null, profileList: null })).toEqual([]);

        const rows = buildPartyProfileRows({
            characterData: party({ 1: { characterID: 1 }, 2: { characterID: 2 } }),
            profileList: [],
            viewed: { characterID: 99, characterName: 'Stranger' },
        });
        expect(rows.map((row) => row.state)).toEqual(['you', 'missing']);
    });
});
