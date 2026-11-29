import { beforeEach, describe, expect, test, vi } from 'vitest';

const {
    mockGetActionDetails,
    mockGetCurrentActions,
    mockGetInventory,
    mockGetInitClientData,
    mockGetActionDrinkSlots,
    mockResolveActionContext,
    mockParseArtisanBonus,
    mockGetSettingValue,
} = vi.hoisted(() => ({
    mockGetActionDetails: vi.fn(),
    mockGetCurrentActions: vi.fn(),
    mockGetInventory: vi.fn(),
    mockGetInitClientData: vi.fn(),
    mockGetActionDrinkSlots: vi.fn(),
    mockResolveActionContext: vi.fn(),
    mockParseArtisanBonus: vi.fn(),
    mockGetSettingValue: vi.fn(() => 'expected'),
}));

vi.mock('../core/config.js', () => ({
    default: {
        getSettingValue: mockGetSettingValue,
    },
}));

vi.mock('../core/data-manager.js', () => ({
    default: {
        getActionDetails: mockGetActionDetails,
        getCurrentActions: mockGetCurrentActions,
        getInventory: mockGetInventory,
        getInitClientData: mockGetInitClientData,
        getActionDrinkSlots: mockGetActionDrinkSlots,
    },
}));

vi.mock('./tea-parser.js', () => ({
    parseArtisanBonus: mockParseArtisanBonus,
    getDrinkConcentration: vi.fn(() => 1),
}));

vi.mock('./action-context.js', () => ({
    resolveActionContext: mockResolveActionContext,
}));

vi.mock('./enhancement-config.js', () => ({ getEnhancingParams: vi.fn() }));
vi.mock('./enhancement-calculator.js', () => ({ calculateEnhancement: vi.fn() }));

import {
    calculateMaterialRequirements,
    calculateQueuedMaterialsForAction,
    isArtisanTeaOutOfStock,
    mergeMaterialsByItem,
} from './material-calculator.js';

const SUGAR = '/items/sugar';
const CAKE = '/actions/cooking/marsberry_cake';
const DONUT = '/actions/cooking/marsberry_donut';

describe('material-calculator queue reservations', () => {
    beforeEach(() => {
        mockGetSettingValue.mockReturnValue('expected');
        mockGetActionDetails.mockImplementation((actionHrid) => {
            if (actionHrid === CAKE) {
                return {
                    hrid: CAKE,
                    type: '/action_types/cooking',
                    inputItems: [{ itemHrid: SUGAR, count: 2 }],
                };
            }
            if (actionHrid === DONUT) {
                return {
                    hrid: DONUT,
                    type: '/action_types/cooking',
                    inputItems: [{ itemHrid: SUGAR, count: 4 }],
                };
            }
            return null;
        });
        mockGetCurrentActions.mockReturnValue([
            {
                actionHrid: DONUT,
                hasMaxCount: true,
                maxCount: 1000,
                currentCount: 176,
            },
        ]);
        mockGetInventory.mockReturnValue([
            {
                itemHrid: SUGAR,
                itemLocationHrid: '/item_locations/inventory',
                enhancementLevel: 0,
                count: 4758,
            },
        ]);
        mockGetInitClientData.mockReturnValue({
            itemDetailMap: {
                [SUGAR]: { name: 'Sugar', isTradable: true },
            },
        });
        mockResolveActionContext.mockReturnValue({ equipment: new Map(), drinks: [], source: 'current' });
        mockParseArtisanBonus.mockReturnValue(0.1);
    });

    test('matches the reported Marsberry queue math exactly', () => {
        const queued = calculateQueuedMaterialsForAction();
        expect(queued.get(SUGAR)).toBe(2967); // ceil(824 remaining × 4 × 0.9)

        const [sugar] = calculateMaterialRequirements(CAKE, 1000, true);
        expect(sugar).toMatchObject({
            required: 1800,
            have: 4758,
            queued: 2967,
            available: 1791,
            missing: 9,
        });
    });

    test('ignoring the queue leaves the same inventory fully available', () => {
        const [sugar] = calculateMaterialRequirements(CAKE, 1000, false);
        expect(sugar).toMatchObject({
            required: 1800,
            have: 4758,
            queued: 0,
            available: 4758,
            missing: 0,
        });
    });
});

