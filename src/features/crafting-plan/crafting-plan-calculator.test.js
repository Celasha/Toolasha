import { beforeEach, describe, expect, test, vi } from 'vitest';

const {
    mockGetInitClientData,
    mockGetItemDetails,
    mockGetItemPrice,
    mockGetItemPriceOutlierInfo,
    mockGetShopCoinCost,
    mockParseArtisanBonus,
    mockCalculateTotalRequired,
    mockGetArtisanMaterialMode,
} = vi.hoisted(() => {
    const getItemPrice = vi.fn();
    return {
        mockGetInitClientData: vi.fn(),
        mockGetItemDetails: vi.fn(),
        mockGetItemPrice: getItemPrice,
        mockGetItemPriceOutlierInfo: vi.fn((hrid, opts) => ({ value: getItemPrice(hrid, opts), isOutlier: false })),
        mockGetShopCoinCost: vi.fn(() => 0),
        mockParseArtisanBonus: vi.fn(),
        mockCalculateTotalRequired: vi.fn(),
        mockGetArtisanMaterialMode: vi.fn(() => 'expected'),
    };
});

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: mockGetInitClientData,
        getItemDetails: mockGetItemDetails,
        getEquipment: vi.fn(() => new Map()),
        getActionDrinkSlots: vi.fn(() => []),
        getSkills: vi.fn(() => new Map()),
    },
}));
vi.mock('../../utils/market-data.js', () => ({
    getItemPrice: mockGetItemPrice,
    getItemPriceOutlierInfo: mockGetItemPriceOutlierInfo,
}));
vi.mock('../../utils/game-lookups.js', () => ({ getShopCoinCost: mockGetShopCoinCost }));
vi.mock('../../utils/tea-parser.js', () => ({
    parseArtisanBonus: mockParseArtisanBonus,
    getDrinkConcentration: vi.fn(() => 1),
}));
vi.mock('../../utils/action-calculator.js', () => ({ calculateActionStats: vi.fn() }));
vi.mock('../../utils/efficiency.js', () => ({ calculateEfficiencyMultiplier: vi.fn(() => 1) }));
vi.mock('../../utils/material-calculator.js', async (importOriginal) => {
    const { calculateTotalRequired } = await importOriginal();
    return {
        calculateTotalRequired: mockCalculateTotalRequired.mockImplementation(calculateTotalRequired),
        getArtisanMaterialMode: mockGetArtisanMaterialMode,
    };
});

import { computeBestCraftingPlan } from './crafting-plan-calculator.js';

const BOOTS = '/items/reptile_boots';
const LEATHER = '/items/leather';
const STRAP = '/items/strap';
const BOOTS_ACTION = '/actions/tailoring/reptile_boots';
const STRAP_ACTION = '/actions/tailoring/strap';
const RAW_MATERIAL = '/items/raw_material';

function setGameData(actionDetailMap, itemDetailMap) {
    mockGetInitClientData.mockReturnValue({ actionDetailMap, itemDetailMap });
    mockGetItemDetails.mockImplementation((itemHrid) => itemDetailMap[itemHrid] || null);
}

beforeEach(() => {
    vi.clearAllMocks();
    mockGetItemPrice.mockReturnValue(100);
});

describe('artisan-mode-aware material quantities (16 leather, 10% artisan bonus)', () => {
    beforeEach(() => {
        setGameData(
            {
                [BOOTS_ACTION]: {
                    type: '/action_types/tailoring',
                    category: '/action_types/tailoring',
                    outputItems: [{ itemHrid: BOOTS, count: 1 }],
                    inputItems: [{ itemHrid: LEATHER, count: 16 }],
                },
            },
            {
                [BOOTS]: { name: 'Reptile Boots', isTradable: false },
                [LEATHER]: { name: 'Leather', isTradable: true },
            }
        );
        mockParseArtisanBonus.mockReturnValue(0.1);
    });

    test('expected mode pools the reduction across the whole batch: 2 boots need 29, not 30', () => {
        mockGetArtisanMaterialMode.mockReturnValue('expected');
        const plan = computeBestCraftingPlan(BOOTS, 2, 'ask');
        expect(plan.children[0]).toMatchObject({ itemHrid: LEATHER, quantity: 29 });
    });

    test('worst-case mode ceils per action before multiplying: 2 boots need 30', () => {
        mockGetArtisanMaterialMode.mockReturnValue('worst-case');
        const plan = computeBestCraftingPlan(BOOTS, 2, 'ask');
        expect(plan.children[0]).toMatchObject({ itemHrid: LEATHER, quantity: 30 });
    });

    test('a single boot needs 15 leather under worst-case, matching per-action rounding', () => {
        mockGetArtisanMaterialMode.mockReturnValue('worst-case');
        const plan = computeBestCraftingPlan(BOOTS, 1, 'ask');
        expect(plan.children[0]).toMatchObject({ itemHrid: LEATHER, quantity: 15 });
    });
    test('hybrid pools material reductions starting at 100 actions', () => {
        mockGetArtisanMaterialMode.mockReturnValue('hybrid');
        expect(computeBestCraftingPlan(BOOTS, 99).children[0].quantity).toBe(1485);
        expect(computeBestCraftingPlan(BOOTS, 100).children[0].quantity).toBe(1440);
    });
});

