/**
 * Combat Simulator Adapter
 * Bridges Toolasha's live data to the combat sim engine.
 *
 * Extracts game data maps, builds player DTOs, and provides
 * combat zone metadata for the simulation UI.
 */

import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import loadoutState from '../../core/loadout-state.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import { calculatePriceAfterTax } from '../../utils/profit-helpers.js';
import { MARKET_TAX } from '../../utils/profit-constants.js';
import { calculateRawCombatLevel } from '../../utils/combat-level-progress-calculator.js';
import { getItemName } from '../../utils/game-i18n.js';
import { getKeyPriceInfo } from '../../utils/dungeon-key-cost.js';
import { toSimTalismans } from '../../utils/talismans.js';
import {
    COMBAT_SHRINE_HRIDS,
    getCombatGuildBuffHridForShrine,
    DUNGEON_ENTRY_KEYS,
    DUNGEON_CHEST_KEYS,
} from '../../utils/combat-constants.js';
import { sortCombatAbilities } from '../../utils/combat-abilities.js';

// Re-exported so the sim's own files keep importing these from the adapter
export { COMBAT_SHRINE_HRIDS, getCombatGuildBuffHridForShrine, DUNGEON_ENTRY_KEYS, DUNGEON_CHEST_KEYS };

/**
 * Extract all required game data maps from initClientData for the sim engine.
 * @returns {Object|null} Game data maps used by the sim, or null if unavailable
 */
export function buildGameDataPayload() {
    const clientData = dataManager.getInitClientData();
    if (!clientData) {
        console.error('[CombatSimAdapter] No initClientData available');
        return null;
    }

    return {
        itemDetailMap: clientData.itemDetailMap,
        actionDetailMap: clientData.actionDetailMap,
        abilityDetailMap: clientData.abilityDetailMap,
        combatMonsterDetailMap: clientData.combatMonsterDetailMap,
        combatStyleDetailMap: clientData.combatStyleDetailMap,
        damageTypeDetailMap: clientData.damageTypeDetailMap,
        houseRoomDetailMap: clientData.houseRoomDetailMap,
        combatTriggerDependencyDetailMap: clientData.combatTriggerDependencyDetailMap,
        combatTriggerConditionDetailMap: clientData.combatTriggerConditionDetailMap,
        combatTriggerComparatorDetailMap: clientData.combatTriggerComparatorDetailMap,
        enhancementLevelTotalBonusMultiplierTable: clientData.enhancementLevelTotalBonusMultiplierTable,
        abilitySlotsLevelRequirementList: clientData.abilitySlotsLevelRequirementList,
        openableLootDropMap: clientData.openableLootDropMap,
        labyrinthCrateDetailMap: clientData.labyrinthCrateDetailMap,
        talismanInfo: clientData.talismanInfo,
        talismanModifierDetailMap: clientData.talismanModifierDetailMap,
        guildBuffDetailMap: clientData.guildBuffDetailMap,
        guildShrineDetailMap: clientData.guildShrineDetailMap,
        achievementDetailMap: clientData.achievementDetailMap,
        achievementTierDetailMap: clientData.achievementTierDetailMap,
    };
}

/**
 * Resolve the current character's active Monster-task target hrids (CSIM-AUD-023). The sim runs
 * in a Web Worker with no access to the main-thread DataManager singleton, so eligibility must be
 * resolved here and threaded through the player DTO as plain data.
 * @returns {Array<string>} Monster hrids the current character has an active Monster task for
 */
function resolveTaskEligibleMonsterHrids() {
    const quests = dataManager.characterQuests || [];
    return quests
        .filter(
            (quest) =>
                quest.category === '/quest_category/random_task' &&
                quest.type === '/quest_type/monster' &&
                quest.status === '/quest_status/in_progress' &&
                quest.monsterHrid
        )
        .map((quest) => quest.monsterHrid);
}

/**
 * Model the current character's active personal/scroll combat buffs for their real remaining
 * lifetime rather than as an eternal permanent buff (CSIM-AUD-019, TLA-039 defect C).
 * `personalActionTypeBuffsMap` is the already-aggregated buff magnitude total for the combat
 * action type and stays the canonical magnitude source; `characterBuffs[]` is the only
 * per-instance timing evidence available, each entry independently resolved via
 * `personalBuffTypeDetailMap[instance.hrid]` to its `buff.uniqueHrid` (the identity the
 * aggregate entries also carry) and its own `expiresAt` - never one shared earliest expiry
 * borrowed across unrelated buffs. Only instances usable in `/action_types/combat` are
 * considered; already-expired instances are ignored. Two active instances of the exact same
 * identity (an ambiguous stacking case with no way to split the already-summed magnitude between
 * them) conservatively keep the earliest of that pair's expiries rather than inventing a split.
 * A buff with no matching un-expired instance (e.g. stale cache) is kept permanent rather than
 * inventing an expiry from no evidence. Automatic scroll purchase/renewal is explicitly out of scope.
 * @returns {{buffs: Array<{buff: Object, remainingDurationNs: number|null}>}}
 */
function getSelfPersonalCombatBuffContext() {
    const buffs = dataManager.personalActionTypeBuffsMap?.['/action_types/combat'] || [];
    if (buffs.length === 0) {
        return { buffs: [] };
    }

    const personalBuffTypeDetailMap = dataManager.getInitClientData()?.personalBuffTypeDetailMap || {};
    const characterBuffs = dataManager.characterData?.characterBuffs || [];
    const now = Date.now();

    const remainingNsByUniqueHrid = new Map();
    for (const instance of characterBuffs) {
        const detail = personalBuffTypeDetailMap[instance?.hrid];
        if (!detail?.usableInActionTypeMap?.['/action_types/combat']) continue;
        const uniqueHrid = detail.buff?.uniqueHrid;
        if (!uniqueHrid) continue;

        const remainingMs = new Date(instance.expiresAt).getTime() - now;
        if (!Number.isFinite(remainingMs) || remainingMs <= 0) continue;

        const remainingNs = remainingMs * 1e6;
        const existing = remainingNsByUniqueHrid.get(uniqueHrid);
        remainingNsByUniqueHrid.set(uniqueHrid, existing == null ? remainingNs : Math.min(existing, remainingNs));
    }

    return {
        buffs: buffs.map((buff) => ({
            buff,
            remainingDurationNs: remainingNsByUniqueHrid.get(buff.uniqueHrid) ?? null,
        })),
    };
}

function addEquipment(dto, item, itemDetailMap) {
    const type = itemDetailMap[item.itemHrid]?.equipmentDetail?.type;
    if (type) dto.equipment[type] = { hrid: item.itemHrid, enhancementLevel: item.enhancementLevel || 0 };
}

function triggerBuilder(triggerMap) {
    return (hrid) => {
        const rawTriggers = triggerMap[hrid];
        if (!Array.isArray(rawTriggers)) return null;

        return rawTriggers.map((t) => ({
            dependencyHrid: t.dependencyHrid,
            conditionHrid: t.conditionHrid,
            comparatorHrid: t.comparatorHrid,
            value: t.value || 0,
        }));
    };
}

function consumableSlots(items, buildTriggers, count = 3) {
    return Array.from({ length: count }, (_, i) => {
        const hrid = items?.[i]?.itemHrid;
        return hrid ? { hrid, triggers: buildTriggers(hrid) } : null;
    });
}

