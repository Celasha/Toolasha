import { describe, expect, test } from 'vitest';
import { mergeCharacterTalismans, talismansForIdMap, toSimTalismans } from './talismans.js';

describe('toSimTalismans', () => {
    const game = [
        { id: 11, slotIndex: 2, modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 3 }] },
        { id: 12, slotIndex: 0, modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] },
        {
            id: 13,
            slotIndex: 1,
            modifiers: [
                { modifierHrid: '/talisman_modifiers/smite', grade: 2.9 },
                { hrid: 'not a modifier', grade: 2 },
                { hrid: '/talisman_modifiers/armor', grade: 4 },
                { hrid: '/talisman_modifiers/echo', grade: 0 },
            ],
        },
        { id: 14, slotIndex: 3, modifiers: [] },
    ];

    test('keeps each line as hrid and grade, in slot order, and drops a talisman with no line', () => {
        const before = structuredClone(game);
        expect(toSimTalismans(game)).toEqual([
            { slotIndex: 0, modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] },
            {
                slotIndex: 1,
                modifiers: [
                    { hrid: '/talisman_modifiers/smite', grade: 2 },
                    { hrid: '/talisman_modifiers/armor', grade: 4 },
                ],
            },
            { slotIndex: 2, modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 3 }] },
        ]);
        expect(game).toEqual(before);
    });

    test('wornOnly leaves out the ones in the bag', () => {
        expect(toSimTalismans(game, { wornOnly: true }).map((talisman) => talisman.slotIndex)).toEqual([1, 2]);
    });

    test('a game with no talismans gives an empty list', () => {
        expect(toSimTalismans(undefined)).toEqual([]);
        expect(toSimTalismans(null, { wornOnly: true })).toEqual([]);
    });
});

describe('talismansForIdMap', () => {
    const owned = [
        { id: 21, slotIndex: 1, modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 3 }] },
        { id: 22, slotIndex: 0, modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] },
        { id: 23, slotIndex: 0, modifiers: [{ hrid: '/talisman_modifiers/echo', grade: 1 }] },
    ];

    test('puts each named talisman in the slot the loadout saved it in, whatever slot it is worn in now', () => {
        expect(talismansForIdMap({ 1: 22, 2: 0, 3: 21 }, owned)).toEqual([
            { slotIndex: 1, modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] },
            { slotIndex: 3, modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 3 }] },
        ]);
    });

    test('an id the character no longer has is left out, and no map gives an empty list', () => {
        expect(talismansForIdMap({ 1: 99 }, owned)).toEqual([]);
        expect(talismansForIdMap(undefined, owned)).toEqual([]);
        expect(talismansForIdMap({ 1: 21 }, undefined)).toEqual([]);
    });
});

describe('mergeCharacterTalismans', () => {
    test('updated talismans replace or join by id and deleted ids leave', () => {
        const current = [
            { id: 1, slotIndex: 1 },
            { id: 2, slotIndex: 0 },
            { id: 3, slotIndex: 2 },
        ];
        const before = structuredClone(current);
        const merged = mergeCharacterTalismans(current, {
            endCharacterTalismans: [
                { id: 2, slotIndex: 1 },
                { id: 4, slotIndex: 0 },
            ],
            deletedTalismanIds: [1],
        });
        expect(merged).toEqual([
            { id: 2, slotIndex: 1 },
            { id: 3, slotIndex: 2 },
            { id: 4, slotIndex: 0 },
        ]);
        expect(current).toEqual(before);
    });

    test('a message with neither list changes nothing, and no list yet starts one', () => {
        expect(mergeCharacterTalismans([{ id: 1 }], {})).toEqual([{ id: 1 }]);
        expect(mergeCharacterTalismans(undefined, { endCharacterTalismans: [{ id: 9 }] })).toEqual([{ id: 9 }]);
    });
});