describe('isArtisanTeaOutOfStock', () => {
    const ARTISAN_TEA = '/items/artisan_tea';

    beforeEach(() => {
        mockGetActionDetails.mockReturnValue({ hrid: CAKE, type: '/action_types/cooking' });
        mockGetInitClientData.mockReturnValue({ itemDetailMap: { [ARTISAN_TEA]: { name: 'Artisan Tea' } } });
        mockGetActionDrinkSlots.mockReturnValue([{ itemHrid: ARTISAN_TEA }]);
    });

    test('reports out of stock when the same live drink slot resolves to no bonus (current gear)', () => {
        mockResolveActionContext.mockReturnValue({ equipment: new Map(), drinks: [], source: 'current' });
        // rawDrinks (slotted) has a bonus, inStockDrinks (stock-filtered) does not
        mockParseArtisanBonus.mockImplementation((drinks) => (drinks.length > 0 ? 0.1 : 0));

        expect(isArtisanTeaOutOfStock(CAKE)).toBe(true);
    });

    test('is never reported when the calculation is sourced from a saved loadout', () => {
        // A saved loadout can only be selected when every consumable slot is confirmed
        // available, so its own configured drinks can never legitimately be "out of stock".
        // Comparing them against the character's unrelated live drink slots is a false positive.
        mockResolveActionContext.mockReturnValue({
            equipment: new Map(),
            drinks: [{ itemHrid: '/items/other_tea' }],
            source: 'saved-loadout',
        });
        mockParseArtisanBonus.mockImplementation((drinks) =>
            drinks.some((d) => d.itemHrid === ARTISAN_TEA) ? 0.1 : 0
        );

        expect(isArtisanTeaOutOfStock(CAKE)).toBe(false);
    });

    test('reports false when the live drink slot is actually in stock', () => {
        mockResolveActionContext.mockReturnValue({
            equipment: new Map(),
            drinks: [{ itemHrid: ARTISAN_TEA }],
            source: 'current',
        });
        mockParseArtisanBonus.mockReturnValue(0.1);

        expect(isArtisanTeaOutOfStock(CAKE)).toBe(false);
    });
});

describe('artisan material mode branching', () => {
    // CAKE requires 2 sugar/action; with a 0.1 artisan bonus, materialsPerAction = 1.8.
    beforeEach(() => {
        mockGetActionDetails.mockReturnValue({
            hrid: CAKE,
            type: '/action_types/cooking',
            inputItems: [{ itemHrid: SUGAR, count: 2 }],
        });
        mockGetCurrentActions.mockReturnValue([]);
        mockGetInventory.mockReturnValue([]);
        mockGetInitClientData.mockReturnValue({
            itemDetailMap: { [SUGAR]: { name: 'Sugar', isTradable: true } },
        });
        mockResolveActionContext.mockReturnValue({ equipment: new Map(), drinks: [], source: 'current' });
        mockParseArtisanBonus.mockReturnValue(0.1);
    });

    test('expected mode ceils the total across all actions', () => {
        mockGetSettingValue.mockReturnValue('expected');
        const [sugar] = calculateMaterialRequirements(CAKE, 50, false);
        expect(sugar.required).toBe(90); // ceil(1.8 * 50)
    });

    test('worst-case mode ceils per craft before multiplying', () => {
        mockGetSettingValue.mockReturnValue('worst-case');
        const [sugar] = calculateMaterialRequirements(CAKE, 50, false);
        expect(sugar.required).toBe(100); // ceil(1.8) * 50
    });

    test('hybrid mode uses worst-case rounding below 100 actions', () => {
        mockGetSettingValue.mockReturnValue('hybrid');
        const [sugar] = calculateMaterialRequirements(CAKE, 50, false);
        expect(sugar.required).toBe(100); // ceil(1.8) * 50, matches worst-case below the threshold
    });

    test('hybrid mode switches to expected-value rounding at exactly 100 actions', () => {
        mockGetSettingValue.mockReturnValue('hybrid');
        const [sugar] = calculateMaterialRequirements(CAKE, 100, false);
        expect(sugar.required).toBe(180); // ceil(1.8 * 100), matches expected at/above the threshold
    });

    test('hybrid mode uses expected-value rounding at infinity', () => {
        mockGetSettingValue.mockReturnValue('hybrid');
        const [sugar] = calculateMaterialRequirements(CAKE, Infinity, false);
        expect(sugar.required).toBe(Infinity);
    });

    test('unrecognized mode values fall back to expected-value rounding', () => {
        mockGetSettingValue.mockReturnValue('not-a-real-mode');
        const [sugar] = calculateMaterialRequirements(CAKE, 50, false);
        expect(sugar.required).toBe(90); // ceil(1.8 * 50), same as expected mode
    });
});

