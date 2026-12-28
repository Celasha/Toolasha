/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    dataHandlers: new Map(),
    settingHandlers: new Map(),
    loadoutUpdateHandlers: new Set(),
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn((event, handler) => mocks.dataHandlers.set(event, handler)),
        off: vi.fn((event, handler) => {
            if (mocks.dataHandlers.get(event) === handler) mocks.dataHandlers.delete(event);
        }),
        getInventory: vi.fn(() => []),
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn(() => vi.fn()),
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        onSettingChange: vi.fn((key, handler) => mocks.settingHandlers.set(key, handler)),
        offSettingChange: vi.fn((key, handler) => {
            if (mocks.settingHandlers.get(key) === handler) mocks.settingHandlers.delete(key);
        }),
    },
}));

vi.mock('../../core/loadout-state.js', () => ({
    default: {
        onUpdate: vi.fn((handler) => mocks.loadoutUpdateHandlers.add(handler)),
        offUpdate: vi.fn((handler) => mocks.loadoutUpdateHandlers.delete(handler)),
    },
}));

vi.mock('./action-panel-sort.js', () => ({
    default: { initialize: vi.fn(async () => {}), clearAllPanels: vi.fn() },
}));

vi.mock('./action-filter.js', () => ({ default: {} }));

import config from '../../core/config.js';
import loadoutState from '../../core/loadout-state.js';
import gatheringStats from './gathering-stats.js';

describe('GatheringStats saved-loadout hot-path refresh wiring', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.dataHandlers.clear();
        mocks.settingHandlers.clear();
        mocks.loadoutUpdateHandlers.clear();
        vi.clearAllMocks();
    });

    afterEach(() => {
        gatheringStats.disable();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test('initialize subscribes to LoadoutState updates and the loadoutSnapshot setting', async () => {
        await gatheringStats.initialize();

        expect(loadoutState.onUpdate).toHaveBeenCalledTimes(1);
        expect(config.onSettingChange).toHaveBeenCalledWith('loadoutSnapshot', expect.any(Function));
    });

    test('a LoadoutState update schedules exactly one debounced refresh', async () => {
        await gatheringStats.initialize();
        const updateAllStats = vi.spyOn(gatheringStats, 'updateAllStats').mockImplementation(() => {});

        for (const handler of mocks.loadoutUpdateHandlers) handler();
        expect(updateAllStats).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);
        expect(updateAllStats).toHaveBeenCalledTimes(1);
    });

    test('an items_updated event and a LoadoutState update in the same tick coalesce into one refresh', async () => {
        await gatheringStats.initialize();
        const updateAllStats = vi.spyOn(gatheringStats, 'updateAllStats').mockImplementation(() => {});

        mocks.dataHandlers.get('items_updated')();
        for (const handler of mocks.loadoutUpdateHandlers) handler();

        vi.advanceTimersByTime(300);
        expect(updateAllStats).toHaveBeenCalledTimes(1);
    });

    test('ranks gathering tiles once, 300 ms after the last tile update', () => {
        const rank = vi.spyOn(gatheringStats, 'addBestActionIndicators');

        gatheringStats.scheduleIndicatorUpdate();
        vi.advanceTimersByTime(200);
        gatheringStats.scheduleIndicatorUpdate();
        vi.advanceTimersByTime(299);
        expect(rank).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(rank).toHaveBeenCalledTimes(1);
    });

    test('disable unsubscribes from LoadoutState updates and the setting symmetrically', async () => {
        await gatheringStats.initialize();
        const handler = [...mocks.loadoutUpdateHandlers][0];

        gatheringStats.disable();

        expect(loadoutState.offUpdate).toHaveBeenCalledWith(handler);
        expect(config.offSettingChange).toHaveBeenCalledWith('loadoutSnapshot', expect.any(Function));
        expect(mocks.loadoutUpdateHandlers.size).toBe(0);
        expect(mocks.settingHandlers.has('loadoutSnapshot')).toBe(false);
    });

    test('subscribes to the common buffs_updated event (TLA-028) and schedules a debounced refresh', async () => {
        await gatheringStats.initialize();
        expect(mocks.dataHandlers.has('buffs_updated')).toBe(true);

        const updateAllStats = vi.spyOn(gatheringStats, 'updateAllStats').mockImplementation(() => {});
        mocks.dataHandlers.get('buffs_updated')();
        expect(updateAllStats).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);
        expect(updateAllStats).toHaveBeenCalledTimes(1);
    });

    test('disable unsubscribes the buffs_updated handler', async () => {
        await gatheringStats.initialize();

        gatheringStats.disable();

        expect(mocks.dataHandlers.has('buffs_updated')).toBe(false);
    });
});

