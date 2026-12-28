import { describe, expect, test, vi } from 'vitest';
import { buildKernelJob } from './kernel-job.js';
import { KERNEL_SKIP } from './kernel-skip.js';
import { makeCatalog, makeGameData, makePlayerDTO } from './kernel-test-fixtures.js';

const ZONE = '/actions/combat/fly';
const HOUR_NS = 3600e9;

function setup(overrides = {}) {
    const gameData = makeGameData();
    return {
        catalog: makeCatalog(gameData),
        gameData,
        playerDTOs: [makePlayerDTO()],
        extraBuffsByPlayer: {
            player1: [{ uniqueHrid: '/buff_uniques/moo_pass', typeHrid: '/buff_types/wisdom', flatBoost: 0.05 }],
        },
        zoneHrid: ZONE,
        difficultyTier: 2,
        simulationTimeLimit: 10 * HOUR_NS,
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

describe('kernel job - zone runs', () => {
    test('carries the zone, the duration and each player as the kernel reads them', () => {
        const job = buildKernelJob(setup());

        expect(job.zone).toBe(ZONE);
        expect(job.difficultyTier).toBe(2);
        expect(job.hours).toBe(10);
        expect(job.seed).toBe(7);
        expect(job.epochAnchorMs).toBe(1700000000000);
        expect(job.zoneData).toBeUndefined();
        expect(job.labyrinth).toBeUndefined();

        const [{ record, loadout }] = job.players;
        expect(record.name).toBe('player1');
        expect(record.levels).toEqual({
            stamina: 50,
            intelligence: 40,
            attack: 60,
            melee: 70,
            defense: 55,
            ranged: 1,
            magic: 1,
        });
        expect(record.rooms).toEqual({ '/house_rooms/dojo': 3 });
        expect(record.debuffOnLevelGap).toBe(0);
        expect(record.taskMonsterHrids).toEqual(['/monsters/rat']);
        expect(loadout.equipment).toEqual([{ itemHrid: '/items/cheese_sword', enhancementLevel: 2 }]);
        expect(loadout.abilities).toEqual([{ hrid: '/abilities/poke', level: 12 }]);
        expect(loadout.food).toEqual({ '/action_types/combat': [{ itemHrid: '/items/donut' }] });
        expect(loadout.drinks).toEqual({ '/action_types/combat': [{ itemHrid: '/items/attack_coffee' }] });
    });

    test('a trigger list replaces the defaults, and no list leaves them alone', () => {
        const { abilityTriggers } = buildKernelJob(setup()).players[0].loadout;

        expect(abilityTriggers['/abilities/poke']).toEqual([]);
        expect(abilityTriggers['/items/attack_coffee']).toEqual([
            {
                dependencyHrid: '/combat_trigger_dependencies/self',
                conditionHrid: '/combat_trigger_conditions/attack_coffee',
                comparatorHrid: '/combat_trigger_comparators/is_inactive',
                value: 0,
            },
        ]);
        expect('/items/donut' in abilityTriggers).toBe(false);
    });

    test('shrines, finished achievement tiers, extra buffs and personal buffs all go in as lasting buffs', () => {
        const { combatBuffs } = buildKernelJob(setup()).players[0].record;
        const byUnique = Object.fromEntries(combatBuffs.map((buff) => [buff.uniqueHrid, buff]));

        // Level 5 shrine: base + 4 level steps. Its skilling half is left out.
        expect(byUnique['/buff_uniques/tempo_attack_speed'].flatBoost).toBeCloseTo(0.04, 12);
        expect(byUnique['/buff_uniques/tempo_skilling']).toBeUndefined();
        // Novice is complete (2 of 2), Veteran is not (0 of 1)
        expect(byUnique['/buff_uniques/novice'].flatBoost).toBe(0.02);
        expect(byUnique['/buff_uniques/veteran']).toBeUndefined();
        expect(byUnique['/buff_uniques/moo_pass'].flatBoost).toBe(0.05);
        expect(byUnique['/buff_uniques/personal_wisdom'].flatBoost).toBe(0.2);
        expect(combatBuffs.every((buff) => buff.duration === 0)).toBe(true);
    });

    test("the debuff for a level gap is Toolasha's own figure", () => {
        const params = setup({ playerDTOs: [makePlayerDTO({ debuffOnLevelGap: -0.27 })] });
        expect(buildKernelJob(params).players[0].record.debuffOnLevelGap).toBe(-0.27);
    });

    test('a zone cut down by the caller is handed over whole', () => {
        const params = setup();
        const action = params.gameData.actionDetailMap[ZONE];
        const info = action.combatZoneInfo;
        const cut = {
            ...action,
            combatZoneInfo: {
                ...info,
                fightInfo: {
                    ...info.fightInfo,
                    randomSpawnInfo: {
                        ...info.fightInfo.randomSpawnInfo,
                        spawns: [info.fightInfo.randomSpawnInfo.spawns[1]],
                    },
                    bossSpawns: [],
                },
            },
        };
        const expected = structuredClone(cut.combatZoneInfo);
        params.gameData = { ...params.gameData, actionDetailMap: { [ZONE]: cut } };

        const job = buildKernelJob(params);

        expect(job.zone).toBe(ZONE);
        expect(job.zoneData.hrid).toBe(ZONE);
        expect(job.zoneData.combatZoneInfo).toEqual(expected);
        expect(job.zoneData.buffs).toEqual([]);
    });
});

describe('kernel job - game data the kernel does not know', () => {
    test('a rebalanced item keeps the run on the built-in simulator and is named', () => {
        const params = setup();
        params.gameData.itemDetailMap['/items/cheese_sword'].equipmentDetail.combatStats.slashDamage = 0.2;

        const error = skipOf(params);

        expect(error.reason).toBe(KERNEL_SKIP.GAME_DATA);
        expect(error.detail).toBe('/items/cheese_sword');
    });

    test('so do a new monster in the zone, a changed monster ability, and a changed table', () => {
        const newMonster = setup();
        newMonster.gameData.actionDetailMap[ZONE].combatZoneInfo.fightInfo.bossSpawns = [
            { combatMonsterHrid: '/monsters/new_boss', difficultyTier: 0, rate: 1, strength: 1 },
        ];
        newMonster.gameData.combatMonsterDetailMap['/monsters/new_boss'] = { hrid: '/monsters/new_boss' };
        expect(skipOf(newMonster).detail).toBe('/monsters/new_boss');

        const ability = setup();
        ability.gameData.abilityDetailMap['/abilities/bite'].cooldownDuration = 5e9;
        expect(skipOf(ability).detail).toBe('/abilities/bite');

        const table = setup();
        table.gameData.enhancementLevelTotalBonusMultiplierTable = [0, 1, 2.2];
        expect(skipOf(table).detail).toBe('enhancementLevelTotalBonusMultiplierTable');
    });

    test('game data nobody in this run uses is not looked at', () => {
        const params = setup();
        params.gameData.itemDetailMap['/items/brand_new'] = { equipmentDetail: { combatStats: { armor: 9 } } };
        params.gameData.combatMonsterDetailMap['/monsters/cyclops'].experience = 99;
        expect(skipOf(params)).toBeNull();
    });

    test('a long list is cut to three names and a count', () => {
        const params = setup();
        params.catalog = { ...params.catalog, items: {}, abilities: {} };
        const error = skipOf(params);
        expect(error.detail).toBe('/items/cheese_sword, /abilities/poke, /items/donut, +2');
    });
});

describe('kernel job - Labyrinth runs', () => {
    const labyrinth = { monsterHrid: '/monsters/cyclops', roomLevel: 120, crates: ['/items/basic_coffee_crate'] };

    test('a room is the monster, its level and the crate buffs; food and drinks stay out', () => {
        const job = buildKernelJob(setup({ labyrinth }));

        expect(job.zone).toBeUndefined();
        expect(job.labyrinth.monsterHrid).toBe('/monsters/cyclops');
        expect(job.labyrinth.roomLevel).toBe(120);
        expect(job.labyrinth.buffs).toHaveLength(1);
        expect(job.labyrinth.buffs[0].ratioBoost).toBe(0.1);
        expect('maxAttempts' in job.labyrinth).toBe(false);
        expect(job.players[0].loadout.food['/action_types/combat']).toEqual([]);
        expect(job.players[0].loadout.drinks['/action_types/combat']).toEqual([]);
        expect('/items/attack_coffee' in job.players[0].loadout.abilityTriggers).toBe(false);
    });

    test('an attempt count is passed on, and a changed room monster is caught', () => {
        expect(buildKernelJob(setup({ labyrinth: { ...labyrinth, maxAttempts: 40 } })).labyrinth.maxAttempts).toBe(40);

        const params = setup({ labyrinth });
        params.gameData.combatMonsterDetailMap['/monsters/cyclops'].combatDetails.maxHitpoints = 901;
        expect(skipOf(params).detail).toBe('/monsters/cyclops');
    });
});

describe('kernel job - runs it cannot take', () => {
    test('names the reason', () => {
        expect(skipOf(setup({ playerDTOs: [] })).reason).toBe(KERNEL_SKIP.SETUP);
        expect(skipOf(setup({ simulationTimeLimit: 0 })).reason).toBe(KERNEL_SKIP.SETUP);
        expect(skipOf(setup({ zoneHrid: '/actions/combat/nowhere' })).reason).toBe(KERNEL_SKIP.SETUP);

        const params = setup();
        params.catalog = { ...params.catalog, fingerprintVersion: 2 };
        expect(skipOf(params).reason).toBe(KERNEL_SKIP.UNAVAILABLE);
    });

    test('missing seeds span the nonzero uint32 range and explicit seeds take precedence', () => {
        const random = vi
            .spyOn(Math, 'random')
            .mockReturnValueOnce(0)
            .mockReturnValueOnce(1 - Number.EPSILON);
        try {
            expect(buildKernelJob(setup({ seed: undefined })).seed).toBe(1);
            expect(buildKernelJob(setup({ seed: undefined })).seed).toBe(0xffffffff);
            expect(buildKernelJob(setup({ seed: 42 })).seed).toBe(42);
            expect(random).toHaveBeenCalledTimes(2);
        } finally {
            random.mockRestore();
        }
    });
});
