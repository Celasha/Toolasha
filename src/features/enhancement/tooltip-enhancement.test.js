/**
 * Tests for the enhancement tooltip's minimum-sell-price calculation
 */

import { describe, test, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import * as mathJs from 'mathjs';
import { MARKET_TAX } from '../../utils/profit-constants.js';
import config from '../../core/config.js';
import { calculateEnhancement } from '../../utils/enhancement-calculator.js';
import { calculateNetworthEnhancementStats } from '../../utils/networth-enhancement-worker.js';

beforeAll(() => {
    globalThis.math = mathJs;
});

const settingsMap = {};

vi.mock('../../core/config.js', () => ({
    default: {
        COLOR_TOOLTIP_INFO: '#2563eb',
        COLOR_TOOLTIP_PROFIT: '#047857',
        COLOR_TOOLTIP_LOSS: '#dc2626',
        COLOR_MIRROR: '#ffd700',
        // Mirrors the real config.js: keys that are settings rather than registered features are
        // not in its feature table, so it reports them enabled no matter what the setting says.
        // Settings must be read through getSetting below.
        isFeatureEnabled: () => true,
        // Boolean-only accessor, mirrors the real config.js: reads .isTrue, defaults to false.
        // A text-type setting has no .isTrue, so this must NOT be used to read its value.
        getSetting: vi.fn((key) => settingsMap[key]?.isTrue ?? false),
        // Value accessor for non-boolean settings, mirrors the real config.js: reads .value.
        getSettingValue: (key, defaultValue = null) => settingsMap[key]?.value ?? defaultValue,
    },
}));

const itemDetailMap = {};
let actionDetailMap = {};
let characterId = 1;
beforeEach(() => {
    // A new client payload replaces the static action map in DataManager.
    actionDetailMap = {};
    characterId = 1;
});
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({ itemDetailMap, actionDetailMap, shopItemDetailMap: {} }),
        getCurrentCharacterId: () => characterId,
        getItemDetails: (itemHrid) => itemDetailMap[itemHrid] || null,
        getEquipment: () => new Map(),
        getActionDrinkSlots: () => [],
    },
}));

const marketPrices = {};

vi.mock('../../utils/material-calculator.js', async (importOriginal) => ({
    ...(await importOriginal()),
    calculateArtisanBonus: () => 0,
}));

vi.mock('../../utils/market-data.js', () => ({
    getCustomPrice: vi.fn(() => null),
    getItemPrice: vi.fn(() => 0),
    getItemPrices: vi.fn(() => ({ ask: 400_000_000, bid: 390_000_000 })),
    getItemPriceOutlierInfo: vi.fn((itemHrid, { mode }) => {
        const price = marketPrices[itemHrid];
        return { value: price?.[mode] ?? null, isOutlier: price?.[mode + 'Outlier'] ?? false };
    }),
}));

vi.mock('../../api/marketplace.js', () => ({
    default: { getPrice: (itemHrid) => marketPrices[itemHrid], on: () => {} },
}));

const referenceValues = {};
vi.mock('../../api/market-values.js', () => ({
    default: { getValue: (itemHrid) => referenceValues[itemHrid] ?? null },
}));

import { getItemPrice, getItemPrices } from '../../utils/market-data.js';

const {
    buildEnhancementTooltipHTML,
    buildEnhancementMilestonesHTML,
    calculateMinimumSellPrice,
    calculatePerAttemptMaterialCost,
    calculateDirectEnhancementCost,
    calculateEnhancementPath,
    getRealisticBaseItemPrice,
    getProductionCost,
    getProductionChainTime,
    getCheapestProtectionPrice,
} = await import('./tooltip-enhancement.js');

function makeEnhancementData(overrides = {}) {
    return {
        itemHrid: '/items/test_item',
        targetLevel: 10,
        xpPerHour: null,
        totalExpectedXP: null,
        optimalStrategy: {
            protectFrom: 0,
            label: 'Never',
            expectedAttempts: 100,
            totalTime: 3600,
            baseCost: 1_000_000,
            baseAskPrice: 1_000_000,
            baseBidPrice: 900_000,
            baseAskIsCrafted: false,
            baseBidIsCrafted: false,
            materialCost: 4_000_000,
            materialBreakdown: [],
            protectionCost: 0,
            protectionItemHrid: null,
            protectionCount: 0,
            protectionAskPrice: 0,
            protectionBidPrice: 0,
            totalCost: 5_000_000,
            usedMirror: false,
            mirrorStartLevel: null,
            ...overrides,
        },
    };
}

