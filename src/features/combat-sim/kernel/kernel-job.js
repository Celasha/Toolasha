/**
 * Metz kernel job builder
 *
 * Turns what Toolasha's runners already hold (the live game data, the player DTOs, each player's
 * extra buffs, the zone or Labyrinth room) into one job for the Metz kernel, and checks on the way
 * that every piece of game data the fight would use is one the kernel knows with the same numbers.
 *
 * Pure: no DOM, no network, no module state. The kernel's catalog is passed in.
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
import { KERNEL_SKIP, KernelSkipError } from './kernel-skip.js';

const COMBAT_ACTION_TYPE = '/action_types/combat';
const ONE_HOUR_NS = 3600 * 1e9;
const TABLES = [
    'abilitySlotsLevelRequirementList',
    'combatStyleDetailMap',
    'combatTriggerDependencyDetailMap',
    'enhancementLevelTotalBonusMultiplierTable',
];
// Tables only a game with talismans has; looked at when a player in the run wears a talisman
const TALISMAN_TABLES = ['talismanInfo', 'talismanModifierDetailMap'];
const BELT_TYPE = '/equipment_types/belt';
const PATCH_SECTIONS = ['items', 'abilities', 'monsters', 'zones', 'tables'];

// The kernel's catalog for a patched game is worked out once per catalog
const patchedCatalogs = new WeakMap();

/**
 * The kernel's catalog for a game on the patch's data: its patch side laid over the main sections.
 * @param {Object} catalog
 * @returns {Object}
 */
function patchedCatalog(catalog) {
    let patched = patchedCatalogs.get(catalog);
    if (!patched) {
        patched = { ...catalog };
        for (const section of PATCH_SECTIONS) {
            patched[section] = { ...catalog[section], ...catalog.patch[section] };
        }
        patchedCatalogs.set(catalog, patched);
    }
    return patched;
}

/**
 * Which of the kernel's two games this game data is. The kernel embeds the game before the December
 * 2026 patch and runs a job on the patch's data and rules when the job says so; its catalog lists
 * both. The four tables tell the two apart.
 * @param {Object} catalog - The kernel's catalog
 * @param {Object} gameData
 * @returns {{catalog: Object, development: boolean}|null} null when the tables are neither game's
 */
export function kernelRulesFor(catalog, gameData) {
    const matches = (tables) =>
        TABLES.every((name) => {
            const table = gameData[name];
            return (
                table !== null && table !== undefined && cachedFingerprint(table, fingerprintValue) === tables?.[name]
            );
        });
    if (matches(catalog.tables)) return { catalog, development: false };
    if (catalog.patch) {
        const patched = patchedCatalog(catalog);
        if (matches(patched.tables)) return { catalog: patched, development: true };
    }
    return null;
}

// A live entry is the same object from run to run, so its fingerprint is worked out once
const fingerprintCache = new WeakMap();

function cachedFingerprint(entry, print) {
    if (entry === null || typeof entry !== 'object') return print(entry);
    let hex = fingerprintCache.get(entry);
    if (hex === undefined) {
        hex = print(entry);
        fingerprintCache.set(entry, hex);
    }
    return hex;
}

/**
 * Collects the entries a job uses that the kernel does not know, or knows with other numbers.
 */
class DataCheck {
    constructor(catalog, gameData) {
        this.catalog = catalog;
        this.gameData = gameData;
        this.problems = new Set();
        this.seen = new Set();
    }

    check(section, hrid, entry, print) {
        const key = `${section}:${hrid}`;
        if (this.seen.has(key)) return;
        this.seen.add(key);
        const known = this.catalog[section]?.[hrid];
        if (entry === null || entry === undefined || known === undefined) {
            this.problems.add(hrid);
        } else if (cachedFingerprint(entry, print) !== known) {
            this.problems.add(hrid);
        }
    }

    item(hrid) {
        this.check('items', hrid, this.gameData.itemDetailMap?.[hrid], fingerprintItem);
    }

    ability(hrid) {
        this.check('abilities', hrid, this.gameData.abilityDetailMap?.[hrid], fingerprintAbility);
    }

    houseRoom(hrid) {
        this.check('houseRooms', hrid, this.gameData.houseRoomDetailMap?.[hrid], fingerprintHouseRoom);
    }

    monster(hrid) {
        const entry = this.gameData.combatMonsterDetailMap?.[hrid];
        this.check('monsters', hrid, entry, fingerprintMonster);
        for (const ability of entry?.abilities || []) {
            if (ability?.abilityHrid) this.ability(ability.abilityHrid);
        }
    }

