import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ keyPrice: vi.fn(), sell: vi.fn() }));
vi.mock('../../utils/dungeon-key-cost.js', () => ({ getKeyPriceInfo: mocks.keyPrice }));
vi.mock('../market/expected-value-calculator.js', () => ({ default: { resolveSellSideValue: mocks.sell } }));
vi.mock('../../core/data-manager.js', () => ({ default: { getItemDetails: () => ({ name: 'Chest' }) } }));
vi.mock('../../utils/game-i18n.js', () => ({ getItemName: (_, name) => name }));

import { planDungeonRuns, communityDropQuantity } from './dungeon-run-planner.js';

describe('communityDropQuantity', () => {
    const detail = { buff: { flatBoost: 0.2, flatBoostLevelBonus: 0.005 } };

    test('is the flat boost plus the level bonus for each level after the first', () => {
        expect(communityDropQuantity(detail, 1)).toBeCloseTo(0.2, 5);
        expect(communityDropQuantity(detail, 20)).toBeCloseTo(0.295, 5);
    });

    test('is nothing when the buff is not active or unknown', () => {
        expect(communityDropQuantity(detail, 0)).toBe(0);
        expect(communityDropQuantity(undefined, 5)).toBe(0);
    });
});

describe('planDungeonRuns', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.sell.mockReturnValue({ value: 500, needsTax: false });
        mocks.keyPrice.mockImplementation((hrid) => ({
            price: hrid === '/items/chimerical_entry_key' ? 10 : 40,
            isOutlier: false,
        }));
    });

    const plan = (overrides = {}) =>
        planDungeonRuns({
            gameData: {
                actionDetailMap: {
                    '/actions/combat/chimerical_den': {
                        combatZoneInfo: {
                            dungeonInfo: {
                                rewardDropTable: [
                                    {
                                        itemHrid: '/items/chimerical_chest',
                                        dropRate: 0.9,
                                        dropRatePerDifficultyTier: 0.1,
                                        minCount: 1,
                                        maxCount: 1,
                                    },
                                ],
                            },
                        },
                    },
                },
            },
            dungeonHrid: '/actions/combat/chimerical_den',
            tier: 1,
            players: 5,
            minutesPerRun: 30,
            dropQuantity: 0.295,
            ...overrides,
        });

    test('48 runs per day apply party share, tier rate and the player drop quantity bonus', () => {
        const result = plan();
        expect(result.runsPerDay).toBe(48);
        expect(result.drops[0].countPerDay).toBeCloseTo(48 * 1.295);
    });

    test('per day figures are the simulator per hour figures times 24, and net takes off keys and consumables', () => {
        const result = plan({ consumablesPerDay: 5000, dropQuantity: 0 });

        expect(result.chestValuePerDay).toBe(24000);
        expect(result.keyCostPerDay).toBe(2400);
        expect(result.netPerDay).toBe(24000 - 2400 - 5000);
        expect(result.keysPerDay).toBe(96);
        expect(result.keys.map((key) => key.totalCost)).toEqual([1920, 480]);
        expect(result.drops[0]).toMatchObject({ name: 'Chest', countPerDay: 48, valuePerDay: 24000 });
    });

    test('each key is priced once for both the bill and the itemized list', () => {
        plan();
        expect(mocks.keyPrice.mock.calls).toEqual([['/items/chimerical_entry_key'], ['/items/chimerical_chest_key']]);
        expect(mocks.sell).toHaveBeenCalledExactlyOnceWith('/items/chimerical_chest');
    });

    test('a party size below 1 counts as solo, and a bad run length gives no plan', () => {
        expect(plan({ players: 0 }).drops[0].countPerDay).toBeCloseTo(48 * 5 * 1.295);
        expect(plan({ minutesPerRun: 0 })).toBeNull();
        expect(plan({ minutesPerRun: NaN })).toBeNull();
    });

    test('passes along that some prices were missing', () => {
        mocks.sell.mockReturnValue(null);

        expect(plan().hasMissingPrices).toBe(true);
    });
});
