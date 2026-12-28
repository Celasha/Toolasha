import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import { getItemPrices } from '../../utils/market-data.js';

const {
    mockGetInitClientData,
    mockGetCharacterGuildBuffLevel,
    mockGetItemPrice,
    mockGetSettingValue,
    mockGetSetting,
    mockGetCombinedData,
    mockGetPricesBatch,
    mockIsExcluded,
    mockGetExclusions,
    mockGetAllSnapshots,
    mockGetMarketValue,
    mockCheckOutlier,
    mockGetUntradableCapeValue,
    mockGetMarketPriceCacheKey,
    mockCalculateEnhancementStatsBatch,
    mockCalculateEnhancementPath,
} = vi.hoisted(() => ({
    mockGetInitClientData: vi.fn(),
    mockGetCharacterGuildBuffLevel: vi.fn(),
    mockGetItemPrice: vi.fn(),
    mockGetSettingValue: vi.fn(),
    mockGetSetting: vi.fn(),
    mockGetCombinedData: vi.fn(),
    mockGetPricesBatch: vi.fn(),
    mockIsExcluded: vi.fn(),
    mockGetExclusions: vi.fn(() => []),
    mockGetAllSnapshots: vi.fn(() => []),
    mockGetMarketValue: vi.fn(() => null),
    mockCheckOutlier: vi.fn((_itemHrid, _level, rawValue) => ({ value: rawValue, isOutlier: false })),
    mockGetUntradableCapeValue: vi.fn(),
    mockGetMarketPriceCacheKey: vi.fn(() => []),
    mockCalculateEnhancementStatsBatch: vi.fn(),
    mockCalculateEnhancementPath: vi.fn(() => null),
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: mockGetInitClientData,
        getCharacterGuildBuffLevel: mockGetCharacterGuildBuffLevel,
        getCombinedData: mockGetCombinedData,
        getItemDetails: vi.fn(() => null),
    },
}));
vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: mockGetSetting,
        getSettingValue: mockGetSettingValue,
    },
}));
vi.mock('../../utils/market-data.js', () => ({
    getItemPrice: mockGetItemPrice,
    getItemPriceOutlierInfo: (hrid, opts) => ({ value: mockGetItemPrice(hrid, opts), isOutlier: false }),
    getItemPrices: vi.fn(),
    getMarketPriceCacheKey: mockGetMarketPriceCacheKey,
}));
vi.mock('../../api/marketplace.js', () => ({
    default: {
        isLoaded: () => true,
        fetch: vi.fn(),
        getPricesBatch: mockGetPricesBatch,
        getPrice: vi.fn(() => ({ ask: 0, bid: 0 })),
    },
}));
vi.mock('../../api/market-values.js', () => ({
    default: { getValue: mockGetMarketValue, checkOutlier: mockCheckOutlier },
}));
vi.mock('./networth-exclusions.js', () => ({
    isExcluded: mockIsExcluded,
    getExclusions: mockGetExclusions,
}));
vi.mock('../../core/loadout-state.js', () => ({
    default: {
        getAllSnapshots: mockGetAllSnapshots,
    },
}));
vi.mock('./networth-cache.js', () => ({
    default: {
        get: vi.fn(() => null),
        set: vi.fn(),
        checkAndInvalidate: vi.fn(),
    },
}));
vi.mock('../../utils/ability-cost-calculator.js', () => ({
    calculateAbilityCost: vi.fn((_hrid, level) => ({ cost: level * 100, isOutlier: false })),
}));
vi.mock('../../utils/house-cost-calculator.js', () => ({
    calculateHouseBuildCost: vi.fn(() => ({ cost: 345, isOutlier: true })),
}));
vi.mock('../enhancement/tooltip-enhancement.js', () => ({ calculateEnhancementPath: mockCalculateEnhancementPath }));
vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: vi.fn(() => ({})) }));
vi.mock('../enhancement/untradable-cape-value.js', () => ({ getUntradableCapeValue: mockGetUntradableCapeValue }));
vi.mock('../tasks/task-profit-calculator.js', () => ({ calculateTaskTokenValue: vi.fn(() => null) }));
const mockCalculateLabyrinthItemValue = vi.hoisted(() => vi.fn());
vi.mock('../../utils/token-valuation.js', async (importOriginal) => ({
    DUNGEON_TOKEN_HRIDS: (await importOriginal()).DUNGEON_TOKEN_HRIDS,
    calculateDungeonTokenValue: vi.fn(() => ({ value: 123, isOutlier: false })),
    calculateLabyrinthItemValue: mockCalculateLabyrinthItemValue,
    LABYRINTH_VALUED_HRIDS: new Set(['/items/labyrinth_token', '/items/seal_of_damage']),
}));
vi.mock('../market/expected-value-calculator.js', () => ({
    default: { isInitialized: false, calculateExpectedValue: vi.fn(() => null) },
}));
vi.mock('../../utils/networth-worker-manager.js', () => ({
    calculateItemValueBatch: vi.fn(() => []),
    calculateEnhancementStatsBatch: mockCalculateEnhancementStatsBatch,
}));
vi.mock('../combat-stats/combat-stats-calculator.js', () => ({ DUNGEON_CHEST_CHEST_KEYS: {} }));
vi.mock('../../utils/game-lookups.js', () => ({ getShopCoinCost: vi.fn(() => 0) }));
vi.mock('../../utils/profit-constants.js', () => ({
    MARKET_TAX: 0.02,
    COWBELL_BAG_HRID: '/items/bag_of_10_cowbells',
    COWBELL_BAG_TAX: 0.18,
}));
import networthCache from './networth-cache.js';
import { calculateDungeonTokenValue } from '../../utils/token-valuation.js';
import {
    calculateAllHousesCost,
    calculateAllGuildShrinesCost,
    buildGuildBuffDisplayName,
    calculateNetworth,
    calculateItemValue,
} from './networth-calculator.js';

