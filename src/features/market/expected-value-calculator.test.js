// @vitest-environment jsdom

import { beforeEach, describe, expect, test, vi } from 'vitest';

const {
    mockGetItemPrice,
    mockGetItemPriceOutlierInfo,
    mockCalculateDungeonTokenValue,
    mockGetInitClientData,
    mockGetItemDetails,
    mockGetSetting,
    mockGetSettingValue,
    mockGetCustomPrice,
    mockResolveShopRedemptionValue,
    mockResolveCurrencyValue,
    mockCalculateEVBatch,
} = vi.hoisted(() => {
    const getItemPrice = vi.fn();
    return {
        mockGetItemPrice: getItemPrice,
        mockGetItemPriceOutlierInfo: vi.fn((hrid, opts) => ({ value: getItemPrice(hrid, opts), isOutlier: false })),
        mockCalculateDungeonTokenValue: vi.fn(),
        mockGetInitClientData: vi.fn(),
        mockGetItemDetails: vi.fn(),
        mockGetSetting: vi.fn(() => true),
        mockGetSettingValue: vi.fn((_key, def) => def),
        mockGetCustomPrice: vi.fn(() => null),
        mockResolveShopRedemptionValue: vi.fn(),
        mockResolveCurrencyValue: vi.fn(),
        mockCalculateEVBatch: vi.fn(),
    };
});

vi.mock('../../utils/market-data.js', () => ({
    getItemPrice: mockGetItemPrice,
    getItemPriceOutlierInfo: mockGetItemPriceOutlierInfo,
}));
vi.mock('../../utils/ev-worker-manager.js', () => ({ calculateEVBatch: mockCalculateEVBatch }));
vi.mock('../../utils/token-valuation.js', () => ({ calculateDungeonTokenValue: mockCalculateDungeonTokenValue }));
vi.mock('../../utils/shop-redemption-valuation.js', () => ({
    resolveShopRedemptionValue: mockResolveShopRedemptionValue,
    resolveCurrencyValue: mockResolveCurrencyValue,
}));
vi.mock('../../core/config.js', () => ({
    default: { getSetting: mockGetSetting, getSettingValue: mockGetSettingValue },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: mockGetInitClientData, getItemDetails: mockGetItemDetails },
}));
vi.mock('../settings/custom-price-overrides.js', () => ({ getCustomPrice: mockGetCustomPrice }));

import expectedValueCalculator from './expected-value-calculator.js';

