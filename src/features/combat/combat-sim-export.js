/**
 * Combat Simulator Export Module
 * Constructs player data in Shykai Combat Simulator format
 *
 * Exports character data for solo or party simulation testing
 */

import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import { COMBAT_SHRINE_HRIDS, getCombatGuildBuffHridForShrine } from '../../utils/combat-constants.js';
import { sortCombatAbilities } from '../../utils/combat-abilities.js';

/**
 * Build the Shykai/Szerra "guildCombatBuffLevels" object ({force, tempo, spirit, rarity,
 * scholar}) for the current character. Reads shrine evidence directly off the passed-in
 * characterObj/clientObj rather than dataManager's live characterGuildBuffMap/guildBuildingLevelMap
 * (mirrors combat-sim-adapter.js's buildPlayerDTO) so this also works when re-derived from
 * GM-stored data on the Shykai/Szerra page itself, where those live maps are empty.
 * @param {Object} clientObj
 * @param {Object} characterObj
 * @returns {Object}
 */
function buildSelfGuildCombatBuffLevels(clientObj, characterObj) {
    const guildBuffDetailMap = clientObj?.guildBuffDetailMap || {};
    const characterGuildBuffMap = characterObj.characterGuildBuffMap || {};
    const guildBuildingLevelMap = characterObj.guildBuildingLevelMap || {};
    const levels = { force: 0, tempo: 0, spirit: 0, rarity: 0, scholar: 0 };

    for (const shrineHrid of COMBAT_SHRINE_HRIDS) {
        const combatBuffHrid = getCombatGuildBuffHridForShrine(shrineHrid, guildBuffDetailMap);
        if (!combatBuffHrid) continue;
        const purchasedLevel = characterGuildBuffMap[combatBuffHrid]?.level || 0;
        const unlockedCap = guildBuildingLevelMap[shrineHrid] || 0;
        levels[shrineHrid.split('/').pop()] = Math.min(purchasedLevel, unlockedCap);
    }

    return levels;
}

/**
 * Same as buildSelfGuildCombatBuffLevels, but for a shared party-member profile, which only
 * exposes a teammate's purchased shrine levels via profile.profile.guildBuffLevelMap - there is no
 * unlocked-cap evidence for a teammate's guild, so unlike self this is not clamped.
 * @param {Object} clientObj
 * @param {Object} profile
 * @returns {Object}
 */
function buildPartyGuildCombatBuffLevels(clientObj, profile) {
    const guildBuffDetailMap = clientObj?.guildBuffDetailMap || {};
    const guildBuffLevelMap = profile.profile?.guildBuffLevelMap || {};
    const levels = { force: 0, tempo: 0, spirit: 0, rarity: 0, scholar: 0 };

    for (const shrineHrid of COMBAT_SHRINE_HRIDS) {
        const combatBuffHrid = getCombatGuildBuffHridForShrine(shrineHrid, guildBuffDetailMap);
        if (!combatBuffHrid) continue;
        const level = guildBuffLevelMap[combatBuffHrid];
        if (Number.isFinite(level) && level > 0) {
            levels[shrineHrid.split('/').pop()] = level;
        }
    }

    return levels;
}

