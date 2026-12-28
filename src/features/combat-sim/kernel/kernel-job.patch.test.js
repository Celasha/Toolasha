import { describe, expect, test } from 'vitest';
import { toSimTalismans } from '../../../utils/talismans.js';
import { fingerprintValue } from './kernel-fingerprint.js';
import { buildKernelJob, kernelRulesFor } from './kernel-job.js';
import { KERNEL_SKIP } from './kernel-skip.js';
import { makeCatalog, makeGameData, makePlayerDTO } from './kernel-test-fixtures.js';

const ZONE = '/actions/combat/fly';
const HOUR_NS = 3600e9;
const BELT = '/equipment_types/belt';

/**
 * The game after a patch: a new combat style, a rebalanced sword, a belt and the talisman tables.
 * @returns {Object}
 */
function makePatchedGameData() {
    const gameData = makeGameData();
    gameData.combatStyleDetailMap = {
        ...gameData.combatStyleDetailMap,
        '/combat_styles/dragonbreath': { hrid: '/combat_styles/dragonbreath', name: 'Dragonbreath' },
    };
    const sword = structuredClone(gameData.itemDetailMap['/items/cheese_sword']);
    sword.equipmentDetail.combatStats.slashDamage = (sword.equipmentDetail.combatStats.slashDamage || 0) + 1;
    gameData.itemDetailMap = {
        ...gameData.itemDetailMap,
        '/items/cheese_sword': sword,
        '/items/dragon_belt': {
            hrid: '/items/dragon_belt',
            equipmentDetail: { type: BELT, combatStats: { talismanSlots: 2, talismanPower: 0.15 } },
        },
    };
    gameData.talismanInfo = { maxGrade: 6, maxModifierCount: 4 };
    gameData.talismanModifierDetailMap = {
        '/talisman_modifiers/smite': { hrid: '/talisman_modifiers/smite' },
        '/talisman_modifiers/armor': { hrid: '/talisman_modifiers/armor' },
    };
    return gameData;
}

/**
 * The catalog of a kernel that embeds `before` and has `after` behind its patch switch.
 * @param {Object} before
 * @param {Object} after
 * @returns {Object}
 */
function makeTwoGameCatalog(before, after) {
    const catalog = makeCatalog(before);
    const patched = makeCatalog(after);
    const patch = { fingerprintVersion: catalog.fingerprintVersion };
    for (const section of ['items', 'abilities', 'monsters', 'zones', 'tables']) {
        patch[section] = {};
        for (const [hrid, hex] of Object.entries(patched[section])) {
            if (catalog[section][hrid] !== hex) patch[section][hrid] = hex;
        }
    }
    patch.tables.talismanInfo = fingerprintValue(after.talismanInfo);
    patch.tables.talismanModifierDetailMap = fingerprintValue(after.talismanModifierDetailMap);
    return { ...catalog, patch };
}

function talisman(slotIndex, ...lines) {
    return { slotIndex, modifiers: lines.map(([name, grade]) => ({ hrid: `/talisman_modifiers/${name}`, grade })) };
}

function setup(overrides = {}) {
    const gameData = overrides.gameData || makePatchedGameData();
    const dto = makePlayerDTO();
    dto.equipment[BELT] = { hrid: '/items/dragon_belt', enhancementLevel: 3 };
    dto.talismans = [talisman(1, ['smite', 6], ['armor', 2]), talisman(2, ['armor', 4]), talisman(3, ['smite', 1])];
    return {
        catalog: makeTwoGameCatalog(makeGameData(), makePatchedGameData()),
        gameData,
        playerDTOs: [dto],
        extraBuffsByPlayer: {},
        zoneHrid: ZONE,
        difficultyTier: 0,
        simulationTimeLimit: HOUR_NS,
        seed: 7,
        now: 1700000000000,
        ...overrides,
    };
}

function skipOf(params) {
    try {
        buildKernelJob(params);
    } catch (error) {
        return error;
    }
    return null;
}

