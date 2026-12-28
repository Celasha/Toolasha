import { describe, expect, test } from 'vitest';
import { buildHouseBuffsForSkill, buildEquipmentBuffsForSkill } from './skilling-sim-helpers.js';

describe('buildHouseBuffsForSkill - room eligibility and level scaling', () => {
    const houseRoomDetailMap = {
        '/house_rooms/laboratory': {
            usableInActionTypeMap: { '/action_types/alchemy': true },
            actionBuffs: [
                { typeHrid: '/buff_types/efficiency', flatBoostLevelBonus: 0.015, ratioBoostLevelBonus: 0.025 },
            ],
            globalBuffs: [{ typeHrid: '/buff_types/rare_find', flatBoostLevelBonus: 0.002 }],
        },
    };
    const levels = { '/house_rooms/laboratory': 4 };
    const globalBuff = { typeHrid: '/buff_types/rare_find', flatBoost: 0.008, ratioBoost: 0 };
    test('an eligible action receives its level-scaled buffs followed by global buffs', () => {
        expect(buildHouseBuffsForSkill(levels, '/action_types/alchemy', houseRoomDetailMap)).toEqual([
            { typeHrid: '/buff_types/efficiency', flatBoost: 0.06, ratioBoost: 0.1 },
            globalBuff,
        ]);
    });
    test('other actions get only global buffs', () => {
        expect(buildHouseBuffsForSkill(levels, '/action_types/crafting', houseRoomDetailMap)).toEqual([globalBuff]);
    });

    test('a room with no usableInActionTypeMap at all contributes no actionBuffs for any skill', () => {
        const houseRoomDetailMap = {
            '/house_rooms/mystery_room': {
                usableInActionTypeMap: undefined,
                actionBuffs: [
                    {
                        uniqueHrid: '/buff_uniques/x',
                        typeHrid: '/buff_types/efficiency',
                        flatBoost: 0,
                        flatBoostLevelBonus: 1,
                        ratioBoost: 0,
                        ratioBoostLevelBonus: 0,
                    },
                ],
                globalBuffs: [],
            },
        };

        const buffs = buildHouseBuffsForSkill(
            { '/house_rooms/mystery_room': 4 },
            '/action_types/alchemy',
            houseRoomDetailMap
        );

        expect(buffs).toEqual([]);
    });
});

describe('buildEquipmentBuffsForSkill - equipment success chance stats (e.g. Enhancer tools)', () => {
    test('an Enhancer tool contributes an enhancing_success buff', () => {
        const itemDetailMap = {
            '/items/celestial_enhancer': {
                equipmentDetail: {
                    type: '/equipment_types/tool',
                    noncombatStats: { enhancingSuccess: 0.042 },
                },
            },
        };
        const equipment = { '/equipment_types/tool': { hrid: '/items/celestial_enhancer', enhancementLevel: 0 } };

        const buffs = buildEquipmentBuffsForSkill(equipment, '/action_types/enhancing', itemDetailMap);

        const successBuff = buffs.find((b) => b.typeHrid === '/buff_types/enhancing_success');
        expect(successBuff).toBeDefined();
        expect(successBuff.ratioBoost).toBeCloseTo(0.042);
    });

    test('a tool with no success stat contributes no success buff for an unrelated skill', () => {
        const itemDetailMap = {
            '/items/celestial_hatchet': {
                equipmentDetail: {
                    type: '/equipment_types/tool',
                    noncombatStats: { woodcuttingSpeed: 0.1 },
                },
            },
        };
        const equipment = { '/equipment_types/tool': { hrid: '/items/celestial_hatchet', enhancementLevel: 0 } };

        const buffs = buildEquipmentBuffsForSkill(equipment, '/action_types/woodcutting', itemDetailMap);

        expect(buffs.some((b) => b.typeHrid.endsWith('_success'))).toBe(false);
    });
});

describe('buildEquipmentBuffsForSkill challenge stats', () => {
    const itemDetailMap = {
        '/items/explorers_hat': {
            equipmentDetail: {
                type: '/equipment_types/head',
                noncombatStats: { milkingChallengeSuccess: 0.06, skillingChallengeDoubleProgress: 0.02 },
            },
        },
    };

    test('counts Challenge Success and Challenge Double Progress from gear', () => {
        const buffs = buildEquipmentBuffsForSkill(
            { '/equipment_types/head': { hrid: '/items/explorers_hat', enhancementLevel: 0 } },
            '/action_types/milking',
            itemDetailMap
        );

        expect(buffs).toEqual(
            expect.arrayContaining([
                { typeHrid: '/buff_types/milking_success', flatBoost: 0, ratioBoost: 0.06 },
                { typeHrid: '/buff_types/labyrinth_double_progress', flatBoost: 0.02, ratioBoost: 0 },
            ])
        );
    });
});
