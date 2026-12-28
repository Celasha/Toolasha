import { describe, test, expect, vi, beforeEach } from 'vitest';
vi.mock('../../../core/config.js', () => ({ default: { getSetting: vi.fn() } }));
const { default: config } = await import('../../../core/config.js');

vi.mock('../../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn(() => ({ isTradable: true })),
        getInitClientData: vi.fn(),
    },
}));
vi.mock('../../market/expected-value-calculator.js', () => ({
    default: {
        resolveSellSideValue: vi.fn(),
    },
}));

const { default: dataManager } = await import('../../../core/data-manager.js');
const { default: expectedValueCalculator } = await import('../../market/expected-value-calculator.js');
const { calculatePerOpeningVariance, calculateIncomeStdDev } = await import('./openable-analytics-variance.js');

beforeEach(() => {
    vi.clearAllMocks();
    config.getSetting.mockReturnValue(true);
    dataManager.getItemDetails.mockReturnValue({ isTradable: true });
    dataManager.getInitClientData.mockReturnValue({ openableLootDropMap: {} });
});

describe('calculatePerOpeningVariance', () => {
    test('returns null when the container has no drop table to model', () => {
        expect(calculatePerOpeningVariance('/items/unknown_box')).toBeNull();
    });

    test('a guaranteed drop with a fixed count contributes zero variance', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 1, minCount: 5, maxCount: 5 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 10, needsTax: true });

        expect(calculatePerOpeningVariance('/items/box')).toBe(0);
    });

    test('a coin-flip drop with a fixed count contributes variance from the Bernoulli occurrence, taxed', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, needsTax: true });

        // perUnit = 100 * 0.96 = 96; Var = 96^2 * (0.5*0 + 0.5*0.5*10^2) = 9216 * 25 = 230400
        expect(calculatePerOpeningVariance('/items/box')).toBeCloseTo(230400);
    });

    test('a guaranteed drop with a variable count contributes variance from the count spread alone', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 1, minCount: 0, maxCount: 2 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 10, needsTax: true });

        // perUnit = 10 * 0.96 = 9.6; n=3, Var[Q] = (9-1)/12 = 0.6667
        // Var = 9.6^2 * (1*0.6667 + 1*0*1) ≈ 61.44
        expect(calculatePerOpeningVariance('/items/box')).toBeCloseTo(61.44, 1);
    });

    test('coin drops are never taxed', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/coin', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 1, needsTax: false });

        // perUnit = 1 (no tax); Var = 1^2 * (0.5*0.5*100) = 25
        expect(calculatePerOpeningVariance('/items/box')).toBeCloseTo(25);
    });

    test('needsTax:false resolutions are never taxed, even when isTradable is omitted (real data shape)', () => {
        dataManager.getItemDetails.mockReturnValue({ name: 'Gem' });
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, needsTax: false });

        // perUnit = 100 (no tax); Var = 100^2 * (0.5*0.5*100) = 250000
        expect(calculatePerOpeningVariance('/items/box')).toBeCloseTo(250000);
    });

    test('an unpriced drop contributes zero variance rather than throwing', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/mystery', dropRate: 0.5, minCount: 1, maxCount: 1 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue(null);

        expect(calculatePerOpeningVariance('/items/box')).toBe(0);
    });

    test('sums variance across multiple independent drop table rows', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [
                    { itemHrid: '/items/gem', dropRate: 0.5, minCount: 10, maxCount: 10 },
                    { itemHrid: '/items/coin', dropRate: 0.5, minCount: 10, maxCount: 10 },
                ],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockImplementation((hrid) =>
            hrid === '/items/coin' ? { value: 1, needsTax: false } : { value: 100, needsTax: true }
        );

        // 230400 (gem, taxed) + 25 (coin, untaxed)
        expect(calculatePerOpeningVariance('/items/box')).toBeCloseTo(230425);
    });

    test.each([true, false])('uses the selected indirect valuation setting %s for variance', (allowIndirect) => {
        config.getSetting.mockImplementation((key) => key === 'openableAnalytics_valueUntradeables' && allowIndirect);
        dataManager.getItemDetails.mockReturnValue({ isTradable: false });
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/seal', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });
        // Seal-type items have no direct market price; resolveSellSideValue only prices them when
        // indirect (shop-redemption) pricing is allowed - the same flag the E[income] figure uses.
        expectedValueCalculator.resolveSellSideValue.mockImplementation((_itemHrid, _level, opts) =>
            opts?.allowIndirect ? { value: 30000, source: 'shopRedemption', needsTax: false, isOutlier: false } : null
        );

        const variance = calculatePerOpeningVariance('/items/box');

        expect(expectedValueCalculator.resolveSellSideValue).toHaveBeenCalledWith('/items/seal', 0, {
            allowIndirect,
            allowOtherSide: false,
        });
        // perUnit = 30000 (non-tradable, untaxed); Var = 30000^2 * (0.5*0 + 0.5*0.5*10^2) = 2.25e10
        expect(variance).toBeCloseTo(allowIndirect ? 22500000000 : 0);
    });
});

describe('calculateIncomeStdDev', () => {
    test('scales with the square root of container count (variance is additive over i.i.d. openings)', () => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });
        expectedValueCalculator.resolveSellSideValue.mockReturnValue({ value: 100, needsTax: true });

        const oneOpening = calculateIncomeStdDev('/items/box', 1);
        const fourOpenings = calculateIncomeStdDev('/items/box', 4);

        expect(oneOpening).toBeCloseTo(480);
        expect(fourOpenings).toBeCloseTo(960);
    });

    test('returns null when there is no drop table to model', () => {
        expect(calculateIncomeStdDev('/items/unknown_box', 10)).toBeNull();
    });

    test.each([0, -2])('returns null for non-positive container count %i', (count) => {
        dataManager.getInitClientData.mockReturnValue({
            openableLootDropMap: {
                '/items/box': [{ itemHrid: '/items/gem', dropRate: 0.5, minCount: 10, maxCount: 10 }],
            },
        });

        expect(calculateIncomeStdDev('/items/box', count)).toBeNull();
    });
});
