// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('../../core/data-manager.js', () => ({ default: { getInitClientData: vi.fn() } }));

import dataManager from '../../core/data-manager.js';
import webSocketHook from '../../core/websocket.js';
import cycle from './leaderboard-cycle-buttons.js';

// Listed out of order on purpose: the tabs follow sortIndex.
const CATEGORIES = [
    ['stamina', 4, '/skills/stamina'],
    ['total_level', 1, '/skills/total_level'],
    ['foraging', 3, '/skills/foraging'],
    ['milking', 2, '/skills/milking'],
    ['attack', 5, '/skills/attack'],
    ['task_points', 6, ''],
    ['guild', 7, '', true],
];
const initClientData = {
    leaderboardCategoryDetailMap: Object.fromEntries(
        CATEGORIES.map(([hrid, sortIndex, skillHrid, isGuild = false]) => [
            hrid,
            { hrid, sortIndex, skillHrid, isGuild },
        ])
    ),
    skillDetailMap: {
        '/skills/total_level': { isCombat: false },
        '/skills/milking': { isCombat: false },
        '/skills/foraging': { isCombat: false },
        '/skills/stamina': { isCombat: true },
        '/skills/attack': { isCombat: true },
    },
};
const PLAYER_TABS = ['Total Level', 'Milking', 'Foraging', 'Stamina', 'Attack', 'Task Points'];
let clicks;

function drawTabs(names) {
    const list = document.querySelectorAll('[role="tablist"]')[1];
    list.innerHTML = '';
    names.forEach((name, index) => {
        const tab = document.createElement('button');
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(index === 0));
        tab.textContent = name;
        tab.addEventListener('click', () => {
            clicks.push(name);
            for (const other of list.children) other.setAttribute('aria-selected', String(other === tab));
        });
        list.appendChild(tab);
    });
}
const button = (group) => document.querySelector(`.mwi-leaderboard-cycle[data-group="${group}"]`);

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    clicks = [];
    dataManager.getInitClientData.mockReturnValue(initClientData);
    document.body.innerHTML = `<div class="LeaderboardPanel_leaderboardPanel__x">
        <div role="tablist"><button role="tab">Standard</button><button role="tab">Guilds</button></div>
        <div role="tablist"></div></div>`;
    drawTabs(PLAYER_TABS);
    cycle.initialize();
});
afterEach(() => {
    cycle.cleanup();
    vi.useRealTimers();
});

test('each click opens exactly one board, and the group starts over at its end', () => {
    button('skilling').click();
    expect(clicks).toEqual(['Milking']);
    button('skilling').click();
    button('skilling').click();
    expect(clicks).toEqual(['Milking', 'Foraging', 'Total Level']);
    vi.runAllTimers();
    expect(clicks).toHaveLength(3);
});

test('the other group starts at its first board and leaves out boards without a skill', () => {
    for (let i = 0; i < 3; i++) button('combat').click();
    expect(clicks).toEqual(['Stamina', 'Attack', 'Stamina']);
});

test('the buttons sit after the type tabs and say where they are and what comes next', () => {
    expect(document.querySelector('[role="tablist"]').textContent).toBe('StandardGuildsSkilling 1/3 ›Combat 2 ›');
    expect(button('skilling').title).toBe('Next: Milking');
    button('combat').click();
    expect(button('combat').textContent).toBe('Combat 1/2 ›');
    expect(button('skilling').textContent).toBe('Skilling 3 ›');
});

test('they follow a tab the player opens, and go away on the guild boards', () => {
    const message = webSocketHook.on.mock.calls[0][1];
    document.querySelectorAll('[role="tablist"]')[1].children[2].click();
    message();
    vi.runAllTimers();
    expect(button('skilling').textContent).toBe('Skilling 3/3 ›');
    drawTabs(['Level']);
    message();
    vi.runAllTimers();
    expect(button('skilling')).toBeNull();
    drawTabs(PLAYER_TABS);
    message();
    vi.runAllTimers();
    expect(document.querySelectorAll('.mwi-leaderboard-cycle')).toHaveLength(2);
});

test('turning the feature off removes the buttons', () => {
    cycle.cleanup();
    expect(document.querySelectorAll('.mwi-leaderboard-cycle')).toHaveLength(0);
});