const FORCE_COMBAT = '/guild_buffs/force_combat';
const FORCE_SKILLING = '/guild_buffs/force_skilling';
const RARITY_COMBAT = '/guild_buffs/rarity_combat';
const CREDIT_BROWN = '/items/brown_guild_credit';
const CREDIT_WHITE = '/items/white_guild_credit';
const CONVERSION_ITEM = '/items/coal';

function creditConversionItems() {
    return {
        [CONVERSION_ITEM]: {
            guildCreditConversions: [{ creditItemHrid: CREDIT_BROWN, itemCount: 1, creditCount: 10 }],
        },
    };
}

test('applies cost records from house levels and dungeon token conversions', async () => {
    mockGetInitClientData.mockReturnValue({ houseRoomDetailMap: { '/house_rooms/kitchen': { name: 'Kitchen' } } });
    const houses = calculateAllHousesCost({ '/house_rooms/kitchen': { level: 1 } });
    expect(houses.totalCost).toBe(345);
    expect(houses.breakdown[0]).toMatchObject({ cost: 345, isOutlier: true });
    expect(await calculateItemValue({ itemHrid: '/items/pirate_token', count: 2 })).toBe(246);
    expect(calculateDungeonTokenValue).toHaveBeenCalledWith('/items/pirate_token', 'profitCalc_pricingMode', null);
});

describe('buildGuildBuffDisplayName', () => {
    test('formats known shrine + combat buff', () => {
        expect(buildGuildBuffDisplayName(FORCE_COMBAT, { shrineHrid: '/guild_shrines/force', isCombat: true })).toBe(
            'Shrine of Force - Combat'
        );
    });

    test('formats known shrine + skilling buff', () => {
        expect(buildGuildBuffDisplayName(FORCE_SKILLING, { shrineHrid: '/guild_shrines/force', isCombat: false })).toBe(
            'Shrine of Force - Skilling'
        );
    });

    test('falls back to slug for an unrecognized shrine hrid', () => {
        expect(
            buildGuildBuffDisplayName('/guild_buffs/mystery_combat', {
                shrineHrid: '/guild_shrines/mystery',
                isCombat: true,
            })
        ).toBe('Shrine of mystery - Combat');
    });
});

