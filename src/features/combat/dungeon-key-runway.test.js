import { describe, expect, test } from 'vitest';
import { estimateKeyRunway, selectKeyClears } from './dungeon-key-runway.js';

const MIN = 60 * 1000;

function clearsWith(durationsMs) {
    const startMs = Date.UTC(2026, 0, 1);
    // Oldest first: index i happened i minutes after the start.
    return durationsMs.map((duration, i) => ({ timestamp: new Date(startMs + i * MIN).toISOString(), duration }));
}

describe('estimateKeyRunway', () => {
    test('multiplies held keys by the average clear time', () => {
        const result = estimateKeyRunway(clearsWith([10 * MIN, 20 * MIN, 30 * MIN]), 4);
        expect(result.sampleSize).toBe(3);
        expect(result.seconds).toBe(20 * 60 * 4);
    });

    test('averages only the most recent clears, not the whole history', () => {
        const old = Array(50).fill(60 * MIN); // slow, old runs
        const recent = Array(20).fill(10 * MIN); // newer, faster runs
        const result = estimateKeyRunway(clearsWith([...old, ...recent]), 6);
        expect(result.sampleSize).toBe(20);
        expect(result.seconds).toBe(10 * 60 * 6);
    });

    test('is independent of input order and uses totalTime as a fallback', () => {
        const clears = clearsWith([90 * MIN, ...Array(19).fill(10 * MIN), 30 * MIN]);
        clears[20] = { timestamp: clears[20].timestamp, totalTime: 30 * MIN };
        [clears[0], clears[10]] = [clears[10], clears[0]];
        expect(estimateKeyRunway(clears, 1)).toEqual({ sampleSize: 20, seconds: 11 * 60 });
    });

    test('returns null with no keys', () => {
        expect(estimateKeyRunway(clearsWith(Array(5).fill(10 * MIN)), 0)).toBeNull();
        expect(estimateKeyRunway(clearsWith(Array(5).fill(10 * MIN)), undefined)).toBeNull();
    });

    test('returns null with too few usable clears', () => {
        const few = clearsWith([10 * MIN, 10 * MIN]);
        expect(estimateKeyRunway(few, 5)).toBeNull();
        expect(estimateKeyRunway(clearsWith([0, 0, 0, 0]), 5)).toBeNull();
    });
});

describe('selectKeyClears', () => {
    const base = { dungeonName: 'Den', teamKey: 'Ann,Bob' };

    test('keeps cleared runs of this dungeon and team', () => {
        const runs = [
            { ...base },
            { ...base, result: 'success' },
            { ...base, dungeonName: 'Cove' },
            { ...base, teamKey: 'Ann' },
            { ...base, result: 'fail' },
            { ...base, result: 'cancel' },
        ];

        expect(selectKeyClears(runs, 'Den', 'Ann,Bob')).toEqual([runs[0], runs[1]]);
    });

    test('leaves out hibernation-affected runs unless they were validated', () => {
        const unvalidated = { ...base, hibernationDetected: true };
        const validated = { ...base, hibernationDetected: true, validated: true };

        expect(selectKeyClears([unvalidated, validated], 'Den', 'Ann,Bob')).toEqual([validated]);
    });
});