describe('items that are both an input and the upgrade item (charms)', () => {
    const EXPERT = '/actions/crafting/expert_magic_charm';
    const ADVANCED = '/items/advanced_magic_charm';

    function stock(count) {
        mockGetInventory.mockReturnValue([
            { itemHrid: ADVANCED, itemLocationHrid: '/item_locations/inventory', enhancementLevel: 0, count },
        ]);
    }

    beforeEach(() => {
        mockGetSettingValue.mockReturnValue('expected');
        mockGetCurrentActions.mockReturnValue([]);
        mockGetActionDetails.mockReturnValue({
            hrid: EXPERT,
            type: '/action_types/crafting',
            inputItems: [{ itemHrid: ADVANCED, count: 6 }],
            upgradeItemHrid: ADVANCED,
        });
        mockGetInitClientData.mockReturnValue({
            itemDetailMap: { [ADVANCED]: { name: 'Advanced Magic Charm', isTradable: true } },
        });
        mockResolveActionContext.mockReturnValue({ equipment: new Map(), drinks: [], source: 'current' });
        mockParseArtisanBonus.mockReturnValue(0);
    });

    test('the two rows share one stock, so their missing amounts add up to the real shortfall', () => {
        stock(8);
        const [input, upgrade] = calculateMaterialRequirements(EXPERT, 4, false);

        expect(input).toMatchObject({ required: 24, missing: 16, isUpgradeItem: false });
        expect(upgrade).toMatchObject({ required: 4, missing: 4, isUpgradeItem: true });
        expect(input.missing + upgrade.missing).toBe(28 - 8);
    });

    test('a stock that covers the input row but not both is reported on the upgrade row', () => {
        stock(26);
        const [input, upgrade] = calculateMaterialRequirements(EXPERT, 4, false);

        expect(input.missing).toBe(0);
        expect(upgrade.missing).toBe(2);
    });

    test('nothing is missing when the stock covers both', () => {
        stock(28);
        const rows = calculateMaterialRequirements(EXPERT, 4, false);

        expect(rows.map((row) => row.missing)).toEqual([0, 0]);
    });

    test('mergeMaterialsByItem gives one row with the combined amounts', () => {
        stock(8);
        const merged = mergeMaterialsByItem(calculateMaterialRequirements(EXPERT, 4, false));

        expect(merged).toHaveLength(1);
        expect(merged[0]).toMatchObject({ itemHrid: ADVANCED, required: 28, missing: 20, have: 8 });
    });

    test('mergeMaterialsByItem leaves distinct items alone and keeps their order', () => {
        const rows = [
            { itemHrid: '/items/a', required: 2, missing: 1, isUpgradeItem: false },
            { itemHrid: '/items/b', required: 3, missing: 0, isUpgradeItem: true },
        ];

        expect(mergeMaterialsByItem(rows)).toEqual(rows);
    });
});
