/* @vitest-environment jsdom */

import { afterEach, expect, test, vi } from 'vitest';
import TaskRerollDiagnostic from './task-reroll-diagnostic.js';

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete window.__taskRerollDiagnosticResults;
    document.body.replaceChildren();
});

test('a stopped reroll diagnostic cannot record clicks or socket messages in the next run', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'table').mockImplementation(() => {});
    const handlers = new Set();
    const webSocketHook = {
        on: (_type, handler) => handlers.add(handler),
        off: (_type, handler) => handlers.delete(handler),
    };
    vi.stubGlobal('Toolasha', { Core: { webSocketHook } });
    const diagnostic = new TaskRerollDiagnostic();
    diagnostic.start();
    const [handler] = handlers;
    handler({ type: 'task_updated' });
    const container = document.createElement('div');
    container.className = 'RandomTask_rerollOptionsContainer';
    container.innerHTML = '<button>Reroll</button>';
    diagnostic.inspectElement(container);
    container.firstChild.click();
    diagnostic.stop();
    const first = window.__taskRerollDiagnosticResults;
    expect(handlers.size).toBe(0);

    diagnostic.start();
    expect(handlers.size).toBe(1);
    handler({ type: 'stale_task' });
    vi.advanceTimersByTime(1000);
    diagnostic.stop();
    expect(first.messages).toHaveLength(1);
    expect(first.uiElements).toHaveLength(1);
    expect(window.__taskRerollDiagnosticResults).toEqual({ messages: [], rerollCosts: [], uiElements: [] });
});

test('the standalone viewer captures while closed and copies exactly the filtered message', async () => {
    class FakeSocket extends EventTarget {
        constructor(url) {
            super();
            this.url = url;
        }
    }
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('WebSocket', FakeSocket);
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await import('../websocket-viewer.user.js');
    if (!document.getElementById('ws-viewer-toggle')) document.dispatchEvent(new Event('DOMContentLoaded'));

    const socket = new window.WebSocket('wss://api.milkywayidle.com/ws');
    const receive = (data) => socket.dispatchEvent(new MessageEvent('message', { data }));
    const toggle = document.getElementById('ws-viewer-toggle');
    const filter = document.getElementById('ws-filter');
    toggle.click();
    const raw = JSON.stringify({ type: 'one', text: 'a "quoted" <item>' });
    receive(raw);
    filter.value = 'one';
    filter.dispatchEvent(new Event('change'));
    document.querySelector('.ws-close-btn').click();
    receive('{"type":"two"}');
    expect(filter.options).toHaveLength(2);
    toggle.click();
    expect(document.getElementById('ws-viewer-panel').classList.contains('visible')).toBe(true);
    expect(filter.options).toHaveLength(3);
    expect(filter.value).toBe('one');
    const copy = document.querySelector('.ws-copy-btn');
    copy.click();
    expect(copy.textContent).toBe('Copy');
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(raw);
    expect(copy.textContent).toBe('Copied!');
    expect(document.querySelector('.ws-message-body.expanded')).toBeNull();
    copy.click();
    await Promise.resolve();
    expect(copy.textContent).toBe('Copy failed');
    document.getElementById('ws-clear-btn').click();
    expect(filter.value).toBe('all');
    expect(filter.options).toHaveLength(1);
});
