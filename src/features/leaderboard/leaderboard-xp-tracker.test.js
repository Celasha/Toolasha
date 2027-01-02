import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));

vi.mock('../guild/guild-xp-tracker.js', () => ({
    guildXPTracker: { getAllGuildHistories: vi.fn(() => ({})) },
}));

import storage from '../../core/storage.js';
import webSocketHook from '../../core/websocket.js';
import { guildXPTracker } from '../guild/guild-xp-tracker.js';
import { leaderboardXPTracker as tracker } from './leaderboard-xp-tracker.js';

const hour = 3600000;
const now = 48 * hour;

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(now);
});
afterEach(() => {
    tracker.disable();
    vi.restoreAllMocks();
});

test('window endpoints include exact boundaries and last XP/h survives window expiry', () => {
    tracker.playerXPHistory.milking_Player = [
        { t: now - 24 * hour - 1, xp: 0 },
        { t: now - 24 * hour, xp: 100 },
        { t: now - hour - 1, xp: 1000 },
        { t: now - hour, xp: 2000 },
        { t: now - hour / 2, xp: 2100 },
        { t: now, xp: 2500 },
    ];
    expect(tracker.getPlayerStats('Player', 'milking')).toEqual({ lastXPH: 800, lastHourXPH: 500, lastDayXPH: 100 });
    Date.now.mockReturnValue(now + 25 * hour);
    expect(tracker.getPlayerStats('Player', 'milking')).toEqual({ lastXPH: 800, lastHourXPH: 0, lastDayXPH: 0 });
});

test('duplicate or regressive updates do not rewrite the entire history', () => {
    const send = (value2) =>
        tracker._onLeaderboardUpdated({
            leaderboardCategory: 'milking',
            leaderboard: { rows: [{ name: 'Player', value2 }] },
        });
    send(300);
    send(300);
    send(200);
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(tracker.playerXPHistory.milking_Player).toEqual([{ t: now, xp: 300 }]);
});

test('overlapping initialization and a stale storage read leave only the new listener', async () => {
    let resolve;
    const latest = { milking_Player: [{ t: now, xp: 42 }] };
    let historyReads = 0;
    storage.get.mockImplementation((key) => {
        if (key !== 'playerXP') return Promise.resolve(null);
        return historyReads++ === 0 ? new Promise((done) => (resolve = done)) : Promise.resolve(latest);
    });
    const first = tracker.initialize();
    const duplicate = tracker.initialize();
    expect(historyReads).toBe(1);
    tracker.disable();
    await tracker.initialize();
    resolve({ old: [] });
    await Promise.all([first, duplicate]);
    expect(tracker.playerXPHistory).toEqual(latest);
    expect(webSocketHook.on).toHaveBeenCalledTimes(1);
    tracker.disable();
    expect(webSocketHook.off).toHaveBeenCalledWith('leaderboard_updated', webSocketHook.on.mock.calls[0][1]);
});

const minute = 60000;
const COLUMNS = ['leaderboardPanel.level', 'leaderboardPanel.experience'];

function look(t, revision, xp, extra = {}) {
    Date.now.mockReturnValue(now + t);
    tracker._onLeaderboardUpdated({
        leaderboardType: 'standard',
        leaderboardCategory: 'milking',
        leaderboardRevision: revision,
        leaderboard: { columnNames: COLUMNS, rows: [{ name: 'Player', value2: xp }] },
        ...extra,
    });
    return tracker.getPlayerStats('Player', 'milking');
}

test('the rate follows the 20-minute refreshes, not the times the board was opened', () => {
    look(19 * minute, 50, 1000);
    expect(look(21 * minute, 51, 2000).lastXPH).toBe(3000);
    expect(look(59 * minute, 52, 3000).lastXPH).toBe(3000);
    expect(look(59.5 * minute, 52, 3000).lastXPH).toBe(3000);
});

test('the refresh count is kept over a reload and starts over with the server', () => {
    look(19 * minute, 50, 1000);
    const history = tracker.playerXPHistory;
    const [, clock] = storage.set.mock.calls.find(([key]) => key === 'refreshClock');
    tracker.disable();
    tracker.playerXPHistory = history;
    tracker.clocks = { refreshClock: clock };
    expect(look(21 * minute, 51, 2000).lastXPH).toBe(3000);
    expect(look(22 * minute, 1, 3000).lastXPH).toBe(3000);
    expect(look(41 * minute, 2, 4000).lastXPH).toBe(3000);
});

