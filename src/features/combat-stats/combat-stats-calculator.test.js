import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../api/marketplace.js', () => ({
    default: {
        getPrice: vi.fn(() => ({ ask: 500, bid: 400 })),
        on: vi.fn(),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn(() => ({ name: 'Test Item' })),
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSettingValue: vi.fn(() => 'ask'),
    },
}));

vi.mock('../market/expected-value-calculator.js', () => ({
    default: {
        isInitialized: false,
        getCachedValue: vi.fn(() => null),
        calculateSingleContainer: vi.fn(() => null),
        getContainerTax: vi.fn(() => 0),
        calculateExpectedValue: vi.fn(() => null),
        resolveSellSideValue: vi.fn(() => null),
    },
}));

vi.mock('../../utils/market-data.js', () => ({
    getPricingMode: vi.fn(() => 'ask'),
    getItemPriceOutlierInfo: vi.fn(() => ({ value: 500, isOutlier: false })),
    getItemPrices: vi.fn(() => ({ ask: 500, bid: 400, average: 450, askOutlier: false, bidOutlier: false })),
}));
vi.mock('../crafting-plan/crafting-plan-calculator.js', () => ({ computeBestCraftingPlan: vi.fn() }));

import {
    calculateConsumableCosts,
    calculatePlayerStats,
    calculateValuedRevenue,
    calculateKeyCosts,
    calculateIncome,
    calculateExperienceBreakdown,
    getLootValueEach,
} from './combat-stats-calculator.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import dataManager from '../../core/data-manager.js';
import config from '../../core/config.js';
import { computeBestCraftingPlan } from '../crafting-plan/crafting-plan-calculator.js';
import { getItemPriceOutlierInfo, getItemPrices, getPricingMode } from '../../utils/market-data.js';

describe('calculateConsumableCosts - timeToZeroSeconds zero-safe fallback', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test('preserves a legitimate timeToZeroSeconds of 0 (already out) instead of coercing to Infinity', () => {
        const consumables = [
            {
                itemHrid: '/items/coffee',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.001,
                elapsedSeconds: 3600,
                inventoryAmount: 0,
                timeToZeroSeconds: 0,
            },
        ];

        const { breakdown } = calculateConsumableCosts(consumables, 3600);

        expect(breakdown[0].timeToZeroSeconds).toBe(0);
    });

    test('still defaults to Infinity when timeToZeroSeconds is genuinely absent', () => {
        const consumables = [
            {
                itemHrid: '/items/coffee',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.001,
                elapsedSeconds: 3600,
                inventoryAmount: 400,
            },
        ];

        const { breakdown } = calculateConsumableCosts(consumables, 3600);

        expect(breakdown[0].timeToZeroSeconds).toBe(Infinity);
    });
});

