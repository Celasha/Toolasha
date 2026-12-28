import { describe, expect, test, vi } from 'vitest';
import Player from './player.js';
import { setGameData } from './game-data.js';

function baseDTO(overrides = {}) {
    return {
        staminaLevel: 100,
        intelligenceLevel: 100,
        attackLevel: 1,
        meleeLevel: 1,
        defenseLevel: 1,
        rangedLevel: 1,
        magicLevel: 1,
        hrid: 'player1',
        debuffOnLevelGap: 0,
        equipment: {},
        food: [],
        drinks: [],
        abilities: [],
        houseRooms: {},
        shrineLevels: {},
        ...overrides,
    };
}

function setSpiritShrineGameData() {
    setGameData({
        houseRoomDetailMap: {},
        guildBuffDetailMap: {
            '/guild_buffs/spirit_combat': {
                shrineHrid: '/guild_shrines/spirit',
                isCombat: true,
                buffs: [
                    {
                        uniqueHrid: '/buff_uniques/max_hitpoints_guild_buff',
                        typeHrid: '/buff_types/max_hitpoints',
                        ratioBoost: 0.01,
                        ratioBoostLevelBonus: 0.01,
                        flatBoost: 0,
                        flatBoostLevelBonus: 0,
                    },
                    {
                        uniqueHrid: '/buff_uniques/max_manapoints_guild_buff',
                        typeHrid: '/buff_types/max_manapoints',
                        ratioBoost: 0.01,
                        ratioBoostLevelBonus: 0.01,
                        flatBoost: 0,
                        flatBoostLevelBonus: 0,
                    },
                ],
            },
        },
    });
}

describe('Player combat stat recalculation', () => {
    test('enumerates each input once, preserving stacked boosts and changes between updates', () => {
        const player = new Player();
        const gearKeys = vi.fn(Reflect.ownKeys);
        const buffKeys = vi.fn(Reflect.ownKeys);
        player.equipment = new Proxy(
            { head: { getCombatStat: (stat) => (stat === 'armor' ? 10 : 0) } },
            { ownKeys: gearKeys }
        );
        player.combatBuffs = new Proxy(
            {
                first: { typeHrid: '/buff_types/armor', flatBoost: 5, ratioBoost: 0.5 },
                second: { typeHrid: '/buff_types/armor', flatBoost: 2, ratioBoost: 0.25 },
                third: { typeHrid: '/buff_types/wisdom', flatBoost: 0.05 },
                fourth: { typeHrid: '/buff_types/wisdom', flatBoost: 0.03 },
            },
            { ownKeys: buffKeys }
        );

        player.updateCombatDetails();
        expect(gearKeys).toHaveBeenCalledTimes(1);
        expect(buffKeys).toHaveBeenCalledTimes(1);
        expect(player.combatDetails.totalArmor).toBeCloseTo(10.2 * 1.75 + 7);
        expect(player.combatDetails.combatStats.combatExperience).toBeCloseTo(0.08);

        player.equipment.head = null;
        delete player.combatBuffs.second;
        delete player.combatBuffs.third;
        player.updateCombatDetails();
        expect(player.combatDetails.totalArmor).toBeCloseTo(0.2 * 1.5 + 5);
        expect(player.combatDetails.combatStats.combatExperience).toBeCloseTo(0.03);
    });

    test('recalculates once per reset and restores health after expiring temporary boosts', () => {
        const player = new Player();
        const update = vi.spyOn(player, 'updateCombatDetails');
        player.permanentBuffs.hp = { typeHrid: '/buff_types/max_hitpoints', flatBoost: 20 };
        player.reset();
        expect(update).toHaveBeenCalledTimes(1);
        const startingHp = player.combatDetails.currentHitpoints;

        player.combatBuffs.extra = {
            typeHrid: '/buff_types/max_hitpoints',
            uniqueHrid: 'extra',
            startTime: 0,
            duration: 10,
            flatBoost: 25,
        };
        player.reset(9);
        expect(update).toHaveBeenCalledTimes(2);
        expect(player.combatDetails.currentHitpoints).toBe(startingHp + 25);
        player.reset(10);
        expect(update).toHaveBeenCalledTimes(3);
        expect(player.combatDetails.currentHitpoints).toBe(startingHp);
    });
});

