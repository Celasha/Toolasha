import { describe, expect, test } from 'vitest';

import { resolveDungeonLootDuration, resolveDungeonLootSeconds } from './dungeon-loot-seconds.js';

const players = (chests) => [
    { loot: { a: { itemHrid: '/items/constellation_chest', count: chests } } },
    {
        loot: {
            a: { itemHrid: '/items/constellation_chest', count: chests },
            b: { itemHrid: '/items/coin', count: 9 },
        },
    },
];

describe('resolveDungeonLootSeconds', () => {
    test('stamps the time and counts a clear when the chest count grows within a run', () => {
        const previous = {
            combatStartTime: 't1',
            dungeonChestCount: 2,
            dungeonLootSeconds: 2000,
            dungeonClearCount: 1,
            dungeonWatchSeconds: 5,
        };
        expect(resolveDungeonLootSeconds(previous, players(2), 't1', 4100)).toEqual({
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
            dungeonClearCount: 2,
            dungeonWatchSeconds: 5,
        });
    });

    test('keeps the last stamp and clear count while a run is in progress', () => {
        const previous = {
            combatStartTime: 't1',
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
            dungeonClearCount: 2,
            dungeonWatchSeconds: 5,
        };
        expect(resolveDungeonLootSeconds(previous, players(2), 't1', 5900)).toEqual({
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
            dungeonClearCount: 2,
            dungeonWatchSeconds: 5,
        });
    });

    test('does not time chests that were already there when watching began', () => {
        expect(resolveDungeonLootSeconds(null, players(3), 't1', 9000)).toEqual({
            dungeonChestCount: 6,
            dungeonLootSeconds: 0,
            dungeonClearCount: 0,
            dungeonWatchSeconds: 9000,
        });
        const older = { combatStartTime: 't1', durationSeconds: 8000 };
        expect(resolveDungeonLootSeconds(older, players(3), 't1', 9000).dungeonLootSeconds).toBe(0);
    });

    test('starts over on a new combat', () => {
        const previous = {
            combatStartTime: 't1',
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
            dungeonClearCount: 2,
            dungeonWatchSeconds: 5,
        };
        expect(resolveDungeonLootSeconds(previous, players(0), 't2', 30)).toEqual({
            dungeonChestCount: 0,
            dungeonLootSeconds: 0,
            dungeonClearCount: 0,
            dungeonWatchSeconds: 30,
        });
    });
});

describe('resolveDungeonLootDuration', () => {
    // Three clears in 90 minutes, watched from the start: an average run is 30 minutes
    const threeClears = { dungeonLootSeconds: 5400, dungeonClearCount: 3, dungeonWatchSeconds: 0 };

    test('leaves out a normal run in progress', () => {
        expect(resolveDungeonLootDuration(threeClears, 5400)).toBe(5400);
        expect(resolveDungeonLootDuration(threeClears, 6300)).toBe(5400);
        expect(resolveDungeonLootDuration(threeClears, 7200)).toBe(5400);
    });

    test('counts the time past one average run, so failing runs pull the rate down', () => {
        // 90 more minutes of wipes: all but one run's worth of it counts
        expect(resolveDungeonLootDuration(threeClears, 10800)).toBe(9000);
        expect(resolveDungeonLootDuration(threeClears, 9000)).toBe(7200);
    });

    test('averages only over the time the clears were seen in', () => {
        // Watching began 3,600s in; two clears seen by 5,400s: an average run is 15 minutes
        const joinedLate = { dungeonLootSeconds: 5400, dungeonClearCount: 2, dungeonWatchSeconds: 3600 };
        expect(resolveDungeonLootDuration(joinedLate, 6000)).toBe(5400);
        expect(resolveDungeonLootDuration(joinedLate, 7300)).toBe(6400);
    });

    test('is 0 until a chest has been timed, and the last stamp when clears were not counted', () => {
        expect(resolveDungeonLootDuration(null, 500)).toBe(0);
        expect(resolveDungeonLootDuration({ dungeonLootSeconds: 0, dungeonClearCount: 0 }, 500)).toBe(0);
        expect(resolveDungeonLootDuration({ dungeonLootSeconds: 4100 }, 9000)).toBe(4100);
    });
});
