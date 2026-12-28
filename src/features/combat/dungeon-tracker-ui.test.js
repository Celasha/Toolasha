/* @vitest-environment jsdom */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import storage from '../../core/storage.js';
import tracker from './dungeon-tracker.js';
import trackerStorage from './dungeon-tracker-storage.js';
import DungeonTrackerUIChart from './dungeon-tracker-ui-chart.js';
import ui from './dungeon-tracker-ui.js';

vi.mock('../../core/storage.js', () => ({ default: { getJSON: vi.fn(), setJSON: vi.fn() } }));
vi.mock('../../core/config.js', () => ({
    default: { isFeatureEnabled: () => true, getSettingValue: (_key, fallback) => fallback },
}));
vi.mock('../../core/data-manager.js', () => ({ default: { characterData: { character: { name: 'Alice' } } } }));
vi.mock('../../utils/game-i18n.js', () => ({ getActionName: (_id, name) => name }));
vi.mock('./dungeon-tracker.js', () => ({
    default: { getCurrentRun: vi.fn(), onUpdate: vi.fn(), offUpdate: vi.fn(), hibernationDetected: false },
}));
vi.mock('./dungeon-tracker-chat-annotations.js', () => ({ default: { annotateAllMessages: vi.fn() } }));
vi.mock('./dungeon-tracker-storage.js', () => ({
    default: {
        getAllRuns: vi.fn(),
        getRunsKey: vi.fn(() => 'allRuns_1'),
        historyRevision: 0,
        getTeamKey: (team) => team.sort().join(','),
        deleteRunByTimestamp: vi.fn(),
    },
}));

const select = (id) => ui.container.querySelector(`#mwi-dt-${id}`);
const flush = () => vi.advanceTimersByTimeAsync(0);
const updateFromTracker = (run, completedRun) => {
    tracker.getCurrentRun.mockReturnValue(run);
    tracker.onUpdate.mock.lastCall[0](run, completedRun);
};

const caveRun = { timestamp: '2025-01-01T00:00:00.000Z', duration: 60_000, dungeonName: 'Cave', teamKey: 'Alice' };
const towerRun = { ...caveRun, timestamp: '2025-01-02T00:00:00.000Z', duration: 120_000, dungeonName: 'Tower' };

function caveHistory(length) {
    return Array.from({ length }, (_, i) => ({
        ...caveRun,
        timestamp: new Date(Date.parse(caveRun.timestamp) - 60000 * i).toISOString(),
    }));
}
let render;
let createChart;
let destroyChart;

beforeEach(() => {
    vi.useFakeTimers();
    storage.getJSON.mockResolvedValue({});
    trackerStorage.getAllRuns.mockResolvedValue([towerRun, caveRun]);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
    render = vi.spyOn(DungeonTrackerUIChart.prototype, 'render');
    destroyChart = vi.fn();
    createChart = vi.fn(function () {
        this.destroy = destroyChart;
    });
    vi.stubGlobal('Chart', createChart);
});

