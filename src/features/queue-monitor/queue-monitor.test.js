import { expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: () => true, onSettingChange: vi.fn(), offSettingChange: vi.fn() },
}));
vi.mock('./queue-monitor-ui.js', () => ({ default: { initialize: vi.fn(), disable: vi.fn() } }));
vi.mock('./queue-snapshot.js', () => ({ default: { initialize: vi.fn(), disable: vi.fn() } }));

import config from '../../core/config.js';
import queueMonitorUI from './queue-monitor-ui.js';
import queueMonitor from './queue-monitor.js';

test('disable during UI startup removes the toggle without re-registering it after storage resolves', async () => {
    let resolve;
    queueMonitorUI.initialize.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = queueMonitor.initialize();
    await queueMonitor.initialize();
    queueMonitor.disable();
    resolve();
    await pending;
    expect(queueMonitorUI.initialize).toHaveBeenCalledTimes(1);
    expect(config.onSettingChange).toHaveBeenCalledTimes(1);
    expect(config.offSettingChange).toHaveBeenCalledWith('queueMonitor', config.onSettingChange.mock.calls[0][1]);
});