describe('buildEnhancementTooltipHTML — minimum sell row', () => {
    beforeEach(() => {
        for (const key of Object.keys(settingsMap)) delete settingsMap[key];
    });

    test('reads the rate through getSettingValue, not getSetting (regression: getSetting only returns booleans)', () => {
        settingsMap.itemTooltip_enhancingHourlyRate = { value: '5000000' };
        settingsMap.itemTooltip_enhancingHourlyRateTax = { isTrue: false };

        const html = buildEnhancementTooltipHTML(makeEnhancementData());

        expect(html).toContain('Your rate:');
        expect(html).toContain('Minimum sell:');
    });

    test('hides the row entirely when the rate setting is blank', () => {
        settingsMap.itemTooltip_enhancingHourlyRate = { value: '' };

        const html = buildEnhancementTooltipHTML(makeEnhancementData());

        expect(html).not.toContain('Your rate:');
        expect(html).not.toContain('Minimum sell:');
    });

    test('hides the row entirely when the rate setting is unset', () => {
        const html = buildEnhancementTooltipHTML(makeEnhancementData());

        expect(html).not.toContain('Your rate:');
        expect(html).not.toContain('Minimum sell:');
    });

    test('distinguishes nearby billion-scale rates instead of rounding them all to the same label', () => {
        settingsMap.itemTooltip_enhancingHourlyRateTax = { isTrue: false };

        settingsMap.itemTooltip_enhancingHourlyRate = { value: '1200000000' };
        const html1200m = buildEnhancementTooltipHTML(makeEnhancementData());

        settingsMap.itemTooltip_enhancingHourlyRate = { value: '1250000000' };
        const html1250m = buildEnhancementTooltipHTML(makeEnhancementData());

        settingsMap.itemTooltip_enhancingHourlyRate = { value: '1290000000' };
        const html1290m = buildEnhancementTooltipHTML(makeEnhancementData());

        expect(html1200m).toContain('Your rate: 1.20B/hr');
        expect(html1250m).toContain('Your rate: 1.25B/hr');
        expect(html1290m).toContain('Your rate: 1.29B/hr');
    });
});

describe('calculateMinimumSellPrice', () => {
    test('returns total cost plus rate-for-time when tax is excluded', () => {
        // 1 hour of time at a 10M/hr rate on top of a 5M total cost
        const result = calculateMinimumSellPrice(5_000_000, 3600, 10_000_000, false);
        expect(result).toBe(15_000_000);
    });

    test('grosses up by the marketplace tax when included', () => {
        const breakeven = 15_000_000;
        const result = calculateMinimumSellPrice(5_000_000, 3600, 10_000_000, true);
        expect(result).toBeCloseTo(breakeven / (1 - MARKET_TAX), 5);
    });

    test('scales the rate contribution by fractional hours', () => {
        // 30 minutes at 10M/hr = 5M added to a 5M cost
        const result = calculateMinimumSellPrice(5_000_000, 1800, 10_000_000, false);
        expect(result).toBe(10_000_000);
    });

    test('returns just the total cost when hourly rate is zero', () => {
        const result = calculateMinimumSellPrice(5_000_000, 3600, 0, false);
        expect(result).toBe(5_000_000);
    });

    test('returns just the total cost when no time has elapsed', () => {
        const result = calculateMinimumSellPrice(5_000_000, 0, 10_000_000, false);
        expect(result).toBe(5_000_000);
    });
});

describe('calculatePerAttemptMaterialCost', () => {
    beforeEach(() => {
        for (const key of Object.keys(marketPrices)) delete marketPrices[key];
    });

    test('sums coin line items 1:1 and priced materials at ask, marking hasCost true', () => {
        marketPrices['/items/enhancing_essence'] = { ask: 1000, bid: 900 };
        const itemDetails = {
            enhancementCosts: [
                { itemHrid: '/items/coin', count: 5000 },
                { itemHrid: '/items/enhancing_essence', count: 3 },
            ],
        };

        const result = calculatePerAttemptMaterialCost(itemDetails);

        expect(result.cost).toBe(5000 + 3 * 1000);
        expect(result.hasCost).toBe(true);
        expect(result.costPartial).toBe(false);
        expect(result.isOutlier).toBe(false);
    });

    test('flags isOutlier when a priced material was substituted by the outlier guard', () => {
        marketPrices['/items/enhancing_essence'] = { ask: 1000, bid: 900, askOutlier: true };
        const itemDetails = {
            enhancementCosts: [{ itemHrid: '/items/enhancing_essence', count: 3 }],
        };

        const result = calculatePerAttemptMaterialCost(itemDetails);

        expect(result.isOutlier).toBe(true);
    });

    test('flags costPartial when a material has no ask price, without discarding priced materials', () => {
        marketPrices['/items/priced_material'] = { ask: 200, bid: 150 };
        const itemDetails = {
            enhancementCosts: [
                { itemHrid: '/items/priced_material', count: 2 },
                { itemHrid: '/items/unpriced_material', count: 1 },
            ],
        };

        const result = calculatePerAttemptMaterialCost(itemDetails);

        expect(result.cost).toBe(400);
        expect(result.hasCost).toBe(true);
        expect(result.costPartial).toBe(true);
    });

    test('returns a zero-cost, non-partial result when there are no enhancement costs', () => {
        const result = calculatePerAttemptMaterialCost({ enhancementCosts: [] });

        expect(result).toEqual({ cost: 0, hasCost: false, costPartial: false, isOutlier: false });
    });
});