    tables(names = TABLES) {
        for (const name of names) {
            this.check('tables', name, this.gameData[name], fingerprintValue);
        }
    }

    /**
     * Name a problem that is not a catalog entry (a talisman line the game data does not have).
     * @param {string} name
     */
    unknown(name) {
        this.problems.add(name);
    }

    /**
     * @throws {KernelSkipError} When anything checked so far is unknown to the kernel or changed
     */
    finish() {
        if (this.problems.size === 0) return;
        const names = [...this.problems];
        const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? `, +${names.length - 3}` : '');
        throw new KernelSkipError(KERNEL_SKIP.GAME_DATA, shown);
    }
}

function toBuffDto(buff, level, source) {
    const steps = (level || 1) - 1;
    return {
        uniqueHrid: buff.uniqueHrid,
        typeHrid: buff.typeHrid,
        source,
        ratioBoost: (buff.ratioBoost || 0) + steps * (buff.ratioBoostLevelBonus || 0),
        flatBoost: (buff.flatBoost || 0) + steps * (buff.flatBoostLevelBonus || 0),
        // Every buff handed over is one that lasts the whole run
        duration: 0,
        multiplierForSkillHrid: buff.multiplierForSkillHrid ?? '',
        multiplierPerSkillLevel: buff.multiplierPerSkillLevel ?? 0,
    };
}

/**
 * Guild Shrine buffs, from the game's guildBuffDetailMap, the same way the engine's Shrine class reads it.
 * @param {Object} shrineLevels - shrineHrid -> level
 * @param {Object} gameData
 * @returns {Array<Object>}
 */
export function shrineBuffDtos(shrineLevels, gameData) {
    const out = [];
    const guildBuffs = Object.values(gameData.guildBuffDetailMap || {});
    for (const [shrineHrid, level] of Object.entries(shrineLevels || {})) {
        if (!(level > 0)) continue;
        for (const guildBuff of guildBuffs) {
            if (guildBuff.shrineHrid !== shrineHrid || !guildBuff.isCombat) continue;
            for (const buff of guildBuff.buffs || []) out.push(toBuffDto(buff, level, 'guild'));
        }
    }
    return out;
}

/**
 * Achievement tier buffs: a tier counts when every achievement of the tier is completed and the tier
 * is usable in combat. The same rule as the engine's Achievement class.
 * @param {Array<Object>} characterAchievements
 * @param {Object} gameData
 * @returns {Array<Object>}
 */
export function achievementBuffDtos(characterAchievements, gameData) {
    const completed = new Set();
    for (const achievement of characterAchievements || []) {
        if (achievement?.isCompleted && achievement.achievementHrid) completed.add(achievement.achievementHrid);
    }
    const totals = new Map();
    const done = new Map();
    for (const [achievementHrid, detail] of Object.entries(gameData.achievementDetailMap || {})) {
        const tierHrid = detail?.tierHrid;
        if (!tierHrid) continue;
        totals.set(tierHrid, (totals.get(tierHrid) || 0) + 1);
        if (completed.has(achievementHrid)) done.set(tierHrid, (done.get(tierHrid) || 0) + 1);
    }
    const out = [];
    for (const [tierHrid, tier] of Object.entries(gameData.achievementTierDetailMap || {})) {
        if (!tier?.buff || !tier.usableInActionTypeMap?.[COMBAT_ACTION_TYPE]) continue;
        const total = totals.get(tierHrid) || 0;
        if (total === 0 || (done.get(tierHrid) || 0) !== total) continue;
        out.push(toBuffDto(tier.buff, 1, 'achievement'));
    }
    return out;
}

function toTriggers(triggers) {
    return triggers.map((trigger) => ({
        dependencyHrid: trigger.dependencyHrid,
        conditionHrid: trigger.conditionHrid,
        comparatorHrid: trigger.comparatorHrid,
        value: Number(trigger.value) || 0,
    }));
}

/**
 * One player DTO as the kernel's { record, loadout }.
 * @param {Object} dto - Player DTO from buildPlayerDTO()
 * @param {Array<Object>} extraBuffs - That player's extra buffs (MooPass, community, crates)
 * @param {Object} gameData
 * @param {DataCheck} check
 * @param {boolean} isLabyrinth - Food and drinks are not used in the Labyrinth
 * @param {boolean} development - The run is on the patch's data and rules
 * @returns {{record: Object, loadout: Object}}
 */
