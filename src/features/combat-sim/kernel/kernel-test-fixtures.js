/**
 * Small game data and a matching kernel catalog for the kernel tests.
 */
import {
    fingerprintAbility,
    fingerprintHouseRoom,
    fingerprintItem,
    fingerprintMonster,
    fingerprintValue,
    fingerprintZone,
    FINGERPRINT_VERSION,
} from './kernel-fingerprint.js';

/**
 * @returns {Object} Game data in the shape of buildGameDataPayload()
 */
export function makeGameData() {
    return {
        itemDetailMap: {
            '/items/cheese_sword': {
                hrid: '/items/cheese_sword',
                name: 'Cheese Sword',
                equipmentDetail: {
                    type: '/equipment_types/main_hand',
                    combatStats: { slashDamage: 0.18 },
                    combatEnhancementBonuses: { slashDamage: 0.01 },
                    levelRequirements: [{ skillHrid: '/skills/melee', level: 1 }],
                },
            },
            '/items/donut': {
                hrid: '/items/donut',
                name: 'Donut',
                consumableDetail: {
                    cooldownDuration: 60e9,
                    hitpointRestore: 40,
                    buffs: null,
                    defaultCombatTriggers: [],
                },
            },
            '/items/attack_coffee': {
                hrid: '/items/attack_coffee',
                name: 'Attack Coffee',
                consumableDetail: { cooldownDuration: 300e9, hitpointRestore: 0, buffs: [], defaultCombatTriggers: [] },
            },
        },
        abilityDetailMap: {
            '/abilities/poke': { hrid: '/abilities/poke', manaCost: 10, cooldownDuration: 20e9, abilityEffects: [] },
            '/abilities/bite': { hrid: '/abilities/bite', manaCost: 0, cooldownDuration: 10e9, abilityEffects: [] },
        },
        combatMonsterDetailMap: {
            '/monsters/fly': {
                hrid: '/monsters/fly',
                combatDetails: { maxHitpoints: 100 },
                abilities: [{ abilityHrid: '/abilities/bite', level: 1 }],
                enrageTime: 180e9,
                experience: 10,
            },
            '/monsters/rat': {
                hrid: '/monsters/rat',
                combatDetails: { maxHitpoints: 200 },
                abilities: null,
                enrageTime: 180e9,
                experience: 20,
            },
            '/monsters/cyclops': {
                hrid: '/monsters/cyclops',
                isLabyrinthMonster: true,
                combatDetails: { maxHitpoints: 900 },
                abilities: null,
                enrageTime: 180e9,
                experience: 0,
            },
        },
        actionDetailMap: {
            '/actions/combat/fly': {
                hrid: '/actions/combat/fly',
                name: 'Fly',
                type: '/action_types/combat',
                category: '/action_categories/combat/smelly_planet',
                maxDifficulty: 5,
                maxPartySize: 1,
                buffs: null,
                combatZoneInfo: {
                    isDungeon: false,
                    fightInfo: {
                        randomSpawnInfo: {
                            maxSpawnCount: 2,
                            maxTotalStrength: 2,
                            spawns: [
                                { combatMonsterHrid: '/monsters/fly', difficultyTier: 0, rate: 1, strength: 1 },
                                { combatMonsterHrid: '/monsters/rat', difficultyTier: 0, rate: 1, strength: 1 },
                            ],
                        },
                        bossSpawns: null,
                        battlesPerBoss: 0,
                    },
                    dungeonInfo: { maxWaves: 0, randomSpawnInfoMap: null, fixedSpawnsMap: null },
                },
            },
        },
        houseRoomDetailMap: {
            '/house_rooms/dojo': {
                hrid: '/house_rooms/dojo',
                usableInActionTypeMap: { '/action_types/combat': true },
                actionBuffs: [],
                globalBuffs: [],
            },
        },
        combatStyleDetailMap: { '/combat_styles/slash': { hrid: '/combat_styles/slash' } },
        combatTriggerDependencyDetailMap: { '/combat_trigger_dependencies/self': { hrid: 'self' } },
        enhancementLevelTotalBonusMultiplierTable: [0, 1, 2.1],
        abilitySlotsLevelRequirementList: [0, 1, 1, 20, 50, 90],
        guildBuffDetailMap: {
            '/guild_buffs/tempo_combat': {
                shrineHrid: '/guild_shrines/tempo',
                isCombat: true,
                buffs: [
                    {
                        uniqueHrid: '/buff_uniques/tempo_attack_speed',
                        typeHrid: '/buff_types/attack_speed',
                        ratioBoost: 0,
                        ratioBoostLevelBonus: 0,
                        flatBoost: 0.02,
                        flatBoostLevelBonus: 0.005,
                    },
                ],
            },
            '/guild_buffs/tempo_skilling': {
                shrineHrid: '/guild_shrines/tempo',
                isCombat: false,
                buffs: [
                    { uniqueHrid: '/buff_uniques/tempo_skilling', typeHrid: '/buff_types/action_speed', flatBoost: 1 },
                ],
            },
        },
        achievementDetailMap: {
            '/achievements/a': { hrid: '/achievements/a', tierHrid: '/achievement_tiers/novice' },
            '/achievements/b': { hrid: '/achievements/b', tierHrid: '/achievement_tiers/novice' },
            '/achievements/c': { hrid: '/achievements/c', tierHrid: '/achievement_tiers/veteran' },
        },
        achievementTierDetailMap: {
            '/achievement_tiers/novice': {
                usableInActionTypeMap: { '/action_types/combat': true },
                buff: { uniqueHrid: '/buff_uniques/novice', typeHrid: '/buff_types/wisdom', flatBoost: 0.02 },
            },
            '/achievement_tiers/veteran': {
                usableInActionTypeMap: { '/action_types/combat': true },
                buff: { uniqueHrid: '/buff_uniques/veteran', typeHrid: '/buff_types/rare_find', flatBoost: 0.02 },
            },
        },
        labyrinthCrateDetailMap: {
            '/items/basic_coffee_crate': [
                {
                    uniqueHrid: '/buff_uniques/crate_power',
                    typeHrid: '/buff_types/damage',
                    ratioBoost: 0.1,
                    flatBoost: 0,
                },
            ],
        },
    };
}