describe('calculateDirectEnhancementCost - K->N direct Markov cost (TLA-041 / F-04)', () => {
    const enhancingParams = {
        enhancingLevel: 50,
        toolBonus: 0,
        speedBonus: 0,
        teas: { blessed: false },
        guzzlingBonus: 1,
    };

    beforeEach(() => {
        for (const key of Object.keys(marketPrices)) delete marketPrices[key];
        for (const key of Object.keys(itemDetailMap)) delete itemDetailMap[key];
        getItemPrices.mockReturnValue({ ask: 400_000_000, bid: 390_000_000 });
    });

    test('returns incomplete for an item with no enhancementCosts, never a fake zero', () => {
        itemDetailMap['/items/no_enh'] = { itemLevel: 1, enhancementCosts: [] };
        const result = calculateDirectEnhancementCost('/items/no_enh', 1, 4, enhancingParams);
        expect(result).toEqual({ cost: null, complete: false, protectFrom: null, isOutlier: false });
    });

    test('returns incomplete when a required material has no ask price, instead of a partial number', () => {
        itemDetailMap['/items/partial'] = {
            itemLevel: 1,
            enhancementCosts: [
                { itemHrid: '/items/coin', count: 10 },
                { itemHrid: '/items/unpriced', count: 1 },
            ],
        };
        const result = calculateDirectEnhancementCost('/items/partial', 1, 4, enhancingParams);
        expect(result).toEqual({ cost: null, complete: false, protectFrom: null, isOutlier: false });
    });

    test('F-04: uses calculateEnhancement with startLevel set directly, never defaulting to a 0-based computation', () => {
        marketPrices['/items/mat'] = { ask: 1000, bid: 900 };
        itemDetailMap['/items/testitem'] = {
            itemLevel: 1,
            enhancementCosts: [{ itemHrid: '/items/mat', count: 1 }],
        };

        const direct = calculateDirectEnhancementCost('/items/testitem', 1, 4, enhancingParams);
        expect(direct.complete).toBe(true);

        const baseParams = {
            enhancingLevel: enhancingParams.enhancingLevel,
            toolBonus: 0,
            speedBonus: 0,
            itemLevel: 1,
            targetLevel: 4,
            protectFrom: direct.protectFrom,
            blessedTea: false,
            guzzlingBonus: 1,
        };
        const attemptsFromK = calculateEnhancement({ ...baseParams, startLevel: 1 }).attempts;
        const attemptsFrom0 = calculateEnhancement({ ...baseParams, startLevel: 0 }).attempts;

        // startLevel actually changes the answer - ruling out a bug where it's silently ignored.
        expect(attemptsFromK).not.toBeCloseTo(attemptsFrom0, 2);

        // The function's result matches the real startLevel=K computation, never the startLevel=0 one.
        expect(direct.cost).toBeCloseTo(1000 * attemptsFromK, 5);
        expect(direct.cost).not.toBeCloseTo(1000 * attemptsFrom0, 0);
    });

    test('sweeps protectFrom and reports the winning strategy alongside the cost', () => {
        marketPrices['/items/mat'] = { ask: 1000, bid: 900 };
        itemDetailMap['/items/testitem'] = {
            itemLevel: 1,
            enhancementCosts: [{ itemHrid: '/items/mat', count: 1 }],
        };

        const expensive = calculateDirectEnhancementCost('/items/testitem', 1, 4, enhancingParams);
        expect(expensive).toMatchObject({ complete: true, protectFrom: 0, isOutlier: false });
        getItemPrices.mockReturnValue({ ask: 1, bid: 1 });
        const cheap = calculateDirectEnhancementCost('/items/testitem', 1, 4, enhancingParams);
        expect(cheap).toMatchObject({ complete: true, protectFrom: 2, isOutlier: false });
        expect(cheap.cost).toBeGreaterThan(0);
        expect(cheap.cost).toBeLessThan(expensive.cost);
    });

    test('propagates isOutlier from the per-attempt material cost', () => {
        marketPrices['/items/mat'] = { ask: 1000, bid: 900, askOutlier: true };
        itemDetailMap['/items/testitem'] = {
            itemLevel: 1,
            enhancementCosts: [{ itemHrid: '/items/mat', count: 1 }],
        };

        const result = calculateDirectEnhancementCost('/items/testitem', 1, 4, enhancingParams);
        expect(result.complete).toBe(true);
        expect(result.isOutlier).toBe(true);
    });

    test('a protection-requiring strategy with no priceable protection item is excluded, not zero-substituted', () => {
        marketPrices['/items/mat'] = { ask: 1000, bid: 900 };
        itemDetailMap['/items/testitem'] = {
            itemLevel: 1,
            enhancementCosts: [{ itemHrid: '/items/mat', count: 1 }],
            protectionItemHrids: [],
        };
        // No positive price anywhere -> getCheapestProtectionPrice resolves to 0 for every
        // candidate, so every protectFrom>0 strategy must be excluded, leaving only protectFrom=0.
        getItemPrices.mockReturnValue({ ask: 0, bid: 0 });

        const result = calculateDirectEnhancementCost('/items/testitem', 1, 4, enhancingParams);
        expect(result.complete).toBe(true);
        expect(result.protectFrom).toBe(0);
    });

    test('F-08 (Option B): a temporary Blessed Tea setup changes the expected cost, but its own purchase price is never added', () => {
        marketPrices['/items/mat'] = { ask: 1000, bid: 900 };
        itemDetailMap['/items/testitem'] = {
            itemLevel: 1,
            enhancementCosts: [{ itemHrid: '/items/mat', count: 1 }],
        };

        const withoutBlessed = calculateDirectEnhancementCost('/items/testitem', 1, 4, {
            ...enhancingParams,
            teas: { blessed: false },
        });
        const blessedOnly = calculateDirectEnhancementCost('/items/testitem', 1, 4, {
            ...enhancingParams,
            teas: { blessed: true },
        });
        expect(blessedOnly.complete).toBe(true);
        expect(blessedOnly.cost).not.toBeCloseTo(withoutBlessed.cost, 5);
        const withBlessed = calculateDirectEnhancementCost('/items/testitem', 1, 4, {
            ...enhancingParams,
            teas: { blessed: true },
            guzzlingBonus: 2, // scales the blessed-tea skip chance, making the effect measurable
        });

        expect(withoutBlessed.complete).toBe(true);
        expect(withBlessed.complete).toBe(true);
        // The setup measurably changes the expected math...
        expect(withBlessed.cost).not.toBeCloseTo(blessedOnly.cost, 5);
        // ...but the cost is still built purely from enhancementCosts materials (1000/attempt) -
        // no separate line item for the Blessed Tea's own purchase price was ever added, since
        // this function never reads/prices any tea item at all.
        marketPrices['/items/blessed_tea'] = { ask: 999_999_999, bid: 999_999_999 };
        const withBlessedAgain = calculateDirectEnhancementCost('/items/testitem', 1, 4, {
            ...enhancingParams,
            teas: { blessed: true },
            guzzlingBonus: 2,
        });
        expect(withBlessedAgain.cost).toBeCloseTo(withBlessed.cost, 5);
    });
});