describe('kernel job - which game the data is', () => {
    test('the game before the patch runs on the main catalog, with no switch', () => {
        const params = setup({ gameData: makeGameData(), playerDTOs: [makePlayerDTO()] });
        expect(kernelRulesFor(params.catalog, params.gameData)).toEqual({
            catalog: params.catalog,
            development: false,
        });
        const job = buildKernelJob(params);
        expect(job.development).toBeUndefined();
        expect(job.players[0].loadout.talismans).toBeUndefined();
    });

    test('a patched game runs on the patch side, and the job says so', () => {
        const params = setup();
        const rules = kernelRulesFor(params.catalog, params.gameData);
        expect(rules.development).toBe(true);
        expect(rules.catalog.items['/items/cheese_sword']).toBe(params.catalog.patch.items['/items/cheese_sword']);
        const job = buildKernelJob(params);
        expect(job.development).toBe(true);
        // The rebalanced sword is the patch's sword, so the run stays on the kernel
        expect(job.players[0].loadout.equipment).toContainEqual({
            itemHrid: '/items/cheese_sword',
            enhancementLevel: 2,
        });
    });

    test('a kernel with no patch side keeps a patched game on the built-in simulator', () => {
        const params = setup();
        const { patch: _patch, ...oldCatalog } = params.catalog;
        const skip = skipOf({ ...params, catalog: oldCatalog });
        expect(skip.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(skip.detail).toContain('combatStyleDetailMap');
    });

    test('so does a game that is neither of the two', () => {
        const gameData = makePatchedGameData();
        gameData.combatStyleDetailMap = { ...gameData.combatStyleDetailMap, '/combat_styles/newer': {} };
        const params = setup({ gameData });
        expect(kernelRulesFor(params.catalog, gameData)).toBeNull();
        const skip = skipOf(params);
        expect(skip.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(skip.detail).toBe('combatStyleDetailMap');
    });

    test('an entry changed again after the patch is still caught', () => {
        const gameData = makePatchedGameData();
        const sword = structuredClone(gameData.itemDetailMap['/items/cheese_sword']);
        sword.equipmentDetail.combatStats.slashDamage += 5;
        gameData.itemDetailMap = { ...gameData.itemDetailMap, '/items/cheese_sword': sword };
        const skip = skipOf(setup({ gameData }));
        expect(skip.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(skip.detail).toBe('/items/cheese_sword');
    });
});

describe('kernel job - belt and talismans', () => {
    test('the belt goes in with the equipment and holds as many talismans as it has slots, in slot order', () => {
        const params = setup();
        const player = params.playerDTOs[0];
        player.talismans = toSimTalismans([...player.talismans].reverse(), { wornOnly: true });
        const { loadout } = buildKernelJob(params).players[0];
        expect(loadout.equipment).toContainEqual({ itemHrid: '/items/dragon_belt', enhancementLevel: 3 });
        expect(loadout.talismans).toEqual([
            {
                modifiers: [
                    { hrid: '/talisman_modifiers/smite', grade: 6 },
                    { hrid: '/talisman_modifiers/armor', grade: 2 },
                ],
            },
            { modifiers: [{ hrid: '/talisman_modifiers/armor', grade: 4 }] },
        ]);
    });

    test('talismans without a belt are not sent', () => {
        const params = setup();
        delete params.playerDTOs[0].equipment[BELT];
        expect(buildKernelJob(params).players[0].loadout.talismans).toBeUndefined();
    });

    test('a talisman line the game data does not have keeps the run on the built-in simulator', () => {
        const params = setup();
        params.playerDTOs[0].talismans = [talisman(1, ['echo', 3])];
        const skip = skipOf(params);
        expect(skip.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(skip.detail).toBe('/talisman_modifiers/echo');
    });

    test('so do talisman tables that are not the ones the kernel was built with', () => {
        const gameData = makePatchedGameData();
        gameData.talismanInfo = { maxGrade: 7, maxModifierCount: 4 };
        const skip = skipOf(setup({ gameData }));
        expect(skip.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(skip.detail).toBe('talismanInfo');
        // With nobody wearing a talisman those tables are not looked at
        const bare = setup({ gameData });
        bare.playerDTOs[0].talismans = [];
        expect(buildKernelJob(bare).development).toBe(true);
    });
});