function equippedAbilitySlots(abilities, abilityDetailMap, buildTriggers, experienceByHrid) {
    const slots = Array(5).fill(null);
    let normalIndex = 1;
    for (const ability of abilities) {
        const hrid = ability?.abilityHrid;
        if (!hrid) continue;
        const dto = { hrid, level: ability.level || 1, triggers: buildTriggers(hrid) };
        if (experienceByHrid) dto.experience = experienceByHrid[hrid] || 0;
        if (abilityDetailMap?.[hrid]?.isSpecialAbility) slots[0] = dto;
        else if (normalIndex < slots.length) slots[normalIndex++] = dto;
    }
    return slots;
}

/**
 * Build a player DTO from the current character data.
 * Outputs the format expected by Player.createFromDTO():
 *   { staminaLevel, ..., equipment: { '/equipment_types/head': {hrid, enhancementLevel}, ... },
 *     food: [{hrid, triggers}], drinks: [{hrid, triggers}],
 *     abilities: [{hrid, level, triggers}], houseRooms: {'/house_rooms/x': level},
 *     hrid: 'player1', debuffOnLevelGap: 0 }
 * @returns {Object|null} Player DTO in sim engine format, or null if data unavailable
 */
export function buildPlayerDTO() {
    const characterData = dataManager.characterData;
    const clientData = dataManager.getInitClientData();

    if (!characterData) {
        console.error('[CombatSimAdapter] No character data available');
        return null;
    }

    const dto = {
        staminaLevel: 1,
        intelligenceLevel: 1,
        attackLevel: 1,
        meleeLevel: 1,
        defenseLevel: 1,
        rangedLevel: 1,
        magicLevel: 1,
        woodcuttingLevel: 1,
        foragingLevel: 1,
        milkingLevel: 1,
        cookingLevel: 1,
        brewingLevel: 1,
        cheesesmithingLevel: 1,
        craftingLevel: 1,
        tailoringLevel: 1,
        alchemyLevel: 1,
        enhancingLevel: 1,
        hrid: 'player1',
        debuffOnLevelGap: 0,
        equipment: {},
        food: [],
        drinks: [],
        abilities: [],
        houseRooms: {},
        tokenUpgrades: { speed: 0, efficiency: 0, success: 0, doubleProgress: 0 },
        shrineLevels: {},
    };

    // Extract all skill levels (combat + skilling)
    for (const skill of characterData.characterSkills || []) {
        const skillName = skill.skillHrid.split('/').pop();
        const key = skillName + 'Level';
        if (dto[key] !== undefined) {
            dto[key] = skill.level;
        }
    }

    // Extract labyrinth token upgrades
    const info = characterData.characterInfo;
    if (info) {
        dto.tokenUpgrades = {
            speed: Math.max(0, Math.floor(Number(info.labyrinthSkillActionSpeedLevel) || 0)),
            efficiency: Math.max(0, Math.floor(Number(info.labyrinthSkillingEfficiencyLevel) || 0)),
            success: Math.max(0, Math.floor(Number(info.labyrinthSkillingSuccessLevel) || 0)),
            doubleProgress: Math.max(0, Math.floor(Number(info.labyrinthSkillingDoubleProgressLevel) || 0)),
        };
    }

    // Extract community buff levels
    dto.communityBuffLevels = {
        productionEfficiency: dataManager.getCommunityBuffLevel('/community_buff_types/production_efficiency') || 0,
        enhancingSpeed: dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed') || 0,
        gatheringQuantity: dataManager.getCommunityBuffLevel('/community_buff_types/gathering_quantity') || 0,
        experience: dataManager.getCommunityBuffLevel('/community_buff_types/experience') || 0,
    };

    // Extract self Shrine levels from live guild state. Effective shrine buffs are constructed
    // generically by the engine's Shrine class from these editable levels - never from the frozen
    // guildActionTypeBuffsMap snapshot, so the Sim Editor's Shrine section is the single canonical
    // source and cannot double-apply against a second baked-in path. Uses the character's
    // purchased/active guild-buff level (getCharacterGuildBuffLevel, from guild_buffs_updated),
    // clamped to the shrine building's unlocked cap (getGuildBuildingLevel, from guild_updated) -
    // a purchased level can never legitimately exceed the shrine's current cap for the guild
    // you're actually in, so if the two ever briefly disagree (e.g. a guild switch mid-session,
    // where the two live messages can land a moment apart), never simulate the higher figure.
    const guildBuffDetailMap = clientData.guildBuffDetailMap || {};
    for (const shrineHrid of COMBAT_SHRINE_HRIDS) {
        const combatBuffHrid = getCombatGuildBuffHridForShrine(shrineHrid, guildBuffDetailMap);
        if (!combatBuffHrid) continue;
        const purchasedLevel = dataManager.getCharacterGuildBuffLevel(combatBuffHrid);
        const unlockedCap = dataManager.getGuildBuildingLevel(shrineHrid);
        const level = Math.min(purchasedLevel, unlockedCap);
        if (level > 0) {
            dto.shrineLevels[shrineHrid] = level;
        }
    }

    dto.hasMooPass = (dataManager.getMooPassBuffs()?.length ?? 0) > 0;
    dto.characterAchievements = characterData.characterAchievements || [];
    dto.personalCombatBuffs = getSelfPersonalCombatBuffContext();
    dto.taskEligibleMonsterHrids = resolveTaskEligibleMonsterHrids();
    // The talismans worn in the belt (the Metz kernel reads them; the built-in simulator does not)
    dto.talismans = toSimTalismans(characterData.characterTalismans, { wornOnly: true });

    // Extract equipped items → keyed by equipment type
    // Prefer the always-current characterEquipment Map (updated on every items_updated WS message)
    // over characterItems array which can lose enhancementLevel when items are swapped mid-session.
    const itemDetailMap = clientData?.itemDetailMap || {};
    const equipmentMap = dataManager.characterEquipment;

    if (equipmentMap && equipmentMap.size > 0) {
        for (const [, item] of equipmentMap) {
            addEquipment(dto, item, itemDetailMap);
        }
    } else if (Array.isArray(characterData.characterItems)) {
        // Fallback: array format (Map not yet populated)
        for (const item of characterData.characterItems) {
            if (!item.itemLocationHrid || item.itemLocationHrid.includes('/item_locations/inventory')) continue;
            addEquipment(dto, item, itemDetailMap);
        }
    } else if (characterData.characterEquipment) {
        for (const key in characterData.characterEquipment) {
            const item = characterData.characterEquipment[key];
            addEquipment(dto, item, itemDetailMap);
        }
    }

    // Build trigger map (ability + consumable triggers combined)
    const triggerMap = {
        ...(characterData.abilityCombatTriggersMap || {}),
        ...(characterData.consumableCombatTriggersMap || {}),
    };

    const buildTriggerDTOs = triggerBuilder(triggerMap);
    dto.food = consumableSlots(characterData.actionTypeFoodSlotsMap?.['/action_types/combat'], buildTriggerDTOs);
    dto.drinks = consumableSlots(characterData.actionTypeDrinkSlotsMap?.['/action_types/combat'], buildTriggerDTOs);

    // Extract equipped abilities → array of { hrid, level, triggers, experience }
    // combatUnit.combatAbilities carries no slotNumber itself, so normal-slot order is resolved
    // against characterAbilities (the full learned-ability catalog, which does carry it) -
    // otherwise normal slots 1-4 would be ordered however the game happened to send
    // combatUnit.combatAbilities, which is not guaranteed to be slot order.
    const abilityExperienceByHrid = {};
    const slotNumberByHrid = {};
    for (const ability of characterData.characterAbilities || []) {
        if (ability?.abilityHrid) {
            abilityExperienceByHrid[ability.abilityHrid] = ability.experience || 0;
            slotNumberByHrid[ability.abilityHrid] = ability.slotNumber;
        }
    }
    const equippedAbilities = sortCombatAbilities(characterData.combatUnit?.combatAbilities || [], slotNumberByHrid);
    dto.abilities = equippedAbilitySlots(
        equippedAbilities,
        clientData?.abilityDetailMap,
        buildTriggerDTOs,
        abilityExperienceByHrid
    );

    // Extract house room levels
    for (const house of Object.values(characterData.characterHouseRoomMap || {})) {
        dto.houseRooms[house.houseRoomHrid] = house.level;
    }

    return dto;
}

