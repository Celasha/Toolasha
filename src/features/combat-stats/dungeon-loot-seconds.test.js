import { describe, expect, test } from 'vitest';

import { resolveDungeonLootSeconds } from './dungeon-loot-seconds.js';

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
    test('stamps the time when the chest count grows within a run', () => {
        const previous = { combatStartTime: 't1', dungeonChestCount: 2, dungeonLootSeconds: 2000 };
        expect(resolveDungeonLootSeconds(previous, players(2), 't1', 4100)).toEqual({
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
        });
    });

    test('keeps the last stamp while a run is in progress', () => {
        const previous = { combatStartTime: 't1', dungeonChestCount: 4, dungeonLootSeconds: 4100 };
        expect(resolveDungeonLootSeconds(previous, players(2), 't1', 5900)).toEqual({
            dungeonChestCount: 4,
            dungeonLootSeconds: 4100,
        });
    });

    test('does not time chests that were already there when watching began', () => {
        expect(resolveDungeonLootSeconds(null, players(3), 't1', 9000).dungeonLootSeconds).toBe(0);
        const older = { combatStartTime: 't1', durationSeconds: 8000 };
        expect(resolveDungeonLootSeconds(older, players(3), 't1', 9000).dungeonLootSeconds).toBe(0);
    });

    test('starts over on a new combat', () => {
        const previous = { combatStartTime: 't1', dungeonChestCount: 4, dungeonLootSeconds: 4100 };
        expect(resolveDungeonLootSeconds(previous, players(0), 't2', 30)).toEqual({
            dungeonChestCount: 0,
            dungeonLootSeconds: 0,
        });
    });
});
