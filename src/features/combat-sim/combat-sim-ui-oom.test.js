import { describe, expect, test } from 'vitest';
import combatSimUI from './combat-sim-ui.js';

describe('CombatSimUI._formatOomCell (UI-001 display contract)', () => {
    test.each([
        [0, 'No'],
        [0.05, '<0.1%'],
        [0.02, '<0.1%'],
        [null, '—'],
    ])('renders %s in neutral color', (value, text) => {
        expect(combatSimUI._formatOomCell(value)).toEqual({ text, color: '#888' });
    });

    test('0.1% and above -> red, one decimal place', () => {
        expect(combatSimUI._formatOomCell(0.1)).toEqual({ text: '0.1%', color: '#f44336' });
        expect(combatSimUI._formatOomCell(3.7)).toEqual({ text: '3.7%', color: '#f44336' });
        expect(combatSimUI._formatOomCell(12.34)).toEqual({ text: '12.3%', color: '#f44336' });
    });
});

describe('CombatSimUI._ensureHistoryMetrics - per-player keyed cache (UI-001 staleness fix)', () => {
    function makeSimResult(playerHrid, oomTimeNs) {
        return {
            encounters: 10,
            simulatedTime: 1000,
            totalDamageDealt: {},
            experienceGained: { [playerHrid]: { attack: 100 } },
            consumablesUsed: { [playerHrid]: {} },
            playerRanOutOfManaTime: {
                [playerHrid]: { isOutOfMana: false, startTimeForOutOfMana: 0, totalTimeForOutOfMana: oomTimeNs },
            },
        };
    }

    test("switching the active player recomputes metrics for the new player instead of reusing the first-computed player's cached values", () => {
        const simResult = {
            encounters: 10,
            simulatedTime: 1000,
            totalDamageDealt: {},
            experienceGained: { player1: { attack: 100 }, player2: { attack: 500 } },
            consumablesUsed: { player1: {}, player2: {} },
            playerRanOutOfManaTime: {
                player1: { isOutOfMana: false, startTimeForOutOfMana: 0, totalTimeForOutOfMana: 0 },
                player2: { isOutOfMana: false, startTimeForOutOfMana: 0, totalTimeForOutOfMana: 500 },
            },
        };
        combatSimUI._simHistory = [{ simResult, hours: 1, gameData: null, label: 'test' }];

        combatSimUI._ensureHistoryMetrics('player1');
        combatSimUI._ensureHistoryMetrics('player2');

        const entry = combatSimUI._simHistory[0];
        expect(entry.metricsByPlayer.player1.totalXpPerHr).toBe(100);
        expect(entry.metricsByPlayer.player2.totalXpPerHr).toBe(500);
        expect(entry.metricsByPlayer.player1).not.toEqual(entry.metricsByPlayer.player2);

        combatSimUI._simHistory = [];
    });

    test('switching players while viewing an older run keeps each run’s own XP and duration', () => {
        const earlier = { simResult: makeSimResult('player1', 100), hours: 1, gameData: null };
        const latest = { simResult: makeSimResult('player1', 200), hours: 2, gameData: null };
        earlier.simResult.experienceGained.player2 = { attack: 300 };
        latest.simResult.experienceGained.player2 = { attack: 800 };
        combatSimUI._simHistory = [earlier, latest];
        combatSimUI._ensureHistoryMetrics('player1');
        const cached = earlier.metricsByPlayer.player1;
        combatSimUI._ensureHistoryMetrics('player2');
        combatSimUI._ensureHistoryMetrics('player1');
        expect(earlier.metricsByPlayer.player1).toBe(cached);
        expect(earlier.metricsByPlayer.player2.totalXpPerHr).toBe(300);
        expect(latest.metricsByPlayer.player1.totalXpPerHr).toBe(50);
        expect(latest.metricsByPlayer.player2.totalXpPerHr).toBe(400);
        combatSimUI._simHistory = [];
    });
});