describe('getRealisticBaseItemPrice - reference market value fallback', () => {
    test('uses the reference market value when there is no live ask/bid and no computable recipe', () => {
        getItemPrices.mockReturnValueOnce(null);
        referenceValues['/items/loot_only_item'] = 12345;

        expect(getRealisticBaseItemPrice('/items/loot_only_item')).toBe(12345);
    });

    test('returns 0 when neither live price, production cost, nor reference value is available', () => {
        getItemPrices.mockReturnValueOnce(null);

        expect(getRealisticBaseItemPrice('/items/totally_unpriced_item')).toBe(0);
    });

    test('still prefers a live ask price over the reference value when both exist', () => {
        getItemPrices.mockReturnValueOnce({ ask: 500, bid: 480 });
        referenceValues['/items/liquid_item'] = 99999;

        expect(getRealisticBaseItemPrice('/items/liquid_item')).toBe(500);
    });
});

describe('getRealisticBaseItemPrice - untradable capes', () => {
    const BASE_CAPE = '/items/chance_cape';
    const REFINED_CAPE = '/items/chance_cape_refined';
    const SHARD = '/items/labyrinth_refinement_shard';
    const MIRROR = '/items/mirror_of_protection';

    beforeEach(() => {
        itemDetailMap[BASE_CAPE] = { name: 'Chance Cape', isTradable: null };
        itemDetailMap[REFINED_CAPE] = { name: 'Chance Cape (Refined)', isTradable: null };
        actionDetailMap['/actions/tailoring/chance_cape_refined'] = {
            type: '/action_types/tailoring',
            outputItems: [{ itemHrid: REFINED_CAPE, count: 1 }],
            inputItems: [{ itemHrid: SHARD, count: 100 }],
            upgradeItemHrid: BASE_CAPE,
        };
        getItemPrices.mockReturnValue(null);
        getItemPrice.mockImplementation((hrid) => ({ [SHARD]: 1000, [MIRROR]: 9_500_000 })[hrid] ?? 0);
    });

    afterEach(() => {
        delete settingsMap.untradableCapeBaseValue;
        delete actionDetailMap['/actions/tailoring/chance_cape_refined'];
        getItemPrices.mockReset().mockReturnValue({ ask: 400_000_000, bid: 390_000_000 });
        getItemPrice.mockReset().mockReturnValue(0);
    });

    test('a base cape is worth nothing by default', () => {
        expect(getRealisticBaseItemPrice(BASE_CAPE)).toBe(0);
    });

    test('a base cape copies the Mirror of Protection price when the setting says so', () => {
        settingsMap.untradableCapeBaseValue = { value: 'mirror' };

        expect(getRealisticBaseItemPrice(BASE_CAPE)).toBe(9_500_000);
    });

    test('a refined cape costs its shards plus the base cape value', () => {
        expect(getRealisticBaseItemPrice(REFINED_CAPE)).toBe(100 * 1000);

        settingsMap.untradableCapeBaseValue = { value: 'mirror' };

        expect(getRealisticBaseItemPrice(REFINED_CAPE)).toBe(100 * 1000 + 9_500_000);
    });

    test('an ordinary unpriced item is unaffected by the cape setting', () => {
        settingsMap.untradableCapeBaseValue = { value: 'mirror' };

        expect(getRealisticBaseItemPrice('/items/totally_unpriced_item')).toBe(0);
    });
});