describe('Player.createFromDTO - Shrine wiring (UI-002)', () => {
    test('shrineLevels with level 0 contributes no Shrine instance', () => {
        setSpiritShrineGameData();
        const player = Player.createFromDTO(baseDTO({ shrineLevels: { '/guild_shrines/spirit': 0 } }));
        expect(player.shrines).toHaveLength(0);
    });

    test('a positive shrine level creates a Shrine instance and its buffs apply through generatePermanentBuffs', () => {
        setSpiritShrineGameData();
        const player = Player.createFromDTO(baseDTO({ shrineLevels: { '/guild_shrines/spirit': 20 } }));
        expect(player.shrines).toHaveLength(1);

        player.zoneBuffs = [];
        player.extraBuffs = [];
        player.generatePermanentBuffs();
        player.clearBuffs(); // copies permanentBuffs into combatBuffs, mirrors reset() at combat start

        expect(player.permanentBuffs['/buff_types/max_hitpoints'].ratioBoost).toBeCloseTo(0.2);
        expect(player.combatDetails.maxHitpoints).toBe(1320);
        expect(player.combatDetails.maxManapoints).toBe(1320);
    });

    test("editing one player's shrine level changes only that player - no cross-player leakage", () => {
        setSpiritShrineGameData();
        const playerA = Player.createFromDTO(
            baseDTO({ hrid: 'player1', shrineLevels: { '/guild_shrines/spirit': 20 } })
        );
        const playerB = Player.createFromDTO(
            baseDTO({ hrid: 'player2', shrineLevels: { '/guild_shrines/spirit': 0 } })
        );

        playerA.zoneBuffs = [];
        playerA.extraBuffs = [];
        playerA.generatePermanentBuffs();
        playerA.clearBuffs();
        playerB.zoneBuffs = [];
        playerB.extraBuffs = [];
        playerB.generatePermanentBuffs();
        playerB.clearBuffs();

        expect(playerA.combatDetails.maxHitpoints).toBe(1320);
        expect(playerB.combatDetails.maxHitpoints).toBe(1100);
    });
});

describe('Player.createFromDTO - Achievement Tier wiring (TLA-044)', () => {
    function setAchievementGameData() {
        setGameData({
            houseRoomDetailMap: {},
            guildBuffDetailMap: {},
            achievementDetailMap: {
                '/achievements/damage_a': { tierHrid: '/achievement_tiers/damage_tier' },
                '/achievements/gathering_a': { tierHrid: '/achievement_tiers/gathering_tier' },
            },
            achievementTierDetailMap: {
                '/achievement_tiers/damage_tier': {
                    buff: {
                        uniqueHrid: '/buff_uniques/tier_damage',
                        typeHrid: '/buff_types/damage',
                        ratioBoost: 0.02,
                        ratioBoostLevelBonus: 0,
                        flatBoost: 0,
                        flatBoostLevelBonus: 0,
                        duration: 0,
                    },
                    usableInActionTypeMap: { '/action_types/combat': true },
                },
                '/achievement_tiers/gathering_tier': {
                    buff: {
                        uniqueHrid: '/buff_uniques/tier_gathering',
                        typeHrid: '/buff_types/gathering',
                        ratioBoost: 0,
                        ratioBoostLevelBonus: 0,
                        flatBoost: 0.02,
                        flatBoostLevelBonus: 0,
                        duration: 0,
                    },
                    usableInActionTypeMap: { '/action_types/foraging': true },
                },
            },
        });
    }

    test('TLA044-13: completing a combat Damage tier increases resulting damage; a completed noncombat tier does not', () => {
        setAchievementGameData();

        const incomplete = Player.createFromDTO(baseDTO({ characterAchievements: [] }));
        incomplete.zoneBuffs = [];
        incomplete.extraBuffs = [];
        incomplete.generatePermanentBuffs();
        incomplete.clearBuffs();
        const baselineMaxDamage = incomplete.combatDetails.smashMaxDamage;

        const completeDamageOnly = Player.createFromDTO(
            baseDTO({
                characterAchievements: [{ achievementHrid: '/achievements/damage_a', isCompleted: true }],
            })
        );
        completeDamageOnly.zoneBuffs = [];
        completeDamageOnly.extraBuffs = [];
        completeDamageOnly.generatePermanentBuffs();
        completeDamageOnly.clearBuffs();

        expect(completeDamageOnly.combatDetails.smashMaxDamage).toBeCloseTo(baselineMaxDamage * 1.02);

        const completeGatheringOnly = Player.createFromDTO(
            baseDTO({
                characterAchievements: [{ achievementHrid: '/achievements/gathering_a', isCompleted: true }],
            })
        );
        completeGatheringOnly.zoneBuffs = [];
        completeGatheringOnly.extraBuffs = [];
        completeGatheringOnly.generatePermanentBuffs();
        completeGatheringOnly.clearBuffs();

        // A completed noncombat tier must change nothing about combat damage output.
        expect(completeGatheringOnly.combatDetails.smashMaxDamage).toBe(baselineMaxDamage);
    });

    test("editing one player's achievement completion changes only that player - no cross-player leakage", () => {
        setAchievementGameData();

        const playerA = Player.createFromDTO(
            baseDTO({
                hrid: 'player1',
                characterAchievements: [{ achievementHrid: '/achievements/damage_a', isCompleted: true }],
            })
        );
        const playerB = Player.createFromDTO(baseDTO({ hrid: 'player2', characterAchievements: [] }));

        playerA.zoneBuffs = [];
        playerA.extraBuffs = [];
        playerA.generatePermanentBuffs();
        playerA.clearBuffs();
        playerB.zoneBuffs = [];
        playerB.extraBuffs = [];
        playerB.generatePermanentBuffs();
        playerB.clearBuffs();

        expect(playerA.permanentBuffs['/buff_types/damage']?.ratioBoost).toBeCloseTo(0.02);
        expect(playerB.permanentBuffs['/buff_types/damage']).toBeUndefined();
    });
});

