import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    execute: vi.fn(),
    initialize: vi.fn(),
    instances: [],
}));

vi.mock('../../../utils/worker-pool.js', () => ({
    default: class MockWorkerPool {
        constructor(blob) {
            this.blob = blob;
            mocks.instances.push(this);
        }
        initialize() {
            return mocks.initialize();
        }
        execute(taskData) {
            return mocks.execute(taskData);
        }
        terminate() {}
    },
}));

import { calculateScoreEnhancementExpectationTables } from './enhancement-expectation-kernel.js';
import {
    getScoreEnhancementExpectationTable,
    buildExpectationCacheKey,
    terminateScoreEnhancementWorkerPool,
    clearScoreEnhancementExpectationCache,
} from './score-enhancement-worker.js';

const PARAMS = { enhancingLevel: 140, toolBonus: 8, itemLevel: 100, blessedTea: true, guzzlingBonus: 1.2 };
const FAKE_TABLE = { targets: [] };

beforeEach(() => {
    terminateScoreEnhancementWorkerPool();
    mocks.execute.mockReset();
    mocks.initialize.mockReset();
    mocks.initialize.mockResolvedValue(undefined);
    mocks.instances = [];
});

describe('buildExpectationCacheKey', () => {
    test('is built only from probability-affecting parameters', () => {
        const key = buildExpectationCacheKey(PARAMS);
        expect(key).toBe('140|8|100|true|1.2');
    });

    test('ignores speedBonus/other fields entirely (they do not fragment the cache)', () => {
        const withExtra = { ...PARAMS, speedBonus: 999, itemHrid: '/items/whatever' };
        expect(buildExpectationCacheKey(withExtra)).toBe(buildExpectationCacheKey(PARAMS));
    });

    test('defaults toolBonus/blessedTea/guzzlingBonus like the kernel does', () => {
        const key = buildExpectationCacheKey({ enhancingLevel: 100, itemLevel: 50 });
        expect(key).toBe('100|0|50|false|1');
    });
});

describe('getScoreEnhancementExpectationTable - PSP-06 coalescing / PSP-07 cache miss', () => {
    test('two concurrent calls with the same params share one worker round trip', async () => {
        let resolveExecute;
        mocks.execute.mockImplementation(() => new Promise((resolve) => (resolveExecute = resolve)));

        const first = getScoreEnhancementExpectationTable(PARAMS);
        const second = getScoreEnhancementExpectationTable(PARAMS);

        await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(1));
        resolveExecute(FAKE_TABLE);

        expect(await first).toBe(FAKE_TABLE);
        expect(await second).toBe(FAKE_TABLE);
    });

    test('a later call after the first settles reuses the cached table without a new worker call', async () => {
        mocks.execute.mockResolvedValue(FAKE_TABLE);

        await getScoreEnhancementExpectationTable(PARAMS);
        await getScoreEnhancementExpectationTable(PARAMS);

        expect(mocks.execute).toHaveBeenCalledTimes(1);
        clearScoreEnhancementExpectationCache();
        await getScoreEnhancementExpectationTable(PARAMS);
        expect(mocks.execute).toHaveBeenCalledTimes(2);
        expect(mocks.instances).toHaveLength(1);
    });

    test('unblessed requests share work across drink concentration changes, with separate partial tables', async () => {
        mocks.execute.mockResolvedValue(FAKE_TABLE);
        const params = { ...PARAMS, blessedTea: false };
        await getScoreEnhancementExpectationTable({ ...params, maxTarget: 5 });
        await getScoreEnhancementExpectationTable(params);
        await getScoreEnhancementExpectationTable({ ...params, guzzlingBonus: 1.5 });
        expect(mocks.execute).toHaveBeenCalledTimes(2);
        expect(mocks.execute.mock.calls[0][0].params).toMatchObject({ ...params, maxTarget: 5 });
        expect(mocks.execute.mock.calls[1][0].params).toEqual(params);
    });

    test('the inline worker matches the kernel and skips duplicate target-level protection solves', async () => {
        mocks.execute.mockResolvedValue(FAKE_TABLE);
        await getScoreEnhancementExpectationTable(PARAMS);
        const script = await mocks.instances[0].blob.text();
        const self = { postMessage: vi.fn() };
        // Execute the actual local Blob with a fake worker endpoint and count solver invocations.
        const context = { self };
        runInNewContext(script, context);
        const solve = vi.spyOn(context, 'solveTwoRightHandSides');
        self.onmessage({ data: { taskId: 1, data: { params: PARAMS } } });
        expect(solve).toHaveBeenCalledTimes(191);
        const table = self.postMessage.mock.calls[0][0].result;
        expect(table).toEqual(calculateScoreEnhancementExpectationTables(PARAMS));
        for (let level = 2; level <= 20; level++) {
            const strategies = table.targets[level];
            expect(strategies.at(-1)).toEqual({ ...strategies[0], protectFrom: level });
            expect(strategies.at(-1).attemptsByStart).not.toBe(strategies[0].attemptsByStart);
        }
        for (const params of [
            { ...PARAMS, blessedTea: false },
            { ...PARAMS, enhancingLevel: 35, maxTarget: 5 },
        ]) {
            self.onmessage({ data: { taskId: 2, data: { params } } });
            expect(self.postMessage.mock.lastCall[0].result).toEqual(
                calculateScoreEnhancementExpectationTables(params)
            );
        }
        await getScoreEnhancementExpectationTable({ ...PARAMS, maxTarget: 0 });
        self.onmessage({ data: { taskId: 3, data: mocks.execute.mock.lastCall[0] } });
        expect(self.postMessage.mock.lastCall[0].error).toContain('maxTarget');
    });

    test('a changed probability-affecting parameter is a cache miss', async () => {
        mocks.execute.mockResolvedValue(FAKE_TABLE);

        await getScoreEnhancementExpectationTable(PARAMS);
        await getScoreEnhancementExpectationTable({ ...PARAMS, itemLevel: 101 });

        expect(mocks.execute).toHaveBeenCalledTimes(2);
        expect(mocks.instances).toHaveLength(1);
    });

    test('changing only speedBonus (not probability-affecting) still reuses the cached table', async () => {
        mocks.execute.mockResolvedValue(FAKE_TABLE);

        await getScoreEnhancementExpectationTable(PARAMS);
        await getScoreEnhancementExpectationTable({ ...PARAMS, speedBonus: 42 });

        expect(mocks.execute).toHaveBeenCalledTimes(1);
    });
});

describe('getScoreEnhancementExpectationTable - PSP-15 worker failure fails closed, never falls back', () => {
    test('a rejected request clears its cache entry so a later call retries instead of caching the failure', async () => {
        mocks.execute.mockRejectedValueOnce(new Error('worker exploded'));
        mocks.execute.mockResolvedValueOnce(FAKE_TABLE);

        const first = getScoreEnhancementExpectationTable(PARAMS);
        const second = getScoreEnhancementExpectationTable(PARAMS);
        await Promise.all([
            expect(first).rejects.toThrow('worker exploded'),
            expect(second).rejects.toThrow('worker exploded'),
        ]);
        await expect(getScoreEnhancementExpectationTable(PARAMS)).resolves.toBe(FAKE_TABLE);

        expect(mocks.execute).toHaveBeenCalledTimes(2);
    });
});
