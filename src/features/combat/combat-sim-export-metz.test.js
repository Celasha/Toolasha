import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    characterData: null,
    inventory: [],
    itemDetailMap: {},
    mooPassExpireTime: null,
    selfEquipment: [],
    selfAbilities: [],
    partyEquipment: [],
    partySkills: [],
    partySharableCharacter: undefined,
    partyWearableItemMap: {},
    partyProfileExtra: {},
    loadouts: [],
    sharedLoadouts: [],
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInventory: vi.fn(() => mocks.inventory),
        getMooPassExpireTime: vi.fn(() => mocks.mooPassExpireTime),
    },
}));

vi.mock('./combat-sim-loadouts-metz.js', () => ({
    getMetzLoadouts: vi.fn((id) => (id === 'self-1' ? mocks.loadouts : [])),
}));

vi.mock('./combat-shared-loadout-metz.js', () => ({
    getSharedMetzLoadouts: vi.fn((id) => (id === 'party-1' ? mocks.sharedLoadouts : [])),
    withOwnGroupLoadout: vi.fn((saved) => saved),
}));

vi.mock('./combat-sim-export.js', () => ({
    getCharacterData: vi.fn(() => mocks.characterData),
    getClientData: vi.fn(() => ({ itemDetailMap: mocks.itemDetailMap })),
    getBattleData: vi.fn(() => null),
    getProfileList: vi.fn(async () => [
        {
            characterID: 'party-1',
            characterName: 'Teammate',
            profile: {
                characterSkills: mocks.partySkills,
                sharableCharacter: mocks.partySharableCharacter,
                wearableItemMap: mocks.partyWearableItemMap,
                ...mocks.partyProfileExtra,
            },
        },
    ]),
    constructSelfPlayer: vi.fn(() => ({
        player: {
            attackLevel: 100,
            magicLevel: 1,
            meleeLevel: 1,
            rangedLevel: 1,
            defenseLevel: 100,
            staminaLevel: 100,
            intelligenceLevel: 1,
            equipment: mocks.selfEquipment,
        },
        food: { '/action_types/combat': [] },
        drinks: { '/action_types/combat': [] },
        abilities: mocks.selfAbilities,
        triggerMap: {},
        houseRooms: {},
        guildCombatBuffLevels: { force: 0, tempo: 0, spirit: 0, rarity: 0, scholar: 0 },
        achievements: {},
    })),
    constructPartyPlayer: vi.fn(() => ({
        player: {
            attackLevel: 50,
            magicLevel: 1,
            meleeLevel: 1,
            rangedLevel: 1,
            defenseLevel: 50,
            staminaLevel: 50,
            intelligenceLevel: 1,
            equipment: mocks.partyEquipment,
        },
        food: { '/action_types/combat': [] },
        drinks: { '/action_types/combat': [] },
        abilities: [],
        triggerMap: {},
        houseRooms: {},
        guildCombatBuffLevels: { force: 0, tempo: 0, spirit: 0, rarity: 0, scholar: 0 },
        achievements: {},
    })),
}));

import {
    constructMetzCharacterExport,
    constructMetzTeamExport,
    applyLoadoutOverrideToMetzCharacter,
} from './combat-sim-export-metz.js';

const ENHANCER_ITEM = { equipmentDetail: { type: '/equipment_types/enhancing_tool' } };
const SPEED_NECKLACE_ITEM = {
    equipmentDetail: { type: '/equipment_types/neck', noncombatStats: { skillingSpeed: 0.04 } },
};
const ENHANCING_CAPE_ITEM = {
    equipmentDetail: { type: '/equipment_types/back', noncombatStats: { enhancingSpeed: 0.03 } },
};
const COMBAT_BODY_ITEM = { equipmentDetail: { type: '/equipment_types/body' } };