describe('resolveSellSideValue', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockCalculateDungeonTokenValue.mockReset();
        mockGetSetting.mockReset().mockReturnValue(true);
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReset();
        mockResolveCurrencyValue.mockReset();
        expectedValueCalculator.containerCache.clear();
    });

    test('Coin resolves to face value 1, never taxed', () => {
        expect(expectedValueCalculator.resolveSellSideValue('/items/coin')).toEqual({
            value: 1,
            source: 'coin',
            needsTax: false,
            isOutlier: false,
        });
    });

    test('Cowbell resolves to bag sell price / 10 after 18% tax, never taxed again by caller', () => {
        mockGetItemPrice.mockReturnValue(100);
        const result = expectedValueCalculator.resolveSellSideValue('/items/cowbell');
        expect(mockGetItemPrice).toHaveBeenCalledWith('/items/bag_of_10_cowbells', { context: 'profit', side: 'sell' });
        expect(result).toEqual({ value: 8.2, source: 'cowbell', needsTax: false, isOutlier: false });
    });

    test('Cowbell resolves to 0 when the include-cowbells setting is off', () => {
        mockGetSetting.mockReturnValue(false);
        expect(expectedValueCalculator.resolveSellSideValue('/items/cowbell')).toEqual({
            value: 0,
            source: 'cowbell',
            needsTax: false,
            isOutlier: false,
        });
    });

    test('Cowbell resolves to null when no bag price is available', () => {
        mockGetItemPrice.mockReturnValue(null);
        expect(expectedValueCalculator.resolveSellSideValue('/items/cowbell')).toBeNull();
    });

    test('dungeon tokens resolve via calculateDungeonTokenValue, never taxed', () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 42, isOutlier: false });
        const result = expectedValueCalculator.resolveSellSideValue('/items/chimerical_token');
        expect(mockCalculateDungeonTokenValue).toHaveBeenCalledWith(
            '/items/chimerical_token',
            'profitCalc_pricingMode',
            'expectedValue_respectPricingMode'
        );
        expect(result).toEqual({ value: 42, source: 'dungeonToken', needsTax: true, isOutlier: false });
    });

    test('dungeon tokens surface isOutlier when the winning shop item price was substituted', () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 42, isOutlier: true });
        const result = expectedValueCalculator.resolveSellSideValue('/items/chimerical_token');
        expect(result).toEqual({ value: 42, source: 'dungeonToken', needsTax: true, isOutlier: true });
    });

    test('dungeon tokens resolve to null when the shop value is unavailable', () => {
        mockCalculateDungeonTokenValue.mockReturnValue(null);
        expect(expectedValueCalculator.resolveSellSideValue('/items/chimerical_token')).toBeNull();
    });

    test('a cached container EV wins over ordinary market pricing, never taxed again', () => {
        expectedValueCalculator.containerCache.set('/items/large_treasure_chest', 12345);
        const result = expectedValueCalculator.resolveSellSideValue('/items/large_treasure_chest');
        expect(result).toEqual({ value: 12345, source: 'expectedValue', needsTax: false, isOutlier: false });
        expect(mockGetItemPrice).not.toHaveBeenCalled();
    });

    test('ordinary market item resolves via getItemPrice sell side and needs tax applied by caller', () => {
        mockGetItemPrice.mockReturnValue(500);
        const result = expectedValueCalculator.resolveSellSideValue('/items/cheese', 3);
        expect(mockGetItemPrice).toHaveBeenCalledWith('/items/cheese', {
            enhancementLevel: 3,
            context: 'profit',
            side: 'sell',
        });
        expect(result).toEqual({ value: 500, source: 'market', needsTax: true, isOutlier: false });
    });

    test('ordinary market item resolves to null when no price is available', () => {
        mockGetItemPrice.mockReturnValue(null);
        expect(expectedValueCalculator.resolveSellSideValue('/items/unpriced')).toBeNull();
    });

    test('a custom price override is labeled as such and still taxed like any other market value', () => {
        mockGetItemPrice.mockReturnValue(777);
        mockGetCustomPrice.mockReturnValue(777);
        const result = expectedValueCalculator.resolveSellSideValue('/items/cheese', 2);
        expect(mockGetCustomPrice).toHaveBeenCalledWith('/items/cheese', 2, 'sell');
        expect(result).toEqual({ value: 777, source: 'custom', needsTax: true, isOutlier: false });
    });

    test('an unpriced item stays null by default and never consults the redemption chain', () => {
        mockGetItemPrice.mockReturnValue(null);
        expect(expectedValueCalculator.resolveSellSideValue('/items/seal_of_efficiency')).toBeNull();
        expect(mockResolveShopRedemptionValue).not.toHaveBeenCalled();
    });

    test('allowIndirect resolves an unpriced shop-redeemable item as shopRedemption, never taxed', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue({
            value: 30000,
            isOutlier: false,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/seal_of_efficiency', 0, { allowIndirect: true })
        ).toEqual({
            value: 30000,
            source: 'shopRedemption',
            needsTax: false,
            isOutlier: false,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });
    });

    test('allowIndirect propagates the outlier flag from the redemption chain', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue({
            value: 30000,
            isOutlier: true,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/seal_of_efficiency', 0, { allowIndirect: true })
        ).toEqual({
            value: 30000,
            source: 'shopRedemption',
            needsTax: false,
            isOutlier: true,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });
    });

    test('allowIndirect still returns null when the redemption chain cannot price the currency', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue(null);

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/seal_of_efficiency', 0, { allowIndirect: true })
        ).toBeNull();
    });

    describe('allowOtherSide', () => {
        const TRIDENT = '/items/blazing_trident';
        // Asks exist, no buy orders: the configured sell side (no mode) and bid come back empty
        const asksOnly = (_hrid, opts) => (opts?.mode === 'ask' ? 228800000 : null);

        test('values a drop with no sell-side price at its ask, taxed, and says so', () => {
            mockGetItemPrice.mockImplementation(asksOnly);

            expect(
                expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true, allowOtherSide: true })
            ).toEqual({ value: 228800000, source: 'market', needsTax: true, isOutlier: false, otherSide: 'ask' });
        });

        test('prefers the bid over the ask when only the sell side is missing', () => {
            mockGetItemPrice.mockImplementation((_hrid, opts) => {
                if (opts?.mode === 'bid') return 1000;
                if (opts?.mode === 'ask') return 2000;
                return null;
            });

            expect(
                expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true, allowOtherSide: true })
            ).toMatchObject({ value: 1000, otherSide: 'bid' });
        });

        test('is off unless the caller opts in', () => {
            mockGetItemPrice.mockImplementation(asksOnly);

            expect(expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true })).toBeNull();
            expect(expectedValueCalculator.resolveSellSideValue(TRIDENT)).toBeNull();
        });

        test('still returns null when neither side has a price', () => {
            mockGetItemPrice.mockReturnValue(null);

            expect(
                expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true, allowOtherSide: true })
            ).toBeNull();
        });

        test('an item priced on the sell side is unchanged', () => {
            mockGetItemPrice.mockReturnValue(500);

            expect(
                expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true, allowOtherSide: true })
            ).toEqual({ value: 500, source: 'market', needsTax: true, isOutlier: false });
        });

        test('is tried before the shop redemption chain', () => {
            mockGetItemPrice.mockImplementation(asksOnly);
            mockResolveShopRedemptionValue.mockReturnValue({ value: 1, isOutlier: false });

            expect(
                expectedValueCalculator.resolveSellSideValue(TRIDENT, 0, { allowIndirect: true, allowOtherSide: true })
            ).toMatchObject({ source: 'market', otherSide: 'ask' });
            expect(mockResolveShopRedemptionValue).not.toHaveBeenCalled();
        });
    });

    describe('untradable capes with no redemption value', () => {
        const CAPE = '/items/sinister_cape';

        beforeEach(() => {
            mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/mirror_of_protection' ? 9500000 : null));
            mockResolveShopRedemptionValue.mockReturnValue(null);
            mockResolveCurrencyValue.mockReturnValue(null);
            mockGetItemDetails.mockReturnValue({ isTradable: null });
            mockGetSettingValue.mockReset().mockImplementation((_key, def) => def);
        });

        test('are worth nothing by default, so they stay unresolved', () => {
            expect(expectedValueCalculator.resolveSellSideValue(CAPE, 0, { allowIndirect: true })).toBeNull();
        });

        test('use the Mirror of Protection price, untaxed, when the cape setting says so', () => {
            mockGetSettingValue.mockImplementation((key, def) => (key === 'untradableCapeBaseValue' ? 'mirror' : def));

            expect(expectedValueCalculator.resolveSellSideValue(CAPE, 0, { allowIndirect: true })).toEqual({
                value: 9500000,
                source: 'untradableCape',
                needsTax: false,
                isOutlier: false,
            });
        });

        test('keep their shop redemption value ahead of the cape setting', () => {
            mockGetSettingValue.mockImplementation((key, def) => (key === 'untradableCapeBaseValue' ? 'mirror' : def));
            mockResolveShopRedemptionValue.mockReturnValue({ value: 40000000, isOutlier: false });

            expect(expectedValueCalculator.resolveSellSideValue(CAPE, 0, { allowIndirect: true })).toMatchObject({
                value: 40000000,
                source: 'shopRedemption',
            });
        });

        test('are left alone unless indirect pricing was asked for', () => {
            mockGetSettingValue.mockImplementation((key, def) => (key === 'untradableCapeBaseValue' ? 'mirror' : def));

            expect(expectedValueCalculator.resolveSellSideValue(CAPE, 0)).toBeNull();
        });
    });

    test('allowIndirect prices a dropped shop currency itself at its best tradeable redemption', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 6725, isOutlier: false });

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/labyrinth_token', 0, { allowIndirect: true })
        ).toEqual({ value: 6725, source: 'specialCurrency', needsTax: false, isOutlier: false });
    });

    test('allowIndirect propagates the outlier flag from the currency valuation', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 6725, isOutlier: true });

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/labyrinth_token', 0, { allowIndirect: true })
        ).toEqual({ value: 6725, source: 'specialCurrency', needsTax: false, isOutlier: true });
    });

    test('an unpriced non-currency item stays null when both indirect paths fail', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue(null);

        expect(
            expectedValueCalculator.resolveSellSideValue('/items/some_unpriced_item', 0, { allowIndirect: true })
        ).toBeNull();
    });

    test('the specialCurrency fallback is opt-in like the rest of the indirect path', () => {
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 6725, isOutlier: false });

        expect(expectedValueCalculator.resolveSellSideValue('/items/labyrinth_token')).toBeNull();
        expect(mockResolveCurrencyValue).not.toHaveBeenCalled();
    });

    test('a direct market price wins and the redemption chain is not consulted', () => {
        mockGetItemPrice.mockReturnValue(123);
        mockResolveShopRedemptionValue.mockReturnValue({
            value: 30000,
            isOutlier: false,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });

        const result = expectedValueCalculator.resolveSellSideValue('/items/some_item', 0, { allowIndirect: true });

        expect(result.source).toBe('market');
        expect(mockResolveShopRedemptionValue).not.toHaveBeenCalled();
    });

    test('allowIndirect threads a containerCache-backed lookup into the shop redemption chain', () => {
        expectedValueCalculator.containerCache.set('/items/task_chest', 5000);
        mockResolveShopRedemptionValue.mockReturnValue({ value: 30000, isOutlier: false });

        expectedValueCalculator.resolveSellSideValue('/items/seal_of_efficiency', 0, { allowIndirect: true });

        expect(mockResolveShopRedemptionValue).toHaveBeenCalledWith('/items/seal_of_efficiency', {
            containerValueLookup: expect.any(Function),
        });
        // The injected lookup is a plain cache read - never a recursive valuation call.
        const opts = mockResolveShopRedemptionValue.mock.calls[0][1];
        expect(opts.containerValueLookup('/items/task_chest')).toBe(5000);
        expect(opts.containerValueLookup('/items/unknown_item')).toBe(0);
    });

    test('allowIndirect threads the same lookup into the dropped-currency valuation', () => {
        expectedValueCalculator.containerCache.set('/items/task_chest', 5000);
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 50, isOutlier: false });

        expect(expectedValueCalculator.resolveSellSideValue('/items/task_token', 0, { allowIndirect: true })).toEqual({
            value: 50,
            source: 'specialCurrency',
            needsTax: false,
            isOutlier: false,
        });

        const opts = mockResolveCurrencyValue.mock.calls[0][1];
        expect(opts.containerValueLookup('/items/task_chest')).toBe(5000);
    });
});

