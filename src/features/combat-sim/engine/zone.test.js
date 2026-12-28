import { afterEach, expect, test, vi } from 'vitest';
import { setGameData } from './game-data.js';
import Zone from './zone.js';

afterEach(() => {
    vi.restoreAllMocks();
    setGameData(null);
});

test.each(['getRandomEncounter', 'getNextWave'])(
    '%s preserves weighted draw order, strength cutoff and tier offsets',
    (draw) => {
        const spawns = [
            { combatMonsterHrid: 'a', difficultyTier: 0, rate: 1, strength: 1 },
            { combatMonsterHrid: 'b', difficultyTier: 1, rate: 1, strength: 2 },
        ];
        const info = { spawns, maxSpawnCount: 5, maxTotalStrength: 3 };
        const combatZoneInfo = {
            isDungeon: draw === 'getNextWave',
            fightInfo: Object.freeze({ randomSpawnInfo: info, bossSpawns: [spawns[1]], battlesPerBoss: 9 }),
            dungeonInfo: { fixedSpawnsMap: { 10: [spawns[1]] }, randomSpawnInfoMap: { 1: info } },
        };
        setGameData({
            actionDetailMap: { zone: { combatZoneInfo } },
            combatMonsterDetailMap: { a: { abilities: [] }, b: { abilities: [] } },
        });
        const zone = new Zone('zone', 2);
        const random = vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.9).mockReturnValue(0);
        expect(zone[draw]()).toMatchObject([
            { hrid: 'a', difficultyTier: 2 },
            { hrid: 'b', difficultyTier: 3 },
        ]);
        expect(zone.encountersKilled).toBe(2);
        zone.encountersKilled = 10;
        expect(zone[draw]()).toMatchObject([{ hrid: 'b', difficultyTier: 3 }]);
        expect(zone.encountersKilled).toBe(combatZoneInfo.isDungeon ? 11 : 1);
        expect(random).toHaveBeenCalledTimes(3);
    }
);