describe('outlier guard propagation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test('calculateIncome flags isOutlier when a priced loot item was substituted by the outlier guard', () => {
        getItemPrices.mockReturnValueOnce({ ask: 500, bid: 400, average: 450, askOutlier: true, bidOutlier: false });
        dataManager.getItemDetails.mockReturnValueOnce({ name: 'Test Item', isOpenable: false });

        const income = calculateIncome({ a: { itemHrid: '/items/gold_ore', count: 10 } });

        expect(income.isOutlier).toBe(true);
    });

    test('calculateIncome does not flag isOutlier when no loot item was substituted', () => {
        getItemPrices.mockReturnValueOnce({ ask: 500, bid: 400, average: 450, askOutlier: false, bidOutlier: false });
        dataManager.getItemDetails.mockReturnValueOnce({ name: 'Test Item', isOpenable: false });

        const income = calculateIncome({ a: { itemHrid: '/items/gold_ore', count: 10 } });

        expect(income.isOutlier).toBe(false);
    });

    test('calculateConsumableCosts flags isOutlier per breakdown entry, instead of reading marketAPI.getPrice raw', () => {
        getItemPriceOutlierInfo.mockReturnValueOnce({ value: 500, isOutlier: true });
        const consumables = [{ itemHrid: '/items/coffee', consumed: 5, actualConsumed: 5 }];

        const { breakdown } = calculateConsumableCosts(consumables, 3600);

        expect(breakdown[0].isOutlier).toBe(true);
    });

    test('prices consumables on the buy side of the profit pricing mode, not a fixed ask', () => {
        getPricingMode.mockImplementation((context, side) => (side === 'buy' ? 'bid' : 'ask'));
        const consumables = [{ itemHrid: '/items/coffee', consumed: 5, actualConsumed: 5 }];

        calculateConsumableCosts(consumables, 3600);

        expect(getPricingMode).toHaveBeenCalledWith('profit', 'buy');
        expect(getItemPriceOutlierInfo).toHaveBeenCalledWith('/items/coffee', { mode: 'bid' });
        getPricingMode.mockImplementation(() => 'ask');
    });

    test('calculateConsumableCosts falls back to the 500 default price with isOutlier false when no market data exists', () => {
        getItemPriceOutlierInfo.mockReturnValueOnce({ value: null, isOutlier: false });
        const consumables = [{ itemHrid: '/items/coffee', consumed: 5, actualConsumed: 5 }];

        const { breakdown } = calculateConsumableCosts(consumables, 3600);

        expect(breakdown[0].pricePerItem).toBe(500);
        expect(breakdown[0].isOutlier).toBe(false);
    });
});

describe('calculatePlayerStats - firstToRunOut', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function basePlayerData(consumables) {
        return {
            name: 'Self',
            loot: {},
            experience: {},
            deathCount: 0,
            consumables,
        };
    }

    test('picks the consumable with the soonest finite runway, ignoring Infinity entries', () => {
        const playerData = basePlayerData([
            {
                itemHrid: '/items/coffee',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.01,
                elapsedSeconds: 3600,
                inventoryAmount: 500,
                timeToZeroSeconds: 50000,
            },
            {
                itemHrid: '/items/yogurt',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.02,
                elapsedSeconds: 3600,
                inventoryAmount: 100,
                timeToZeroSeconds: 5000,
            },
            {
                itemHrid: '/items/tea',
                consumed: 1,
                actualConsumed: 0,
                consumedPerDay: 0,
                consumptionRate: 0,
                elapsedSeconds: 3600,
                inventoryAmount: 999,
                timeToZeroSeconds: Infinity,
            },
        ]);

        const stats = calculatePlayerStats(playerData, 3600);

        expect(stats.consumableBreakdown).toHaveLength(3);
        expect(stats.firstToRunOut.itemHrid).toBe('/items/yogurt');
        expect(stats.firstToRunOut.timeToZeroSeconds).toBe(5000);
    });

    test('is null when every consumable has an infinite/unknown runway', () => {
        const playerData = basePlayerData([
            {
                itemHrid: '/items/tea',
                consumed: 1,
                actualConsumed: 0,
                consumedPerDay: 0,
                consumptionRate: 0,
                elapsedSeconds: 3600,
                inventoryAmount: 999,
                timeToZeroSeconds: Infinity,
            },
        ]);

        const stats = calculatePlayerStats(playerData, 3600);

        expect(stats.consumableBreakdown[0].timeToZeroSeconds).toBe(Infinity);
        expect(stats.firstToRunOut).toBeNull();
    });

    test('is null with no consumables at all', () => {
        const stats = calculatePlayerStats(basePlayerData([]), 3600);

        expect(stats.firstToRunOut).toBeNull();
    });

    test('a legitimate 0 (already out) beats a larger finite runway for soonest-to-run-out', () => {
        const playerData = basePlayerData([
            {
                itemHrid: '/items/coffee',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.01,
                elapsedSeconds: 3600,
                inventoryAmount: 500,
                timeToZeroSeconds: 50000,
            },
            {
                itemHrid: '/items/yogurt',
                consumed: 5,
                actualConsumed: 5,
                consumedPerDay: 10,
                consumptionRate: 0.02,
                elapsedSeconds: 3600,
                inventoryAmount: 0,
                timeToZeroSeconds: 0,
            },
        ]);

        const stats = calculatePlayerStats(playerData, 3600);

        expect(stats.firstToRunOut.itemHrid).toBe('/items/yogurt');
        expect(stats.firstToRunOut.timeToZeroSeconds).toBe(0);
    });
});