describe('calculateAllGuildShrinesCost', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetSettingValue.mockReturnValue('ask');
    });

    test('returns empty result when game data has no guildBuffDetailMap', () => {
        mockGetInitClientData.mockReturnValue({});
        const result = calculateAllGuildShrinesCost();
        expect(result).toEqual({ totalCost: 0, breakdown: [] });
    });

    test('skips buffs at level 0 (not purchased)', () => {
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: { shrineHrid: '/guild_shrines/force', isCombat: true, levelCosts: {} },
            },
            itemDetailMap: {},
        });
        mockGetCharacterGuildBuffLevel.mockReturnValue(0);

        const result = calculateAllGuildShrinesCost();
        expect(result).toEqual({ totalCost: 0, breakdown: [] });
    });

    test('prices only the Guild Credit portion of each level, ignoring Guild Token cost entirely', () => {
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: {
                    shrineHrid: '/guild_shrines/force',
                    isCombat: true,
                    levelCosts: {
                        1: {
                            guildTokenCost: 400,
                            creditCosts: [{ itemHrid: CREDIT_BROWN, count: 2000 }],
                        },
                    },
                },
            },
            itemDetailMap: creditConversionItems(),
        });
        mockGetCharacterGuildBuffLevel.mockImplementation((hrid) => (hrid === FORCE_COMBAT ? 1 : 0));
        // 1 coal -> 10 brown credits, priced at ask 50 -> 5 gold/credit
        mockGetItemPrice.mockImplementation((hrid, opts) => {
            if (hrid === CONVERSION_ITEM && opts?.mode === 'ask') return 50;
            return null;
        });

        const result = calculateAllGuildShrinesCost();

        // 2000 credits * 5 gold/credit = 10000; guildTokenCost (400) contributes nothing
        expect(result.totalCost).toBe(10000);
        expect(result.breakdown).toEqual([
            { hrid: FORCE_COMBAT, name: 'Shrine of Force - Combat', level: 1, cost: 10000 },
        ]);
    });

    test('sums costs across multiple levels for a single buff', () => {
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: {
                    shrineHrid: '/guild_shrines/force',
                    isCombat: true,
                    levelCosts: {
                        1: { guildTokenCost: 400, creditCosts: [{ itemHrid: CREDIT_BROWN, count: 2000 }] },
                        2: { guildTokenCost: 800, creditCosts: [{ itemHrid: CREDIT_BROWN, count: 6000 }] },
                    },
                },
            },
            itemDetailMap: creditConversionItems(),
        });
        mockGetCharacterGuildBuffLevel.mockReturnValue(2);
        mockGetItemPrice.mockImplementation((hrid, opts) => {
            if (hrid === CONVERSION_ITEM && opts?.mode === 'ask') return 50;
            return null;
        });

        const result = calculateAllGuildShrinesCost();

        // level 1: 2000 * 5 = 10000; level 2: 6000 * 5 = 30000; total 40000
        expect(result.totalCost).toBe(40000);
        expect(result.breakdown[0].level).toBe(2);
        expect(result.breakdown[0].cost).toBe(40000);
    });

    test('a credit item with no priced conversion contributes zero without throwing', () => {
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: {
                    shrineHrid: '/guild_shrines/force',
                    isCombat: true,
                    levelCosts: {
                        1: { guildTokenCost: 400, creditCosts: [{ itemHrid: CREDIT_WHITE, count: 2000 }] },
                    },
                },
            },
            itemDetailMap: {}, // no conversion items at all -> cheapestPerCredit map is empty
        });
        mockGetCharacterGuildBuffLevel.mockReturnValue(1);

        const result = calculateAllGuildShrinesCost();

        expect(result.totalCost).toBe(0);
        expect(result.breakdown).toEqual([{ hrid: FORCE_COMBAT, name: 'Shrine of Force - Combat', level: 1, cost: 0 }]);
    });

    test('uses bid pricing when networth_pricingMode is set to bid', () => {
        mockGetSettingValue.mockReturnValue('bid');
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: {
                    shrineHrid: '/guild_shrines/force',
                    isCombat: true,
                    levelCosts: {
                        1: { guildTokenCost: 400, creditCosts: [{ itemHrid: CREDIT_BROWN, count: 100 }] },
                    },
                },
            },
            itemDetailMap: creditConversionItems(),
        });
        mockGetCharacterGuildBuffLevel.mockReturnValue(1);
        mockGetItemPrice.mockImplementation((hrid, opts) => {
            if (hrid !== CONVERSION_ITEM) return null;
            if (opts?.mode === 'ask') return 100;
            if (opts?.mode === 'bid') return 40;
            return null;
        });

        const result = calculateAllGuildShrinesCost();

        // bid: 1 coal -> 10 credits at 40 gold -> 4 gold/credit; 100 credits * 4 = 400
        expect(result.totalCost).toBe(400);
    });

    test('aggregates multiple purchased buffs and sorts breakdown by cost descending', () => {
        mockGetInitClientData.mockReturnValue({
            guildBuffDetailMap: {
                [FORCE_COMBAT]: {
                    shrineHrid: '/guild_shrines/force',
                    isCombat: true,
                    levelCosts: { 1: { creditCosts: [{ itemHrid: CREDIT_BROWN, count: 1000 }] } },
                },
                [RARITY_COMBAT]: {
                    shrineHrid: '/guild_shrines/rarity',
                    isCombat: true,
                    levelCosts: { 1: { creditCosts: [{ itemHrid: CREDIT_BROWN, count: 5000 }] } },
                },
            },
            itemDetailMap: creditConversionItems(),
        });
        mockGetCharacterGuildBuffLevel.mockReturnValue(1);
        mockGetItemPrice.mockImplementation((hrid, opts) => (opts?.mode === 'ask' ? 10 : null));

        const result = calculateAllGuildShrinesCost();

        expect(result.totalCost).toBe(1000 + 5000); // (1000*1) + (5000*1) at 1 gold/credit
        expect(result.breakdown.map((b) => b.hrid)).toEqual([RARITY_COMBAT, FORCE_COMBAT]);
    });
});

