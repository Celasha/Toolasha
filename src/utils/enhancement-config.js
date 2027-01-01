/**
 * Enhancement Configuration Manager
 *
 * Combines auto-detected enhancing parameters with manual overrides from settings.
 * Provides single source of truth for enhancement simulator inputs.
 */

import config from '../core/config.js';
import dataManager from '../core/data-manager.js';
import {
    detectEnhancingGear,
    detectEnhancingTeas,
    getEnhancingTeaLevelBonus,
    getEnhancingTeaSpeedBonus,
} from './enhancement-gear-detector.js';
import { getEnhancementMultiplier } from './enhancement-multipliers.js';
import { combineExperienceMultiplier } from './experience-multiplier.js';
import { getSkillingTalismanEffects } from './talisman-effects.js';
import { getWornTalismans } from './action-context.js';

const ENHANCER_TIERS = {
    cheese: '/items/cheese_enhancer',
    verdant: '/items/verdant_enhancer',
    azure: '/items/azure_enhancer',
    burble: '/items/burble_enhancer',
    crimson: '/items/crimson_enhancer',
    rainbow: '/items/rainbow_enhancer',
    holy: '/items/holy_enhancer',
    celestial: '/items/celestial_enhancer',
};
const CAPE_TIERS = {
    normal: '/items/chance_cape',
    refined: '/items/chance_cape_refined',
};
const CHARM_TIERS = {
    trainee: '/items/trainee_enhancing_charm',
    basic: '/items/basic_enhancing_charm',
    advanced: '/items/advanced_enhancing_charm',
    expert: '/items/expert_enhancing_charm',
    master: '/items/master_enhancing_charm',
    grandmaster: '/items/grandmaster_enhancing_charm',
};
const FIXED_GEAR = {
    gloves: '/items/enchanted_gloves',
    top: '/items/enhancers_top',
    bottoms: '/items/enhancers_bottoms',
    guzzling: '/items/guzzling_pouch',
};
const NECK_TIERS = {
    philo: '/items/philosophers_necklace',
    speed: '/items/necklace_of_speed',
};
const RING_TIERS = {
    philo: '/items/philosophers_ring',
    rarefind: '/items/ring_of_rare_find',
};
const EARRING_TIERS = {
    philo: '/items/philosophers_earrings',
    rarefind: '/items/earrings_of_rare_find',
};

const TIERED_GEAR = {
    enhancer: ENHANCER_TIERS,
    neck: NECK_TIERS,
    ring: RING_TIERS,
    earring: EARRING_TIERS,
    cape: CAPE_TIERS,
    charm: CHARM_TIERS,
};

const GEAR_BY_HRID = new Map();
for (const [slot, tiers] of Object.entries(TIERED_GEAR)) {
    for (const [tier, hrid] of Object.entries(tiers)) GEAR_BY_HRID.set(hrid, { slot, tier });
}
for (const [slot, hrid] of Object.entries(FIXED_GEAR)) GEAR_BY_HRID.set(hrid, { slot });

function getTeaWisdom(drinkSlots, itemDetailMap, drinkConcentration) {
    let baseTeaWisdom = 0;
    for (const drink of drinkSlots || []) {
        if (!drink?.itemHrid) continue;
        const buffs = itemDetailMap[drink.itemHrid]?.consumableDetail?.buffs;
        const wisdomBuff = buffs?.find((buff) => buff.typeHrid === '/buff_types/wisdom');
        if (wisdomBuff?.flatBoost) baseTeaWisdom += wisdomBuff.flatBoost * 100;
    }
    return baseTeaWisdom > 0 ? baseTeaWisdom * (1 + drinkConcentration / 100) : 0;
}

function getHouseBonuses() {
    let houseRareFindBonus = 0;
    let houseWisdomBonus = 0;
    for (const room of dataManager.getHouseRooms().values()) {
        const level = room.level || 0;
        if (level >= 1) {
            houseRareFindBonus += 0.2 * level;
            houseWisdomBonus += 0.05 * level;
        }
    }
    return { houseRareFindBonus, houseWisdomBonus };
}
/**
 * Get enhancing parameters (auto-detected or manual)
 * @returns {Object} Enhancement parameters for simulator
 */
export function getEnhancingParams() {
    const autoDetect = config.getSettingValue('enhanceSim_autoDetect', false);

    if (autoDetect) {
        return getAutoDetectedParams();
    } else {
        return getManualParams();
    }
}

/**
 * Get auto-detected enhancing parameters from character data
 * @returns {Object} Auto-detected parameters
 */
