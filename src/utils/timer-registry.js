/**
 * Timer Registry Utility
 * Centralized registration for intervals and timeouts.
 */

/**
 * Create a timer registry for deterministic teardown.
 * @returns {{
 *   registerInterval: (intervalId: number) => void,
 *   registerTimeout: (timeoutId: number) => void,
 *   clearAll: () => void
 * }} Timer registry API
 */
export function createTimerRegistry() {
    const intervals = [];
    const timeouts = [];

    const registerInterval = (intervalId) => {
        if (!intervalId) {
            console.warn('[TimerRegistry] registerInterval called with invalid interval id');
            return;
        }

        intervals.push(intervalId);
    };

    const registerTimeout = (timeoutId) => {
        if (!timeoutId) {
            console.warn('[TimerRegistry] registerTimeout called with invalid timeout id');
            return;
        }

        timeouts.push(timeoutId);
    };

    const cancel = (ids, clear, name) => {
        ids.forEach((id) => {
            try {
                clear(id);
            } catch (error) {
                console.error('[TimerRegistry] Failed to clear ' + name + ':', error);
            }
        });
        ids.length = 0;
    };

    const clearAll = () => {
        cancel(intervals, clearInterval, 'interval');
        cancel(timeouts, clearTimeout, 'timeout');
    };

    return {
        registerInterval,
        registerTimeout,
        clearAll,
    };
}
