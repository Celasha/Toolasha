/**
 * Skilling Optimizer Engine
 * Per-slot independent optimization: for each equipment slot, finds the best item
 * at each enhancement breakpoint. Uses the same breakpoint tables as the combat
 * upgrade advisor.
 */

import dataManager from '../../core/data-manager.js';
import { calculateDirectEnhancementCost } from '../enhancement/tooltip-enhancement.js';
import {
    scoreEquipmentSetup,
    findOptimalTeas,
    getSkillActionsForDisplay,
    calculateSkillPerformance,
    resolveActiveAlchemyItemContext,
    SKILL_TO_ACTION_TYPE,
} from '../../utils/tea-optimizer.js';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import { resolveItemPrice } from '../../utils/profit-helpers.js';
import { getHouseRoomForActionType } from '../../utils/house-efficiency.js';

export { getSkillActionsForDisplay, calculateSkillPerformance, findOptimalTeas, resolveActiveAlchemyItemContext };

// Equipment type → item location mapping (two_hand maps to main_hand slot)
const EQUIPMENT_TYPE_TO_LOCATION = {
    '/equipment_types/back': '/item_locations/back',
    '/equipment_types/head': '/item_locations/head',
    '/equipment_types/trinket': '/item_locations/trinket',
    '/equipment_types/main_hand': '/item_locations/main_hand',
    '/equipment_types/two_hand': '/item_locations/main_hand',
    '/equipment_types/body': '/item_locations/body',
    '/equipment_types/off_hand': '/item_locations/off_hand',
    '/equipment_types/hands': '/item_locations/hands',
    '/equipment_types/legs': '/item_locations/legs',
    '/equipment_types/pouch': '/item_locations/pouch',
    '/equipment_types/feet': '/item_locations/feet',
    '/equipment_types/neck': '/item_locations/neck',
    '/equipment_types/earrings': '/item_locations/earrings',
    '/equipment_types/ring': '/item_locations/ring',
    '/equipment_types/charm': '/item_locations/charm',
    // Skill-specific tool slots
    '/equipment_types/milking_tool': '/item_locations/milking_tool',
    '/equipment_types/foraging_tool': '/item_locations/foraging_tool',
    '/equipment_types/woodcutting_tool': '/item_locations/woodcutting_tool',
    '/equipment_types/cheesesmithing_tool': '/item_locations/cheesesmithing_tool',
    '/equipment_types/crafting_tool': '/item_locations/crafting_tool',
    '/equipment_types/tailoring_tool': '/item_locations/tailoring_tool',
    '/equipment_types/cooking_tool': '/item_locations/cooking_tool',
    '/equipment_types/brewing_tool': '/item_locations/brewing_tool',
    '/equipment_types/alchemy_tool': '/item_locations/alchemy_tool',
};

