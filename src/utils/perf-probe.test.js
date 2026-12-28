/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://www.milkywayidle.com/game"}
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const NATIVE = {
    setTimeout: globalThis.setTimeout,
    setInterval: globalThis.setInterval,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    MutationObserver: globalThis.MutationObserver,
    addEventListener: EventTarget.prototype.addEventListener,
    removeEventListener: EventTarget.prototype.removeEventListener,
};

// Stack traces as the userscript manager shows them, so the probe can tell its own code from the game's
const ownStack = [
    'Error',
    '    at callSite (https://script.test/userscript.js:5:1)',
    '    at replacement (https://script.test/userscript.js:6:1)',
    '    at Scheduler.run (https://script.test/userscript.js:42:7)',
].join('\n');
const foreignStack = [
    'Error',
    '    at callSite (https://script.test/userscript.js:5:1)',
    '    at replacement (https://script.test/userscript.js:6:1)',
    '    at tick (https://game.test/main.js:9:3)',
].join('\n');
const helperStack = [
    'Error',
    '    at callSite (https://script.test/userscript.js:5:1)',
    '    at new <anonymous> (https://script.test/userscript.js:6:1)',
    '    at createMutationWatcher (https://script.test/userscript.js:27:9)',
    '    at InventoryThing.start (https://script.test/userscript.js:90:4)',
].join('\n');
const fakeStack = { value: ownStack };
const NativeError = globalThis.Error;

async function loadProbe(flags = {}, stack = null) {
    if (stack) {
        fakeStack.value = stack;
        globalThis.Error = class extends NativeError {
            constructor(message) {
                super(message);
                this.stack = fakeStack.value;
            }
        };
    }
    localStorage.clear();
    for (const [name, value] of Object.entries(flags)) localStorage.setItem(name, value);
    vi.resetModules();
    const { default: performanceMonitor } = await import('./performance-monitor.js');
    const { default: perfProbe } = await import('./perf-probe.js');
    return { perfProbe, performanceMonitor };
}

