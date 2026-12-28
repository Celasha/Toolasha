import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ values: new Map() }));

vi.mock('../../../core/storage.js', () => ({
    default: {
        getJSON: vi.fn(async (key, _store, defaultValue = null) =>
            mocks.values.has(key) ? mocks.values.get(key) : defaultValue
        ),
        setJSON: vi.fn(async (key, value) => {
            mocks.values.set(key, value);
            return true;
        }),
        delete: vi.fn(async (key) => {
            mocks.values.delete(key);
            return true;
        }),
    },
}));

const storageModule = await import('./openable-analytics-storage.js');
const {
    loadLifetime,
    saveLifetime,
    loadHistory,
    appendHistoryRecord,
    saveHistory,
    loadImports,
    saveImports,
    createEmptyAggregate,
    foldRecordIntoAggregate,
    subtractRecordFromAggregate,
    mergeAggregates,
    resetAll,
    OPENABLE_ANALYTICS_MAX_HISTORY_EVENTS,
} = storageModule;

const storageMock = (await import('../../../core/storage.js')).default;

beforeEach(() => {
    mocks.values.clear();
});

function makeRecord(overrides = {}) {
    return {
        containerHrid: '/items/chest',
        containerCount: 1,
        gainedItems: [{ itemHrid: '/items/coin', enhancementLevel: 0, count: 100 }],
        grantedBuffs: [],
        actualValue: 100,
        actualValueComplete: true,
        expectedValue: 90,
        expectedValueAvailable: true,
        ...overrides,
    };
}

describe('character scoping', () => {
    test('keeps lifetime, imports and history distinct across characters', async () => {
        const ids = ['char-a', 'char-b'];
        for (const [i, id] of ids.entries()) {
            const record = makeRecord({ containerCount: i + 1 });
            const aggregate = foldRecordIntoAggregate(createEmptyAggregate(), record);
            await saveLifetime(id, { '/items/chest': aggregate });
            await saveHistory(id, [record]);
            await saveImports(id, { 'import:edible': { '/items/crate': aggregate } });
        }
        for (const [i, id] of ids.entries()) {
            expect((await loadLifetime(id))['/items/chest'].containersOpened).toBe(i + 1);
            expect(await loadHistory(id)).toEqual([makeRecord({ containerCount: i + 1 })]);
            expect((await loadImports(id))['import:edible']['/items/crate'].containersOpened).toBe(i + 1);
        }
    });

    test('a character with no data yet loads defaults, not another character’s data', async () => {
        await saveLifetime('char-a', { '/items/chest': createEmptyAggregate() });

        expect(await loadLifetime('char-c')).toEqual({});
        expect(await loadHistory('char-c')).toEqual([]);
    });
});

