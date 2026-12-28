import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const unregisterObserver = vi.fn();
const domObserverMock = {
    onClass: vi.fn(() => unregisterObserver),
};

vi.mock('./dom-observer.js', () => ({ default: domObserverMock }));

class FakeMutationObserver {
    static instances = [];

    constructor(callback) {
        this.callback = callback;
        this.observe = vi.fn();
        this.disconnect = vi.fn();
        FakeMutationObserver.instances.push(this);
    }
}

describe('TooltipObserver', () => {
    let tooltipObserver;

    beforeEach(async () => {
        vi.clearAllMocks();
        vi.resetModules();
        FakeMutationObserver.instances = [];
        vi.stubGlobal('MutationObserver', FakeMutationObserver);
        vi.stubGlobal('document', { body: {} });

        const mod = await import('./tooltip-observer.js');
        tooltipObserver = mod.default;
    });
    afterEach(() => vi.unstubAllGlobals());

    function open(tooltip) {
        expect(domObserverMock.onClass).toHaveBeenCalledTimes(1);
        const [id, classes, notify] = domObserverMock.onClass.mock.calls[0];
        expect(id).toBe('TooltipObserver');
        expect(classes).toEqual(['MuiPopper', 'MuiTooltip']);
        notify(tooltip);
    }

    test('does not allocate a per-tooltip observer for open-only subscribers', () => {
        const callback = vi.fn();
        const tooltip = { isConnected: true, parentNode: {} };

        tooltipObserver.subscribe('open-only', callback);
        open(tooltip);

        expect(callback).toHaveBeenCalledWith(tooltip, 'opened');
        expect(FakeMutationObserver.instances).toHaveLength(0);
    });

    test('tracks and disconnects close observers only when explicitly requested', () => {
        const callback = vi.fn();
        const tooltip = { isConnected: true, parentNode: {} };

        const openOnly = vi.fn();
        tooltipObserver.subscribe('open-only', openOnly);
        tooltipObserver.subscribe('with-close', callback, { notifyClose: true });
        open(tooltip);

        expect(FakeMutationObserver.instances).toHaveLength(1);
        const observer = FakeMutationObserver.instances[0];
        expect(observer.observe).toHaveBeenCalledWith(document.body, {
            childList: true,
            subtree: true,
        });

        tooltip.isConnected = false;
        observer.callback();

        expect(callback.mock.calls).toEqual([
            [tooltip, 'opened'],
            [tooltip, 'closed'],
        ]);
        expect(openOnly.mock.calls).toEqual([[tooltip, 'opened']]);
        expect(observer.disconnect).toHaveBeenCalledTimes(1);
        expect(tooltipObserver.activeRemovalObservers.size).toBe(0);
    });

    test('unsubscribing the final subscriber tears down the central observer', () => {
        tooltipObserver.subscribe('only-subscriber', vi.fn());

        tooltipObserver.unsubscribe('only-subscriber');

        expect(unregisterObserver).toHaveBeenCalledTimes(1);
        expect(tooltipObserver.isInitialized).toBe(false);
        expect(tooltipObserver.subscribers.size).toBe(0);
    });
});
