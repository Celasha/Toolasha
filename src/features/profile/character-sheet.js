/**
 * Serialize cached MWI character data for https://tib-san.gitlab.io/mwi-character-sheet/.
 * The fixed field and slot order is part of the urpt URL format.
 */
const SKILL_ORDER = ['combat', 'stamina', 'intelligence', 'attack', 'defense', 'melee', 'ranged', 'magic'];
const EQUIPMENT_ORDER = [
    'back',
    'head',
    'trinket',
    'main_hand',
    'body',
    'off_hand',
    'hands',
    'legs',
    'pouch',
    'feet',
    'neck',
    'earrings',
    'ring',
    'charm',
];
const HOUSING_ORDER = ['dining_room', 'library', 'dojo', 'armory', 'gym', 'archery_range', 'mystical_study'];
const ACH_ORDER = ['Beginner', 'Novice', 'Adept', 'Veteran', 'Elite', 'Champion'];

function countTier(counts, tierHrid) {
    if (!tierHrid) return;
    const tier = tierHrid.replace('/achievement_tiers/', '');
    const name = tier.charAt(0).toUpperCase() + tier.slice(1);
    counts[name] = (counts[name] || 0) + 1;
}
/**
 * Build character sheet segments from cached character data
 * @param {Object} characterData - Character data from dataManager or profile cache
 * @param {Object} clientData - Init client data for lookups
 * @param {Object} consumablesData - Optional character data containing consumables (for profile_shared data)
 * @param {number} combatScore - Optional combat score to include in the URL
 * @returns {Object} Character sheet segments
 */
export function buildSegmentsFromCharacterData(characterData, clientData, consumablesData = null, combatScore = null) {
    if (!characterData) {
        throw new Error('Character data is required');
    }

    const dataForConsumables = consumablesData || characterData;

    const character = characterData.sharableCharacter || characterData;
    const name = character.name || 'Player';

    // Equipped cosmetics override the sharable character defaults.
    let avatar = 'person_default';
    let outfit = 'tshirt_default';
    let nameIcon = '';
    let nameColor = '';

    // Extract from sharableCharacter object (profile_shared data)
    if (character.avatarHrid) {
        avatar = character.avatarHrid.replace('/avatars/', '');
    }
    if (character.avatarOutfitHrid) {
        outfit = character.avatarOutfitHrid.replace('/avatar_outfits/', '');
    }
    if (character.chatIconHrid) {
        nameIcon = character.chatIconHrid.replace('/chat_icons/', '');
    }

    // Try to get avatar/outfit from character items
    if (characterData.characterItems) {
        for (const item of characterData.characterItems) {
            if (item.itemLocationHrid === '/item_locations/avatar') {
                avatar = item.itemHrid.replace('/items/', '');
            } else if (item.itemLocationHrid === '/item_locations/outfit') {
                outfit = item.itemHrid.replace('/items/', '');
            } else if (item.itemLocationHrid === '/item_locations/chat_icon') {
                nameIcon = item.itemHrid.replace('/items/', '');
            }
        }
    }
    // Check wearableItemMap (for profile_shared data)
    else if (characterData.wearableItemMap) {
        if (characterData.wearableItemMap['/item_locations/avatar']) {
            avatar = characterData.wearableItemMap['/item_locations/avatar'].itemHrid.replace('/items/', '');
        }
        if (characterData.wearableItemMap['/item_locations/outfit']) {
            outfit = characterData.wearableItemMap['/item_locations/outfit'].itemHrid.replace('/items/', '');
        }
        if (characterData.wearableItemMap['/item_locations/chat_icon']) {
            nameIcon = characterData.wearableItemMap['/item_locations/chat_icon'].itemHrid.replace('/items/', '');
        }
    }

    if (character.chatBorderColorHrid) {
        nameColor = character.chatBorderColorHrid.replace('/chat_border_colors/', '');
    }

    const general = [
        name,
        avatar,
        outfit,
        nameIcon,
        nameColor,
        combatScore ? Math.round(combatScore * 100) / 100 : '',
    ].join(',');

    const skillMap = {};
    if (characterData.characterSkills) {
        for (const skill of characterData.characterSkills) {
            const skillName = skill.skillHrid.replace('/skills/', '');
            skillMap[skillName] = skill.level || 0;
        }
    }

    const skills = SKILL_ORDER.map((skill) => skillMap[skill] || '').join(',');

    const equipmentSlots = {};
    const items = characterData.characterItems || Object.values(characterData.wearableItemMap || {});
    for (const item of items) {
        const location = item.itemLocationHrid;
        if (!location) continue;
        // Owned inventory also includes unequipped items. Only shared profiles support item locations here.
        if (characterData.characterItems && !location.startsWith('/equipment_types/')) continue;
        const match = location.match(/^\/(?:equipment_types|item_locations)\/([^/]+)$/);
        if (!match) continue;
        const slot = match[1] === 'two_hand' ? 'main_hand' : match[1];
        if (!EQUIPMENT_ORDER.includes(slot)) continue;
        const itemId = item.itemHrid.replace('/items/', '');
        equipmentSlots[slot] = `${itemId}.${item.enhancementLevel > 0 ? item.enhancementLevel : ''}`;
    }
    const equipment = EQUIPMENT_ORDER.map((slot) => equipmentSlots[slot] || '').join(',');

    const abilitySlots = new Array(8).fill('');

    const abilities = characterData.equippedAbilities || characterData.combatUnit?.combatAbilities;
    if (abilities) {
        // Separate special and normal abilities
        let specialAbility = null;
        const normalAbilities = [];

        for (const ability of abilities) {
            if (!ability || !ability.abilityHrid) continue;

            if (clientData?.abilityDetailMap && !clientData.abilityDetailMap[ability.abilityHrid]) {
                console.error(`[CharacterSheet] Ability not found in abilityDetailMap: ${ability.abilityHrid}`);
            }
            const isSpecial = clientData?.abilityDetailMap?.[ability.abilityHrid]?.isSpecialAbility || false;

            if (isSpecial) {
                specialAbility = ability;
            } else {
                normalAbilities.push(ability);
            }
        }

        // The sheet lists up to four normal abilities before the special ability.
        const orderedAbilities = normalAbilities.slice(0, 4);
        if (specialAbility) {
            orderedAbilities.push(specialAbility);
        }

        orderedAbilities.forEach((ability, i) => {
            const abilityId = ability.abilityHrid.replace('/abilities/', '');
            const level = ability.level || 1;
            abilitySlots[i] = `${abilityId}.${level}`;
        });
    }

    const abilitiesStr = abilitySlots.join(',');

    const foodSlots = dataForConsumables.actionTypeFoodSlotsMap?.['/action_types/combat'];
    const drinkSlots = dataForConsumables.actionTypeDrinkSlotsMap?.['/action_types/combat'];
    const food = formatFoodData(foodSlots, drinkSlots);

    const housing = HOUSING_ORDER.map(
        (key) => characterData.characterHouseRoomMap?.[`/house_rooms/${key}`]?.level || ''
    ).join(',');
    const achievementFlags = new Array(ACH_ORDER.length).fill('0');

    if (characterData.characterAchievements && clientData?.achievementDetailMap) {
        const tierCounts = {};

        // Count completed achievements by tier
        // characterAchievements only has achievementHrid and isCompleted
        // Need to look up tierHrid from achievementDetailMap
        for (const achievement of characterData.characterAchievements) {
            if (!achievement.isCompleted || !achievement.achievementHrid) {
                continue;
            }

            const achDetails = clientData.achievementDetailMap[achievement.achievementHrid];
            countTier(tierCounts, achDetails?.tierHrid);
        }

        // Count total achievements per tier from achievementDetailMap
        const tierTotals = {};
        for (const achData of Object.values(clientData.achievementDetailMap)) {
            countTier(tierTotals, achData.tierHrid);
        }

        // Set flags: 1 if tier is complete (have === total), 0 otherwise
        ACH_ORDER.forEach((tier, i) => {
            const have = tierCounts[tier] || 0;
            const total = tierTotals[tier] || 0;
            achievementFlags[i] = have > 0 && have === total ? '1' : '0';
        });
    }

    const achievements = achievementFlags.join('');

    return {
        general,
        skills,
        equipment,
        abilities: abilitiesStr,
        food,
        housing,
        achievements,
    };
}

