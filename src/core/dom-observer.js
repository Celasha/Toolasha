/**
 * Centralized DOM Observer
 * Single MutationObserver that dispatches to registered handlers
 * Replaces 15 separate observers watching document.body
 * Supports optional debouncing to reduce CPU usage during bulk DOM changes
 */

import performanceMonitor from '../utils/performance-monitor.js';

// CSS modules reuse a small set of class strings. Bound the cache for pages with dynamic classes.
const CLASS_CACHE_LIMIT = 1024;

function invokeReadyHandler(name, callback) {
    const report = (error) => console.error(`[DOM Observer] Ready handler error (${name}):`, error);
    try {
        const result = callback();
        if (typeof result?.catch === 'function') result.catch(report);
    } catch (error) {
        report(error);
    }
}

class DOMObserver {
    constructor() {
        this.observer = null;
        this.handlers = [];
        this.classTargets = null;
        this.classCache = new Map();
        this.readyHandlers = []; // Callbacks fired when the shared observer is actually attached to document.body
        this.isObserving = false;
        this.startTimer = null;
        this.debounceTimers = new Map();
        this.DEFAULT_DEBOUNCE_DELAY = 50;
    }

    /**
     * Whether an added node is, sits inside, or contains an element matching a selector. A cheap check for
     * a handler `filter`, so it only wakes for changes in the part of the page it cares about. A method,
     * because the split libraries only see this module's default instance, never its named exports.
     * @param {Element} node
     * @param {string} selector
     * @returns {boolean}
     */
    touchesSelector(node, selector) {
        return Boolean(node.closest?.(selector) || (node.childElementCount !== 0 && node.querySelector?.(selector)));
    }

