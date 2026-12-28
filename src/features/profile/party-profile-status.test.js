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

        expect(buildPartyProfileRows({ characterData, profileList, now: 10000 })).toMatchObject([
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
        expect(rows[1]).toMatchObject({ name: 'Kim', state: 'held', ageMs: 0 });

        const again = buildPartyProfileRows({
            characterData,
            profileList,
            viewed: { characterID: 3, characterName: 'Star' },
            now: 10000,
        });
        expect(again[2]).toMatchObject({ name: 'Star', state: 'held', ageMs: 0 });
    });

    test('says of each group loadout whether it is held, changed since, not viewed yet, or not selected at all', () => {
        const characterData = party({
            1: { characterID: 1, characterLoadoutID: 50 },
            2: { characterID: 2, characterLoadoutID: 60 },
            3: { characterID: 3, characterLoadoutID: 70 },
            4: { characterID: 4, characterLoadoutID: 80 },
            5: { characterID: 5, characterLoadoutID: 0 },
        });
        const groupLoadouts = { 2: { viewedAt: 7000, changed: false }, 3: { viewedAt: 1000, changed: true } };

        const rows = buildPartyProfileRows({
            characterData,
            profileList: [],
            groupLoadouts,
            ownGroupLoadoutName: 'Dungeon',
            now: 10000,
        });

        expect(rows.map((row) => row.loadout)).toEqual([
            { state: 'held', ageMs: null, name: 'Dungeon' },
            { state: 'held', ageMs: 3000, name: null },
            { state: 'changed', ageMs: 9000, name: null },
            { state: 'missing', ageMs: null, name: null },
            { state: 'none', ageMs: null, name: null },
        ]);
    });

    test('your own group loadout is missing when your slot names one that is not known, and none without one', () => {
        const named = party({ 1: { characterID: 1, characterLoadoutID: 50 }, 2: { characterID: 2 } });
        expect(buildPartyProfileRows({ characterData: named, profileList: [] })[0].loadout.state).toBe('missing');

        const unnamed = party({ 1: { characterID: 1 }, 2: { characterID: 2 } });
        expect(buildPartyProfileRows({ characterData: unnamed, profileList: [] })[0].loadout.state).toBe('none');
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