test('a recursive recipe terminates with a buy leaf when rebuilding the memoized plan', () => {
    setGameData(
        {
            [BOOTS_ACTION]: {
                type: '/action_types/tailoring',
                outputItems: [{ itemHrid: BOOTS, count: 1 }],
                inputItems: [{ itemHrid: BOOTS, count: 1 }],
            },
        },
        { [BOOTS]: { name: 'Boots', isTradable: true } }
    );
    mockParseArtisanBonus.mockReturnValue(0);
    const plan = computeBestCraftingPlan(BOOTS, 2, 'ask', new Set(), new Map(), 0, undefined, true);
    expect(plan.children).toMatchObject([{ itemHrid: BOOTS, quantity: 2, strategy: 'buy', children: [] }]);
});

describe('memo-hit reconstruction applies the same artisan mode as a fresh computation', () => {
    beforeEach(() => {
        // Two separate recipe rows request the same craftable intermediate (STRAP) at different
        // quantities, forcing the second call to hit computeBestCraftingPlan's memo cache instead
        // of recomputing STRAP's decision from scratch.
        setGameData(
            {
                [BOOTS_ACTION]: {
                    type: '/action_types/tailoring',
                    category: '/action_types/tailoring',
                    outputItems: [{ itemHrid: BOOTS, count: 1 }],
                    inputItems: [
                        { itemHrid: STRAP, count: 4 },
                        { itemHrid: STRAP, count: 6 },
                    ],
                },
                [STRAP_ACTION]: {
                    type: '/action_types/tailoring',
                    category: '/action_types/tailoring',
                    outputItems: [{ itemHrid: STRAP, count: 1 }],
                    inputItems: [{ itemHrid: LEATHER, count: 5 }],
                },
            },
            {
                [BOOTS]: { name: 'Reptile Boots', isTradable: false },
                [STRAP]: { name: 'Strap', isTradable: false },
                [LEATHER]: { name: 'Leather', isTradable: true },
            }
        );
        mockParseArtisanBonus.mockReturnValue(0.1);
        mockGetArtisanMaterialMode.mockReturnValue('worst-case');
    });

    test('recomputes the memoized child quantity from basePerAction + the new actionsNeeded', () => {
        const plan = computeBestCraftingPlan(BOOTS, 1, 'ask');

        const [firstStrap, secondStrap] = plan.children;
        expect(firstStrap).toMatchObject({ itemHrid: STRAP, quantity: 4 });
        expect(secondStrap).toMatchObject({ itemHrid: STRAP, quantity: 6 });

        // Fresh computation for the first STRAP node: ceil(5 * 0.9) * 4 = 5 * 4 = 20.
        expect(firstStrap.children[0]).toMatchObject({ itemHrid: LEATHER, quantity: 20 });
        // Memo-hit reconstruction for the second STRAP node: ceil(5 * 0.9) * 6 = 5 * 6 = 30,
        // not the old continuous qtyPerUnit(4.5) * 6 = 27.
        expect(secondStrap.children[0]).toMatchObject({ itemHrid: LEATHER, quantity: 30 });
    });
});

