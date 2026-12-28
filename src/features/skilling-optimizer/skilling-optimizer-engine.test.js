import { describe, test, expect, vi, afterEach } from 'vitest';
import dataManager from '../../core/data-manager.js';

const BACK_LOCATION = '/item_locations/back';
const REFINED_HRID = '/items/chance_cape_refined';
const NONREFINED_HRID = '/items/chance_cape';
const POUCH_LOCATION = '/item_locations/pouch';
const NO_DC_POUCH_HRID = '/items/plain_pouch';
const GUZZLING_POUCH_HRID = '/items/guzzling_pouch';
const GUZZLING_TEA_HRID = '/items/some_tea';
const LOG_SHED_HRID = '/house_rooms/log_shed';

const houseRoomDetailMap = {
    [LOG_SHED_HRID]: {
        name: 'Log Shed',
        usableInActionTypeMap: { '/action_types/woodcutting': true },
        // Level 3 deliberately omitted - exercises the "gap in upgradeCostsMap" fail-safe below
        // (target level 3 is still under maxLevel 4, so it's a priceable-but-missing-data case,
        // not an "already at max" case).
        upgradeCostsMap: {
            1: [{ itemHrid: '/items/coin', count: 1000 }],
            2: [{ itemHrid: '/items/coin', count: 5000 }],
            4: [{ itemHrid: '/items/plank', count: 10 }],
        },
    },
};

const itemDetailMap = {
    [REFINED_HRID]: {
        name: 'Chance Cape ★',
        isTradable: true,
        equipmentDetail: {
            type: '/equipment_types/back',
            noncombatStats: { skillingSpeed: 0.05 },
            levelRequirements: [],
        },
    },
    [NONREFINED_HRID]: {
        name: 'Chance Cape',
        isTradable: true,
        equipmentDetail: {
            type: '/equipment_types/back',
            noncombatStats: { skillingSpeed: 0.02 },
            levelRequirements: [],
        },
    },
    [NO_DC_POUCH_HRID]: {
        name: 'Plain Pouch',
        equipmentDetail: {
            type: '/equipment_types/pouch',
            noncombatStats: { skillingSpeed: 0.01 },
            levelRequirements: [],
        },
    },
    [GUZZLING_POUCH_HRID]: {
        name: 'Guzzling Pouch',
        equipmentDetail: {
            type: '/equipment_types/pouch',
            noncombatStats: { drinkConcentration: 0.1 },
            levelRequirements: [],
        },
    },
};

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: vi.fn(() => ({ itemDetailMap, houseRoomDetailMap })),
        getSkills: vi.fn(() => [{ skillHrid: '/skills/crafting', level: 50 }]),
        getHouseRoomLevel: vi.fn(() => 0),
    },
}));

// Refined items keep a real per-level XP contribution (100 + 1*level) distinct from non-refined
// items' steeper per-level scaling (12*level), so a regression in which level a candidate is
// actually scored at (nominal bp vs a floored level) is numerically detectable.
vi.mock('../../utils/tea-optimizer.js', () => ({
    scoreEquipmentSetup: vi.fn(
        (
            skillName,
            goal,
            equipment,
            playerLevel,
            selectedActionHrids,
            teaHrids,
            alchemyContext,
            houseRoomLevelOverride
        ) => {
            // House-room candidate scoring (getHouseRoomCandidate) - keyed off the override's
            // hypothetical level rather than equipment, so its callers can assert exactly what
            // level was requested without needing a real efficiency/wisdom/rare-find pipeline here.
            if (houseRoomLevelOverride) {
                const base = houseRoomLevelOverride.level * 10;
                return { score: goal === 'xp' ? base : base * 2, hasMissingPrice: false };
            }
            const entry = equipment.get(BACK_LOCATION);
            if (!entry) return { score: 0, hasMissingPrice: false };
            const isRefined = entry.itemHrid === REFINED_HRID;
            const xpRaw = isRefined ? 100 + 1 * entry.enhancementLevel : 0 + 12 * entry.enhancementLevel;
            return { score: goal === 'xp' ? xpRaw : xpRaw * 2, hasMissingPrice: false };
        }
    ),
    findOptimalTeas: vi.fn(() => null),
    getSkillActionsForDisplay: vi.fn(),
    calculateSkillPerformance: vi.fn(),
    resolveActiveAlchemyItemContext: vi.fn(() => null),
    SKILL_TO_ACTION_TYPE: {
        milking: '/action_types/milking',
        foraging: '/action_types/foraging',
        woodcutting: '/action_types/woodcutting',
        cheesesmithing: '/action_types/cheesesmithing',
        crafting: '/action_types/crafting',
        tailoring: '/action_types/tailoring',
        cooking: '/action_types/cooking',
        brewing: '/action_types/brewing',
        alchemy: '/action_types/alchemy',
    },
}));

vi.mock('../../utils/profit-helpers.js', () => ({
    resolveItemPrice: vi.fn(() => ({ price: 0, custom: false, missing: false })),
}));

vi.mock('../enhancement/tooltip-enhancement.js', () => ({
    calculateDirectEnhancementCost: vi.fn(() => ({ cost: null, complete: false, protectFrom: null })),
}));

vi.mock('../../utils/enhancement-config.js', () => ({
    getEnhancingParams: vi.fn(() => ({ enhancingLevel: 100 })),
}));

const { optimizeSkill, buildAchievableEquipment, getHouseRoomCandidate, getRelevantEquipmentLocations } =
    await import('./skilling-optimizer-engine.js');
