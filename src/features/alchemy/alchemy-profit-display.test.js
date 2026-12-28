// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { mockGetInitClientData, mockCalculateExperienceMultiplier, mockGetStateFingerprint } = vi.hoisted(() => ({
    mockGetInitClientData: vi.fn(),
    mockCalculateExperienceMultiplier: vi.fn(),
    mockGetStateFingerprint: vi.fn(),
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        COLOR_TEXT_SECONDARY: '#888888',
        COLOR_TEXT_PRIMARY: '#ffffff',
        COLOR_INFO: '#60a5fa',
        COLOR_XP_RATE: '#ffffff',
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn(() => vi.fn()),
        onReady: vi.fn((_name, callback) => {
            callback();
            return vi.fn();
        }),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: mockGetInitClientData,
        getSkills: vi.fn(() => []),
        on: vi.fn(),
        off: vi.fn(),
    },
}));

vi.mock('./alchemy-profit.js', () => ({ default: { getStateFingerprint: mockGetStateFingerprint } }));
vi.mock('../market/alchemy-profit-calculator.js', () => ({ default: {} }));
vi.mock('../../utils/experience-parser.js', () => ({
    calculateExperienceMultiplier: mockCalculateExperienceMultiplier,
}));
vi.mock('../../utils/profit-helpers.js', () => ({
    calculateActionsPerHour: vi.fn((seconds) => 3600 / seconds),
}));
vi.mock('../../utils/timer-registry.js', () => ({
    createTimerRegistry: vi.fn(() => ({ clearAll: vi.fn(), registerTimeout: vi.fn() })),
}));

import { AlchemyProfitDisplay } from './alchemy-profit-display.js';
import dataManager from '../../core/data-manager.js';

describe('AlchemyProfitDisplay subscribes to the common buffs_updated event (TLA-028)', () => {
    let display;

    beforeEach(() => {
        vi.clearAllMocks();
        display = new AlchemyProfitDisplay();
    });

    afterEach(() => {
        display.disable();
        vi.useRealTimers();
    });

    test('initialize registers a buffs_updated listener alongside items_updated/consumables_updated', () => {
        display.initialize();

        const subscribedEvents = dataManager.on.mock.calls.map(([event]) => event);
        expect(subscribedEvents).toContain('buffs_updated');
        expect(subscribedEvents).toContain('items_updated');
        expect(subscribedEvents).toContain('consumables_updated');
    });

    test('disable unregisters the buffs_updated listener', () => {
        display.initialize();

        display.disable();

        const [, handler] = dataManager.on.mock.calls.find(([event]) => event === 'buffs_updated');
        expect(dataManager.off).toHaveBeenCalledWith('buffs_updated', handler);
    });

    test('a buffs_updated notification clears the cached fingerprint and re-checks the display while active', () => {
        vi.useFakeTimers();
        display.initialize();
        display.lastFingerprint = 'stale';
        const checkSpy = vi.spyOn(display, 'checkAndUpdateDisplay').mockImplementation(() => {});

        const buffsHandler = dataManager.on.mock.calls.find(([event]) => event === 'buffs_updated')[1];
        buffsHandler();
        vi.advanceTimersByTime(100);

        expect(display.lastFingerprint).toBeNull();
        expect(checkSpy).toHaveBeenCalledTimes(1);
    });
});

describe('Alchemy inline XP/hour calculation', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        mockGetInitClientData.mockReset();
        mockCalculateExperienceMultiplier.mockReset();
        mockGetStateFingerprint.mockReset();
    });

    test('keeps player-repro action subtype base XP formulas distinct', () => {
        const display = Object.create(AlchemyProfitDisplay.prototype);

        // Player video sentinel: Pirate Essence is level 95. Its native Current Action is
        // Coinify, so 105 is correct; 168 is exactly the wrong Transmute formula seen in the bug.
        expect(display.getAlchemyBaseXP('coinify', 95)).toBe(105);
        expect(display.getAlchemyBaseXP('transmute', 95)).toBe(168);

        // Reverse-swap sentinel: Moonstone is level 55. Transmute must be 104, never the
        // queued Pirate/Coinify formula (65).
        expect(display.getAlchemyBaseXP('transmute', 55)).toBe(104);
        expect(display.getAlchemyBaseXP('coinify', 55)).toBe(65);
    });

    test('uses the same expected success/failure XP formula as Level Progress', () => {
        mockGetInitClientData.mockReturnValue({
            itemDetailMap: {
                '/items/test': { itemLevel: 20 },
            },
        });
        mockCalculateExperienceMultiplier.mockReturnValue({ totalMultiplier: 2 });
        const display = Object.create(AlchemyProfitDisplay.prototype);

        // Coinify base XP = item level + 10 = 30. With ×2 wisdom,
        // success gives 60 and failure gives 6. At 50% success: 33 XP/action.
        expect(display.calculateAlchemyXPPerAction('coinify', '/items/test', 0.5)).toBe(33);
    });

    test('converts the shared expected XP/action into exact XP/hour with efficiency', () => {
        const display = Object.create(AlchemyProfitDisplay.prototype);
        display.calculateAlchemyXPPerAction = vi.fn(() => 100);

        const xpPerHour = display.calculateAlchemyXpPerHour('coinify', '/items/test', {
            successRate: 0.8,
            actionTime: 10,
            efficiency: 0.5,
        });

        expect(display.calculateAlchemyXPPerAction).toHaveBeenCalledWith('coinify', '/items/test', 0.8);
        expect(xpPerHour).toBe(54000);
    });

    test('reattaches the cached inline rate when React replaces only the native Experience row', () => {
        mockGetStateFingerprint.mockReturnValue('same-state');

        const component = document.createElement('div');
        component.className = 'SkillActionDetail_alchemyComponent__test';
        component.innerHTML = `
            <div class="SkillActionDetail_info__test">
                <div class="SkillActionDetail_expOnSuccess__test"><span>100</span></div>
                <div id="existing-toolasha-display"></div>
            </div>
        `;
        document.body.appendChild(component);

        const display = new AlchemyProfitDisplay();
        display.displayElement = component.querySelector('#existing-toolasha-display');
        display.lastFingerprint = 'same-state';
        display.inlineXpPerHour = 49332;

        display.checkAndUpdateDisplay();

        const rate = component.querySelector('[data-mwi-inline-xp-owner="alchemy"]');
        expect(rate?.textContent).toBe('· 49.3K XP/hr');
    });

    test('fails closed when the detailed calculation cannot produce a positive rate', () => {
        const display = Object.create(AlchemyProfitDisplay.prototype);
        display.calculateAlchemyXPPerAction = vi.fn(() => 0);

        expect(
            display.calculateAlchemyXpPerHour('coinify', '/items/test', {
                successRate: 1,
                actionTime: 10,
                efficiency: 0,
            })
        ).toBe(0);
        display.calculateAlchemyXPPerAction.mockReturnValue(100);
        expect(
            display.calculateAlchemyXpPerHour('coinify', '/items/test', {
                successRate: 1,
                actionTime: 0,
                efficiency: 0,
            })
        ).toBe(0);
    });
});