function baseCharacter(overrides = {}) {
    return {
        character: { id: 'self-1', name: 'Self' },
        characterSkills: [],
        characterAbilities: [],
        combatUnit: { combatAbilities: [] },
        partyInfo: { partySlotMap: {} },
        ...overrides,
    };
}

describe('Metz export - skilling/owned blocks', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.characterData = null;
        mocks.inventory = [];
        mocks.itemDetailMap = {};
        mocks.mooPassExpireTime = null;
        mocks.selfEquipment = [];
        mocks.selfAbilities = [];
        mocks.partyEquipment = [];
        mocks.partySkills = [];
        mocks.partySharableCharacter = undefined;
        mocks.partyWearableItemMap = {};
        mocks.partyProfileExtra = {};
        mocks.loadouts = [];
        mocks.sharedLoadouts = [];
    });

    test('self export moves enhancing/alchemy tools out of player.equipment and into skilling', async () => {
        mocks.characterData = baseCharacter({
            characterSkills: [
                { skillHrid: '/skills/enhancing', level: 42 },
                { skillHrid: '/skills/alchemy', level: 33 },
            ],
        });
        mocks.selfEquipment = [
            { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 5 },
            {
                itemLocationHrid: '/item_locations/enhancing_tool',
                itemHrid: '/items/celestial_enhancer',
                enhancementLevel: 10,
            },
            {
                itemLocationHrid: '/item_locations/alchemy_tool',
                itemHrid: '/items/celestial_alembic',
                enhancementLevel: 8,
            },
        ];

        const character = await constructMetzCharacterExport();

        expect(character.player.equipment).toEqual([
            { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 5 },
        ]);
        expect(character.skilling).toEqual({
            enhancingLevel: 42,
            alchemyLevel: 33,
            enhancingTool: { itemHrid: '/items/celestial_enhancer', enhancementLevel: 10 },
            alchemyTool: { itemHrid: '/items/celestial_alembic', enhancementLevel: 8 },
            speedGear: [],
        });
    });

    test('self export drops every other skilling-tool slot outright - none belong in player.equipment', async () => {
        mocks.characterData = baseCharacter();
        mocks.selfEquipment = [
            { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 5 },
            {
                itemLocationHrid: '/item_locations/tailoring_tool',
                itemHrid: '/items/holy_needle',
                enhancementLevel: 10,
            },
            { itemLocationHrid: '/item_locations/foraging_tool', itemHrid: '/items/holy_shears', enhancementLevel: 0 },
            {
                itemLocationHrid: '/item_locations/woodcutting_tool',
                itemHrid: '/items/holy_hatchet',
                enhancementLevel: 10,
            },
            { itemLocationHrid: '/item_locations/cooking_tool', itemHrid: '/items/holy_spatula', enhancementLevel: 0 },
            { itemLocationHrid: '/item_locations/crafting_tool', itemHrid: '/items/holy_chisel', enhancementLevel: 10 },
            { itemLocationHrid: '/item_locations/milking_tool', itemHrid: '/items/holy_brush', enhancementLevel: 0 },
            { itemLocationHrid: '/item_locations/brewing_tool', itemHrid: '/items/holy_pot', enhancementLevel: 10 },
            {
                itemLocationHrid: '/item_locations/cheesesmithing_tool',
                itemHrid: '/items/holy_hammer',
                enhancementLevel: 0,
            },
        ];

        const character = await constructMetzCharacterExport();

        expect(character.player.equipment).toEqual([
            { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 5 },
        ]);
    });

    test('self export finds speed gear anywhere in the full inventory, not just equipped', async () => {
        mocks.characterData = baseCharacter();
        mocks.itemDetailMap = {
            '/items/philosophers_necklace': SPEED_NECKLACE_ITEM,
            '/items/plate_body': COMBAT_BODY_ITEM,
        };
        mocks.inventory = [
            {
                itemHrid: '/items/philosophers_necklace',
                enhancementLevel: 12,
                itemLocationHrid: '/item_locations/inventory',
                count: 1,
            },
            {
                itemHrid: '/items/plate_body',
                enhancementLevel: 0,
                itemLocationHrid: '/item_locations/inventory',
                count: 1,
            },
        ];

        const character = await constructMetzCharacterExport();

        expect(character.skilling.speedGear).toEqual([
            { itemHrid: '/items/philosophers_necklace', enhancementLevel: 12 },
        ]);
    });

    test('self export builds owned block from spare combat gear and unequipped abilities, dropping spare tools', async () => {
        mocks.characterData = baseCharacter({
            characterAbilities: [
                { abilityHrid: '/abilities/equipped_one', level: 90 },
                { abilityHrid: '/abilities/spare_one', level: 50 },
            ],
            combatUnit: { combatAbilities: [{ abilityHrid: '/abilities/equipped_one' }] },
        });
        mocks.itemDetailMap = {
            '/items/spare_cloak': COMBAT_BODY_ITEM,
            '/items/spare_hammer': ENHANCER_ITEM,
        };
        mocks.inventory = [
            {
                itemHrid: '/items/spare_cloak',
                enhancementLevel: 3,
                itemLocationHrid: '/item_locations/inventory',
                count: 2,
            },
            {
                itemHrid: '/items/spare_hammer',
                enhancementLevel: 1,
                itemLocationHrid: '/item_locations/inventory',
                count: 1,
            },
        ];

        const character = await constructMetzCharacterExport();

        expect(character.owned.equipment).toEqual([
            { itemHrid: '/items/spare_cloak', enhancementLevel: 3, count: 2, equipped: false },
        ]);
        expect(character.owned.abilities).toEqual([
            { abilityHrid: '/abilities/spare_one', level: 50, equipped: false },
        ]);
        expect(typeof character.owned.capturedAt).toBe('string');
    });

    test('self export omits skilling and owned entirely when nothing qualifies', async () => {
        mocks.characterData = baseCharacter();

        const character = await constructMetzCharacterExport();

        expect('skilling' in character).toBe(false);
        expect('owned' in character).toBe(false);
    });

    test('self export carries saved loadouts, a teammate only the ones viewed in their window', async () => {
        mocks.characterData = baseCharacter({
            partyInfo: { partySlotMap: { a: { characterID: 'party-1' } } },
        });
        mocks.loadouts = [{ id: '12', name: 'Dungeon' }];
        mocks.selfAbilities = [{ abilityHrid: '' }, { abilityHrid: '/abilities/fireball', level: 4 }];

        const team = await constructMetzTeamExport();

        expect(team[0].loadouts).toEqual(mocks.loadouts);
        expect(team[0].abilities).toEqual([{ abilityHrid: '/abilities/fireball', level: 4 }]);
        expect('loadouts' in team.find((p) => p.name === 'Teammate')).toBe(false);

        mocks.sharedLoadouts = [{ id: 'shared-1', name: 'Shared loadout' }];
        const withViewed = await constructMetzTeamExport();
        expect(withViewed.find((p) => p.name === 'Teammate').loadouts).toEqual(mocks.sharedLoadouts);
        expect(withViewed[0].loadouts).toEqual(mocks.loadouts);
    });

    test('self export omits loadouts when there are none', async () => {
        mocks.characterData = baseCharacter();

        const character = await constructMetzCharacterExport();

        expect('loadouts' in character).toBe(false);
    });

    test('party members get best-effort skilling/speedGear from shared profile, but never owned', async () => {
        mocks.characterData = baseCharacter({
            partyInfo: { partySlotMap: { a: { characterID: 'party-1' } } },
        });
        mocks.partySkills = [{ skillHrid: '/skills/enhancing', level: 77 }];

        const team = await constructMetzTeamExport();
        const teammate = team.find((p) => p.name === 'Teammate');

        expect(teammate.skilling).toEqual({
            enhancingLevel: 77,
            enhancingTool: null,
            alchemyTool: null,
            speedGear: [],
        });
        expect('owned' in teammate).toBe(false);
        expect(teammate.hasMooPass).toBe(false);
        expect(teammate.inParty).toBe(true);
    });

    test('carries the game mode of yourself and of a teammate', async () => {
        const overrides = { partyInfo: { partySlotMap: { a: { characterID: 'party-1' } } } };
        mocks.characterData = baseCharacter({
            ...overrides,
            character: { id: 'self-1', name: 'Self', gameMode: 'ironcow' },
        });
        mocks.partySharableCharacter = { ...mocks.partySharableCharacter, gameMode: 'legacy_ironcow' };

        const team = await constructMetzTeamExport();

        expect(team.find((p) => p.name === 'Self').gameMode).toBe('ironcow');
        expect(team.find((p) => p.name === 'Teammate').gameMode).toBe('legacy_ironcow');
    });

    test('leaves the game mode out when the data does not say', async () => {
        mocks.characterData = baseCharacter();

        const character = await constructMetzCharacterExport();

        expect('gameMode' in character).toBe(false);
    });

    test('self inParty reflects current party membership', async () => {
        mocks.characterData = baseCharacter({
            partyInfo: { partySlotMap: { a: { characterID: 'self-1' } } },
        });

        const character = await constructMetzCharacterExport();

        expect(character.inParty).toBe(true);
    });

    test('self inParty is false when solo (no party)', async () => {
        mocks.characterData = baseCharacter();

        const character = await constructMetzCharacterExport();

        expect(character.inParty).toBe(false);
    });

    test('self hasMooPass is sourced from mooPassExpireTime, not the live buff list', async () => {
        mocks.characterData = baseCharacter();
        mocks.mooPassExpireTime = Date.now() + 1000 * 60 * 60;

        const character = await constructMetzCharacterExport();

        expect(character.hasMooPass).toBe(true);
    });

    test('self hasMooPass is false once mooPassExpireTime is in the past', async () => {
        mocks.characterData = baseCharacter();
        mocks.mooPassExpireTime = Date.now() - 1000;

        const character = await constructMetzCharacterExport();

        expect(character.hasMooPass).toBe(false);
    });

    test('self hasMooPass falls back to the characterObj snapshot when the live dataManager is empty (cross-domain)', async () => {
        mocks.characterData = baseCharacter({
            characterInfo: { mooPassExpireTime: Date.now() + 1000 * 60 * 60 },
        });
        mocks.mooPassExpireTime = null; // live dataManager never populated, e.g. on Metz's own page

        const character = await constructMetzCharacterExport();

        expect(character.hasMooPass).toBe(true);
    });

    test('self speedGear/owned fall back to the characterObj snapshot when the live inventory is empty (cross-domain)', async () => {
        mocks.characterData = baseCharacter({
            characterItems: [
                {
                    itemHrid: '/items/philosophers_necklace',
                    enhancementLevel: 12,
                    itemLocationHrid: '/item_locations/inventory',
                    count: 1,
                },
                {
                    itemHrid: '/items/spare_cloak',
                    enhancementLevel: 3,
                    itemLocationHrid: '/item_locations/inventory',
                    count: 2,
                },
            ],
        });
        mocks.itemDetailMap = {
            '/items/philosophers_necklace': SPEED_NECKLACE_ITEM,
            '/items/spare_cloak': COMBAT_BODY_ITEM,
        };
        mocks.inventory = null; // live dataManager never populated, e.g. on Metz's own page

        const character = await constructMetzCharacterExport();

        expect(character.skilling.speedGear).toEqual([
            { itemHrid: '/items/philosophers_necklace', enhancementLevel: 12 },
        ]);
        expect(character.owned.equipment).toEqual(
            expect.arrayContaining([
                { itemHrid: '/items/philosophers_necklace', enhancementLevel: 12, count: 1, equipped: false },
                { itemHrid: '/items/spare_cloak', enhancementLevel: 3, count: 2, equipped: false },
            ])
        );
        expect(character.owned.equipment).toHaveLength(2);
    });

    test('self speedGear dedupes to the highest enhancement level per item hrid, never collapsing different items', async () => {
        mocks.characterData = baseCharacter();
        mocks.itemDetailMap = {
            '/items/philosophers_necklace': SPEED_NECKLACE_ITEM,
            '/items/chance_cape': ENHANCING_CAPE_ITEM,
            '/items/chance_cape_refined': ENHANCING_CAPE_ITEM,
        };
        mocks.inventory = [
            { itemHrid: '/items/philosophers_necklace', enhancementLevel: 5, itemLocationHrid: '/item_locations/neck' },
            {
                itemHrid: '/items/philosophers_necklace',
                enhancementLevel: 12,
                itemLocationHrid: '/item_locations/inventory',
            },
            { itemHrid: '/items/chance_cape', enhancementLevel: 2, itemLocationHrid: '/item_locations/inventory' },
            {
                itemHrid: '/items/chance_cape_refined',
                enhancementLevel: 1,
                itemLocationHrid: '/item_locations/inventory',
            },
        ];

        const character = await constructMetzCharacterExport();

        expect(character.skilling.speedGear).toEqual(
            expect.arrayContaining([
                { itemHrid: '/items/philosophers_necklace', enhancementLevel: 12 },
                { itemHrid: '/items/chance_cape', enhancementLevel: 2 },
                { itemHrid: '/items/chance_cape_refined', enhancementLevel: 1 },
            ])
        );
        expect(character.skilling.speedGear).toHaveLength(3);
    });

    test('self skillExperience is built from characterSkills experience, combat skills only', async () => {
        mocks.characterData = baseCharacter({
            characterSkills: [
                { skillHrid: '/skills/attack', level: 50, experience: 123456 },
                { skillHrid: '/skills/defense', level: 40, experience: 54321 },
                { skillHrid: '/skills/enhancing', level: 42, experience: 999 },
            ],
        });

        const character = await constructMetzCharacterExport();

        expect(character.skillExperience).toEqual({ attack: 123456, defense: 54321 });
    });

    test("totalLevel is the game's own total level row, else the sum of a whole skill list", async () => {
        mocks.characterData = baseCharacter({
            characterSkills: [
                { skillHrid: '/skills/total_level', level: 1612 },
                { skillHrid: '/skills/attack', level: 120 },
            ],
        });
        expect((await constructMetzCharacterExport()).totalLevel).toBe(1612);

        const skills = Array.from({ length: 16 }, (_unused, index) => ({ skillHrid: `/skills/s${index}`, level: 100 }));
        mocks.characterData = baseCharacter({ characterSkills: skills });
        expect((await constructMetzCharacterExport()).totalLevel).toBe(1600);

        mocks.characterData = baseCharacter({ characterSkills: skills.slice(0, 3) });
        expect('totalLevel' in (await constructMetzCharacterExport())).toBe(false);
    });

    test('self export carries every talisman, the enhancing setup and the wider enhancing gear list', async () => {
        const talismans = [
            { id: 1, slotIndex: 1, modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] },
            { id: 2, slotIndex: 0, modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 2 }] },
        ];
        mocks.characterData = baseCharacter({
            characterSkills: [{ skillHrid: '/skills/enhancing', level: 130 }],
            characterTalismans: talismans,
            characterGuildBuffMap: {
                '/guild_buffs/tempo_skilling': { guildBuffHrid: '/guild_buffs/tempo_skilling', level: 12 },
                '/guild_buffs/tempo_combat': { guildBuffHrid: '/guild_buffs/tempo_combat', level: 20 },
            },
            communityBuffs: [
                { hrid: '/community_buff_types/enhancing_speed', level: 18 },
                { hrid: '/community_buff_types/experience', level: 20, expireTime: '2000-01-01T00:00:00Z' },
            ],
            actionTypeDrinkSlotsMap: {
                '/action_types/enhancing': [{ itemHrid: '/items/ultra_enhancing_tea' }, null, { itemHrid: '' }],
            },
        });
        mocks.inventory = [
            {
                itemHrid: '/items/master_enhancing_charm',
                enhancementLevel: 3,
                itemLocationHrid: '/item_locations/inventory',
            },
            { itemHrid: '/items/guzzling_pouch', enhancementLevel: 7, itemLocationHrid: '/item_locations/pouch' },
            {
                itemHrid: '/items/necklace_of_efficiency',
                enhancementLevel: 5,
                itemLocationHrid: '/item_locations/inventory',
            },
        ];
        mocks.itemDetailMap = {
            '/items/master_enhancing_charm': {
                equipmentDetail: { type: '/equipment_types/charm', noncombatStats: { enhancingExperience: 0.05 } },
            },
            '/items/guzzling_pouch': {
                equipmentDetail: { type: '/equipment_types/pouch', noncombatStats: { drinkConcentration: 0.1 } },
            },
            '/items/necklace_of_efficiency': {
                equipmentDetail: { type: '/equipment_types/neck', noncombatStats: { skillingEfficiency: 0.02 } },
            },
        };

        const character = await constructMetzCharacterExport();

        expect(character.testServer).toEqual({ loginTalismans: { characterTalismans: talismans } });
        expect(character.skilling.enhancing).toEqual({
            shrines: { tempo: 12, scholar: 0 },
            communityBuffs: { enhancingSpeed: 18, experience: 0 },
            drinks: ['/items/ultra_enhancing_tea'],
        });
        expect(character.skilling.speedGear).toEqual([
            { itemHrid: '/items/master_enhancing_charm', enhancementLevel: 3 },
            { itemHrid: '/items/guzzling_pouch', enhancementLevel: 7 },
        ]);
    });

    test('a character with no talismans and no enhancing data carries neither block', async () => {
        mocks.characterData = baseCharacter({ characterTalismans: [] });

        const character = await constructMetzCharacterExport();

        expect('testServer' in character).toBe(false);
        expect('skilling' in character).toBe(false);
    });

    test('party member talismans and skilling shrines are read from the shared profile', async () => {
        const slottedTalismans = [{ id: 9, slotIndex: 2, modifiers: [{ hrid: '/talisman_modifiers/echo', grade: 3 }] }];
        mocks.characterData = baseCharacter({
            partyInfo: { partySlotMap: { a: { characterID: 'party-1' } } },
            communityBuffs: [{ hrid: '/community_buff_types/experience', level: 20 }],
            actionTypeDrinkSlotsMap: { '/action_types/enhancing': [{ itemHrid: '/items/ultra_enhancing_tea' }] },
        });
        mocks.partySkills = [{ skillHrid: '/skills/total_level', level: 1500 }];
        mocks.partyProfileExtra = {
            slottedTalismans,
            guildBuffLevelMap: { '/guild_buffs/scholar_skilling': 9 },
        };

        const team = await constructMetzTeamExport();
        const teammate = team.find((p) => p.name === 'Teammate');

        expect(teammate.testServer).toEqual({ profileTalismans: { slottedTalismans } });
        expect(teammate.totalLevel).toBe(1500);
        expect(teammate.skilling.enhancing).toEqual({
            shrines: { tempo: 0, scholar: 9 },
            communityBuffs: { enhancingSpeed: 0, experience: 20 },
        });
    });

    test('skillExperience is omitted entirely when no combat skill carries an experience value', async () => {
        mocks.characterData = baseCharacter({
            characterSkills: [{ skillHrid: '/skills/enhancing', level: 42, experience: 999 }],
        });

        const character = await constructMetzCharacterExport();

        expect('skillExperience' in character).toBe(false);
    });

    test('party member hasMooPass/skillExperience/speedGear are read from the shared profile', async () => {
        mocks.characterData = baseCharacter({
            partyInfo: { partySlotMap: { a: { characterID: 'party-1' } } },
        });
        mocks.partySkills = [{ skillHrid: '/skills/attack', level: 60, experience: 55555 }];
        mocks.partyEquipment = [
            {
                itemLocationHrid: '/item_locations/enhancing_tool',
                itemHrid: '/items/celestial_enhancer',
                enhancementLevel: 7,
            },
        ];
        mocks.partySharableCharacter = { hasMooPass: true };
        mocks.partyWearableItemMap = {
            '/item_locations/neck': { itemHrid: '/items/philosophers_necklace', enhancementLevel: 13 },
        };
        mocks.itemDetailMap = { '/items/philosophers_necklace': SPEED_NECKLACE_ITEM };

        const team = await constructMetzTeamExport();
        const teammate = team.find((p) => p.name === 'Teammate');

        expect(teammate.hasMooPass).toBe(true);
        expect(teammate.skilling.enhancingTool).toEqual({ itemHrid: '/items/celestial_enhancer', enhancementLevel: 7 });
        expect(teammate.player.equipment).toEqual([]);
        expect(teammate.skillExperience).toEqual({ attack: 55555 });
        expect(teammate.skilling.speedGear).toEqual([
            { itemHrid: '/items/philosophers_necklace', enhancementLevel: 13 },
        ]);
    });
});