function buildKernelPlayer(dto, extraBuffs, gameData, check, isLabyrinth, development) {
    const rooms = {};
    for (const [hrid, level] of Object.entries(dto.houseRooms || {})) {
        if (!(level > 0)) continue;
        rooms[hrid] = level;
        check.houseRoom(hrid);
    }

    const equipment = [];
    let talismanSlots = 0;
    for (const item of Object.values(dto.equipment || {})) {
        if (!item) continue;
        check.item(item.hrid);
        equipment.push({ itemHrid: item.hrid, enhancementLevel: item.enhancementLevel || 0 });
        const detail = gameData.itemDetailMap?.[item.hrid]?.equipmentDetail;
        if (detail?.type === BELT_TYPE) talismanSlots = Math.floor(Number(detail.combatStats?.talismanSlots) || 0);
    }

    // Talismans count only in a belt, and only as many as the belt holds, in slot order
    const talismans = [];
    if (development && talismanSlots > 0) {
        for (const talisman of (dto.talismans || []).slice(0, talismanSlots)) {
            const modifiers = [];
            for (const modifier of talisman?.modifiers || []) {
                if (!gameData.talismanModifierDetailMap?.[modifier.hrid]) check.unknown(modifier.hrid);
                modifiers.push({ hrid: modifier.hrid, grade: modifier.grade });
            }
            if (modifiers.length > 0) talismans.push({ modifiers });
        }
        if (talismans.length > 0) check.tables(TALISMAN_TABLES);
    }

    // A trigger list of the DTO replaces the defaults; no list (null) leaves the defaults in place
    const abilityTriggers = {};
    const abilities = [];
    for (const ability of dto.abilities || []) {
        if (!ability) continue;
        check.ability(ability.hrid);
        abilities.push({ hrid: ability.hrid, level: ability.level || 1 });
        if (ability.triggers) abilityTriggers[ability.hrid] = toTriggers(ability.triggers);
    }

    const consumables = (slots) => {
        const out = [];
        for (const slot of isLabyrinth ? [] : slots || []) {
            if (!slot) continue;
            check.item(slot.hrid);
            out.push({ itemHrid: slot.hrid });
            if (slot.triggers) abilityTriggers[slot.hrid] = toTriggers(slot.triggers);
        }
        return out;
    };
    const food = consumables(dto.food);
    const drinks = consumables(dto.drinks);

    const combatBuffs = [
        ...shrineBuffDtos(dto.shrineLevels, gameData),
        ...achievementBuffDtos(dto.characterAchievements, gameData),
        ...(extraBuffs || []).map((buff) => toBuffDto(buff, 1, 'extra')),
        // A personal buff with time left on it is treated as lasting the whole run
        ...(dto.personalCombatBuffs?.buffs || [])
            .filter((entry) => entry?.buff?.typeHrid)
            .map((entry, index) =>
                toBuffDto(
                    { ...entry.buff, uniqueHrid: entry.buff.uniqueHrid || `/buff_uniques/personal_combat_${index}` },
                    1,
                    'personal'
                )
            ),
    ];

    return {
        record: {
            name: dto.hrid,
            levels: {
                stamina: dto.staminaLevel,
                intelligence: dto.intelligenceLevel,
                attack: dto.attackLevel,
                melee: dto.meleeLevel,
                defense: dto.defenseLevel,
                ranged: dto.rangedLevel,
                magic: dto.magicLevel,
            },
            rooms,
            combatBuffs,
            // Toolasha's own figure (the server's formula), so the kernel does not work out another
            debuffOnLevelGap: Number(dto.debuffOnLevelGap) || 0,
            taskMonsterHrids: [...(dto.taskEligibleMonsterHrids || [])],
        },
        loadout: {
            equipment,
            abilities,
            abilityTriggers,
            food: { [COMBAT_ACTION_TYPE]: food },
            drinks: { [COMBAT_ACTION_TYPE]: drinks },
            ...(talismans.length > 0 ? { talismans } : {}),
        },
    };
}

function collectMonsterHrids(value, out) {
    if (Array.isArray(value)) {
        for (const item of value) collectMonsterHrids(item, out);
    } else if (value && typeof value === 'object') {
        if (typeof value.combatMonsterHrid === 'string' && value.combatMonsterHrid) {
            out.add(value.combatMonsterHrid);
        }
        for (const inner of Object.values(value)) collectMonsterHrids(inner, out);
    }
    return out;
}