test('a history recorded before refreshes were counted cannot give a gap under one refresh', () => {
    tracker.playerXPHistory.milking_Player = [{ t: now, xp: 1000 }];
    expect(look(2 * minute, 51, 2000).lastXPH).toBe(3000);
});

test('standing still lowers the daily rate, and progress granted at login is spread over the standstill', () => {
    look(0, 10, 0);
    look(12 * hour, 46, 12000);
    look(18 * hour, 64, 12000);
    expect(look(24 * hour, 82, 12000)).toMatchObject({ lastXPH: 1000, lastDayXPH: 500 });
    expect(tracker.playerXPHistory.milking_Player).toHaveLength(3);
    expect(look(24 * hour + 20 * minute, 83, 24333).lastXPH).toBeCloseTo(1000, 0);
});

test('opening the board a little over a day apart still gives a daily rate', () => {
    look(0, 10, 0);
    expect(look(25 * hour, 85, 25000).lastDayXPH).toBeCloseTo(1000);
});

test('boards without player experience are neither recorded nor given rates', () => {
    look(0, 10, 5, {
        leaderboardCategory: 'labyrinth_depth',
        leaderboard: {
            columnNames: ['leaderboardPanel.floor', 'leaderboardPanel.rooms'],
            rows: [{ name: 'P', value2: 5 }],
        },
    });
    expect(tracker.getLastLeaderboardCategory()).toBeNull();
    look(0, 10, 5, { leaderboardType: 'guild', leaderboardCategory: 'guild_points' });
    expect(tracker.getLastLeaderboardCategory()).toBeNull();
    expect(tracker.playerXPHistory).toEqual({});
    look(0, 10, 5);
    expect(tracker.getLastLeaderboardCategory()).toBe('milking');
});

test('the player gets a rate on boards where they are outside the top 100', () => {
    const personalRow = (value2) => ({ personalRow: { name: 'Me', rank: 404, value2 } });
    look(0, 10, 9000, personalRow(100));
    look(20 * minute, 11, 9500, personalRow(300));
    expect(tracker.getPlayerStats('Me', 'milking').lastXPH).toBe(600);
});

test('a player inside the top 100 is recorded once, though the board lists them twice', () => {
    look(0, 10, 100, { personalRow: { name: 'Player', value2: 100 } });
    look(20 * minute, 11, 300, { personalRow: { name: 'Player', value2: 300 } });
    expect(tracker.playerXPHistory.milking_Player).toHaveLength(2);
});

const GUILD = { leaderboardType: 'guild', leaderboardCategory: 'guild' };
const guildRates = () => tracker.getPlayerStats('Player', 'guild');

test('the guild board is timed by its refreshes too', () => {
    look(19 * minute, 50, 1000, GUILD);
    expect(tracker.getLastLeaderboardCategory()).toBe('guild');
    look(21 * minute, 51, 2000, GUILD);
    expect(guildRates().lastXPH).toBe(3000);
});

test('the guild and player boards do not disturb each other, whatever their refresh counts', () => {
    look(0, 50, 1000);
    look(minute, 900, 1000, GUILD);
    expect(look(20 * minute, 51, 2000).lastXPH).toBe(3000);
    look(21 * minute, 901, 5000, GUILD);
    expect(guildRates().lastXPH).toBe(12000);
});

test('a guild starts from what the guild tracker had recorded, without points ahead of the board', () => {
    const earlier = [
        { t: now - 24 * hour, xp: 0 },
        { t: now - 5 * minute, xp: 23900 },
        { t: now - hour, xp: 99999 },
    ];
    guildXPTracker.getAllGuildHistories.mockReturnValueOnce({ Player: earlier });
    look(0, 10, 23000, GUILD);
    expect(tracker.playerXPHistory.guild_Player).toEqual([
        { t: now - 24 * hour, xp: 0 },
        { t: now - hour / 3, xp: 23000 },
    ]);
    expect(guildRates().lastDayXPH).toBeCloseTo(972, 0);
    expect(earlier).toHaveLength(3);
});
