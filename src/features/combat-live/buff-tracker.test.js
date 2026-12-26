import { describe, expect, test } from 'vitest';
import { BuffTracker } from './buff-tracker.js';

const SEC = 1e9;
const EFFECTS = {
    '/abilities/berserk': [
        {
            targetType: 'self',
            buffs: [{ uniqueHrid: '/buff_uniques/berserk', typeHrid: '/buff_types/damage', duration: 20 * SEC }],
        },
    ],
    '/abilities/speed_aura': [
        {
            targetType: 'allAllies',
            buffs: [{ uniqueHrid: '/buff_uniques/aura', typeHrid: '/buff_types/speed', duration: 120 * SEC }],
        },
    ],
    '/abilities/crippling': [
        {
            targetType: 'allEnemies',
            buffs: [{ uniqueHrid: '/buff_uniques/crippled', typeHrid: '/buff_types/slow', duration: 12 * SEC }],
        },
    ],
    '/abilities/spear': [
        {
            targetType: 'enemy',
            buffs: [{ uniqueHrid: '/buff_uniques/pierced', typeHrid: '/buff_types/armor', duration: 8 * SEC }],
        },
    ],
    '/abilities/invincible': [
        {
            targetType: 'self',
            buffs: [
                { uniqueHrid: '/buff_uniques/inv_a', typeHrid: '/buff_types/armor', duration: 120 * SEC },
                { uniqueHrid: '/buff_uniques/inv_b', typeHrid: '/buff_types/resist', duration: 120 * SEC },
                { uniqueHrid: '/buff_uniques/inv_c', typeHrid: '/buff_types/tenacity', duration: 120 * SEC },
            ],
        },
    ],
    '/abilities/provoke': [
        {
            targetType: 'self',
            buffs: [
                { uniqueHrid: '/buff_uniques/provoke', typeHrid: '/buff_types/threat', duration: 65 * SEC },
                { uniqueHrid: '/buff_uniques/provoke', typeHrid: '/buff_types/expose', duration: 65 * SEC },
            ],
        },
    ],
    '/abilities/firestorm': [{ targetType: 'allEnemies', damageOverTimeRatio: 1, damageOverTimeDuration: 6 * SEC }],
    '/abilities/stunning_blow': [{ targetType: 'enemy', stunChance: 0.7, stunDuration: 3 * SEC }],
};

const roster = () => ({
    p: [
        { index: 0, hp: 100 },
        { index: 1, hp: 100 },
        { index: 2, hp: 0 },
    ],
    m: [
        { index: 0, hp: 50 },
        { index: 1, hp: 50 },
    ],
});
const cast = (side, index, abilityHrid) => ({ type: 'attack', side, index, abilityHrid, auto: false });
const hit = (side, index, amount = 10) => ({ type: 'damage', side, index, amount, miss: false });

function tracker() {
    const buffs = new BuffTracker();
    buffs.setEffectsLookup((hrid) => EFFECTS[hrid] || []);
    return buffs;
}