/**
 * A seed for one run. Toolasha's simulations are not seeded, so each run draws its own.
 * @returns {number}
 */
export function randomSeed() {
    return Math.floor(Math.random() * 0xffffffff) + 1;
}

/**
 * Build the kernel job for one run.
 * @param {Object} params
 * @param {Object} params.catalog - The kernel's catalog (info().catalog)
 * @param {Object} params.gameData - Game data maps from buildGameDataPayload()
 * @param {Array<Object>} params.playerDTOs
 * @param {Object<string, Array<Object>>} params.extraBuffsByPlayer - playerHrid -> extra buffs
 * @param {string} params.zoneHrid
 * @param {number} params.difficultyTier
 * @param {number} params.simulationTimeLimit - Nanoseconds
 * @param {Object} [params.labyrinth] - { monsterHrid, roomLevel, crates, maxAttempts }
 * @param {number} [params.seed]
 * @param {number} [params.now] - Wall clock, milliseconds
 * @returns {Object} The job
 * @throws {KernelSkipError} When this run has to stay on the built-in simulator
 */
export function buildKernelJob(params) {
    const { catalog, gameData, playerDTOs, extraBuffsByPlayer, zoneHrid, difficultyTier, simulationTimeLimit } = params;
    const labyrinth = params.labyrinth || null;

    if (!catalog || catalog.fingerprintVersion !== FINGERPRINT_VERSION) {
        throw new KernelSkipError(KERNEL_SKIP.UNAVAILABLE, 'fingerprint version');
    }
    if (!gameData || !Array.isArray(playerDTOs) || playerDTOs.length === 0) {
        throw new KernelSkipError(KERNEL_SKIP.SETUP, 'no players');
    }
    if (!(simulationTimeLimit > 0)) {
        throw new KernelSkipError(KERNEL_SKIP.SETUP, 'no duration');
    }

    // The game before the patch, or the game on it: the kernel has both and a job says which
    const rules = kernelRulesFor(catalog, gameData);
    if (!rules) {
        const check = new DataCheck(catalog, gameData);
        check.tables();
        check.finish();
    }
    const known = rules.catalog;
    const check = new DataCheck(known, gameData);

    const job = {
        hours: simulationTimeLimit / ONE_HOUR_NS,
        seed: params.seed ?? randomSeed(),
        epochAnchorMs: params.now ?? Date.now(),
        players: playerDTOs.map((dto) =>
            buildKernelPlayer(dto, extraBuffsByPlayer?.[dto.hrid], gameData, check, !!labyrinth, rules.development)
        ),
        playerOptions: {},
    };
    if (rules.development) job.development = true;

    if (labyrinth) {
        check.monster(labyrinth.monsterHrid);
        const crateBuffs = [];
        for (const hrid of labyrinth.crates || []) {
            for (const buff of gameData.labyrinthCrateDetailMap?.[hrid] || []) {
                crateBuffs.push(toBuffDto(buff, 1, 'labyrinth'));
            }
        }
        job.labyrinth = {
            monsterHrid: labyrinth.monsterHrid,
            roomLevel: labyrinth.roomLevel,
            buffs: crateBuffs,
        };
        if (labyrinth.maxAttempts > 0) job.labyrinth.maxAttempts = labyrinth.maxAttempts;
    } else {
        const action = gameData.actionDetailMap?.[zoneHrid];
        if (!action?.combatZoneInfo) {
            throw new KernelSkipError(KERNEL_SKIP.SETUP, zoneHrid);
        }
        for (const hrid of collectMonsterHrids(action.combatZoneInfo, new Set())) check.monster(hrid);
        job.zone = zoneHrid;
        job.difficultyTier = difficultyTier || 0;
        // A zone the kernel does not have, or has differently (a new zone, or a caller's own cut
        // of one, like a task estimate that spawns one monster only), is handed over whole. Its
        // monsters were checked above.
        if (known.zones?.[zoneHrid] !== cachedFingerprint(action, fingerprintZone)) {
            job.zoneData = {
                hrid: zoneHrid,
                name: action.name || zoneHrid,
                category: action.category || '',
                maxDifficulty: action.maxDifficulty || 0,
                maxPartySize: action.maxPartySize || 0,
                combatZoneInfo: action.combatZoneInfo,
                buffs: action.buffs || [],
            };
        }
    }

    check.finish();
    return job;
}