/**
 * Build a player DTO from profile_shared data for the combat sim UI.
 * @param {Object} profileData - Profile data from profile_shared (with .profile and .characterID)
 * @returns {Object|null} Player DTO in sim engine format, or null if unavailable
 */
export function buildPlayerDTOFromProfile(profileData) {
    if (!profileData?.profile) return null;
    const clientData = dataManager.getInitClientData();
    if (!clientData) return null;
    return buildPartyMemberDTO(profileData, clientData, null);
}

/**
 * Parse a Shykai-format export string into player DTOs.
 * Accepts the multi-slot format: {"1": "{...}", "2": "{...}", ...}
 * Each slot is a stringified player object with player/food/drinks/abilities/triggerMap/houseRooms.
 * @param {string} jsonString - The pasted export string
 * @returns {{ players: Array<Object>, names: Array<string> }|null} Parsed DTOs, or null on error
 */
export function parseShykaiImport(jsonString) {
    const clientData = dataManager.getInitClientData();
    if (!clientData) return null;
    const itemDetailMap = clientData.itemDetailMap || {};

    let parsed;
    try {
        parsed = JSON.parse(jsonString);
    } catch {
        return null;
    }

    // Detect format:
    // - Multi-slot: {"1": "{...}", "2": "{...}", ...}
    // - Single-player: {"player": {...}, "food": {...}, ...}
    let slotEntries;

    if (typeof parsed === 'object' && parsed['1']) {
        // Multi-slot format
        slotEntries = [];
        for (let i = 1; i <= 5; i++) {
            const slotStr = parsed[String(i)];
            if (!slotStr) continue;
            try {
                const slotData = typeof slotStr === 'string' ? JSON.parse(slotStr) : slotStr;
                slotEntries.push({ slot: i, data: slotData });
            } catch {
                // Skip unparseable slots
            }
        }
    } else if (typeof parsed === 'object' && parsed.player) {
        // Single-player format
        slotEntries = [{ slot: 1, data: parsed }];
    } else {
        return null;
    }

    const players = [];
    const names = [];

    for (const { slot, data: slotData } of slotEntries) {
        const p = slotData.player;
        if (!p) continue;

        // Blank slots have no equipment and neither stamina nor attack above 1.
        const hasEquipment = Array.isArray(p.equipment) ? p.equipment.some((e) => e.itemHrid) : false;
        const hasLevels = (p.staminaLevel || 1) > 1 || (p.attackLevel || 1) > 1;
        if (!hasEquipment && !hasLevels) continue;

        const dto = {
            staminaLevel: p.staminaLevel || 1,
            intelligenceLevel: p.intelligenceLevel || 1,
            attackLevel: p.attackLevel || 1,
            meleeLevel: p.meleeLevel || 1,
            defenseLevel: p.defenseLevel || 1,
            rangedLevel: p.rangedLevel || 1,
            magicLevel: p.magicLevel || 1,
            hrid: `player${slot}`,
            debuffOnLevelGap: 0,
            equipment: {},
            food: [],
            drinks: [],
            abilities: [],
            houseRooms: {},
            shrineLevels: {},
            characterAchievements: [],
        };

        // Achievements (TLA-044): Szerra/Shykai exports carry a per-slot completion map
        // (achievementHrid -> true/false) rather than Toolasha's native array-of-objects shape.
        // Normalize it into the same {achievementHrid, isCompleted} representation
        // buildPlayerDTO()/buildPartyMemberDTO() already produce, so the engine never needs
        // import-specific logic. Do not borrow completion data from another session.
        if (slotData.achievements && typeof slotData.achievements === 'object') {
            dto.characterAchievements = Object.entries(slotData.achievements).map(([achievementHrid, isCompleted]) => ({
                achievementHrid,
                isCompleted: !!isCompleted,
            }));
        }

        // Equipment: array format [{itemLocationHrid, itemHrid, enhancementLevel}]
        // (TLA-045) The export's itemLocationHrid is a raw Szerra/Shykai location (e.g.
        // /item_locations/two_hand), not Toolasha's canonical equipment slot. The engine's
        // slot-specific identity checks (weapon/pouch/charm) read canonical /equipment_types/*
        // keys, so the raw location must never be used as the final DTO key - only current
        // item metadata (the same authority buildPlayerDTO() uses for the live/self path) can
        // determine canonical slot ownership. An item that can't be resolved to valid equipment
        // metadata is skipped rather than guessed, so it fails closed instead of silently
        // landing under a noncanonical key.
        if (Array.isArray(p.equipment)) {
            for (const eq of p.equipment) {
                if (!eq.itemHrid) continue;
                const eqType = itemDetailMap[eq.itemHrid]?.equipmentDetail?.type;
                if (eqType) {
                    dto.equipment[eqType] = {
                        hrid: eq.itemHrid,
                        enhancementLevel: eq.enhancementLevel || 0,
                    };
                } else {
                    console.warn(
                        `[CombatSimAdapter] Shykai import: could not resolve equipment slot for itemHrid "${eq.itemHrid}" (itemLocationHrid "${eq.itemLocationHrid}"); skipping.`
                    );
                }
            }
        }

        const buildTriggers = triggerBuilder(slotData.triggerMap || {});
        const foodSlots = slotData.food?.['/action_types/combat'] || [];
        const drinkSlots = slotData.drinks?.['/action_types/combat'] || [];
        dto.food = consumableSlots(foodSlots, buildTriggers, foodSlots.length);
        dto.drinks = consumableSlots(drinkSlots, buildTriggers, drinkSlots.length);

        // Abilities
        const abilitySlots = slotData.abilities || [];
        for (const slot of abilitySlots) {
            if (slot.abilityHrid) {
                dto.abilities.push({
                    hrid: slot.abilityHrid,
                    level: slot.level || 1,
                    triggers: buildTriggers(slot.abilityHrid),
                });
            } else {
                dto.abilities.push(null);
            }
        }

        // House rooms
        if (slotData.houseRooms) {
            dto.houseRooms = { ...slotData.houseRooms };
        }

        // Guild Shrines (guildCombatBuffLevels: {force, tempo, spirit, rarity, scholar}) - added
        // by Szerra's fork; Shykai's own exports omit this field, so its absence just leaves
        // shrineLevels empty rather than being treated as an error.
        if (slotData.guildCombatBuffLevels) {
            for (const shrineHrid of COMBAT_SHRINE_HRIDS) {
                const level = slotData.guildCombatBuffLevels[shrineHrid.split('/').pop()];
                if (Number.isFinite(level) && level > 0) {
                    dto.shrineLevels[shrineHrid] = level;
                }
            }
        }

        players.push(dto);
        names.push(slotData.name || p.name || `Player ${slot}`);
    }

    if (!players.length) return null;

    return { players, names };
}