describe('applyLoadoutOverrideToMetzCharacter - skilling stays authoritative from live equipment', () => {
    test('leaves skilling untouched - combat loadouts never carry tools, so live-equipped tools stay authoritative', () => {
        const character = {
            player: { equipment: [] },
            skilling: {
                enhancingLevel: 42,
                alchemyLevel: 33,
                enhancingTool: { itemHrid: '/items/celestial_enhancer', enhancementLevel: 10 },
                alchemyTool: null,
                speedGear: [],
            },
        };

        const originalSkilling = structuredClone(character.skilling);
        const overridden = applyLoadoutOverrideToMetzCharacter(character, {
            equipment: [
                { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 2 },
            ],
            abilities: [],
            triggerMap: {},
            food: [],
            drinks: [],
        });

        expect(overridden.player.equipment).toEqual([
            { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 2 },
        ]);
        expect(overridden.skilling).toEqual(originalSkilling);
        expect(character.skilling).toEqual(originalSkilling);
    });

    test('still strips a stray tool entry out of the loadout equipment defensively, without touching skilling', () => {
        const character = {
            player: { equipment: [] },
            skilling: {
                enhancingTool: { itemHrid: '/items/celestial_enhancer', enhancementLevel: 10 },
                alchemyTool: null,
                speedGear: [],
            },
        };

        const originalSkilling = structuredClone(character.skilling);
        const overridden = applyLoadoutOverrideToMetzCharacter(character, {
            equipment: [
                {
                    itemLocationHrid: '/item_locations/alchemy_tool',
                    itemHrid: '/items/unexpected',
                    enhancementLevel: 3,
                },
            ],
            abilities: [],
            triggerMap: {},
            food: [],
            drinks: [],
        });

        expect(overridden.player.equipment).toEqual([]);
        expect(overridden.skilling).toEqual(originalSkilling);
        expect(character.skilling).toEqual(originalSkilling);
    });

    test('a character with no skilling to begin with stays without one', () => {
        const character = { player: { equipment: [] } };

        const overridden = applyLoadoutOverrideToMetzCharacter(character, {
            equipment: [
                { itemLocationHrid: '/item_locations/body', itemHrid: '/items/plate_body', enhancementLevel: 0 },
            ],
            abilities: [],
            triggerMap: {},
            food: [],
            drinks: [],
        });

        expect('skilling' in overridden).toBe(false);
    });
});