describe("calculateEnhancementPath - refined item Philosopher's Mirror fodder species (regression)", () => {
    const calcPath = calculateEnhancementPath;

    const enhancingConfig = {
        enhancingLevel: 300,
        houseLevel: 8,
        toolBonus: 0,
        speedBonus: 0,
        teas: { blessed: false },
        guzzlingBonus: 1,
    };

    beforeEach(() => {
        for (const key of Object.keys(itemDetailMap)) delete itemDetailMap[key];
        for (const key of Object.keys(marketPrices)) delete marketPrices[key];

        itemDetailMap['/items/furious_spear'] = {
            name: 'Furious Spear',
            itemLevel: 95,
            enhancementCosts: [{ itemHrid: '/items/coin', count: 100 }],
        };
        itemDetailMap['/items/furious_spear_refined'] = {
            name: 'Furious Spear (R)',
            itemLevel: 95,
            enhancementCosts: [{ itemHrid: '/items/coin', count: 100 }],
            baseItemHrids: ['/items/furious_spear'],
        };
        itemDetailMap['/items/philosophers_mirror'] = { name: "Philosopher's Mirror" };

        // Non-refined spear is cheap; refined spear's own copies are far pricier - this price gap
        // is what should make the Mirror strategy prefer non-refined fodder over refined fodder.
        marketPrices['/items/furious_spear'] = {};
        marketPrices['/items/furious_spear_refined'] = {};
        marketPrices['/items/philosophers_mirror'] = { ask: 10_000_000, bid: 9_000_000 };

        getItemPrices.mockImplementation((hrid, level) => {
            if (hrid === '/items/furious_spear') {
                if (level === 13) return { ask: 13_000_000, bid: 12_000_000 };
                return level === 0 ? { ask: 1_000_000, bid: 900_000 } : null;
            }
            if (hrid === '/items/furious_spear_refined') {
                if (level === 14) return { ask: 21_000_000, bid: 20_000_000 };
                return level === 0 ? { ask: 50_000_000, bid: 48_000_000 } : null;
            }
            if (hrid === '/items/philosophers_mirror') {
                return { ask: 10_000_000, bid: 9_000_000 };
            }
            return { ask: 400_000_000, bid: 390_000_000 };
        });
    });

    test('ordinary mirror cascades count every combination, including the final one', () => {
        const hrid = '/items/furious_spear';
        const stats = calculateNetworthEnhancementStats({
            itemLevel: 95,
            targetLevel: 20,
            enhancementParams: enhancingConfig,
        });
        // With this quote, +14 is the first combine. Each higher tier combines the two preceding tiers.
        for (const [level, mirrorCount] of [
            [14, 1],
            [15, 2],
            [16, 4],
            [20, 33],
        ]) {
            const strategy = calcPath(hrid, level, enhancingConfig, stats).optimalStrategy;
            expect(strategy).toMatchObject({
                usedMirror: true,
                mirrorStartLevel: 14,
                mirrorCount,
                philosopherMirrorCost: 10_000_000 * mirrorCount,
            });
        }
    });

    test('a refined item mirror-protected at the final step consumes NON-refined fodder, not a refined copy', () => {
        const result = calcPath('/items/furious_spear_refined', 15, enhancingConfig);

        expect(result).not.toBeNull();
        expect(result.optimalStrategy.usedMirror).toBe(true);

        const fodderRow = result.optimalStrategy.consumedItems.find((item) => item.level === 13);
        expect(fodderRow).toBeDefined();
        expect(fodderRow.hrid).toBe('/items/furious_spear'); // non-refined, not furious_spear_refined

        const primaryRow = result.optimalStrategy.consumedItems.find((item) => item.level === 14);
        expect(primaryRow).toBeDefined();
        expect(primaryRow.hrid).toBe('/items/furious_spear_refined'); // the item actually being enhanced
    });

    test('worker statistics give the same result for refined Mirror fodder at a different item level', () => {
        itemDetailMap['/items/furious_spear'].itemLevel = 80;
        const params = { ...enhancingConfig, teas: { blessed: true } };
        const expected = calcPath('/items/furious_spear_refined', 15, params);
        expect(expected.optimalStrategy.usedMirror).toBe(true);

        const stats = calculateNetworthEnhancementStats({
            itemLevel: 95,
            targetLevel: 15,
            fodderItemLevel: 80,
            enhancementParams: params,
        });
        expect(calcPath('/items/furious_spear_refined', 15, params, stats)).toEqual(expected);
    });

    test('the rendered materials table prices the fodder row off the non-refined market, not the refined one', () => {
        const pathResult = calcPath('/items/furious_spear_refined', 15, enhancingConfig);
        const html = buildEnhancementTooltipHTML({
            itemHrid: '/items/furious_spear_refined',
            targetLevel: 15,
            optimalStrategy: pathResult.optimalStrategy,
            xpPerHour: null,
            totalExpectedXP: null,
        });

        expect(tooltipRow(html, 'Furious Spear +13')).toEqual(['Furious Spear +13', '1', '13.00M', '12.00M']);
        expect(tooltipRow(html, 'Furious Spear (R) +14')).toEqual(['Furious Spear (R) +14', '1', '21.00M', '20.00M']);
    });
});