// TLA-037: Net Worth exclusions must apply consistently — Currency category must not bypass Coin,
// and loadout-identity exclusions must apply to Inventory the same way they already apply to Equipped.
describe('calculateNetworth - exclusions (TLA-037)', () => {
    const CATEGORY_CURRENCY = '/item_categories/currency';
    const CATEGORY_WEAPON = '/item_categories/weapon';
    const CATEGORY_POTION = '/item_categories/potion';

    const ITEM_DETAIL_MAP = {
        '/items/coin': { name: 'Coin', categoryHrid: CATEGORY_CURRENCY },
        '/items/silver_coin': { name: 'Silver Coin', categoryHrid: CATEGORY_CURRENCY },
        '/items/sword': { name: 'Sword', categoryHrid: CATEGORY_WEAPON },
        '/items/shield': { name: 'Shield', categoryHrid: CATEGORY_WEAPON },
        '/items/potion': { name: 'Potion', categoryHrid: CATEGORY_POTION },
    };

    const CATEGORY_DETAIL_MAP = {
        [CATEGORY_CURRENCY]: { name: 'Currency' },
        [CATEGORY_WEAPON]: { name: 'Weapon' },
        [CATEGORY_POTION]: { name: 'Potion' },
    };

    // Non-coin prices; Coin itself is priced at face value (1) by the calculator's currency handling.
    const PRICE_MAP = {
        '/items/silver_coin': 10,
        '/items/sword': 1000,
        '/items/shield': 500,
        '/items/potion': 50,
    };

    function item(itemHrid, { count = 1, itemLocationHrid = '/item_locations/inventory', enhancementLevel = 0 } = {}) {
        return { itemHrid, count, itemLocationHrid, enhancementLevel };
    }

    function gameData(characterItems) {
        return {
            characterItems,
            myMarketListings: [],
            characterHouseRoomMap: {},
            characterAbilities: [],
            abilityCombatTriggersMap: {},
            itemDetailMap: ITEM_DETAIL_MAP,
            itemCategoryDetailMap: CATEGORY_DETAIL_MAP,
            actionDetailMap: {},
        };
    }

    function setExclusions(list) {
        mockGetExclusions.mockReturnValue(list);
        mockIsExcluded.mockImplementation((type, value) => list.some((e) => e.type === type && e.value === value));
    }

    function loadoutSnapshot(name, equipment = [], unavailableEquipment = []) {
        return { name, equipment, unavailableEquipment };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        // vi.clearAllMocks() clears call history but not mockReturnValue set by prior describe
        // blocks (that requires vi.resetAllMocks()) — pin getInitClientData explicitly so no
        // guild-shrine data leaks in and inflates fixedAssetsTotal.
        mockGetInitClientData.mockReturnValue({});
        mockGetSettingValue.mockReturnValue('ask');
        mockGetSetting.mockReturnValue(false);
        mockGetPricesBatch.mockImplementation((itemsToPrice) => {
            const map = new Map();
            for (const { itemHrid, enhancementLevel } of itemsToPrice) {
                const key = `${itemHrid}:${enhancementLevel}`;
                if (!map.has(key)) {
                    const ask = PRICE_MAP[itemHrid] ?? 0;
                    map.set(key, { ask, bid: ask });
                }
            }
            return map;
        });
        setExclusions([]);
        mockGetAllSnapshots.mockReturnValue([]);
    });

    test('excludes individual rooms and abilities without losing equipped or other partitions', async () => {
        const data = gameData([]);
        data.characterHouseRoomMap = { '/house_rooms/kitchen': { level: 1 } };
        data.characterAbilities = [
            { abilityHrid: '/abilities/first', level: 2 },
            { abilityHrid: '/abilities/second', level: 3 },
            { abilityHrid: '/abilities/other', level: 1 },
        ];
        data.abilityCombatTriggersMap = { '/abilities/first': {}, '/abilities/second': {} };
        mockGetCombinedData.mockReturnValue(data);
        mockGetInitClientData.mockReturnValue({ houseRoomDetailMap: { '/house_rooms/kitchen': { name: 'Kitchen' } } });
        setExclusions([
            { type: 'houseRoom', value: '/house_rooms/kitchen' },
            { type: 'ability', value: '/abilities/second' },
        ]);
        const result = await calculateNetworth();
        expect(result.fixedAssets.houses).toEqual({ totalCost: 0, breakdown: [] });
        expect(result.fixedAssets.abilities).toMatchObject({
            totalCost: 300,
            equippedCost: 200,
            equippedBreakdown: [{ hrid: '/abilities/first' }],
            otherBreakdown: [{ hrid: '/abilities/other' }],
        });
        expect(result.excluded.total).toBe(645);
        expect(result.totalNetworth).toBe(300);
    });
    test('indexes recipes once per action map and keeps primary prefetch separate from byproduct pricing', async () => {
        const data = gameData([item('/items/result', { count: 2 }), item('/items/other'), item('/items/sword')]);
        const readRecipe = vi.fn(() => ({
            outputItems: [item('/items/first'), item('/items/result', { count: 2 })],
            inputItems: [item('/items/input', { count: 5 })],
            upgradeItemHrid: '/items/coin',
        }));
        data.actionDetailMap = {
            get byproduct() {
                return readRecipe();
            },
            primary: {
                outputItems: [item('/items/result')],
                inputItems: [item('/items/dust')],
                upgradeItemHrid: '/items/base',
            },
            base: { outputItems: [item('/items/base')], inputItems: [item('/items/ore')] },
            duplicate: { outputItems: [item('/items/result')], inputItems: [item('/items/ignored')] },
        };
        mockGetInitClientData.mockReturnValue(data);
        mockGetCombinedData.mockReturnValue(data);
        let quote = 10;
        getItemPrices.mockImplementation((hrid) => (hrid === '/items/input' ? { ask: quote } : null));

        expect((await calculateNetworth()).totalNetworth).toBe(1046);
        quote = 20;
        expect((await calculateNetworth()).totalNetworth).toBe(1091);
        expect(getItemPrices).toHaveBeenCalledWith('/items/input', 0);
        getItemPrices.mockReset();
        expect(readRecipe).toHaveBeenCalledTimes(1);
        expect(getEnhancingParams).not.toHaveBeenCalled();
        const fetched = mockGetPricesBatch.mock.calls[0][0].map((entry) => entry.itemHrid);
        expect(fetched).toEqual(expect.arrayContaining(['/items/base', '/items/dust', '/items/ore']));
        expect(fetched).not.toContain('/items/input');
        expect(fetched).not.toContain('/items/ignored');

        data.actionDetailMap = {
            replacement: { outputItems: [item('/items/result')], upgradeItemHrid: '/items/coin' },
        };
        expect((await calculateNetworth()).totalNetworth).toBe(1002);
    });

    test('NWX-01: currency not excluded -> coin included normally', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/coin', { count: 1000 })]));
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(1000);
        expect(result.excluded.total).toBe(0);
        expect(result.coins).toBe(1000);
    });

    test('NWX-02: currency category excluded -> coin removed from networth arithmetic', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/coin', { count: 1000 })]));
        setExclusions([{ type: 'category', value: CATEGORY_CURRENCY }]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(0);
        expect(result.excluded.total).toBe(1000);
        expect(result.totalNetworth).toBe(0);
    });

    test('NWX-03: currency excluded -> raw coin count/balance remains the actual amount', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/coin', { count: 1000 })]));
        setExclusions([{ type: 'category', value: CATEGORY_CURRENCY }]);
        const result = await calculateNetworth();
        expect(result.coins).toBe(1000);
    });

    test('NWX-04: currency category exclusion still excludes other currency items', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/silver_coin', { count: 5 })]));
        setExclusions([{ type: 'category', value: CATEGORY_CURRENCY }]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(50);
        expect(result.currentAssets.inventory.value).toBe(0);
    });

    test('NWX-05: individual coin item exclusion still works', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/coin', { count: 1000 })]));
        setExclusions([{ type: 'item', value: '/items/coin' }]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(0);
        expect(result.excluded.total).toBe(1000);
        expect(result.excluded.items[0]).toMatchObject({ type: 'item', value: '/items/coin' });
    });

    test('NWX-06: currency excluded amount includes coin value alongside other currency items', async () => {
        mockGetCombinedData.mockReturnValue(
            gameData([item('/items/coin', { count: 1000 }), item('/items/silver_coin', { count: 5 })])
        );
        setExclusions([{ type: 'category', value: CATEGORY_CURRENCY }]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(1050);
        const categoryExcluded = result.excluded.items.find((e) => e.type === 'category');
        expect(categoryExcluded.amount).toBe(1050);
    });

    test('NWX-07: excluded loadout item currently Equipped remains excluded', async () => {
        mockGetCombinedData.mockReturnValue(
            gameData([item('/items/sword', { itemLocationHrid: '/item_locations/main_hand' })])
        );
        setExclusions([{ type: 'loadout', value: 'Ranged' }]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.currentAssets.equipped.value).toBe(0);
        expect(result.excluded.total).toBe(1000);
    });

    test('NWX-08: excluded loadout item currently in Inventory is excluded', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([{ type: 'loadout', value: 'Ranged' }]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(0);
        expect(result.excluded.total).toBe(1000);
        const loadoutExcluded = result.excluded.items.find((e) => e.type === 'loadout');
        expect(loadoutExcluded).toMatchObject({ value: 'Ranged', amount: 1000 });
    });

    test('NWX-09: unrelated Inventory equipment remains included', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword'), item('/items/shield')]));
        setExclusions([{ type: 'loadout', value: 'Ranged' }]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(500);
        expect(result.currentAssets.inventory.breakdown.map((b) => b.itemHrid)).toEqual(['/items/shield']);
    });

    test('NWX-10: unavailableEquipment identity remains usable for exclusion identity in Inventory', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([{ type: 'loadout', value: 'Ranged' }]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [], [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(0);
        expect(result.excluded.total).toBe(1000);
    });

    test('NWX-13: same HRID at a different enhancement level still follows identity-based exclusion', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword', { enhancementLevel: 5 })]));
        setExclusions([{ type: 'loadout', value: 'Ranged' }]);
        mockGetAllSnapshots.mockReturnValue([
            loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword', enhancementLevel: 2 }]),
        ]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(0);
        expect(result.excluded.items).toMatchObject([{ type: 'loadout', value: 'Ranged', amount: 1000 }]);
    });

    test('NWX-14: item + loadout overlap removes value once', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([
            { type: 'item', value: '/items/sword' },
            { type: 'loadout', value: 'Ranged' },
        ]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(1000);
        expect(result.excluded.items).toHaveLength(1);
        expect(result.excluded.items[0].type).toBe('item');
    });

    test('NWX-15: category + loadout overlap removes value once', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([
            { type: 'category', value: CATEGORY_WEAPON },
            { type: 'loadout', value: 'Ranged' },
        ]);
        mockGetAllSnapshots.mockReturnValue([loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }])]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(1000);
        expect(result.excluded.items).toHaveLength(1);
        expect(result.excluded.items[0].type).toBe('loadout');
    });

    test('NWX-16: two excluded loadouts sharing one HRID remove value once', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([
            { type: 'loadout', value: 'Ranged' },
            { type: 'loadout', value: 'Melee' },
        ]);
        mockGetAllSnapshots.mockReturnValue([
            loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }]),
            loadoutSnapshot('Melee', [{ itemHrid: '/items/sword' }]),
        ]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(1000);
        expect(result.excluded.items).toHaveLength(1);
    });

    test('NWX-17: removing one overlapping loadout leaves shared identity excluded via the other', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([
            { type: 'loadout', value: 'Ranged' },
            { type: 'loadout', value: 'Melee' },
        ]);
        mockGetAllSnapshots.mockReturnValue([
            loadoutSnapshot('Ranged', [{ itemHrid: '/items/sword' }]),
            loadoutSnapshot('Melee', [{ itemHrid: '/items/sword' }]),
        ]);
        expect((await calculateNetworth()).excluded.items).toMatchObject([
            { type: 'loadout', value: 'Ranged', amount: 1000 },
        ]);
        setExclusions([{ type: 'loadout', value: 'Melee' }]);
        const result = await calculateNetworth();
        expect(result.excluded.total).toBe(1000);
        expect(result.excluded.items[0]).toMatchObject({ type: 'loadout', value: 'Melee' });
    });

    test('NWX-18: removing an exclusion causes recalculation to include the asset again, no reload needed', async () => {
        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword')]));
        setExclusions([{ type: 'item', value: '/items/sword' }]);
        const excludedResult = await calculateNetworth();
        expect(excludedResult.currentAssets.inventory.value).toBe(0);

        setExclusions([]);
        const includedResult = await calculateNetworth();
        expect(includedResult.currentAssets.inventory.value).toBe(1000);
    });

    test('NWX-19: totalNetworth/currentAssets/excluded.total reconcile', async () => {
        mockGetCombinedData.mockReturnValue(
            gameData([item('/items/coin', { count: 1000 }), item('/items/sword'), item('/items/potion', { count: 2 })])
        );
        setExclusions([{ type: 'category', value: CATEGORY_CURRENCY }]);
        const result = await calculateNetworth();
        expect(result.currentAssets.inventory.value).toBe(1100);
        expect(result.currentAssets.total).toBe(1100);
        expect(result.totalNetworth).toBe(1100);
        expect(result.excluded.total).toBe(1000);
    });

    test('NWX-20: a price flagged by the outlier guard is marked isOutlier on its breakdown entry, unflagged items are not', async () => {
        mockCheckOutlier.mockImplementation((itemHrid, _level, rawValue) => {
            if (itemHrid === '/items/sword') {
                return { value: 750, isOutlier: true };
            }
            return { value: rawValue, isOutlier: false };
        });

        mockGetCombinedData.mockReturnValue(gameData([item('/items/sword'), item('/items/shield')]));
        const result = await calculateNetworth();

        const swordEntry = result.currentAssets.inventory.breakdown.find((b) => b.itemHrid === '/items/sword');
        const shieldEntry = result.currentAssets.inventory.breakdown.find((b) => b.itemHrid === '/items/shield');
        expect(swordEntry).toMatchObject({ value: 750, isOutlier: true });
        expect(result.totalNetworth).toBe(1250);
        expect(shieldEntry.isOutlier).toBe(false);
    });
});