test('inventory updates skip absent Alchemy panels, refresh mounted ones and stop on cleanup', async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    document.body.replaceChildren();
    const display = new AlchemyProfitDisplay();
    const { default: domObserver } = await import('../../core/dom-observer.js');
    display.initialize();
    const scan = vi.spyOn(document, 'querySelector');
    const check = vi.spyOn(display, 'checkAndUpdateDisplay');
    try {
        const inventory = dataManager.on.mock.calls.find(([name]) => name === 'items_updated')[1];
        inventory();
        vi.advanceTimersByTime(100);
        expect(scan).not.toHaveBeenCalled();
        expect(check).not.toHaveBeenCalled();

        const component = document.createElement('div');
        component.className = 'SkillActionDetail_alchemyComponent';
        component.innerHTML = '<div class="SkillActionDetail_instructions"></div>';
        document.body.append(component);
        const mount = domObserver.onClass.mock.calls[0][2];
        mount(component);
        inventory();
        vi.advanceTimersByTime(100);
        expect(check).toHaveBeenCalledTimes(2);
        component.remove();
        inventory();
        vi.advanceTimersByTime(100);
        expect(check).toHaveBeenCalledTimes(2);
        expect(display.contentObserver).toBeNull();

        document.body.append(component);
        mount(component);
        const row = document.createElement('div');
        row.className = 'SkillActionDetail_itemRequirements';
        component.append(row);
        await Promise.resolve();
        expect(display.contentChangeTimeout).toBeTruthy();
        display.disable();
        vi.advanceTimersByTime(300);
        expect(check).toHaveBeenCalledTimes(3);
        expect(display.contentChangeTimeout).toBeNull();
    } finally {
        display.disable();
        document.body.replaceChildren();
        vi.restoreAllMocks();
        vi.useRealTimers();
    }
});

test('a repeated mount keeps the pending render for an updated fingerprint', async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    document.body.innerHTML =
        '<div class="SkillActionDetail_alchemyComponent"><div class="SkillActionDetail_info"><div></div></div></div>';
    const component = document.body.firstElementChild;
    const display = new AlchemyProfitDisplay();
    const { default: domObserver } = await import('../../core/dom-observer.js');
    const update = vi.spyOn(display, 'updateDisplay').mockResolvedValue(undefined);
    display.displayElement = component.firstElementChild.firstElementChild;
    display.lastFingerprint = 'old';
    mockGetStateFingerprint.mockReturnValue('next');
    try {
        display.initialize();
        const mount = domObserver.onClass.mock.calls[0][2];
        vi.advanceTimersByTime(60);
        mount(component);
        vi.advanceTimersByTime(40);
        expect(update).toHaveBeenCalledExactlyOnceWith(component.firstElementChild);
    } finally {
        display.disable();
        document.body.replaceChildren();
        vi.useRealTimers();
    }
});

test('only the current time row responds to the retained repeat input', () => {
    const display = new AlchemyProfitDisplay();
    const input = document.createElement('input');
    input.value = '1';
    const metrics = { actionTime: 20, efficiency: 0, efficiencyBreakdown: {} };
    vi.spyOn(display, 'createTrackedCollapsible').mockImplementation((_icon, _title, _summary, content) => content);
    const first = display.createActionSpeedTimeSection(metrics, input).lastElementChild;
    const initial = first.textContent;
    display.removeDisplay();
    const second = display.createActionSpeedTimeSection(metrics, input).lastElementChild;
    input.value = '2';
    input.dispatchEvent(new Event('input'));
    expect(first.textContent).toBe(initial);
    expect(second.textContent).not.toBe(initial);
    const updated = second.textContent;
    display.disable();
    input.value = '3';
    input.dispatchEvent(new Event('change'));
    expect(first.textContent).toBe(initial);
    expect(second.textContent).toBe(updated);
});