function readGmSnapshot(key, fallback = null) {
    if (typeof GM_getValue === 'undefined') return fallback;
    try {
        const raw = GM_getValue(key, null);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

/**
 * Get character data from dataManager (in-memory, always current).
 * Falls back to GM storage when running on the Shykai page (dataManager is empty cross-domain).
 * @returns {Object|null}
 */
export function getCharacterData() {
    const data = dataManager.characterData;
    if (data) return data;
    // Cross-domain fallback: read from GM storage (saved by game page)
    const saved = readGmSnapshot('toolasha_init_character_data');
    if (saved !== null) return saved;
    console.error('[Combat Sim Export] No character data found. Please refresh game page.');
    return null;
}

/**
 * Get battle data from dataManager (null if not in combat).
 * Falls back to GM storage when running on the Shykai page.
 * @returns {Object|null}
 */
export function getBattleData() {
    if (dataManager.battleData) return dataManager.battleData;
    return readGmSnapshot('toolasha_new_battle');
}

/**
 * Get init_client_data from dataManager (in-memory, always current).
 * Falls back to GM storage when running on the Shykai page.
 * @returns {Object|null}
 */
export function getClientData() {
    const data = dataManager.getInitClientData();
    if (data) return data;
    return readGmSnapshot('toolasha_init_client_data');
}

/**
 * Get profile list from IndexedDB (cross-session) with GM storage fallback (cross-domain for Shykai).
 * @returns {Promise<Array>}
 */
export async function getProfileList() {
    if (storage.available) {
        try {
            const list = await storage.getJSON('profile_list', 'combatExport', null);
            if (list && list.length > 0) return list;
        } catch (error) {
            console.error('[Combat Sim Export] Failed to get profile list from IndexedDB:', error);
        }
    }
    // Cross-domain fallback: read from GM storage (saved by game page)
    return readGmSnapshot('toolasha_profile_list', []);
}

function exportEquipment(item, itemLocationHrid) {
    return { itemLocationHrid, itemHrid: item.itemHrid, enhancementLevel: item.enhancementLevel || 0 };
}

function createPlayer() {
    const playerObj = {
        player: {
            attackLevel: 1,
            magicLevel: 1,
            meleeLevel: 1,
            rangedLevel: 1,
            defenseLevel: 1,
            staminaLevel: 1,
            intelligenceLevel: 1,
            equipment: [],
        },
        food: { '/action_types/combat': [] },
        drinks: { '/action_types/combat': [] },
        abilities: [],
        triggerMap: {},
        houseRooms: {},
    };
    for (let i = 0; i < 3; i++) {
        playerObj.food['/action_types/combat'][i] = { itemHrid: '' };
        playerObj.drinks['/action_types/combat'][i] = { itemHrid: '' };
    }
    for (let i = 0; i < 5; i++) {
        playerObj.abilities[i] = { abilityHrid: '', level: 1 };
    }
    return playerObj;
}

function packAbilities(slots, orderedCombatAbilities, abilityDetails) {
    let normalAbilityIndex = 1;

    for (let i = 0; i < orderedCombatAbilities.length; i++) {
        const ability = orderedCombatAbilities[i];
        if (!ability?.abilityHrid) continue;

        let isSpecial;
        if (abilityDetails) {
            isSpecial = abilityDetails[ability.abilityHrid]?.isSpecialAbility || false;
        } else {
            // Cross-domain fallback: treat first entry as special when kit is full-sized
            isSpecial = i === 0 && orderedCombatAbilities.length >= 4;
        }

        if (isSpecial) {
            slots[0] = { abilityHrid: ability.abilityHrid, level: ability.level || 1 };
        } else if (normalAbilityIndex < 5) {
            slots[normalAbilityIndex++] = {
                abilityHrid: ability.abilityHrid,
                level: ability.level || 1,
            };
        }
    }
}

function addHouseAndAchievements(playerObj, character) {
    for (const house of Object.values(character?.characterHouseRoomMap || {})) {
        playerObj.houseRooms[house.houseRoomHrid] = house.level;
    }

    playerObj.achievements = {};
    if (character?.characterAchievements) {
        for (const achievement of character.characterAchievements) {
            if (achievement.achievementHrid && achievement.isCompleted) {
                playerObj.achievements[achievement.achievementHrid] = true;
            }
        }
    }
}

/**
 * Construct player export object from own character data
 * @param {Object} characterObj - Character data from init_character_data
 * @param {Object} clientObj - Client data (optional)
 * @returns {Object} Player export object
 */
export function constructSelfPlayer(characterObj, clientObj) {
    const playerObj = createPlayer();
    for (const skill of characterObj.characterSkills || []) {
        const skillName = skill.skillHrid.split('/').pop();
        if (skillName && playerObj.player[skillName + 'Level'] !== undefined) {
            playerObj.player[skillName + 'Level'] = skill.level;
        }
    }

    // Extract equipped items — prefer the always-current characterEquipment Map
    // (updated on every items_updated WS message) over the characterItems array
    // which can lose enhancementLevel when items are swapped mid-session.
    const equipmentMap = dataManager.characterEquipment;
    if (equipmentMap && equipmentMap.size > 0) {
        for (const [locationHrid, item] of equipmentMap) {
            playerObj.player.equipment.push(exportEquipment(item, locationHrid));
        }
    } else if (Array.isArray(characterObj.characterItems)) {
        // Fallback: array format (cross-domain or Map not yet populated)
        for (const item of characterObj.characterItems) {
            if (item.itemLocationHrid && !item.itemLocationHrid.includes('/item_locations/inventory')) {
                playerObj.player.equipment.push(exportEquipment(item, item.itemLocationHrid));
            }
        }
    } else if (characterObj.characterEquipment) {
        // Fallback: object format (cross-domain Shykai page)
        for (const key in characterObj.characterEquipment) {
            const item = characterObj.characterEquipment[key];
            playerObj.player.equipment.push(exportEquipment(item, item.itemLocationHrid));
        }
    }

    for (const [type, slots] of [
        ['food', characterObj.actionTypeFoodSlotsMap?.['/action_types/combat']],
        ['drinks', characterObj.actionTypeDrinkSlotsMap?.['/action_types/combat']],
    ]) {
        if (!Array.isArray(slots)) continue;
        slots.forEach((item, i) => {
            if (i < 3 && item?.itemHrid) playerObj[type]['/action_types/combat'][i] = { itemHrid: item.itemHrid };
        });
    }

    // Extract equipped abilities from combatUnit.combatAbilities (the live equipped state).
    // When abilityDetailMap is available (game page), use isSpecialAbility for precise detection.
    // On Shykai (cross-domain, no clientObj), fall back to the convention that combatAbilities[0]
    // is the special/aura ability when 4 or more abilities are present.
    // combatUnit.combatAbilities itself carries no slotNumber, so normal-slot order is resolved
    // against characterAbilities (the full learned-ability catalog, which does), matching Metz's
    // own export script - without this, normal slots 1-4 would be ordered however the game
    // happened to send combatUnit.combatAbilities, which is not guaranteed to be slot order.
    const combatAbilities = characterObj.combatUnit?.combatAbilities || [];
    const slotNumberByHrid = {};
    for (const ability of characterObj.characterAbilities || []) {
        if (ability?.abilityHrid) slotNumberByHrid[ability.abilityHrid] = ability.slotNumber;
    }
    const orderedCombatAbilities = sortCombatAbilities(combatAbilities, slotNumberByHrid);
    packAbilities(playerObj.abilities, orderedCombatAbilities, clientObj?.abilityDetailMap);

    playerObj.triggerMap = {
        ...(characterObj.abilityCombatTriggersMap || {}),
        ...(characterObj.consumableCombatTriggersMap || {}),
    };

    addHouseAndAchievements(playerObj, characterObj);
    playerObj.guildCombatBuffLevels = buildSelfGuildCombatBuffLevels(clientObj, characterObj);

    return playerObj;
}

/**
 * Construct party member data from profile share
 * @param {Object} profile - Profile data from profile_shared message
 * @param {Object} clientObj - Client data (optional)
 * @param {Object} battleObj - Battle data (optional, for consumables)
 * @returns {Object} Player export object
 */
export function constructPartyPlayer(profile, clientObj, battleObj) {
    const playerObj = createPlayer();
    for (const skill of profile.profile?.characterSkills || []) {
        const skillName = skill.skillHrid?.split('/').pop();
        if (skillName && playerObj.player[skillName + 'Level'] !== undefined) {
            playerObj.player[skillName + 'Level'] = skill.level || 1;
        }
    }

    if (profile.profile?.wearableItemMap) {
        for (const key in profile.profile.wearableItemMap) {
            const item = profile.profile.wearableItemMap[key];
            playerObj.player.equipment.push(exportEquipment(item, item.itemLocationHrid));
        }
    }

    // Get consumables from battle data if available
    let battlePlayer = null;
    if (battleObj?.players) {
        battlePlayer = battleObj.players.find((p) => p.character?.id === profile.characterID);
    }

    // Without battle data, profile trigger keys identify the equipped consumables.
    const consumables = battlePlayer?.combatConsumables
        ? battlePlayer.combatConsumables.map((item) => item.itemHrid)
        : Object.keys(profile.profile?.consumableCombatTriggersMap || {});
    let foodIndex = 0;
    let drinkIndex = 0;
    consumables.forEach((itemHrid) => {
        const isDrink =
            itemHrid.includes('/drinks/') ||
            itemHrid.includes('coffee') ||
            clientObj?.itemDetailMap?.[itemHrid]?.categoryHrid === '/item_categories/drink';

        if (isDrink && drinkIndex < 3) {
            playerObj.drinks['/action_types/combat'][drinkIndex++] = { itemHrid };
        } else if (!isDrink && foodIndex < 3) {
            playerObj.food['/action_types/combat'][foodIndex++] = { itemHrid };
        }
    });

    // Sort by slotNumber first (each row carries its own, unlike combatUnit.combatAbilities above)
    // so normal-slot order matches the game's actual slot assignment, not raw message order.
    const equippedAbilities = [...(profile.profile?.equippedAbilities || [])].sort((a, b) => {
        const slotA = a?.slotNumber;
        const slotB = b?.slotNumber;
        if (slotA == null || slotB == null) return 0;
        return slotA - slotB;
    });
    packAbilities(playerObj.abilities, equippedAbilities, clientObj?.abilityDetailMap);

    // Extract trigger maps (prefer battle data, fallback to profile)
    playerObj.triggerMap = {
        ...(battlePlayer?.abilityCombatTriggersMap || profile.profile?.abilityCombatTriggersMap || {}),
        ...(battlePlayer?.consumableCombatTriggersMap || profile.profile?.consumableCombatTriggersMap || {}),
    };

    addHouseAndAchievements(playerObj, profile.profile);
    playerObj.guildCombatBuffLevels = buildPartyGuildCombatBuffLevels(clientObj, profile);

    return playerObj;
}

/**
 * Construct full export object (solo or party)
 * @param {string|null} externalProfileId - Optional profile ID (for viewing other players' profiles)
 * @param {boolean} singlePlayerFormat - If true, returns player object instead of multi-player format
 * @returns {Object} Export object with player data, IDs, positions, and zone info
 */
export async function constructExportObject(externalProfileId = null, singlePlayerFormat = false) {
    const characterObj = getCharacterData();
    if (!characterObj) {
        return null;
    }

    const clientObj = getClientData();
    const battleObj = getBattleData();
    const profileList = await getProfileList();

    // Blank player template (as string, like MCS)
    const BLANK =
        '{"player":{"attackLevel":1,"magicLevel":1,"meleeLevel":1,"rangedLevel":1,"defenseLevel":1,"staminaLevel":1,"intelligenceLevel":1,"equipment":[]},"food":{"/action_types/combat":[{"itemHrid":""},{"itemHrid":""},{"itemHrid":""}]},"drinks":{"/action_types/combat":[{"itemHrid":""},{"itemHrid":""},{"itemHrid":""}]},"abilities":[{"abilityHrid":"","level":1},{"abilityHrid":"","level":1},{"abilityHrid":"","level":1},{"abilityHrid":"","level":1},{"abilityHrid":"","level":1}],"triggerMap":{},"zone":"/actions/combat/fly","houseRooms":{"/house_rooms/dairy_barn":0,"/house_rooms/garden":0,"/house_rooms/log_shed":0,"/house_rooms/forge":0,"/house_rooms/workshop":0,"/house_rooms/sewing_parlor":0,"/house_rooms/kitchen":0,"/house_rooms/brewery":0,"/house_rooms/laboratory":0,"/house_rooms/observatory":0,"/house_rooms/dining_room":0,"/house_rooms/library":0,"/house_rooms/dojo":0,"/house_rooms/gym":0,"/house_rooms/armory":0,"/house_rooms/archery_range":0,"/house_rooms/mystical_study":0},"achievements":{},"guildCombatBuffLevels":{"force":0,"tempo":0,"spirit":0,"rarity":0,"scholar":0}}';

    // Check if exporting another player's profile
    if (externalProfileId && externalProfileId !== characterObj.character.id) {
        const profile = profileList.find((p) => p.characterID === externalProfileId);

        if (!profile) {
            console.error('[Combat Sim Export] Profile not found for:', externalProfileId);
            return null; // Profile not in cache
        }

        const playerObj = constructPartyPlayer(profile, clientObj, battleObj);

        // If single-player format requested, return player object directly
        if (singlePlayerFormat) {
            // Add required fields for solo format
            playerObj.name = profile.characterName;
            playerObj.zone = '/actions/combat/fly';

            return {
                exportObj: playerObj,
                playerIDs: [profile.characterName, 'Player 2', 'Player 3', 'Player 4', 'Player 5'],
                importedPlayerPositions: [true, false, false, false, false],
                zone: '/actions/combat/fly',
                isZoneDungeon: false,
                difficultyTier: 0,
                isParty: false,
            };
        }

        // Multi-player format (for auto-import storage)
        const exportObj = {};
        exportObj[1] = JSON.stringify(playerObj);

        for (let i = 2; i <= 5; i++) {
            exportObj[i] = BLANK;
        }

        return {
            exportObj,
            playerIDs: [profile.characterName, 'Player 2', 'Player 3', 'Player 4', 'Player 5'],
            importedPlayerPositions: [true, false, false, false, false],
            zone: '/actions/combat/fly',
            isZoneDungeon: false,
            difficultyTier: 0,
            isParty: false,
        };
    }

    const exportObj = {};
    for (let i = 1; i <= 5; i++) {
        exportObj[i] = BLANK;
    }

    const playerIDs = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'];
    const importedPlayerPositions = [false, false, false, false, false];
    let zone = '/actions/combat/fly';
    let isZoneDungeon = false;
    let difficultyTier = 0;
    let isParty = false;
    let yourSlotIndex = 1; // Track which slot contains YOUR data (for party mode)

    const hasParty = characterObj.partyInfo?.partySlotMap;

    if (!hasParty) {
        exportObj[1] = JSON.stringify(constructSelfPlayer(characterObj, clientObj));
        playerIDs[0] = characterObj.character?.name || 'Player 1';
        importedPlayerPositions[0] = true;

        // Get current combat zone and tier
        for (const action of characterObj.characterActions || []) {
            if (action && action.actionHrid.includes('/actions/combat/')) {
                zone = action.actionHrid;
                difficultyTier = action.difficultyTier || 0;
                isZoneDungeon = clientObj?.actionDetailMap?.[action.actionHrid]?.combatZoneInfo?.isDungeon || false;
                break;
            }
        }
    } else {
        let slotIndex = 1;
        for (const member of Object.values(characterObj.partyInfo.partySlotMap)) {
            if (member.characterID) {
                if (member.characterID === characterObj.character.id) {
                    yourSlotIndex = slotIndex;
                    exportObj[slotIndex] = JSON.stringify(constructSelfPlayer(characterObj, clientObj));
                    playerIDs[slotIndex - 1] = characterObj.character.name;
                    importedPlayerPositions[slotIndex - 1] = true;
                } else {
                    // Party member - try to get from profile list
                    const profile = profileList.find((p) => p.characterID === member.characterID);
                    if (profile) {
                        exportObj[slotIndex] = JSON.stringify(constructPartyPlayer(profile, clientObj, battleObj));
                        playerIDs[slotIndex - 1] = profile.characterName;
                        importedPlayerPositions[slotIndex - 1] = true;
                    } else {
                        console.warn(
                            '[Combat Sim Export] No profile found for party member',
                            member.characterID,
                            '- profiles have:',
                            profileList.map((p) => p.characterID)
                        );
                        playerIDs[slotIndex - 1] = 'Open profile in game';
                    }
                }
                slotIndex++;
            }
        }

        // Only enable party (5-slot) mode in the sim when the party is full (5 players).
        // Smaller parties fit within the sim's default 3-slot mode without needing dungeon toggle.
        isParty = slotIndex - 1 === 5;

        // Get party zone and tier
        zone = characterObj.partyInfo?.party?.actionHrid || '/actions/combat/fly';
        difficultyTier = characterObj.partyInfo?.party?.difficultyTier || 0;
        isZoneDungeon = clientObj?.actionDetailMap?.[zone]?.combatZoneInfo?.isDungeon || false;
    }

    // If single-player format requested, return just the player object
    if (singlePlayerFormat && exportObj[yourSlotIndex]) {
        const playerObj = JSON.parse(exportObj[yourSlotIndex]);

        // Add required fields for solo format
        playerObj.name = playerIDs[yourSlotIndex - 1];
        playerObj.zone = zone;

        return {
            exportObj: playerObj, // Single player object instead of multi-player format
            playerIDs,
            importedPlayerPositions,
            zone,
            isZoneDungeon,
            difficultyTier,
            isParty: false, // Single player export is never party format
        };
    }

    return {
        exportObj,
        playerIDs,
        importedPlayerPositions,
        zone,
        isZoneDungeon,
        difficultyTier,
        isParty,
    };
}