/**
 * Build a player DTO from a cached party member profile.
 * @param {Object} profile - Profile data with .profile sub-object
 * @param {Object} clientData - initClientData
 * @param {Object} battleData - Battle data (optional, for consumable detection)
 * @returns {Object} Player DTO in engine format
 */
function buildPartyMemberDTO(profile, clientData, battleData) {
    const itemDetailMap = clientData?.itemDetailMap || {};

    const dto = {
        staminaLevel: 1,
        intelligenceLevel: 1,
        attackLevel: 1,
        meleeLevel: 1,
        defenseLevel: 1,
        rangedLevel: 1,
        magicLevel: 1,
        hrid: 'player',
        debuffOnLevelGap: 0,
        equipment: {},
        food: [],
        drinks: [],
        abilities: [],
        houseRooms: {},
        shrineLevels: {},
        personalCombatBuffs: { buffs: [] },
        taskEligibleMonsterHrids: [],
    };

    // Extract skill levels
    for (const skill of profile.profile?.characterSkills || []) {
        const skillName = skill.skillHrid?.split('/').pop();
        const key = skillName + 'Level';
        if (dto[key] !== undefined) {
            dto[key] = skill.level || 1;
        }
    }

    // Extract teammate context evidence already present in a shared-profile payload. This is
    // genuinely per-player evidence and must never fall back to the current/self player's values -
    // absent/malformed evidence stays neutral (shrineLevels empty, hasMooPass false,
    // characterAchievements empty) rather than being fabricated. Personal/scroll combat-buff
    // lifetime evidence is not exposed in a shared-profile payload, so it stays explicitly unknown.
    // A shared profile's guildBuffLevelMap is keyed by guild-buff hrid (e.g.
    // "/guild_buffs/force_combat"), never by shrine hrid, so it must be resolved the same way as
    // the self path above before indexing into it.
    const partyGuildBuffDetailMap = clientData?.guildBuffDetailMap || {};
    for (const shrineHrid of COMBAT_SHRINE_HRIDS) {
        const combatBuffHrid = getCombatGuildBuffHridForShrine(shrineHrid, partyGuildBuffDetailMap);
        if (!combatBuffHrid) continue;
        const level = profile.profile?.guildBuffLevelMap?.[combatBuffHrid];
        if (Number.isFinite(level) && level > 0) {
            dto.shrineLevels[shrineHrid] = level;
        }
    }
    dto.hasMooPass = profile.profile?.sharableCharacter?.hasMooPass ?? false;
    dto.characterAchievements = profile.profile?.characterAchievements || [];
    dto.talismans = toSimTalismans(profile.profile?.slottedTalismans);

    // Extract equipment from wearableItemMap → keyed by equipmentDetail.type
    if (profile.profile?.wearableItemMap) {
        for (const key in profile.profile.wearableItemMap) {
            const item = profile.profile.wearableItemMap[key];
            addEquipment(dto, item, itemDetailMap);
        }
    }

    // Try to get consumables from battle data first
    let battlePlayer = null;
    if (battleData?.players) {
        battlePlayer = battleData.players.find((p) => p.character?.id === profile.characterID);
    }
    // Build trigger map — prefer battle data triggers over profile triggers (battle data is fresher)
    const triggerMap = {
        ...(battlePlayer?.abilityCombatTriggersMap || profile.profile?.abilityCombatTriggersMap || {}),
        ...(battlePlayer?.consumableCombatTriggersMap || profile.profile?.consumableCombatTriggersMap || {}),
    };

    const buildTriggerDTOs = triggerBuilder(triggerMap);
    const consumableHrids = battlePlayer?.combatConsumables
        ? battlePlayer.combatConsumables.map((entry) => entry.itemHrid)
        : Object.keys(profile.profile?.consumableCombatTriggersMap || {});
    for (const hrid of consumableHrids) {
        const isDrink =
            hrid.includes('/drinks/') ||
            hrid.includes('coffee') ||
            itemDetailMap[hrid]?.categoryHrid?.includes('drink');
        const slots = isDrink ? dto.drinks : dto.food;
        if (slots.length < 3) slots.push({ hrid, triggers: buildTriggerDTOs(hrid) });
    }

    // Pad remaining slots with null
    while (dto.food.length < 3) dto.food.push(null);
    while (dto.drinks.length < 3) dto.drinks.push(null);

    dto.abilities = equippedAbilitySlots(
        profile.profile?.equippedAbilities || [],
        clientData?.abilityDetailMap,
        buildTriggerDTOs
    );

    // House rooms
    if (profile.profile?.characterHouseRoomMap) {
        for (const house of Object.values(profile.profile.characterHouseRoomMap)) {
            dto.houseRooms[house.houseRoomHrid] = house.level;
        }
    }

    return dto;
}

/**
 * Calculate the level-gap debuff for one party member given their combat level and the party's
 * highest combat level. Shared by Combat Sim (simulated party loadouts) and Combat Stats
 * (real live encounters) so both agree on the exact same eligibility rule.
 *
 * SERVER-CONFIRMED (direct MWI developer evidence): `combatLevel` and `maxCombatLevel` must be
 * the raw (unfloored) whole-skill Combat Level - see `calculateCombatLevelFromLevelFields()` -
 * not the native floored integer the game displays. The 20%-lower and 10-Combat-Level-lower
 * conditions combine into one effective threshold, the comparison is strict, and the penalty is
 * continuous (no 1%-step quantization). Supplied server implementation (Go):
 *   effectiveThreshold := max(1.2, (combatLevel+10)/combatLevel)
 *   if effectiveThreshold*combatLevel < topCombatLevel {
 *       multiplier = max(0.1, 1.0-3.0*(topCombatLevel/combatLevel-effectiveThreshold))
 *   }
 * @param {number} combatLevel - This player's raw (unfloored) combat level
 * @param {number} maxCombatLevel - The party's highest raw (unfloored) combat level
 * @returns {number} Debuff as a negative decimal (0 = no debuff, e.g. -0.3 = -30%)
 */
export function calculateLevelGapDebuff(combatLevel, maxCombatLevel) {
    const effectiveThreshold = Math.max(1.2, (combatLevel + 10) / combatLevel);
    if (!(effectiveThreshold * combatLevel < maxCombatLevel)) {
        return 0;
    }
    const multiplier = Math.max(0.1, 1.0 - 3.0 * (maxCombatLevel / combatLevel - effectiveThreshold));
    return multiplier - 1.0;
}