describe('Player.createFromDTO - Griffin Bulwark Refined +13 identity semantics (TLA045-03)', () => {
    test('a normalized /equipment_types/two_hand DTO key restores full Bulwark weapon identity', () => {
        setGameData({
            houseRoomDetailMap: {},
            guildBuffDetailMap: {},
            itemDetailMap: {
                '/items/griffin_bulwark_refined': {
                    equipmentDetail: {
                        type: '/equipment_types/two_hand',
                        combatStats: {
                            combatStyleHrids: ['/combat_styles/smash'],
                            damageType: '/damage_types/physical',
                            attackInterval: 3600000000,
                            defensiveDamage: 1.188,
                            primaryTraining: '/skills/defense',
                        },
                        combatEnhancementBonuses: { defensiveDamage: 0.02376 },
                    },
                },
            },
            enhancementLevelTotalBonusMultiplierTable: Array.from({ length: 21 }, (_, i) => i),
        });

        // This is the normalized TLA-045 shape parseShykaiImport() must now produce: the
        // canonical /equipment_types/two_hand key, never the raw /item_locations/two_hand
        // export key the importer used to pass straight through.
        const player = Player.createFromDTO(
            baseDTO({
                equipment: {
                    '/equipment_types/two_hand': { hrid: '/items/griffin_bulwark_refined', enhancementLevel: 13 },
                },
            })
        );
        player.zoneBuffs = [];
        player.extraBuffs = [];
        player.generatePermanentBuffs();
        player.clearBuffs();

        expect(player.combatDetails.combatStats.combatStyleHrid).toBe('/combat_styles/smash');
        expect(player.combatDetails.combatStats.damageType).toBe('/damage_types/physical');
        // Base weapon interval before the generic attack-level speed formula (untouched by
        // TLA-045) is applied - this is the identity value the canonical slot lookup restores.
        expect(player.equipment['/equipment_types/two_hand'].getCombatStat('attackInterval')).toBe(3600000000);
        expect(player.combatDetails.combatStats.primaryTraining).toBe('/skills/defense');
        expect(player.equipment['/equipment_types/two_hand'].enhancementLevel).toBe(13);
        // Bulwark-specific defensive-damage contribution to Smash (combat-unit.js) is only
        // reachable when the item lives under the canonical two_hand slot.
        expect(player.combatDetails.smashMaxDamage).toBeCloseTo(38.46568);
        expect(player.combatDetails.defensiveMaxDamage).toBeCloseTo(27.46568);
    });
});
