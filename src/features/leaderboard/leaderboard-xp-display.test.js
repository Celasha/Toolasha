// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('./leaderboard-xp-tracker.js', () => ({
    leaderboardXPTracker: { getLastLeaderboardCategory: vi.fn(), getPlayerStats: vi.fn() },
}));

import webSocketHook from '../../core/websocket.js';
import { leaderboardXPTracker as tracker } from './leaderboard-xp-tracker.js';
import display from './leaderboard-xp-display.js';

const row = (name) => `<tr><td>1</td><td>${name}</td><td>100</td><td>1</td></tr>`;
let table;

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    tracker.getLastLeaderboardCategory.mockReturnValue('milking');
    tracker.getPlayerStats.mockReturnValue({ lastXPH: 5, lastDayXPH: 6 });
    document.body.innerHTML = `<table class="LeaderboardPanel_leaderboardTable__x">
        <thead><tr><th>Rank</th><th>Name</th><th>Level</th><th>Experience</th></tr></thead>
        <tbody>${row('A')}</tbody></table>`;
    table = document.querySelector('table');
    display.initialize();
});
afterEach(() => {
    display.cleanup();
    vi.useRealTimers();
});

const message = () => webSocketHook.on.mock.calls[0][1]({});

test('players who enter the board with a refresh get their rates too', () => {
    message();
    table.tBodies[0].insertAdjacentHTML('beforeend', row('B')); // drawn by the game after the message
    vi.runAllTimers();
    expect(Array.from(table.rows, (r) => r.cells.length)).toEqual([6, 6, 6]);
});

test('a board without experience has no rate columns', () => {
    message();
    vi.runAllTimers();
    tracker.getLastLeaderboardCategory.mockReturnValue(null);
    message();
    vi.runAllTimers();
    expect(table.rows[0].cells).toHaveLength(4);
});

test('disabling cancels a pending refresh', () => {
    message();
    display.cleanup();
    vi.runAllTimers();
    expect(table.rows[0].cells).toHaveLength(4);
});

const rates = () => Array.from(table.tBodies[0].rows, (r) => r.cells[4].textContent.replace(/\s+/g, ' ').trim());

test('the player is ranked against the board from outside the top 100', () => {
    const xph = { Me: 40, A: 50, B: 30, C: 20, D: 10 };
    tracker.getPlayerStats.mockImplementation((name) => ({ lastXPH: xph[name], lastDayXPH: 0 }));
    table.tBodies[0].innerHTML = ['Me', 'A', 'B', 'C', 'D'].map(row).join('');
    message();
    vi.runAllTimers();
    expect(rates()).toEqual(['40 🥈', '50 🥇', '30 🥉', '20 #4', '10 #5']);
});

test('a player inside the top 100 takes one place in the ranking', () => {
    const xph = { Me: 40, A: 50, B: 30, C: 20 };
    tracker.getPlayerStats.mockImplementation((name) => ({ lastXPH: xph[name], lastDayXPH: 0 }));
    table.tBodies[0].innerHTML = ['Me', 'A', 'Me', 'B', 'C'].map(row).join('');
    message();
    vi.runAllTimers();
    expect(rates()).toEqual(['40 🥈', '50 🥇', '40 🥈', '30 🥉', '20 #4']);
});