describe('allowIndirect threading through the EV path', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset().mockReturnValue(null);
        mockGetInitClientData.mockReset();
        mockGetItemDetails.mockReset();
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReset();
        mockResolveCurrencyValue.mockReset();
        expectedValueCalculator.containerCache.clear();
        expectedValueCalculator.isInitialized = true;
        mockGetItemDetails.mockImplementation((hrid) =>
            hrid === '/items/chest'
                ? { name: 'Test Chest', isOpenable: true }
                : { name: 'Seal of Efficiency', isTradable: false, isOpenable: false }
        );
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/chest': [{ itemHrid: '/items/seal_of_efficiency', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
    });

    test('getDropPrice resolves an unpriced shop-redeemable drop when allowIndirect is on', () => {
        mockResolveShopRedemptionValue.mockReturnValue({ value: 30000, isOutlier: false });

        expect(expectedValueCalculator.getDropPrice('/items/seal_of_efficiency', { allowIndirect: true })).toBe(30000);
    });

    test('getDropPriceInfo resolves an unpriced shop-redeemable drop when allowIndirect is on', () => {
        mockResolveShopRedemptionValue.mockReturnValue({ value: 30000, isOutlier: true });

        expect(expectedValueCalculator.getDropPriceInfo('/items/seal_of_efficiency', { allowIndirect: true })).toEqual({
            value: 30000,
            isOutlier: true,
            needsTax: false,
        });
    });

    test('calculateExpectedValue marks a shop-redeemable drop as priced when allowIndirect is on', () => {
        mockResolveShopRedemptionValue.mockReturnValue({
            value: 30000,
            isOutlier: false,
            currencyHrid: '/items/labyrinth_token',
            tokenCost: 30,
            outputCount: 1,
        });

        const ev = expectedValueCalculator.calculateExpectedValue('/items/chest', { allowIndirect: true });

        expect(ev.drops[0].hasPriceData).toBe(true);
        // 1 * 1 * 30000, no tax - untradeable drops are never taxed
        expect(ev.drops[0].expectedValue).toBe(30000);
        expect(ev.expectedValue).toBe(30000);
    });

    test('calculateExpectedValue prices an ask-only drop when allowOtherSide is on, and not otherwise', () => {
        mockGetItemPrice.mockImplementation((_hrid, opts) => (opts?.mode === 'ask' ? 1000 : null));

        const withFallback = expectedValueCalculator.calculateExpectedValue('/items/chest', {
            allowIndirect: true,
            allowOtherSide: true,
        });
        const without = expectedValueCalculator.calculateExpectedValue('/items/chest', { allowIndirect: true });

        expect(withFallback.drops[0].hasPriceData).toBe(true);
        expect(without.drops[0].hasPriceData).toBe(false);
    });

    test('the same drop stays hasPriceData:false by default (opt-in only)', () => {
        const ev = expectedValueCalculator.calculateExpectedValue('/items/chest');

        expect(ev.drops[0].hasPriceData).toBe(false);
        expect(mockResolveShopRedemptionValue).not.toHaveBeenCalled();
    });

    test('an indirect-priced drop is untaxed even when isTradable is omitted (real data shape)', () => {
        // Real itemDetailMap data omits isTradable entirely for untradeable items instead of
        // setting false, so tax gating must come from the resolver's needsTax contract alone.
        mockGetItemDetails.mockImplementation((hrid) =>
            hrid === '/items/chest'
                ? { name: 'Test Chest', isOpenable: true }
                : { name: 'Seal of Efficiency', isOpenable: false }
        );
        mockResolveShopRedemptionValue.mockReturnValue({ value: 30000, isOutlier: false });

        const ev = expectedValueCalculator.calculateExpectedValue('/items/chest', { allowIndirect: true });

        expect(ev.drops[0].hasPriceData).toBe(true);
        expect(ev.drops[0].expectedValue).toBe(30000);
        expect(ev.expectedValue).toBe(30000);
    });
});

