// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import { getRerollQuest, watchTaskCards } from './task-card-pass.js';
import { repaintTaskCard } from './task-card-visual-state.js';

vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => vi.fn()) } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

test('reroll pass scans each host once and clicks always use the current quest', () => {
    document.body.innerHTML =
        '<div id="root"><div><button></button></div><div><button class="Button_success__6d6kU"></button></div></div>';
    const root = document.getElementById('root');
    const [a, b] = root.children;
    const read = vi.fn(() => a.firstChild);
    const current = {
        get stateNode() {
            return read();
        },
        return: { memoizedProps: { characterQuest: { id: 1 } } },
        sibling: { stateNode: b.firstChild, return: { memoizedProps: { characterQuest: { id: 2 } } } },
    };
    root._reactRootContainer = { current };
    const pass = new Map();
    expect(getRerollQuest(b, pass)).toEqual({ id: 2 });
    expect(getRerollQuest(a, pass)).toEqual({ id: 1 });
    expect(read).toHaveBeenCalledOnce();
    root._reactRootContainer.current = { stateNode: a, return: { memoizedProps: { characterQuest: { id: 3 } } } };
    expect(getRerollQuest(a, pass)).toEqual({ id: 3 });
    expect(getRerollQuest(b)).toBeNull();
});

test('new card bursts share one timer and pass, and cleanup cancels delayed work', async () => {
    vi.useFakeTimers();
    const feature = { _processTaskCard: vi.fn(), _processAllCards: vi.fn() };
    const cleanup = watchTaskCards('Test', feature);
    const mount = domObserver.onClass.mock.lastCall[2];
    const refresh = webSocketHook.on.mock.lastCall[1];
    document.body.innerHTML = '<div></div>'.repeat(30);
    for (const card of document.body.children) mount(card);
    expect(vi.getTimerCount()).toBe(1);
    document.body.lastChild.remove();
    vi.advanceTimersByTime(150);
    expect(feature._processTaskCard).toHaveBeenCalledTimes(29);
    expect(feature._processTaskCard.mock.calls[0][1]).toBeInstanceOf(Map);
    expect(new Set(feature._processTaskCard.mock.calls.map((call) => call[1])).size).toBe(1);
    refresh();
    refresh();
    await vi.advanceTimersByTimeAsync(300);
    expect(feature._processAllCards).toHaveBeenCalledOnce();
    refresh();
    expect(vi.getTimerCount()).toBe(1);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
    vi.runAllTimers();
    expect(feature._processAllCards).toHaveBeenCalledOnce();
    expect(webSocketHook.off).toHaveBeenCalledWith('quests_updated', refresh);
});

test('a repeated reroll highlight reuses its badge and maintains priority over token flags', () => {
    const card = document.createElement('div');
    card.dataset.mwiAutoReroll = '1';
    card.dataset.mwiTokenFlag = '1';
    repaintTaskCard(card);
    const badge = card.querySelector('.mwi-autoreroll-badge');
    expect(badge).toBeTruthy();
    repaintTaskCard(card);
    expect(card.querySelector('.mwi-autoreroll-badge')).toBe(badge);
    card.dataset.mwiAutoReroll = '';
    repaintTaskCard(card);
    expect(card.querySelector('.mwi-autoreroll-badge')).toBeNull();
    expect(card.querySelector('.mwi-token-badge')).toBeTruthy();
});

test('a later quest packet cannot postpone a previous protection check', async () => {
    vi.useFakeTimers();
    const feature = { _processAllCards: vi.fn() };
    const cleanup = watchTaskCards('Test', feature);
    const refresh = webSocketHook.on.mock.lastCall[1];
    refresh();
    await vi.advanceTimersByTimeAsync(200);
    refresh();
    await vi.advanceTimersByTimeAsync(150);
    expect(feature._processAllCards).toHaveBeenCalledOnce();
    cleanup();
    vi.runAllTimers();
    expect(feature._processAllCards).toHaveBeenCalledOnce();
});
