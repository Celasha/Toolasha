/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => true) },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

const { default: config } = await import('../../core/config.js');
const { default: domObserver } = await import('../../core/dom-observer.js');
const { default: taskInventoryHighlighter } = await import('./task-inventory-highlighter.js');

describe('TaskInventoryHighlighter — taskInventoryHighlighter setting gate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test('watches the task panel when the setting is on', () => {
        config.getSetting.mockReturnValue(true);

        const unregister = vi.fn();
        domObserver.onClass.mockReturnValueOnce(unregister);
        taskInventoryHighlighter.initialize();

        expect(domObserver.onClass).toHaveBeenCalledExactlyOnceWith(
            'TaskInventoryHighlighter',
            'TasksPanel_taskSlotCount',
            expect.any(Function)
        );
        taskInventoryHighlighter.cleanup();
        expect(unregister).toHaveBeenCalledOnce();
        expect(taskInventoryHighlighter.initialized).toBe(false);
    });

    test('does not watch the task panel when the setting is off', () => {
        config.getSetting.mockImplementation((key) => key !== 'taskInventoryHighlighter');

        taskInventoryHighlighter.initialize();

        expect(domObserver.onClass).not.toHaveBeenCalled();
    });
});
