import { describe, expect, test } from 'vitest';
import * as constants from './combat-constants.js';

describe('combat constants', () => {
    test('each entry key has a chest key', () => {
        for (const chest of Object.keys(constants.DUNGEON_ENTRY_KEYS))
            expect(constants.DUNGEON_CHEST_KEYS[chest]).toBeTruthy();
    });

    test.each(['chimerical', 'sinister', 'enchanted', 'pirate', 'constellation'])(
        '%s regular and refinement chests share a chest key, only regular needs entry',
        (name) => {
            const prefix = '/items/' + name;
            expect(constants.DUNGEON_ENTRY_KEYS[prefix + '_chest']).toBe(prefix + '_entry_key');
            expect(constants.DUNGEON_ENTRY_KEYS[prefix + '_refinement_chest']).toBeUndefined();
            expect(constants.DUNGEON_CHEST_KEYS[prefix + '_chest']).toBe(prefix + '_chest_key');
            expect(constants.DUNGEON_CHEST_KEYS[prefix + '_refinement_chest']).toBe(prefix + '_chest_key');
        }
    );

    test('finds the combat guild buff for a shrine, and null when there is none', () => {
        const buffs = {
            '/guild_buffs/force_other': { shrineHrid: '/guild_shrines/force', isCombat: false },
            '/guild_buffs/force_combat': { shrineHrid: '/guild_shrines/force', isCombat: true },
        };

        expect(constants.getCombatGuildBuffHridForShrine('/guild_shrines/force', buffs)).toBe(
            '/guild_buffs/force_combat'
        );
        expect(constants.getCombatGuildBuffHridForShrine('/guild_shrines/tempo', buffs)).toBeNull();
        expect(constants.getCombatGuildBuffHridForShrine('/guild_shrines/force', null)).toBeNull();
    });

    test('the simulator adapter still re-exports the same tables for its own files', async () => {
        const adapter = await import('../features/combat-sim/combat-sim-adapter.js');

        expect(adapter.DUNGEON_ENTRY_KEYS).toBe(constants.DUNGEON_ENTRY_KEYS);
        expect(adapter.DUNGEON_CHEST_KEYS).toBe(constants.DUNGEON_CHEST_KEYS);
        expect(adapter.COMBAT_SHRINE_HRIDS).toBe(constants.COMBAT_SHRINE_HRIDS);
        expect(adapter.getCombatGuildBuffHridForShrine).toBe(constants.getCombatGuildBuffHridForShrine);
    });
});