// Enhancement breakpoints — same as combat upgrade advisor
const BREAKPOINTS_DEFAULT = [7, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const BREAKPOINTS_JEWELRY = [5, 7, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const BREAKPOINTS_BACK = [3, 5, 7, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const BREAKPOINTS_REFINED = [10, 12, 13, 14, 15, 16, 17, 18, 19, 20];

const JEWELRY_LOCATIONS = new Set(['/item_locations/neck', '/item_locations/ring', '/item_locations/earrings']);

export const SKILLING_LOCATIONS = [
    // Skill-specific tools (shown first)
    '/item_locations/milking_tool',
    '/item_locations/foraging_tool',
    '/item_locations/woodcutting_tool',
    '/item_locations/cheesesmithing_tool',
    '/item_locations/crafting_tool',
    '/item_locations/tailoring_tool',
    '/item_locations/cooking_tool',
    '/item_locations/brewing_tool',
    '/item_locations/alchemy_tool',
    // General equipment slots
    '/item_locations/main_hand',
    '/item_locations/off_hand',
    '/item_locations/head',
    '/item_locations/body',
    '/item_locations/legs',
    '/item_locations/hands',
    '/item_locations/feet',
    '/item_locations/back',
    '/item_locations/neck',
    '/item_locations/ring',
    '/item_locations/earrings',
    '/item_locations/trinket',
    '/item_locations/pouch',
    '/item_locations/charm',
];

export const SLOT_DISPLAY_NAMES = {
    '/item_locations/milking_tool': 'Milking Tool',
    '/item_locations/foraging_tool': 'Foraging Tool',
    '/item_locations/woodcutting_tool': 'Woodcutting Tool',
    '/item_locations/cheesesmithing_tool': 'Cheesesmithing Tool',
    '/item_locations/crafting_tool': 'Crafting Tool',
    '/item_locations/tailoring_tool': 'Tailoring Tool',
    '/item_locations/cooking_tool': 'Cooking Tool',
    '/item_locations/brewing_tool': 'Brewing Tool',
    '/item_locations/alchemy_tool': 'Alchemy Tool',
    '/item_locations/main_hand': 'Main Hand',
    '/item_locations/off_hand': 'Off Hand',
    '/item_locations/head': 'Head',
    '/item_locations/body': 'Body',
    '/item_locations/legs': 'Legs',
    '/item_locations/hands': 'Hands',
    '/item_locations/feet': 'Feet',
    '/item_locations/back': 'Back',
    '/item_locations/neck': 'Neck',
    '/item_locations/ring': 'Ring',
    '/item_locations/earrings': 'Earrings',
    '/item_locations/trinket': 'Trinket',
    '/item_locations/pouch': 'Pouch',
    '/item_locations/charm': 'Charm',
};

export const SKILL_TOOL_LOCATION = {
    Milking: '/item_locations/milking_tool',
    Foraging: '/item_locations/foraging_tool',
    Woodcutting: '/item_locations/woodcutting_tool',
    Cheesesmithing: '/item_locations/cheesesmithing_tool',
    Crafting: '/item_locations/crafting_tool',
    Tailoring: '/item_locations/tailoring_tool',
    Cooking: '/item_locations/cooking_tool',
    Brewing: '/item_locations/brewing_tool',
    Alchemy: '/item_locations/alchemy_tool',
};

const GATHERING_SKILLS = new Set(['milking', 'foraging', 'woodcutting']);

export const SKILL_NAMES = [
    'Milking',
    'Foraging',
    'Woodcutting',
    'Cheesesmithing',
    'Crafting',
    'Tailoring',
    'Cooking',
    'Brewing',
    'Alchemy',
];

/**
 * Get the player's current level for a skill.
 * @param {string} skillName
 * @returns {number}
 */
export function getPlayerSkillLevel(skillName) {
    const skills = dataManager.getSkills();
    const skillHrid = `/skills/${skillName.toLowerCase()}`;
    return skills?.find((s) => s.skillHrid === skillHrid)?.level ?? 1;
}

/**
 * Get breakpoints for a location/item combination.
 * @param {string} locationHrid
 * @param {string} itemHrid
 * @returns {number[]}
 */
function getBreakpoints(locationHrid, itemHrid) {
    if (itemHrid.includes('_refined')) return BREAKPOINTS_REFINED;
    if (JEWELRY_LOCATIONS.has(locationHrid)) return BREAKPOINTS_JEWELRY;
    if (locationHrid === '/item_locations/back') return BREAKPOINTS_BACK;
    return BREAKPOINTS_DEFAULT;
}

/**
 * Build a map of all player skill levels, with the target skill overridden.
 * @param {string} skillName
 * @param {number} overrideLevel
 * @returns {Map<string, number>}
 */
function buildPlayerLevelMap(skillName, overrideLevel) {
    const skills = dataManager.getSkills() || [];
    const map = new Map(skills.map((s) => [s.skillHrid, s.level]));
    map.set(`/skills/${skillName.toLowerCase()}`, overrideLevel);
    return map;
}

/**
 * Check if the player meets all level requirements for an item.
 * @param {Object} itemDetail
 * @param {Map<string, number>} playerLevels
 * @returns {boolean}
 */
function meetsLevelRequirements(itemDetail, playerLevels) {
    for (const req of itemDetail.equipmentDetail?.levelRequirements || []) {
        if (!req.skillHrid) continue;
        const playerLevel = playerLevels.get(req.skillHrid) ?? 1;
        if (playerLevel < req.level) return false;
    }
    return true;
}

/**
 * FAIL C / OPT-27: a candidate with an unresolved required price (hasMissingPrice) is an
 * incomplete Gold number, not a verified exact one - it must never beat a complete candidate no
 * matter how favorable its raw score looks. Only when every candidate seen so far is incomplete
 * does a higher incomplete score still win (there's no complete alternative to prefer instead).
 * For 'xp' goal, hasMissingPrice is always false on both sides, so this degenerates to a plain
 * score comparison.
 * @param {number} score
 * @param {boolean} hasMissingPrice
 * @param {number} bestScoreSoFar
 * @param {boolean} bestHasMissingPriceSoFar
 * @returns {boolean}
 */
function isBetterCandidate(score, hasMissingPrice, bestScoreSoFar, bestHasMissingPriceSoFar) {
    if (hasMissingPrice !== bestHasMissingPriceSoFar) return !hasMissingPrice;
    return score > bestScoreSoFar;
}

/**
 * Group the eligible candidates once per optimization. Preserve catalog order within each
 * slot for score ties, including main-hand and two-hand items sharing a slot.
 */
function buildSlotCandidates(itemDetailMap, playerLevels) {
    const slots = new Map();
    for (const [hrid, detail] of Object.entries(itemDetailMap)) {
        const equipment = detail.equipmentDetail;
        if (!equipment?.noncombatStats) continue;
        const location = EQUIPMENT_TYPE_TO_LOCATION[equipment.type];
        if (!location || !meetsLevelRequirements(detail, playerLevels)) continue;

        if (!slots.has(location)) slots.set(location, { candidates: [], breakpoints: new Set() });
        const slot = slots.get(location);
        slot.candidates.push({
            hrid,
            name: detail.name,
            minimumLevel: hrid.includes('_refined') && location !== '/item_locations/back' ? 10 : 0,
            jointTeas: equipment.noncombatStats.drinkConcentration > 0 ? new Map() : null,
        });
        for (const bp of getBreakpoints(location, hrid)) slot.breakpoints.add(bp);
    }
    for (const slot of slots.values()) slot.breakpoints = [...slot.breakpoints].sort((a, b) => a - b);
    return slots;
}

/**
 * Score a single candidate item in a slot at a specific enhancement level. When `baseEquipment`
 * is provided (a Compare loadout is active), the candidate replaces only this one location in an
 * otherwise-full copy of that loadout - never an otherwise-empty Map - so every other slot's
 * interaction (Wisdom, Drink Concentration, etc.) is held constant, matching the baseline.
 * @param {string} itemHrid
 * @param {string} locationHrid
 * @param {string} skillName
 * @param {string} goal
 * @param {number} enhancementLevel
 * @param {number} playerLevel
 * @param {Set<string>|null} selectedActionHrids
 * @param {Map} [baseEquipment] - Full loadout equipment to copy and overwrite one slot in
 * @param {string[]} [teaHrids] - Drinks to score alongside (the base loadout's own drinks)
 * @param {{actionType: string, itemHrid: string, enhancementLevel: number}|null} [alchemyContext] -
 *   Alchemy-only: real item/action-type to score Gold against (see resolveActiveAlchemyItemContext)
 * @returns {{score: number, hasMissingPrice: boolean}}
 */
function scoreCandidate(
    itemHrid,
    locationHrid,
    skillName,
    goal,
    enhancementLevel,
    playerLevel,
    selectedActionHrids,
    baseEquipment = null,
    teaHrids = [],
    alchemyContext = null
) {
    const equipment = new Map(baseEquipment || []);
    equipment.set(locationHrid, { itemHrid, enhancementLevel });
    return scoreEquipmentSetup(skillName, goal, equipment, playerLevel, selectedActionHrids, teaHrids, alchemyContext);
}

/**
 * Build the set of noncombatStats field names that are relevant to a skill.
 * @param {string} skillName
 * @returns {Set<string>}
 */
function getRelevantStatsForSkill(skillName) {
    const key = skillName.toLowerCase();
    const fields = new Set([
        `${key}Speed`,
        `${key}Efficiency`,
        `${key}RareFind`,
        `${key}Experience`,
        'skillingSpeed',
        'skillingEfficiency',
        'skillingRareFind',
        'skillingEssenceFind',
        'skillingExperience',
        'drinkConcentration',
    ]);
    if (GATHERING_SKILLS.has(key)) fields.add('gatheringQuantity');
    return fields;
}

function hasRelevantStats(stats, relevantStats) {
    if (!stats) return false;
    for (const field of relevantStats) {
        if (stats[field] > 0) return true;
    }
    return false;
}

/**
 * Determine which simulator rows to show without building and sorting every slot's picker.
 * Locked items count too. Availability is still checked from current levels when opened.
 * @param {string} skillName
 * @returns {Set<string>}
 */
export function getRelevantEquipmentLocations(skillName) {
    const locations = new Set();
    const relevantStats = getRelevantStatsForSkill(skillName);
    for (const detail of Object.values(dataManager.getInitClientData()?.itemDetailMap || {})) {
        const equipment = detail.equipmentDetail;
        const location = EQUIPMENT_TYPE_TO_LOCATION[equipment?.type];
        if (location && !locations.has(location) && hasRelevantStats(equipment.noncombatStats, relevantStats)) {
            locations.add(location);
        }
    }
    return locations;
}

/**
 * Get all equippable items for a slot that have stats relevant to the given skill.
 * Availability is based on the player's actual skill levels.
 * @param {string} locationHrid
 * @param {string} skillName
 * @returns {Array<{ hrid, name, available, maxReq, itemLevel }>} Sorted by itemLevel descending
 */
export function getItemsForSlot(locationHrid, skillName) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return [];

    const skills = dataManager.getSkills() || [];
    const playerLevels = new Map(skills.map((s) => [s.skillHrid, s.level]));
    const relevantStats = getRelevantStatsForSkill(skillName);

    const result = [];
    for (const [hrid, detail] of Object.entries(gameData.itemDetailMap)) {
        if (!detail.equipmentDetail) continue;
        if (EQUIPMENT_TYPE_TO_LOCATION[detail.equipmentDetail.type] !== locationHrid) continue;
        if (!hasRelevantStats(detail.equipmentDetail.noncombatStats, relevantStats)) continue;

        let available = true;
        let maxReq = 1;
        for (const req of detail.equipmentDetail.levelRequirements || []) {
            if (!req.skillHrid) continue;
            if (req.level > maxReq) maxReq = req.level;
            if ((playerLevels.get(req.skillHrid) ?? 1) < req.level) available = false;
        }

        result.push({ hrid, name: detail.name, available, maxReq, itemLevel: detail.itemLevel || 0 });
    }

    return result.sort((a, b) => b.itemLevel - a.itemLevel || a.name.localeCompare(b.name));
}

/**
 * Every item the player can run through Alchemy, for the Optimizer's manual item-basis picker.
 * Unlike getRepresentativeAlchemyItemHrid (tea-optimizer.js, an internal scoring fallback), this
 * lists every real option for a user-facing dropdown rather than picking just one substitute.
 * Validity of a specific action type (e.g. not every item is Coinifiable) is left to the actual
 * profit calculator to fail closed on - not pre-filtered here, to keep this a plain item list.
 * @returns {Array<{hrid: string, name: string}>} Sorted by name
 */
export function getAlchemyItemOptions() {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return [];

    const result = [];
    for (const [hrid, detail] of Object.entries(gameData.itemDetailMap)) {
        if (!detail.alchemyDetail) continue;
        result.push({ hrid, name: detail.name });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Build the equipment map for the "achievable" AVG XP/HR-AVG GOLD/HR stats: what you'd actually
 * get by applying every owned upgrade optimizeSkill() found, on top of the real Compare loadout -
 * not an empty Map. Without seeding from loadoutItemMap, a slot with no owned upgrade would drop
 * out of this scenario entirely (no item at all there) rather than keeping whatever the compared
 * loadout actually has equipped, silently disconnecting this stat from the loadout the player
 * selected. A recommended item the player doesn't own at all still can't apply as an upgrade -
 * that slot just keeps its existing (Compare loadout, or absent) item instead of a fictitious +0.
 * @param {Object} slots - optimizeSkill() result.slots
 * @param {Map<string, number>} enhMap - itemHrid -> highest owned enhancement level
 * @param {Map|null} [loadoutItemMap] - Compare loadout equipment, or null/empty with none selected
 * @returns {Map} locationHrid -> { itemHrid, enhancementLevel }
 */
export function buildAchievableEquipment(slots, enhMap, loadoutItemMap = null) {
    const achievableEquipment = new Map(loadoutItemMap || []);
    for (const [locationHrid, slotData] of Object.entries(slots || {})) {
        const best = slotData.progression[slotData.progression.length - 1];
        if (best?.itemHrid && enhMap.has(best.itemHrid)) {
            achievableEquipment.set(locationHrid, {
                itemHrid: best.itemHrid,
                enhancementLevel: enhMap.get(best.itemHrid),
            });
        }
    }
    return achievableEquipment;
}

const SKILLING_BUFF_TYPES = new Set([
    '/buff_types/efficiency',
    '/buff_types/wisdom',
    '/buff_types/gathering',
    '/buff_types/processing',
    '/buff_types/artisan',
    '/buff_types/gourmet',
    '/buff_types/action_level',
    '/buff_types/alchemy_success',
]);

/**
 * Get all consumable drink items that provide skilling-relevant buffs.
 * @returns {Array<{ hrid, name }>} Sorted by name
 */
export function getSkillDrinkItems() {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return [];

    const result = [];
    for (const [hrid, detail] of Object.entries(gameData.itemDetailMap)) {
        if (!detail.consumableDetail?.buffs?.length) continue;
        const hasSkillBuff = detail.consumableDetail.buffs.some(
            (b) => SKILLING_BUFF_TYPES.has(b.typeHrid) || b.typeHrid?.endsWith('_level')
        );
        if (!hasSkillBuff) continue;
        result.push({ hrid, name: detail.name });
    }

    return result.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Optimize a skill for the given player level and selected actions.
 * Equipment is always scored for XP (efficiency/speed benefit both goals equally).
 * Returns per-slot progression plus tea results for both XP and Gold goals.
 *
 * @param {string} skillName
 * @param {number} playerLevel
 * @param {Set<string>|null} selectedActionHrids - HRIDs of actions to score against, or null for all
 * @param {{equipment: Map, drinks: string[]}|null} [compareLoadout] - When provided, BASELINE is
 *   the full loadout (equipment + its drinks) and every CANDIDATE is an exact copy of that same
 *   loadout with only the one slot under test replaced - never an otherwise-empty Map. When null
 *   (no Compare loadout selected), preserves the original empty-baseline/no-drinks behavior.
 * @param {{actionType: string, itemHrid: string, enhancementLevel: number}|null} [alchemyItemOverride] -
 *   Alchemy only: a manually chosen item/action-type to price Gold/XP against, overriding
 *   auto-detection of the player's live queued action (see resolveActiveAlchemyItemContext).
 *   Ignored for every other skill.
 * @returns {Object|null}
 */
/**
 * Cost to move into a recommended item at a given enhancement level, netted against selling
 * whatever currently occupies that slot (mirrors the Combat Sim Upgrade Advisor's tier-upgrade
 * cost convention: buy target - sell current). With no current item (empty-baseline mode), this
 * is simply the full buy price.
 *
 * Two refinements over a plain market-only lookup:
 * - An enhancement-level upgrade of the SAME item, when there's no market listing at the target
 *   level, falls back to a real materials-cost estimate (calculateDirectEnhancementCost - the
 *   same primitive Combat Sim's own Upgrade Advisor already uses for this) instead of reporting
 *   the whole recommendation as unpriceable.
 * - A DIFFERENT item (a cross-tier upgrade) with no market listing at the target level falls back
 *   to that item's own +0 price plus the real materials cost to enhance +0 -> target, rather than
 *   reporting the whole recommendation as unpriceable just because that one specific enhancement
 *   level has no active listing.
 * - Never nets against a "sell current" value for an item that isn't tradable at all (e.g.
 *   refined equipment, which can't be sold on the market) - there's no way to actually recover
 *   that value, so subtracting a price that doesn't correspond to anything real would understate
 *   the true cost of the target.
 * @param {string} itemHrid
 * @param {number} enhancementLevel
 * @param {{itemHrid: string, enhancementLevel: number}|null} currentEquipped
 * @param {Object} itemDetailMap
 * @returns {{cost: number, costIsIncomplete: boolean, isOutlier: boolean}}
 */
function calculateSlotUpgradeCost(itemHrid, enhancementLevel, currentEquipped, itemDetailMap) {
    const buyResolved = resolveItemPrice(itemHrid, { side: 'buy', enhancementLevel });
    let cost = buyResolved.price;
    let costIsIncomplete = buyResolved.missing;
    let isOutlier = buyResolved.isOutlier;

    if (buyResolved.missing && currentEquipped?.itemHrid === itemHrid) {
        const enhancementResult = calculateDirectEnhancementCost(
            itemHrid,
            currentEquipped.enhancementLevel || 0,
            enhancementLevel,
            getEnhancingParams()
        );
        if (enhancementResult.complete && enhancementResult.cost !== null) {
            return { cost: enhancementResult.cost, costIsIncomplete: false, isOutlier: !!enhancementResult.isOutlier };
        }
        return { cost: 0, costIsIncomplete: true, isOutlier: false };
    }

    if (buyResolved.missing && currentEquipped?.itemHrid !== itemHrid) {
        const baseResolved = resolveItemPrice(itemHrid, { side: 'buy', enhancementLevel: 0 });
        if (!baseResolved.missing) {
            const enhancementResult = calculateDirectEnhancementCost(
                itemHrid,
                0,
                enhancementLevel,
                getEnhancingParams()
            );
            if (enhancementResult.complete && enhancementResult.cost !== null) {
                cost = baseResolved.price + enhancementResult.cost;
                costIsIncomplete = false;
                isOutlier = baseResolved.isOutlier || !!enhancementResult.isOutlier;
            }
        }
    }

    if (currentEquipped?.itemHrid) {
        const isCurrentTradable = itemDetailMap[currentEquipped.itemHrid]?.isTradable === true;
        if (isCurrentTradable) {
            const sellResolved = resolveItemPrice(currentEquipped.itemHrid, {
                side: 'sell',
                enhancementLevel: currentEquipped.enhancementLevel || 0,
            });
            if (sellResolved.missing) costIsIncomplete = true;
            if (sellResolved.isOutlier) isOutlier = true;
            cost = Math.max(0, cost - sellResolved.price);
        }
        // Not tradable: no sell-side value can ever be recovered, so the full buy cost above is
        // already the real answer - never net against a fabricated/nonexistent sell price.
    }

    return { cost, costIsIncomplete, isOutlier };
}

/**
 * Gold cost to upgrade one house room to a specific target level (the single increment
 * `upgradeCostsMap[targetLevel]`, NOT the cumulative cost from level 1 - matches the equipment
 * progression rows above, which likewise price only the one step being suggested). Coins are
 * face-value; every other material is resolved the same way equipment prices are
 * (`resolveItemPrice`, buy side), marking the result incomplete rather than silently treating a
 * missing price as free.
 * @param {string} houseRoomHrid
 * @param {number} targetLevel
 * @param {Object} gameData
 * @returns {{cost: number, costIsIncomplete: boolean, isOutlier: boolean}}
 */
function calculateHouseRoomUpgradeCost(houseRoomHrid, targetLevel, gameData) {
    const levelCosts = gameData?.houseRoomDetailMap?.[houseRoomHrid]?.upgradeCostsMap?.[targetLevel];
    if (!levelCosts) return { cost: 0, costIsIncomplete: true, isOutlier: false };

    let cost = 0;
    let costIsIncomplete = false;
    let isOutlier = false;
    for (const { itemHrid, count } of levelCosts) {
        if (itemHrid === '/items/coin') {
            cost += count;
            continue;
        }
        const { price, missing, isOutlier: priceIsOutlier } = resolveItemPrice(itemHrid, { side: 'buy' });
        if (missing) costIsIncomplete = true;
        if (priceIsOutlier) isOutlier = true;
        cost += count * price;
    }
    return { cost, costIsIncomplete, isOutlier };
}

/**
 * A one-off "upgrade the skill's own dedicated house room by one level" recommendation, shaped
 * like an equipment progression entry (cost/costIsIncomplete/xpScore/goldScore) so the UI can
 * reuse the exact same Cost/Profit/XP/Payback cell builders. Deliberately scoped to just this one
 * room (not every room's Wisdom-only contribution) per the room->skill mapping in
 * house-efficiency.js - other rooms' Wisdom/Rare-Find contribution to this skill is real but very
 * minor, and would otherwise clutter the table with near-identical low-value rows.
 *
 * Reuses scoreEquipmentSetup's houseRoomLevelOverride (threaded through
 * tea-optimizer.js/efficiency.js/house-efficiency.js/experience-parser.js) rather than a
 * hand-derived formula, so this candidate is scored by the exact same live pipeline as every
 * other recommendation - never mutates the character's real house room state.
 * @param {string} skillName
 * @param {number} playerLevel
 * @param {Set<string>|null} selectedActionHrids
 * @param {Map} compareEquipment - Same equipment (and teaHridsForRound below) the baseline/every
 *   equipment candidate was scored against - only the house room level differs for this candidate.
 * @param {string[]} teaHridsForRound
 * @param {{actionType: string, itemHrid: string, enhancementLevel: number}|null} alchemyContext
 * @returns {Object|null} null when the skill has no dedicated room, or that room is already at
 *   its max level (nothing to suggest)
 */
export function getHouseRoomCandidate(
    skillName,
    playerLevel,
    selectedActionHrids,
    compareEquipment,
    teaHridsForRound,
    alchemyContext
) {
    const actionType = SKILL_TO_ACTION_TYPE[skillName.toLowerCase()];
    const houseRoomHrid = actionType ? getHouseRoomForActionType(actionType) : null;
    if (!houseRoomHrid) return null;

    const gameData = dataManager.getInitClientData();
    const upgradeCostsMap = gameData?.houseRoomDetailMap?.[houseRoomHrid]?.upgradeCostsMap;
    if (!upgradeCostsMap) return null;

    const currentLevel = dataManager.getHouseRoomLevel(houseRoomHrid);
    const maxLevel = Math.max(0, ...Object.keys(upgradeCostsMap).map(Number));
    const targetLevel = currentLevel + 1;
    if (targetLevel > maxLevel) return null;

    const {
        cost,
        costIsIncomplete,
        isOutlier: costIsOutlier,
    } = calculateHouseRoomUpgradeCost(houseRoomHrid, targetLevel, gameData);
    const roomLevelOverride = { hrid: houseRoomHrid, level: targetLevel };

    const xpResult = scoreEquipmentSetup(
        skillName,
        'xp',
        compareEquipment,
        playerLevel,
        selectedActionHrids,
        teaHridsForRound,
        alchemyContext,
        roomLevelOverride
    );
    const goldResult = scoreEquipmentSetup(
        skillName,
        'gold',
        compareEquipment,
        playerLevel,
        selectedActionHrids,
        teaHridsForRound,
        alchemyContext,
        roomLevelOverride
    );

    return {
        houseRoomHrid,
        roomName: gameData.houseRoomDetailMap[houseRoomHrid]?.name || houseRoomHrid,
        currentLevel,
        targetLevel,
        cost,
        costIsIncomplete,
        hasMissingPrice: xpResult.hasMissingPrice || goldResult.hasMissingPrice,
        isOutlier: costIsOutlier || xpResult.isOutlier || goldResult.isOutlier,
        xpScore: xpResult.score,
        goldScore: goldResult.score,
    };
}

/**
 * Run one full per-slot equipment optimization pass, holding the given tea combination fixed for
 * every candidate score. With no Compare loadout, a narrow Drink-Concentration joint re-check
 * (see FAIL B below) may still raise a candidate's score via its own best tea search - but with a
 * Compare loadout active, that joint re-check is disabled entirely (see allowJointTeaRecheck):
 * the TLA-024 one-slot-replacement invariant ("holding everything else - including its own real
 * drinks - constant") must hold for every candidate, not just non-DC ones.
 * Extracted from optimizeSkill() so it can be re-run against successive tea winners (see the
 * coordinate-ascent loop in optimizeSkill) without duplicating the breakpoint scan.
 * @param {boolean} allowJointTeaRecheck - false when a Compare loadout is active (see doc above)
 * @returns {{slots: Object, optimalEquipmentAtMax: Map}}
 */
function runEquipmentSlotRound(
    skillName,
    goal,
    playerLevel,
    selectedActionHrids,
    slotCandidates,
    compareEquipment,
    teaHridsForRound,
    baseline,
    baselineHasMissingPrice,
    alchemyContext,
    allowJointTeaRecheck
) {
    const slots = {};
    const optimalEquipmentAtMax = new Map();

    for (const locationHrid of SKILLING_LOCATIONS) {
        const slot = slotCandidates.get(locationHrid);
        if (!slot) continue;
        const { candidates, breakpoints } = slot;

        const progression = [];
        let lastWinnerHrid = null;

        for (const bp of breakpoints) {
            let bestItem = null;
            let bestScore = baseline;
            let bestHasMissingPrice = baselineHasMissingPrice;
            let bestIsOutlier = false;
            let bestEffectiveLevel = bp;
            let bestItemTeaHrids = teaHridsForRound;

            for (const candidate of candidates) {
                // Refined items are essentially never enhanced below +10 in practice (doing so
                // wastes materials for no benefit), so credit them at a realistic minimum of +10
                // even when checking lower breakpoint buckets - bestEffectiveLevel below records
                // what was actually scored, since it can differ from the nominal bucket `bp`.
                // Capes are the deliberate exception: real cape breakpoints below +10 (+3, +5,
                // +7 per BREAKPOINTS_BACK) are common enough in practice that a refined cape
                // should still be scored at its real nominal level there, not clamped to +10.
                const effectiveLevel = Math.max(bp, candidate.minimumLevel);
                const candidateResult = scoreCandidate(
                    candidate.hrid,
                    locationHrid,
                    skillName,
                    goal,
                    effectiveLevel,
                    playerLevel,
                    selectedActionHrids,
                    compareEquipment,
                    teaHridsForRound,
                    alchemyContext
                );
                let candidateScore = candidateResult.score;
                let candidateHasMissingPrice = candidateResult.hasMissingPrice;
                let candidateIsOutlier = candidateResult.isOutlier || false;
                let candidateTeaHrids = teaHridsForRound;

                // FAIL B / OPT-25: Drink Concentration only pays off once a DC-amplified tea is
                // actually active, so scoring this candidate against the round's fixed tea
                // assumption can systematically undervalue it (e.g. it loses under no-tea/an
                // unrelated tea, but a jointly-chosen tea would make it win). Narrowly re-check
                // DC-bearing candidates against their own best tea response - scoped to just these
                // rare items rather than a full per-candidate tea search for every item in every
                // slot, which would be far too expensive to run interactively.
                //
                // Only when there's no Compare loadout: with one active, this candidate must be
                // held to the exact same fixed real-loadout teas as the baseline and every other
                // candidate (the TLA-024 one-slot-replacement invariant) - letting a DC candidate
                // borrow a better tea assumption than the baseline ever gets to use let a strictly
                // lower enhancement level of the SAME item look like it "beat baseline" purely
                // from that mismatch, not from any real gain.
                if (allowJointTeaRecheck && candidate.jointTeas) {
                    // The joint search has no fixed-tea input. Its result, including a miss, is
                    // identical for this candidate/level across every round of this solve.
                    const cache = candidate.jointTeas;
                    if (!cache.has(effectiveLevel)) {
                        const equipment = new Map(compareEquipment);
                        equipment.set(locationHrid, { itemHrid: candidate.hrid, enhancementLevel: effectiveLevel });
                        const result = findOptimalTeas(
                            skillName,
                            goal,
                            null,
                            null,
                            null,
                            alchemyContext,
                            equipment,
                            selectedActionHrids,
                            playerLevel
                        );
                        cache.set(effectiveLevel, result?.optimal);
                    }
                    const optimal = cache.get(effectiveLevel);
                    if (
                        optimal &&
                        isBetterCandidate(
                            optimal.avgScore,
                            optimal.hasMissingPrice,
                            candidateScore,
                            candidateHasMissingPrice
                        )
                    ) {
                        candidateScore = optimal.avgScore;
                        candidateHasMissingPrice = optimal.hasMissingPrice;
                        candidateIsOutlier = optimal.hasOutlierPrice || false;
                        candidateTeaHrids = optimal.teas.map((tea) => tea.hrid);
                    }
                }

                if (isBetterCandidate(candidateScore, candidateHasMissingPrice, bestScore, bestHasMissingPrice)) {
                    bestScore = candidateScore;
                    bestHasMissingPrice = candidateHasMissingPrice;
                    bestIsOutlier = candidateIsOutlier;
                    bestItem = candidate;
                    bestEffectiveLevel = effectiveLevel;
                    bestItemTeaHrids = candidateTeaHrids;
                }
            }

            progression.push({
                breakpoint: bp,
                enhancementLevel: bestItem ? bestEffectiveLevel : bp,
                itemHrid: bestItem?.hrid ?? null,
                itemName: bestItem?.name ?? null,
                score: bestScore,
                // FAIL C / OPT-27: whether this breakpoint's winning score rests on an unresolved
                // required price - an incomplete number, not a verified exact one. Always false
                // for XP-goal skills (XP never touches market prices).
                hasMissingPrice: bestHasMissingPrice,
                isOutlier: bestIsOutlier,
                teaHrids: bestItemTeaHrids,
                isChange: (bestItem?.hrid ?? null) !== lastWinnerHrid,
            });

            lastWinnerHrid = bestItem?.hrid ?? null;
        }

        // Only include slots where at least one item beats the baseline
        if (!progression.some((p) => p.itemHrid !== null)) continue;

        slots[locationHrid] = {
            locationHrid,
            name: SLOT_DISPLAY_NAMES[locationHrid] || locationHrid,
            candidateCount: candidates.length,
            progression,
        };

        // Record the optimal item at max breakpoint for tea optimization
        const maxEntry = progression[progression.length - 1];
        if (maxEntry?.itemHrid) {
            optimalEquipmentAtMax.set(locationHrid, { itemHrid: maxEntry.itemHrid, enhancementLevel: 20 });
        }
    }

    return { slots, optimalEquipmentAtMax };
}

export function optimizeSkill(
    skillName,
    playerLevel,
    selectedActionHrids = null,
    compareLoadout = null,
    alchemyItemOverride = null
) {
    // Gathering skills: score for Gold — captures gathering quantity, rare/essence find + speed/efficiency.
    // Production skills: score for XP — more reliable since it doesn't depend on market prices.
    const goal = GATHERING_SKILLS.has(skillName.toLowerCase()) ? 'gold' : 'xp';
    const gameData = dataManager.getInitClientData();
    if (!gameData?.itemDetailMap) return null;

    const { itemDetailMap } = gameData;
    const playerLevels = buildPlayerLevelMap(skillName, playerLevel);

    const compareEquipment = compareLoadout?.equipment ?? new Map();
    const compareDrinks = compareLoadout?.drinks ?? [];

    // Alchemy Gold/XP are priced against one real item, not averaged across every action of the
    // skill (see resolveActiveAlchemyItemContext's doc) - a manual override wins over the player's
    // live queue, which wins over having no basis at all (score falls back to the pre-existing
    // representative-item XP estimate / Gold-unavailable behavior, see scoreEquipmentSetup).
    const alchemyContext =
        skillName.toLowerCase() === 'alchemy' ? alchemyItemOverride || resolveActiveAlchemyItemContext() : null;

    const xpBaselineResult = scoreEquipmentSetup(
        skillName,
        'xp',
        compareEquipment,
        playerLevel,
        selectedActionHrids,
        compareDrinks,
        alchemyContext
    );
    const goldBaselineResult = scoreEquipmentSetup(
        skillName,
        'gold',
        compareEquipment,
        playerLevel,
        selectedActionHrids,
        compareDrinks,
        alchemyContext
    );
    const xpBaseline = xpBaselineResult.score;
    const goldBaseline = goldBaselineResult.score;
    const baseline = goal === 'xp' ? xpBaseline : goldBaseline;
    const baselineHasMissingPrice =
        goal === 'xp' ? xpBaselineResult.hasMissingPrice : goldBaselineResult.hasMissingPrice;

    // FAIL B / OPT-25: equipment and tea choices can interact - e.g. Guzzling Pouch's Drink
    // Concentration stat only pays off once the tea combo that benefits from it is actually in
    // play, so a single equipment-then-tea pass can permanently miss it (the pouch loses when
    // scored with no tea, and equipment is never revisited after tea search runs). This alternates
    // a full per-slot equipment pass (holding tea fixed) with a full tea search (holding equipment
    // fixed) for a few rounds, feeding each round's tea winner into the next equipment pass. This
    // is coordinate ascent, not exhaustive search: each pass fully re-optimizes its own dimension
    // against the other's current fixed choice, which can surface genuine equipment<->tea
    // interactions, but it proves only a local joint equilibrium (neither side can unilaterally
    // improve further) - never a certified global optimum over the full equipment x tea
    // combination space, which is combinatorially far too large to search exhaustively here.
    // (runEquipmentSlotRound additionally jointly re-checks Drink-Concentration candidates
    // specifically against their own best tea when there's no Compare loadout - see
    // allowJointTeaRecheck below - so this loop isn't the only defense against a pouch-style
    // interaction slipping through a single fixed-tea assumption.)
    //
    // A Compare loadout is a different product concept: "which single-slot swap beats this exact
    // real loadout, holding everything else - including its own real drinks - constant" (the
    // already-accepted TLA-024 one-slot-replacement invariant). So when compareLoadout is active,
    // the round below runs exactly once against compareDrinks, unchanged from the original
    // single-pass behavior, AND the Drink-Concentration joint tea recheck is disabled too (a DC
    // candidate must be held to the exact same fixed loadout teas as every other candidate) - the
    // iterative tea search and the joint DC recheck both only apply to the no-Compare, free
    // equipment+tea recommendation scenario.
    const hasCompareLoadout = compareLoadout != null;
    const MAX_ROUNDS = hasCompareLoadout ? 1 : 3;
    const allowJointTeaRecheck = !hasCompareLoadout;
    const slotCandidates = buildSlotCandidates(itemDetailMap, playerLevels);

    let teaHridsForRound = compareDrinks;
    let slots = {};
    let optimalEquipmentAtMax = new Map();
    let teaResult = null;

    for (let round = 0; round < MAX_ROUNDS; round++) {
        const roundOutcome = runEquipmentSlotRound(
            skillName,
            goal,
            playerLevel,
            selectedActionHrids,
            slotCandidates,
            compareEquipment,
            teaHridsForRound,
            baseline,
            baselineHasMissingPrice,
            alchemyContext,
            allowJointTeaRecheck
        );
        slots = roundOutcome.slots;
        const previousEquipment = optimalEquipmentAtMax;
        optimalEquipmentAtMax = roundOutcome.optimalEquipmentAtMax;

        // The previous search supplied this round's teas. Identical winning gear
        // therefore gives the same tea result, even if lower breakpoints changed.
        if (
            round > 0 &&
            previousEquipment.size === optimalEquipmentAtMax.size &&
            [...optimalEquipmentAtMax].every(([location, entry]) => {
                const previous = previousEquipment.get(location);
                return previous?.itemHrid === entry.itemHrid && previous.enhancementLevel === entry.enhancementLevel;
            })
        ) {
            break;
        }

        teaResult = findOptimalTeas(
            skillName,
            goal,
            null,
            null,
            null,
            alchemyContext,
            optimalEquipmentAtMax,
            selectedActionHrids,
            playerLevel
        );
        const nextTeaHrids = (teaResult?.optimal?.teas || []).map((tea) => tea.hrid);

        // Fixed point: this round's equipment produced the same winning tea combo it was seeded
        // with - another round would just rediscover the identical equipment set.
        const previousTeaHrids = teaHridsForRound;
        const isSameTeaSet =
            nextTeaHrids.length === previousTeaHrids.length &&
            nextTeaHrids.every((hrid) => previousTeaHrids.includes(hrid));
        if (isSameTeaSet) break;
        teaHridsForRound = nextTeaHrids;
    }

    const otherGoal = goal === 'xp' ? 'gold' : 'xp';
    // Neither acquisition costs nor secondary scores affect the next round. Compute them
    // only for the final progression, using each winner's actual teas (including joint wins).
    for (const slot of Object.values(slots)) {
        const currentEquipped = compareEquipment.get(slot.locationHrid) || null;
        slot.progression = slot.progression.map(({ teaHrids, ...entry }) => {
            if (!entry.itemHrid) {
                return { ...entry, cost: 0, costIsIncomplete: false, xpScore: xpBaseline, goldScore: goldBaseline };
            }
            const { cost, costIsIncomplete, isOutlier } = calculateSlotUpgradeCost(
                entry.itemHrid,
                entry.enhancementLevel,
                currentEquipped,
                itemDetailMap
            );
            const secondary = scoreCandidate(
                entry.itemHrid,
                slot.locationHrid,
                skillName,
                otherGoal,
                entry.enhancementLevel,
                playerLevel,
                selectedActionHrids,
                compareEquipment,
                teaHrids,
                alchemyContext
            );
            return {
                ...entry,
                cost,
                costIsIncomplete,
                isOutlier: entry.isOutlier || isOutlier,
                xpScore: goal === 'xp' ? entry.score : secondary.score,
                goldScore: goal === 'gold' ? entry.score : secondary.score,
            };
        });
    }

    const otherTeaResult = findOptimalTeas(
        skillName,
        otherGoal,
        null,
        null,
        null,
        alchemyContext,
        optimalEquipmentAtMax,
        selectedActionHrids,
        playerLevel
    );
    const xpTeaResult = goal === 'xp' ? teaResult : otherTeaResult;
    const goldTeaResult = goal === 'gold' ? teaResult : otherTeaResult;

    // Same equipment + final winning tea combo every equipment slot above was scored against -
    // only the house room's level differs for this one extra recommendation.
    const houseRoomCandidate = getHouseRoomCandidate(
        skillName,
        playerLevel,
        selectedActionHrids,
        compareEquipment,
        teaHridsForRound,
        alchemyContext
    );

    return {
        skill: skillName,
        playerLevel,
        goal,
        xpBaseline,
        goldBaseline,
        slots,
        houseRoomCandidate,
        xpTeaResult: xpTeaResult?.error ? null : xpTeaResult,
        goldTeaResult: goldTeaResult?.error ? null : goldTeaResult,
        alchemyContext,
        alchemyContextIsManual: skillName.toLowerCase() === 'alchemy' && alchemyItemOverride != null,
    };
}
