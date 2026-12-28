import { test, expect } from 'vitest';
import { buildCharacterSheetLink, buildSegmentsFromCharacterData } from './character-sheet.js';

test('shared cards preserve localized names, slot order and partial tier completion in the URL', () => {
    const character = {
        sharableCharacter: { name: '玩家', avatarHrid: '/avatars/default' },
        characterSkills: [
            { skillHrid: '/skills/magic', level: 70 },
            { skillHrid: '/skills/combat', level: 88 },
            { skillHrid: '/skills/defense', level: 50 },
        ],
        wearableItemMap: {
            '/item_locations/avatar': { itemHrid: '/items/cat', itemLocationHrid: '/item_locations/avatar' },
            '/item_locations/two_hand': {
                itemLocationHrid: '/item_locations/two_hand',
                itemHrid: '/items/staff',
                enhancementLevel: 5,
            },
            '/item_locations/feet': { itemLocationHrid: '/item_locations/feet', itemHrid: '/items/boots' },
            '/item_locations/neck': { itemLocationHrid: '/item_locations/neck', itemHrid: '/items/amulet' },
        },
        equippedAbilities: [{ abilityHrid: '/abilities/special' }, { abilityHrid: '/abilities/heal', level: 4 }],
        characterHouseRoomMap: { '/house_rooms/dojo': { level: 8 }, '/house_rooms/mystical_study': { level: 12 } },
        characterAchievements: [
            { achievementHrid: 'a', isCompleted: true },
            { achievementHrid: 'b', isCompleted: true },
            { achievementHrid: 'c', isCompleted: false },
            { achievementHrid: 'd', isCompleted: true },
        ],
    };
    const client = {
        abilityDetailMap: { '/abilities/special': { isSpecialAbility: true }, '/abilities/heal': {} },
        achievementDetailMap: {
            a: { tierHrid: '/achievement_tiers/veteran' },
            b: { tierHrid: '/achievement_tiers/elite' },
            c: { tierHrid: '/achievement_tiers/elite' },
            d: { tierHrid: '/achievement_tiers/unknown' },
        },
    };
    const consumables = {
        actionTypeFoodSlotsMap: { '/action_types/combat': [null, { itemHrid: '/items/cake' }] },
        actionTypeDrinkSlotsMap: {
            '/action_types/combat': [
                { itemHrid: '/items/tea' },
                null,
                { itemHrid: '/items/coffee' },
                { itemHrid: '/items/extra' },
            ],
        },
    };
    expect(buildCharacterSheetLink(null, undefined, character, client, consumables, 10.456)).toBe(
        'https://tib-san.gitlab.io/mwi-character-sheet/?urpt=玩家,cat,tshirt_default,,,10.46;88,,,,50,,,70;,,,staff.5,,,,,,boots.,amulet.,,,;heal.4,special.1,,,,,,;,cake,,tea,,coffee;,,8,,,,12;000100'
    );
});

test('owned cards take equipped items only and retain empty fields', () => {
    const character = {
        characterItems: [
            { itemLocationHrid: '/equipment_types/main_hand', itemHrid: '/items/sword', enhancementLevel: 0 },
            { itemLocationHrid: '/item_locations/main_hand', itemHrid: '/items/staff' },
            { itemLocationHrid: '/equipment_types/neck', itemHrid: '/items/amulet', enhancementLevel: 3 },
        ],
    };
    expect(buildSegmentsFromCharacterData(character, {})).toEqual({
        general: 'Player,person_default,tshirt_default,,,',
        skills: ',,,,,,,',
        equipment: ',,,sword.,,,,,,,amulet.3,,,',
        abilities: ',,,,,,,',
        food: ',,,,,',
        housing: ',,,,,,',
        achievements: '000000',
    });
    expect(() => buildCharacterSheetLink()).toThrow('Character data and client data are required');
});
