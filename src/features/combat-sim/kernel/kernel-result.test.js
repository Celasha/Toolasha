import { describe, expect, test } from 'vitest';
import { markBuiltinResult, SIM_ENGINE_BUILTIN, SIM_ENGINE_KERNEL, toSimResult } from './kernel-result.js';
import SimResult from '../engine/sim-result.js';

function kernelPlayer(overrides = {}) {
    return {
        hrid: 'player1',
        deaths: 2,
        experienceGained: { stamina: 100, melee: 250.5 },
        consumablesUsed: { '/items/donut': 40 },
        debuffOnLevelGap: -0.1,
        combatDropRate: 0.2,
        combatRareFind: 0.7,
        combatDropQuantity: 0.3,
        damageDone: 36000,
        timeOutOfManaSeconds: 90,
        ...overrides,
    };
}

const context = { gameData: {}, zoneHrid: '/actions/combat/fly', difficultyTier: 1, elapsedMs: 12 };

describe('kernel result as a SimResult', () => {
    test('empty results match the built-in schema and own independent nested collections', () => {
        const baseline = new SimResult({ hrid: context.zoneHrid, difficultyTier: context.difficultyTier }, 0);
        const first = toSimResult({}, context);
        expect(first).toMatchObject({ ...baseline });
        first.dungeonCompletionDropContext.byPlayer.player1 = {};
        first.wipeEvents.push({});
        expect(toSimResult({}, context)).toMatchObject({ ...baseline });
    });
    test('a zone run fills what the panels read', () => {
        const simResult = toSimResult(
            {
                simulatedSeconds: 36000,
                encountersCleared: 500,
                isDungeon: false,
                killsByMonster: { '/monsters/fly': 700, '/monsters/rat': 0 },
                players: [kernelPlayer(), kernelPlayer({ hrid: 'player2', deaths: 0, timeOutOfManaSeconds: 0 })],
            },
            context
        );

        expect(simResult.simulatedTime).toBe(36000e9);
        expect(simResult.encounters).toBe(500);
        expect(simResult.zoneName).toBe('/actions/combat/fly');
        expect(simResult.difficultyTier).toBe(1);
        expect(simResult.numberOfPlayers).toBe(2);
        expect(simResult.deaths).toEqual({ player1: 2, '/monsters/fly': 700 });
        expect(simResult.experienceGained.player1).toEqual({ stamina: 100, melee: 250.5 });
        expect(simResult.consumablesUsed.player1).toEqual({ '/items/donut': 40 });
        expect(simResult.totalDamageDealt.player1).toBe(36000);
        expect(simResult.debuffOnLevelGap.player1).toBe(-0.1);
        expect(simResult.dropRateMultiplier.player1).toBeCloseTo(1.2, 12);
        expect(simResult.rareFindMultiplier.player1).toBeCloseTo(1.7, 12);
        expect(simResult.combatDropQuantity.player1).toBe(0.3);
        expect(simResult.playerRanOutOfMana.player1).toBe(true);
        expect(simResult.playerRanOutOfMana.player2).toBe(false);
        expect(simResult.playerRanOutOfManaTime.player1).toEqual({
            isOutOfMana: false,
            startTimeForOutOfMana: 0,
            totalTimeForOutOfMana: 90e9,
        });
        expect(simResult.killDropContext['/monsters/fly'].killCount).toBe(700);
        expect(simResult.killDropContext['/monsters/fly'].byPlayer.player1.sumDropRateMultiplier).toBeCloseTo(840, 9);
        expect(simResult.killDropContext['/monsters/rat']).toBeUndefined();
        expect(simResult.wipeEvents).toEqual([]);
        expect(simResult.simEngine).toEqual({ name: SIM_ENGINE_KERNEL, elapsedMs: 12 });
    });

    test('a dungeon run reports its clears, their time and the chest figures', () => {
        const gameData = {
            actionDetailMap: { '/actions/combat/den': { combatZoneInfo: { dungeonInfo: { maxWaves: 50 } } } },
        };
        const result = {
            simulatedSeconds: 7200,
            encountersCleared: 130,
            isDungeon: true,
            dungeonsCompleted: 2,
            dungeonsFailed: 1,
            // Run to run (with the pause after the final kill) and first wave to final kill
            dungeonRunSeconds: [1503, 1703],
            dungeonClearSeconds: [1500, 1700],
            dungeonWaveSeconds: [
                { wave: 1, n: 3 },
                { wave: 31, n: 1 },
                { wave: 32, n: 0 },
            ],
            killsByMonster: {},
            players: [kernelPlayer()],
        };

        const done = toSimResult(result, { ...context, gameData, zoneHrid: '/actions/combat/den' });

        expect(done.isDungeon).toBe(true);
        expect(done.dungeonsCompleted).toBe(2);
        expect(done.dungeonsFailed).toBe(1);
        expect(done.totalDungeonCompletionDuration).toBe(3200e9);
        expect(done.maxWaveReached).toBe(50);
        expect(done.dungeonCompletionDropContext).toEqual({
            count: 2,
            byPlayer: { player1: { sumCombatDropQuantity: 0.6 } },
        });

        const none = toSimResult(
            { ...result, dungeonsCompleted: 0, dungeonRunSeconds: [], dungeonClearSeconds: [] },
            { ...context, gameData, zoneHrid: '/actions/combat/den' }
        );
        expect(none.maxWaveReached).toBe(31);
        expect(none.totalDungeonCompletionDuration).toBe(0);
    });

    test('a Labyrinth run counts wins as encounters and attempts the way the engine does', () => {
        const result = {
            simulatedSeconds: 3600,
            attemptsStarted: 41,
            attemptsCompleted: 40,
            wins: 25,
            players: [kernelPlayer({ deaths: 15 })],
        };
        const labyrinth = { monsterHrid: '/monsters/cyclops', roomLevel: 120 };

        const timed = toSimResult(result, { ...context, labyrinth });
        expect(timed.isLabyrinth).toBe(true);
        expect(timed.encounters).toBe(25);
        expect(timed.labyAttemptCount).toBe(41);
        expect(timed.labyrinthMonsterHrid).toBe('/monsters/cyclops');
        expect(timed.roomLevel).toBe(120);
        expect(timed.deaths).toEqual({ player1: 15 });

        const counted = toSimResult(result, { ...context, labyrinth: { ...labyrinth, maxAttempts: 40 } });
        expect(counted.labyAttemptCount).toBe(40);
    });

    test('a built-in result is marked with why the kernel did not run', () => {
        const simResult = { encounters: 3 };
        expect(markBuiltinResult(simResult, { reason: 'gameData', detail: '/items/new' })).toBe(simResult);
        expect(simResult.simEngine).toEqual({ name: SIM_ENGINE_BUILTIN, reason: 'gameData', detail: '/items/new' });
        expect(markBuiltinResult({}, null).simEngine).toEqual({ name: SIM_ENGINE_BUILTIN, reason: null, detail: '' });
        expect(markBuiltinResult(null, null)).toBeNull();
    });
});