describe('calculateEnhancementPath - strategy pricing', () => {
    test('prices a +20 item once per HRID and matches the exact protection and material costs', () => {
        const hrid = '/items/hoisted_sword';
        const material = '/items/enhancement_material';
        const protection = '/items/extra_protection';
        const mirror = '/items/mirror_of_protection';
        const philosophersMirror = '/items/philosophers_mirror';
        const params = { enhancingLevel: 75, toolBonus: 5, speedBonus: 3, teas: { blessed: true }, guzzlingBonus: 1.2 };
        itemDetailMap[hrid] = {
            name: 'Sword',
            itemLevel: 50,
            enhancementCosts: [
                { itemHrid: material, count: 2 },
                { itemHrid: '/items/coin', count: 25 },
            ],
            protectionItemHrids: [protection],
        };
        itemDetailMap[material] = { name: 'Material' };
        getItemPrices.mockClear().mockImplementation(
            (itemHrid) =>
                ({
                    [hrid]: { ask: 1000, bid: 500 },
                    [material]: { ask: 100, bid: 90, askOutlier: true, bidOutlier: false },
                    [protection]: { ask: 10, bid: 9 },
                    [mirror]: { ask: 20, bid: 19 },
                })[itemHrid]
        );
        config.getSetting.mockClear();

        const candidates = [0, ...Array.from({ length: 19 }, (_, i) => i + 2)].map((protectFrom) => {
            const stats = calculateEnhancement({
                ...params,
                targetLevel: 20,
                itemLevel: 50,
                blessedTea: true,
                protectFrom,
            });
            return { protectFrom, stats, cost: 1000 + 225 * stats.attempts + 10 * stats.protectionCount };
        });
        const best = candidates.reduce((a, b) => (b.cost < a.cost ? b : a));
        const result = calculateEnhancementPath(hrid, 20, params);
        expect(best.stats.protectionCount).toBeGreaterThan(0);
        expect(result.optimalStrategy).toMatchObject({
            protectFrom: best.protectFrom,
            expectedAttempts: best.stats.attempts,
            totalTime: best.stats.totalTime,
            totalCost: best.cost,
            baseAskPrice: 1000,
            baseBidPrice: 500,
            materialCost: 225 * best.stats.attempts,
            protectionCount: best.stats.protectionCount,
            protectionItemHrid: protection,
            protectionAskPrice: 10,
            protectionBidPrice: 9,
            usedMirror: false,
        });
        expect(result.optimalStrategy.materialBreakdown[0]).toEqual({
            itemHrid: material,
            name: 'Material',
            countPerAction: 2,
            totalQuantity: 2 * best.stats.attempts,
            unitPrice: 100,
            bidPrice: 90,
            totalCost: 100 * (2 * best.stats.attempts),
            askOutlier: true,
            bidOutlier: false,
        });
        expect(getItemPrices.mock.calls.map(([itemHrid]) => itemHrid)).toEqual([
            material,
            hrid,
            mirror,
            protection,
            philosophersMirror,
        ]);
        expect(config.getSetting.mock.calls.filter(([key]) => key === 'enhanceSim_baseItemCraftingCost')).toHaveLength(
            1
        );

        const workerStats = calculateNetworthEnhancementStats({
            itemLevel: 50,
            targetLevel: 20,
            enhancementParams: params,
        });
        vi.stubGlobal('math', undefined); // The worker result must not rerun Markov math on the main thread.
        try {
            expect(calculateEnhancementPath(hrid, 20, params, workerStats)).toEqual(result);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

function tooltipRow(html, name) {
    const rows = html
        .split('</tr>')
        .map((row) =>
            Array.from(row.matchAll(/<td[^>]*>(.*?)<\/td>/gs), (match) => match[1].replace(/<[^>]+>/g, '').trim())
        );
    return rows.find((row) => row[0] === name);
}
describe('buildEnhancementTooltipHTML - outlier warning icons', () => {
    test('flags the base item row when the base price was substituted', () => {
        const html = buildEnhancementTooltipHTML(makeEnhancementData({ baseAskOutlier: true, baseBidOutlier: false }));

        const row = tooltipRow(html, 'Base Item');
        expect(row[2]).toContain('⚠');
        expect(row[3]).not.toContain('⚠');
    });

    test('does not show the icon anywhere when nothing was flagged', () => {
        const html = buildEnhancementTooltipHTML(makeEnhancementData());

        expect(html).not.toContain('⚠');
    });

    test('flags a material row independently of the base/protection rows', () => {
        const html = buildEnhancementTooltipHTML(
            makeEnhancementData({
                materialBreakdown: [
                    {
                        itemHrid: '/items/widget',
                        name: 'Widget',
                        totalQuantity: 2,
                        unitPrice: 100,
                        bidPrice: 90,
                        askOutlier: true,
                        bidOutlier: false,
                    },
                ],
            })
        );

        expect(html).toContain('Widget');
        const widgetRowStart = html.indexOf('Widget');
        expect(html.slice(widgetRowStart, widgetRowStart + 400)).toContain('⚠');
    });

    test('flags the protection row via protectionBidOutlier', () => {
        const html = buildEnhancementTooltipHTML(
            makeEnhancementData({
                protectionCost: 1000,
                protectionCount: 1,
                protectionAskPrice: 1000,
                protectionBidPrice: 900,
                protectionBidOutlier: true,
            })
        );

        const row = tooltipRow(html, 'Protection');
        expect(row[2]).not.toContain('⚠');
        expect(row[3]).toContain('⚠');
    });

    test('the total row is flagged whenever any contributing row is flagged', () => {
        const html = buildEnhancementTooltipHTML(makeEnhancementData({ baseAskOutlier: true }));

        const totalLabelIndex = html.indexOf('Total');
        expect(html.slice(totalLabelIndex, totalLabelIndex + 400)).toContain('⚠');
    });
});

describe('buildEnhancementTooltipHTML - Crafting Cost / Enhancing Cost subtotals', () => {
    test('splits the base item cost from the materials+protection cost, instead of one combined total', () => {
        const html = buildEnhancementTooltipHTML(
            makeEnhancementData({
                baseAskPrice: 1_000_000,
                baseBidPrice: 900_000,
                materialBreakdown: [
                    {
                        itemHrid: '/items/mat',
                        name: 'Mat',
                        totalQuantity: 10,
                        unitPrice: 200_000,
                        bidPrice: 180_000,
                        askOutlier: false,
                        bidOutlier: false,
                    },
                ],
            })
        );

        const craftingIndex = html.indexOf('Crafting Cost');
        const enhancingIndex = html.indexOf('Enhancing Cost');
        expect(craftingIndex).toBeGreaterThan(-1);
        expect(enhancingIndex).toBeGreaterThan(-1);

        // Crafting Cost == the base item's own ask/bid price (1.00M / 900.00K).
        expect(html.slice(craftingIndex, craftingIndex + 200)).toContain('1.00M');
        expect(html.slice(craftingIndex, craftingIndex + 200)).toContain('900.00K');

        // Enhancing Cost == materials only (10 * 200K ask / 10 * 180K bid), excluding the base item.
        expect(html.slice(enhancingIndex, enhancingIndex + 200)).toContain('2.00M');
        expect(html.slice(enhancingIndex, enhancingIndex + 200)).toContain('1.80M');
    });

    test('does not add the subtotal split to the mirror-optimized breakdown (no separate base item there)', () => {
        const html = buildEnhancementTooltipHTML(
            makeEnhancementData({
                usedMirror: true,
                mirrorStartLevel: 10,
                baseCost: 0,
                materialCost: 0,
                protectionCost: 0,
                consumedItemsCost: 2_000_000,
                philosopherMirrorCost: 500_000,
                totalCost: 2_500_000,
                consumedItems: [
                    { hrid: '/items/test_item', level: 9, quantity: 1, costEach: 1_500_000, totalCost: 1_500_000 },
                    { hrid: '/items/test_item', level: 8, quantity: 1, costEach: 500_000, totalCost: 500_000 },
                ],
                mirrorCount: 1,
                consumedItemHrid: '/items/test_item',
            })
        );

        expect(html).toContain('/items/test_item +9');
        expect(html).not.toContain('Crafting Cost');
        expect(html).not.toContain('Enhancing Cost');
    });
});

describe('buildEnhancementMilestonesHTML - Craft Cost / Enhance Cost columns (item tooltip craft cost)', () => {
    const enhancingConfig = {
        enhancingLevel: 300,
        houseLevel: 8,
        toolBonus: 0,
        speedBonus: 0,
        teas: { blessed: false },
        guzzlingBonus: 1,
    };

    beforeEach(() => {
        for (const key of Object.keys(itemDetailMap)) delete itemDetailMap[key];
        for (const key of Object.keys(marketPrices)) delete marketPrices[key];
        for (const key of Object.keys(settingsMap)) delete settingsMap[key];

        settingsMap.enhanceSim_baseItemCraftingCost = { isTrue: true };
        settingsMap.itemTooltip_prices = { isTrue: false };

        // ore -> alloy -> gadget_body: a 2-tier chain where buying the base item or its
        // immediate input outright is far pricier than crafting all the way down to ore.
        itemDetailMap['/items/ore'] = { name: 'Ore', itemLevel: 1, isTradable: true };
        itemDetailMap['/items/alloy'] = { name: 'Alloy', itemLevel: 1, isTradable: true };
        itemDetailMap['/items/gadget_body'] = {
            name: 'Gadget Body',
            itemLevel: 1,
            isTradable: true,
            enhancementCosts: [{ itemHrid: '/items/coin', count: 1 }],
        };

        actionDetailMap['/actions/crafting/alloy'] = {
            type: '/action_types/crafting',
            category: '/action_categories/crafting/alloy',
            inputItems: [{ itemHrid: '/items/ore', count: 1 }],
            outputItems: [{ itemHrid: '/items/alloy', count: 1 }],
        };
        actionDetailMap['/actions/crafting/gadget_body'] = {
            type: '/action_types/crafting',
            category: '/action_categories/crafting/gadget',
            inputItems: [{ itemHrid: '/items/alloy', count: 1 }],
            outputItems: [{ itemHrid: '/items/gadget_body', count: 1 }],
        };

        marketPrices['/items/ore'] = { ask: 10, bid: 9 };
        marketPrices['/items/alloy'] = { ask: 1000, bid: 900 };
        marketPrices['/items/gadget_body'] = { ask: 5_000_000, bid: 4_900_000 };

        getItemPrices.mockImplementation((hrid) => marketPrices[hrid] ?? null);
    });

    test('prices the base item exactly as the item tooltip does: direct inputs at market, no deeper recursion', () => {
        const result = calculateEnhancementPath('/items/gadget_body', 1, enhancingConfig);

        expect(result).not.toBeNull();
        // One craft step: the alloy input is priced at its market ask (1000), not crafted down to
        // ore (10), so the number matches the item tooltip's PROFIT total.
        expect(result.optimalStrategy.baseAskPrice).toBeCloseTo(1000, 5);
        expect(result.optimalStrategy.baseAskIsCrafted).toBe(true);
    });

    test('crafts sub-materials when the tooltip craft cost includes them', () => {
        settingsMap.itemTooltip_craftCostSubMaterials = { isTrue: true };

        const result = calculateEnhancementPath('/items/gadget_body', 1, enhancingConfig);

        // Craft gadget_body from alloy and craft alloy from ore (10), instead of buying alloy (1000).
        expect(result.optimalStrategy.baseAskPrice).toBeCloseTo(10, 5);
        expect(result.optimalStrategy.baseAskIsCrafted).toBe(true);
    });

    test('uses the market ask for the base item when the crafting cost setting is off', () => {
        settingsMap.enhanceSim_baseItemCraftingCost = { isTrue: false };

        const result = calculateEnhancementPath('/items/gadget_body', 1, enhancingConfig);

        expect(result.optimalStrategy.baseAskPrice).toBe(5_000_000);
        expect(result.optimalStrategy.baseAskIsCrafted).toBe(false);
    });

    test('splits Craft Cost from Enhance Cost per milestone row, instead of one combined Cost column', () => {
        const html = buildEnhancementMilestonesHTML('/items/gadget_body', enhancingConfig);

        expect(html).not.toBe('');
        expect(html).toContain('Craft Cost');
        expect(html).toContain('Enhance Cost');
        expect(html).not.toContain('>Cost<');

        // The craft leg should stay pinned at the 1000 cost at every milestone level, since the
        // base item's own cost doesn't change with target level.
        for (const level of ['+5', '+7', '+10', '+12']) expect(tooltipRow(html, level)[1]).toBe('1.00K');
    });
});

describe('getCheapestProtectionPrice - crafting cost for a copy of the item itself', () => {
    beforeEach(() => {
        for (const key of Object.keys(itemDetailMap)) delete itemDetailMap[key];
        for (const key of Object.keys(marketPrices)) delete marketPrices[key];
        for (const key of Object.keys(settingsMap)) delete settingsMap[key];

        itemDetailMap['/items/ore'] = { name: 'Ore', itemLevel: 1, isTradable: true };
        itemDetailMap['/items/gadget_body'] = { name: 'Gadget Body', itemLevel: 1, isTradable: true };
        actionDetailMap['/actions/crafting/gadget_body'] = {
            type: '/action_types/crafting',
            category: '/action_categories/crafting/gadget',
            inputItems: [{ itemHrid: '/items/ore', count: 100 }],
            outputItems: [{ itemHrid: '/items/gadget_body', count: 1 }],
        };
        marketPrices['/items/ore'] = { ask: 10, bid: 9 };
        marketPrices['/items/gadget_body'] = { ask: 5000, bid: 4900 };
        getItemPrices.mockImplementation((hrid) => marketPrices[hrid] ?? null);
    });

    test('buys the copy at market by default', () => {
        const result = getCheapestProtectionPrice('/items/gadget_body');

        expect(result).toMatchObject({ price: 5000, itemHrid: '/items/gadget_body', isCrafted: false });
    });

    test('prices the copy at its crafting cost when that is cheaper and the option is on', () => {
        const result = getCheapestProtectionPrice('/items/gadget_body', { useCraftingCost: true });

        expect(result).toMatchObject({ price: 1000, itemHrid: '/items/gadget_body', isCrafted: true });
    });

    test('keeps the market price when crafting is dearer', () => {
        itemDetailMap['/items/pricey_body'] = { name: 'Pricey Body', itemLevel: 1, isTradable: true };
        actionDetailMap['/actions/crafting/pricey_body'] = {
            type: '/action_types/crafting',
            category: '/action_categories/crafting/gadget',
            inputItems: [{ itemHrid: '/items/ore', count: 1000 }],
            outputItems: [{ itemHrid: '/items/pricey_body', count: 1 }],
        };
        marketPrices['/items/pricey_body'] = { ask: 5000, bid: 4900 };

        const result = getCheapestProtectionPrice('/items/pricey_body', { useCraftingCost: true });

        expect(result).toMatchObject({ price: 5000, isCrafted: false });
    });

    test('Mirror of Protection still wins when it is cheaper than the crafted copy', () => {
        itemDetailMap['/items/mirror_of_protection'] = { name: 'Mirror of Protection', itemLevel: 1, isTradable: true };
        marketPrices['/items/mirror_of_protection'] = { ask: 500, bid: 450 };

        const result = getCheapestProtectionPrice('/items/gadget_body', { useCraftingCost: true });

        expect(result).toMatchObject({ price: 500, itemHrid: '/items/mirror_of_protection', isCrafted: false });
    });
});

test('cached production cost and chain time follow a new client map and character', () => {
    const itemHrid = '/items/changing_recipe';
    itemDetailMap[itemHrid] = { name: 'Changing recipe' };
    const recipe = (units) => ({
        first: { outputItems: [{ itemHrid: 'different' }, { itemHrid }], baseTimeCost: 123e9 },
        second: {
            outputItems: [{ itemHrid }],
            inputItems: [{ itemHrid: '/items/test_material', count: units }],
            baseTimeCost: units * 1e9,
        },
    });
    actionDetailMap = recipe(2);
    getItemPrice.mockReturnValue(10);
    expect(getProductionCost(itemHrid)).toBe(20);
    expect(getProductionChainTime(itemHrid)).toBe(2);
    actionDetailMap = recipe(3);
    expect(getProductionCost(itemHrid)).toBe(30);
    expect(getProductionChainTime(itemHrid)).toBe(3);
    itemDetailMap['/items/upgrade'] = { name: 'Upgrade' };
    actionDetailMap.first = {
        outputItems: [{ itemHrid: '/items/upgrade' }],
        inputItems: [{ itemHrid: '/items/test_material', count: 1 }],
        baseTimeCost: 4e9,
    };
    actionDetailMap.second.upgradeItemHrid = '/items/upgrade';
    actionDetailMap = { ...actionDetailMap };
    getItemPrice.mockImplementation((hrid) => (hrid === '/items/upgrade' ? 50 : 10));
    expect(getProductionChainTime(itemHrid)).toBe(7);
    characterId = 2;
    getItemPrice.mockReturnValue(5);
    expect(getProductionChainTime(itemHrid)).toBe(3);
    expect(getProductionCost(itemHrid)).toBe(20);
});