afterEach(() => {
    ui.cleanup();
    ui.state.expandedGroups.clear();
    tracker.hibernationDetected = false;
    vi.useRealTimers();
    vi.resetAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

test('cleanup releases the resize listeners during a drag', async () => {
    await ui.initialize();
    ui.show();
    const container = ui.container;
    select('resize-handle').dispatchEvent(new MouseEvent('mousedown', { clientX: 10 }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 215 }));
    const width = container.style.width;
    expect(width).toBe('410px');
    ui.cleanup();
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 270 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(container.style.width).toBe(width);
    expect(storage.setJSON).not.toHaveBeenCalled();
});

test('opening the chart popout preserves the chart section state', async () => {
    await ui.initialize();
    const popout = vi.spyOn(ui.chart, 'createPopoutModal').mockImplementation(() => {});
    select('chart-popout-btn').click();
    expect(popout).toHaveBeenCalledOnce();
    expect(ui.state.isChartExpanded).toBe(true);
    select('chart-header').click();
    expect(ui.state.isChartExpanded).toBe(false);
});

test('startup does no chart work until the uncollapsed panel is shown', async () => {
    await ui.initialize();
    await vi.advanceTimersByTimeAsync(1500);
    expect(ui.container.style.display).toBe('none');
    expect(render).not.toHaveBeenCalled();
    expect(trackerStorage.getAllRuns).not.toHaveBeenCalled();

    ui.show();
    expect(render).toHaveBeenCalledOnce();
    await flush();
    expect(createChart).toHaveBeenCalledOnce();

    ui.hide();
    ui.show();
    expect(render).toHaveBeenCalledOnce();
    ui.cleanup();
    expect(destroyChart).toHaveBeenCalledOnce();
});

test('a collapsed panel waits for expansion even when shown', async () => {
    storage.getJSON.mockResolvedValue({ isCollapsed: true });
    await ui.initialize();
    select('collapse-btn').click();
    expect(ui.container.style.display).toBe('none');
    expect(render).not.toHaveBeenCalled();

    select('collapse-btn').click();
    ui.show();
    expect(select('content').style.display).toBe('none');
    expect(render).not.toHaveBeenCalled();

    select('collapse-btn').click();
    expect(render).toHaveBeenCalledOnce();
    await flush();
});

test('saved chart collapse is applied and visible chart expansion renders without a timeout', async () => {
    storage.getJSON.mockResolvedValue({ isChartExpanded: false });
    await ui.initialize();
    ui.show();
    expect(select('chart-container').style.display).toBe('none');
    expect(render).not.toHaveBeenCalled();

    select('chart-header').click();
    expect(select('chart-container').style.display).toBe('block');
    expect(render).toHaveBeenCalledOnce();
    await flush();

    select('chart-header').click();
    expect(select('chart-container').style.display).toBe('none');
    expect(render).toHaveBeenCalledOnce();
});

test('a visible filter or grouping change refreshes the chart, and a hidden change waits for show', async () => {
    await ui.initialize();
    ui.show();
    await ui.updateRunHistory();
    await flush();
    const dungeonSelect = select('filter-dungeon');
    dungeonSelect.value = 'Cave';
    dungeonSelect.dispatchEvent(new Event('change'));
    await flush();
    expect(render).toHaveBeenCalledTimes(2);
    expect(createChart.mock.lastCall[1].data.datasets[0].data).toEqual([1]);

    select('group-by').value = 'dungeon';
    select('group-by').dispatchEvent(new Event('change'));
    await flush();
    expect(render).toHaveBeenCalledTimes(3);

    ui.hide();
    dungeonSelect.value = 'Tower';
    dungeonSelect.dispatchEvent(new Event('change'));
    await flush();
    expect(render).toHaveBeenCalledTimes(3);

    ui.show();
    await flush();
    expect(render).toHaveBeenCalledTimes(4);
    expect(createChart.mock.lastCall[1].data.datasets[0].data).toEqual([2]);
});

test('a pending render skips Chart.js if the panel is hidden before the read finishes', async () => {
    let resolveRuns;
    trackerStorage.getAllRuns.mockReturnValueOnce(new Promise((resolve) => (resolveRuns = resolve)));
    await ui.initialize();
    ui.show();
    ui.hide();
    resolveRuns([caveRun]);
    await flush();
    expect(createChart).not.toHaveBeenCalled();

    ui.show();
    await flush();
    expect(createChart).toHaveBeenCalledOnce();
});

test('timer ticks update progress and hibernation without rereading or rebuilding run history', async () => {
    await ui.initialize();
    const run = {
        dungeonName: 'Cave',
        tier: 0,
        currentWave: 1,
        maxWaves: 10,
        totalElapsed: 1000,
        keyCountsMap: { Alice: 2 },
    };
    const history = vi.spyOn(ui.history, 'update');
    updateFromTracker(run);
    await flush();
    expect(select('header-runs').textContent).toBe('2');
    expect(select('header-last').textContent).toBe('02:00');
    expect(select('header-keys').textContent).toBe('2');
    expect(select('self-keys').textContent).toBe('2');
    expect(history).toHaveBeenCalledOnce();
    const reads = trackerStorage.getAllRuns.mock.calls.length;

    tracker.hibernationDetected = true;
    tracker.getCurrentRun.mockReturnValue({ ...run, totalElapsed: 5000, currentWave: 3 });
    await vi.advanceTimersByTimeAsync(4000);
    expect(select('current-time').textContent).toBe('00:05');
    expect(select('wave-counter').textContent).toContain('3');
    expect(select('progress-bar').style.transform).toBe('scaleX(0.3)');
    expect(select('progress-text').textContent).toBe('30%');
    expect(select('time-label').textContent.trim()).toBe('Chat:');
    expect(history).toHaveBeenCalledOnce();
    expect(trackerStorage.getAllRuns).toHaveBeenCalledTimes(reads);

    updateFromTracker({ ...run, keyCountsMap: { Alice: 1 } });
    await flush();
    expect(select('header-keys').textContent).toBe('1');
    expect(select('self-keys').textContent).toBe('1');
    expect(trackerStorage.getAllRuns).toHaveBeenCalledTimes(reads);

    updateFromTracker(null, { dungeonName: 'Cave' });
    expect(ui.container.style.display).toBe('none');
    expect(render).toHaveBeenCalledOnce();
    updateFromTracker(run);
    await flush();
    expect(render).toHaveBeenCalledTimes(2);
});

test('deleting a run refreshes both stats and the visible chart', async () => {
    await ui.initialize();
    updateFromTracker({ dungeonName: 'Cave', tier: 0 });
    await flush();
    trackerStorage.deleteRunByTimestamp.mockImplementation(async () => {
        trackerStorage.getAllRuns.mockResolvedValue([caveRun]);
    });

    select('run-history-header').click();
    ui.container.querySelector('.mwi-dt-group-header').click();
    ui.container.querySelector('.mwi-dt-delete-run').click();
    await flush();
    expect(trackerStorage.deleteRunByTimestamp).toHaveBeenCalledWith(towerRun.timestamp);
    expect(select('header-runs').textContent).toBe('1');
    expect(createChart.mock.lastCall[1].data.datasets[0].data).toEqual([1]);
});

test('waves reuse pending and rendered history but a write, character change or new run invalidates it', async () => {
    storage.getJSON.mockResolvedValue({ isChartExpanded: false });
    await ui.initialize();
    const run = { dungeonName: 'Cave', tier: 0, currentWave: 1, maxWaves: 50, keyCountsMap: { Alice: 2 } };
    let resolveRuns;
    trackerStorage.getAllRuns.mockReturnValueOnce(new Promise((resolve) => (resolveRuns = resolve)));
    updateFromTracker(run);
    updateFromTracker({ ...run, currentWave: 2 });
    expect(trackerStorage.getAllRuns).toHaveBeenCalledOnce();
    resolveRuns([caveRun]);
    await flush();
    expect(select('header-runs').textContent).toBe('1');
    const list = select('run-list').firstElementChild;

    for (let currentWave = 3; currentWave <= 50; currentWave++) {
        updateFromTracker({ ...run, currentWave, keyCountsMap: { Alice: 2 } });
    }
    await flush();
    expect(trackerStorage.getAllRuns).toHaveBeenCalledOnce();
    expect(select('run-list').firstElementChild).toBe(list);
    expect(select('progress-bar').style.transform).toBe('scaleX(1)');
    expect(select('progress-text').textContent).toBe('100%');

    trackerStorage.historyRevision++;
    updateFromTracker(run);
    await flush();
    expect(select('header-runs').textContent).toBe('2');

    trackerStorage.getRunsKey.mockReturnValue('allRuns_2');
    trackerStorage.getAllRuns.mockResolvedValue([]);
    updateFromTracker(run);
    await flush();
    expect(select('header-runs').textContent).toBe('0');
    updateFromTracker(null);
    trackerStorage.getAllRuns.mockResolvedValue([towerRun]);
    updateFromTracker(run);
    await flush();
    expect(select('header-runs').textContent).toBe('1');
    expect(trackerStorage.getAllRuns).toHaveBeenCalledTimes(4);
});

test('opening a group exposes the complete history once and supports deletion from the last block', async () => {
    const runs = caveHistory(61);
    trackerStorage.getAllRuns.mockResolvedValue(runs);
    await ui.initialize();
    updateFromTracker({ dungeonName: 'Cave', tier: 0 });
    await flush();

    select('run-history-header').click();
    const header = ui.container.querySelector('.mwi-dt-group-header');
    const rows = () => [...select('run-list').querySelectorAll('[data-run-timestamp]')];
    expect(rows()).toHaveLength(0);
    header.click();
    const first = rows()[0];
    expect(first.textContent).toContain('#61');
    expect(first.parentElement.childElementCount).toBe(25);
    header.click();
    header.click();
    expect(rows()[0]).toBe(first);
    expect(rows().map((row) => row.dataset.runTimestamp)).toEqual(runs.map((run) => run.timestamp));
    expect(rows().at(-1).textContent).toContain('#1');

    trackerStorage.getAllRuns.mockResolvedValue(runs.slice(0, -1));
    rows().at(-1).querySelector('button').click();
    await flush();
    expect(trackerStorage.deleteRunByTimestamp).toHaveBeenCalledWith(runs.at(-1).timestamp);
    expect(select('header-runs').textContent).toBe('60');
    expect(rows()).toHaveLength(60);
    expect(rows().at(-1).dataset.runTimestamp).toBe(runs[59].timestamp);
});

test('a large history jumps straight to its final block and ignores stale observers', async () => {
    let watcher;
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback, options) {
                this.callback = callback;
                this.root = options.root;
                watcher = this;
            }
            observe = vi.fn();
            unobserve = vi.fn();
            disconnect = vi.fn();
        }
    );
    const runs = caveHistory(5003);
    trackerStorage.getAllRuns.mockResolvedValue(runs);
    await ui.initialize();
    updateFromTracker({ dungeonName: 'Cave', tier: 0 });
    await flush();
    select('run-history-header').click();
    ui.container.querySelector('.mwi-dt-group-header').click();
    const list = select('run-list');
    expect(list.querySelectorAll('[data-run-timestamp]')).toHaveLength(25);
    expect(watcher.root).toBe(list);
    const last = watcher.observe.mock.lastCall[0];
    watcher.callback([{ target: last, isIntersecting: true }]);
    expect(last.children).toHaveLength(3);
    expect(last.lastElementChild.dataset.runTimestamp).toBe(runs.at(-1).timestamp);
    expect(watcher.unobserve).toHaveBeenCalledWith(last);
    const pending = watcher.observe.mock.calls[0][0];
    trackerStorage.getAllRuns.mockResolvedValue([towerRun]);
    await ui.updateRunHistory();
    expect(watcher.disconnect).toHaveBeenCalledOnce();
    watcher.callback([{ target: pending, isIntersecting: true }]);
    expect(pending.childElementCount).toBe(0);
});