describe('perfProbe', () => {
    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        globalThis.Error = NativeError;
        Object.assign(globalThis, {
            setTimeout: NATIVE.setTimeout,
            setInterval: NATIVE.setInterval,
            requestAnimationFrame: NATIVE.requestAnimationFrame,
            MutationObserver: NATIVE.MutationObserver,
        });
        EventTarget.prototype.addEventListener = NATIVE.addEventListener;
        EventTarget.prototype.removeEventListener = NATIVE.removeEventListener;
        localStorage.clear();
        vi.restoreAllMocks();
    });

    describe('switched off', () => {
        it('stays off and collects nothing without the flag', async () => {
            const { perfProbe, performanceMonitor } = await loadProbe();

            expect(perfProbe.on).toBe(false);
            expect(performanceMonitor.totalsEnabled).toBe(false);
            expect(globalThis.setTimeout).toBe(NATIVE.setTimeout);
            expect(perfProbe.wrapped).toEqual({ timer: 0, interval: 0, raf: 0, mo: 0, event: 0 });
        });

        it('does not label handlers or record messages', async () => {
            const { perfProbe } = await loadProbe();
            function named() {}
            const handler = named.bind(null);

            perfProbe.labelHandler(handler);
            perfProbe.noteMessage('init_character_data', '{}');

            expect(perfProbe.labelOf(handler)).toBe('bound named');
            expect(perfProbe.recorded).toEqual([]);
        });

        it('refuses to save a recording that was never started', async () => {
            const { perfProbe } = await loadProbe();

            await expect(perfProbe.saveRecording()).rejects.toThrow('Not recording');
        });
    });

    describe('switched on', () => {
        it('times callbacks Toolasha registers, named by where they were registered', async () => {
            const { perfProbe, performanceMonitor } = await loadProbe({ toolasha_perf: '1' }, ownStack);
            const ran = vi.fn();

            globalThis.setTimeout(ran, 0);
            await new Promise((resolve) => NATIVE.setTimeout(resolve, 20));

            expect(ran).toHaveBeenCalledTimes(1);
            expect(perfProbe.wrapped.timer).toBe(1);
            expect(performanceMonitor.getTotals().rows.map((row) => row.name)).toContain('timer:Scheduler.run:42');
        });

        it('leaves callbacks registered by other code untouched and untimed', async () => {
            const { perfProbe, performanceMonitor } = await loadProbe({ toolasha_perf: '1' }, ownStack);
            const ran = vi.fn();

            fakeStack.value = foreignStack;
            globalThis.setTimeout(ran, 0);
            await new Promise((resolve) => NATIVE.setTimeout(resolve, 20));

            expect(ran).toHaveBeenCalledTimes(1);
            expect(perfProbe.wrapped.timer).toBe(0);
            expect(performanceMonitor.getTotals().rows.map((row) => row.name)).not.toContain('timer:tick:9');
        });

        it('names an observer after the feature that called the watcher helper', async () => {
            const { perfProbe, performanceMonitor } = await loadProbe({ toolasha_perf: '1' }, helperStack);
            const observer = new MutationObserver(() => {});
            const target = document.createElement('div');
            observer.observe(target, { childList: true });
            target.appendChild(document.createElement('span'));
            await new Promise((resolve) => NATIVE.setTimeout(resolve, 20));

            expect(perfProbe.wrapped.mo).toBe(1);
            expect(performanceMonitor.getTotals().rows.map((row) => row.name)).toContain('mo:InventoryThing.start:90');
        });

        it('hands a call the browser would reject straight through', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' }, ownStack);

            expect(() => globalThis.setTimeout(undefined, 0)).toThrow(TypeError);
            expect(perfProbe.wrapped.timer).toBe(0);
        });

        it('removes an event listener through the same wrapper it added', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' }, ownStack);
            const target = new EventTarget();
            const listener = vi.fn();

            target.addEventListener('ping', listener);
            target.dispatchEvent(new Event('ping'));
            target.removeEventListener('ping', listener);
            target.dispatchEvent(new Event('ping'));

            expect(listener).toHaveBeenCalledTimes(1);
            expect(perfProbe.wrapped.event).toBe(1);
        });

        it('labels a message handler by its function name, or by where it was registered', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' });
            function handleThing() {}
            const handler = handleThing.bind(null);
            const anonymous = (() => () => {})();

            perfProbe.labelHandler(handler);
            perfProbe.labelHandler(anonymous);

            expect(perfProbe.labelOf(handler)).toBe('handleThing');
            expect(perfProbe.labelOf(anonymous)).toMatch(/:\d+$/);
        });

        it('times DOM observer handlers only when asked to', async () => {
            const off = await loadProbe({ toolasha_perf: '1' });
            expect(off.performanceMonitor.handlerTotalsEnabled).toBe(false);
            expect(off.perfProbe.report().domDetail).toBe(false);

            const on = await loadProbe({ toolasha_perf: '1', toolasha_perf_dom: '1' });
            expect(on.performanceMonitor.handlerTotalsEnabled).toBe(true);
            expect(on.perfProbe.report().domDetail).toBe(true);
        });

        it('adds measurements to the running totals', async () => {
            const { perfProbe, performanceMonitor } = await loadProbe({ toolasha_perf: '1' });

            perfProbe.add('wsmsg:test', 4);
            perfProbe.add('wsmsg:test', 6);

            expect(performanceMonitor.getTotals().rows).toEqual([
                { name: 'wsmsg:test', calls: 2, totalMs: 10, avgMs: 5, maxMs: 6 },
            ]);
        });

        it('adds only the top-level rows into scriptMs', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' });

            perfProbe.add('wsmsg:test', 10);
            perfProbe.add('ws:test:handler', 8);
            perfProbe.add('init:feature', 500);

            const report = perfProbe.report();
            expect(report.scriptMs).toBe(10);
            expect(report.rows.find((row) => row.name === 'ws:test:handler').topLevel).toBe(false);
        });
    });

    describe('recording', () => {
        it('leaves chat out unless asked to keep it', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf_record: '1' });

            perfProbe.noteMessage('chat_message_received', '{"type":"chat_message_received"}');
            perfProbe.noteMessage('action_completed', '{"type":"action_completed"}');

            expect(perfProbe.recorded.map(([, raw]) => raw)).toEqual(['{"type":"action_completed"}']);
            expect(perfProbe.recordSkipped).toBe(1);
        });

        it('keeps chat when the keep-chat flag is set', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf_record: '1', toolasha_perf_keepchat: '1' });

            perfProbe.noteMessage('chat_message_received', '{"type":"chat_message_received"}');

            expect(perfProbe.recorded).toHaveLength(1);
        });

        it('does not record while a replay is running', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf_record: '1' });
            perfProbe.replaying = { done: 0, total: 1, phase: 'messages' };

            perfProbe.noteMessage('action_completed', '{}');

            expect(perfProbe.recorded).toEqual([]);
        });

        it('describes the recording as a test set', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf_record: '1' });
            perfProbe.noteMessage('action_completed', '{"type":"action_completed"}');

            const set = perfProbe.testSet();

            expect(set.kind).toBe('toolasha-testset');
            expect(set.messages).toHaveLength(1);
            expect(set.chatLeftOut).toBe(0);
        });
    });

    describe('replay', () => {
        const set = {
            messages: [
                [0, '{"type":"a"}'],
                [50, '{"type":"b"}'],
                [5000, '{"type":"c"}'],
            ],
        };

        it('refuses to run while the probe is off', async () => {
            const { perfProbe } = await loadProbe();

            await expect(perfProbe.replay(set)).rejects.toThrow('probe is off');
        });

        it('refuses to run inside the game, where it would write into real data', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' });
            perfProbe.setDispatcher(vi.fn());

            await expect(perfProbe.replay(set)).rejects.toThrow('Refusing to replay inside the game');
        });

        it('rejects something that is not a test set', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' });
            perfProbe.setDispatcher(vi.fn());

            await expect(perfProbe.replay({}, { live: true })).rejects.toThrow('Not a test set');
        });

        it('dispatches the messages up to the limit, in order, and records what it replayed', async () => {
            const { perfProbe } = await loadProbe({ toolasha_perf: '1' });
            const dispatcher = vi.fn();
            perfProbe.setDispatcher(dispatcher);

            const report = await perfProbe.replay(set, { live: true, speed: 0, untilMs: 100 });

            expect(dispatcher.mock.calls.map(([raw]) => raw)).toEqual(['{"type":"a"}', '{"type":"b"}']);
            expect(report.replay).toMatchObject({ messages: 2, speed: 0, untilMs: 100 });
            expect(perfProbe.replaying).toBeNull();
        });
    });
});