describe('calculateValuedRevenue - shared Actual/Expected valuation semantics', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        expectedValueCalculator.resolveSellSideValue.mockReset();
        dataManager.getItemDetails.mockReset().mockReturnValue({ name: 'Test Item', isTradable: true });
    });

    test('reports the gross value and the tax alongside the after-tax revenue', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, source: 'market', needsTax: true });

        const { revenue, gross, tax } = calculateValuedRevenue([{ itemHrid: '/items/log', count: 10 }]);

        expect(gross).toBe(1000);
        expect(tax).toBeCloseTo(40, 5);
        expect(revenue).toBeCloseTo(960, 5);
    });

    test('does not apply tax for an openable valued via Expected Value (needsTax false)', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({
            value: 5000,
            source: 'expectedValue',
            needsTax: false,
        });

        const { revenue } = calculateValuedRevenue([{ itemHrid: '/items/chimerical_chest', count: 2 }]);

        expect(revenue).toBe(10000);
    });

    test('does not apply tax to a non-tradable item even when needsTax is true', () => {
        dataManager.getItemDetails.mockReturnValue({ name: 'Test Item', isTradable: false });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, source: 'market', needsTax: true });

        const { revenue } = calculateValuedRevenue([{ itemHrid: '/items/log', count: 10 }]);

        expect(revenue).toBe(1000);
    });

    test('marks the result partial and lists the item when valuation is unavailable, never treating it as a silent zero', () => {
        expectedValueCalculator.resolveSellSideValue.mockImplementation((itemHrid) =>
            itemHrid === '/items/known' ? { value: 10, source: 'market', needsTax: false } : null
        );

        const { revenue, isPartial, unvaluedItemHrids } = calculateValuedRevenue([
            { itemHrid: '/items/known', count: 5 },
            { itemHrid: '/items/unknown', count: 3 },
        ]);

        expect(revenue).toBe(50);
        expect(isPartial).toBe(true);
        expect(unvaluedItemHrids).toEqual(['/items/unknown']);
    });

    test('is not partial when every item resolves successfully', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 10, source: 'market', needsTax: false });

        const { isPartial, unvaluedItemHrids } = calculateValuedRevenue([{ itemHrid: '/items/known', count: 1 }]);

        expect(isPartial).toBe(false);
        expect(unvaluedItemHrids).toEqual([]);
    });

    test('skips zero/falsy-count items without querying valuation', () => {
        calculateValuedRevenue([{ itemHrid: '/items/log', count: 0 }]);

        expect(expectedValueCalculator.resolveSellSideValue).not.toHaveBeenCalled();
    });
});

