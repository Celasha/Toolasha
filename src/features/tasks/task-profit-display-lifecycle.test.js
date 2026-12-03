// @vitest-environment jsdom

import { afterEach, describe, expect, test, vi } from 'vitest';
import { TaskProfitDisplay } from './task-profit-display.js';

afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
});

describe('TaskProfitDisplay timeout lifecycle', () => {
    test('removes completed timeout IDs from the owned registry', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const callback = vi.fn();

        feature._scheduleTimeout(callback, 250);
        expect(feature.pendingTimeouts.size).toBe(1);

        vi.advanceTimersByTime(250);

        expect(callback).toHaveBeenCalledTimes(1);
        expect(feature.pendingTimeouts.size).toBe(0);
    });

    test('disable cancels pending callbacks so removed UI cannot be recreated', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const callback = vi.fn();

        feature._scheduleTimeout(callback, 250);
        feature.disable();
        vi.advanceTimersByTime(250);

        expect(callback).not.toHaveBeenCalled();
        expect(feature.pendingTimeouts.size).toBe(0);
    });

    test('task cards appearing together share one profit pass', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const update = vi.spyOn(feature, 'updateTaskProfits').mockImplementation(() => {});

        for (let i = 0; i < 44; i++) {
            feature._setupTaskNode(document.createElement('div'));
        }
        vi.advanceTimersByTime(100);

        expect(update).toHaveBeenCalledTimes(1);

        feature._setupTaskNode(document.createElement('div'));
        vi.advanceTimersByTime(100);

        expect(update).toHaveBeenCalledTimes(2);
    });

    test('disable cancels a pending shared pass and lets the next card schedule again', () => {
        vi.useFakeTimers();
        const feature = new TaskProfitDisplay();
        const update = vi.spyOn(feature, 'updateTaskProfits').mockImplementation(() => {});

        feature._setupTaskNode(document.createElement('div'));
        feature.disable();
        vi.advanceTimersByTime(100);
        expect(update).not.toHaveBeenCalled();

        feature._setupTaskNode(document.createElement('div'));
        vi.advanceTimersByTime(100);
        expect(update).toHaveBeenCalledTimes(1);
    });
});
