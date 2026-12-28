/**
 * Queue Monitor
 * Cross-character queue monitor — shows estimated queue time remaining
 * for other characters by snapshotting queue state on character switch.
 */

import config from '../../core/config.js';
import queueSnapshot from './queue-snapshot.js';
import queueMonitorUI from './queue-monitor-ui.js';

let settingChangeHandler = null;

export default {
    name: 'Queue Monitor',

    initialize: async () => {
        if (settingChangeHandler) return;

        // Install the toggle before awaiting UI storage so disable can always remove it.
        queueSnapshot.initialize();
        settingChangeHandler = (enabled) => {
            if (enabled) {
                void queueMonitorUI.initialize();
            } else {
                queueMonitorUI.disable();
            }
        };
        config.onSettingChange('queueMonitor', settingChangeHandler);

        if (config.getSetting('queueMonitor')) {
            await queueMonitorUI.initialize();
        }
    },

    disable: () => {
        queueSnapshot.disable();
        queueMonitorUI.disable();

        if (settingChangeHandler) {
            config.offSettingChange('queueMonitor', settingChangeHandler);
            settingChangeHandler = null;
        }
    },
};