describe('resolveBuySideValue', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockCalculateDungeonTokenValue.mockReset();
        mockGetSetting.mockReset().mockReturnValue(true);
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        expectedValueCalculator.containerCache.clear();
    });

    test('Coin resolves to face value 1', () => {
        expect(expectedValueCalculator.resolveBuySideValue('/items/coin')).toEqual({
            value: 1,
            source: 'coin',
            isOutlier: false,
        });
    });

    test('Cowbell resolves to bag buy price / 10, never taxed', () => {
        mockGetItemPrice.mockReturnValue(100);
        const result = expectedValueCalculator.resolveBuySideValue('/items/cowbell');
        expect(mockGetItemPrice).toHaveBeenCalledWith('/items/bag_of_10_cowbells', { context: 'profit', side: 'buy' });
        expect(result).toEqual({ value: 10, source: 'cowbell', isOutlier: false });
    });

    test('dungeon tokens resolve via the same shop-derived value as the sell side', () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 42, isOutlier: false });
        expect(expectedValueCalculator.resolveBuySideValue('/items/pirate_token')).toEqual({
            value: 42,
            source: 'dungeonToken',
            isOutlier: false,
        });
    });

    test('dungeon tokens surface isOutlier on the buy side too', () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 42, isOutlier: true });
        expect(expectedValueCalculator.resolveBuySideValue('/items/pirate_token')).toEqual({
            value: 42,
            source: 'dungeonToken',
            isOutlier: true,
        });
    });

    test('a consumed openable container is valued at its ordinary buy price, not its cached EV', () => {
        expectedValueCalculator.containerCache.set('/items/large_treasure_chest', 12345);
        mockGetItemPrice.mockReturnValue(999);
        const result = expectedValueCalculator.resolveBuySideValue('/items/large_treasure_chest');
        expect(mockGetItemPrice).toHaveBeenCalledWith('/items/large_treasure_chest', {
            enhancementLevel: 0,
            context: 'profit',
            side: 'buy',
        });
        expect(result).toEqual({ value: 999, source: 'market', isOutlier: false });
    });

    test('ordinary market item resolves via getItemPrice buy side with enhancement level propagated', () => {
        mockGetItemPrice.mockReturnValue(250);
        const result = expectedValueCalculator.resolveBuySideValue('/items/sword', 5);
        expect(mockGetItemPrice).toHaveBeenCalledWith('/items/sword', {
            enhancementLevel: 5,
            context: 'profit',
            side: 'buy',
        });
        expect(result).toEqual({ value: 250, source: 'market', isOutlier: false });
    });

    test('resolves to null when no buy price is available', () => {
        mockGetItemPrice.mockReturnValue(null);
        expect(expectedValueCalculator.resolveBuySideValue('/items/unpriced')).toBeNull();
    });

    test('a custom price override is labeled as such', () => {
        mockGetItemPrice.mockReturnValue(300);
        mockGetCustomPrice.mockReturnValue(300);
        const result = expectedValueCalculator.resolveBuySideValue('/items/cheese', 1);
        expect(mockGetCustomPrice).toHaveBeenCalledWith('/items/cheese', 1, 'buy');
        expect(result).toEqual({ value: 300, source: 'custom', isOutlier: false });
    });
});