describe('calculateItemValue - reference market value fallback (getMarketPrice)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetSetting.mockReturnValue(false);
        mockGetSettingValue.mockReturnValue('ask');
    });

    test('unenhanced item with no live price, no recipe, and no shop cost falls back to the reference market value', async () => {
        mockGetMarketValue.mockReturnValueOnce(777);

        const value = await calculateItemValue({ itemHrid: '/items/loot_only_item', enhancementLevel: 0, count: 3 });

        expect(mockGetMarketValue).toHaveBeenCalledWith('/items/loot_only_item', 0);
        expect(value).toBe(777 * 3);
    });

    test('returns 0 when the reference market value is also unavailable', async () => {
        mockGetMarketValue.mockReturnValueOnce(null);

        const value = await calculateItemValue({ itemHrid: '/items/totally_unpriced_item', enhancementLevel: 0 });

        expect(value).toBe(0);
    });

    test('an enhanced item with no live price never consults the reference value at its own level - only the pre-existing level-0 fallback path can reach it', async () => {
        mockGetMarketValue.mockReturnValueOnce(555);

        const value = await calculateItemValue({ itemHrid: '/items/some_gear', enhancementLevel: 5, count: 1 });

        // calculateEnhancementPath is mocked to return null, so this bottoms out at the
        // pre-existing nested base-item (level 0) getMarketPrice call, never the enhanced
        // item's own level - that's the enhancement-path replacement-cost calculation's job.
        expect(mockGetMarketValue).toHaveBeenCalledWith('/items/some_gear', 0);
        expect(mockGetMarketValue).not.toHaveBeenCalledWith('/items/some_gear', 5);
        expect(value).toBe(555);
    });
});