/**
 * The catalog a kernel built with exactly `gameData` would publish.
 * @param {Object} gameData
 * @returns {Object}
 */
export function makeCatalog(gameData) {
    const section = (map, print) => {
        const out = {};
        for (const [hrid, entry] of Object.entries(map || {})) {
            const hex = print(entry);
            if (hex !== null) out[hrid] = hex;
        }
        return out;
    };
    const tables = {};
    for (const name of [
        'abilitySlotsLevelRequirementList',
        'combatStyleDetailMap',
        'combatTriggerDependencyDetailMap',
        'enhancementLevelTotalBonusMultiplierTable',
    ]) {
        tables[name] = fingerprintValue(gameData[name]);
    }
    return {
        fingerprintVersion: FINGERPRINT_VERSION,
        items: section(gameData.itemDetailMap, fingerprintItem),
        abilities: section(gameData.abilityDetailMap, fingerprintAbility),
        monsters: section(gameData.combatMonsterDetailMap, fingerprintMonster),
        zones: section(gameData.actionDetailMap, fingerprintZone),
        houseRooms: section(gameData.houseRoomDetailMap, fingerprintHouseRoom),
        tables,
        labyrinthMonsters: ['/monsters/cyclops'],
    };
}

/**
 * @param {Object} [overrides]
 * @returns {Object} A player DTO in the shape of buildPlayerDTO()
 */
export function makePlayerDTO(overrides = {}) {
    return {
        hrid: 'player1',
        staminaLevel: 50,
        intelligenceLevel: 40,
        attackLevel: 60,
        meleeLevel: 70,
        defenseLevel: 55,
        rangedLevel: 1,
        magicLevel: 1,
        debuffOnLevelGap: 0,
        equipment: {
            '/equipment_types/main_hand': { hrid: '/items/cheese_sword', enhancementLevel: 2 },
            '/equipment_types/head': null,
        },
        food: [{ hrid: '/items/donut', triggers: null }, null, null],
        drinks: [
            {
                hrid: '/items/attack_coffee',
                triggers: [
                    {
                        dependencyHrid: '/combat_trigger_dependencies/self',
                        conditionHrid: '/combat_trigger_conditions/attack_coffee',
                        comparatorHrid: '/combat_trigger_comparators/is_inactive',
                        value: 0,
                    },
                ],
            },
            null,
            null,
        ],
        abilities: [null, { hrid: '/abilities/poke', level: 12, triggers: [], experience: 0 }, null, null, null],
        houseRooms: { '/house_rooms/dojo': 3, '/house_rooms/observatory': 0 },
        shrineLevels: { '/guild_shrines/tempo': 5 },
        hasMooPass: true,
        characterAchievements: [
            { achievementHrid: '/achievements/a', isCompleted: true },
            { achievementHrid: '/achievements/b', isCompleted: true },
            { achievementHrid: '/achievements/c', isCompleted: false },
        ],
        personalCombatBuffs: {
            buffs: [
                {
                    buff: {
                        uniqueHrid: '/buff_uniques/personal_wisdom',
                        typeHrid: '/buff_types/wisdom',
                        flatBoost: 0.2,
                    },
                    remainingDurationNs: 600e9,
                },
            ],
        },
        taskEligibleMonsterHrids: ['/monsters/rat'],
        ...overrides,
    };
}