describe('foldRecordIntoAggregate', () => {
    test('accumulates events, containers, values, and item totals across records', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ containerCount: 2 }));
        aggregate = foldRecordIntoAggregate(
            aggregate,
            makeRecord({ containerCount: 3, actualValue: 50, expectedValue: 40 })
        );

        expect(aggregate.eventsCount).toBe(2);
        expect(aggregate.containersOpened).toBe(5);
        expect(aggregate.actualValueTotal).toBe(150);
        expect(aggregate.expectedValueTotal).toBe(130);
        expect(aggregate.itemTotals['/items/coin']).toBe(200);
    });

    test('does not mutate the input aggregate', () => {
        const record = makeRecord({ actualValueBreakdown: [{ itemHrid: '/items/coin', value: 100, resolved: true }] });
        const original = foldRecordIntoAggregate(createEmptyAggregate(), record);
        const snapshot = structuredClone(original);
        const folded = foldRecordIntoAggregate(original, record);
        expect(original).toEqual(snapshot);
        expect(folded.eventsCount).toBe(2);
    });

    test('unavailable-EV records do not contribute to expectedValueTotal (never a fake zero counted as real)', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(
            aggregate,
            makeRecord({ expectedValue: null, expectedValueAvailable: false })
        );

        expect(aggregate.expectedValueTotal).toBe(0);
        expect(aggregate.expectedValueAvailableEvents).toBe(0);
        expect(aggregate.expectedValueUnavailableEvents).toBe(1);
    });

    test('partial actual-value records are tracked separately from complete ones', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ actualValueComplete: false }));

        expect(aggregate.actualValuePartialEvents).toBe(1);
        expect(aggregate.actualValueCompleteEvents).toBe(0);
    });

    test('accumulates per-item value totals from actualValueBreakdown across records', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(
            aggregate,
            makeRecord({
                actualValueBreakdown: [
                    { itemHrid: '/items/coin', enhancementLevel: 0, count: 100, value: 100, resolved: true },
                    { itemHrid: '/items/pearl', enhancementLevel: 0, count: 3, value: 300, resolved: true },
                ],
            })
        );
        aggregate = foldRecordIntoAggregate(
            aggregate,
            makeRecord({
                actualValueBreakdown: [
                    { itemHrid: '/items/coin', enhancementLevel: 0, count: 50, value: 50, resolved: true },
                ],
            })
        );

        expect(aggregate.itemValueTotals['/items/coin']).toBe(150);
        expect(aggregate.itemValueTotals['/items/pearl']).toBe(300);
    });

    test('an unresolved item in the breakdown does not contribute a fake value to itemValueTotals', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(
            aggregate,
            makeRecord({
                actualValueBreakdown: [
                    { itemHrid: '/items/mystery', enhancementLevel: 0, count: 1, value: 0, resolved: false },
                ],
            })
        );

        expect(aggregate.itemValueTotals['/items/mystery']).toBeUndefined();
    });

    test('a record with no actualValueBreakdown (written before this field existed) folds without crashing', () => {
        const legacyRecord = makeRecord();

        const aggregate = foldRecordIntoAggregate(createEmptyAggregate(), legacyRecord);

        expect(aggregate.itemTotals['/items/coin']).toBe(100);
        expect(aggregate.itemValueTotals).toEqual({});
    });
});

describe('appendHistoryRecord bounding', () => {
    test('caps history and drops the oldest entries first', () => {
        let history = [];
        for (let i = 0; i < OPENABLE_ANALYTICS_MAX_HISTORY_EVENTS + 10; i++) {
            history = appendHistoryRecord(history, makeRecord({ timestamp: i }));
        }

        expect(history).toHaveLength(OPENABLE_ANALYTICS_MAX_HISTORY_EVENTS);
        expect(history[0].timestamp).toBe(10);
        expect(history[history.length - 1].timestamp).toBe(OPENABLE_ANALYTICS_MAX_HISTORY_EVENTS + 9);
    });
});

describe('reset controls', () => {
    test('resetAll clears all Openable Analytics data for the character', async () => {
        await saveLifetime('char-a', { '/items/chest': createEmptyAggregate() });
        await saveHistory('char-a', [makeRecord()]);

        const succeeded = await resetAll('char-a');

        expect(succeeded).toBe(true);
        expect(await loadLifetime('char-a')).toEqual({});
        expect(await loadHistory('char-a')).toEqual([]);
    });

    test('section 22: resetAll reports false when one delete fails, without throwing', async () => {
        storageMock.delete.mockResolvedValueOnce(false);

        const succeeded = await resetAll('char-a');

        expect(succeeded).toBe(false);
    });

    test('resetAll for one character does not affect another character’s data', async () => {
        await saveLifetime('char-a', { '/items/chest': createEmptyAggregate() });
        await saveLifetime('char-b', { '/items/chest': createEmptyAggregate() });

        await resetAll('char-a');

        expect(await loadLifetime('char-a')).toEqual({});
        expect(await loadLifetime('char-b')).toEqual({ '/items/chest': createEmptyAggregate() });
    });

    test('resetAll clears imported data too', async () => {
        await saveImports('char-a', { 'import:edible': { '/items/chest': createEmptyAggregate() } });

        await resetAll('char-a');

        expect(await loadImports('char-a')).toEqual({});
    });
});

describe('imports persistence', () => {
    test('imports are stored under a character-scoped key, separate from live-tracked lifetime', async () => {
        await saveImports('char-a', { 'import:mwi-combat-suite': { '/items/chest': createEmptyAggregate() } });
        await saveLifetime('char-a', {});

        expect(await loadImports('char-a')).toEqual({
            'import:mwi-combat-suite': { '/items/chest': createEmptyAggregate() },
        });
        expect(await loadLifetime('char-a')).toEqual({});
    });
});