describe('calculateItemValue - untradable capes', () => {
    beforeEach(() => {
        mockGetUntradableCapeValue.mockReset();
        mockGetItemPrice.mockReset();
    });

    test('values a cape from the cape value helper, times the count, at its own enhancement level', async () => {
        mockGetUntradableCapeValue.mockImplementation((_hrid, level) => (level === 0 ? 1000 : 90000));

        expect(
            await calculateItemValue({ itemHrid: '/items/chance_cape_refined', enhancementLevel: 0, count: 2 })
        ).toBe(2000);
        expect(await calculateItemValue({ itemHrid: '/items/chance_cape_refined', enhancementLevel: 7 })).toBe(90000);
        expect(mockGetUntradableCapeValue).toHaveBeenCalledWith('/items/chance_cape_refined', 7);
    });

    test('a cape the helper cannot value counts as nothing', async () => {
        mockGetUntradableCapeValue.mockReturnValue(null);

        expect(await calculateItemValue({ itemHrid: '/items/gatherer_cape', enhancementLevel: 0 })).toBe(0);
    });

    test('other items never go through the cape helper', async () => {
        mockGetItemPrice.mockReturnValue(null);

        await calculateItemValue({ itemHrid: '/items/totally_unpriced_item', enhancementLevel: 0 });

        expect(mockGetUntradableCapeValue).not.toHaveBeenCalled();
    });
});

describe('calculateItemValue - guild credits', () => {
    const CREDIT = '/items/brown_guild_credit';
    let includeSetting;

    beforeEach(() => {
        vi.clearAllMocks();
        includeSetting = undefined;
        mockGetSetting.mockImplementation((key) => (key === 'networth_includeGuildCredits' ? includeSetting : false));
        mockGetSettingValue.mockReturnValue('ask');
        mockGetInitClientData.mockReturnValue({
            itemDetailMap: {
                '/items/expensive': {
                    guildCreditConversions: [{ creditItemHrid: CREDIT, itemCount: 1, creditCount: 1 }],
                },
                '/items/coal': { guildCreditConversions: [{ creditItemHrid: CREDIT, itemCount: 10, creditCount: 1 }] },
            },
        });
        mockGetItemPrice.mockImplementation((hrid, opts) =>
            hrid === '/items/coal' ? (opts?.mode === 'bid' ? 40 : 100) : 2000
        );
    });

    test('values held credits at the cheapest conversion (ask mode)', async () => {
        expect(await calculateItemValue({ itemHrid: CREDIT, count: 5 })).toBe(5 * 1000);
    });

    test('bid pricing mode uses the bid-based conversion cost', async () => {
        mockGetSettingValue.mockReturnValue('bid');
        expect(await calculateItemValue({ itemHrid: CREDIT, count: 5 })).toBe(5 * 400);
    });

    test('turning the setting off leaves credits out of net worth', async () => {
        includeSetting = false;
        expect(await calculateItemValue({ itemHrid: CREDIT, count: 5 })).toBe(0);
    });

    test('a credit with no priced source item is worth 0, not a fake value', async () => {
        mockGetItemPrice.mockReturnValue(0);
        expect(await calculateItemValue({ itemHrid: CREDIT, count: 5 })).toBe(0);
    });
});