const { scoreEquipmentSetup, findOptimalTeas, resolveActiveAlchemyItemContext } =
    await import('../../utils/tea-optimizer.js');
const { resolveItemPrice } = await import('../../utils/profit-helpers.js');
const { calculateDirectEnhancementCost } = await import('../enhancement/tooltip-enhancement.js');

describe('optimizeSkill - refined item breakpoint labeling', () => {
    test('a cape (back slot) is the deliberate exception to the refined-item +10 floor', () => {
        const result = optimizeSkill('Crafting', 50, null);
        const progression = result.slots[BACK_LOCATION].progression;

        const byBreakpoint = new Map(progression.map((entry) => [entry.breakpoint, entry]));

        // Real cape breakpoints below +10 (+3, +5, +7 per BREAKPOINTS_BACK) are common enough in
        // practice that a refined cape is scored at its real nominal level there, not clamped to
        // +10 the way other refined slots are - it still wins here purely on higher base stats.
        for (const bp of [3, 5, 7]) {
            const entry = byBreakpoint.get(bp);
            expect(entry.itemHrid).toBe(REFINED_HRID);
            expect(entry.breakpoint).toBe(bp);
            expect(entry.enhancementLevel).toBe(bp);
        }

        // Once the nominal bucket reaches/exceeds +10, the non-refined item's steeper
        // per-level scaling overtakes the refined item.
        for (const bp of [10, 12]) {
            const entry = byBreakpoint.get(bp);
            expect(entry.itemHrid).toBe(NONREFINED_HRID);
            expect(entry.breakpoint).toBe(bp);
            expect(entry.enhancementLevel).toBe(bp);
        }
    });

    test('computes the non-primary goal score at the real nominal level for a cape, never a +10 floor', () => {
        const result = optimizeSkill('Crafting', 50, null);
        const progression = result.slots[BACK_LOCATION].progression;
        const entry = progression.find((e) => e.breakpoint === 3);

        // xpScore is the primary goal (Crafting -> 'xp'), computed at the real nominal level (3):
        // 100 + 1*3 = 103. goldScore must reuse that same real level, not a +10 floor - which
        // would have wrongly produced (100 + 1*10) * 2 = 220 instead of 206.
        expect(entry.xpScore).toBe(103);
        expect(entry.goldScore).toBe(206);
    });
});

describe('optimizeSkill - Compare is a one-slot replacement of the full loadout (TLA-024/OPT-1/2/3)', () => {
    const HEAD_LOCATION = '/item_locations/head';
    const OTHER_ITEM_HRID = '/items/other_helm';

    const compareEquipment = new Map([
        [BACK_LOCATION, { itemHrid: NONREFINED_HRID, enhancementLevel: 5 }],
        [HEAD_LOCATION, { itemHrid: OTHER_ITEM_HRID, enhancementLevel: 3 }],
    ]);
    const compareDrinks = ['/items/compare_tea'];

    const originalImpl = scoreEquipmentSetup.getMockImplementation();

    afterEach(() => {
        scoreEquipmentSetup.mockImplementation(originalImpl);
    });

    test('baseline and every candidate score the full loadout equipment + its drinks, only the tested slot replaced', () => {
        const calls = [];
        scoreEquipmentSetup.mockImplementation(
            (skillName, goal, equipment, playerLevel, selectedActionHrids, teaHrids) => {
                calls.push({ equipment: new Map(equipment), teaHrids });
                // Score by total slot count so a call receiving the full loadout differs measurably
                // from one receiving an otherwise-empty/one-item Map.
                return {
                    score: equipment.size * 100 + (equipment.get(BACK_LOCATION)?.enhancementLevel ?? 0),
                    hasMissingPrice: false,
                };
            }
        );

        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: compareDrinks });

        // The baseline call (empty candidate loop hasn't started yet) must see all 2 loadout slots.
        expect(calls[0].equipment.size).toBe(2);
        expect(calls[0].equipment.get(HEAD_LOCATION)?.itemHrid).toBe(OTHER_ITEM_HRID);
        expect(calls[0].teaHrids).toEqual(compareDrinks);

        // Every candidate call for the BACK slot must still carry the untouched HEAD slot from
        // the same loadout - never an otherwise-empty Map with just the candidate in it.
        const backSlotCalls = calls.filter((c) => c.equipment.has(BACK_LOCATION) && c.equipment.size >= 2);
        expect(backSlotCalls.length).toBeGreaterThan(0);
        for (const call of backSlotCalls) {
            expect(call.equipment.get(HEAD_LOCATION)?.itemHrid).toBe(OTHER_ITEM_HRID);
            expect(call.teaHrids).toEqual(compareDrinks);
        }

        expect(result.xpBaseline).toBe(calls[0].equipment.size * 100 + 5);
    });

    test('an intentionally empty compared slot is distinct from no comparison at all', () => {
        scoreEquipmentSetup.mockImplementation((skillName, goal, equipment) => ({
            score: equipment.size * 100,
            hasMissingPrice: false,
        }));

        // HEAD_LOCATION is intentionally absent from this loadout (an empty slot), never carried
        // over from the default Map() no-comparison baseline used when compareLoadout is null.
        const emptySlotLoadout = new Map([[BACK_LOCATION, { itemHrid: NONREFINED_HRID, enhancementLevel: 1 }]]);
        const withEmptySlot = optimizeSkill('Crafting', 50, null, { equipment: emptySlotLoadout, drinks: [] });
        const withNoComparison = optimizeSkill('Crafting', 50, null, null);

        expect(withEmptySlot.xpBaseline).toBe(100); // one real slot present
        expect(withNoComparison.xpBaseline).toBe(0); // truly empty Map, no comparison at all
    });

    test('without a compareLoadout, baseline/candidates preserve the original empty-Map/no-drinks behavior', () => {
        const calls = [];
        scoreEquipmentSetup.mockImplementation(
            (skillName, goal, equipment, playerLevel, selectedActionHrids, teaHrids) => {
                calls.push({ size: equipment.size, teaHrids });
                return { score: equipment.size, hasMissingPrice: false };
            }
        );

        optimizeSkill('Crafting', 50, null);

        expect(calls[0].size).toBe(0);
        expect(calls[0].teaHrids).toEqual([]);
    });
});