export function getAutoDetectedParams() {
    // Get character data
    const equipment = dataManager.getEquipment();
    const skills = dataManager.getSkills();
    const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');
    const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};

    // Detect gear from equipped items only
    const gear = detectEnhancingGear(equipment, itemDetailMap);

    // Detect drink concentration from equipment (Guzzling Pouch)
    // IMPORTANT: Only scan equipped items, not entire inventory
    let drinkConcentration = 0;
    const itemsToScan = equipment ? Array.from(equipment.values()).filter((item) => item && item.itemHrid) : [];

    for (const item of itemsToScan) {
        const itemDetails = itemDetailMap[item.itemHrid];
        if (!itemDetails?.equipmentDetail?.noncombatStats?.drinkConcentration) continue;

        const concentration = itemDetails.equipmentDetail.noncombatStats.drinkConcentration;
        const enhancementLevel = item.enhancementLevel || 0;
        const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
        const scaledConcentration = concentration * 100 * multiplier;

        // Only keep the highest concentration (shouldn't have multiple, but just in case)
        if (scaledConcentration > drinkConcentration) {
            drinkConcentration = scaledConcentration;
        }
    }

    // Detect teas
    const teas = detectEnhancingTeas(drinkSlots, itemDetailMap);

    // Get tea level bonus (base, then scale with concentration)
    const baseTeaLevel = getEnhancingTeaLevelBonus(teas);
    const teaLevelBonus = baseTeaLevel > 0 ? baseTeaLevel * (1 + drinkConcentration / 100) : 0;

    // Get tea speed bonus (base, then scale with concentration)
    const baseTeaSpeed = getEnhancingTeaSpeedBonus(teas);
    const teaSpeedBonus = baseTeaSpeed > 0 ? baseTeaSpeed * (1 + drinkConcentration / 100) : 0;

    const teaWisdomBonus = getTeaWisdom(drinkSlots, itemDetailMap, drinkConcentration);

    // Get Enhancing skill level
    const enhancingSkill = skills?.find((s) => s.skillHrid === '/skills/enhancing');
    if (!enhancingSkill) {
        console.error('[EnhancementConfig] Skill not found: /skills/enhancing');
    }
    const enhancingLevel = enhancingSkill?.level || 1;

    // Get Observatory house room level (enhancing uses observatory, NOT laboratory!)
    const houseLevel = dataManager.getHouseRoomLevel('/house_rooms/observatory');

    const { houseRareFindBonus, houseWisdomBonus } = getHouseBonuses();

    // Get Enhancing Speed community buff level
    const communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
    // Formula: 20% base + 0.5% per level
    const communitySpeedBonus = communityBuffLevel > 0 ? 20 + (communityBuffLevel - 1) * 0.5 : 0;

    // Get Experience (Wisdom) community buff level
    const communityWisdomLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
    // Formula: 20% base + 0.5% per level (same as other community buffs)
    const communityWisdomBonus = communityWisdomLevel > 0 ? 20 + (communityWisdomLevel - 1) * 0.5 : 0;

    const achievementWisdomBonus =
        dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/wisdom') * 100;
    const achievementRareFindBonus =
        dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/rare_find') * 100;

    // Calculate total success rate bonus
    // Equipment + house + achievement
    const houseSuccessBonus = houseLevel * 0.05; // 0.05% per level for success
    const equipmentSuccessBonus = gear.toolBonus;
    const achievementSuccessBonus =
        dataManager.getAchievementBuffRatioBoost('/action_types/enhancing', '/buff_types/enhancing_success') * 100;
    const totalSuccessBonus = equipmentSuccessBonus + houseSuccessBonus + achievementSuccessBonus;

    // Calculate total speed bonus
    // Speed bonus (from equipment) + house bonus (1% per level) + community buff + tea speed
    const houseSpeedBonus = houseLevel * 1.0; // 1% per level for action speed
    const totalSpeedBonus = gear.speedBonus + houseSpeedBonus + communitySpeedBonus + teaSpeedBonus;

    // Calculate total experience bonus
    // Wisdom (equipment + house + tea + community + achievement), multiplied by Action Experience
    const actionExperience = gear.actionExperienceBonus || 0;
    const wisdomBonus =
        gear.experienceBonus -
        actionExperience +
        houseWisdomBonus +
        teaWisdomBonus +
        communityWisdomBonus +
        achievementWisdomBonus;
    // Talismans: Epiphany is a chance of double XP, Conservation of keeping a protection item
    const { epiphany, conservation } = getSkillingTalismanEffects(
        '/action_types/enhancing',
        { equipment, talismans: getWornTalismans() },
        itemDetailMap
    );
    const totalExperienceBonus =
        (combineExperienceMultiplier(wisdomBonus, actionExperience) * (1 + epiphany) - 1) * 100;

    // Calculate guzzling bonus multiplier (1.0 at level 0, scales with drink concentration)
    const guzzlingBonus = 1 + drinkConcentration / 100;

    return {
        // Core values for calculations
        enhancingLevel: enhancingLevel + teaLevelBonus, // Base level + tea bonus
        houseLevel,
        toolBonus: totalSuccessBonus,
        speedBonus: totalSpeedBonus, // Speed + house + community + tea combined
        rareFindBonus: gear.rareFindBonus + houseRareFindBonus + achievementRareFindBonus, // Rare find (equipment + house rooms + achievements)
        experienceBonus: totalExperienceBonus,
        epiphany,
        conservation,
        guzzlingBonus, // Drink concentration multiplier for blessed tea
        teas,

        // Display info (for UI) - show best item per slot
        toolSlot: gear.toolSlot,
        bodySlot: gear.bodySlot,
        legsSlot: gear.legsSlot,
        handsSlot: gear.handsSlot,
        detectedTeaBonus: teaLevelBonus,
        communityBuffLevel,
        communitySpeedBonus,
        communityWisdomLevel,
        communityWisdomBonus,
        achievementWisdomBonus,
        teaSpeedBonus,
        teaWisdomBonus,
        drinkConcentration,
        houseRareFindBonus,
        achievementRareFindBonus,
        houseWisdomBonus,
        equipmentRareFind: gear.rareFindBonus,
        equipmentExperience: gear.experienceBonus,
        equipmentSuccessBonus,
        houseSuccessBonus,
        achievementSuccessBonus,
        equipmentSpeedBonus: gear.speedBonus,
        houseSpeedBonus,
        slotBreakdown: gear.slotBreakdown || [], // Per-item breakdown for display
    };
}

