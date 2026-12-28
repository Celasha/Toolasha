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
        getActionDetails: vi.fn(() => null),
        getEquipment: vi.fn(() => new Map()),
        getActionDrinkSlots: vi.fn(() => []),
        getInitClientData: vi.fn(() => ({ itemDetailMap: {} })),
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

vi.mock('../../api/marketplace.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));

vi.mock('./action-panel-sort.js', () => ({
    default: {
        initialize: vi.fn(async () => {}),
        clearAllPanels: vi.fn(),
        updateMaxProduceable: vi.fn(),
        updateProfit: vi.fn(),
        updateExpPerHour: vi.fn(),
        isPinned: vi.fn(() => false),
    },
}));

vi.mock('./action-filter.js', () => ({ default: { isFilterHidden: vi.fn(() => false) } }));

import config from '../../core/config.js';
import loadoutState from '../../core/loadout-state.js';
import dataManager from '../../core/data-manager.js';
import maxProduceable from './max-produceable.js';

describe('MaxProduceable saved-loadout hot-path refresh wiring', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.dataHandlers.clear();
        mocks.settingHandlers.clear();
        mocks.loadoutUpdateHandlers.clear();
        vi.clearAllMocks();
    });

    afterEach(async () => {
        await maxProduceable.disable();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test('initialize subscribes to LoadoutState updates and the loadoutSnapshot setting', async () => {
        await maxProduceable.initialize();

        expect(loadoutState.onUpdate).toHaveBeenCalledTimes(1);
        expect(config.onSettingChange).toHaveBeenCalledWith('loadoutSnapshot', expect.any(Function));
    });

    test('a LoadoutState update schedules exactly one debounced refresh', async () => {
        await maxProduceable.initialize();
        const updateAllCounts = vi.spyOn(maxProduceable, 'updateAllCounts').mockImplementation(() => {});

        for (const handler of mocks.loadoutUpdateHandlers) handler();
        expect(updateAllCounts).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);
        expect(updateAllCounts).toHaveBeenCalledTimes(1);
    });

    test('toggling loadoutSnapshot refreshes immediately', async () => {
        await maxProduceable.initialize();
        const updateAllCounts = vi.spyOn(maxProduceable, 'updateAllCounts').mockImplementation(() => {});

        mocks.settingHandlers.get('loadoutSnapshot')();
        expect(updateAllCounts).toHaveBeenCalledTimes(1);
    });

    test('an items_updated event and a LoadoutState update in the same tick coalesce into one refresh', async () => {
        await maxProduceable.initialize();
        const updateAllCounts = vi.spyOn(maxProduceable, 'updateAllCounts').mockImplementation(() => {});

        mocks.dataHandlers.get('items_updated')();
        for (const handler of mocks.loadoutUpdateHandlers) handler();

        vi.advanceTimersByTime(300);
        expect(updateAllCounts).toHaveBeenCalledTimes(1);
    });

    test('disable unsubscribes from LoadoutState updates and the setting symmetrically', async () => {
        await maxProduceable.initialize();
        const handler = [...mocks.loadoutUpdateHandlers][0];

        await maxProduceable.disable();

        expect(loadoutState.offUpdate).toHaveBeenCalledWith(handler);
        expect(config.offSettingChange).toHaveBeenCalledWith('loadoutSnapshot', expect.any(Function));
        expect(mocks.loadoutUpdateHandlers.size).toBe(0);
        expect(mocks.settingHandlers.has('loadoutSnapshot')).toBe(false);
    });

    test('subscribes to the common buffs_updated event (TLA-028) and schedules a debounced refresh', async () => {
        await maxProduceable.initialize();
        expect(mocks.dataHandlers.has('buffs_updated')).toBe(true);

        const updateAllCounts = vi.spyOn(maxProduceable, 'updateAllCounts').mockImplementation(() => {});
        mocks.dataHandlers.get('buffs_updated')();
        expect(updateAllCounts).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);
        expect(updateAllCounts).toHaveBeenCalledTimes(1);
    });

    test('disable unsubscribes the buffs_updated handler', async () => {
        await maxProduceable.initialize();

        await maxProduceable.disable();

        expect(mocks.dataHandlers.has('buffs_updated')).toBe(false);
    });
});