describe('optimizeSkill - equipment recommendation cost (marginal gain per gold / payback support)', () => {
    const originalResolveImpl = resolveItemPrice.getMockImplementation();
    const originalEnhCostImpl = calculateDirectEnhancementCost.getMockImplementation();

    afterEach(() => {
        resolveItemPrice.mockImplementation(originalResolveImpl);
        calculateDirectEnhancementCost.mockImplementation(originalEnhCostImpl);
    });

    test('with no current item in the slot, cost is the full buy price of the winning item', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy') {
                return { price: 1000 * enhancementLevel, custom: false, missing: false };
            }
            return { price: 0, custom: false, missing: false };
        });

        const result = optimizeSkill('Crafting', 50, null);
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.itemHrid).toBe(NONREFINED_HRID);
        expect(entry.cost).toBe(12000);
        expect(entry.costIsIncomplete).toBe(false);
    });

    test('with a current item equipped in the slot (Compare loadout), cost nets the sell price of the current item', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy') {
                return { price: 1000 * enhancementLevel, custom: false, missing: false };
            }
            if (itemHrid === REFINED_HRID && side === 'sell') {
                return { price: 4000, custom: false, missing: false };
            }
            return { price: 0, custom: false, missing: false };
        });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 5 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.itemHrid).toBe(NONREFINED_HRID);
        expect(entry.cost).toBe(12000 - 4000);
    });

    test('a net cost below zero (current item sells for more than the new one costs) floors at zero', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy') {
                return { price: 1000 * enhancementLevel, custom: false, missing: false };
            }
            if (itemHrid === REFINED_HRID && side === 'sell') {
                return { price: 999999, custom: false, missing: false };
            }
            return { price: 0, custom: false, missing: false };
        });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 5 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.cost).toBe(0);
    });

    test('a missing buy or sell price marks the cost as incomplete rather than silently free', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy') {
                return { price: 0, custom: false, missing: true };
            }
            return { price: 0, custom: false, missing: false };
        });

        const result = optimizeSkill('Crafting', 50, null);
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.costIsIncomplete).toBe(true);
    });

    test('an enhancement-level upgrade of the same item, with no market listing at the target level, falls back to a real materials-cost estimate', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy' && enhancementLevel === 12) {
                return { price: 0, custom: false, missing: true }; // no listing at +12
            }
            return { price: 0, custom: false, missing: false };
        });
        calculateDirectEnhancementCost.mockReturnValue({ cost: 7500, complete: true, protectFrom: 0 });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: NONREFINED_HRID, enhancementLevel: 7 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.itemHrid).toBe(NONREFINED_HRID);
        expect(entry.cost).toBe(7500);
        expect(entry.costIsIncomplete).toBe(false);
        expect(calculateDirectEnhancementCost).toHaveBeenCalledWith(NONREFINED_HRID, 7, 12, { enhancingLevel: 100 });
    });

    test('propagates isOutlier from the enhancement-cost fallback estimate', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy' && enhancementLevel === 12) {
                return { price: 0, custom: false, missing: true };
            }
            return { price: 0, custom: false, missing: false };
        });
        calculateDirectEnhancementCost.mockReturnValue({ cost: 7500, complete: true, protectFrom: 0, isOutlier: true });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: NONREFINED_HRID, enhancementLevel: 7 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.isOutlier).toBe(true);
    });

    test('when the enhancement-cost estimate itself cannot complete either, cost is incomplete rather than a fabricated number', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy' && enhancementLevel === 12) {
                return { price: 0, custom: false, missing: true };
            }
            return { price: 0, custom: false, missing: false };
        });
        calculateDirectEnhancementCost.mockReturnValue({ cost: null, complete: false, protectFrom: null });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: NONREFINED_HRID, enhancementLevel: 7 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.cost).toBe(0);
        expect(entry.costIsIncomplete).toBe(true);
    });

    test('a current item that is not tradable is never netted off - the full buy cost of the target stands as-is', () => {
        itemDetailMap[REFINED_HRID].isTradable = false;
        try {
            resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
                if (itemHrid === NONREFINED_HRID && side === 'buy') {
                    return { price: 1000 * enhancementLevel, custom: false, missing: false };
                }
                if (itemHrid === REFINED_HRID && side === 'sell') {
                    return { price: 4000, custom: false, missing: false }; // must never be used
                }
                return { price: 0, custom: false, missing: false };
            });

            const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 5 }]]);
            const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
            const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

            expect(entry.itemHrid).toBe(NONREFINED_HRID);
            expect(entry.cost).toBe(12000); // full buy price, no netting against the untradable current item
        } finally {
            itemDetailMap[REFINED_HRID].isTradable = true;
        }
    });

    test("a cross-item (cross-tier) upgrade with no listing at the target level falls back to the target's own +0 price plus real enhancement materials, still netted against selling the current item", () => {
        resolveItemPrice.mockImplementation((itemHrid, { side, enhancementLevel }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy' && enhancementLevel === 12) {
                return { price: 0, custom: false, missing: true }; // no listing at the target level
            }
            if (itemHrid === NONREFINED_HRID && side === 'buy' && enhancementLevel === 0) {
                return { price: 500, custom: false, missing: false }; // +0 price is resolvable
            }
            if (itemHrid === REFINED_HRID && side === 'sell') {
                return { price: 200, custom: false, missing: false };
            }
            return { price: 0, custom: false, missing: false };
        });
        calculateDirectEnhancementCost.mockReturnValue({ cost: 1000, complete: true, protectFrom: 0 });

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 5 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.itemHrid).toBe(NONREFINED_HRID);
        expect(entry.cost).toBe(500 + 1000 - 200);
        expect(entry.costIsIncomplete).toBe(false);
        expect(calculateDirectEnhancementCost).toHaveBeenCalledWith(NONREFINED_HRID, 0, 12, { enhancingLevel: 100 });
    });

    test('a cross-item upgrade whose target has no resolvable price even at +0 stays incomplete rather than a fabricated number', () => {
        resolveItemPrice.mockImplementation((itemHrid, { side }) => {
            if (itemHrid === NONREFINED_HRID && side === 'buy') {
                return { price: 0, custom: false, missing: true }; // missing at every enhancement level
            }
            return { price: 0, custom: false, missing: false };
        });
        calculateDirectEnhancementCost.mockClear();

        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 5 }]]);
        const result = optimizeSkill('Crafting', 50, null, { equipment: compareEquipment, drinks: [] });
        const entry = result.slots[BACK_LOCATION].progression.find((e) => e.breakpoint === 12);

        expect(entry.itemHrid).toBe(NONREFINED_HRID);
        expect(entry.cost).toBe(0);
        expect(entry.costIsIncomplete).toBe(true);
        expect(calculateDirectEnhancementCost).not.toHaveBeenCalled();
    });
});