describe('recipe lookup and child plan reuse', () => {
    test('indexes once, keeps the first secondary output, and visits each edge once including the upgrade', () => {
        mockParseArtisanBonus.mockReturnValue(0);
        const ownKeys = vi.fn(Reflect.ownKeys);
        const actions = {
            [BOOTS_ACTION]: {
                outputItems: [{ itemHrid: BOOTS, count: 1 }],
                inputItems: [{ itemHrid: STRAP, count: 3 }],
                upgradeItemHrid: RAW_MATERIAL,
            },
            [STRAP_ACTION]: {
                outputItems: [{ itemHrid: '/items/other' }, { itemHrid: STRAP, count: 2 }],
                inputItems: [{ itemHrid: LEATHER, count: 4 }],
            },
            '/actions/duplicate': { outputItems: [{ itemHrid: STRAP, count: 10 }] },
        };
        setGameData(new Proxy(actions, { ownKeys }), {
            [LEATHER]: { isTradable: true },
            [RAW_MATERIAL]: { isTradable: true },
        });
        const plan = computeBestCraftingPlan(BOOTS, 3);
        expect(ownKeys).toHaveBeenCalledTimes(1);
        expect(mockGetItemDetails).toHaveBeenCalledTimes(4);
        expect(mockGetItemPriceOutlierInfo).toHaveBeenCalledTimes(2);
        expect(mockCalculateTotalRequired).toHaveBeenCalledTimes(2);
        expect(plan.children).toMatchObject([
            {
                actionHrid: STRAP_ACTION,
                actionsNeeded: 5,
                children: [{ itemHrid: LEATHER, quantity: 20 }],
            },
            { itemHrid: RAW_MATERIAL, quantity: 3 },
        ]);

        // A new solve picks up even an in-place change to the game data.
        actions[STRAP_ACTION].outputItems[1].count = 3;
        expect(computeBestCraftingPlan(BOOTS, 3).children[0].actionsNeeded).toBe(3);
    });

    test('a shallower sibling can still fill a decision first encountered at the depth cutoff', () => {
        mockParseArtisanBonus.mockReturnValue(0);
        setGameData(
            {
                [BOOTS_ACTION]: {
                    outputItems: [{ itemHrid: BOOTS }],
                    inputItems: [{ itemHrid: STRAP }, { itemHrid: LEATHER }],
                },
                [STRAP_ACTION]: { outputItems: [{ itemHrid: STRAP }], inputItems: [{ itemHrid: LEATHER }] },
                '/actions/leather': { outputItems: [{ itemHrid: LEATHER }], inputItems: [{ itemHrid: RAW_MATERIAL }] },
            },
            { [RAW_MATERIAL]: { isTradable: true } }
        );
        const plan = computeBestCraftingPlan(BOOTS, 1, 'ask', new Set(), new Map(), 0, 2);
        expect(plan.children[0].children[0].strategy).toBe('craft');
        expect(plan.children[0].children[0].children[0].itemHrid).toBe(RAW_MATERIAL);
        expect(plan.children[1].strategy).toBe('craft');
    });
});

describe('isOutlier propagation on buy nodes', () => {
    beforeEach(() => {
        setGameData({}, { [RAW_MATERIAL]: { name: 'Raw Material', isTradable: true } });
    });

    test('flags a leaf buy node when the market price was substituted by the outlier guard', () => {
        mockGetItemPriceOutlierInfo.mockReturnValueOnce({ value: 100, isOutlier: true });
        const plan = computeBestCraftingPlan(RAW_MATERIAL, 1, 'ask');
        expect(plan.strategy).toBe('buy');
        expect(plan.isOutlier).toBe(true);
    });

    test('does not flag a leaf buy node when the market price is within band', () => {
        mockGetItemPriceOutlierInfo.mockReturnValueOnce({ value: 100, isOutlier: false });
        const plan = computeBestCraftingPlan(RAW_MATERIAL, 1, 'ask');
        expect(plan.isOutlier).toBe(false);
    });

    test('a shop-cost override is never flagged as an outlier even if the market price was', () => {
        mockGetItemPriceOutlierInfo.mockReturnValueOnce({ value: 100, isOutlier: true });
        mockGetShopCoinCost.mockReturnValueOnce(10); // Shop cost (10) undercuts the market price (100)
        const plan = computeBestCraftingPlan(RAW_MATERIAL, 1, 'ask');
        expect(plan.buyPrice).toBe(10);
        expect(plan.isOutlier).toBe(false);
    });
});
