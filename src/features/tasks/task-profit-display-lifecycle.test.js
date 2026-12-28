// @vitest-environment jsdom

import { afterEach, describe, expect, test, vi } from 'vitest';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import * as actionCalculator from '../../utils/action-calculator.js';
import { timeReadable } from '../../utils/formatters.js';
import * as calculator from './task-profit-calculator.js';
import { TaskProfitDisplay } from './task-profit-display.js';

vi.mock('../market/expected-value-calculator.js', () => ({ default: { isInitialized: true } }));

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.innerHTML = '';
});

describe('TaskProfitDisplay timeout lifecycle', () => {
    test('removes completed timeout IDs from the owned registry', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const callback = vi.fn();

        feature._scheduleTimeout(callback, 250);
        expect(feature.pendingTimeouts.size).toBe(1);

        vi.advanceTimersByTime(250);

        expect(callback).toHaveBeenCalledTimes(1);
        expect(feature.pendingTimeouts.size).toBe(0);
    });

    test('disable cancels pending callbacks so removed UI cannot be recreated', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const callback = vi.fn();

        feature._scheduleTimeout(callback, 250);
        feature.disable();
        vi.advanceTimersByTime(250);

        expect(callback).not.toHaveBeenCalled();
        expect(feature.pendingTimeouts.size).toBe(0);
    });

    test('task cards appearing together share one profit pass', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const update = vi.spyOn(feature, 'updateTaskProfits').mockImplementation(() => {});

        for (let i = 0; i < 44; i++) {
            feature._setupTaskNode(document.createElement('div'));
        }
        vi.advanceTimersByTime(100);

        expect(update).toHaveBeenCalledTimes(1);

        feature._setupTaskNode(document.createElement('div'));
        vi.advanceTimersByTime(100);

        expect(update).toHaveBeenCalledTimes(2);
    });

    test('disable cancels a pending shared pass and lets the next card schedule again', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const update = vi.spyOn(feature, 'updateTaskProfits').mockImplementation(() => {});

        feature._setupTaskNode(document.createElement('div'));
        feature.disable();
        vi.advanceTimersByTime(100);
        expect(update).not.toHaveBeenCalled();

        feature._setupTaskNode(document.createElement('div'));
        vi.advanceTimersByTime(100);
        expect(update).toHaveBeenCalledTimes(1);
    });
});

test('a reroll reads game progress once, ignoring a shorter materials badge from the old task', () => {
    document.body.innerHTML = `<div class="TasksPanel_taskList_x"><div class="RandomTask_randomTask_x">
        <div class="RandomTask_taskInfo__1uasf">
            <div class="RandomTask_name__x">Crafting - New task</div>
            <div>Progress: 20 / 100</div><div class="RandomTask_rewards__YZk7D"></div>
            <div class="RandomTask_action__3eC6o"><div class="mwi-task-profit" data-task-key="Old">
                <div class="mwi-task-materials">📦 3/80 ▸</div>
            </div></div>
        </div>
    </div></div>`;
    const feature = new TaskProfitDisplay();
    const parse = vi.spyOn(feature, 'parseTaskData');
    const add = vi.spyOn(feature, 'addProfitToTask').mockResolvedValue();
    feature.updateTaskProfits();
    expect(parse).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][1]).toMatchObject({ currentProgress: 20, quantity: 100 });
});

