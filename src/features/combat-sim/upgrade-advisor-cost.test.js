import { describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    resolveItemPrice: vi.fn(),
    calculateEnhancement: vi.fn(),
}));

vi.mock('../../utils/profit-helpers.js', () => ({
    resolveItemPrice: (...args) => mocks.resolveItemPrice(...args),
}));

vi.mock('../../utils/market-data.js', () => ({
    getItemPrices: vi.fn(() => null),
}));

vi.mock('../../utils/ability-cost-calculator.js', () => ({
    calculateAbilityLevelUpCost: vi.fn(() => ({ cost: 0, isOutlier: false })),
}));
vi.mock('../../utils/enhancement-calculator.js', () => ({ calculateEnhancement: mocks.calculateEnhancement }));
vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: () => ({ enhancingLevel: 100 }) }));
vi.mock('../enhancement/tooltip-enhancement.js', () => ({ getCheapestProtectionPrice: () => ({ price: 5 }) }));

import { calculateUpgradeCost } from './upgrade-advisor.js';

describe('calculateUpgradeCost - missing-price propagation (CSIM-AUD-013)', () => {
    test('a tier upgrade with a fully resolved buy/sell price is not marked incomplete', () => {
        mocks.resolveItemPrice.mockImplementation((hrid, { side }) =>
            side === 'buy' ? { price: 1000, missing: false } : { price: 500, missing: false }
        );

        const result = calculateUpgradeCost(
            {
                type: 'tier',
                upgradeHrid: '/items/sword2',
                currentHrid: '/items/sword1',
                upgradeLevel: 0,
                currentLevel: 0,
            },
            {}
        );

        expect(result.cost).toBeCloseTo(500);
        expect(result.costIsIncomplete).toBe(false);
        expect(mocks.resolveItemPrice).toHaveBeenCalledWith('/items/sword2', { side: 'buy', enhancementLevel: 0 });
        expect(mocks.resolveItemPrice).toHaveBeenCalledWith('/items/sword1', { side: 'sell', enhancementLevel: 0 });
    });

    test('an unresolvable buy price marks the candidate incomplete instead of a silent exact-looking cost', () => {
        mocks.resolveItemPrice.mockImplementation((hrid, { side }) =>
            side === 'buy' ? { price: 0, missing: true } : { price: 500, missing: false }
        );

        const result = calculateUpgradeCost(
            {
                type: 'tier',
                upgradeHrid: '/items/unpriced',
                currentHrid: '/items/sword1',
                upgradeLevel: 0,
                currentLevel: 0,
            },
            {}
        );

        expect(result.costIsIncomplete).toBe(true);
    });

    test('a cross_slot candidate with one unresolvable added-slot item is marked incomplete', () => {
        mocks.resolveItemPrice.mockImplementation((hrid) =>
            hrid === '/items/unpriced' ? { price: 0, missing: true } : { price: 100, missing: false }
        );

        const result = calculateUpgradeCost(
            {
                type: 'cross_slot',
                currentHrid: '/items/greatsword',
                currentLevel: 0,
                addedSlots: {
                    '/equipment_types/main_hand': { hrid: '/items/unpriced', enhancementLevel: 0 },
                    '/equipment_types/off_hand': { hrid: '/items/buckler', enhancementLevel: 0 },
                },
            },
            {}
        );

        expect(result.costIsIncomplete).toBe(true);
    });

    test('a cross_slot candidate where every price resolves is not marked incomplete', () => {
        mocks.resolveItemPrice.mockClear().mockImplementation((hrid) => ({
            price: { '/items/dagger': 100, '/items/shield': 60, '/items/greatsword': 70 }[hrid],
            missing: false,
        }));

        const result = calculateUpgradeCost(
            {
                type: 'cross_slot',
                currentHrid: '/items/greatsword',
                currentLevel: 1,
                addedSlots: {
                    '/equipment_types/main_hand': { hrid: '/items/dagger', enhancementLevel: 2 },
                    '/equipment_types/off_hand': { hrid: '/items/shield', enhancementLevel: 3 },
                },
            },
            {}
        );
        expect(result.cost).toBe(90);
        expect(result.costIsIncomplete).toBe(false);
        expect(mocks.resolveItemPrice.mock.calls).toEqual([
            ['/items/dagger', { side: 'buy', enhancementLevel: 2 }],
            ['/items/shield', { side: 'buy', enhancementLevel: 3 }],
            ['/items/greatsword', { side: 'sell', enhancementLevel: 1 }],
        ]);
    });

    test('a house candidate with an unresolvable material price is marked incomplete', () => {
        mocks.resolveItemPrice.mockImplementation((hrid) =>
            hrid === '/items/unpriced_material' ? { price: 0, missing: true } : { price: 10, missing: false }
        );

        const gameData = {
            houseRoomDetailMap: {
                '/house_rooms/armory': {
                    upgradeCostsMap: {
                        5: [
                            { itemHrid: '/items/coin', count: 1000 },
                            { itemHrid: '/items/unpriced_material', count: 5 },
                        ],
                    },
                },
            },
        };

        const result = calculateUpgradeCost(
            { type: 'house', currentHrid: '/house_rooms/armory', upgradeLevel: 5 },
            gameData
        );

        expect(result.costIsIncomplete).toBe(true);
    });

    test('ability_level and ability_swap candidates are never marked incomplete (book cost has its own zero-fallback contract)', () => {
        const levelResult = calculateUpgradeCost(
            { type: 'ability_level', currentHrid: '/abilities/x', currentLevel: 5, currentXp: 100, upgradeLevel: 10 },
            {}
        );
        const swapResult = calculateUpgradeCost(
            { type: 'ability_swap', upgradeHrid: '/abilities/y', upgradeLevel: 1 },
            {}
        );

        expect(levelResult).toMatchObject({ cost: 0, costIsIncomplete: false });
        expect(swapResult).toMatchObject({ cost: 0, costIsIncomplete: false });
    });

    test('an enhancement upgrade is priced as buy-target minus sell-current through resolveItemPrice', () => {
        mocks.resolveItemPrice.mockImplementation((hrid, { side, enhancementLevel }) =>
            side === 'buy' && enhancementLevel === 5
                ? { price: 17_700_000, missing: false }
                : { price: 7_950_000, missing: false }
        );

        const result = calculateUpgradeCost(
            {
                type: 'enhancement',
                currentHrid: '/items/x',
                currentLevel: 1,
                upgradeLevel: 5,
                slot: '/equipment_types/ring',
            },
            { itemDetailMap: {} }
        );

        expect(result.cost).toBe(9_750_000);
        expect(mocks.resolveItemPrice).toHaveBeenCalledWith('/items/x', { side: 'buy', enhancementLevel: 5 });
        expect(mocks.resolveItemPrice).toHaveBeenCalledWith('/items/x', { side: 'sell', enhancementLevel: 1 });
    });

    test('incremental cost compares optimal endpoint strategies and skips intermediate solves', () => {
        mocks.resolveItemPrice.mockReturnValue({ price: 0, missing: true });
        mocks.calculateEnhancement.mockImplementation(({ targetLevel, protectFrom }) => ({
            attempts: targetLevel ** 2 - protectFrom,
            protectionCount: protectFrom > 0 ? 1 : 0,
        }));
        const result = calculateUpgradeCost(
            { type: 'enhancement', currentHrid: '/items/x', currentLevel: 2, upgradeLevel: 4 },
            { itemDetailMap: { '/items/x': { enhancementCosts: [{ itemHrid: '/items/coin', count: 2 }] } } }
        );
        expect(result.cost).toBe(21);
        expect(mocks.calculateEnhancement.mock.calls.map(([job]) => [job.targetLevel, job.protectFrom])).toEqual([
            [2, 0],
            [2, 2],
            [4, 0],
            [4, 2],
            [4, 3],
            [4, 4],
        ]);
    });

    test('an enhancement upgrade with an unpriced level and no estimate costs nothing rather than a made-up price', () => {
        mocks.resolveItemPrice.mockReturnValue({ price: 0, missing: true });

        const result = calculateUpgradeCost(
            {
                type: 'enhancement',
                currentHrid: '/items/x',
                currentLevel: 1,
                upgradeLevel: 5,
                slot: '/equipment_types/ring',
            },
            { itemDetailMap: {} }
        );

        expect(result.cost).toBe(0);
    });
});