describe('calculateNetworth - Guild Credit table reuse', () => {
    let gameData;

    beforeEach(() => {
        vi.clearAllMocks();
        mockGetSetting.mockImplementation(() => undefined);
        mockGetSettingValue.mockReturnValue('ask');
        mockGetPricesBatch.mockReturnValue(new Map());
        mockGetExclusions.mockReturnValue([]);
        mockIsExcluded.mockReturnValue(false);
        mockGetMarketPriceCacheKey.mockReturnValue([0]);
        mockGetItemPrice.mockImplementation((_hrid, { mode }) => (mode === 'ask' ? 100 : 50));
        gameData = {
            itemDetailMap: {
                [CONVERSION_ITEM]: {
                    guildCreditConversions: [
                        { creditItemHrid: CREDIT_BROWN, itemCount: 1, creditCount: 1 },
                        { creditItemHrid: CREDIT_WHITE, itemCount: 1, creditCount: 2 },
                    ],
                },
            },
            characterItems: [
                { itemHrid: CREDIT_BROWN, count: 2, itemLocationHrid: '/item_locations/main_hand' },
                { itemHrid: CREDIT_WHITE, count: 2, itemLocationHrid: '/item_locations/inventory' },
            ],
            myMarketListings: [
                { itemHrid: CREDIT_BROWN, isSell: true, orderQuantity: 1, filledQuantity: 0, unclaimedCoinCount: 0 },
            ],
        };
        mockGetInitClientData.mockReturnValue(gameData);
        mockGetCombinedData.mockReturnValue(gameData);
    });

    test('uses one table across equipment, inventory and listings and reuses it on the next pass', async () => {
        const first = await calculateNetworth();
        expect(first.currentAssets.equipped.value).toBe(200);
        expect(first.currentAssets.inventory.value).toBe(100);
        expect(first.currentAssets.listings.value).toBe(98);
        expect(mockGetMarketPriceCacheKey).toHaveBeenCalledTimes(1);
        expect(mockGetItemPrice).toHaveBeenCalledTimes(2);

        mockGetSettingValue.mockReturnValue('bid');
        expect((await calculateNetworth()).totalNetworth).toBe(first.totalNetworth / 2);
        expect(mockGetItemPrice).toHaveBeenCalledTimes(2);

        mockGetMarketPriceCacheKey.mockReturnValue([1]);
        mockGetItemPrice.mockReturnValue(20);
        expect((await calculateNetworth()).totalNetworth).toBe(79.6);
        expect(mockGetItemPrice).toHaveBeenCalledTimes(4);
    });

    test('does not consult the table when there are no held credits', async () => {
        gameData.characterItems = [
            { itemHrid: '/items/coin', count: 100, itemLocationHrid: '/item_locations/inventory' },
        ];
        gameData.myMarketListings = [];
        expect((await calculateNetworth()).totalNetworth).toBe(100);
        expect(mockGetMarketPriceCacheKey).not.toHaveBeenCalled();
        expect(mockGetItemPrice).not.toHaveBeenCalled();
    });
});