test('simulator row discovery includes locked two-hand items and checks skill relevance in one pass', () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    const catalog = new Proxy(
        {
            axe: {
                equipmentDetail: {
                    type: '/equipment_types/two_hand',
                    noncombatStats: { gatheringQuantity: 0.1 },
                    levelRequirements: [{ skillHrid: '/skills/woodcutting', level: 150 }],
                },
            },
            helmet: { equipmentDetail: { type: '/equipment_types/head', noncombatStats: { craftingSpeed: 1 } } },
            ...itemDetailMap,
        },
        { ownKeys }
    );
    dataManager.getInitClientData.mockReturnValueOnce({ itemDetailMap: catalog });
    expect(getRelevantEquipmentLocations('Woodcutting')).toEqual(
        new Set(['/item_locations/main_hand', BACK_LOCATION, POUCH_LOCATION])
    );
    expect(ownKeys).toHaveBeenCalledTimes(1);
});

describe('getRelevantStatsForSkill via getItemsForSlot (TLA-024/OPT-17)', () => {
    test('includes skillingExperience, skill-specific Experience, and drinkConcentration fields', async () => {
        const wisdomCharmHrid = '/items/wisdom_charm_test';
        const skillCharmHrid = '/items/crafting_charm_test';
        const pouchHrid = '/items/guzzling_pouch_test';

        const extendedItemDetailMap = {
            ...itemDetailMap,
            [wisdomCharmHrid]: {
                name: 'Wisdom Charm',
                equipmentDetail: {
                    type: '/equipment_types/charm',
                    noncombatStats: { skillingExperience: 0.1 },
                    levelRequirements: [],
                },
            },
            [skillCharmHrid]: {
                name: 'Crafting Charm',
                equipmentDetail: {
                    type: '/equipment_types/charm',
                    noncombatStats: { craftingExperience: 0.1 },
                    levelRequirements: [],
                },
            },
            [pouchHrid]: {
                name: 'Guzzling Pouch',
                equipmentDetail: {
                    type: '/equipment_types/pouch',
                    noncombatStats: { drinkConcentration: 0.1 },
                    levelRequirements: [],
                },
            },
        };

        vi.doMock('../../core/data-manager.js', () => ({
            default: {
                getInitClientData: vi.fn(() => ({ itemDetailMap: extendedItemDetailMap })),
                getSkills: vi.fn(() => [{ skillHrid: '/skills/crafting', level: 50 }]),
            },
        }));
        vi.resetModules();
        const { getItemsForSlot } = await import('./skilling-optimizer-engine.js');

        const charmItems = getItemsForSlot('/item_locations/charm', 'Crafting').map((i) => i.hrid);
        expect(charmItems).toContain(wisdomCharmHrid);
        expect(charmItems).toContain(skillCharmHrid);

        const pouchItems = getItemsForSlot('/item_locations/pouch', 'Crafting').map((i) => i.hrid);
        expect(pouchItems).toContain(pouchHrid);
    });
});