/**
 * Calculate the raw (unfloored) combat level from any object exposing the game's own
 * combatDetails-shaped whole-skill-level fields (staminaLevel, intelligenceLevel, attackLevel,
 * defenseLevel, meleeLevel, rangedLevel, magicLevel) - the same shape as a simulated player DTO
 * here in Combat Sim, and the same shape the server sends on live `combatDetails` objects.
 *
 * SERVER-CONFIRMED: this raw/unfloored value - not the native floored `combatDetails.combatLevel`
 * integer the game displays - is the actual mechanic input for Level Malus (see
 * `calculateLevelGapDebuff()`). Both Combat Sim (simulated party) and Combat Stats (live
 * encounters, deriving this from the same seven fields on real `combatDetails`) use this one
 * shared helper so they never disagree.
 * @param {{staminaLevel: number, intelligenceLevel: number, attackLevel: number, defenseLevel: number, meleeLevel: number, rangedLevel: number, magicLevel: number}} levelFields
 * @returns {number} Raw (unfloored) combat level
 */
export function calculateCombatLevelFromLevelFields(levelFields) {
    return calculateRawCombatLevel({
        stamina: levelFields.staminaLevel,
        intelligence: levelFields.intelligenceLevel,
        attack: levelFields.attackLevel,
        defense: levelFields.defenseLevel,
        melee: levelFields.meleeLevel,
        ranged: levelFields.rangedLevel,
        magic: levelFields.magicLevel,
    });
}

/**
 * Build player DTOs for all party members (or solo if not in a party).
 * Auto-detects party from characterData and loads cached profiles.
 * @returns {Promise<{players: Array, playerInfo: Array<{hrid: string, name: string}>, selfHrid: string, missingMembers: Array<string>}>}
 */
export async function buildAllPlayerDTOs() {
    const characterData = dataManager.characterData;
    const clientData = dataManager.getInitClientData();

    if (!characterData) {
        return { players: [], playerInfo: [], selfHrid: 'player1', missingMembers: [] };
    }

    const hasParty = characterData.partyInfo?.partySlotMap;

    if (!hasParty) {
        // Solo mode
        const selfDTO = buildPlayerDTO();
        if (!selfDTO) return { players: [], playerInfo: [], selfHrid: 'player1', missingMembers: [] };
        return {
            players: [selfDTO],
            playerInfo: [{ hrid: selfDTO.hrid, name: characterData.character?.name || 'Player 1' }],
            selfHrid: selfDTO.hrid,
            missingMembers: [],
        };
    }

    // Party mode — load profile list from IndexedDB
    let profileList = [];
    try {
        profileList = (await storage.getJSON('profile_list', 'combatExport', null)) || [];
    } catch (error) {
        console.error('[CombatSimAdapter] Failed to load profile list:', error);
    }

    // Get battle data for consumable detection
    const battleData = dataManager.battleData || null;

    const players = [];
    const playerNames = [];
    const missingMembers = [];
    let selfHrid = null;
    let slotIndex = 1;

    for (const member of Object.values(characterData.partyInfo.partySlotMap)) {
        if (!member.characterID) continue;

        if (member.characterID === characterData.character.id) {
            // Self
            const selfDTO = buildPlayerDTO();
            if (selfDTO) {
                selfDTO.hrid = 'player' + slotIndex;
                selfHrid = selfDTO.hrid;
                players.push(selfDTO);
                playerNames.push(characterData.character.name || 'Player ' + slotIndex);
            }
        } else {
            // Party member — look up in profile list (IndexedDB, cross-session)
            const profile = profileList.find((p) => p.characterID === member.characterID);

            if (profile) {
                const memberDTO = buildPartyMemberDTO(profile, clientData, battleData);
                memberDTO.hrid = 'player' + slotIndex;
                players.push(memberDTO);
                playerNames.push(profile.characterName || 'Player ' + slotIndex);
            } else {
                missingMembers.push(member.characterName || 'Unknown');
            }
        }
        slotIndex++;
    }

    // Calculate level gap debuff
    if (players.length > 1) {
        const levels = players.map((p) => calculateCombatLevelFromLevelFields(p));
        const maxCombatLevel = Math.max(...levels);

        for (let i = 0; i < players.length; i++) {
            players[i].debuffOnLevelGap = calculateLevelGapDebuff(levels[i], maxCombatLevel);
        }
    }

    // Build playerInfo: hrid → name mapping in player order, for tab rendering
    const playerInfo = players.map((p, i) => ({ hrid: p.hrid, name: playerNames[i] }));

    return { players, playerInfo, selfHrid: selfHrid || players[0]?.hrid || 'player1', missingMembers };
}

/**
 * Get a sorted list of combat zones for the zone dropdown.
 * @returns {Array<{hrid: string, name: string, isDungeon: boolean, maxSpawnCount: number, maxDifficulty: number, sortIndex: number}>} Sorted zone list
 */
export function getCombatZones() {
    const clientData = dataManager.getInitClientData();
    if (!clientData?.actionDetailMap) {
        return [];
    }

    const zones = [];

    for (const [hrid, action] of Object.entries(clientData.actionDetailMap)) {
        if (action.type !== '/action_types/combat') continue;

        zones.push({
            hrid,
            name: action.name,
            isDungeon: action.combatZoneInfo?.isDungeon || false,
            maxSpawnCount: action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.maxSpawnCount || 1,
            maxDifficulty: action.maxDifficulty || 0,
            sortIndex: action.sortIndex ?? 0,
        });
    }

    // Sort by sortIndex for consistent ordering
    zones.sort((a, b) => a.sortIndex - b.sortIndex);

    return zones;
}

/**
 * Get all labyrinth monsters sorted by name.
 * @returns {Array<{hrid: string, name: string}>}
 */
