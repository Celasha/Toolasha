import { describe, it, expect, beforeEach } from 'vitest';

import performanceMonitor from './performance-monitor.js';

describe('performanceMonitor running totals', () => {
    beforeEach(() => {
        performanceMonitor.reset();
        performanceMonitor.resetTotals();
        performanceMonitor.enabled = false;
        performanceMonitor.totalsEnabled = false;
    });

    it('stores snapshots independently of disabled rolling and total measurements', () => {
        performanceMonitor.record('dom:example', 5);
        performanceMonitor.snapshot('init:example', 7);

        expect(performanceMonitor.active).toBe(false);
        expect(performanceMonitor.getSnapshots().get('init:example').duration).toBe(7);
        expect(performanceMonitor.getTotals().rows).toEqual([]);
    });

    it('adds up calls, total and worst time per metric, largest total first', () => {
        performanceMonitor.totalsEnabled = true;
        performanceMonitor.record('dom:small', 1);
        performanceMonitor.record('dom:big', 4);
        performanceMonitor.record('dom:big', 10);
        performanceMonitor.snapshot('init:feature', 3);

        const { rows } = performanceMonitor.getTotals();

        expect(performanceMonitor.active).toBe(true);
        expect(rows.map((row) => row.name)).toEqual(['dom:big', 'init:feature', 'dom:small']);
        expect(rows[0]).toEqual({ name: 'dom:big', calls: 2, totalMs: 14, avgMs: 7, maxMs: 10 });
    });

    it('keeps the totals apart from the rolling window', () => {
        performanceMonitor.totalsEnabled = true;
        performanceMonitor.record('dom:example', 2);

        // The rolling window (the PFormance panel) is still off, so it saw nothing.
        expect(performanceMonitor.getAllStats().size).toBe(0);
        expect(performanceMonitor.getTotals().rows).toHaveLength(1);
    });

    it('times a wrapped function for the totals even when the panel is closed', () => {
        performanceMonitor.totalsEnabled = true;
        const wrapped = performanceMonitor.wrap('feature:work', (value) => value * 2);

        expect(wrapped(21)).toBe(42);
        expect(performanceMonitor.getTotals().rows[0].name).toBe('feature:work');
    });

    it('starts again from zero on resetTotals()', () => {
        performanceMonitor.totalsEnabled = true;
        performanceMonitor.record('dom:example', 2);
        performanceMonitor.resetTotals();

        expect(performanceMonitor.getTotals().rows).toEqual([]);
    });
});
