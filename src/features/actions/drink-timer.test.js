/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    drinkTimerEnabled: true,
    settingChangeHandlers: {},
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn((key) => (key === 'drinkTimer' ? mocks.drinkTimerEnabled : false)),
        getSettingValue: vi.fn((_key, fallback) => fallback),
        onSettingChange: vi.fn((key, callback) => {
            mocks.settingChangeHandlers[key] = callback;
        }),
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn(() => vi.fn()),
        onReady: vi.fn((_name, callback) => {
            callback();
            return () => {};
        }),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('../../utils/drink-calculator.js', () => ({
    calculateDrinkRemainingSeconds: vi.fn(() => []),
    calculateQueueTimeSeconds: vi.fn(() => 0),
}));

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import drinkTimerFeature from './drink-timer.js';

describe('DrinkTimer feature toggle', () => {
    beforeEach(() => {
        mocks.drinkTimerEnabled = true;
        domObserver.onClass.mockClear();
        document.body.innerHTML = '';
    });

    afterEach(() => {
        drinkTimerFeature.cleanup();
    });

    test('registers a live setting listener for the drinkTimer toggle at module load', () => {
        // setupSettingListener() runs once at module load (see the bottom of drink-timer.js),
        // before any test body executes, so by the time this test runs the handler must
        // already be registered — proving the toggle is wired up, not just the checkbox.
        expect(config.onSettingChange).toHaveBeenCalledWith('drinkTimer', expect.any(Function));
        expect(mocks.settingChangeHandlers.drinkTimer).toBeTypeOf('function');
    });

    test('initialize() is a no-op when the drinkTimer setting is disabled', () => {
        mocks.drinkTimerEnabled = false;
        drinkTimerFeature.initialize();

        expect(domObserver.onClass).not.toHaveBeenCalled();
    });

    test('toggling the drinkTimer setting off calls cleanup, and back on calls initialize', () => {
        drinkTimerFeature.initialize();
        expect(domObserver.onClass).toHaveBeenCalledOnce();
        const unregister = domObserver.onClass.mock.results[0].value;
        const container = document.createElement('div');
        container.className = 'GatheringProductionSkillPanel_consumablesContainer_abc';
        const marker = document.createElement('div');
        marker.className = 'mwi-drink-timer';
        container.appendChild(marker);
        document.body.appendChild(container);

        // Simulate the settings panel checkbox being unchecked.
        mocks.settingChangeHandlers.drinkTimer(false);
        expect(document.querySelector('.mwi-drink-timer')).toBeNull();
        expect(unregister).toHaveBeenCalledOnce();

        // Simulate the checkbox being re-checked.
        mocks.drinkTimerEnabled = true;
        mocks.settingChangeHandlers.drinkTimer(true);
        expect(domObserver.onClass).toHaveBeenCalledTimes(2);
    });
});

test('inventory ticks only touch mounted drink panels and keep an unchanged timer in place', async () => {
    const { default: dataManager } = await import('../../core/data-manager.js');
    const { calculateDrinkRemainingSeconds } = await import('../../utils/drink-calculator.js');
    const root = document.createElement('div');
    root.id = 'root';
    document.body.replaceChildren(root);
    drinkTimerFeature.initialize();
    const update = dataManager.on.mock.calls.findLast(([key]) => key === 'items_updated')[1];
    const scan = vi.spyOn(document, 'querySelectorAll');
    try {
        update();
        expect(scan).not.toHaveBeenCalled();
        const panel = document.createElement('div');
        panel.className = 'GatheringProductionSkillPanel_consumablesContainer';
        panel.innerHTML = '<div class="ActionTypeConsumableSlots_actionTypeConsumableSlots"></div>';
        root.append(panel);
        root._reactRootContainer = {
            current: {
                stateNode: panel.firstElementChild,
                return: { memoizedProps: { actionTypeHrid: '/action_types/foraging' } },
            },
        };
        const drink = { itemHrid: '/items/tea', name: 'Tea', totalSeconds: 3600 };
        calculateDrinkRemainingSeconds.mockReturnValue([drink]);
        const onPanel = domObserver.onClass.mock.calls.findLast(([name]) => name === 'DrinkTimer')[2];
        // The slot was mounted while the panel still had its placeholder class.
        const panelClass = panel.className;
        panel.className = 'placeholder';
        onPanel(panel.firstElementChild);
        expect(panel.querySelector('.mwi-drink-timer')).toBeNull();
        panel.className = panelClass;
        update();
        const timer = panel.querySelector('.mwi-drink-timer');
        expect(timer?.textContent).toContain('1h');
        update();
        expect(panel.querySelector('.mwi-drink-timer')).toBe(timer);
        drink.totalSeconds = 7200;
        panel.className = 'placeholder';
        update();
        expect(panel.textContent).toContain('1h');
        panel.className = panelClass;
        update();
        expect(panel.textContent).toContain('2h');
        calculateDrinkRemainingSeconds.mockReturnValue([]);
        update();
        expect(panel.querySelector('.mwi-drink-timer')).toBeNull();
        panel.remove();
        calculateDrinkRemainingSeconds.mockClear();
        update();
        expect(calculateDrinkRemainingSeconds).not.toHaveBeenCalled();
    } finally {
        scan.mockRestore();
        drinkTimerFeature.cleanup();
        document.body.replaceChildren();
    }
});