describe('getItemsForSlot - level requirement gating uses the real skillHrid field', () => {
    test('an item whose skillHrid level requirement the player does not meet is marked unavailable', async () => {
        const highReqHrid = '/items/high_req_charm_test';
        const extendedItemDetailMap = {
            ...itemDetailMap,
            [highReqHrid]: {
                name: 'High Req Charm',
                equipmentDetail: {
                    type: '/equipment_types/charm',
                    noncombatStats: { skillingSpeed: 0.01 },
                    levelRequirements: [{ skillHrid: '/skills/crafting', level: 999 }],
                },
            },
        };

        vi.doMock('../../core/data-manager.js', () => ({
            default: {
                getInitClientData: vi.fn(() => ({ itemDetailMap: extendedItemDetailMap })),
                getSkills: vi.fn(() => [{ skillHrid: '/skills/crafting', level: 50 }]),
            },
        }));
        vi.resetModules();
        const { getItemsForSlot } = await import('./skilling-optimizer-engine.js');

        const entry = getItemsForSlot('/item_locations/charm', 'Crafting').find((i) => i.hrid === highReqHrid);
        expect(entry.available).toBe(false);
        expect(entry.maxReq).toBe(999);
    });

    test('an item whose skillHrid level requirement the player meets is marked available', async () => {
        const lowReqHrid = '/items/low_req_charm_test';
        const extendedItemDetailMap = {
            ...itemDetailMap,
            [lowReqHrid]: {
                name: 'Low Req Charm',
                equipmentDetail: {
                    type: '/equipment_types/charm',
                    noncombatStats: { skillingSpeed: 0.01 },
                    levelRequirements: [{ skillHrid: '/skills/crafting', level: 10 }],
                },
            },
        };

        vi.doMock('../../core/data-manager.js', () => ({
            default: {
                getInitClientData: vi.fn(() => ({ itemDetailMap: extendedItemDetailMap })),
                getSkills: vi.fn(() => [{ skillHrid: '/skills/crafting', level: 50 }]),
            },
        }));
        vi.resetModules();
        const { getItemsForSlot } = await import('./skilling-optimizer-engine.js');

        const entry = getItemsForSlot('/item_locations/charm', 'Crafting').find((i) => i.hrid === lowReqHrid);
        expect(entry.available).toBe(true);
        expect(entry.maxReq).toBe(10);
    });
});