describe('calculatePlayerStats - actualVsExpected (RNG Delta)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, source: 'market', needsTax: false });
        dataManager.getItemDetails.mockReturnValue({ name: 'Test Item', isTradable: true });
    });

    function basePlayerData(loot = {}) {
        return { name: 'Self', loot, experience: {}, deathCount: 0, consumables: [] };
    }

    test('is null when no expected-loot data is supplied (party members, or no completed encounters)', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, null);
        expect(stats.actualVsExpected).toBeNull();
    });

    test('is null when the sample size is zero (no fabricated economics from zero completed encounters)', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map(),
            sampleSize: 0,
            elapsedSeconds: 3600,
            actualLoot: [],
        });
        expect(stats.actualVsExpected).toBeNull();
    });

    test('is null when elapsedSeconds is zero (tracker never actually observed a time window)', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/log', 10]]),
            sampleSize: 5,
            elapsedSeconds: 0,
            actualLoot: [{ itemHrid: '/items/log', count: 20 }],
        });

        expect(stats.actualVsExpected).toBeNull();
    });

    test('is null for dungeons even with a full sample - the current player totalLootMap Combat Stats observes never reflects a dungeon completion reward, so Actual cannot be proven correct there', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/dungeon_reward', 2]]),
            sampleSize: 3,
            elapsedSeconds: 3600,
            actualLoot: [],
            isDungeon: true,
        });

        expect(stats.actualVsExpected).toBeNull();
    });

    test('computes a positive RNG delta when actual loot outvalues expected loot over the same window', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/log', 10]]),
            sampleSize: 5,
            elapsedSeconds: 3600,
            actualLoot: [{ itemHrid: '/items/log', count: 20 }],
        });

        expect(stats.actualVsExpected.rngDeltaValue).toBeCloseTo(24000);
        expect(stats.actualVsExpected.rngDeltaPercent).toBeCloseTo(100);
        expect(stats.actualVsExpected.sampleSize).toBe(5);
        expect(stats.actualVsExpected.elapsedSeconds).toBe(3600);
    });

    test('rates the run with a z-score from the drop variance, priced like the revenue (#779)', () => {
        // Item is worth 100: actual 90 vs expected 100 is -1000. Variance 25 items^2 = 250000, sd 500.
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/log', 100]]),
            varianceUnits: new Map([['/items/log', 25]]),
            sampleSize: 200,
            elapsedSeconds: 3600,
            actualLoot: [{ itemHrid: '/items/log', count: 90 }],
            modifiers: { dropRateMultiplier: 1.2, rareFindMultiplier: 1, combatDropQuantity: 0 },
        });

        expect(stats.actualVsExpected.luckZScore).toBeCloseTo(-2);
        expect(stats.actualVsExpected.luckRating).toBe('veryUnlucky');
        expect(stats.actualVsExpected.modifiers.dropRateMultiplier).toBe(1.2);
    });

    test('has no z-score or rating when there is no variance to measure against', () => {
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/log', 100]]),
            sampleSize: 200,
            elapsedSeconds: 3600,
            actualLoot: [{ itemHrid: '/items/log', count: 90 }],
        });

        expect(stats.actualVsExpected.luckZScore).toBeNull();
        expect(stats.actualVsExpected.luckRating).toBeNull();
    });

    test('never uses the whole-session totalLootMap for Actual - only actualLoot', () => {
        // playerData.loot represents a much longer whole-session total than the tracker's own
        // short observed window; the comparison must ignore it entirely and use only the
        // window-scoped actualLoot, or Actual and Expected would cover different
        // samples again.
        const stats = calculatePlayerStats(
            basePlayerData({ '/items/log': { itemHrid: '/items/log', count: 999999 } }),
            3600,
            {
                expectedDropsMap: new Map([['/items/log', 10]]),
                sampleSize: 5,
                elapsedSeconds: 3600,
                actualLoot: [{ itemHrid: '/items/log', count: 20 }],
            }
        );

        // 20 units * value 100 = 2000 over a 1-hour window, scaled to a full day: 2000 * 24 = 48000
        // (not 999999 * 100, which would be the whole-session totalLootMap the fix must ignore)
        expect(stats.actualVsExpected.actualRevenuePerDay).toBeCloseTo(48000, 0);
    });

    test('scales both Actual and Expected Revenue/day against the same tracker-observed window, not the whole combat session duration', () => {
        // The combat session has been running for 10 hours (e.g. the script attached mid-fight),
        // but the expected-loot tracker has only actually observed 60 seconds of that. Using the
        // session duration as the denominator for either side would mis-scale it relative to the
        // other by whatever ratio the two windows differ by.
        const sessionDurationSeconds = 10 * 3600;
        const trackerElapsedSeconds = 60;

        const stats = calculatePlayerStats(basePlayerData(), sessionDurationSeconds, {
            expectedDropsMap: new Map([['/items/log', 1]]),
            sampleSize: 1,
            elapsedSeconds: trackerElapsedSeconds,
            actualLoot: [{ itemHrid: '/items/log', count: 1 }],
        });

        // 1 unit * value 100, scaled to a full day from a 60-second window: 100 * 86400/60 = 144000
        expect(stats.actualVsExpected.expectedRevenuePerDay).toBeCloseTo(144000, 0);
        expect(stats.actualVsExpected.actualRevenuePerDay).toBeCloseTo(144000, 0);
        expect(stats.actualVsExpected.rngDeltaValue).toBeCloseTo(0, 0);
    });

    test('sorts the item delta table by absolute value delta, not percent', () => {
        expectedValueCalculator.resolveSellSideValue.mockImplementation((itemHrid) => {
            if (itemHrid === '/items/rare_tiny') return { value: 100, source: 'market', needsTax: false };
            return { value: 1, source: 'market', needsTax: false };
        });

        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([
                ['/items/common_bulk', 1500],
                ['/items/rare_tiny', 0.001],
            ]),
            sampleSize: 5,
            elapsedSeconds: 3600,
            actualLoot: [
                { itemHrid: '/items/common_bulk', count: 1000 },
                { itemHrid: '/items/rare_tiny', count: 1 },
            ],
        });

        // A 500 gold loss outweighs a 99.9 gold gain even though the gain has a much higher percentage.
        expect(stats.actualVsExpected.itemDeltas.map((item) => item.itemHrid)).toEqual([
            '/items/common_bulk',
            '/items/rare_tiny',
        ]);
    });

    test('the item delta table is scaled to the same /day basis as the headline, so its rows sum to the Loot Luck delta', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 10, source: 'market', needsTax: false });

        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/log', 5]]),
            sampleSize: 3,
            elapsedSeconds: 1800, // 30-minute window
            actualLoot: [{ itemHrid: '/items/log', count: 8 }],
        });

        const tableSum = stats.actualVsExpected.itemDeltas.reduce((sum, item) => sum + item.valueDelta, 0);

        expect(tableSum).toBeCloseTo(1440, 5);
        expect(tableSum).toBeCloseTo(stats.actualVsExpected.rngDeltaValue, 5);
    });

    test('scaling to /day surfaces a small fractional expected quantity instead of rounding it away', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 10, source: 'market', needsTax: false });

        // Over a 2-minute window, a rare drop expected only 0.001 times still exists at that
        // window scale - scaled to /day (x720) it becomes a visible, non-zero quantity.
        const stats = calculatePlayerStats(basePlayerData(), 3600, {
            expectedDropsMap: new Map([['/items/rare_drop', 0.001]]),
            sampleSize: 1,
            elapsedSeconds: 120,
            actualLoot: [],
        });

        const row = stats.actualVsExpected.itemDeltas.find((item) => item.itemHrid === '/items/rare_drop');
        expect(row.expectedCount).toBeCloseTo(0.72, 5);
    });
});