describe('OA-4: immediate persistence (no debounce that can race reset ordering)', () => {
    test('saveLifetime, saveHistory, and saveImports all write immediately', async () => {
        storageMock.setJSON.mockClear();

        const lifetime = { '/items/chest': createEmptyAggregate() };
        const history = [makeRecord()];
        const imports = { 'import:edible': lifetime };
        await saveLifetime('char-a', lifetime);
        await saveHistory('char-a', history);
        await saveImports('char-a', imports);
        expect(storageMock.setJSON.mock.calls).toEqual([
            ['lifetime:char-a', lifetime, 'openableAnalytics', true],
            ['history:char-a', history, 'openableAnalytics', true],
            ['imports:char-a', imports, 'openableAnalytics', true],
        ]);
    });
});

describe('appendHistoryRecord (pure, synchronous half of history append)', () => {
    test('does not persist by itself', () => {
        storageMock.setJSON.mockClear();

        const updated = appendHistoryRecord([], makeRecord());

        expect(updated).toHaveLength(1);
        expect(storageMock.setJSON).not.toHaveBeenCalled();
    });

    test('ordered appends preserve each previous array', () => {
        const base = [];
        const afterFirst = appendHistoryRecord(base, makeRecord({ containerHrid: '/items/chest' }));
        const afterSecond = appendHistoryRecord(afterFirst, makeRecord({ containerHrid: '/items/crate' }));

        expect(base).toEqual([]);
        expect(afterFirst.map((r) => r.containerHrid)).toEqual(['/items/chest']);
        expect(afterSecond).toHaveLength(2);
        expect(afterSecond.map((r) => r.containerHrid)).toEqual(['/items/chest', '/items/crate']);
    });
});

describe('opening-event vs. imported-container counting (section 3.1)', () => {
    test('a live loot_opened-sourced record increments eventsCount (Tracked opening events)', () => {
        const aggregate = foldRecordIntoAggregate(createEmptyAggregate(), makeRecord({ source: 'loot_opened' }));

        expect(aggregate.eventsCount).toBe(1);
        expect(aggregate.containersOpened).toBe(1);
    });

    test('an imported cumulative snapshot does not increment eventsCount, only containersOpened (AGG-2)', () => {
        const aggregate = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({ source: 'import:edible', containerCount: 500 })
        );

        expect(aggregate.eventsCount).toBe(0);
        expect(aggregate.containersOpened).toBe(500);
        expect(aggregate.hasImportedData).toBe(true);
    });

    test('mixing one live event and one imported snapshot only counts the live one as an opening event', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ source: 'loot_opened' }));
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ source: 'import:mwi-combat-suite' }));

        expect(aggregate.eventsCount).toBe(1);
        expect(aggregate.containersOpened).toBe(2);
        expect(aggregate.hasImportedData).toBe(true);
    });
});

describe('aggregate Luck fail-closed as a whole (section 3.2)', () => {
    test('every folded record Luck-eligible => luckEligibleRecordCount matches valuationRecordCount', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ luckValue: 10 }));
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ luckValue: -5 }));

        expect(aggregate.valuationRecordCount).toBe(2);
        expect(aggregate.luckEligibleRecordCount).toBe(2);
    });

    test('one record with no eligible Luck (partial/unavailable) makes the aggregate fail closed (AGG-1)', () => {
        let aggregate = createEmptyAggregate();
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ luckValue: 10 }));
        aggregate = foldRecordIntoAggregate(aggregate, makeRecord({ luckValue: null }));

        expect(aggregate.valuationRecordCount).toBe(2);
        expect(aggregate.luckEligibleRecordCount).toBe(1);
        // Consumers must treat luckEligibleRecordCount !== valuationRecordCount as "Luck N/A for
        // the whole aggregate", never subtract a partial Expected from a superset Actual.
    });

    test('a partial-Expected record is tracked separately from a fully unavailable one', () => {
        const aggregate = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({ expectedValueAvailable: true, expectedValueComplete: false, luckValue: null })
        );

        expect(aggregate.expectedValuePartialEvents).toBe(1);
        expect(aggregate.expectedValueUnavailableEvents).toBe(0);
    });
});