describe('BuffTracker', () => {
    test('a self buff goes on the caster for the length the ability data gives', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/berserk')], 1000, roster());

        const [berserk] = buffs.getUnit('p', 0, 6000);
        expect(berserk).toMatchObject({ kind: 'buff', abilityHrid: '/abilities/berserk', remainingMs: 15000 });
        expect(buffs.getUnit('p', 1, 6000)).toEqual([]);
    });

    test('an aura goes on every living ally and not on the dead', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/speed_aura')], 0, roster());

        expect(buffs.getUnit('p', 0, 1000)).toHaveLength(1);
        expect(buffs.getUnit('p', 1, 1000)).toHaveLength(1);
        expect(buffs.getUnit('p', 2, 1000)).toEqual([]);
        expect(buffs.getUnit('m', 0, 1000)).toEqual([]);
    });

    test('a debuff on all enemies lands on each monster, as a debuff', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/crippling')], 0, roster());

        expect(buffs.getUnit('m', 0, 1000)[0].kind).toBe('debuff');
        expect(buffs.getUnit('m', 1, 1000)[0].kind).toBe('debuff');
    });

    test('a single-target debuff lands on the monster that was hit in the same message', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/spear'), hit('m', 1)], 0, roster());

        expect(buffs.getUnit('m', 1, 1000)).toHaveLength(1);
        expect(buffs.getUnit('m', 0, 1000)).toEqual([]);
    });

    test('a single-target debuff with no hit in the message goes nowhere', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/spear')], 0, roster());

        expect(buffs.getUnit('m', 0, 1000)).toEqual([]);
    });

    test('a monster casting at the party puts the debuff on the players it hit', () => {
        const buffs = tracker();
        buffs.record([cast('m', 0, '/abilities/spear'), hit('p', 1)], 0, roster());

        expect(buffs.getUnit('p', 1, 1000)[0].kind).toBe('debuff');
    });

    test('damage over time shows as a burn on the enemies for its duration', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/firestorm')], 0, roster());

        expect(buffs.getUnit('m', 0, 2000)[0]).toMatchObject({ kind: 'dot', remainingMs: 4000 });
        expect(buffs.getUnit('m', 0, 7000)).toEqual([]);
    });

    test('casting again refreshes the timer instead of stacking another icon', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/berserk')], 0, roster());
        buffs.record([cast('p', 0, '/abilities/berserk')], 10000, roster());

        const list = buffs.getUnit('p', 0, 12000);
        expect(list).toHaveLength(1);
        expect(list[0].remainingMs).toBe(18000);
    });

    test('a stun is only shown when the flag goes up, with the length the ability gives', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/stunning_blow'), hit('m', 0)], 1000, roster());
        expect(buffs.getUnit('m', 0, 1500)).toEqual([]);

        buffs.record([{ type: 'status', side: 'm', index: 0, status: 'stunned', on: true }], 1100, roster());
        expect(buffs.getUnit('m', 0, 2000)[0]).toMatchObject({ kind: 'status', status: 'stunned', remainingMs: 2100 });

        buffs.record([{ type: 'status', side: 'm', index: 0, status: 'stunned', on: false }], 3000, roster());
        expect(buffs.getUnit('m', 0, 3100)).toEqual([]);
    });

    test('a status with no cast behind it is shown without a countdown while the flag is up', () => {
        const buffs = tracker();
        buffs.record([{ type: 'status', side: 'm', index: 1, status: 'enraged', on: true }], 0, roster());

        const [status] = buffs.getUnit('m', 1, 999999);
        expect(status).toMatchObject({ kind: 'status', status: 'enraged', remainingMs: null });
    });

    test('a death clears what was on the unit, and a new wave clears the monsters but not the players', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/berserk'), cast('p', 1, '/abilities/crippling')], 0, roster());
        buffs.record([{ type: 'death', side: 'p', index: 0 }], 1000, roster());
        expect(buffs.getUnit('p', 0, 2000)).toEqual([]);

        buffs.record([cast('p', 1, '/abilities/berserk')], 1500, roster());
        buffs.beginWave();
        expect(buffs.getUnit('m', 0, 2000)).toEqual([]);
        expect(buffs.getUnit('p', 1, 2000)).toHaveLength(1);
    });

    test('auras lead, then the other buffs, the longest-lasting first', () => {
        const buffs = tracker();
        buffs.record(
            [
                cast('p', 0, '/abilities/berserk'),
                cast('p', 0, '/abilities/invincible'),
                cast('p', 0, '/abilities/speed_aura'),
            ],
            0,
            roster()
        );

        expect(buffs.getUnit('p', 0, 1000).map((entry) => entry.abilityHrid)).toEqual([
            '/abilities/speed_aura',
            '/abilities/invincible',
            '/abilities/berserk',
        ]);
    });

    test('on a monster, debuffs come before burns, and statuses come last', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/firestorm'), cast('p', 0, '/abilities/crippling')], 0, roster());
        buffs.record([{ type: 'status', side: 'm', index: 0, status: 'enraged', on: true }], 0, roster());

        expect(buffs.getUnit('m', 0, 1000).map((entry) => entry.kind)).toEqual(['debuff', 'dot', 'status']);
    });

    test('an unknown ability, or the auto attack, adds nothing', () => {
        const buffs = tracker();
        buffs.record(
            [cast('p', 0, '/abilities/nope'), { type: 'attack', side: 'p', index: 1, auto: true, abilityHrid: '' }],
            0,
            roster()
        );

        expect(buffs.getUnit('p', 0, 100)).toEqual([]);
        expect(buffs.getUnit('p', 1, 100)).toEqual([]);
    });

    test('an ability that applies several effects shows as one icon', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/invincible')], 1000, roster());
        const icons = buffs.getUnit('p', 0, 2000);
        expect(icons).toHaveLength(1);
        expect(icons[0].abilityHrid).toBe('/abilities/invincible');
        expect(icons[0].remainingMs).toBe(119000);
    });
});