describe('getDropPrice regression (must match resolveSellSideValue().value exactly)', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockCalculateDungeonTokenValue.mockReset();
        mockGetSetting.mockReset().mockReturnValue(true);
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        expectedValueCalculator.containerCache.clear();
    });

    test('Coin', () => {
        expect(expectedValueCalculator.getDropPrice('/items/coin')).toBe(1);
    });

    test('Cowbell', () => {
        mockGetItemPrice.mockReturnValue(100);
        expect(expectedValueCalculator.getDropPrice('/items/cowbell')).toBeCloseTo(8.2);
    });

    test('dungeon token', () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 7, isOutlier: false });
        expect(expectedValueCalculator.getDropPrice('/items/sinister_token')).toBe(7);
    });

    test('cached container', () => {
        expectedValueCalculator.containerCache.set('/items/large_meteorite_cache', 555);
        expect(expectedValueCalculator.getDropPrice('/items/large_meteorite_cache')).toBe(555);
    });

    test('ordinary market item', () => {
        mockGetItemPrice.mockReturnValue(321);
        expect(expectedValueCalculator.getDropPrice('/items/log')).toBe(321);
    });

    test('unresolvable item returns null, not zero', () => {
        mockGetItemPrice.mockReturnValue(null);
        expect(expectedValueCalculator.getDropPrice('/items/unpriced')).toBeNull();
    });
});

describe('getDropBreakdown (regression - tax application unchanged by the resolveSellSideValue extraction)', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockGetInitClientData.mockReset();
        mockGetItemDetails.mockReset();
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        expectedValueCalculator.containerCache.clear();
    });

    test('applies market tax to tradeable drops but not to Coin', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [
                    { itemHrid: '/items/coin', dropRate: 1, minCount: 100, maxCount: 100 },
                    { itemHrid: '/items/cheese', dropRate: 0.5, minCount: 10, maxCount: 10 },
                ],
            },
        });
        mockGetItemDetails.mockImplementation((hrid) => ({
            name: hrid,
            isTradable: hrid !== '/items/coin',
            isOpenable: false,
        }));
        mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/cheese' ? 100 : null));

        const drops = expectedValueCalculator.getDropBreakdown('/items/test_chest');

        const coinDrop = drops.find((d) => d.itemHrid === '/items/coin');
        const cheeseDrop = drops.find((d) => d.itemHrid === '/items/cheese');

        expect(coinDrop.expectedValue).toBe(100); // 100 * 1 * 1, no tax
        expect(cheeseDrop.expectedValue).toBeCloseTo(0.5 * 10 * 100 * 0.96); // MARKET_TAX = 0.04
    });

    test('marks a drop with no price data as having no price data rather than a fake value', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/unpriced', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockReturnValue({ name: 'Unpriced', isTradable: true, isOpenable: false });
        mockGetItemPrice.mockReturnValue(null);

        const drops = expectedValueCalculator.getDropBreakdown('/items/test_chest');

        expect(drops[0].hasPriceData).toBe(false);
        expect(drops[0].expectedValue).toBe(0);
    });

    test('flags a drop with isOutlier when the market-data guard substituted its price', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockReturnValue({ name: 'Cheese', isTradable: true, isOpenable: false });
        mockGetItemPriceOutlierInfo.mockReturnValue({ value: 100, isOutlier: true });

        const drops = expectedValueCalculator.getDropBreakdown('/items/test_chest');

        expect(drops[0].isOutlier).toBe(true);
    });

    test('dungeon token drops pay market tax even when isTradable is omitted (real data shape)', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/sinister_token', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockReturnValue({ name: 'Sinister Token', isOpenable: false });
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 7, isOutlier: false });

        const drops = expectedValueCalculator.getDropBreakdown('/items/test_chest');

        // A token becomes gold only by selling the shop item it buys, and that sale is taxed
        expect(drops[0].expectedValue).toBeCloseTo(7 * 0.96);
    });

    test('calculateSingleContainer keeps the same needsTax basis when isTradable is omitted', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/sinister_token', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 7, isOutlier: false });

        expect(expectedValueCalculator.calculateSingleContainer('/items/test_chest')).toBeCloseTo(7 * 0.96);
    });
});