test('runway uses clears for the same party regardless of key order', async () => {
    trackerStorage.getAllRuns.mockResolvedValue(caveHistory(3).map((run) => ({ ...run, teamKey: 'Alice,Bob' })));
    await ui.initialize();
    updateFromTracker({ dungeonName: 'Cave', tier: 0, keyCountsMap: { Bob: 1, Alice: 4 } });
    await flush();
    const estimate = select('header-keys-runway');
    expect(estimate.textContent).toContain('4m');
    updateFromTracker({ dungeonName: 'Cave', tier: 0, keyCountsMap: { Eve: 1, Alice: 4 } });
    expect(estimate.textContent).toBe('');
});

test('party changes during and after a read preserve the 500 open rows and update the key estimate', async () => {
    storage.getJSON.mockResolvedValue({ isChartExpanded: false });
    await ui.initialize();
    let resolveRuns;
    trackerStorage.getAllRuns.mockReturnValueOnce(new Promise((resolve) => (resolveRuns = resolve)));
    const runs = caveHistory(500);
    const run = { dungeonName: 'Cave', tier: 0, keyCountsMap: { Alice: 5 } };
    updateFromTracker(run);
    updateFromTracker({ ...run, keyCountsMap: { Alice: 2 } });
    resolveRuns(runs);
    await flush();
    expect(select('header-keys').textContent).toBe('2');
    const estimate = select('header-keys-runway');
    expect(estimate.textContent).toContain('2m');
    select('run-history-header').click();
    ui.container.querySelector('.mwi-dt-group-header').click();
    const list = select('run-list');
    const rows = list.querySelectorAll('[data-run-timestamp]');
    expect(rows).toHaveLength(500);
    expect(list.querySelector('[data-start]')).toBeNull();
    list.scrollTop = 1200;
    const keyRow = select('keys-list').firstElementChild;
    updateFromTracker({ ...run, keyCountsMap: { Alice: 0 } });
    expect(estimate.textContent).toBe('');
    updateFromTracker(run);
    expect(estimate.textContent).toContain('5m');
    expect(select('keys-list').firstElementChild).toBe(keyRow);
    expect(keyRow.lastElementChild.textContent).toBe('5');
    updateFromTracker({ ...run, keyCountsMap: { Alice: 3, Bob: 1 } });
    expect(estimate.textContent).toBe('');
    expect(select('keys-list').textContent).toContain('Bob');
    updateFromTracker({ ...run, dungeonName: 'Tower' });
    await flush();
    expect(estimate.textContent).toBe('');
    expect(trackerStorage.getAllRuns).toHaveBeenCalledOnce();
    expect(list.scrollTop).toBe(1200);
    expect(list.querySelectorAll('[data-run-timestamp]')[499]).toBe(rows[499]);
});

test('run results, timestamps, names and real delete controls survive compact rendering', async () => {
    const localTime = new Date(2025, 0, 12, 15, 34, 56).toISOString();
    storage.getJSON.mockResolvedValue({ isChartExpanded: false });
    trackerStorage.getAllRuns.mockResolvedValue([
        { ...towerRun, timestamp: localTime, result: 'fail' },
        { ...caveRun, result: 'cancel' },
    ]);
    await ui.initialize();
    updateFromTracker({ dungeonName: 'Cave', tier: 0 });
    await flush();
    select('run-history-header').click();
    ui.container.querySelector('.mwi-dt-group-header').click();
    const [failed, canceled] = select('run-list').querySelectorAll('[data-run-timestamp]');
    expect(failed.textContent).toMatch(/#2\s+.*FAILED.*02:00.*Tower/);
    expect(canceled.textContent).toMatch(/#1\s+.*CANCELED.*01:00.*Cave/);
    expect(failed.dataset.runTimestamp).toBe(localTime);
    expect(failed.textContent).toContain('(01-12 15:34:56)');
    const button = canceled.querySelector('button');
    expect(button.title).toBe('Delete this run');
    expect(button.getAttribute('aria-label')).toBe(button.title);
    expect(button.type).toBe('button');
});
