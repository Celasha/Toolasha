/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    get: vi.fn(),
    set: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    registerFloatingPanel: vi.fn(),
    unregisterFloatingPanel: vi.fn(),
    bringPanelToFront: vi.fn(),
}));

vi.mock('../../core/config.js', () => ({
    default: { Z_FLOATING_PANEL: 1100 },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: { on: mocks.on, off: mocks.off },
}));

vi.mock('../../core/storage.js', () => ({
    default: { get: mocks.get, set: mocks.set },
}));

vi.mock('../../utils/formatters.js', () => ({
    timeReadable: vi.fn((seconds) => `${seconds}s`),
}));

vi.mock('../../utils/panel-z-index.js', () => ({
    registerFloatingPanel: mocks.registerFloatingPanel,
    unregisterFloatingPanel: mocks.unregisterFloatingPanel,
    bringPanelToFront: mocks.bringPanelToFront,
}));

vi.mock('./queue-snapshot.js', () => ({
    default: { getOtherCharacterSnapshots: vi.fn(() => []) },
}));

import { QueueMonitorUI } from './queue-monitor-ui.js';
import queueSnapshot from './queue-snapshot.js';

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    document.body.innerHTML = '';
});

afterEach(() => {
    vi.useRealTimers();
});

describe('QueueMonitorUI lifecycle', () => {
    test('rejects a stale async initialization after disable and re-enable', async () => {
        let resolveFirstLoad;
        mocks.get
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveFirstLoad = resolve;
                    })
            )
            .mockResolvedValueOnce(false);

        const ui = new QueueMonitorUI();
        const staleInitialization = ui.initialize();

        ui.disable();
        await ui.initialize();
        resolveFirstLoad(true);
        await staleInitialization;

        expect(document.querySelectorAll('#toolasha-queue-monitor')).toHaveLength(1);
        expect(mocks.on).toHaveBeenCalledTimes(1);
        expect(ui.isInitialized).toBe(true);
        expect(ui.isInitializing).toBe(false);
        expect(ui.collapsed).toBe(false);
        ui.disable();
    });

    test('skips collapsed ticks, refreshes on expansion and keeps unchanged rows and their click listeners', async () => {
        mocks.get.mockResolvedValueOnce(true).mockResolvedValueOnce(null);
        queueSnapshot.getOtherCharacterSnapshots.mockReturnValue([
            { characterName: 'Other', characterId: 2, actions: [], totalQueueSeconds: 0, timestamp: Date.now() },
        ]);
        const ui = new QueueMonitorUI();
        await ui.initialize();
        await vi.advanceTimersByTimeAsync(60000);
        expect(queueSnapshot.getOtherCharacterSnapshots).not.toHaveBeenCalled();

        ui.panel.querySelector('#toolasha-qm-toggle').click();
        const row = ui.bodyEl.querySelector('[data-char-id]');
        expect(row.textContent).toContain('Other');
        queueSnapshot.getOtherCharacterSnapshots.mockClear();
        await vi.advanceTimersByTimeAsync(30000);
        expect(queueSnapshot.getOtherCharacterSnapshots).toHaveBeenCalledOnce();
        expect(ui.bodyEl.querySelector('[data-char-id]')).toBe(row);
        row.click();
        expect(ui.bodyEl.textContent).toContain('▾');
        ui.disable();
        queueSnapshot.getOtherCharacterSnapshots.mockReturnValue([]);
    });

    test('document mousemove is registered only during a drag and removed on disable', async () => {
        mocks.get.mockResolvedValue(false);
        const add = vi.spyOn(document, 'addEventListener');
        const remove = vi.spyOn(document, 'removeEventListener');
        const ui = new QueueMonitorUI();
        await ui.initialize();
        const header = ui.panel.firstElementChild;
        const move = ui._dragMouseMoveHandler;
        expect(add).not.toHaveBeenCalledWith('mousemove', move);
        header.dispatchEvent(new MouseEvent('mousedown'));
        expect(add).toHaveBeenCalledWith('mousemove', move);
        document.dispatchEvent(new MouseEvent('mouseup'));
        expect(remove).toHaveBeenCalledWith('mousemove', move);
        header.dispatchEvent(new MouseEvent('mousedown'));
        remove.mockClear();
        ui.disable();
        expect(remove).toHaveBeenCalledWith('mousemove', move);
        add.mockRestore();
        remove.mockRestore();
    });

    test('cancels the delayed character refresh during disable', async () => {
        mocks.get.mockResolvedValue(false);
        const ui = new QueueMonitorUI();
        const updateSpy = vi.spyOn(ui, '_updateDisplay');
        await ui.initialize();
        updateSpy.mockClear();

        const initHandler = mocks.on.mock.calls[0][1];
        initHandler();
        await vi.advanceTimersByTimeAsync(500);
        expect(updateSpy).toHaveBeenCalledOnce();
        updateSpy.mockClear();
        initHandler();
        ui.disable();
        await vi.advanceTimersByTimeAsync(500);

        expect(updateSpy).not.toHaveBeenCalled();
        expect(ui.bodyEl).toBeNull();
        expect(mocks.off).toHaveBeenCalledTimes(1);
    });
});
