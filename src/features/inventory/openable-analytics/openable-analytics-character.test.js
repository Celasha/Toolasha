import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('./openable-analytics-variance.js', () => ({
    calculatePerOpeningVariance: vi.fn(),
}));

const { calculatePerOpeningVariance } = await import('./openable-analytics-variance.js');
const { calculateCharacterLuck } = await import('./openable-analytics-character.js');

function aggregate(overrides = {}) {
    return {
        containersOpened: 10,
        actualValueTotal: 1200,
        expectedValueTotal: 1000,
        valuationRecordCount: 1,
        luckEligibleRecordCount: 1,
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    calculatePerOpeningVariance.mockReturnValue(100);
});

describe('calculateCharacterLuck', () => {
    test('sums Actual, Expected and openings across eligible containers', () => {
        const result = calculateCharacterLuck([
            { containerHrid: '/items/a', aggregate: aggregate() },
            {
                containerHrid: '/items/b',
                aggregate: aggregate({ containersOpened: 5, actualValueTotal: 300, expectedValueTotal: 500 }),
            },
        ]);

        expect(result).toMatchObject({
            includedCount: 2,
            excludedCount: 0,
            openings: 15,
            actualTotal: 1500,
            expectedTotal: 1500,
            luckValue: 0,
            luckPercent: 0,
        });
    });

    test('reports Luck as a percentage of Expected', () => {
        const result = calculateCharacterLuck([{ containerHrid: '/items/a', aggregate: aggregate() }]);

        expect(result.luckValue).toBe(200);
        expect(result.luckPercent).toBeCloseTo(20);
    });

    test('adds variances across containers, weighted by openings, for the standard deviation', () => {
        calculatePerOpeningVariance.mockImplementation((hrid) => (hrid === '/items/a' ? 100 : 400));

        const result = calculateCharacterLuck([
            { containerHrid: '/items/a', aggregate: aggregate({ containersOpened: 10 }) },
            { containerHrid: '/items/b', aggregate: aggregate({ containersOpened: 5, actualValueTotal: 500 }) },
        ]);

        // sqrt(100 * 10 + 400 * 5) = sqrt(3000)
        expect(result.stdDev).toBeCloseTo(Math.sqrt(3000));
        expect(result.luckValue).toBe(-300);
        expect(result.sigma).toBeCloseTo(-300 / Math.sqrt(3000));
    });

    test('leaves out a container whose Luck is not fully eligible and counts it', () => {
        const result = calculateCharacterLuck([
            { containerHrid: '/items/a', aggregate: aggregate() },
            {
                containerHrid: '/items/b',
                aggregate: aggregate({ actualValueTotal: 99999, valuationRecordCount: 3, luckEligibleRecordCount: 2 }),
            },
        ]);

        expect(result).toMatchObject({ includedCount: 1, excludedCount: 1, openings: 10, actualTotal: 1200 });
    });

    test('leaves out a container with no valued records at all', () => {
        const result = calculateCharacterLuck([
            {
                containerHrid: '/items/a',
                aggregate: aggregate({ valuationRecordCount: 0, luckEligibleRecordCount: 0 }),
            },
        ]);

        expect(result.includedCount).toBe(0);
        expect(result.excludedCount).toBe(1);
        expect(result.luckValue).toBeNull();
        expect(result.sigma).toBeNull();
    });

    test('has no spread, and so no sigma, when an included container has no drop table to model', () => {
        calculatePerOpeningVariance.mockImplementation((hrid) => (hrid === '/items/a' ? 100 : null));

        const result = calculateCharacterLuck([
            { containerHrid: '/items/a', aggregate: aggregate() },
            { containerHrid: '/items/b', aggregate: aggregate() },
        ]);

        expect(result.luckValue).toBe(400);
        expect(result.stdDev).toBeNull();
        expect(result.sigma).toBeNull();
    });

    test('has no percentage when Expected is exactly zero, but keeps the absolute Luck', () => {
        const result = calculateCharacterLuck([
            { containerHrid: '/items/a', aggregate: aggregate({ expectedValueTotal: 0, actualValueTotal: 50 }) },
        ]);

        expect(result.luckValue).toBe(50);
        expect(result.luckPercent).toBeNull();
    });

    test('has no sigma when the spread is zero', () => {
        calculatePerOpeningVariance.mockReturnValue(0);

        const result = calculateCharacterLuck([{ containerHrid: '/items/a', aggregate: aggregate() }]);

        expect(result.stdDev).toBe(0);
        expect(result.sigma).toBeNull();
    });

    test('handles no containers', () => {
        expect(calculateCharacterLuck([])).toMatchObject({ includedCount: 0, excludedCount: 0, luckValue: null });
    });
});
