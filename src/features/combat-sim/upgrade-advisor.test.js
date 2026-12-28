/* @vitest-environment jsdom */

import { describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import * as runner from './combat-sim-runner.js';
import labyrinthClearRate from '../combat/labyrinth-clear-rate.js';
import {
    runLabyrinthUpgradeAnalysis,
    runSkillingUpgradeAnalysis,
    generateCandidates,
    computeGoldPerImprovement,
    applyCandidateToDTO,
    computeOtherWisdomMultiplier,
} from './upgrade-advisor.js';

describe('generateCandidates - house mode tags isCombatRelevant from the room-level usableInActionTypeMap', () => {
    const gameData = {
        houseRoomDetailMap: {
            '/house_rooms/armory': {
                name: 'Armory',
                usableInActionTypeMap: { '/action_types/combat': true },
            },
            '/house_rooms/observatory': {
                name: 'Observatory',
                usableInActionTypeMap: { '/action_types/enhancing': true },
            },
        },
    };
    const playerDTO = { houseRooms: {} };

    test('a combat room (Armory) is tagged isCombatRelevant: true', () => {
        const candidates = generateCandidates(playerDTO, gameData, 'house');
        const armory = candidates.find((c) => c.currentHrid === '/house_rooms/armory');
        expect(armory.isCombatRelevant).toBe(true);
    });

    test('a skilling-only room (Observatory) is tagged isCombatRelevant: false', () => {
        const candidates = generateCandidates(playerDTO, gameData, 'house');
        const observatory = candidates.find((c) => c.currentHrid === '/house_rooms/observatory');
        expect(observatory.isCombatRelevant).toBe(false);
    });
});

describe('computeGoldPerImprovement - non-combat house rooms never rank on DPS/EPH/DPH noise', () => {
    const deltas = { dps: 2.8, xp: 2.5, profit: 3.1, encounters: 2.3, deaths: -12.1 };

    test('a combat-relevant candidate (default) computes real gold-per values for every metric', () => {
        const goldPer = computeGoldPerImprovement(1_000_000, deltas);
        expect(goldPer).toEqual({
            dps: expect.closeTo(1e6 / 28),
            xp: expect.closeTo(1e6 / 25),
            profit: expect.closeTo(1e6 / 31),
            encounters: expect.closeTo(1e6 / 23),
            deaths: expect.closeTo(1e6 / 121),
        });
        expect(computeGoldPerImprovement(100, { dps: 0, xp: -1, profit: 0, encounters: -2, deaths: 3 })).toEqual({
            dps: Infinity,
            xp: Infinity,
            profit: Infinity,
            encounters: Infinity,
            deaths: Infinity,
        });
    });

    test('a non-combat-relevant candidate forces dps/encounters/deaths to Infinity ("no effect"), leaving xp/profit real', () => {
        const goldPer = computeGoldPerImprovement(1_000_000, deltas, false);
        expect(goldPer.dps).toBe(Infinity);
        expect(goldPer.encounters).toBe(Infinity);
        expect(goldPer.deaths).toBe(Infinity);
        expect(goldPer.xp).toBeCloseTo(1e6 / 25);
        expect(goldPer.profit).toBeCloseTo(1e6 / 31);
    });
});

describe('applyCandidateToDTO - one canonical candidate-application helper (CSIM-AUD-015/016)', () => {
    function baseDto() {
        return {
            abilities: [
                { hrid: '/abilities/smash', level: 5, triggers: [{ dependencyHrid: '/x', conditionHrid: '/y' }] },
                null,
                null,
                null,
                null,
            ],
            houseRooms: {},
            equipment: {
                '/equipment_types/two_hand': { hrid: '/items/greatsword', enhancementLevel: 5 },
                '/equipment_types/main_hand': null,
                '/equipment_types/off_hand': null,
            },
        };
    }

    test('a same-ability level-up candidate preserves the real current trigger array', () => {
        const dto = baseDto();
        dto.abilities[1] = { hrid: '/abilities/other', level: 7, triggers: [] };
        const expected = structuredClone(dto);
        expected.abilities[0].level = 10;

        applyCandidateToDTO(dto, {
            slot: 'ability_0',
            type: 'ability_level',
            upgradeHrid: '/abilities/smash',
            upgradeLevel: 10,
        });

        expect(dto).toEqual(expected);
    });

    test('an ability swap (different ability) legitimately starts with null triggers', () => {
        const dto = baseDto();

        applyCandidateToDTO(dto, {
            slot: 'ability_0',
            type: 'ability_swap',
            upgradeHrid: '/abilities/fireball',
            upgradeLevel: 1,
        });

        expect(dto.abilities[0].hrid).toBe('/abilities/fireball');
        expect(dto.abilities[0].triggers).toBeNull();
    });

    test('a house room candidate writes the new level', () => {
        const dto = baseDto();
        applyCandidateToDTO(dto, { slot: 'house_armory', currentHrid: '/house_rooms/armory', upgradeLevel: 5 });
        expect(dto.houseRooms['/house_rooms/armory']).toBe(5);
    });

    test('a plain equipment candidate writes only the target slot', () => {
        const dto = baseDto();
        dto.equipment['/equipment_types/head'] = { hrid: '/items/hat', enhancementLevel: 7 };
        const expected = structuredClone(dto);
        expected.equipment['/equipment_types/two_hand'] = { hrid: '/items/legendary_sword', enhancementLevel: 10 };
        applyCandidateToDTO(dto, {
            slot: '/equipment_types/two_hand',
            type: 'equipment',
            upgradeHrid: '/items/legendary_sword',
            upgradeLevel: 10,
        });
        expect(dto).toEqual(expected);
    });

    test('a cross_slot candidate (two_hand -> main_hand + off_hand) clears and adds every slot exactly', () => {
        const dto = baseDto();
        applyCandidateToDTO(dto, {
            slot: '/equipment_types/two_hand',
            type: 'cross_slot',
            clearedSlots: ['/equipment_types/two_hand'],
            addedSlots: {
                '/equipment_types/main_hand': { hrid: '/items/dagger', enhancementLevel: 0 },
                '/equipment_types/off_hand': { hrid: '/items/buckler', enhancementLevel: 0 },
            },
        });

        expect(dto.equipment['/equipment_types/two_hand']).toBeNull();
        expect(dto.equipment['/equipment_types/main_hand']).toEqual({ hrid: '/items/dagger', enhancementLevel: 0 });
        expect(dto.equipment['/equipment_types/off_hand']).toEqual({ hrid: '/items/buckler', enhancementLevel: 0 });
    });

    test('a cross_slot candidate (main_hand+off_hand -> two_hand) clears both single slots and adds the two-hand slot', () => {
        const dto = baseDto();
        dto.equipment['/equipment_types/two_hand'] = null;
        dto.equipment['/equipment_types/main_hand'] = { hrid: '/items/dagger', enhancementLevel: 0 };
        dto.equipment['/equipment_types/off_hand'] = { hrid: '/items/buckler', enhancementLevel: 0 };

        applyCandidateToDTO(dto, {
            slot: '/equipment_types/main_hand',
            type: 'cross_slot',
            clearedSlots: ['/equipment_types/main_hand', '/equipment_types/off_hand'],
            addedSlots: {
                '/equipment_types/two_hand': { hrid: '/items/greatsword', enhancementLevel: 10 },
            },
        });

        expect(dto.equipment['/equipment_types/main_hand']).toBeNull();
        expect(dto.equipment['/equipment_types/off_hand']).toBeNull();
        expect(dto.equipment['/equipment_types/two_hand']).toEqual({
            hrid: '/items/greatsword',
            enhancementLevel: 10,
        });
    });
});

describe('generateCandidates - ability_swap mode prunes provably-wasted candidates', () => {
    const gameData = {
        itemDetailMap: {
            '/items/fire_staff': {
                equipmentDetail: { combatStats: { magicDamage: 1 } },
            },
            '/items/sword': {
                equipmentDetail: { combatStats: { slashDamage: 1 } },
            },
        },
        abilityDetailMap: {
            '/abilities/smash': {
                name: 'Smash',
                isSpecialAbility: false,
                cooldownDuration: 5_000_000_000,
                abilityEffects: [{ combatStyleHrid: '/combat_styles/magic' }],
            },
            '/abilities/ice': {
                name: 'Ice',
                isSpecialAbility: false,
                cooldownDuration: 5e9,
                abilityEffects: [{ combatStyleHrid: '/combat_styles/magic' }],
            },
            '/abilities/fireball': {
                name: 'Fireball',
                isSpecialAbility: false,
                cooldownDuration: 0,
                abilityEffects: [{ combatStyleHrid: '/combat_styles/magic' }],
            },
            '/abilities/water_strike': {
                name: 'Water Strike',
                isSpecialAbility: false,
                cooldownDuration: 0,
                abilityEffects: [{ combatStyleHrid: '/combat_styles/magic' }],
            },
            '/abilities/provoke': {
                name: 'Provoke',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/taunt': {
                name: 'Taunt',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/revive': {
                name: 'Revive',
                isSpecialAbility: false,
                cooldownDuration: 300_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/promote': {
                name: 'Promote',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/spike_shell': {
                name: 'Spike Shell',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/retribution': {
                name: 'Retribution',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/invincible': {
                name: 'Invincible',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/toughness': {
                name: 'Toughness',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
            '/abilities/elusiveness': {
                name: 'Elusiveness',
                isSpecialAbility: false,
                cooldownDuration: 60_000_000_000,
                abilityEffects: [{ effectType: '/ability_effect_types/buff', buffs: [] }],
            },
        },
    };

    function basePlayerDTO(abilities) {
        return {
            equipment: { '/equipment_types/main_hand': { hrid: '/items/fire_staff' } },
            abilities,
        };
    }

    function meleePlayerDTO(abilities) {
        return {
            equipment: { '/equipment_types/main_hand': { hrid: '/items/sword' } },
            abilities,
        };
    }

    test('solo (playerCount=1) never suggests swapping into Provoke/Taunt/Revive', () => {
        const dto = basePlayerDTO([null, { hrid: '/abilities/smash', level: 10 }, null, null, null]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 1);
        const suggestedHrids = candidates.map((c) => c.upgradeHrid);
        expect(suggestedHrids).toContain('/abilities/fireball');
        expect(suggestedHrids).not.toContain('/abilities/provoke');
        expect(suggestedHrids).not.toContain('/abilities/taunt');
        expect(suggestedHrids).not.toContain('/abilities/revive');
    });

    test('a party of 2+ can still be suggested Provoke/Taunt/Revive', () => {
        const dto = basePlayerDTO([null, { hrid: '/abilities/smash', level: 10 }, null, null, null]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 2);
        const suggestedHrids = candidates.map((c) => c.upgradeHrid);
        expect(suggestedHrids).toContain('/abilities/provoke');
        expect(suggestedHrids).toContain('/abilities/taunt');
        expect(suggestedHrids).toContain('/abilities/revive');
    });

    test('never suggests a swap that would create a second zero-cooldown ability', () => {
        // Slot 2 already has water_strike (cooldownDuration: 0); swapping slot 1 (smash) into
        // fireball (also cooldownDuration: 0) would create a dead-weight second 0-CD ability.
        const dto = basePlayerDTO([
            null,
            { hrid: '/abilities/smash', level: 10 },
            { hrid: '/abilities/water_strike', level: 10 },
            null,
            null,
        ]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 1);
        const slot1Suggestions = candidates.filter((c) => c.slot === 'ability_1').map((c) => c.upgradeHrid);
        expect(slot1Suggestions).toContain('/abilities/ice');
        expect(slot1Suggestions).not.toContain('/abilities/fireball');
    });

    test('swapping a zero-cooldown ability for another zero-cooldown one is still allowed when it is the only 0-CD slot', () => {
        // Slot 1 itself holds the only zero-CD ability (water_strike); replacing it with
        // fireball is a like-for-like swap, not an addition of a second 0-CD ability.
        const dto = basePlayerDTO([
            null,
            { hrid: '/abilities/water_strike', level: 10 },
            { hrid: '/abilities/smash', level: 10 },
            null,
            null,
        ]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 1);
        const slot1Suggestions = candidates.filter((c) => c.slot === 'ability_1').map((c) => c.upgradeHrid);
        expect(slot1Suggestions).toContain('/abilities/fireball');
    });

    test('a magic weapon never suggests swapping into the tank-only defensive abilities', () => {
        const dto = basePlayerDTO([null, { hrid: '/abilities/smash', level: 10 }, null, null, null]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 1);
        const suggestedHrids = candidates.map((c) => c.upgradeHrid);
        expect(suggestedHrids).toContain('/abilities/fireball');
        expect(suggestedHrids).not.toContain('/abilities/spike_shell');
        expect(suggestedHrids).not.toContain('/abilities/retribution');
        expect(suggestedHrids).not.toContain('/abilities/invincible');
        expect(suggestedHrids).not.toContain('/abilities/toughness');
        expect(suggestedHrids).not.toContain('/abilities/elusiveness');
    });

    test('a melee weapon can still be suggested the tank-only defensive abilities', () => {
        const dto = meleePlayerDTO([null, { hrid: '/abilities/smash', level: 10 }, null, null, null]);
        const candidates = generateCandidates(dto, gameData, 'ability_swap', 0, 'increment', false, 1);
        const suggestedHrids = candidates.map((c) => c.upgradeHrid);
        expect(suggestedHrids).toContain('/abilities/spike_shell');
        expect(suggestedHrids).toContain('/abilities/retribution');
        expect(suggestedHrids).toContain('/abilities/invincible');
        expect(suggestedHrids).toContain('/abilities/toughness');
        expect(suggestedHrids).toContain('/abilities/elusiveness');
    });
});

describe('computeOtherWisdomMultiplier - marginal Wisdom base excludes only Lab Experience (CSIM-AUD-018)', () => {
    function minimalPlayerDTO(overrides = {}) {
        return {
            staminaLevel: 1,
            intelligenceLevel: 1,
            attackLevel: 1,
            meleeLevel: 1,
            defenseLevel: 1,
            rangedLevel: 1,
            magicLevel: 1,
            hrid: 'player1',
            debuffOnLevelGap: 0,
            equipment: {},
            food: [],
            drinks: [],
            abilities: [],
            houseRooms: {},
            shrineLevels: {},
            hasMooPass: false,
            ...overrides,
        };
    }

    const gameData = { houseRoomDetailMap: {}, guildBuffDetailMap: {} };

    test('a player with no other Wisdom sources has a zero base multiplier', () => {
        const multiplier = computeOtherWisdomMultiplier(minimalPlayerDTO(), gameData, {});
        expect(multiplier).toBeCloseTo(0);
    });

    test('MooPass contributes its +5% Wisdom to the base multiplier', () => {
        const multiplier = computeOtherWisdomMultiplier(minimalPlayerDTO({ hasMooPass: true }), gameData, {});
        expect(multiplier).toBeCloseTo(0.05);
    });

    test('Community EXP contributes to the base multiplier alongside MooPass', () => {
        const withBoth = computeOtherWisdomMultiplier(minimalPlayerDTO({ hasMooPass: true }), gameData, {
            comExp: 5,
        });
        expect(withBoth).toBeCloseTo(0.27, 9);
    });

    test('Lab Experience 5 to 6 measures marginal gain on top of other Wisdom', async () => {
        const previous = dataManager.characterData;
        try {
            dataManager.characterData = { characterInfo: { labyrinthExperienceLevel: 5 } };
            vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
                ...gameData,
                actionDetailMap: {},
                itemDetailMap: {},
            });
            vi.spyOn(runner, 'runLabyrinthSimulation').mockResolvedValue({ encounters: 1, labyAttemptCount: 2 });
            const experienceGain = async (comExp) => {
                const { results } = await runLabyrinthUpgradeAnalysis({
                    playerDTOs: [minimalPlayerDTO()],
                    playerIndex: 0,
                    communityBuffs: { comExp },
                    upgradeMode: 'house',
                });
                return results.find((row) => row.metricType === 'experience').xpDeltaPct;
            };
            expect(await experienceGain(0)).toBeCloseTo(0.95238, 5);
            expect(await experienceGain(21)).toBeCloseTo(0.74074, 5);
        } finally {
            dataManager.characterData = previous;
            vi.restoreAllMocks();
        }
    });

    test('a missing token map starts at zero and each suggestion edits only its own skill inputs', () => {
        const editorDTO = minimalPlayerDTO();
        const original = structuredClone(editorDTO);
        try {
            vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({ ...gameData, itemDetailMap: {} });
            const metrics = vi.spyOn(labyrinthClearRate, 'getSkillingMetricsFromOverrides').mockReturnValue({});
            vi.spyOn(labyrinthClearRate, 'computeSkillingClearWithParams').mockReturnValue({ clearChance: 0.5 });
            const { results } = runSkillingUpgradeAnalysis({
                editorDTO,
                roomLevel: 20,
                crateHrids: [],
                targetSkill: '/skills/woodcutting',
            });
            expect(results).toHaveLength(4);
            expect(metrics.mock.calls.map(([skill]) => skill)).toEqual(Array(5).fill('woodcutting'));
            expect(editorDTO).toEqual(original);
        } finally {
            vi.restoreAllMocks();
        }
    });
});