/**
 * Detect current character's enhancing gear and return values mapped to setting keys.
 * Used by settings UI to populate gear inputs when auto-detect is toggled on.
 * @returns {Object} Map of settingId → detected value
 */
export function getDetectedGearSettings() {
    const equipment = dataManager.getEquipment();
    const skills = dataManager.getSkills();
    const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');

    const result = {};

    // Enhancing level
    const enhancingSkill = skills?.find((s) => s.skillHrid === '/skills/enhancing');
    result.enhanceSim_enhancingLevel = enhancingSkill?.level || 1;

    // Observatory
    result.enhanceSim_houseLevel = dataManager.getHouseRoomLevel('/house_rooms/observatory');

    // Community buff
    const communityLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
    result.enhanceSim_communityBuff = { enabled: true, level: communityLevel };

    // Achievement
    const achievementBonus = dataManager.getAchievementBuffRatioBoost(
        '/action_types/enhancing',
        '/buff_types/enhancing_success'
    );
    result.enhanceSim_achievement = achievementBonus > 0;

    // Tea detection
    const teaMap = {
        '/items/ultra_enhancing_tea': 'ultra',
        '/items/super_enhancing_tea': 'super',
        '/items/enhancing_tea': 'basic',
    };
    let detectedTea = 'none';
    let hasBlessed = false;
    if (drinkSlots) {
        for (const drink of drinkSlots) {
            if (!drink?.itemHrid) continue;
            if (teaMap[drink.itemHrid]) detectedTea = teaMap[drink.itemHrid];
            if (drink.itemHrid === '/items/blessed_tea') hasBlessed = true;
        }
    }
    result.enhanceSim_tea = detectedTea;
    result.enhanceSim_blessedTea = hasBlessed;

    // Default all gear to disabled (not detected)
    result.enhanceSim_gear_enhancer = { enabled: false, tier: 'celestial', level: 0 };
    result.enhanceSim_gear_gloves = { enabled: false, level: 0 };
    result.enhanceSim_gear_top = { enabled: false, level: 0 };
    result.enhanceSim_gear_bottoms = { enabled: false, level: 0 };
    result.enhanceSim_gear_neck = { enabled: false, tier: 'philo', level: 0 };
    result.enhanceSim_gear_ring = { enabled: false, tier: 'philo', level: 0 };
    result.enhanceSim_gear_earring = { enabled: false, tier: 'philo', level: 0 };
    result.enhanceSim_gear_cape = { enabled: false, tier: 'normal', level: 0 };
    result.enhanceSim_gear_guzzling = { enabled: false, level: 0 };
    result.enhanceSim_gear_charm = { enabled: false, tier: 'grandmaster', level: 0 };

    if (equipment) {
        for (const item of equipment.values()) {
            if (!item?.itemHrid) continue;
            const match = GEAR_BY_HRID.get(item.itemHrid);
            if (!match) continue;
            const { slot, tier } = match;
            const value = { enabled: true, level: item.enhancementLevel || 0 };
            if (tier) value.tier = tier;
            result['enhanceSim_gear_' + slot] = value;
        }
    }

    return result;
}

