import { expect, test } from 'vitest';
import EventQueue from './event-queue.js';

const unit = { hrid: 'player1' };

test.each([
    ['type', (q) => q.clearEventsOfType('remove')],
    ['source', (q) => q.clearByTypeAndSource('remove', unit)],
    ['hrid', (q) => q.clearByTypeAndHrid('remove', unit.hrid)],
    ['unit', (q) => q.clearEventsForUnit(unit)],
    ['predicate', (q) => q.clearMatching((event) => event.type === 'remove')],
])('clears every match by %s when a replacement sifts above another match', (kind, clear) => {
    const queue = new EventQueue();
    // Removing 12 sifts 4 above 10, moving 10 into an already-visited slot.
    for (const time of [1, 10, 2, 11, 12, 3, 4]) {
        const match = time === 10 || time === 12;
        const event = { time, type: match ? 'remove' : 'keep' };
        if (match) {
            event.hrid = unit.hrid;
            if (kind === 'unit' && time === 10) event.target = unit;
            else event.source = unit;
        }
        queue.addEvent(event);
    }
    const cleared = clear(queue);
    const remaining = [];
    while (queue.peekNextEvent()) remaining.push(queue.getNextEvent().time);
    expect(remaining).toEqual([1, 2, 3, 4, 11]);
    if (['source', 'hrid', 'predicate'].includes(kind)) {
        expect(cleared).toBe(true);
        expect(clear(queue)).toBe(false);
    }
});

test('clearing keeps the heap’s existing order for equal-time survivors', () => {
    const queue = new EventQueue();
    for (const type of ['first', 'clear', 'second', 'third', 'clear', 'last']) queue.addEvent({ type, time: 1 });
    queue.clearEventsOfType('clear');
    const survivors = [];
    while (queue.peekNextEvent()) survivors.push(queue.getNextEvent().type);
    expect(survivors).toEqual(['first', 'third', 'second', 'last']);
});

test('reverse removal retains the original order of tied events after a sift', () => {
    const queue = new EventQueue();
    const times = [1, 3, 0, 3, 3, 0, 3, 3, 2, 3, 2, 1];
    times.forEach((time, id) => queue.addEvent({ time, id, type: [1, 2, 4, 8].includes(id) ? 'clear' : 'keep' }));
    queue.clearEventsOfType('clear');
    const order = [];
    while (queue.peekNextEvent()) order.push(queue.getNextEvent().id);
    expect(order).toEqual([5, 11, 0, 10, 7, 9, 6, 3]);
});