describe('optimizeSkill - Guzzling Pouch / Drink Concentration joint interaction (TLA-024 REOPEN/OPT-25)', () => {
    const originalScoreImpl = scoreEquipmentSetup.getMockImplementation();
    const originalTeaImpl = findOptimalTeas.getMockImplementation();

    afterEach(() => {
        scoreEquipmentSetup.mockImplementation(originalScoreImpl);
        findOptimalTeas.mockImplementation(originalTeaImpl);
    });

    test('scans once and reuses joint searches, but scores fixed teas anew and prices only final winners', () => {
        const ownKeys = vi.fn(Reflect.ownKeys);
        const catalog = new Proxy(itemDetailMap, { ownKeys });
        dataManager.getInitClientData.mockReturnValueOnce({ itemDetailMap: catalog });
        findOptimalTeas.mockClear();
        scoreEquipmentSetup.mockClear();
        resolveItemPrice.mockClear();
        findOptimalTeas.mockImplementation((_skill, _goal, _l, _a, _c, _ctx, equipment) => ({
            optimal: {
                teas: [{ hrid: equipment.size === 1 ? GUZZLING_TEA_HRID : '/items/round_tea' }],
                avgScore: 100,
                hasMissingPrice: false,
                hasOutlierPrice: true,
            },
        }));
        scoreEquipmentSetup.mockImplementation((_skill, goal, equipment, _level, _actions, teas) => ({
            score: goal === 'gold' && teas.includes(GUZZLING_TEA_HRID) ? 200 : equipment.size,
            hasMissingPrice: false,
        }));

        const result = optimizeSkill('Crafting', 50);
        const pouch = result.slots[POUCH_LOCATION].progression;
        expect(ownKeys).toHaveBeenCalledTimes(1);
        expect(pouch[0]).toMatchObject({ score: 100, goldScore: 200, isOutlier: true });
        expect(pouch[0]).not.toHaveProperty('teaHrids');
        const jointCalls = findOptimalTeas.mock.calls.filter((args) => args[6].size === 1);
        expect(jointCalls).toHaveLength(pouch.length);
        const gearSearches = findOptimalTeas.mock.calls.filter((args) => args[6].size === 2);
        expect(gearSearches.map((args) => args[1])).toEqual(['xp', 'gold']);
        const fixed = scoreEquipmentSetup.mock.calls.filter(
            (args) => args[1] === 'xp' && args[2].get(POUCH_LOCATION)?.itemHrid === GUZZLING_POUCH_HRID
        );
        expect(fixed.filter((args) => args[5].length === 0)).toHaveLength(pouch.length);
        expect(fixed.filter((args) => args[5][0] === '/items/round_tea')).toHaveLength(pouch.length);
        const finalCount = pouch.length + result.slots[BACK_LOCATION].progression.length;
        expect(resolveItemPrice).toHaveBeenCalledTimes(finalCount);
        const secondary = scoreEquipmentSetup.mock.calls.filter((args) => args[1] === 'gold' && args[2].size);
        expect(secondary).toHaveLength(finalCount);
    });

    test('reruns the primary tea search if the previous teas changed the winning gear', () => {
        const searches = [];
        findOptimalTeas.mockImplementation((_skill, goal, _l, _a, _c, _ctx, equipment) => {
            if (equipment.size !== 2 || goal !== 'xp') return null;
            const cape = equipment.get(BACK_LOCATION).itemHrid;
            searches.push(cape);
            return { optimal: { teas: [{ hrid: GUZZLING_TEA_HRID }], avgScore: 10 } };
        });
        scoreEquipmentSetup.mockImplementation((_skill, _goal, equipment, _level, _actions, teas) => {
            const preferred = teas.length ? NONREFINED_HRID : REFINED_HRID;
            const score = equipment.get(BACK_LOCATION)?.itemHrid === preferred ? 10 : equipment.size;
            return { score, hasMissingPrice: false };
        });
        const result = optimizeSkill('Crafting', 50);
        expect(searches).toEqual([REFINED_HRID, NONREFINED_HRID]);
        expect(result.slots[BACK_LOCATION].progression.at(-1).itemHrid).toBe(NONREFINED_HRID);
    });

    test('a Drink Concentration item that loses under a fixed no-tea score still wins once jointly evaluated against its own best tea', () => {
        // The fixed-tea score never distinguishes which tea is active, so Guzzling Pouch is
        // systematically undervalued (1) versus a plain, tea-independent pouch (10) unless the
        // engine jointly re-checks it against a tea search of its own.
        scoreEquipmentSetup.mockImplementation((_skillName, _goal, equipment) => {
            const entry = equipment.get(POUCH_LOCATION);
            if (!entry) return { score: 0, hasMissingPrice: false };
            if (entry.itemHrid === GUZZLING_POUCH_HRID) return { score: 1, hasMissingPrice: false };
            if (entry.itemHrid === NO_DC_POUCH_HRID) return { score: 10, hasMissingPrice: false };
            return { score: 0, hasMissingPrice: false };
        });

        findOptimalTeas.mockImplementation((_skillName, _goal, _l, _a, _c, _al, equipmentOverride) => {
            const hasPouch = equipmentOverride?.get(POUCH_LOCATION)?.itemHrid === GUZZLING_POUCH_HRID;
            if (!hasPouch) return { optimal: null };
            // Only Guzzling Pouch's amplified Drink Concentration makes this tea worth running.
            return { optimal: { teas: [{ hrid: GUZZLING_TEA_HRID, name: 'Some Tea' }], avgScore: 100 } };
        });

        const result = optimizeSkill('Crafting', 50, null);

        const pouchProgression = result.slots[POUCH_LOCATION].progression;
        const maxEntry = pouchProgression[pouchProgression.length - 1];
        expect(maxEntry.itemHrid).toBe(GUZZLING_POUCH_HRID);
        expect(maxEntry.score).toBe(100);
    });

    test('with a Compare loadout active, the joint tea recheck is disabled - a DC candidate is held to the same fixed loadout teas as everything else', () => {
        // Same fixed-tea scores as above (Guzzling Pouch loses 1 vs 10), and the SAME
        // favorable-looking joint tea mock is still wired up - but with a Compare loadout active,
        // the engine must never call into it: every candidate, DC or not, is scored purely
        // against the loadout's own real teas. If this regressed, Guzzling Pouch would wrongly
        // win at 100 here exactly like the no-Compare case above.
        scoreEquipmentSetup.mockImplementation((_skillName, _goal, equipment) => {
            const entry = equipment.get(POUCH_LOCATION);
            if (!entry) return { score: 0, hasMissingPrice: false };
            if (entry.itemHrid === GUZZLING_POUCH_HRID) return { score: 1, hasMissingPrice: false };
            if (entry.itemHrid === NO_DC_POUCH_HRID) return { score: 10, hasMissingPrice: false };
            return { score: 0, hasMissingPrice: false };
        });

        findOptimalTeas.mockImplementation((_skillName, _goal, _l, _a, _c, _al, equipmentOverride) => {
            const hasPouch = equipmentOverride?.get(POUCH_LOCATION)?.itemHrid === GUZZLING_POUCH_HRID;
            if (!hasPouch) return { optimal: null };
            return { optimal: { teas: [{ hrid: GUZZLING_TEA_HRID, name: 'Some Tea' }], avgScore: 100 } };
        });

        const result = optimizeSkill('Crafting', 50, null, { equipment: new Map(), drinks: [] });

        const pouchProgression = result.slots[POUCH_LOCATION].progression;
        const maxEntry = pouchProgression[pouchProgression.length - 1];
        expect(maxEntry.itemHrid).toBe(NO_DC_POUCH_HRID);
        expect(maxEntry.score).toBe(10);
    });
});

describe('optimizeSkill - missing-price completeness through equipment Gold ranking (TLA-024 REOPEN/OPT-27)', () => {
    const originalScoreImpl = scoreEquipmentSetup.getMockImplementation();

    afterEach(() => {
        scoreEquipmentSetup.mockImplementation(originalScoreImpl);
    });

    test('an incomplete (missing-price) higher score never beats a complete lower score', () => {
        scoreEquipmentSetup.mockImplementation((_skillName, _goal, equipment) => {
            const entry = equipment.get(BACK_LOCATION);
            if (!entry) return { score: 0, hasMissingPrice: false };
            if (entry.itemHrid === REFINED_HRID) return { score: 500, hasMissingPrice: true };
            if (entry.itemHrid === NONREFINED_HRID) return { score: 50, hasMissingPrice: false };
            return { score: 0, hasMissingPrice: false };
        });

        const result = optimizeSkill('Milking', 50, null);

        const progression = result.slots[BACK_LOCATION].progression;
        const maxEntry = progression[progression.length - 1];
        expect(maxEntry.itemHrid).toBe(NONREFINED_HRID);
        expect(maxEntry.score).toBe(50);
        expect(maxEntry.hasMissingPrice).toBe(false);
    });

    test('when every candidate (including baseline) is incomplete, the highest incomplete score still wins and is marked incomplete', () => {
        // Baseline shares the same missing action price as every candidate here - this is the
        // realistic shape (an unresolved price affects the action regardless of equipment), unlike
        // an artificial scenario where baseline alone stays complete while every real item doesn't.
        scoreEquipmentSetup.mockImplementation((_skillName, _goal, equipment) => {
            const entry = equipment.get(BACK_LOCATION);
            if (!entry) return { score: 0, hasMissingPrice: true };
            if (entry.itemHrid === REFINED_HRID) return { score: 500, hasMissingPrice: true };
            if (entry.itemHrid === NONREFINED_HRID) return { score: 50, hasMissingPrice: true };
            return { score: 0, hasMissingPrice: true };
        });

        const result = optimizeSkill('Milking', 50, null);

        const progression = result.slots[BACK_LOCATION].progression;
        const maxEntry = progression[progression.length - 1];
        expect(maxEntry.itemHrid).toBe(REFINED_HRID);
        expect(maxEntry.hasMissingPrice).toBe(true);
    });
});