describe('BuffTracker curse', () => {
    const SEC_MS = 1000;
    const auto = (index) => ({ type: 'attack', side: 'p', index, abilityHrid: '', auto: true });
    const withCurse = () => ({
        p: [
            { index: 0, hp: 100, curse: 0.022 },
            { index: 1, hp: 100, curse: 0 },
        ],
        m: [
            { index: 0, hp: 50 },
            { index: 1, hp: 50 },
        ],
    });
    const curse = (buffs, index, now) => buffs.getUnit('m', index, now).find((buff) => buff.id === 'curse');

    test('every landed hit by the player who holds curse adds a stack and the value follows', () => {
        const buffs = tracker();
        buffs.record([auto(0), hit('m', 0)], 0, withCurse());
        buffs.record([auto(0), hit('m', 0)], 2 * SEC_MS, withCurse());
        buffs.record([auto(0), hit('m', 0)], 4 * SEC_MS, withCurse());

        const entry = curse(buffs, 0, 5 * SEC_MS);
        expect(entry).toMatchObject({ stacks: 3, kind: 'debuff', symbol: '☠' });
        expect(entry.value).toBeCloseTo(0.066);
        expect(curse(buffs, 1, 5 * SEC_MS)).toBeUndefined();
    });

    test('an ability that hits several monsters curses each one it damaged', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/spear'), hit('m', 0), hit('m', 1)], 0, withCurse());

        expect(curse(buffs, 0, 1000).stacks).toBe(1);
        expect(curse(buffs, 1, 1000).stacks).toBe(1);
    });

    test('stops at five stacks', () => {
        const buffs = tracker();
        for (let i = 0; i < 8; i++) buffs.record([auto(0), hit('m', 0)], i * SEC_MS, withCurse());

        expect(curse(buffs, 0, 9 * SEC_MS).stacks).toBe(5);
    });

    test('every hit refreshes the 15 seconds, and all stacks go when they run out', () => {
        const buffs = tracker();
        buffs.record([auto(0), hit('m', 0)], 0, withCurse());
        buffs.record([auto(0), hit('m', 0)], 10 * SEC_MS, withCurse());

        expect(curse(buffs, 0, 24 * SEC_MS).stacks).toBe(2);
        expect(curse(buffs, 0, 26 * SEC_MS)).toBeUndefined();

        // A new hit after it ran out starts again from one
        buffs.record([auto(0), hit('m', 0)], 30 * SEC_MS, withCurse());
        expect(curse(buffs, 0, 31 * SEC_MS).stacks).toBe(1);
    });

    test('a player without the curse stat curses nothing', () => {
        const buffs = tracker();
        buffs.record([auto(1), hit('m', 0)], 0, withCurse());

        expect(curse(buffs, 0, 1000)).toBeUndefined();
    });

    test('a miss, or a message with no damage on a monster, adds no stack', () => {
        const buffs = tracker();
        buffs.record([auto(0), { type: 'damage', side: 'm', index: 0, amount: 0, miss: true }], 0, withCurse());
        buffs.record([auto(0)], 1000, withCurse());

        expect(curse(buffs, 0, 2000)).toBeUndefined();
    });

    test('several players acting in one message, or damage with no attacker, leave the count alone', () => {
        const buffs = tracker();
        buffs.record([auto(0), auto(1), hit('m', 0)], 0, withCurse());
        buffs.record([hit('m', 0)], 1000, withCurse());

        expect(curse(buffs, 0, 2000)).toBeUndefined();
    });

    test('a monster attacking the party curses nothing', () => {
        const buffs = tracker();
        buffs.record([cast('m', 0, '/abilities/spear'), hit('p', 1)], 0, withCurse());

        expect(buffs.getUnit('p', 1, 1000).find((buff) => buff.id === 'curse')).toBeUndefined();
    });

    test('a monster that dies, or a new wave, loses its curse', () => {
        const buffs = tracker();
        buffs.record([auto(0), hit('m', 0), hit('m', 1)], 0, withCurse());
        buffs.record([auto(0), hit('m', 0), { type: 'death', side: 'm', index: 0 }], 1000, withCurse());

        expect(curse(buffs, 0, 1500)).toBeUndefined();
        expect(curse(buffs, 1, 1500).stacks).toBe(1);

        buffs.beginWave();
        expect(curse(buffs, 1, 2000)).toBeUndefined();
    });
});