describe('MaxProduceable.calculateMaxProduceable - upgrade item enhancement-level collision', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dataManager.getEquipment.mockReturnValue(new Map());
        dataManager.getActionDrinkSlots.mockReturnValue([]);
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
        dataManager.getActionDetails.mockReturnValue({
            type: '/action_types/tailoring',
            inputItems: [{ itemHrid: '/items/icy_cloth', count: 6 }],
            upgradeItemHrid: '/items/bamboo_robe_top',
        });
    });

    test.each([true, false])('only the +0 stack counts when +5 is first = %s', (enhancedFirst) => {
        const stacks = [
            {
                itemHrid: '/items/bamboo_robe_top',
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 0,
                count: 13545,
            },
            {
                itemHrid: '/items/bamboo_robe_top',
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 5,
                count: 1,
            },
        ];
        if (enhancedFirst) stacks.reverse();
        dataManager.getInventory.mockReturnValue([
            { itemHrid: '/items/icy_cloth', itemLocationHrid: '/item_locations/inventory', count: 999999 },
            ...stacks,
        ]);

        expect(maxProduceable.calculateMaxProduceable('/actions/tailoring/icy_robe_top')).toBe(13545);
    });

    test('inventory can be unavailable before the initial character load', () => {
        dataManager.getInventory.mockReturnValue(null);
        expect(maxProduceable.calculateMaxProduceable('/actions/tailoring/icy_robe_top')).toBeNull();
    });

    test('owning only an enhanced copy (no +0) is treated as having none of the upgrade item', () => {
        dataManager.getInventory.mockReturnValue([
            { itemHrid: '/items/icy_cloth', itemLocationHrid: '/item_locations/inventory', count: 999999 },
            {
                itemHrid: '/items/bamboo_robe_top',
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 5,
                count: 1,
            },
        ]);

        expect(maxProduceable.calculateMaxProduceable('/actions/tailoring/icy_robe_top')).toBe(0);
    });

    test('the same collision protection applies to an ordinary (non-upgrade) input item', () => {
        dataManager.getActionDetails.mockReturnValue({
            type: '/action_types/tailoring',
            inputItems: [{ itemHrid: '/items/bamboo_robe_top', count: 1 }],
        });
        dataManager.getInventory.mockReturnValue([
            {
                itemHrid: '/items/bamboo_robe_top',
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 0,
                count: 13545,
            },
            {
                itemHrid: '/items/bamboo_robe_top',
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 5,
                count: 1,
            },
        ]);

        expect(maxProduceable.calculateMaxProduceable('/actions/tailoring/icy_robe_top')).toBe(13545);
    });
});

describe('MaxProduceable.updateCount - unchanged render', () => {
    let panel;
    let display;

    beforeEach(() => {
        dataManager.getActionDetails.mockReturnValue(null); // No profit/exp lookups: only the can-produce line renders
        panel = document.createElement('div');
        display = document.createElement('div');
        panel.appendChild(display);
        document.body.appendChild(panel);
        maxProduceable.actionElements.set(panel, { actionHrid: '/actions/test', displayElement: display });
        vi.spyOn(maxProduceable, 'fitLineFontSizes').mockImplementation(() => {});
    });

    afterEach(() => {
        maxProduceable.actionElements.clear();
        panel.remove();
        vi.restoreAllMocks();
    });

    test('only confirmed positive production prices earn a profit marker', () => {
        const data = maxProduceable.actionElements.get(panel);
        display.innerHTML = '<span data-stat="profit">Profit</span>';
        data.profitPerHour = -1;
        maxProduceable.addBestActionIndicators();
        expect(display.textContent).toBe('Profit');
        data.profitPerHour = 1;
        data.outputPriceEstimated = true;
        maxProduceable.addBestActionIndicators();
        expect(display.textContent).toBe('Profit');
        data.outputPriceEstimated = false;
        maxProduceable.addBestActionIndicators();
        expect(display.textContent).toContain('💰');
    });

    test('keeps the existing line elements when the rendered text is unchanged', async () => {
        vi.spyOn(maxProduceable, 'calculateMaxProduceable').mockReturnValue(5);

        await maxProduceable.updateCount(panel, new Map());
        const firstLine = display.firstElementChild;
        expect(firstLine).not.toBeNull();
        expect(maxProduceable.fitLineFontSizes).toHaveBeenCalledTimes(1);

        await maxProduceable.updateCount(panel, new Map());

        expect(display.firstElementChild).toBe(firstLine);
        expect(maxProduceable.fitLineFontSizes).toHaveBeenCalledTimes(1);
    });

    test('rewrites the lines when the text changes', async () => {
        const calc = vi.spyOn(maxProduceable, 'calculateMaxProduceable').mockReturnValue(5);

        await maxProduceable.updateCount(panel, new Map());
        const firstLine = display.firstElementChild;

        calc.mockReturnValue(6);
        await maxProduceable.updateCount(panel, new Map());

        expect(display.firstElementChild).not.toBe(firstLine);
        expect(maxProduceable.fitLineFontSizes).toHaveBeenCalledTimes(2);
    });

    test('shows the display again after it was hidden for an unavailable count', async () => {
        const calc = vi.spyOn(maxProduceable, 'calculateMaxProduceable').mockReturnValue(5);
        await maxProduceable.updateCount(panel, new Map());

        calc.mockReturnValue(null);
        await maxProduceable.updateCount(panel, new Map());
        expect(display.style.display).toBe('none');

        calc.mockReturnValue(5);
        await maxProduceable.updateCount(panel, new Map());
        expect(display.style.display).toBe('block');
    });
});

test('reveals an unchanged tile that was detached during its first fit', async () => {
    const feature = new maxProduceable.constructor();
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
    vi.spyOn(feature, 'calculateMaxProduceable').mockReturnValue(5);
    dataManager.getActionDetails.mockReturnValue(null);
    try {
        await feature.updateCount(panel, new Map());
        panel.remove();
        frames.shift()();
        expect(displayElement.style.visibility).toBe('hidden');
        document.body.append(panel);
        await feature.updateCount(panel, new Map());
        frames.shift()();
        expect(displayElement.style.visibility).toBe('');
    } finally {
        panel.remove();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    }
});