test('new cards get a shared queued-indicator pass after the last card settles', async () => {
    vi.useFakeTimers();
    const domObserver = (await import('../../core/dom-observer.js')).default;
    const feature = new TaskProfitDisplay();
    const update = vi.spyOn(feature, 'updateQueuedIndicators').mockImplementation(() => {});
    vi.spyOn(feature, 'updateTaskProfits').mockImplementation(() => {});
    feature.registerDOMObservers();
    const added = domObserver.handlers.find((h) => h.name === 'TaskProfitDisplay-Task').callback;
    for (let i = 0; i < 30; i++) added(document.createElement('div'));
    vi.advanceTimersByTime(145);
    added(document.createElement('div'));
    vi.advanceTimersByTime(5);
    expect(update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(145);
    expect(update).toHaveBeenCalledTimes(1);
    added(document.createElement('div'));
    feature.disable();
    vi.runAllTimers();
    expect(update).toHaveBeenCalledTimes(1);
});

function setupProductionTask(...settings) {
    document.body.innerHTML = `<div id="root" class="TasksPanel_taskList_x"><div class="RandomTask_randomTask_x">
        <div class="RandomTask_taskInfo__1uasf">
            <div class="RandomTask_name__x">Crafting - Plank</div>
            <div id="progress"></div><div class="RandomTask_rewards__YZk7D"></div>
            <div class="RandomTask_action__3eC6o"></div>
        </div>
        <button class="Button_success__6d6kU">Go</button>
    </div></div>`;
    const actionHrid = '/actions/crafting/plank';
    const characterQuest = { id: 1, actionHrid };
    document.querySelector('#root')._reactRootContainer = {
        current: {
            stateNode: document.querySelector('button'),
            return: { memoizedProps: { characterQuest, rerollRandomTaskHandler: vi.fn() } },
        },
    };
    vi.spyOn(config, 'getSetting').mockImplementation((key) => settings.includes(key));
    vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
        actionDetailMap: { [actionHrid]: { type: '/action_types/crafting', baseTimeCost: 4e9 } },
    });
    vi.spyOn(dataManager, 'getEquipment').mockReturnValue(new Map());
    vi.spyOn(dataManager, 'getTaskSpeedBonus').mockReturnValue(0);
    vi.spyOn(dataManager, 'getInventory').mockReturnValue([
        { itemLocationHrid: '/item_locations/inventory', itemHrid: '/items/log', count: 3 },
    ]);
    vi.spyOn(actionCalculator, 'calculateActionStats').mockReturnValue({
        actionTime: 4,
        totalEfficiency: 105,
        efficiencyBreakdown: {},
    });
    const calculate = vi.spyOn(calculator, 'calculateTaskProfit').mockImplementation(async (taskInfo) => ({
        type: 'production',
        taskInfo: { ...taskInfo, actionHrid },
        totalProfit: 300,
        rewards: {
            coins: 100,
            taskTokens: 0,
            purpleGift: 0,
            breakdown: { tokensReceived: 0, tokenValue: 0, giftPerTask: 0 },
        },
        action: {
            totalProfit: 200,
            breakdown: { quantity: taskInfo.quantity, perAction: 2, materialCost: 100 },
            details: {
                itemName: 'Plank',
                priceEach: 3,
                actionsPerHour: 900,
                efficiencyMultiplier: 2.05,
                materialCosts: [{ itemHrid: '/items/log', itemName: 'Log', amount: 1, totalCost: 1, askPrice: 1 }],
            },
        },
    }));
    const feature = new TaskProfitDisplay();
    const add = vi.spyOn(feature, 'addProfitToTask');
    const refresh = async (progress) => {
        document.querySelector('#progress').textContent = `Progress: ${progress} / 100`;
        feature.updateTaskProfits();
        await add.mock.results.at(-1).value;
        return document.querySelector('.mwi-task-profit');
    };
    return { refresh, calculate, characterQuest, feature };
}

test('production progress refreshes remaining materials and time without reprocessing unchanged cards', async () => {
    const { refresh, calculate } = setupProductionTask('taskMaterialsIndicator');
    const checkTime = async (progress, seconds) => {
        const profit = await refresh(progress);
        expect(Number(profit.dataset.completionSeconds)).toBeCloseTo(seconds);
        if (seconds === 0) expect(profit.dataset.completionSeconds).toBe('0');
        expect(profit.textContent).toContain(timeReadable(seconds));
        return profit.querySelector('.mwi-task-materials');
    };

    const badge = await checkTime(20, 160);
    expect(badge.textContent).toContain('3/80');
    expect(await checkTime(20, 160)).toBe(badge);
    expect(calculate).toHaveBeenCalledTimes(1);
    expect((await checkTime(21, 156)).textContent).toContain('3/79');
    expect(await checkTime(100, 0)).toBeNull();
});

test('progress preserves independent profit, production, speed and materials toggles with fresh figures', async () => {
    const { refresh } = setupProductionTask('taskProfitCalculator', 'taskSpeedBreakdown', 'taskMaterialsIndicator');
    const original = await refresh(20);
    original.firstElementChild.click();
    original.querySelector('.mwi-expandable-header[data-section="production"]').click();
    original.querySelector('[data-materials-summary]').click();

    const pending = refresh(21);
    expect(original.isConnected).toBe(true);
    original.querySelector('.mwi-expandable-header[data-section="speedtime"]').click();
    const updated = await pending;
    expect(updated.firstElementChild.textContent).toContain(`${timeReadable(156)} ▾`);
    expect(updated.querySelector('.mwi-task-profit-breakdown').style.display).toBe('block');
    expect(updated.querySelector('.mwi-expandable-section[data-section="production"]').style.display).toBe('block');
    const speed = updated.querySelector('.mwi-expandable-section[data-section="speedtime"]');
    expect(speed.style.display).toBe('block');
    expect(speed.textContent).toContain(timeReadable(156));
    expect(updated.querySelector('[data-materials-summary]').textContent).toContain('3/79 ▾');
    expect(updated.querySelector('[data-materials-detail]').style.display).toBe('block');
    expect(updated.querySelector('[data-materials-detail]').textContent).toContain('3 / 79');

    updated.querySelector('.mwi-expandable-header[data-section="production"]').click();
    updated.firstElementChild.click();
    updated.querySelector('[data-materials-summary]').click();
    const closed = await refresh(23);
    expect(closed.querySelector('.mwi-task-profit-breakdown').style.display).toBe('none');
    expect(closed.querySelector('[data-materials-detail]').style.display).toBe('none');
    closed.firstElementChild.click();
    expect(closed.querySelector('.mwi-expandable-section[data-section="production"]').style.display).toBe('none');
    expect(closed.querySelector('.mwi-expandable-section[data-section="speedtime"]').style.display).toBe('block');
    expect(closed.querySelector('.mwi-expandable-header[data-section="speedtime"]').textContent).toMatch(/▾$/);
});