describe('BuffTracker weaken', () => {
    const SEC_MS = 1000;
    const swing = (index) => ({ type: 'attack', side: 'm', index, abilityHrid: '', auto: true });
    const withWeaken = () => ({
        p: [
            { index: 0, hp: 100, weaken: 0.03 },
            { index: 1, hp: 100, weaken: 0 },
        ],
        m: [
            { index: 0, hp: 50 },
            { index: 1, hp: 50 },
        ],
    });
    const miss = (side, index) => ({ type: 'damage', side, index, amount: 0, miss: true });
    const weaken = (buffs, index, now) => buffs.getUnit('m', index, now).find((buff) => buff.id === 'weaken');

    test('every attack on the holder adds a stack to the attacker and the value follows', () => {
        const buffs = tracker();
        buffs.record([swing(0), hit('p', 0)], 0, withWeaken());
        buffs.record([swing(0), hit('p', 0)], 2 * SEC_MS, withWeaken());

        const entry = weaken(buffs, 0, 3 * SEC_MS);
        expect(entry).toMatchObject({ stacks: 2, kind: 'debuff', symbol: '▼' });
        expect(entry.value).toBeCloseTo(0.06);
        expect(weaken(buffs, 1, 3 * SEC_MS)).toBeUndefined();
    });

    test('a miss still counts as an attack on the holder', () => {
        const buffs = tracker();
        buffs.record([swing(0), miss('p', 0)], 0, withWeaken());

        expect(weaken(buffs, 0, 1000).stacks).toBe(1);
    });

    test('an attack on a player without the stat weakens nothing', () => {
        const buffs = tracker();
        buffs.record([swing(0), hit('p', 1)], 0, withWeaken());

        expect(weaken(buffs, 0, 1000)).toBeUndefined();
    });

    test('an attack that hits two holders adds a stack for each', () => {
        const buffs = tracker();
        const both = withWeaken();
        both.p[1].weaken = 0.03;
        buffs.record([cast('m', 0, '/abilities/spear'), hit('p', 0), hit('p', 1)], 0, both);

        expect(weaken(buffs, 0, 1000).stacks).toBe(2);
    });

    test('stops at five stacks, refreshes on every attack, and ends after 15 seconds', () => {
        const buffs = tracker();
        for (let i = 0; i < 8; i++) buffs.record([swing(0), hit('p', 0)], i * SEC_MS, withWeaken());
        expect(weaken(buffs, 0, 9 * SEC_MS).stacks).toBe(5);
        expect(weaken(buffs, 0, 21 * SEC_MS).stacks).toBe(5);
        expect(weaken(buffs, 0, 23 * SEC_MS)).toBeUndefined();

        buffs.record([swing(0), hit('p', 0)], 30 * SEC_MS, withWeaken());
        expect(weaken(buffs, 0, 31 * SEC_MS).stacks).toBe(1);
    });

    test('several monsters acting at once, or damage with no attacker, leave the count alone', () => {
        const buffs = tracker();
        buffs.record([swing(0), swing(1), hit('p', 0)], 0, withWeaken());
        buffs.record([hit('p', 0)], 1000, withWeaken());

        expect(weaken(buffs, 0, 2000)).toBeUndefined();
        expect(weaken(buffs, 1, 2000)).toBeUndefined();
    });

    test('a player attacking a monster weakens nothing, and an attacker that dies loses it', () => {
        const buffs = tracker();
        buffs.record(
            [{ type: 'attack', side: 'p', index: 0, abilityHrid: '', auto: true }, hit('m', 0)],
            0,
            withWeaken()
        );
        buffs.record([swing(1), hit('p', 0), { type: 'death', side: 'm', index: 1 }], 1000, withWeaken());

        expect(weaken(buffs, 0, 2000)).toBeUndefined();
        expect(weaken(buffs, 1, 2000)).toBeUndefined();
    });
});