describe('getContainerTax', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        expectedValueCalculator.containerCache.clear();
        mockGetItemDetails.mockImplementation((hrid) => ({ name: hrid, isOpenable: false }));
        mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/cheese' ? 100 : null));
    });

    test('is the tax on the drops that are sold, and none on Coin', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [
                    { itemHrid: '/items/coin', dropRate: 1, minCount: 100, maxCount: 100 },
                    { itemHrid: '/items/cheese', dropRate: 0.5, minCount: 10, maxCount: 10 },
                ],
            },
        });

        const tax = expectedValueCalculator.getContainerTax('/items/test_chest');
        const ev = expectedValueCalculator.calculateSingleContainer('/items/test_chest');

        expect(tax).toBeCloseTo(0.5 * 10 * 100 * 0.04);
        // Expected value plus the tax in it is the value before tax
        expect(ev + tax).toBeCloseTo(100 + 0.5 * 10 * 100);
    });

    test('includes the tax inside a container it holds', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/inner_chest': [{ itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 }],
                '/items/outer_chest': [{ itemHrid: '/items/inner_chest', dropRate: 0.5, minCount: 2, maxCount: 2 }],
            },
        });
        expectedValueCalculator.calculateSingleContainer('/items/inner_chest');

        expect(expectedValueCalculator.getContainerTax('/items/outer_chest')).toBeCloseTo(0.5 * 2 * 100 * 0.04);
    });

    test('is 0 for something that is not a container', () => {
        mockGetInitClientData.mockReturnValue({ openableLootDropMap: {} });
        expect(expectedValueCalculator.getContainerTax('/items/cheese')).toBe(0);
    });
});

describe('getDropPriceInfo', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockGetItemPriceOutlierInfo.mockReset();
        expectedValueCalculator.containerCache.clear();
    });

    test('returns the resolved value and isOutlier flag together', () => {
        mockGetItemPriceOutlierInfo.mockReturnValue({ value: 42, isOutlier: true });
        expect(expectedValueCalculator.getDropPriceInfo('/items/cheese')).toEqual({
            value: 42,
            isOutlier: true,
            needsTax: true,
        });
    });

    test('returns a null value with isOutlier false when the drop is unresolvable', () => {
        mockGetItemPriceOutlierInfo.mockReturnValue({ value: null, isOutlier: false });
        expect(expectedValueCalculator.getDropPriceInfo('/items/unpriced')).toEqual({
            value: null,
            isOutlier: false,
            needsTax: false,
        });
    });
});

describe('calculateExpectedValue hasOutlierPrices aggregate', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        mockGetItemPriceOutlierInfo.mockReset();
        mockGetInitClientData.mockReset();
        mockGetItemDetails.mockReset();
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        expectedValueCalculator.containerCache.clear();
        expectedValueCalculator.isInitialized = true;
    });

    test('flags hasOutlierPrices true when any drop price was substituted', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockImplementation((hrid) =>
            hrid === '/items/test_chest'
                ? { name: 'Test Chest', isOpenable: true }
                : { name: 'Cheese', isTradable: true, isOpenable: false }
        );
        mockGetItemPriceOutlierInfo.mockReturnValue({ value: 100, isOutlier: true });

        const ev = expectedValueCalculator.calculateExpectedValue('/items/test_chest');

        expect(ev.hasOutlierPrices).toBe(true);
    });

    test('flags hasOutlierPrices false when no drop price was substituted', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockImplementation((hrid) =>
            hrid === '/items/test_chest'
                ? { name: 'Test Chest', isOpenable: true }
                : { name: 'Cheese', isTradable: true, isOpenable: false }
        );
        mockGetItemPriceOutlierInfo.mockReturnValue({ value: 100, isOutlier: false });

        const ev = expectedValueCalculator.calculateExpectedValue('/items/test_chest');

        expect(ev.hasOutlierPrices).toBe(false);
    });
});