describe('calculateNetworth - market listings', () => {
    const sword = '/items/sword';
    const shield = '/items/shield';
    const cowbells = '/items/bag_of_10_cowbells';
    const enhancementCosts = [{ itemHrid: '/items/coin', count: 1 }];
    let gameData;
    const swordStats = { result: 'sword' };
    const shieldStats = { result: 'shield' };

    beforeEach(() => {
        vi.clearAllMocks();
        mockGetSetting.mockImplementation((key) => key === 'networth_highEnhancementUseCost');
        mockGetSettingValue.mockReturnValue('bid');
        mockGetExclusions.mockReturnValue([]);
        mockIsExcluded.mockReturnValue(false);
        mockCheckOutlier.mockImplementation((hrid, level, raw) => ({
            value: raw,
            isOutlier: hrid === sword && level === 15,
        }));
        mockGetPricesBatch.mockImplementation(
            () =>
                new Map([
                    [`${sword}:15`, { ask: 1000, bid: 800 }],
                    [`${shield}:5`, { ask: 100, bid: null }],
                    [`${sword}:2`, { ask: 40, bid: 30 }],
                    [`${cowbells}:0`, { ask: 120, bid: 100 }],
                ])
        );
        mockCalculateEnhancementStatsBatch.mockResolvedValue([swordStats, shieldStats]);
        mockCalculateEnhancementPath.mockImplementation((hrid) => ({
            optimalStrategy: { totalCost: hrid === sword ? 200 : 50 },
        }));
        gameData = {
            itemDetailMap: {
                [sword]: { name: 'Sword', enhancementCosts },
                [shield]: { name: 'Shield', enhancementCosts },
                [cowbells]: { name: 'Cowbells' },
            },
            myMarketListings: [
                {
                    itemHrid: sword,
                    isSell: true,
                    enhancementLevel: 15,
                    orderQuantity: 3,
                    filledQuantity: 1,
                    unclaimedCoinCount: 12,
                },
                {
                    itemHrid: sword,
                    isSell: false,
                    enhancementLevel: 2,
                    orderQuantity: 5,
                    filledQuantity: 3,
                    price: 20,
                    unclaimedItemCount: 2,
                },
                { itemHrid: cowbells, isSell: true, orderQuantity: 3, filledQuantity: 1, unclaimedCoinCount: 10 },
                {
                    itemHrid: shield,
                    isSell: true,
                    enhancementLevel: 5,
                    orderQuantity: 1,
                    filledQuantity: 0,
                    unclaimedCoinCount: 51,
                },
            ],
        };
        mockGetInitClientData.mockReturnValue(gameData);
        mockGetCombinedData.mockReturnValue(gameData);
    });

    test('batches high enhancement and missing selected-side prices without changing listing valuation or ordering', async () => {
        const { currentAssets, excluded } = await calculateNetworth();
        expect(mockCalculateEnhancementStatsBatch).toHaveBeenCalledExactlyOnceWith(
            [
                { itemHrid: sword, enhancementLevel: 15, count: 2 },
                { itemHrid: shield, enhancementLevel: 5, count: 1 },
            ],
            {},
            gameData.itemDetailMap
        );
        expect(mockCalculateEnhancementPath.mock.calls).toEqual([
            [sword, 15, {}, swordStats],
            [shield, 5, {}, shieldStats],
        ]);
        expect(excluded.total).toBe(0);
        expect(currentAssets.listings).toEqual({
            value: 778,
            breakdown: [
                { itemHrid: sword, enhancementLevel: 15, name: 'Sword', isSell: true, value: 404, isOutlier: true },
                {
                    itemHrid: cowbells,
                    enhancementLevel: 0,
                    name: 'Cowbells',
                    isSell: true,
                    value: 174,
                    isOutlier: false,
                },
                { itemHrid: sword, enhancementLevel: 2, name: 'Sword', isSell: false, value: 100, isOutlier: false },
                { itemHrid: shield, enhancementLevel: 5, name: 'Shield', isSell: true, value: 100, isOutlier: false },
            ],
        });
    });

    test('keeps the full listing breakdown and attributes the same value to the listings exclusion', async () => {
        mockIsExcluded.mockImplementation((type, key) => type === 'assetType' && key === 'listings');
        const result = await calculateNetworth();
        expect(result.currentAssets.listings.value).toBe(0);
        expect(result.currentAssets.listings.breakdown).toHaveLength(4);
        expect(result.excluded).toMatchObject({
            total: 778,
            items: [{ type: 'assetType', value: 'listings', amount: 778 }],
        });
    });

    test('a listing worker that outlives its character cannot repopulate the pricing cache', async () => {
        let current = true;
        mockCalculateEnhancementStatsBatch.mockImplementationOnce(async () => {
            current = false;
            return [swordStats, shieldStats];
        });
        const result = await calculateNetworth(() => current);
        expect(result.totalNetworth).toBe(0);
        expect(networthCache.set).not.toHaveBeenCalled();
        expect(mockCalculateEnhancementStatsBatch).toHaveBeenCalledOnce();
        expect(mockCalculateEnhancementPath).not.toHaveBeenCalled();
    });

    test('falls back to the same sequential valuation if the worker is unavailable', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
        try {
            mockCalculateEnhancementStatsBatch.mockRejectedValueOnce(new Error('Worker unavailable'));
            expect((await calculateNetworth()).currentAssets.listings.value).toBe(778);
            expect(mockCalculateEnhancementPath.mock.calls).toEqual([
                [sword, 15, {}, undefined],
                [shield, 5, {}, undefined],
            ]);
        } finally {
            warn.mockRestore();
        }
    });
});

describe('calculateItemValue - Labyrinth tokens and scrolls', () => {
    let includeSetting;

    beforeEach(() => {
        vi.clearAllMocks();
        includeSetting = undefined;
        mockGetSetting.mockImplementation((key) =>
            key === 'networth_includeLabyrinthValues' ? includeSetting : false
        );
        mockGetSettingValue.mockReturnValue('ask');
        mockGetInitClientData.mockReturnValue({ itemDetailMap: {} });
        mockGetItemPrice.mockReturnValue(0);
        mockCalculateLabyrinthItemValue.mockReturnValue({ value: 600, isOutlier: false });
    });

    test('values scrolls through the Labyrinth shop valuation', async () => {
        expect(await calculateItemValue({ itemHrid: '/items/seal_of_damage', count: 5 })).toBe(5 * 600);
        expect(mockCalculateLabyrinthItemValue).toHaveBeenCalledWith('/items/seal_of_damage');
    });
    test('values labyrinth tokens through the shop', async () => {
        expect(await calculateItemValue({ itemHrid: '/items/labyrinth_token', count: 2 })).toBe(1200);
        expect(mockCalculateLabyrinthItemValue).toHaveBeenCalledWith('/items/labyrinth_token');
    });
    test('turning the setting off leaves them as before (unvalued)', async () => {
        includeSetting = false;
        expect(await calculateItemValue({ itemHrid: '/items/seal_of_damage', count: 5 })).toBe(0);
        expect(mockCalculateLabyrinthItemValue).not.toHaveBeenCalled();
    });

    test('with no shop data they stay unvalued', async () => {
        mockCalculateLabyrinthItemValue.mockReturnValue(null);
        expect(await calculateItemValue({ itemHrid: '/items/seal_of_damage', count: 5 })).toBe(0);
        expect(mockCalculateLabyrinthItemValue).toHaveBeenCalledWith('/items/seal_of_damage');
    });
});
