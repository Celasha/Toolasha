/**
 * Cleanup Registry Utility
 * Centralized registration for listeners, observers, timers, and custom cleanup.
 */

/**
 * Create a cleanup registry for deterministic teardown.
 * @returns {{
 *   registerListener: (target: EventTarget, event: string, handler: Function, options?: Object) => (() => void),
 *   registerObserver: (observer: MutationObserver|{ disconnect: Function }) => (() => void),
 *   registerInterval: (intervalId: number) => (() => void),
 *   registerTimeout: (timeoutId: number) => (() => void),
 *   registerCleanup: (cleanupFn: Function) => (() => void),
 *   cleanupAll: () => void
 * }} Cleanup registry API. Each register* function returns an unregister function that reverses
 *   just that one registration (removes the listener/disconnects the observer/clears the
 *   timer/runs the cleanup) and removes it from the registry, so a caller that replaces one
 *   element-scoped registration with another (e.g. on DOM remount) can release the old one
 *   immediately instead of waiting for cleanupAll().
 */
export function createCleanupRegistry() {
    const listeners = [];
    const observers = [];
    const intervals = [];
    const timeouts = [];
    const customCleanups = [];

    function register(entries, cleanup, message) {
        const run = () => {
            try {
                cleanup();
            } catch (error) {
                console.error(message, error);
            }
        };
        entries.push(run);
        return () => {
            run();
            const index = entries.indexOf(run);
            if (index !== -1) entries.splice(index, 1);
        };
    }

    const registerListener = (target, event, handler, options) => {
        if (!target || !event || !handler) {
            console.warn('[CleanupRegistry] registerListener called with invalid arguments');
            return () => {};
        }

        target.addEventListener(event, handler, options);
        return register(
            listeners,
            () => target.removeEventListener(event, handler, options),
            '[CleanupRegistry] Failed to remove listener:'
        );
    };

    const registerObserver = (observer) => {
        if (!observer || typeof observer.disconnect !== 'function') {
            console.warn('[CleanupRegistry] registerObserver called with invalid observer');
            return () => {};
        }

        return register(observers, () => observer.disconnect(), '[CleanupRegistry] Failed to disconnect observer:');
    };

    const registerInterval = (intervalId) => {
        if (!intervalId) {
            console.warn('[CleanupRegistry] registerInterval called with invalid interval id');
            return () => {};
        }

        return register(intervals, () => clearInterval(intervalId), '[CleanupRegistry] Failed to clear interval:');
    };

    const registerTimeout = (timeoutId) => {
        if (!timeoutId) {
            console.warn('[CleanupRegistry] registerTimeout called with invalid timeout id');
            return () => {};
        }

        return register(timeouts, () => clearTimeout(timeoutId), '[CleanupRegistry] Failed to clear timeout:');
    };

    const registerCleanup = (cleanupFn) => {
        if (typeof cleanupFn !== 'function') {
            console.warn('[CleanupRegistry] registerCleanup called with invalid function');
            return () => {};
        }

        return register(customCleanups, cleanupFn, '[CleanupRegistry] Custom cleanup failed:');
    };

    const cleanupAll = () => {
        for (const entries of [listeners, observers, intervals, timeouts, customCleanups]) {
            entries.forEach((run) => run());
            entries.length = 0;
        }
    };

    return {
        registerListener,
        registerObserver,
        registerInterval,
        registerTimeout,
        registerCleanup,
        cleanupAll,
    };
}