describe('optimizeSkill - Alchemy item-basis resolution (auto-detect vs manual override)', () => {
    const originalScoreImpl = scoreEquipmentSetup.getMockImplementation();
    const originalTeaImpl = findOptimalTeas.getMockImplementation();
    const originalResolveActiveImpl = resolveActiveAlchemyItemContext.getMockImplementation();

    afterEach(() => {
        scoreEquipmentSetup.mockImplementation(originalScoreImpl);
        findOptimalTeas.mockImplementation(originalTeaImpl);
        resolveActiveAlchemyItemContext.mockImplementation(originalResolveActiveImpl);
    });

    test('auto-detects from the live queue and threads it into scoreEquipmentSetup/findOptimalTeas', () => {
        const liveContext = { actionType: 'decompose', itemHrid: '/items/moonstone', enhancementLevel: 3 };
        resolveActiveAlchemyItemContext.mockImplementation(() => liveContext);

        const scoreCalls = [];
        scoreEquipmentSetup.mockImplementation((_skillName, _goal, _equipment, _playerLevel, _sel, _teas, ctx) => {
            scoreCalls.push(ctx);
            return { score: 0, hasMissingPrice: false };
        });
        const teaCalls = [];
        findOptimalTeas.mockImplementation((_skillName, _goal, _l, _a, _c, ctx) => {
            teaCalls.push(ctx);
            return { optimal: null };
        });

        const result = optimizeSkill('Alchemy', 30, null);

        expect(result.alchemyContext).toEqual(liveContext);
        expect(result.alchemyContextIsManual).toBe(false);
        expect(scoreCalls.every((ctx) => ctx === liveContext)).toBe(true);
        expect(teaCalls.length).toBeGreaterThan(0);
        expect(teaCalls.every((ctx) => ctx === liveContext)).toBe(true);
    });

    test('a manual override wins over the live queue', () => {
        resolveActiveAlchemyItemContext.mockImplementation(() => ({
            actionType: 'coinify',
            itemHrid: '/items/live_item',
            enhancementLevel: 0,
        }));
        const manualContext = { actionType: 'transmute', itemHrid: '/items/manual_item', enhancementLevel: 5 };

        const result = optimizeSkill('Alchemy', 30, null, null, manualContext);

        expect(result.alchemyContext).toEqual(manualContext);
        expect(result.alchemyContextIsManual).toBe(true);
    });

    test('never resolves or applies an Alchemy context for a different skill', () => {
        resolveActiveAlchemyItemContext.mockClear();
        resolveActiveAlchemyItemContext.mockImplementation(() => {
            throw new Error('must not be called for non-Alchemy skills');
        });

        const result = optimizeSkill('Crafting', 50, null);

        expect(result.alchemyContext).toBeNull();
        expect(result.alchemyContextIsManual).toBe(false);
        expect(resolveActiveAlchemyItemContext).not.toHaveBeenCalled();
    });

    test('with no live queue and no override, falls back to null context (pre-existing behavior)', () => {
        resolveActiveAlchemyItemContext.mockImplementation(() => null);

        const result = optimizeSkill('Alchemy', 30, null);

        expect(result.alchemyContext).toBeNull();
        expect(result.alchemyContextIsManual).toBe(false);
    });
});