export function buildUrptString(segments) {
    if (!segments) throw new Error('Segments are required to build urpt');
    const { general, skills, equipment, abilities, food, housing, achievements } = segments;
    return [general, skills, equipment, abilities, food, housing, achievements].join(';');
}

/**
 * Format food and drink data for character sheet
 * @param {Array} foodSlots - Array of food items from actionTypeFoodSlotsMap
 * @param {Array} drinkSlots - Array of drink items from actionTypeDrinkSlotsMap
 * @returns {string} Comma-separated list of 6 item IDs (food 1-3, drink 1-3)
 */
export function formatFoodData(foodSlots, drinkSlots) {
    const slots = new Array(6).fill('');

    function fill(items, offset) {
        if (!Array.isArray(items)) return;
        items.slice(0, 3).forEach((item, i) => {
            if (item?.itemHrid) slots[offset + i] = item.itemHrid.replace('/items/', '');
        });
    }
    fill(foodSlots, 0);
    fill(drinkSlots, 3);

    return slots.join(',');
}

/**
 * Build a render URL from cached character and client data.
 * @param {Element|null} _modal - Unused positional argument retained for callers
 * @param {string} baseUrl - Base URL for character sheet
 * @param {Object} characterData - Character data from cache
 * @param {Object} clientData - Init client data for lookups
 * @param {Object} consumablesData - Optional character data containing consumables (for profile_shared data)
 * @param {number} combatScore - Optional combat score to include in the URL
 * @returns {string} Character sheet URL
 */
export function buildCharacterSheetLink(
    _modal = null,
    baseUrl = 'https://tib-san.gitlab.io/mwi-character-sheet/',
    characterData = null,
    clientData = null,
    consumablesData = null,
    combatScore = null
) {
    if (!characterData || !clientData) {
        throw new Error('Character data and client data are required (DOM parsing not implemented)');
    }
    const segments = buildSegmentsFromCharacterData(characterData, clientData, consumablesData, combatScore);

    const urpt = buildUrptString(segments);
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return `${base}?urpt=${urpt}`;
}