describe('GatheringStats layout', () => {
    afterEach(() => {
        gatheringStats.actionElements.clear();
        document.body.replaceChildren();
        vi.restoreAllMocks();
    });

    test('avoids rewriting and refitting unchanged tiles, including the best-action markers', () => {
        const fit = vi.spyOn(gatheringStats, 'fitLineFontSizes').mockImplementation(() => {});
        const render = () => {
            for (const [panel, data] of gatheringStats.actionElements) gatheringStats.renderIndicators(panel, data);
            gatheringStats.addBestActionIndicators();
        };
        for (let i = 0; i < 20; i++) {
            const panel = document.createElement('div');
            const displayElement = document.createElement('div');
            panel.append(displayElement);
            document.body.append(panel);
            gatheringStats.actionElements.set(panel, { displayElement, profitPerHour: 50 + i, expPerHour: 10 + i });
        }
        render();
        const [first, second] = [...gatheringStats.actionElements.values()];
        const firstLine = first.displayElement.firstElementChild;
        expect(firstLine).toBeTruthy();
        const records = new MutationObserver(() => {});
        records.observe(document.body, { subtree: true, childList: true, attributes: true });
        fit.mockClear();
        render();
        const writes = records.takeRecords();
        records.disconnect();
        expect(writes).toHaveLength(0);
        expect(fit).not.toHaveBeenCalled();
        expect(first.displayElement.firstElementChild).toBe(firstLine);
        second.profitPerHour = 1000;
        render();
        expect(second.displayElement.textContent).toContain('💰');
        expect(document.body.textContent.match(/💰/gu)).toHaveLength(1);
        expect(first.displayElement.firstElementChild).toBe(firstLine);
        first.displayElement.replaceChildren();
        render();
        expect(first.displayElement.firstElementChild).toBeTruthy();

        for (const data of gatheringStats.actionElements.values()) data.profitPerHour *= -1;
        render();
        expect(first.displayElement.textContent).toContain('💰');
        expect(document.body.textContent.match(/💰/gu)).toHaveLength(1);
    });

    test('coalesces fits before paint and refits after a change in width', () => {
        const frames = [];
        const feature = new gatheringStats.constructor();
        const panel = document.createElement('div');
        const display = document.createElement('div');
        panel.append(display);
        document.body.append(panel);
        const width = vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ width: 120 });
        vi.spyOn(feature, 'syncStatsLayout').mockImplementation(() => {});
        vi.spyOn(feature, 'scheduleStatsLayoutSync').mockImplementation(() => {});
        let resize;
        vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(callback) {
                    resize = (width) => callback([{ target: display, contentRect: { width } }]);
                }
            }
        );
        try {
            feature.getResizeObserver();
            width.mockReturnValueOnce({ width: 0 });
            feature.fitLineFontSizes(panel, display, 0);
            frames.shift()();
            expect(frames).toHaveLength(0);
            width.mockClear();
            resize(120);
            expect(frames).toHaveLength(1);
            feature.fitLineFontSizes(panel, display);
            feature.fitLineFontSizes(panel, display);
            expect(frames).toHaveLength(1);
            frames.shift()();
            expect(width).toHaveBeenCalledTimes(1);
            resize(120);
            expect(frames).toHaveLength(0);
            resize(90);
            expect(frames).toHaveLength(1);
            display.remove();
            frames.shift()();
            expect(width).toHaveBeenCalledTimes(1);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test('updates a changed setting, a lost comparison and an intact tax warning on a retained panel', () => {
        const feature = new gatheringStats.constructor();
        vi.spyOn(feature, 'fitLineFontSizes').mockImplementation(() => {});
        const addPanel = (profitPerHour, expPerHour) => {
            const panel = document.createElement('div');
            const displayElement = document.createElement('div');
            panel.append(displayElement);
            document.body.append(panel);
            const data = { displayElement, profitPerHour, expPerHour, excludeSellTax: true };
            feature.actionElements.set(panel, data);
            feature.renderIndicators(panel, data);
            return panel;
        };
        const positive = addPanel(10, 5000);
        const negative = addPanel(-10, 1000);
        feature.addBestActionIndicators();
        const warning = positive.querySelector('[data-stat="profit"] span');
        expect(warning?.textContent).toBe('⚠');
        expect(positive.textContent).toContain('💰');
        expect(negative.querySelector('[data-stat="overall"]').title).toBeTruthy();
        positive.remove();
        feature.addBestActionIndicators();
        expect(negative.querySelector('[data-stat="overall"]').title).toBe('');
        expect(feature.actionElements.get(negative).effectiveXpPerHour).toBeNull();
        config.getSetting.mockReturnValueOnce(false).mockReturnValueOnce(true);
        feature.renderIndicators(negative, feature.actionElements.get(negative));
        expect(negative.querySelector('[data-stat="profit"]')).toBeNull();
        expect(negative.querySelector('[data-stat="exp"]')).toBeTruthy();
    });
});

test('reveals an unchanged tile that was detached during its first fit', () => {
    const feature = new gatheringStats.constructor();
    const panel = document.createElement('div');
    const displayElement = document.createElement('div');
    panel.append(displayElement);
    document.body.append(panel);
    const data = { displayElement, actionHrid: '/actions/test', profitPerHour: 10, expPerHour: 20 };
    feature.actionElements.set(panel, data);
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ width: 120 });
    vi.spyOn(feature, 'syncStatsLayout').mockImplementation(() => {});
    vi.spyOn(feature, 'scheduleStatsLayoutSync').mockImplementation(() => {});

    try {
        feature.renderIndicators(panel, data);
        panel.remove();
        frames.shift()();
        expect(displayElement.style.visibility).toBe('hidden');
        document.body.append(panel);
        feature.renderIndicators(panel, data);
        frames.shift()();
        expect(displayElement.style.visibility).toBe('');
    } finally {
        panel.remove();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    }
});