describe('buildAchievableEquipment - AVG XP/HR-AVG GOLD/HR must not silently disconnect from the Compare loadout', () => {
    const HEAD_LOCATION = '/item_locations/head';
    const OWNED_UPGRADE_HRID = '/items/owned_upgrade';
    const UNOWNED_UPGRADE_HRID = '/items/unowned_upgrade';
    const LOADOUT_BACK_ITEM = '/items/loadout_back_item';
    const LOADOUT_HEAD_ITEM = '/items/loadout_head_item';

    function makeSlots(overrides) {
        return {
            [BACK_LOCATION]: { progression: [{ itemHrid: OWNED_UPGRADE_HRID }] },
            [HEAD_LOCATION]: { progression: [{ itemHrid: UNOWNED_UPGRADE_HRID }] },
            ...overrides,
        };
    }

    test('a slot with no owned upgrade keeps the Compare loadout item instead of dropping out', () => {
        const enhMap = new Map([[OWNED_UPGRADE_HRID, 10]]); // UNOWNED_UPGRADE_HRID not owned
        const loadoutItemMap = new Map([
            [BACK_LOCATION, { itemHrid: LOADOUT_BACK_ITEM, enhancementLevel: 3 }],
            [HEAD_LOCATION, { itemHrid: LOADOUT_HEAD_ITEM, enhancementLevel: 5 }],
        ]);

        const result = buildAchievableEquipment(makeSlots(), enhMap, loadoutItemMap);

        // BACK has an owned upgrade - it replaces the loadout's item.
        expect(result.get(BACK_LOCATION)).toEqual({ itemHrid: OWNED_UPGRADE_HRID, enhancementLevel: 10 });
        // HEAD's recommended upgrade isn't owned - it must keep the loadout's real item, not be
        // empty/absent (the bug: previously this slot vanished from the achievable scenario).
        expect(result.get(HEAD_LOCATION)).toEqual({ itemHrid: LOADOUT_HEAD_ITEM, enhancementLevel: 5 });
    });

    test('with no Compare loadout selected, a slot with no owned upgrade stays empty (unchanged pre-existing behavior)', () => {
        const enhMap = new Map([[OWNED_UPGRADE_HRID, 10]]);

        const result = buildAchievableEquipment(makeSlots(), enhMap, null);

        expect(result.get(BACK_LOCATION)).toEqual({ itemHrid: OWNED_UPGRADE_HRID, enhancementLevel: 10 });
        expect(result.has(HEAD_LOCATION)).toBe(false);
    });

    test('a slot present in the Compare loadout but absent from optimizeSkill results (nothing beat baseline) keeps its loadout item untouched', () => {
        const enhMap = new Map();
        const loadoutItemMap = new Map([[BACK_LOCATION, { itemHrid: LOADOUT_BACK_ITEM, enhancementLevel: 7 }]]);

        const result = buildAchievableEquipment({}, enhMap, loadoutItemMap);

        expect(result.get(BACK_LOCATION)).toEqual({ itemHrid: LOADOUT_BACK_ITEM, enhancementLevel: 7 });
    });

    test('handles a null/undefined slots argument without throwing', () => {
        expect(() => buildAchievableEquipment(null, new Map(), null)).not.toThrow();
        expect(() => buildAchievableEquipment(undefined, new Map(), null)).not.toThrow();
    });
});

describe('getHouseRoomCandidate - house room upgrade suggestion (§5)', () => {
    afterEach(() => {
        dataManager.getHouseRoomLevel.mockReturnValue(0);
        resolveItemPrice.mockReturnValue({ price: 0, custom: false, missing: false });
    });

    test('returns null when the skill has no dedicated house room mapping', () => {
        expect(getHouseRoomCandidate('Combat', 50, null, new Map(), [], null)).toBeNull();
    });

    test('returns null when the mapped room has no upgradeCostsMap in game data (Cheesesmithing -> Forge, not fixtured)', () => {
        expect(getHouseRoomCandidate('Cheesesmithing', 50, null, new Map(), [], null)).toBeNull();
    });

    test('returns null when the room is already at its max level', () => {
        dataManager.getHouseRoomLevel.mockReturnValue(4); // maxLevel from the fixture is 4
        expect(getHouseRoomCandidate('Woodcutting', 50, null, new Map(), [], null)).toBeNull();
    });

    test('prices the upgrade and scores both goals at the hypothetical next level, not equipment', () => {
        dataManager.getHouseRoomLevel.mockReturnValue(1); // -> target level 2, coin-only cost
        const compareEquipment = new Map([[BACK_LOCATION, { itemHrid: REFINED_HRID, enhancementLevel: 10 }]]);

        const candidate = getHouseRoomCandidate('Woodcutting', 50, null, compareEquipment, [], null);

        expect(candidate.houseRoomHrid).toBe(LOG_SHED_HRID);
        expect(candidate.roomName).toBe('Log Shed');
        expect(candidate.currentLevel).toBe(1);
        expect(candidate.targetLevel).toBe(2);
        expect(candidate.cost).toBe(5000);
        expect(candidate.costIsIncomplete).toBe(false);
        // Mocked scoreEquipmentSetup keys off houseRoomLevelOverride.level (2), not equipment -
        // proves the equipment map is passed through unmodified but the room level is what varies.
        expect(candidate.xpScore).toBe(20);
        expect(candidate.goldScore).toBe(40);
    });

    test('marks the cost incomplete when upgradeCostsMap has no entry for the target level (gap in game data)', () => {
        dataManager.getHouseRoomLevel.mockReturnValue(2); // -> target level 3, deliberately absent from the fixture

        const candidate = getHouseRoomCandidate('Woodcutting', 50, null, new Map(), [], null);

        expect(candidate.targetLevel).toBe(3);
        expect(candidate.cost).toBe(0);
        expect(candidate.costIsIncomplete).toBe(true);
    });

    test('resolves a non-coin material cost via resolveItemPrice, buy side', () => {
        dataManager.getHouseRoomLevel.mockReturnValue(3); // -> target level 4, priced in planks
        resolveItemPrice.mockReturnValue({ price: 50, custom: false, missing: false });

        const candidate = getHouseRoomCandidate('Woodcutting', 50, null, new Map(), [], null);

        expect(resolveItemPrice).toHaveBeenCalledWith('/items/plank', { side: 'buy' });
        expect(candidate.cost).toBe(500); // 10 planks * 50
        expect(candidate.costIsIncomplete).toBe(false);
    });

    test('marks cost incomplete (never silently free) when a required material price is unresolved', () => {
        dataManager.getHouseRoomLevel.mockReturnValue(3); // -> target level 4, priced in planks
        resolveItemPrice.mockReturnValue({ price: 0, custom: false, missing: true });

        const candidate = getHouseRoomCandidate('Woodcutting', 50, null, new Map(), [], null);

        expect(candidate.cost).toBe(0);
        expect(candidate.costIsIncomplete).toBe(true);
    });
});