test('speed-only progress keeps the latest time and toggle, including overlapping updates and disable', async () => {
    const { refresh, feature, calculate } = setupProductionTask('taskSpeedBreakdown');
    const original = await refresh(20);
    original.firstElementChild.click();
    let finishEarlier;
    const calculateNormally = calculate.getMockImplementation();
    calculate.mockImplementationOnce(async (taskInfo) => {
        await new Promise((resolve) => {
            finishEarlier = resolve;
        });
        return calculateNormally(taskInfo);
    });
    const earlier = refresh(21);
    await Promise.all([refresh(23), refresh(23)]);
    finishEarlier();
    await earlier;
    expect(calculate).toHaveBeenCalledTimes(3);
    const updated = document.querySelector('.mwi-task-profit');
    expect(document.querySelectorAll('.mwi-task-profit')).toHaveLength(1);
    expect(updated.dataset.lastProgress).toBe('23');
    expect(updated.firstElementChild.textContent).toContain(`${timeReadable(152)} ▾`);
    expect(updated.lastElementChild.style.display).toBe('block');
    expect(updated.lastElementChild.textContent).toContain(timeReadable(152));
    updated.firstElementChild.click();
    expect(updated.lastElementChild.style.display).toBe('none');

    const pending = refresh(25);
    feature.disable();
    await pending;
    expect(document.querySelector('.mwi-task-profit')).toBeNull();
});

test('a reroll during a progress update resets sections even for an identical action and quantity', async () => {
    const { refresh, characterQuest } = setupProductionTask('taskProfitCalculator', 'taskMaterialsIndicator');
    const original = await refresh(20);
    original.firstElementChild.click();
    original.querySelector('[data-materials-summary]').click();
    const pending = refresh(21);
    characterQuest.coinRerollCount = 1;
    const rerolled = await refresh(0);
    await pending;
    expect(rerolled.dataset.lastProgress).toBe('0');
    expect(rerolled.querySelector('.mwi-task-profit-breakdown').style.display).toBe('none');
    expect(rerolled.querySelector('[data-materials-detail]').style.display).toBe('none');
    original.querySelector('[data-materials-summary]').click();
    expect(original.querySelector('[data-materials-detail]').style.display).toBe('block');
});

test('progress leaves the combat marker and estimate intact for the cached result refresh', () => {
    document.body.innerHTML = `<div class="TasksPanel_taskList_x"><div class="RandomTask_randomTask_x">
        <div class="RandomTask_taskInfo__1uasf">
            <div class="RandomTask_name__x">Defeat - Fly</div>
            <div>Progress: 21 / 100</div><div class="RandomTask_rewards__YZk7D"></div>
            <div class="RandomTask_action__3eC6o">
                <div class="mwi-task-profit" data-task-key="Defeat - Fly|100" style="display:none"></div>
                <div class="mwi-task-profit mwi-combat-est-result" data-last-progress="20"></div>
            </div>
        </div>
    </div></div>`;
    const marker = document.querySelector('[data-task-key="Defeat - Fly|100"]');
    const result = document.querySelector('.mwi-combat-est-result');
    const feature = new TaskProfitDisplay();
    const add = vi.spyOn(feature, 'addProfitToTask').mockResolvedValue();
    feature.updateTaskProfits();
    expect(add).not.toHaveBeenCalled();
    expect(marker.isConnected).toBe(true);
    expect(result.isConnected).toBe(true);
});

test('queued indicators require a Go button even when Claim Reward resolves to the same quest', () => {
    document.body.innerHTML = `<div id="root"><div class="TasksPanel_taskList_x">
        <div class="RandomTask_randomTask_x"><div class="RandomTask_content_x">
            <button class="Button_success__6d6kU">Go</button>
        </div></div>
    </div></div>`;
    const button = document.querySelector('button');
    const characterQuest = { actionHrid: '/actions/crafting/plank' };
    document.querySelector('#root')._reactRootContainer = {
        current: { stateNode: button, return: { memoizedProps: { characterQuest, rerollRandomTaskHandler: vi.fn() } } },
    };
    vi.spyOn(config, 'getSetting').mockImplementation((key) => key === 'taskQueuedIndicator');
    const queue = vi.spyOn(dataManager, 'getCurrentActions').mockReturnValue([characterQuest]);
    const feature = new TaskProfitDisplay();
    feature.updateQueuedIndicators();
    expect(document.querySelector('.mwi-task-queued-badge').textContent).toContain('▶');

    queue.mockReturnValue([{ actionHrid: '/actions/milking/cow' }, characterQuest]);
    feature.updateQueuedIndicators();
    expect(document.querySelector('.mwi-task-queued-badge').textContent).toContain('⏸');

    button.className = 'Button_button__1Fe9z Button_buy__3s24l';
    button.textContent = 'Claim Reward';
    feature.updateQueuedIndicators();
    expect(document.querySelector('.mwi-task-queued-indicator')).toBeNull();
});