describe('calculateKeyCosts - cheapest pricing mode (buy vs craft)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dataManager.getItemDetails.mockReturnValue({ name: 'Chimerical Entry Key' });
    });

    test('uses the craft unit cost and attaches the plan when crafting beats buying', () => {
        config.getSettingValue.mockReturnValue('cheapest');
        const plan = { strategy: 'craft', unitCost: 300, children: [{ itemHrid: '/items/blue_key_fragment' }] };
        computeBestCraftingPlan.mockReturnValue(plan);

        // A regular dungeon chest consumes both an entry key and a chest key — both rows should
        // resolve through the same cheapest-mode logic.
        const lootMap = { a: { itemHrid: '/items/chimerical_chest', count: 2 } };
        const { breakdown, ask, bid } = calculateKeyCosts(lootMap, 0);

        expect(breakdown).toHaveLength(2);
        for (const row of breakdown) {
            expect(row.pricePerItem).toBe(300);
            expect(row.craftPlan).toBe(plan);
            expect(row.totalCost).toBe(600);
        }
        expect(ask).toBe(1200);
        expect(bid).toBe(1200);
    });

    test('requests the craft plan for the actual number of keys consumed, not a single unit', () => {
        config.getSettingValue.mockReturnValue('cheapest');
        computeBestCraftingPlan.mockReturnValue({ strategy: 'craft', unitCost: 300, children: [] });

        const lootMap = { a: { itemHrid: '/items/chimerical_chest', count: 7 } };
        calculateKeyCosts(lootMap, 0);

        // Each chest consumes one entry key AND one chest key - both plans must be sized to 7,
        // not the default quantity of 1, or the rendered materials breakdown understates what's
        // actually needed by a factor of 7.
        expect(computeBestCraftingPlan.mock.calls.map(([item, count]) => [item, count])).toEqual([
            ['/items/chimerical_entry_key', 7],
            ['/items/chimerical_chest_key', 7],
        ]);
    });

    test('uses the buy price and no plan when buying beats crafting', () => {
        config.getSettingValue.mockReturnValue('cheapest');
        computeBestCraftingPlan.mockReturnValue({ strategy: 'buy', unitCost: 500, children: [] });

        const lootMap = { a: { itemHrid: '/items/chimerical_chest', count: 1 } };
        const { breakdown } = calculateKeyCosts(lootMap, 0);

        expect(breakdown).toHaveLength(2);
        for (const row of breakdown) {
            expect(row.pricePerItem).toBe(500);
            expect(row.craftPlan).toBeNull();
        }
    });

    test('skips a key entirely when cheapest mode cannot resolve any cost', () => {
        config.getSettingValue.mockReturnValue('cheapest');
        computeBestCraftingPlan.mockReturnValue({ strategy: 'buy', unitCost: Infinity, children: [] });

        const lootMap = { a: { itemHrid: '/items/chimerical_chest', count: 1 } };
        const { breakdown, ask } = calculateKeyCosts(lootMap, 0);

        expect(breakdown).toHaveLength(0);
        expect(ask).toBe(0);
    });
});