    /**
     * Start observing DOM changes
     */
    start() {
        if (this.isObserving || this.startTimer !== null) return;

        // Wait for document.body to exist (critical for @run-at document-start)
        const startObserver = () => {
            if (!document.body) {
                this.startTimer = setTimeout(startObserver, 10);
                return;
            }
            this.startTimer = null;
            this.observer = new MutationObserver((mutations) => {
                const profiling = performanceMonitor.enabled || performanceMonitor.handlerTotalsEnabled;
                for (const mutation of mutations) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE) continue;

                        // Share one lazy descendant snapshot across immediate handlers for this added node.
                        const classSnapshot = { noMatches: false, descendants: null };
                        this.handlers.forEach((handler) => {
                            // Nothing to dispatch to plain class handlers until user code can edit the node.
                            // Filters, timers and per-handler profiling must still see every addition.
                            if (classSnapshot.noMatches && handler.plainClass && !profiling) return;
                            classSnapshot.noMatches = false;
                            try {
                                // Before the debounce, so a relevant node is never replaced by a later irrelevant one
                                if (handler.filter && !handler.filter(node)) return;
                                if (handler.debounce) {
                                    this.debouncedCallback(handler, node, mutation);
                                } else {
                                    this.invokeHandler(handler, node, mutation, classSnapshot);
                                }
                            } catch (error) {
                                console.error(`[DOM Observer] Handler error (${handler.name}):`, error);
                            }
                        });
                    }
                }
            });

            this.observer.observe(document.body, {
                childList: true,
                subtree: true,
            });

            this.isObserving = true;
            this.notifyReadyHandlers();
        };

        startObserver();
    }

    /**
     * Notify handlers that depend on the observer being attached to the current body.
     * Important for @run-at document-start: start() may have returned before document.body existed.
     * @private
     */
    notifyReadyHandlers() {
        for (const handler of [...this.readyHandlers]) {
            invokeReadyHandler(handler.name, () => handler.callback());
        }
    }

    /**
     * Register a callback that runs whenever the centralized observer has actually attached to
     * document.body. If it is already attached, the callback runs immediately. This is a bounded
     * lifecycle/catch-up signal, not a polling mechanism.
     * @param {string} name - Handler name for diagnostics
     * @param {Function} callback - Called with no arguments when observing is ready
     * @returns {Function} Unregister function
     */
    onReady(name, callback) {
        const handler = { name, callback };
        this.readyHandlers.push(handler);

        if (this.isObserving) invokeReadyHandler(name, callback);

        return () => {
            const index = this.readyHandlers.indexOf(handler);
            if (index > -1) this.readyHandlers.splice(index, 1);
        };
    }

    /**
     * Deliver only the latest matching node and mutation for this handler after its delay.
     * @private
     */
    debouncedCallback(handler, node, mutation) {
        const delay = handler.debounceDelay || this.DEFAULT_DEBOUNCE_DELAY;

        if (this.debounceTimers.has(handler)) {
            clearTimeout(this.debounceTimers.get(handler));
        }

        const timer = setTimeout(() => {
            this.debounceTimers.delete(handler);
            try {
                // Class matching happens when the timer fires, after the filter accepts the node.
                this.invokeHandler(handler, node, mutation);
            } catch (error) {
                console.error(`[DOM Observer] Handler error (${handler.name}):`, error);
            }
        }, delay);

        this.debounceTimers.set(handler, timer);
    }

    /** @private */
    invokeHandler(handler, node, mutation, classSnapshot) {
        const start = performanceMonitor.enabled || performanceMonitor.handlerTotalsEnabled ? performance.now() : null;
        if (handler.classNames) {
            this.matchClasses(handler, node, classSnapshot);
        } else {
            handler.callback(node, mutation);
        }
        if (start !== null) {
            performanceMonitor.record(`dom:${handler.name}`, performance.now() - start);
        }
    }

    /** Cache substring matches by class string, never by DOM node. @private */
    matchingTargets(classes) {
        const cached = this.classCache.get(classes);
        if (cached) return cached;
        this.classTargets ??= new Set(this.handlers.flatMap((handler) => handler.classNames || []));
        const matches = new Set();
        for (const target of this.classTargets) {
            if (classes.includes(target)) matches.add(target);
        }
        if (this.classCache.size >= CLASS_CACHE_LIMIT) this.classCache.clear();
        this.classCache.set(classes, matches);
        return matches;
    }

    /** Index the live collection before the first descendant callback can change it. @private */
    indexDescendants(node) {
        const byTarget = new Map();
        for (const element of node.getElementsByTagName('*')) {
            const classes = typeof element.className === 'string' ? element.className : element.getAttribute('class');
            if (!classes) continue;
            for (const target of this.matchingTargets(classes)) {
                let elements = byTarget.get(target);
                if (!elements) {
                    elements = [];
                    byTarget.set(target, elements);
                }
                elements.push(element);
            }
        }
        return byTarget;
    }

    /** @private */
    matchClasses({ callback, classNames }, node, classSnapshot = {}) {
        if (!classNames.length) return;
        // Read the root live: an earlier callback can change its classes.
        const root = this.matchingTargets(typeof node.className === 'string' ? node.className : '');
        for (const targetClass of classNames) {
            if (root.has(targetClass)) {
                callback(node);
                return;
            }
        }

        if (!classSnapshot.descendants && node.childElementCount) {
            classSnapshot.descendants = this.indexDescendants(node);
        }
        if (!classSnapshot.descendants?.size) {
            classSnapshot.noMatches = !root.size;
            return;
        }

        // Preserve target order, including one callback per target for descendants matching multiple targets.
        for (const targetClass of classNames) {
            const matches = classSnapshot.descendants.get(targetClass);
            if (matches) for (const element of matches) callback(element);
        }
    }

    /**
     * Stop observing DOM changes
     */
    stop() {
        if (this.startTimer !== null) {
            clearTimeout(this.startTimer);
            this.startTimer = null;
        }
        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        this.debounceTimers.forEach((timer) => clearTimeout(timer));
        this.debounceTimers.clear();

        this.isObserving = false;
    }

    /**
     * Register a handler for DOM changes
     * @param {string} name - Handler name for debugging
     * @param {Function} callback - Function to call when nodes are added (receives node, mutation)
     * @param {Object} options - Optional configuration
     * @param {boolean} options.debounce - Enable debouncing (default: false)
     * @param {number} options.debounceDelay - Debounce delay in ms (default: 50)
     * @param {function(Element): boolean} [options.filter] - Per added node, run before the debounce; the
     *     handler only fires for nodes it returns true for
     * @returns {Function} Unregister function
     */
    register(name, callback, options = {}) {
        return this.registerHandler(name, callback, options);
    }

    /** @private */
    registerHandler(name, callback, options, classNames) {
        const handler = {
            name,
            callback,
            classNames,
            plainClass: Boolean(classNames && !options.filter && !options.debounce),
            filter: options.filter,
            debounce: options.debounce || false,
            debounceDelay: options.debounceDelay,
        };
        this.handlers.push(handler);
        if (classNames) {
            this.classTargets = null;
            this.classCache.clear();
        }

        return () => {
            const index = this.handlers.indexOf(handler);
            if (index > -1) {
                this.handlers.splice(index, 1);
                if (classNames) {
                    this.classTargets = null;
                    this.classCache.clear();
                }

                // Clean up any pending debounced callbacks
                if (this.debounceTimers.has(handler)) {
                    clearTimeout(this.debounceTimers.get(handler));
                    this.debounceTimers.delete(handler);
                }
            }
        };
    }

    /**
     * Register a handler for specific class names
     * @param {string} name - Handler name for debugging
     * @param {string|string[]} classNames - Class name(s) to watch for (supports partial matches)
     * @param {Function} callback - Function to call when matching elements appear
     * @param {Object} options - Optional configuration
     * @param {boolean} options.debounce - Enable debouncing (default: false for immediate response)
     * @param {number} options.debounceDelay - Debounce delay in ms (default: 50)
     * @param {function(Element): boolean} [options.filter] - Check the added root before scheduling or matching
     * @returns {Function} Unregister function
     */
    onClass(name, classNames, callback, options = {}) {
        return this.registerHandler(name, callback, options, Array.isArray(classNames) ? classNames : [classNames]);
    }

    /**
     * Get stats about registered handlers
     */
    getStats() {
        return {
            isObserving: this.isObserving,
            handlerCount: this.handlers.length,
            readyHandlerCount: this.readyHandlers.length,
            handlers: this.handlers.map((h) => ({
                name: h.name,
                debounced: h.debounce,
            })),
            pendingCallbacks: this.debounceTimers.size,
        };
    }
}

const domObserver = new DOMObserver();

export default domObserver;
