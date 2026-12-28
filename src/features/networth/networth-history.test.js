// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { get, set } = vi.hoisted(() => ({ get: vi.fn(async () => []), set: vi.fn() }));
vi.mock('../../core/storage.js', () => ({ default: { get, set } }));
vi.mock('../../core/data-manager.js', () => ({ default: { getCurrentCharacterId: () => 'test' } }));
vi.mock('../../core/connection-state.js', () => ({ default: { isConnected: () => true } }));
vi.mock('../../core/config.js', () => ({ default: {} }));

import history, { buildDetailItems, closestSnapshot } from './networth-history.js';
import chart from './networth-history-chart.js';

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    chart.closeModal();
    history.disable();
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

test('abandoned storage reads cannot restore a history or leave another hourly timer', async () => {
    let resolveOld;
    get.mockReturnValueOnce(
        new Promise((resolve) => {
            resolveOld = resolve;
        })
    );
    const old = history.initialize({});
    history.disable();
    await history.initialize({});
    const snapshot = vi.spyOn(history, 'takeSnapshot');
    resolveOld([{ total: 999 }]);
    await old;
    expect(history.getHistory()).toEqual([]);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(snapshot).toHaveBeenCalledOnce();
    history.disable();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(snapshot).toHaveBeenCalledOnce();
});

test('closing while chart preferences load does not reopen a chart', async () => {
    const opening = chart.openModal();
    chart.closeModal();
    await opening;
    expect(document.getElementById('mwi-nw-chart-modal')).toBeNull();
    expect(chart.escHandler).toBeNull();

    await chart.openModal();
    expect(document.getElementById('mwi-nw-chart-modal')).not.toBeNull();
    expect(chart.escHandler).toEqual(expect.any(Function));
    vi.advanceTimersByTime(0);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.getElementById('mwi-nw-chart-modal')).toBeNull();
    expect(chart.escHandler).toBeNull();
});

test('toggle and close both release the 24h outside listener', () => {
    document.body.innerHTML = '<button id="mwi-nw-24h-toggle">24h</button>';
    vi.spyOn(chart, 'render24hBreakdown').mockImplementation(() => {});
    const remove = vi.spyOn(document, 'removeEventListener');
    chart.toggle24hBreakdown();
    const first = chart._breakdownOutsideHandler;
    expect(first).toEqual(expect.any(Function));
    chart.toggle24hBreakdown();
    expect(remove).toHaveBeenCalledWith('mousedown', first);
    chart.toggle24hBreakdown();
    const next = chart._breakdownOutsideHandler;

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.getElementById('mwi-nw-24h-breakdown')).toBeNull();
    expect(remove).toHaveBeenCalledWith('mousedown', next);
    chart.toggle24hBreakdown();
    const finalHandler = chart._breakdownOutsideHandler;
    chart.closeModal();
    expect(remove).toHaveBeenCalledWith('mousedown', finalHandler);
    expect(document.getElementById('mwi-nw-24h-breakdown')).toBeNull();
});

test('repeated listings aggregate without persisting live display names', () => {
    const listing = { isSell: true, itemHrid: '/items/sword', enhancementLevel: 5, name: 'Sword', value: 123.4 };
    const data = {
        coins: 5,
        currentAssets: {
            inventory: { breakdown: [] },
            equipped: { breakdown: [] },
            listings: { breakdown: [listing, listing] },
        },
        fixedAssets: { houses: { breakdown: [] }, abilities: { breakdown: [] }, abilityBooks: { breakdown: [] } },
    };
    const key = 'listing:sell:/items/sword:5';
    history.takeDetailSnapshot(data);
    const stored = history.getDetailSnapshot(Date.now());
    expect(stored.items[key]).toEqual({ count: 2, value: 246 });
    expect(buildDetailItems(data, 'Gold')[key]).toEqual({ name: 'Sword', count: 2, value: 246 });
    expect(closestSnapshot([{ t: 1 }, { t: 3 }], 2)).toEqual({ t: 1 });
});

test('chart inserts gaps only into the line and averages the centered real points', async () => {
    const points = [1, 4, 10].map((total, i) => ({ t: Date.now() - (2 - i) * 3 * 3600_000, total }));
    vi.spyOn(history, 'getHistory').mockReturnValue(points);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
    const datasets = [];
    vi.stubGlobal(
        'Chart',
        class {
            constructor(_ctx, opts) {
                datasets.push(opts.data.datasets);
            }
            destroy() {}
        }
    );
    const previous = {
        connectGaps: chart.connectGaps,
        showBars: chart.showBars,
        movingAvgWindow: chart.movingAvgWindow,
    };
    try {
        Object.assign(chart, { connectGaps: false, showBars: true, movingAvgWindow: 3 });
        await chart.openModal();
        const [bars, total, average] = datasets[0];
        expect(bars.data.map((p) => p.y)).toEqual([1, 4, 10]);
        expect(total.data.map((p) => p.y)).toEqual([1, NaN, 4, NaN, 10]);
        expect(average.data.map((p) => p.y)).toEqual([1, 5, 10]);
        document.querySelector('.mwi-nw-gap-toggle').click();
        expect(datasets[1][1].data.map((p) => p.y)).toEqual([1, 4, 10]);
    } finally {
        Object.assign(chart, previous);
        vi.unstubAllGlobals();
    }
});