describe('BuffTracker expose (Provoke)', () => {
    const SEC_MS = 1000;
    const swing = (side, index) => ({ type: 'attack', side, index, abilityHrid: '', auto: true });
    const miss = (side, index) => ({ type: 'damage', side, index, amount: 0, miss: true });
    const exposed = (buffs, side, index, now) =>
        buffs
            .getUnit(side, index, now)
            .find((buff) => buff.kind === 'debuff' && buff.abilityHrid === '/abilities/provoke');

    test('a monster that attacks the Provoke caster is exposed for 6s, with the Provoke icon', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/provoke')], 0, roster());
        buffs.record([swing('m', 1), hit('p', 0)], 10 * SEC_MS, roster());

        expect(exposed(buffs, 'm', 1, 12 * SEC_MS)).toMatchObject({ remainingMs: 4000, durationMs: 6000 });
        expect(exposed(buffs, 'm', 0, 12 * SEC_MS)).toBeUndefined();
        expect(exposed(buffs, 'm', 1, 16 * SEC_MS)).toBeUndefined();
    });

    test('a miss counts, and each attack refreshes the timer', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/provoke')], 0, roster());
        buffs.record([swing('m', 0), miss('p', 0)], 1 * SEC_MS, roster());
        buffs.record([swing('m', 0), hit('p', 0)], 5 * SEC_MS, roster());

        expect(exposed(buffs, 'm', 0, 10 * SEC_MS).remainingMs).toBe(1000);
    });

    test('attacking someone else, or the caster after Provoke ends, exposes nothing', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/provoke')], 0, roster());
        buffs.record([swing('m', 0), hit('p', 1)], 1 * SEC_MS, roster());
        buffs.record([swing('m', 1), hit('p', 0)], 66 * SEC_MS, roster());

        expect(exposed(buffs, 'm', 0, 2 * SEC_MS)).toBeUndefined();
        expect(exposed(buffs, 'm', 1, 67 * SEC_MS)).toBeUndefined();
    });

    test('the caster dying ends it', () => {
        const buffs = tracker();
        buffs.record([cast('p', 0, '/abilities/provoke')], 0, roster());
        buffs.record([{ type: 'death', side: 'p', index: 0 }], 1 * SEC_MS, roster());
        buffs.record([swing('m', 0), hit('p', 0)], 2 * SEC_MS, roster());

        expect(exposed(buffs, 'm', 0, 3 * SEC_MS)).toBeUndefined();
    });

    test('a monster casting Provoke exposes the player that attacks it', () => {
        const buffs = tracker();
        buffs.record([cast('m', 0, '/abilities/provoke')], 0, roster());
        buffs.record([swing('p', 1), hit('m', 0)], 1 * SEC_MS, roster());

        expect(exposed(buffs, 'p', 1, 2 * SEC_MS)).toBeDefined();
    });
});