describe('worker-path price map', () => {
    beforeEach(() => {
        mockGetItemPrice.mockReset();
        // Restore the delegating outlier-info wrapper - the hasOutlierPrices describe leaves a
        // hardcoded {value, isOutlier} return on it, which would leak into every unpriced drop.
        mockGetItemPriceOutlierInfo.mockReset();
        mockCalculateDungeonTokenValue.mockReset();
        mockGetSetting.mockReset().mockReturnValue(true);
        mockGetCustomPrice.mockReset().mockReturnValue(null);
        mockGetItemDetails.mockReset();
        mockCalculateEVBatch.mockReset();
        mockGetInitClientData.mockReset();
        // Same leak-guard for the indirect-chain resolvers - earlier describes leave hardcoded
        // returns on them inside test bodies.
        mockResolveShopRedemptionValue.mockReset();
        mockResolveCurrencyValue.mockReset();
        expectedValueCalculator.containerCache.clear();
    });

    test('buildPriceMap carries the needsTax contract with the real omitted-field data shape', () => {
        const initData = {
            openableLootDropMap: {
                '/items/test_chest': [
                    { itemHrid: '/items/sinister_token', dropRate: 1, minCount: 1, maxCount: 1 },
                    { itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 },
                    { itemHrid: '/items/coin', dropRate: 1, minCount: 1, maxCount: 1 },
                ],
            },
        };
        // Real data shape: isTradable is omitted entirely for untradeable items, never false.
        mockGetItemDetails.mockImplementation((hrid) => ({ name: hrid, isOpenable: false }));
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 7, isOutlier: false });
        mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/cheese' ? 100 : null));

        const priceMap = expectedValueCalculator.buildPriceMap(['/items/test_chest'], initData);

        expect(priceMap['/items/sinister_token']).toEqual({ price: 7, needsTax: true });
        expect(priceMap['/items/cheese']).toEqual({ price: 100, needsTax: true });
        expect(priceMap['/items/coin']).toEqual({ price: 1, needsTax: false });
    });

    test('calculateNestedContainers forwards the needsTax contract to the worker batch', async () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/test_chest': [{ itemHrid: '/items/sinister_token', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 7, isOutlier: false });
        mockCalculateEVBatch.mockResolvedValue([{ containerHrid: '/items/test_chest', ev: 7 }]);

        await expectedValueCalculator.calculateNestedContainers();

        const payload = mockCalculateEVBatch.mock.calls[0][0];
        expect(payload[0].priceMap['/items/sinister_token']).toEqual({ price: 7, needsTax: true });
    });

    test('buildPriceMap prices unpriced shop-currency drops through the indirect chain (worker convergence)', () => {
        const initData = {
            openableLootDropMap: {
                '/items/violet_gift': [{ itemHrid: '/items/task_token', dropRate: 0.1, minCount: 1, maxCount: 1 }],
            },
        };
        mockGetItemDetails.mockImplementation((hrid) => ({ name: hrid, isOpenable: false }));
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 500, isOutlier: false });

        const priceMap = expectedValueCalculator.buildPriceMap(['/items/violet_gift'], initData);

        expect(priceMap['/items/task_token']).toEqual({ price: 500, needsTax: false });
    });

    test('calculateSingleContainer prices unpriced shop-currency drops through the indirect chain (fallback path)', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/violet_gift': [{ itemHrid: '/items/task_token', dropRate: 1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemDetails.mockImplementation((hrid) => ({ name: hrid, isOpenable: false }));
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue({ value: 500, isOutlier: false });

        expect(expectedValueCalculator.calculateSingleContainer('/items/violet_gift')).toBe(500);
    });

    test('worker iterations converge task-token pricing through the chest EV cache (purple cow shape)', async () => {
        // Real bug shape: Violet Cow's Gift drops task tokens (worthless until priced), task chests
        // are bought with tokens and drop a market-priced gem. The chest EV feeds the token price,
        // which feeds the gift EV - resolved across the convergence iterations.
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/task_chest': [{ itemHrid: '/items/gem', dropRate: 1, minCount: 1, maxCount: 1 }],
                '/items/violet_gift': [{ itemHrid: '/items/task_token', dropRate: 0.1, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/gem' ? 40000 : null));
        mockResolveShopRedemptionValue.mockReturnValue(null);
        // Mirror the real chain math with a per-call implementation: token value = chest EV / 100
        // tokens, re-evaluated each iteration so the lookup sees the freshly updated cache.
        mockResolveCurrencyValue.mockImplementation((currencyHrid, opts) => {
            const chestEv = opts && opts.containerValueLookup ? opts.containerValueLookup('/items/task_chest') : 0;
            return chestEv > 0 ? { value: chestEv / 100, isOutlier: false } : null;
        });
        // Worker stub: the chest always nets 40000 from its gem; the gift recomputes from whatever
        // token price this iteration's priceMap carries.
        mockCalculateEVBatch.mockImplementation((containerData) =>
            Promise.resolve(
                containerData.map((c) => {
                    if (c.containerHrid === '/items/task_chest') {
                        return { containerHrid: c.containerHrid, ev: 40000 };
                    }
                    const tokenPrice = c.priceMap['/items/task_token'] ? c.priceMap['/items/task_token'].price : 0;
                    return { containerHrid: c.containerHrid, ev: tokenPrice > 0 ? 0.1 * tokenPrice : 0 };
                })
            )
        );

        await expectedValueCalculator.calculateNestedContainers();

        // Iteration 1 started from an empty cache: the token was still unpriced.
        const firstPayload = mockCalculateEVBatch.mock.calls[0][0];
        const firstGift = firstPayload.find((c) => c.containerHrid === '/items/violet_gift');
        expect(firstGift.priceMap['/items/task_token']).toEqual({ price: null, needsTax: false });

        // Fixed point: token = 40000 chest EV / 100 token cost = 400; gift = 10% of one token.
        const lastPayload = mockCalculateEVBatch.mock.calls[mockCalculateEVBatch.mock.calls.length - 1][0];
        const lastGift = lastPayload.find((c) => c.containerHrid === '/items/violet_gift');
        expect(lastGift.priceMap['/items/task_token']).toEqual({ price: 400, needsTax: false });
        expect(expectedValueCalculator.containerCache.get('/items/task_chest')).toBe(40000);
        expect(expectedValueCalculator.containerCache.get('/items/violet_gift')).toBe(40);
    });

    test('worker path keeps non-chain containers at market-only cached EVs (no accidental repricing)', async () => {
        // Invariance side of the review scope note: an unpriced drop with no shop-redemption or
        // special-currency chain must keep contributing nothing to background-cached EVs, exactly
        // as before allowIndirect was enabled on this path.
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/mixed_chest': [
                    { itemHrid: '/items/cheese', dropRate: 1, minCount: 1, maxCount: 1 },
                    { itemHrid: '/items/mystery_junk', dropRate: 0.5, minCount: 1, maxCount: 1 },
                ],
            },
        });
        mockGetItemPrice.mockImplementation((hrid) => (hrid === '/items/cheese' ? 100 : null));
        mockResolveShopRedemptionValue.mockReturnValue(null);
        mockResolveCurrencyValue.mockReturnValue(null);
        mockCalculateEVBatch.mockImplementation((containerData) =>
            Promise.resolve(
                containerData.map((c) => {
                    const cheese = c.priceMap['/items/cheese'];
                    return { containerHrid: c.containerHrid, ev: cheese && cheese.price > 0 ? cheese.price : 0 };
                })
            )
        );

        await expectedValueCalculator.calculateNestedContainers();

        const payload = mockCalculateEVBatch.mock.calls[0][0];
        const mixedChest = payload.find((c) => c.containerHrid === '/items/mixed_chest');
        expect(mixedChest.priceMap['/items/mystery_junk']).toEqual({ price: null, needsTax: false });
        expect(mixedChest.priceMap['/items/cheese']).toEqual({ price: 100, needsTax: true });
        expect(expectedValueCalculator.containerCache.get('/items/mixed_chest')).toBe(100);
    });

    test('worker path prices dropped shop-redemption items through the indirect chain (intentional scope change)', async () => {
        // Intentional side of the review scope note: before this change the background paths left
        // tier-1/2 drops unpriced (only the live Openable-Analytics display path priced them), so
        // enabling allowIndirect here retroactively raises cached EVs for containers holding such
        // drops. The PR body discloses this under "Consumer impact" - this test locks it in.
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/loot_chest': [{ itemHrid: '/items/seal', dropRate: 0.5, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue({ value: 300, isOutlier: false });
        mockResolveCurrencyValue.mockReturnValue(null);
        mockCalculateEVBatch.mockImplementation((containerData) =>
            Promise.resolve(
                containerData.map((c) => {
                    const seal = c.priceMap['/items/seal'];
                    return { containerHrid: c.containerHrid, ev: seal && seal.price > 0 ? 0.5 * seal.price : 0 };
                })
            )
        );

        await expectedValueCalculator.calculateNestedContainers();

        const payload = mockCalculateEVBatch.mock.calls[0][0];
        const lootChest = payload.find((c) => c.containerHrid === '/items/loot_chest');
        expect(lootChest.priceMap['/items/seal']).toEqual({ price: 300, needsTax: false });
        expect(expectedValueCalculator.containerCache.get('/items/loot_chest')).toBe(150);
    });

    test('fallback path prices dropped shop-redemption items identically to the worker path', () => {
        mockGetInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/loot_chest': [{ itemHrid: '/items/seal', dropRate: 0.5, minCount: 1, maxCount: 1 }],
            },
        });
        mockGetItemPrice.mockReturnValue(null);
        mockResolveShopRedemptionValue.mockReturnValue({ value: 300, isOutlier: false });
        mockResolveCurrencyValue.mockReturnValue(null);

        expect(expectedValueCalculator.calculateSingleContainer('/items/loot_chest')).toBe(150);
    });
});
