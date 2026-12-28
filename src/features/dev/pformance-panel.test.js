// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({ default: { Z_FLOATING_PANEL: 500 } }));
vi.mock('../../core/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../utils/formatters.js', () => ({ formatFixed: (value, digits) => value.toFixed(digits) }));
vi.mock('../../utils/panel-z-index.js', () => ({
    registerFloatingPanel: vi.fn(),
    unregisterFloatingPanel: vi.fn(),
    bringPanelToFront: vi.fn(),
}));

const { default: panel } = await import('./pformance-panel.js');
let monitor;

beforeEach(() => {
    vi.useFakeTimers();
    monitor = {
        enabled: false,
        windowMs: 2000,
        getAllStats: vi.fn(() => new Map()),
        getSnapshots: vi.fn(() => new Map()),
    };
    vi.stubGlobal('Toolasha', { Core: { performanceMonitor: monitor } });
});

afterEach(() => {
    panel.disable();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

test('collapsing keeps sampling active without rebuilding hidden tables and expands with current data', () => {
    panel.show();
    const toggle = panel.headerEl.querySelector('button');
    const section = panel.contentEl.firstChild;
    toggle.click();
    monitor.getAllStats.mockReturnValue(new Map([['dom:pending', { calls: 7, totalMs: 18, cpuPercent: 0.9 }]]));
    vi.advanceTimersByTime(3000);
    expect(monitor.enabled).toBe(true);
    expect(monitor.getAllStats).toHaveBeenCalledOnce();
    expect(panel.contentEl.firstChild).toBe(section);
    toggle.click();
    expect(monitor.getAllStats).toHaveBeenCalledTimes(2);
    expect(panel.contentEl.firstChild).not.toBe(section);
    const cells = [...panel.contentEl.querySelectorAll('tbody td')].map((cell) => cell.textContent);
    expect(cells).toEqual(['pending', '3.5', '18.0', '0.90%']);
});

test('removal outside the close button stops the update loop and releases the panel', () => {
    panel.show();
    panel.show();
    expect(vi.getTimerCount()).toBe(1);
    panel.panel.remove();
    vi.advanceTimersByTime(3000);
    expect(monitor.getAllStats).toHaveBeenCalledOnce();
    expect(monitor.enabled).toBe(false);
    expect(panel.panel).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
});
