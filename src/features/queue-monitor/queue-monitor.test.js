import { expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: () => true, onSettingChange: vi.fn(), offSettingChange: vi.fn() },
}));
vi.mock('./queue-monitor-ui.js', () => ({ default: { initialize: vi.fn(), disable: vi.fn() } }));
vi.mock('../../core/storage.js', () => ({ default: { getAllKeys: vi.fn(async () => []), set: vi.fn() } }));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn(),
        getCurrentActions: () => [],
        getSkills: () => [],
        getEquipment: () => ({}),
        getInitClientData: () => ({ itemDetailMap: {} }),
    },
}));
vi.mock('../../utils/action-calculator.js', () => ({ calculateActionStats: vi.fn() }));
import storage from '../../core/storage.js';
import dataManager from '../../core/data-manager.js';

import config from '../../core/config.js';
import queueMonitorUI from './queue-monitor-ui.js';
import queueMonitor from './queue-monitor.js';

test('disable during UI startup removes the toggle without re-registering it after storage resolves', async () => {
    let resolve;
    queueMonitorUI.initialize.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = queueMonitor.initialize();
    await queueMonitor.initialize();
    queueMonitor.disable();
    expect(queueMonitorUI.disable).toHaveBeenCalledOnce();
    expect(dataManager.on).toHaveBeenCalledExactlyOnceWith('character_switching', expect.any(Function));
    dataManager.on.mock.calls[0][1]({ oldId: 42, oldName: 'Alice' });
    expect(storage.set).toHaveBeenCalledWith(
        'queueSnapshot_42',
        expect.objectContaining({ characterId: 42, characterName: 'Alice', actions: [] }),
        'queueSnapshots',
        true
    );
    resolve();
    await pending;
    expect(queueMonitorUI.initialize).toHaveBeenCalledTimes(1);
    expect(config.onSettingChange).toHaveBeenCalledTimes(1);
    expect(config.offSettingChange).toHaveBeenCalledWith('queueMonitor', config.onSettingChange.mock.calls[0][1]);
});
