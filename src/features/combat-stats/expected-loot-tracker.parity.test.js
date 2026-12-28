import { describe, expect, test } from 'vitest';
import { calculateExpectedDrops } from '../combat-sim/combat-sim-adapter.js';
import ExpectedLootTracker from './expected-loot-tracker.js';

const GAME_DATA = {
    combatMonsterDetailMap: {
        '/monsters/rat': {
            dropTable: [{ itemHrid: '/items/rat_tail', dropRate: 0.5, minCount: 1, maxCount: 1 }],
            rareDropTable: [{ itemHrid: '/items/rat_whisker', dropRate: 0.01, minCount: 1, maxCount: 1 }],
        },
    },
    actionDetailMap: {},
};

const ratEncounter = (count, overrides = {}) => ({
    zoneHrid: '/actions/combat/rat',
    monsterHrids: Array(count).fill('/monsters/rat'),
    difficultyTier: 0,
    numberOfPlayers: 1,
    dropRateMultiplier: 1,
    rareFindMultiplier: 1,
    combatDropQuantity: 0,
    debuffOnLevelGap: 0,
    ...overrides,
});

describe('ExpectedLootTracker parity with the real Combat Sim helper (no duplicated formulas)', () => {
    test('produces the exact same expected-drop map as calling calculateExpectedDrops directly with equivalent inputs', () => {
        const tracker = new ExpectedLootTracker();
        tracker.recordCompletedEncounter({
            zoneHrid: '/actions/combat/rat',
            monsterHrids: ['/monsters/rat', '/monsters/rat', '/monsters/rat'],
            difficultyTier: 1,
            numberOfPlayers: 2,
            dropRateMultiplier: 1.2,
            rareFindMultiplier: 1.5,
            combatDropQuantity: 0.1,
            debuffOnLevelGap: 0,
        });

        const fromTracker = tracker.getExpectedDrops(GAME_DATA);

        const equivalentSimResult = {
            isDungeon: false,
            deaths: { '/monsters/rat': 3 },
            numberOfPlayers: 2,
            difficultyTier: 1,
            dropRateMultiplier: { player1: 1.2 },
            rareFindMultiplier: { player1: 1.5 },
            combatDropQuantity: { player1: 0.1 },
            debuffOnLevelGap: { player1: 0 },
        };
        const fromDirectCall = calculateExpectedDrops(equivalentSimResult, GAME_DATA, 'player1');

        expect(fromTracker).toEqual(fromDirectCall);
        expect(fromTracker.get('/items/rat_tail')).toBeGreaterThan(0);
    });

    test('rare Find multiplier scales the rare-drop table entry, matching the shared helper exactly', () => {
        const tracker = new ExpectedLootTracker();
        tracker.recordCompletedEncounter(ratEncounter(1, { rareFindMultiplier: 3 }));

        const baselineTracker = new ExpectedLootTracker();
        baselineTracker.recordCompletedEncounter(ratEncounter(1));

        const rareFindResult = tracker.getExpectedDrops(GAME_DATA).get('/items/rat_whisker');
        const baselineResult = baselineTracker.getExpectedDrops(GAME_DATA).get('/items/rat_whisker');

        expect(baselineResult).toBeCloseTo(0.01, 10);
        expect(rareFindResult).toBeCloseTo(0.03, 10);
    });

    test('a modifier change mid-sample never retroactively reprices already-completed encounters', () => {
        const tracker = new ExpectedLootTracker();

        tracker.recordCompletedEncounter(ratEncounter(2));
        tracker.recordCompletedEncounter(ratEncounter(3, { dropRateMultiplier: 1.5 }));

        const combined = tracker.getExpectedDrops(GAME_DATA);

        // Two kills at 0.5, then three at 0.75.
        expect(combined.get('/items/rat_tail')).toBeCloseTo(3.25, 10);
    });
});
