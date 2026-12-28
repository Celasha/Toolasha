/**
 * DOM Observer Helper Utilities
 * Standardized wrappers around domObserver to reduce boilerplate
 */

import domObserver from '../core/dom-observer.js';

/**
 * Create a singleton observer that automatically prevents duplicate processing
 * Uses an internal WeakSet to track processed elements
 *
 * @param {string} name - Observer name for debugging
 * @param {string|string[]} classNames - Class name(s) to watch for
 * @param {Function} handler - Handler function (receives element)
 * @param {Object} options - Optional configuration
 * @param {boolean} options.debounce - Enable debouncing
 * @param {number} options.debounceDelay - Debounce delay in ms
 * @returns {Function} Unregister function
 *
 * @example
 * this.unregister = createSingletonObserver('MyFeature', 'selector', (elem) => {
 *     // do work (processed flag automatic)
 * });
 */
export function createSingletonObserver(name, classNames, handler, options = {}) {
    const processedElements = new WeakSet();

    return domObserver.onClass(
        name,
        classNames,
        (element) => {
            if (processedElements.has(element)) {
                return;
            }

            processedElements.add(element);

            handler(element);
        },
        options
    );
}

/**
 * Create a tracked observer that manages cleanup functions for processed elements
 * Uses an internal Map to track element → cleanup function pairs
 * Automatically calls cleanup functions when unregistered
 *
 * @param {string} name - Observer name for debugging
 * @param {string|string[]} classNames - Class name(s) to watch for
 * @param {Function} handler - Handler function (receives element, should return cleanup function or null)
 * @param {Object} options - Optional configuration
 * @param {boolean} options.debounce - Enable debouncing
 * @param {number} options.debounceDelay - Debounce delay in ms
 * @returns {Function} Unregister function (also calls all cleanup functions)
 *
 * @example
 * this.unregister = createTrackedObserver('MyFeature', 'selector', (elem) => {
 *     return attachListeners(...); // Return cleanup function
 * });
 */
export function createTrackedObserver(name, classNames, handler, options = {}) {
    const trackedElements = new Map();

    const unregister = domObserver.onClass(
        name,
        classNames,
        (element) => {
            if (trackedElements.has(element)) {
                return;
            }

            const cleanup = handler(element);
            // An element stays tracked even when the handler provides no cleanup.
            trackedElements.set(element, typeof cleanup === 'function' ? cleanup : null);
        },
        options
    );

    return () => {
        for (const cleanup of trackedElements.values()) {
            try {
                cleanup?.();
            } catch (error) {
                console.error(`[DOM Observer Helpers] Cleanup error for ${name}:`, error);
            }
        }

        trackedElements.clear();

        unregister();
    };
}

/**
 * Create a simplified MutationObserver with automatic cleanup
 * Wrapper around native MutationObserver that returns unwatch function
 *
 * @param {Element} element - Element to observe
 * @param {Function} callback - Callback function (receives mutations, observer)
 * @param {Object} options - MutationObserver options (default: { childList: true, subtree: true })
 * @returns {Function} Unwatch function (disconnects observer)
 *
 * @example
 * const unwatch = createMutationWatcher(element, () => {
 *     // callback
 * }, { childList: true });
 */
export function createMutationWatcher(element, callback, options = null) {
    if (!element) {
        console.warn('[DOM Observer Helpers] createMutationWatcher called with null element');
        return () => {}; // Return no-op unwatch function
    }

    const observerOptions = options || {
        childList: true,
        subtree: true,
    };

    const observer = new MutationObserver((mutations) => {
        callback(mutations, observer);
    });

    observer.observe(element, observerOptions);

    return () => {
        observer.disconnect();
    };
}

/**
 * Attempt display creation once per observed container, even if creation fails.
 * The caller owns any display cleanup.
 *
 * @param {string} name - Helper name for debugging
 * @param {string|string[]} classNames - Class name(s) to watch for
 * @param {Function} createFn - Function to create display element (receives container)
 * @param {Object} options - Optional configuration
 * @param {boolean} options.debounce - Enable debouncing
 * @param {number} options.debounceDelay - Debounce delay in ms
 * @returns {Function} Unregister function
 *
 * @example
 * this.unregister = createPersistentDisplay(
 *     'MyDisplay',
 *     'container-class',
 *     (container) => {
 *         const display = document.createElement('div');
 *         display.className = 'my-display';
 *         display.textContent = 'Hello';
 *         container.appendChild(display);
 *     }
 * );
 */
export function createPersistentDisplay(name, classNames, createFn, options = {}) {
    return createSingletonObserver(
        name,
        classNames,
        (container) => {
            try {
                createFn(container);
            } catch (error) {
                console.error(`[DOM Observer Helpers] createPersistentDisplay error for ${name}:`, error);
            }
        },
        options
    );
}