describe('calculateKeyCosts - Constellation Temple', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dataManager.getItemDetails.mockReturnValue({ name: 'Constellation Key' });
    });

    test('charges an entry key per chest and a chest key per chest and refinement chest', () => {
        config.getSettingValue.mockReturnValue('cheapest');
        computeBestCraftingPlan.mockReturnValue({ strategy: 'buy', unitCost: 100, children: [] });

        const lootMap = {
            a: { itemHrid: '/items/constellation_chest', count: 3 },
            b: { itemHrid: '/items/constellation_refinement_chest', count: 3 },
        };
        const { breakdown, ask } = calculateKeyCosts(lootMap, 0);

        const counts = Object.fromEntries(breakdown.map((row) => [row.itemHrid, row.count]));
        expect(counts).toEqual({ '/items/constellation_entry_key': 3, '/items/constellation_chest_key': 6 });
        expect(ask).toBe(900);
    });
});

describe('calculatePlayerStats - dungeon run in progress', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        config.getSettingValue.mockReturnValue('ask');
        dataManager.getItemDetails.mockReturnValue({ name: 'Chest', isOpenable: true });
        expectedValueCalculator.getCachedValue.mockReturnValue(1000);
    });

    afterEach(() => {
        expectedValueCalculator.getCachedValue.mockReturnValue(null);
        dataManager.getItemDetails.mockReset();
    });

    test('rates chest income over the time the chests cover, not the unfinished run', () => {
        const player = { name: 'A', loot: { a: { itemHrid: '/items/pirate_chest', count: 2 } }, consumables: [] };

        const whole = calculatePlayerStats(player, 7200, null, 0);
        const covered = calculatePlayerStats(player, 7200, null, 3600);

        expect(whole.dailyIncome.ask).toBeCloseTo(2000 * 12);
        expect(covered.dailyIncome.ask).toBeCloseTo(2000 * 24);
    });

    test('leaves a planet zone on all elapsed time', () => {
        dataManager.getItemDetails.mockReturnValue({ name: 'Crate', isOpenable: true });
        const player = { name: 'A', loot: { a: { itemHrid: '/items/small_crate', count: 2 } }, consumables: [] };

        expect(calculatePlayerStats(player, 7200, null, 3600).dailyIncome.ask).toBeCloseTo(2000 * 12);
    });
});

