// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { get, set } = vi.hoisted(() => ({ get: vi.fn(async () => []), set: vi.fn() }));
vi.mock('../../core/storage.js', () => ({ default: { get, set } }));
vi.mock('../../core/data-manager.js', () => ({ default: { getCurrentCharacterId: () => 'test' } }));
vi.mock('../../core/connection-state.js', () => ({ default: { isConnected: () => true } }));
vi.mock('../../core/config.js', () => ({ default: {} }));

import history from './networth-history.js';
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
    chart.closeModal();
    expect(remove).toHaveBeenCalledWith('mousedown', next);
    expect(document.getElementById('mwi-nw-24h-breakdown')).toBeNull();
});
