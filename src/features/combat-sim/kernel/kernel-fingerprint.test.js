import { describe, expect, test } from 'vitest';
import {
    fingerprintAbility,
    fingerprintHouseRoom,
    fingerprintItem,
    fingerprintMonster,
    fingerprintValue,
    fingerprintZone,
    FINGERPRINT_VERSION,
} from './kernel-fingerprint.js';

describe('kernel fingerprint', () => {
    test('matches the vectors the kernel pins on its own side', () => {
        expect(FINGERPRINT_VERSION).toBe(1);
        expect(fingerprintValue(null)).toBe('eb0c34312721c28b');
        expect(fingerprintValue(1.5)).toBe('0632c5234d08ab71');
        expect(fingerprintValue({ b: [1, 'é'], a: true })).toBe('d614a46d94f738e7');
    });

    test('key order, number spelling and absent keys do not matter; list order does', () => {
        const one = { a: 1, b: { x: 2.5, y: [true, null] } };
        const two = { b: { y: [true, undefined], x: 2.5, gone: undefined }, a: 1.0 };
        expect(fingerprintValue(one)).toBe(fingerprintValue(two));
        expect(fingerprintValue([1, 2])).not.toBe(fingerprintValue([2, 1]));
        expect(fingerprintValue(-0)).toBe(fingerprintValue(0));
        expect(() => fingerprintValue(() => {})).toThrow(TypeError);
    });

    test('an item is fingerprinted over what the kernel reads, nothing else', () => {
        const item = {
            hrid: '/items/x',
            name: 'X',
            sellPrice: 5,
            equipmentDetail: {
                type: '/equipment_types/head',
                levelRequirements: [{ skillHrid: '/skills/defense', level: 10 }],
                combatStats: { armor: 3 },
                combatEnhancementBonuses: { armor: 0.1 },
            },
        };
        const renamed = structuredClone(item);
        renamed.name = 'Y';
        renamed.sellPrice = 9;
        renamed.equipmentDetail.levelRequirements = [];
        expect(fingerprintItem(renamed)).toBe(fingerprintItem(item));

        const rebalanced = structuredClone(item);
        rebalanced.equipmentDetail.combatStats.armor = 4;
        expect(fingerprintItem(rebalanced)).not.toBe(fingerprintItem(item));

        expect(fingerprintItem({ hrid: '/items/coin', name: 'Coin' })).toBeNull();
    });

    test('a zone with no buffs and one with an empty list are the same zone', () => {
        const bare = { maxDifficulty: 5, maxPartySize: 1, combatZoneInfo: { isDungeon: false } };
        expect(fingerprintZone({ ...bare, buffs: [] })).toBe(fingerprintZone(bare));
        expect(fingerprintZone({ ...bare, buffs: null })).toBe(fingerprintZone(bare));
        expect(fingerprintZone({ ...bare, maxPartySize: 3 })).not.toBe(fingerprintZone(bare));
    });

    test('abilities, monsters and house rooms follow their combat fields', () => {
        const ability = { hrid: '/abilities/a', name: 'A', manaCost: 10, cooldownDuration: 5 };
        expect(fingerprintAbility({ ...ability, name: 'B' })).toBe(fingerprintAbility(ability));
        expect(fingerprintAbility({ ...ability, manaCost: 11 })).not.toBe(fingerprintAbility(ability));

        const monster = { hrid: '/monsters/m', name: 'M', experience: 10, enrageTime: 1, combatDetails: { hp: 1 } };
        expect(fingerprintMonster({ ...monster, name: 'N', sortIndex: 4 })).toBe(fingerprintMonster(monster));
        expect(fingerprintMonster({ ...monster, experience: 11 })).not.toBe(fingerprintMonster(monster));

        const room = { hrid: '/house_rooms/r', name: 'R', actionBuffs: [], globalBuffs: [{ flatBoost: 1 }] };
        expect(fingerprintHouseRoom({ ...room, upgradeCostsMap: {} })).toBe(fingerprintHouseRoom(room));
        expect(fingerprintHouseRoom({ ...room, globalBuffs: [] })).not.toBe(fingerprintHouseRoom(room));
    });
});