describe('calculatePlayerStats - daily market tax', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getPricingMode.mockImplementation(() => 'ask');
        dataManager.getItemDetails.mockReset().mockReturnValue({ name: 'Test Item', isTradable: true });
    });

    const playerData = {
        name: 'Self',
        loot: { log: { itemHrid: '/items/log', count: 10 } },
        experience: {},
        deathCount: 0,
        consumables: [],
    };

    test('takes the market tax off Daily Profit and reports it as its own figure', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 500, source: 'market', needsTax: true });

        const stats = calculatePlayerStats(playerData, 3600);

        // Income 10 x 500 = 5000/hr at the mocked ask, 4% of it is tax
        expect(stats.dailyIncome).toMatchObject({ ask: 120000, bid: 96000 });
        expect(stats.dailyMarketTax).toEqual({ ask: expect.closeTo(4800, 5), bid: expect.closeTo(3840, 5) });
        expect(stats.dailyProfit).toEqual({ ask: expect.closeTo(115200, 5), bid: expect.closeTo(92160, 5) });
    });

    test('has no tax when nothing in the loot is taxed', () => {
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 500, source: 'market', needsTax: false });

        const stats = calculatePlayerStats(playerData, 3600);

        expect(stats.dailyMarketTax).toEqual({ ask: 0, bid: 0 });
        expect(stats.dailyProfit).toEqual({ ask: 120000, bid: 96000 });
    });
});

describe('calculatePlayerStats - market tax on chests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getPricingMode.mockImplementation(() => 'ask');
        dataManager.getItemDetails.mockReset().mockReturnValue({ name: 'Chest', isOpenable: true });
        // A chest worth 960 after tax, with 40 of tax taken off inside it
        expectedValueCalculator.getCachedValue.mockReturnValue(960);
        expectedValueCalculator.getContainerTax.mockReturnValue(40);
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({
            value: 960,
            source: 'expectedValue',
            needsTax: false,
        });
    });

    afterEach(() => {
        expectedValueCalculator.getCachedValue.mockReturnValue(null);
        expectedValueCalculator.getContainerTax.mockReturnValue(0);
    });

    test('counts a chest before tax and shows its tax, leaving profit where it was', () => {
        const player = { name: 'A', loot: { a: { itemHrid: '/items/small_crate', count: 3 } }, consumables: [] };

        const stats = calculatePlayerStats(player, 86400);

        expect(stats.income.ask).toBeCloseTo(3000);
        expect(stats.dailyMarketTax.ask).toBeCloseTo(120);
        expect(stats.dailyProfit.ask).toBeCloseTo(2880);
        expect(stats.lootList[0].valueEach.ask).toBeCloseTo(1000);
        expect(stats.lootList[0].totalValue).toBeCloseTo(3000);
    });
});

describe('calculateExperienceBreakdown', () => {
    test('lists skills with experience, largest first, as per-hour rates', () => {
        const rows = calculateExperienceBreakdown(
            { '/skills/attack': 100, '/skills/stamina': 300, '/skills/magic': 0 },
            1800
        );
        expect(rows).toEqual([
            { skillHrid: '/skills/stamina', exp: 300, expPerHour: 600 },
            { skillHrid: '/skills/attack', exp: 100, expPerHour: 200 },
        ]);
    });

    test('handles a missing map and zero duration', () => {
        expect(calculateExperienceBreakdown(null, 100)).toEqual([]);
        expect(calculateExperienceBreakdown({ '/skills/attack': 50 }, 0)[0].expPerHour).toBe(0);
    });
});

describe('getLootValueEach', () => {
    test('values coins at face value', () => {
        expect(getLootValueEach('/items/coin', null)).toEqual({ ask: 1, bid: 1 });
    });

    test('uses expected value for openables and null when there is none', () => {
        expectedValueCalculator.getCachedValue.mockReturnValueOnce(1234);
        expect(getLootValueEach('/items/chest', { isOpenable: true })).toEqual({ ask: 1234, bid: 1234 });
        expect(getLootValueEach('/items/chest', { isOpenable: true })).toBeNull();
    });
});
