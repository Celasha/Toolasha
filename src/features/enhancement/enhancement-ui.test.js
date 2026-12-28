/* @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import enhancementUI from './enhancement-ui.js';
import enhancementTracker from './enhancement-tracker.js';
import { createSession, initializeLevelTracking } from './enhancement-session.js';

vi.mock('./enhancement-tracker.js', () => ({ default: { getAllSessions: vi.fn() } }));
vi.mock('../../core/data-manager.js', () => ({ default: { getInitClientData: () => ({}) } }));
vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: (key) => key === 'enhancementTracker',
        getSettingValue: (_key, fallback) => fallback,
        onSettingChange: vi.fn(),
        offSettingChange: vi.fn(),
    },
}));

let session;
beforeEach(() => {
    vi.useFakeTimers();
    session = createSession('/items/test', 'Test', 1, 10);
    initializeLevelTracking(session, 1);
    session.totalXP = 100;
    session.coinCost = 100;
    enhancementTracker.getAllSessions.mockReturnValue({ [session.id]: session });
    enhancementUI.initialize();
});
afterEach(() => {
    enhancementUI.cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

test('ticks update time and XP/h without rebuilding levels or collapsing open costs', () => {
    const table = document.querySelector('#enhancementPanelContent table');
    expect(table).toBeTruthy();
    const rate = document.querySelector('[data-session-rate]');
    const initialRate = rate.textContent;
    const costs = document.getElementById('cost-details-' + session.id);
    costs.style.display = 'block';
    vi.advanceTimersByTime(4000);
    expect(rate.textContent).toBe(initialRate);
    vi.advanceTimersByTime(1000);
    expect(rate.textContent).toBe(enhancementUI.formatNumber(72000));
    expect(document.querySelector('[data-session-duration]').textContent).toBe(enhancementUI.formatDuration(5));
    expect(table.isConnected).toBe(true);
    expect(costs.isConnected).toBe(true);
    expect(costs.style.display).toBe('block');
    session.totalXP = 200;
    enhancementUI.scheduleUpdate();
    vi.advanceTimersByTime(100);
    expect(document.querySelector('[data-session-rate]').textContent).toBe(enhancementUI.formatNumber(144000));
    expect(document.getElementById('cost-details-' + session.id).style.display).toBe('block');
});

test('hidden and collapsed clocks catch up on reveal and no work survives cleanup', () => {
    const clock = document.querySelector('[data-session-duration]');
    const initial = clock.textContent;
    enhancementUI.hide();
    vi.advanceTimersByTime(6000);
    expect(clock.textContent).toBe(initial);
    enhancementUI.show();
    expect(clock.textContent).toBe(enhancementUI.formatDuration(6));
    enhancementUI.toggleCollapse();
    vi.advanceTimersByTime(6000);
    expect(clock.textContent).toBe(enhancementUI.formatDuration(6));
    enhancementUI.toggleCollapse();
    expect(clock.textContent).toBe(enhancementUI.formatDuration(12));
    const render = vi.spyOn(enhancementUI, 'updateUI');
    enhancementUI.scheduleUpdate();
    enhancementUI.cleanup();
    vi.advanceTimersByTime(2000);
    expect(render).not.toHaveBeenCalled();
});