describe('mergeAggregates', () => {
    test('sums numeric fields and merges item totals across live + imported aggregates', () => {
        const live = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({ actualValue: 100, expectedValue: 90 })
        );
        const imported = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({
                source: 'import:edible',
                containerCount: 50,
                actualValue: 5000,
                expectedValue: 4500,
                gainedItems: [{ itemHrid: '/items/coin', count: 900 }],
            })
        );

        const merged = mergeAggregates(live, imported);

        expect(merged.eventsCount).toBe(1);
        expect(merged.containersOpened).toBe(51);
        expect(merged.hasImportedData).toBe(true);
        expect(merged.actualValueTotal).toBe(5100);
        expect(merged.expectedValueTotal).toBe(4590);
        expect(merged.itemTotals['/items/coin']).toBe(1000);
    });

    test('merges per-item value totals across aggregates too', () => {
        const live = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({
                actualValueBreakdown: [
                    { itemHrid: '/items/coin', enhancementLevel: 0, count: 100, value: 100, resolved: true },
                ],
            })
        );
        const imported = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({
                source: 'import:edible',
                actualValueBreakdown: [
                    { itemHrid: '/items/coin', enhancementLevel: 0, count: 900, value: 900, resolved: true },
                ],
            })
        );

        const merged = mergeAggregates(live, imported);

        expect(merged.itemValueTotals['/items/coin']).toBe(1000);
    });

    test('ignores null/undefined aggregates (e.g. no imports for this container)', () => {
        const live = foldRecordIntoAggregate(createEmptyAggregate(), makeRecord());

        const merged = mergeAggregates(live, undefined, null);

        expect(merged).toEqual(live);
    });

    test('returns an empty aggregate when called with no real aggregates', () => {
        expect(mergeAggregates()).toEqual(createEmptyAggregate());
    });
});

describe('subtractRecordFromAggregate', () => {
    test('is the exact inverse of foldRecordIntoAggregate for a fully-populated record', () => {
        const record = makeRecord({
            grantedBuffs: [{ typeHrid: '/buff_types/efficiency', duration: 300 }],
            actualValueBreakdown: [
                { itemHrid: '/items/coin', enhancementLevel: 0, count: 100, value: 100, resolved: true },
            ],
            expectedValueComplete: true,
            luckValue: 10,
            luckPercent: 11.1,
            source: 'loot_opened',
        });
        const original = foldRecordIntoAggregate(
            createEmptyAggregate(),
            makeRecord({ actualValueBreakdown: [{ itemHrid: '/items/coin', value: 100, resolved: true }] })
        );
        const baseline = structuredClone(original);
        const folded = foldRecordIntoAggregate(original, record);
        const restored = subtractRecordFromAggregate(folded, record);
        expect(restored).toEqual(baseline);
        expect(original).toEqual(baseline);
    });

    test('an imported record never touches eventsCount in either direction', () => {
        const record = makeRecord({ source: 'import:edible' });
        const original = createEmptyAggregate();
        const folded = foldRecordIntoAggregate(original, record);
        expect(folded.eventsCount).toBe(0);
        const restored = subtractRecordFromAggregate(folded, record);
        expect(restored).toEqual({ ...original, hasImportedData: true });
    });

    test('a pre-breakdown record (no actualValueBreakdown) never touches itemValueTotals', () => {
        const record = makeRecord();
        const aggregate = createEmptyAggregate();
        aggregate.itemValueTotals['/items/coin'] = 500;
        expect(subtractRecordFromAggregate(aggregate, record).itemValueTotals['/items/coin']).toBe(500);
    });

    test('counters clamp at zero but totals keep the raw difference when subtracting from empty', () => {
        const record = makeRecord({ containerCount: 5 });
        const restored = subtractRecordFromAggregate(createEmptyAggregate(), record);
        expect(restored.containersOpened).toBe(0);
        expect(restored.valuationRecordCount).toBe(0);
        expect(restored.luckEligibleRecordCount).toBe(0);
        expect(restored.actualValueTotal).toBe(-100);
    });
});
