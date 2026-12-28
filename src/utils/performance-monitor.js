/**
 * Performance Monitor
 * Tracks execution time of features and DOM observer handlers
 * using a rolling window for CPU percentage calculations.
 */

const WINDOW_MS = 5000;

class PerformanceMonitor {
    constructor() {
        this.measurements = new Map();
        this.snapshots = new Map();
        this.windowMs = WINDOW_MS;
        this.enabled = false;
        // Running totals since the last resetTotals(): calls, total and worst time per metric. Unlike the rolling
        // window they are never trimmed and keep counting while the tab is hidden, so two builds can be compared
        // over a whole session or a replayed test set (see utils/perf-probe.js).
        this.totalsEnabled = false;
        // Per-handler rows for the shared DOM observer. Off unless asked for: it times every handler on every added
        // node (tens of millions of calls in a combat session), and the timing itself would show up in the totals.
        this.handlerTotalsEnabled = false;
        this.totals = new Map();
        this.totalsSince = Date.now();
        this._onVisibilityChange = () => {
            this._tabVisible = !document.hidden;
        };
        this._tabVisible = true;
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this._onVisibilityChange);
        }
    }

    /**
     * Record a timing measurement
     * @param {string} name - Metric name (e.g. "dom:MarketFilter", "init:tooltipPrices")
     * @param {number} durationMs - Duration in milliseconds
     */
    record(name, durationMs) {
        if (this.totalsEnabled) this.accumulate(name, durationMs);
        if (!this.enabled || !this._tabVisible) return;
        if (!this.measurements.has(name)) {
            this.measurements.set(name, []);
        }
        this.measurements.get(name).push({ time: Date.now(), duration: durationMs });
    }

    /**
     * Store a one-time snapshot measurement that persists beyond the rolling window
     * @param {string} name - Metric name
     * @param {number} durationMs - Duration in milliseconds
     */
    snapshot(name, durationMs) {
        if (this.totalsEnabled) this.accumulate(name, durationMs);
        this.snapshots.set(name, { duration: durationMs, time: Date.now() });
    }

    /**
     * True while anything is collecting timings (the PFormance panel's rolling window, or the running totals).
     * Handler timings have a separate handlerTotalsEnabled switch.
     * @returns {boolean}
     */
    get active() {
        return this.enabled || this.totalsEnabled;
    }

    /**
     * Add one measurement to the running totals
     * @param {string} name - Metric name
     * @param {number} durationMs - Duration in milliseconds
     */
    accumulate(name, durationMs) {
        let row = this.totals.get(name);
        if (!row) {
            row = { calls: 0, totalMs: 0, maxMs: 0 };
            this.totals.set(name, row);
        }
        row.calls++;
        row.totalMs += durationMs;
        if (durationMs > row.maxMs) row.maxMs = durationMs;
    }

    /**
     * Running totals since the last resetTotals()
     * @returns {{ sinceMs: number, rows: Array<{ name: string, calls: number, totalMs: number, avgMs: number, maxMs: number }> }}
     */
    getTotals() {
        const rows = [];
        for (const [name, row] of this.totals) {
            rows.push({
                name,
                calls: row.calls,
                totalMs: row.totalMs,
                avgMs: row.totalMs / row.calls,
                maxMs: row.maxMs,
            });
        }
        rows.sort((a, b) => b.totalMs - a.totalMs);
        return { sinceMs: Date.now() - this.totalsSince, rows };
    }

    /**
     * Start the running totals again from zero
     */
    resetTotals() {
        this.totals.clear();
        this.totalsSince = Date.now();
    }

    /**
     * Wrap a function with automatic timing
     * @param {string} name - Metric name
     * @param {Function} fn - Function to wrap
     * @returns {Function} Wrapped function
     */
    wrap(name, fn) {
        const monitor = this;
        return function (...args) {
            if (!monitor.totalsEnabled && (!monitor.enabled || !monitor._tabVisible)) return fn.apply(this, args);
            const start = performance.now();
            try {
                const result = fn.apply(this, args);
                if (result && typeof result.then === 'function') {
                    return result.finally(() => monitor.record(name, performance.now() - start));
                }
                monitor.record(name, performance.now() - start);
                return result;
            } catch (error) {
                monitor.record(name, performance.now() - start);
                throw error;
            }
        };
    }

    /**
     * Get stats for a single metric within the rolling window
     * @param {string} name - Metric name
     * @returns {{ calls: number, totalMs: number, avgMs: number, cpuPercent: number } | null}
     */
    getStats(name) {
        const entries = this.measurements.get(name);
        if (!entries || entries.length === 0) return null;

        const cutoff = Date.now() - this.windowMs;
        let calls = 0;
        let totalMs = 0;

        for (let i = entries.length - 1; i >= 0; i--) {
            if (entries[i].time < cutoff) break;
            calls++;
            totalMs += entries[i].duration;
        }

        if (calls === 0) return null;

        return {
            calls,
            totalMs,
            avgMs: totalMs / calls,
            cpuPercent: Math.min((totalMs / this.windowMs) * 100, 100),
        };
    }

    /**
     * Get stats for all metrics, cleaning up stale data
     * @returns {Map<string, { calls: number, totalMs: number, avgMs: number, cpuPercent: number }>}
     */
    getAllStats() {
        this._cleanup();
        const result = new Map();

        for (const name of this.measurements.keys()) {
            const stats = this.getStats(name);
            if (stats) {
                result.set(name, stats);
            }
        }

        return result;
    }

    /**
     * Remove measurements older than the rolling window
     * @private
     */
    _cleanup() {
        const cutoff = Date.now() - this.windowMs;
        for (const [name, entries] of this.measurements) {
            let firstValid = 0;
            while (firstValid < entries.length && entries[firstValid].time < cutoff) {
                firstValid++;
            }
            if (firstValid > 0) {
                entries.splice(0, firstValid);
            }
            if (entries.length === 0) {
                this.measurements.delete(name);
            }
        }
    }

    /**
     * Get all snapshot measurements
     * @returns {Map<string, { duration: number, time: number }>}
     */
    getSnapshots() {
        return new Map(this.snapshots);
    }

    /**
     * Remove a single snapshot measurement, e.g. when a feature is torn down
     * @param {string} name - Metric name
     */
    clearSnapshot(name) {
        this.snapshots.delete(name);
    }

    /**
     * Clear rolling measurements and snapshots, retaining the independent running totals.
     */
    reset() {
        this.measurements.clear();
        this.snapshots.clear();
    }
}

const performanceMonitor = new PerformanceMonitor();

export default performanceMonitor;