/**
 * Get manual enhancing parameters from gear-based config settings
 * @returns {Object} Manual parameters
 */
function getManualParams() {
    const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};

    // --- ENHANCING ---
    const houseLevel = config.getSettingValue('enhanceSim_houseLevel', 8);
    const baseEnhancingLevel = config.getSettingValue('enhanceSim_enhancingLevel', 140);

    // --- TEA ---
    const teaSelection = config.getSettingValue('enhanceSim_tea', 'ultra');
    const teas = {
        enhancing: teaSelection === 'basic',
        superEnhancing: teaSelection === 'super',
        ultraEnhancing: teaSelection === 'ultra',
        blessed: config.getSettingValue('enhanceSim_blessedTea', true),
    };
    const teaLevelBonus = getEnhancingTeaLevelBonus(teas);
    const teaSpeedBonus = getEnhancingTeaSpeedBonus(teas);
    // Helper to read compound gear setting
    const getGear = (key, defaults) => {
        const val = config.getSettingValue(key, defaults);
        // Handle both object (new format) and missing/null
        if (val && typeof val === 'object') return val;
        return defaults;
    };

    // Calculate bonuses from each gear slot
    let equipmentSuccessBonus = 0;
    let equipmentSpeedBonus = 0;
    let equipmentRareFind = 0;
    let equipmentExperience = 0;
    let equipmentActionExperience = 0;
    let drinkConcentration = 0;
    const slotBreakdown = [];

    // Preserve display order and the stats each slot contributes in manual mode.
    function addGear(slot, name, defaults, { success = false, rareFind = false, speed = true } = {}) {
        const gear = getGear('enhanceSim_gear_' + slot, { enabled: true, ...defaults });
        if (!gear.enabled) return;
        const tiers = TIERED_GEAR[slot];
        const hrid = tiers ? tiers[gear.tier] || tiers[defaults.tier] : FIXED_GEAR[slot];
        const bonus = getGearSlotBonus(hrid, gear.level, itemDetailMap);
        if (success) equipmentSuccessBonus += bonus.success;
        if (speed) equipmentSpeedBonus += bonus.speed;
        if (rareFind) equipmentRareFind += bonus.rareFind;
        equipmentExperience += bonus.experience;
        equipmentActionExperience += bonus.actionExperience;
        slotBreakdown.push({
            name: itemDetailMap[hrid]?.name || name,
            enhancementLevel: gear.level,
            success: success ? bonus.success : 0,
            speed: speed ? bonus.speed : 0,
            rareFind: rareFind ? bonus.rareFind : 0,
            experience: bonus.experience,
        });
    }

    addGear('enhancer', 'Enhancer', { tier: 'celestial', level: 13 }, { success: true, rareFind: true });
    addGear('gloves', 'Gloves', { level: 10 });
    addGear('top', 'Top', { level: 10 }, { rareFind: true });
    addGear('bottoms', 'Bottoms', { level: 10 });
    addGear('neck', 'Necklace', { tier: 'philo', level: 10 }, { rareFind: true });
    addGear('ring', 'Ring', { tier: 'philo', level: 10 }, { rareFind: true });
    addGear('earring', 'Earrings', { tier: 'philo', level: 10 }, { rareFind: true });
    addGear('cape', 'Cape', { tier: 'normal', level: 5 });

    const guzzling = getGear('enhanceSim_gear_guzzling', { enabled: true, level: 10 });
    if (guzzling.enabled) {
        drinkConcentration = getGearSlotBonus(FIXED_GEAR.guzzling, guzzling.level, itemDetailMap).drinkConc;
    }
    addGear('charm', 'Charm', { tier: 'grandmaster', level: 0 }, { speed: false });
    // --- COMMUNITY BUFF ---
    const communityBuff = getGear('enhanceSim_communityBuff', { enabled: true, level: 1 });
    let communityBuffLevel;
    if (communityBuff.enabled) {
        // Checked = auto-detect from game
        communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/enhancing_speed');
    } else {
        communityBuffLevel = communityBuff.level;
    }
    const communitySpeedBonus = communityBuffLevel > 0 ? 20 + (communityBuffLevel - 1) * 0.5 : 0;

    // --- ACHIEVEMENT ---
    const achievementEnabled = config.getSettingValue('enhanceSim_achievement', false);
    const achievementSuccessBonus = achievementEnabled ? 0.2 : 0;

    // --- HOUSE BONUSES ---
    const houseSpeedBonus = houseLevel * 1.0;
    const houseSuccessBonus = houseLevel * 0.05;

    const { houseWisdomBonus } = getHouseBonuses();

    // --- SCALE TEA BONUSES WITH DRINK CONCENTRATION ---
    const scaledTeaLevelBonus = teaLevelBonus > 0 ? teaLevelBonus * (1 + drinkConcentration / 100) : 0;
    const scaledTeaSpeedBonus = teaSpeedBonus > 0 ? teaSpeedBonus * (1 + drinkConcentration / 100) : 0;

    const drinkSlots = dataManager.getActionDrinkSlots('/action_types/enhancing');
    const teaWisdomBonus = getTeaWisdom(drinkSlots, itemDetailMap, drinkConcentration);

    // Community wisdom buff
    const communityWisdomLevel = dataManager.getCommunityBuffLevel('/community_buff_types/experience');
    const communityWisdomBonus = communityWisdomLevel > 0 ? 20 + (communityWisdomLevel - 1) * 0.5 : 0;

    // Achievement wisdom buff
    const achievementWisdomBonus =
        dataManager.getAchievementBuffFlatBoost('/action_types/enhancing', '/buff_types/wisdom') * 100;

    // --- TOTALS ---
    const totalToolBonus = equipmentSuccessBonus + houseSuccessBonus + achievementSuccessBonus;
    const totalSpeedBonus = equipmentSpeedBonus + houseSpeedBonus + communitySpeedBonus + scaledTeaSpeedBonus;
    const wisdomBonus =
        equipmentExperience -
        equipmentActionExperience +
        houseWisdomBonus +
        teaWisdomBonus +
        communityWisdomBonus +
        achievementWisdomBonus;
    const totalExperienceBonus = (combineExperienceMultiplier(wisdomBonus, equipmentActionExperience) - 1) * 100;
    const guzzlingBonus = 1 + drinkConcentration / 100;

    return {
        enhancingLevel: baseEnhancingLevel + scaledTeaLevelBonus,
        houseLevel,
        toolBonus: totalToolBonus,
        speedBonus: totalSpeedBonus,
        rareFindBonus: equipmentRareFind,
        experienceBonus: totalExperienceBonus,
        equipmentExperience,
        guzzlingBonus,
        teas,

        // Display info for manual mode
        toolSlot: null,
        bodySlot: null,
        legsSlot: null,
        handsSlot: null,
        detectedTeaBonus: scaledTeaLevelBonus,
        communityBuffLevel,
        communitySpeedBonus,
        teaSpeedBonus: scaledTeaSpeedBonus,
        equipmentSpeedBonus,
        houseSpeedBonus,
        equipmentSuccessBonus,
        houseSuccessBonus,
        achievementSuccessBonus,
        slotBreakdown,
    };
}

