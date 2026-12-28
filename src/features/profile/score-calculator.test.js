import { beforeEach, describe, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({}));

vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: vi.fn(() => mocks.enhancingParams) }));
vi.mock('./score/house-score.js', () => ({ calculateHouseScore: vi.fn(() => mocks.house) }));
vi.mock('./score/ability-score.js', () => ({ calculateAbilityScore: vi.fn(() => mocks.ability) }));
vi.mock('./score/shrine-score.js', () => ({ calculateShrineScore: vi.fn(() => mocks.shrine) }));
vi.mock('./score/equipment-score.js', () => ({ calculateEquipmentScore: vi.fn(() => mocks.equipment) }));

import { calculateCombatScore } from './score-calculator.js';

beforeEach(() => {
    const category = () => ({ score: 0, complete: true, hasOutlierPrice: false, unpricedCount: 0, breakdown: [] });
    const domains = () => ({ combat: category(), skiller: category() });
    mocks.enhancingParams = { enhancingLevel: 50 };
    mocks.house = domains();
    mocks.ability = category();
    mocks.shrine = domains();
    mocks.equipment = { ...domains(), hasEquipmentData: true };
});

describe('calculateCombatScore - composition and backward-compatible shape', () => {
    test('total/house/ability/equipment/skillerTotal/skillerEquipment stay plain numbers (character-card-button.js compatibility)', async () => {
        mocks.house.combat.score = 10;
        mocks.ability.score = 5;
        mocks.equipment.combat.score = 7;
        mocks.shrine.combat.score = 3;
        mocks.house.skiller.score = 1;
        mocks.equipment.skiller.score = 2;
        mocks.shrine.skiller.score = 3;

        const result = await calculateCombatScore({ profile: {} });

        expect(result).toMatchObject({
            total: 25,
            house: 10,
            ability: 5,
            equipment: 7,
            shrine: 3,
            skillerTotal: 6,
            skillerEquipment: 2,
            skillerHouse: 1,
            skillerShrine: 3,
        });
    });

    test('no Combat + Skiller grand total exists anywhere on the result (PB-05)', async () => {
        const result = await calculateCombatScore({ profile: {} });
        expect(result.grandTotal).toBeUndefined();
        expect(result.combinedTotal).toBeUndefined();
    });

    test('Skiller side has no Ability component (equipped abilities are Combat-only)', async () => {
        mocks.ability.score = 7;
        const result = await calculateCombatScore({ profile: {} });
        expect(result.skillerTotal).toBe(0);
        expect(result.skillerBreakdown.abilities).toBeUndefined();
    });
});

describe('calculateCombatScore - F-13: partial top-level propagation', () => {
    test('930.0+ when Equipment has one unpriced item, even though Houses/Abilities/Shrines are complete', async () => {
        mocks.house.combat = { score: 100, complete: true, unpricedCount: 0, breakdown: [] };
        mocks.ability = { score: 50, complete: true, unpricedCount: 0, breakdown: [] };
        mocks.equipment.combat = { score: 700, complete: false, unpricedCount: 1, breakdown: [] };
        mocks.shrine.combat = { score: 80, complete: true, unpricedCount: 0, breakdown: [] };

        const result = await calculateCombatScore({ profile: {} });

        expect(result.total).toBeCloseTo(930);
        expect(result.complete).toBe(false); // renderer appends "+" when complete is false
    });
});

describe('calculateCombatScore - F-07: viewer-relative (different getEnhancingParams -> different score)', () => {
    test('equipment score reflects whatever calculateEquipmentScore computed for the calling viewer', async () => {
        const { calculateEquipmentScore } = await import('./score/equipment-score.js');
        calculateEquipmentScore.mockClear();
        const profile = { profile: {} };
        const first = mocks.enhancingParams;
        mocks.equipment.combat.score = 500;
        const viewerA = await calculateCombatScore(profile);
        const second = { enhancingLevel: 90 };
        mocks.enhancingParams = second;
        mocks.equipment.combat.score = 700;
        const viewerB = await calculateCombatScore(profile);
        expect(calculateEquipmentScore.mock.calls).toEqual([
            [profile, first],
            [profile, second],
        ]);
        expect([viewerA.equipment, viewerB.equipment]).toEqual([500, 700]);
    });
});

describe('calculateCombatScore - error handling never throws to the caller', () => {
    test('a calculator throwing still returns a safe, fully-typed zeroed result', async () => {
        const success = await calculateCombatScore({ profile: {} });
        const { calculateHouseScore } = await import('./score/house-score.js');
        const fail = () => {
            throw new Error('boom');
        };
        calculateHouseScore.mockImplementationOnce(fail).mockImplementationOnce(fail);
        const result = await calculateCombatScore({ profile: {} });
        const retry = await calculateCombatScore({ profile: {} });
        expect(Object.keys(result).sort()).toEqual(Object.keys(success).sort());
        for (const [key, value] of Object.entries(success)) {
            if (typeof value === 'number') expect(result[key]).toBe(0);
            else if (typeof value === 'boolean') expect(result[key]).toBe(false);
            else {
                expect(result[key]).toEqual(value);
                for (const domain of Object.keys(value)) expect(result[key][domain]).not.toBe(retry[key][domain]);
            }
        }
    });
});