export function getLabyrinthMonsters() {
    const clientData = dataManager.getInitClientData();
    if (!clientData?.combatMonsterDetailMap) return [];

    return Object.values(clientData.combatMonsterDetailMap)
        .filter((m) => m.isLabyrinthMonster === true)
        .map((m) => ({ hrid: m.hrid, name: m.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Get labyrinth crate options grouped by category.
 * @returns {{coffee: Array, food: Array, tea: Array}}
 */
export function getLabyrinthCrates() {
    return {
        coffee: [
            { hrid: '/items/basic_coffee_crate', name: 'Basic Coffee' },
            { hrid: '/items/advanced_coffee_crate', name: 'Advanced Coffee' },
            { hrid: '/items/expert_coffee_crate', name: 'Expert Coffee' },
        ],
        food: [
            { hrid: '/items/basic_food_crate', name: 'Basic Food' },
            { hrid: '/items/advanced_food_crate', name: 'Advanced Food' },
            { hrid: '/items/expert_food_crate', name: 'Expert Food' },
        ],
        tea: [
            { hrid: '/items/basic_tea_crate', name: 'Basic Tea' },
            { hrid: '/items/advanced_tea_crate', name: 'Advanced Tea' },
            { hrid: '/items/expert_tea_crate', name: 'Expert Tea' },
        ],
    };
}

/**
 * Get the player's current combat zone and difficulty tier from characterActions.
 * @returns {{zoneHrid: string, difficultyTier: number, isDungeon: boolean}|null} Current zone info or null
 */
export function getCurrentCombatZone() {
    const characterData = dataManager.characterData;
    const clientData = dataManager.getInitClientData();

    if (!characterData?.characterActions) {
        return null;
    }

    for (const action of characterData.characterActions) {
        if (action && action.actionHrid?.includes('/actions/combat/')) {
            const isDungeon = clientData?.actionDetailMap?.[action.actionHrid]?.combatZoneInfo?.isDungeon || false;
            return {
                zoneHrid: action.actionHrid,
                difficultyTier: action.difficultyTier || 0,
                isDungeon,
            };
        }
    }

    return null;
}

/**
 * Extract community buff levels from characterData for the simulation.
 * @returns {{mooPass: boolean, comExp: number, comDrop: number}} Active pass and community buff levels
 */
export function getCommunityBuffs() {
    const mooPassBuffs = dataManager.getMooPassBuffs();
    return {
        mooPass: mooPassBuffs && mooPassBuffs.length > 0,
        comExp: dataManager.getCommunityBuffLevel('/community_buff_types/experience') || 0,
        comDrop: dataManager.getCommunityBuffLevel('/community_buff_types/combat_drop_quantity') || 0,
    };
}

/**
 * Place saved loadout abilities into their native MWI slots (1..5 -> array 0..4).
 * Native slot identity is authoritative and intentional holes must survive every export path.
 * Legacy/invalid slot data falls back by special-vs-normal classification without compacting
 * any valid native slot.
 * @param {Array<Object>} abilities
 * @param {Object} abilityDetailMap
 * @param {(ability: Object) => any} mapAbility
 * @returns {Array<any|null>}
 */
export function mapLoadoutAbilitiesToNativeSlots(abilities, abilityDetailMap, mapAbility) {
    const result = [null, null, null, null, null];
    let fallbackNormalAbilityIndex = 1;

    for (const ability of abilities || []) {
        if (!ability?.abilityHrid) continue;
        const mappedAbility = mapAbility(ability);
        if (mappedAbility === null || mappedAbility === undefined) continue;

        const nativeSlot = Number.parseInt(ability.slot, 10);
        const nativeIndex = nativeSlot >= 1 && nativeSlot <= 5 ? nativeSlot - 1 : null;
        if (nativeIndex !== null) {
            result[nativeIndex] = mappedAbility;
            continue;
        }

        const isSpecial = abilityDetailMap?.[ability.abilityHrid]?.isSpecialAbility || false;
        if (isSpecial) {
            // Invalid legacy slot metadata must not overwrite a valid native slot 1 that was
            // already reconstructed above. Fill the special slot only when it is genuinely free.
            if (result[0] === null) result[0] = mappedAbility;
            continue;
        }

        while (fallbackNormalAbilityIndex < 5 && result[fallbackNormalAbilityIndex]) {
            fallbackNormalAbilityIndex += 1;
        }
        if (fallbackNormalAbilityIndex < 5) {
            result[fallbackNormalAbilityIndex++] = mappedAbility;
        }
    }

    return result;
}

/**
 * Apply a named canonical saved loadout to a player DTO (mutates dto in place on success).
 * @param {Object} dto - Player DTO to mutate
 * @param {string} snapshotName - Loadout snapshot name
 * @param {Object} gameData - Game data payload from buildGameDataPayload()
 * @returns {boolean} True only when the complete usable snapshot was applied
 */
export function applyLoadoutSnapshotToDTO(dto, snapshotName, gameData) {
    const snapshot = loadoutState.getUsableSnapshotByName(snapshotName);
    if (!snapshot) return false;

    const itemDetailMap = gameData.itemDetailMap || {};
    const abilityDetailMap = gameData.abilityDetailMap || {};

    // Convert canonical resolved equipment: snapshot uses itemHrid, DTO keys by equipmentDetail.type.
    // Exact/highest enhancement semantics are owned exclusively by Core Loadout State.
    const characterData = dataManager.characterData;
    const newEquipment = {};
    for (const equip of snapshot.equipment || []) {
        const itemDetail = itemDetailMap[equip.itemHrid];
        const equipType = itemDetail?.equipmentDetail?.type;
        // Manual loadout application is all-or-nothing. Missing item metadata is just as
        // unsafe as an unresolved enhancement: silently omitting that slot would simulate a
        // different loadout while reporting success.
        if (!equipType || !Number.isFinite(equip.enhancementLevel)) return false;
        newEquipment[equipType] = {
            hrid: equip.itemHrid,
            enhancementLevel: equip.enhancementLevel,
        };
    }
    dto.equipment = newEquipment;

    // Ability levels come from current character (not the snapshot)
    // Use characterAbilities (all learned) not combatUnit.combatAbilities (equipped only)
    const currentAbilityLevels = {};
    for (const ability of characterData?.characterAbilities || []) {
        if (ability?.abilityHrid) {
            currentAbilityLevels[ability.abilityHrid] = ability.level || 1;
        }
    }

    const triggerMap = {
        ...(snapshot.abilityCombatTriggersMap || {}),
        ...(snapshot.consumableCombatTriggersMap || {}),
    };

    const buildTriggers = triggerBuilder(triggerMap);

    // MWI saved loadout ability slots are 1..5 and Combat Sim uses the same ordering zero-based.
    // Preserve native holes instead of compacting saved abilities upward in the editor/DTO.
    dto.abilities = mapLoadoutAbilitiesToNativeSlots(snapshot.abilities, abilityDetailMap, (ab) => ({
        hrid: ab.abilityHrid,
        level: currentAbilityLevels[ab.abilityHrid] || 1,
        triggers: buildTriggers(ab.abilityHrid),
    }));

    dto.food = consumableSlots(snapshot.food, buildTriggers);
    dto.drinks = consumableSlots(snapshot.drinks, buildTriggers);

    return true;
}

/**
 * Compute the canonical time-based OOM percentage for one player (UI-001):
 * `actual time out of mana / simulated time * 100`. Reuses the exact same closed-plus-open-window
 * accounting already proven correct by the existing single-sim "Run Out Ratio" detail row - never
 * the historical count-based insufficient-MP-check ratio.
 * @param {Object} simResult - SimResult from runSimulation()
 * @param {string} playerHrid
 * @returns {number|null} OOM percentage (0-100), or null if there is no data for this player
 */
export function computeOomPercent(simResult, playerHrid) {
    const stat = simResult?.playerRanOutOfManaTime?.[playerHrid];
    if (!stat || !simResult.simulatedTime) return null;

    const openWindow = stat.isOutOfMana ? simResult.simulatedTime - stat.startTimeForOutOfMana : 0;
    const totalOomTime = stat.totalTimeForOutOfMana + openWindow;

    return (totalOomTime / simResult.simulatedTime) * 100;
}

/**
 * Calculate expected drops from simulation results for a specific player.
 * Uses deterministic expected-value math (no RNG rolls).
 * @param {Object} simResult - SimResult from the engine
 * @param {Object} gameData - Game data maps
 * @param {string} [playerHrid='player1'] - Which player's drop multipliers to use
 * @returns {Map<string, number>} itemHrid → expected total drop count
 */
export function calculateExpectedDrops(simResult, gameData, playerHrid = 'player1') {
    const combatMonsterDetailMap = gameData.combatMonsterDetailMap;
    // Fallback end-of-simulation snapshot, used only when kill-time context is unavailable
    // (e.g. a legacy/synthetic SimResult that never called recordMonsterKill/recordDungeonCompletion).
    const dropRateMultiplier = simResult.dropRateMultiplier[playerHrid] || 1;
    const rareFindMultiplier = simResult.rareFindMultiplier?.[playerHrid] || 1;
    const combatDropQuantity = simResult.combatDropQuantity?.[playerHrid] || 0;
    const debuffOnLevelGap = simResult.debuffOnLevelGap?.[playerHrid] || 0;
    const numberOfPlayers = simResult.numberOfPlayers || 1;
    const difficultyTier = simResult.difficultyTier || 0;

    const totalDropMap = new Map();

    if (simResult.isDungeon) {
        // Dungeons: only completion rewards, no per-monster drops
        if (simResult.dungeonsCompleted > 0) {
            const zoneHrid = simResult.zoneName;
            const actionDetailMap = gameData.actionDetailMap || {};
            const actionDetail = actionDetailMap[zoneHrid];
            const rewardDropTable = actionDetail?.combatZoneInfo?.dungeonInfo?.rewardDropTable;

            if (rewardDropTable) {
                // Kill-time-context drop quantity (CSIM-AUD-011): average this player's
                // combatDropQuantity across every completion actually recorded, instead of the
                // single end-of-run snapshot value applied to every completion regardless of when
                // a temporary buff/scroll was active.
                const dungeonContext = simResult.dungeonCompletionDropContext;
                const playerDungeonContext = dungeonContext?.byPlayer?.[playerHrid];
                const avgCombatDropQuantity =
                    playerDungeonContext && dungeonContext.count > 0
                        ? playerDungeonContext.sumCombatDropQuantity / dungeonContext.count
                        : combatDropQuantity;

                const baseChestCount = 5;
                const chestsPerCompletion = (baseChestCount / numberOfPlayers) * (1 + avgCombatDropQuantity);

                for (const drop of rewardDropTable) {
                    const baseRate = drop.dropRate + (drop.dropRatePerDifficultyTier ?? 0) * difficultyTier;
                    const adjustedRate = Math.min(1.0, Math.max(0, baseRate));
                    if (adjustedRate <= 0) continue;

                    const avgCount = (drop.minCount + drop.maxCount) / 2;
                    let expected;
                    if (adjustedRate >= 1.0) {
                        expected = simResult.dungeonsCompleted * chestsPerCompletion * avgCount;
                    } else {
                        expected = simResult.dungeonsCompleted * adjustedRate * avgCount;
                    }

                    totalDropMap.set(drop.itemHrid, (totalDropMap.get(drop.itemHrid) || 0) + expected);
                }
            }
        }
    } else {
        // Regular zones: per-monster drops from kill counts
        const monsters = Object.keys(simResult.deaths).filter((hrid) => !hrid.startsWith('player'));

        for (const monsterHrid of monsters) {
            const monsterData = combatMonsterDetailMap[monsterHrid];
            if (!monsterData) continue;

            const killCount = simResult.deaths[monsterHrid];

            // Kill-time-context multipliers (CSIM-AUD-011): average this player's multiplier
            // across every kill actually recorded for this monster, instead of the single
            // end-of-run snapshot applied retroactively to every accumulated kill.
            const killContext = simResult.killDropContext?.[monsterHrid];
            const playerKillContext = killContext?.byPlayer?.[playerHrid];
            const hasKillContext = playerKillContext && killContext.killCount > 0;
            const avgDropRateMultiplier = hasKillContext
                ? playerKillContext.sumDropRateMultiplier / killContext.killCount
                : dropRateMultiplier;
            const avgRareFindMultiplier = hasKillContext
                ? playerKillContext.sumRareFindMultiplier / killContext.killCount
                : rareFindMultiplier;
            const avgCombatDropQuantity = hasKillContext
                ? playerKillContext.sumCombatDropQuantity / killContext.killCount
                : combatDropQuantity;

            // Regular drops
            if (monsterData.dropTable) {
                for (const drop of monsterData.dropTable) {
                    if (drop.minDifficultyTier > difficultyTier) continue;

                    const tierMultiplier = 1.0 + 0.2 * difficultyTier;
                    const baseRate = drop.dropRate + (drop.dropRatePerDifficultyTier ?? 0) * difficultyTier;
                    const adjustedRate = Math.min(1.0, tierMultiplier * baseRate * avgDropRateMultiplier);
                    if (adjustedRate <= 0) continue;

                    const avgCount = (drop.minCount + drop.maxCount) / 2;
                    const expected =
                        (killCount * adjustedRate * avgCount * (1 + debuffOnLevelGap) * (1 + avgCombatDropQuantity)) /
                        numberOfPlayers;

                    totalDropMap.set(drop.itemHrid, (totalDropMap.get(drop.itemHrid) || 0) + expected);
                }
            }

            // Rare drops
            if (monsterData.rareDropTable) {
                for (const drop of monsterData.rareDropTable) {
                    if (drop.minDifficultyTier > difficultyTier) continue;

                    const adjustedRate = drop.dropRate * avgRareFindMultiplier;
                    const avgCount = (drop.minCount + (drop.maxCount ?? drop.minCount)) / 2;
                    const expected =
                        (killCount * adjustedRate * avgCount * (1 + debuffOnLevelGap) * (1 + avgCombatDropQuantity)) /
                        numberOfPlayers;

                    totalDropMap.set(drop.itemHrid, (totalDropMap.get(drop.itemHrid) || 0) + expected);
                }
            }
        }
    }

    return totalDropMap;
}

/**
 * Calculate dungeon key costs from a drop map.
 * Entry keys (1:1 with regular chests) + chest keys (1:1 with all chests).
 * @param {Map<string, number>} dropMap - itemHrid → expected count from calculateExpectedDrops
 * @param {Function} getBuyPrice - Function (itemHrid) => {value, isOutlier} to get the buy price for an item
 * @returns {Array<{itemHrid: string, name: string, count: number, unitCost: number, totalCost: number, isOutlier: boolean}>}
 */
export function calculateDungeonKeyCosts(dropMap, getBuyPrice) {
    const costs = [];
    if (!dropMap) return costs;

    const keyCounts = {};

    // Regular chests incur entry and chest keys. Refinement chests only incur chest keys.
    for (const table of [DUNGEON_ENTRY_KEYS, DUNGEON_CHEST_KEYS]) {
        for (const [chestHrid, count] of dropMap.entries()) {
            const keyHrid = table[chestHrid];
            if (keyHrid && count > 0) keyCounts[keyHrid] = (keyCounts[keyHrid] || 0) + count;
        }
    }

    for (const [keyHrid, count] of Object.entries(keyCounts)) {
        const { value: unitCost, isOutlier } = getBuyPrice(keyHrid);
        const keyDetails = dataManager.getItemDetails(keyHrid);
        costs.push({
            itemHrid: keyHrid,
            name: getItemName(keyHrid, keyDetails?.name || keyHrid.split('/').pop()),
            count,
            unitCost,
            totalCost: count * unitCost,
            isOutlier,
        });
    }

    return costs.sort((a, b) => b.totalCost - a.totalCost);
}

/**
 * Resolve the buy-side price for an item, outlier-guard aware (routes through
 * expectedValueCalculator.resolveBuySideValue instead of a raw marketAPI.getPrice lookup).
 * @param {string} itemHrid
 * @returns {{value: number, isOutlier: boolean}}
 */
function resolveBuyPrice(itemHrid) {
    const resolved = expectedValueCalculator.resolveBuySideValue(itemHrid);
    return resolved ? { value: resolved.value, isOutlier: resolved.isOutlier } : { value: 0, isOutlier: false };
}

/**
 * Price a dungeon key the way the rest of Toolasha does: under the player's key pricing setting (ask,
 * bid, or the cheaper of buying and crafting), not as a plain market buy.
 * @param {string} keyHrid
 * @returns {{value: number, isOutlier: boolean}} 0 when the key cannot be priced
 */
export function resolveKeyPrice(keyHrid) {
    const { price, isOutlier } = getKeyPriceInfo(keyHrid);
    return { value: price ?? 0, isOutlier: Boolean(isOutlier) };
}

/**
 * Calculate revenue and consumable costs from a sim result.
 * Respects the user's profitCalc_pricingMode setting. Reuses the canonical sell-side valuation +
 * market tax contract (CSIM-AUD-012) instead of a Combat-Sim-specific formula, and folds dungeon
 * key cost into its own returned totals (CSIM-AUD-014) so every caller of this shared function -
 * not just the main Results detail view, which already computes key cost separately - sees a
 * complete profit number (e.g. All-Zones' "skip worse tiers" pruning, Upgrade Advisor).
 * @param {Object} simResult - SimResult from runSimulation()
 * @param {Object} gameData - Game data payload from buildGameDataPayload()
 * @param {string} playerHrid - Player HRID to read drop multipliers and consumables for
 * @param {number} hours - Number of hours simulated
 * @returns {{ revenuePerHour: number, costPerHour: number, netPerHour: number, keyCostPerHour: number,
 *             hasMissingPrices: boolean, dropEntries: Array, consumableEntries: Array }}
 */
export function calculateSimRevenue(simResult, gameData, playerHrid, hours) {
    const drops = calculateExpectedDrops(simResult, gameData, playerHrid);
    return priceSimDrops(simResult, drops, playerHrid, hours).revenue;
}

/**
 * Value a previously computed drop map and keep the itemized key bill alongside the hourly totals.
 * @param {Object} simResult - Source run for consumable counts and dungeon mode
 * @param {Map<string,number>} dropMap - Expected drops from the same run and player
 * @param {string} playerHrid - Player HRID
 * @param {number} hours - Simulated duration
 * @returns {{revenue: Object, keys: Array}} Hourly totals and full-run itemized key costs
 */
export function priceSimDrops(simResult, dropMap, playerHrid, hours) {
    let revenuePerHour = 0;
    let hasMissingPrices = false;
    const dropEntries = [];
    for (const [itemHrid, total] of dropMap.entries()) {
        if (total <= 0) continue;
        const resolved = expectedValueCalculator.resolveSellSideValue(itemHrid);
        if (!resolved) {
            hasMissingPrices = true;
            continue;
        }
        const unitValue = resolved.needsTax ? calculatePriceAfterTax(resolved.value, MARKET_TAX) : resolved.value;
        const perHour = (total / hours) * unitValue;
        revenuePerHour += perHour;
        if (unitValue > 0) {
            const itemName = getItemName(
                itemHrid,
                dataManager.getItemDetails(itemHrid)?.name || itemHrid.split('/').pop()
            );
            dropEntries.push({
                name: itemName,
                countPerHour: total / hours,
                unitValue,
                totalValue: perHour,
                isOutlier: resolved.isOutlier,
            });
        }
    }
    dropEntries.sort((a, b) => b.totalValue - a.totalValue);

    let costPerHour = 0;
    const consumableEntries = [];
    const consumablesUsed = simResult.consumablesUsed?.[playerHrid] || {};
    for (const [itemHrid, count] of Object.entries(consumablesUsed)) {
        const { value: unitCost, isOutlier } = resolveBuyPrice(itemHrid);
        const perHour = (count / hours) * unitCost;
        costPerHour += perHour;
        if (unitCost > 0) {
            const itemName = getItemName(
                itemHrid,
                dataManager.getItemDetails(itemHrid)?.name || itemHrid.split('/').pop()
            );
            consumableEntries.push({
                name: itemName,
                countPerHour: count / hours,
                unitCost,
                totalCost: perHour,
                isOutlier,
            });
        }
    }

    let keyCostPerHour = 0;
    const keys = simResult.isDungeon ? calculateDungeonKeyCosts(dropMap, resolveKeyPrice) : [];
    for (const key of keys) keyCostPerHour += key.totalCost / hours;
    costPerHour += keyCostPerHour;

    const revenue = {
        revenuePerHour,
        costPerHour,
        netPerHour: revenuePerHour - costPerHour,
        keyCostPerHour,
        hasMissingPrices,
        dropEntries,
        consumableEntries,
    };
    return { revenue, keys };
}

/**
 * Find all zone×tier combinations that drop the specified item.
 * Checks regular zone monster drop tables and dungeon reward drop tables.
 * @param {string} itemHrid - e.g. '/items/soul_hunter_crossbow'
 * @param {Object} gameData - Game data payload from buildGameDataPayload()
 * @returns {Array<{zoneHrid: string, difficultyTier: number, name: string}>} Sorted by sortIndex then tier
 */
export function getZonesThatDropItem(itemHrid, gameData) {
    const { actionDetailMap, combatMonsterDetailMap } = gameData;
    if (!actionDetailMap || !combatMonsterDetailMap) return [];

    const results = [];

    for (const [hrid, action] of Object.entries(actionDetailMap)) {
        if (action.type !== '/action_types/combat') continue;

        const maxDifficulty = action.maxDifficulty || 0;
        const isDungeon = action.combatZoneInfo?.isDungeon || false;

        if (isDungeon) {
            // Dungeon: item comes from the reward drop table (same table for all tiers)
            const rewardDropTable = action.combatZoneInfo?.dungeonInfo?.rewardDropTable;
            if (rewardDropTable?.some((drop) => drop.itemHrid === itemHrid)) {
                for (let tier = 0; tier <= maxDifficulty; tier++) {
                    results.push({ zoneHrid: hrid, difficultyTier: tier, name: action.name });
                }
            }
        } else {
            // Regular zone: check each monster's drop table and rare drop table
            const spawns = action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || [];
            const bossSpawns = action.combatZoneInfo?.fightInfo?.bossSpawns || [];
            const validTiers = new Set();

            for (const spawn of [...spawns, ...bossSpawns]) {
                const monster = combatMonsterDetailMap[spawn.combatMonsterHrid];
                if (!monster) continue;

                for (const table of [monster.dropTable, monster.rareDropTable]) {
                    for (const drop of table || []) {
                        if (drop.itemHrid !== itemHrid) continue;
                        for (let tier = drop.minDifficultyTier || 0; tier <= maxDifficulty; tier++)
                            validTiers.add(tier);
                    }
                }
            }

            for (const tier of validTiers) {
                results.push({ zoneHrid: hrid, difficultyTier: tier, name: action.name });
            }
        }
    }

    results.sort((a, b) => {
        const aSortIndex = actionDetailMap[a.zoneHrid]?.sortIndex ?? 0;
        const bSortIndex = actionDetailMap[b.zoneHrid]?.sortIndex ?? 0;
        if (aSortIndex !== bSortIndex) return aSortIndex - bSortIndex;
        return a.difficultyTier - b.difficultyTier;
    });

    return results;
}
