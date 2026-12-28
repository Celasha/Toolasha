// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import webSocketHook from '../../core/websocket.js';
import feature from './empty-queue-notification.js';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/data-manager.js', () => ({
    default: { on: vi.fn(), off: vi.fn(), getCurrentActions: vi.fn(() => []) },
}));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));

describe('Empty Queue Notification', () => {
    const sent = [];
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        sent.length = 0;
        vi.stubGlobal(
            'Notification',
            class {
                static permission = 'granted';
                static requestPermission = vi.fn();
                constructor() {
                    sent.push(this);
                }
                close = vi.fn(() => this.onclose?.());
            }
        );
    });

    afterEach(() => {
        feature.disable();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    test('registers once, deduplicates empty bursts and releases expired or cancelled timeouts', async () => {
        await feature.initialize();
        await feature.initialize();
        expect(webSocketHook.on).toHaveBeenCalledOnce();
        const update = webSocketHook.on.mock.calls[0][1];
        update();
        update();
        expect(sent).toHaveLength(1);
        expect(feature.pendingNotifications.size).toBe(1);
        vi.advanceTimersByTime(5000);
        expect(sent[0].close).toHaveBeenCalledOnce();
        expect(feature.pendingNotifications.size).toBe(0);

        dataManager.getCurrentActions.mockReturnValueOnce([{}]);
        update();
        update();
        expect(sent).toHaveLength(2);
        feature.disable();
        expect(webSocketHook.off).toHaveBeenCalledWith('actions_updated', update);
        expect(sent[1].close).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
    });

    test('a permission prompt completing after a switch cannot subscribe the old character', async () => {
        Notification.permission = 'default';
        let finish;
        Notification.requestPermission.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
        const pending = feature.initialize();
        await feature.initialize();
        expect(Notification.requestPermission).toHaveBeenCalledOnce();
        const onSwitch = dataManager.on.mock.calls[0][1];
        onSwitch();
        Notification.permission = 'denied';
        await feature.initialize();
        finish('granted');
        await pending;
        expect(dataManager.off).toHaveBeenCalledWith('character_switching', onSwitch);
        expect(webSocketHook.on).not.toHaveBeenCalled();
        expect(feature.permissionGranted).toBe(false);
    });
});
