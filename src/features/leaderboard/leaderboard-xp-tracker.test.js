import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));

import storage from '../../core/storage.js';
import webSocketHook from '../../core/websocket.js';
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
    storage.get.mockImplementationOnce(() => new Promise((done) => (resolve = done))).mockResolvedValueOnce(latest);
    const first = tracker.initialize();
    const duplicate = tracker.initialize();
    expect(storage.get).toHaveBeenCalledTimes(1);
    tracker.disable();
    await tracker.initialize();
    resolve({ old: [] });
    await Promise.all([first, duplicate]);
    expect(tracker.playerXPHistory).toEqual(latest);
    expect(webSocketHook.on).toHaveBeenCalledTimes(1);
    tracker.disable();
    expect(webSocketHook.off).toHaveBeenCalledWith('leaderboard_updated', webSocketHook.on.mock.calls[0][1]);
});