/**
 * Calculate enhancing bonuses from a single gear slot
 * @param {string} itemHrid - Item HRID
 * @param {number} enhancementLevel - Enhancement level (0-20)
 * @param {Object} itemDetailMap - Item details map
 * @returns {Object} { success, speed, rareFind, experience, drinkConc }
 */
function getGearSlotBonus(itemHrid, enhancementLevel, itemDetailMap) {
    const itemDetails = itemDetailMap[itemHrid];
    if (!itemDetails) return { success: 0, speed: 0, rareFind: 0, experience: 0, drinkConc: 0 };

    const multiplier = getEnhancementMultiplier(itemDetails, enhancementLevel);
    const stats = itemDetails.equipmentDetail?.noncombatStats || {};

    return {
        success: (stats.enhancingSuccess || 0) * 100 * multiplier,
        speed: ((stats.enhancingSpeed || 0) + (stats.skillingSpeed || 0)) * 100 * multiplier,
        rareFind: ((stats.enhancingRareFind || 0) + (stats.skillingRareFind || 0)) * 100 * multiplier,
        experience: ((stats.enhancingExperience || 0) + (stats.skillingExperience || 0)) * 100 * multiplier,
        actionExperience: (stats.enhancingExperience || 0) * 100 * multiplier,
        drinkConc: (stats.drinkConcentration || 0) * 100 * multiplier,
    };
}
