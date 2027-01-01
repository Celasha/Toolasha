/* @vitest-environment jsdom */

import { afterEach, describe, expect, test, vi } from 'vitest';

const { mockSettings, mockCalculateExpectedValue } = vi.hoisted(() => ({
    mockSettings: {},
    mockCalculateExpectedValue: vi.fn(),
}));

vi.mock('../../core/config.js', () => ({
    default: {
        COLOR_TOOLTIP_INFO: '#2563eb',
        COLOR_TEXT_SECONDARY: '#999',
        COLOR_WARNING: '#ffa500',
        getSetting: vi.fn((key) => mockSettings[key] ?? false),
        getSettingValue: vi.fn((key, fallback) => (key === 'formatting_useKMBFormat' ? 'full' : fallback)),
    },
}));

vi.mock('../../core/i18n.js', () => ({
    default: { getLocale: vi.fn(() => 'en') },
    t: vi.fn((key, params = {}) => {
        if (key === 'tooltipPrices.priceLine') {
            return `Price: ${params.ask} / ${params.bid}${params.total}`;
        }
        if (key === 'marketData.outlierPriceWarningTooltip') {
            return 'outlier-tooltip';
        }
        if (key === 'tooltipPrices.netValueLine') return 'Net ' + params.value;
        if (key === 'tooltipPrices.expectedCowbellsLine') return 'Cowbells ' + params.count;
        if (key === 'tooltipPrices.keyCostNamedLine' || key === 'tooltipPrices.keyCostLine')
            return 'Key ' + params.value;
        return key;
    }),
}));

vi.mock('../../core/data-manager.js', () => ({
    default: { getItemDetails: vi.fn(() => ({ isOpenable: true })), getInitClientData: vi.fn() },
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('../actions/gathering-profit.js', () => ({ calculateGatheringProfit: vi.fn() }));
vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: vi.fn(), getAutoDetectedParams: vi.fn() }));
vi.mock('./profit-calculator.js', () => ({ default: {} }));
vi.mock('./alchemy-profit-calculator.js', () => ({ default: {} }));
vi.mock('./expected-value-calculator.js', () => ({
    default: { isInitialized: false, calculateExpectedValue: mockCalculateExpectedValue },
}));
vi.mock('../../api/marketplace.js', () => ({ default: { getPrice: vi.fn(() => null), on: vi.fn() } }));
vi.mock('../../utils/market-data.js', () => ({ getItemPrices: vi.fn() }));
vi.mock('../../utils/profit-helpers.js', () => ({
    resolveItemPrice: vi.fn(),
    calculatePriceAfterTax: vi.fn((price) => price),
    resolveCraftMaterialRows: vi.fn((materials) =>
        materials.map((material) => ({ ...material, askPrice: 100, bidPrice: 90 }))
    ),
    isCraftCostIncludingSubMaterials: vi.fn(() => true),
    calculateTooltipCraftCost: vi.fn((itemHrid, mode) => (mode === 'ask' ? 150 : 140)),
}));
vi.mock('../../utils/dungeon-key-cost.js', () => ({ getKeyPriceInfo: vi.fn() }));
vi.mock('../../utils/material-calculator.js', () => ({ calculateArtisanBonus: vi.fn(() => 0) }));
vi.mock('../../utils/action-context.js', () => ({ resolveActionContext: vi.fn() }));

import dataManager from '../../core/data-manager.js';
import { calculateGatheringProfit } from '../actions/gathering-profit.js';
import { getEnhancingParams, getAutoDetectedParams } from '../../utils/enhancement-config.js';
import tooltipPrices from './tooltip-prices.js';
import alchemyProfitCalculator from './alchemy-profit-calculator.js';
import profitCalculator from './profit-calculator.js';
import { resolveActionContext } from '../../utils/action-context.js';
import { isCraftCostIncludingSubMaterials, calculateTooltipCraftCost } from '../../utils/profit-helpers.js';
import { getKeyPriceInfo } from '../../utils/dungeon-key-cost.js';
import { getItemPrices } from '../../utils/market-data.js';

afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    for (const key of Object.keys(mockSettings)) delete mockSettings[key];
    document.body.replaceChildren();
});

function buildTooltipElement() {
    const tooltipElement = document.createElement('div');
    const tooltipText = document.createElement('div');
    tooltipText.className = 'ItemTooltipText_itemTooltipText__zFq3A';
    tooltipElement.appendChild(tooltipText);
    document.body.appendChild(tooltipElement);
    return tooltipElement;
}

describe('TooltipPrices.injectPriceDisplay outlier warning icons', () => {
    test.each([
        [true, false, 'Price: 1,000 ⚠ / 900'],
        [false, true, 'Price: 1,000 / 900 ⚠'],
        [false, false, 'Price: 1,000 / 900'],
    ])('renders the full price line with ask warning %s and bid warning %s', (askOutlier, bidOutlier, expected) => {
        const tooltipElement = buildTooltipElement();
        tooltipPrices.injectPriceDisplay(tooltipElement, { ask: 1000, bid: 900, askOutlier, bidOutlier }, 1);
        const priceDiv = tooltipElement.querySelector('.market-price-injected');
        expect(priceDiv.textContent).toBe(expected);
        const warnings = priceDiv.querySelectorAll('span[title="outlier-tooltip"]');
        expect(warnings).toHaveLength(askOutlier || bidOutlier ? 1 : 0);
        if (askOutlier || bidOutlier) expect(warnings[0].style.color).toBe('rgb(255, 165, 0)');
    });

    test('replaces the price when a collection reuses its tooltip', async () => {
        mockSettings.itemTooltip_prices = true;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName')
            .mockReturnValueOnce('/items/log')
            .mockReturnValueOnce('/items/cheese');
        getItemPrices.mockReturnValueOnce({ ask: 20, bid: 10 }).mockReturnValueOnce({ ask: 42, bid: 28 });
        const tooltip = document.createElement('div');
        tooltip.innerHTML =
            '<div class="Collection_tooltipContent__2IcSJ"><div class="Collection_name__10aep">Log</div></div>';
        await tooltipPrices.handleTooltip(tooltip);
        expect(tooltip.querySelector('.market-price-injected').textContent).toBe('Price: 20 / 10');
        tooltip.querySelector('.Collection_name__10aep').textContent = 'Cheese';
        await tooltipPrices.handleTooltip(tooltip);
        expect(tooltip.querySelectorAll('.market-price-injected')).toHaveLength(1);
        expect(tooltip.querySelector('.market-price-injected').textContent).toBe('Price: 42 / 28');
    });
});

describe('TooltipPrices.injectMultiActionProfitDisplay loadout prediction', () => {
    test('passes the resolved alchemy action context to the alchemy profit calculation', async () => {
        const savedLoadoutContext = { equipment: new Map([['/item_locations/alchemy_tool', {}]]), drinks: [] };
        resolveActionContext.mockReturnValue(savedLoadoutContext);
        alchemyProfitCalculator.calculateAllProfits = vi.fn(() => ({
            coinify: { actionType: 'coinify', profitPerHour: 1000, profitPerAction: 10 },
        }));
        profitCalculator.findProductionAction = vi.fn(() => null);

        const tooltipElement = buildTooltipElement();
        await tooltipPrices.injectMultiActionProfitDisplay(tooltipElement, '/items/pirate_essence', 0);

        expect(resolveActionContext).toHaveBeenCalledWith('/action_types/alchemy');
        expect(alchemyProfitCalculator.calculateAllProfits).toHaveBeenCalledWith(
            '/items/pirate_essence',
            0,
            savedLoadoutContext
        );
        expect(tooltipElement.querySelector('.market-multi-action-injected')).not.toBeNull();
    });
});

describe('TooltipPrices.handleTooltip expected value pricing', () => {
    function buildContainerTooltip() {
        const tooltipElement = buildTooltipElement();
        const nameElement = document.createElement('div');
        nameElement.className = 'ItemTooltipText_name__2JAHA';
        nameElement.textContent = "Purdora's Box (Combat)";
        tooltipElement.appendChild(nameElement);
        return tooltipElement;
    }

    test.each([true, false])('forwards indirect pricing setting %s', async (allowIndirect) => {
        mockSettings.itemTooltip_expectedValue = true;
        mockSettings.openableAnalytics_valueUntradeables = allowIndirect;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/purdoras_box_combat');
        mockCalculateExpectedValue.mockReturnValue(null);
        await tooltipPrices.handleTooltip(buildContainerTooltip());
        expect(mockCalculateExpectedValue).toHaveBeenCalledWith('/items/purdoras_box_combat', { allowIndirect });
    });

    test('deducts both the entry key and the chest key from a regular dungeon chest', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/pirate_chest');
        mockCalculateExpectedValue.mockReturnValue({ expectedValue: 150, drops: [] });
        getKeyPriceInfo.mockImplementation((hrid) =>
            hrid === '/items/pirate_entry_key' ? { price: 50, isOutlier: true } : { price: 30, isOutlier: false }
        );
        const tip = buildContainerTooltip();
        await tooltipPrices.handleTooltip(tip);
        expect(getKeyPriceInfo.mock.calls).toEqual([['/items/pirate_entry_key'], ['/items/pirate_chest_key']]);
        const ev = tip.querySelector('.market-ev-injected');
        const warnings = ev.querySelectorAll('[title="outlier-tooltip"]');
        expect(warnings).toHaveLength(1);
        expect(warnings[0].parentElement.textContent).toBe('Key 50 ⚠');
        expect(ev.textContent).toContain('Key 30');
        expect(ev.textContent).toContain('Net 70');
    });

    test('shows expected cowbells as a count beside an unchanged coin net', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/pirate_refinement_chest');
        getKeyPriceInfo.mockReturnValue({ price: 30, isOutlier: false });
        for (const [expectedCowbells, shown] of [
            [2.025, true],
            [0, false],
        ]) {
            mockCalculateExpectedValue.mockReturnValue({ expectedValue: 150, expectedCowbells, drops: [] });
            const tip = buildContainerTooltip();
            await tooltipPrices.handleTooltip(tip);
            const text = tip.querySelector('.market-ev-injected').textContent;
            expect(text).toContain('Net 120');
            expect(text.includes('Cowbells 2.0')).toBe(shown);
        }
    });

    test('an unopened Bag Of 10 Cowbells keeps its market price instead of a container value', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        mockSettings.itemTooltip_prices = true;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/bag_of_10_cowbells');
        getItemPrices.mockReturnValue({ ask: 1250000, bid: 1205000 });
        const tip = buildContainerTooltip();
        await tooltipPrices.handleTooltip(tip);
        expect(mockCalculateExpectedValue).not.toHaveBeenCalled();
        expect(tip.querySelector('.market-ev-injected')).toBeNull();
        expect(tip.querySelector('.market-price-injected').textContent).toBe('Price: 1,250,000 / 1,205,000');
    });

    test('deducts only the chest key from a refinement chest and attaches its warning to the key row', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/pirate_refinement_chest');
        mockCalculateExpectedValue.mockReturnValue({ expectedValue: 150, drops: [] });
        getKeyPriceInfo.mockReturnValue({ price: 30, isOutlier: true });
        const tip = buildContainerTooltip();
        await tooltipPrices.handleTooltip(tip);
        expect(getKeyPriceInfo.mock.calls).toEqual([['/items/pirate_chest_key']]);
        const ev = tip.querySelector('.market-ev-injected');
        expect(ev.querySelector('[title="outlier-tooltip"]').parentElement.textContent).toBe('Key 30 ⚠');
        expect(ev.textContent).toContain('Net 120');
    });
});

describe('TooltipPrices.buildDetailedProfitDisplay best plan row', () => {
    const profitData = {
        itemHrid: '/items/blooming_trident',
        materialCosts: [{ itemHrid: '/items/amethyst', itemName: 'Amethyst', amount: 2 }],
    };

    test('shows the best plan total and a note when it differs from the one-level total', () => {
        const html = tooltipPrices.buildDetailedProfitDisplay(profitData, false);

        expect(html).toContain('tooltipPrices.bestPlanLabel');
        expect(html).toContain('tooltipPrices.bestPlanNote');
        expect(html).toContain('150');
    });

    test('omits the row when the best plan equals the one-level total', () => {
        calculateTooltipCraftCost.mockImplementation((itemHrid, mode) => (mode === 'ask' ? 200 : 180));

        const html = tooltipPrices.buildDetailedProfitDisplay(profitData, false);

        expect(html).not.toContain('tooltipPrices.bestPlanLabel');
    });

    test('omits the row when the setting is off', () => {
        isCraftCostIncludingSubMaterials.mockReturnValueOnce(false);
        calculateTooltipCraftCost.mockReset();

        const html = tooltipPrices.buildDetailedProfitDisplay(profitData, false);

        expect(html).not.toContain('tooltipPrices.bestPlanLabel');
        expect(calculateTooltipCraftCost).not.toHaveBeenCalled();
    });
});

test('a repeated gathering tooltip computes new rates without modifying cached sources', async () => {
    const itemHrid = '/items/test';
    const actionDetailMap = {
        solo: { name: 'Solo', type: '/action_types/foraging', dropTable: [{ itemHrid, dropRate: 1 }] },
        rare: { name: 'Rare', type: '/action_types/milking', rareDropTable: [{ itemHrid, dropRate: 0.001 }] },
    };
    dataManager.getInitClientData.mockReturnValue({ actionDetailMap });
    let rate = 5;
    calculateGatheringProfit.mockImplementation(async (hrid) =>
        hrid === 'solo'
            ? { baseOutputs: [{ itemHrid, itemsPerHour: rate }], profitPerHour: 42 }
            : hrid === 'rare'
              ? {
                    baseOutputs: [
                        { itemHrid: '/items/other', itemsPerHour: 100 },
                        { itemHrid, itemsPerHour: rate + 1 },
                    ],
                }
              : null
    );
    const first = await tooltipPrices.findGatheringSources(itemHrid);
    expect(first.soloActions[0]).toMatchObject({ actionHrid: 'solo', itemsPerHour: 5, profitPerHour: 42 });
    expect(first.zoneActions[0]).toMatchObject({ actionHrid: 'rare', itemsPerDay: 144, isRareDrop: true });
    rate = 9;
    const second = await tooltipPrices.findGatheringSources(itemHrid);
    expect(second.soloActions[0].itemsPerHour).toBe(9);
    expect(second.zoneActions[0].itemsPerDay).toBe(240);
    expect(first.zoneActions[0].itemsPerDay).toBe(144);
    expect(await tooltipPrices.findGatheringSources('/items/unknown')).toBeNull();
});

test('looks up gear only for enhanceable items, using detected gear for untradable ones', async () => {
    mockSettings.itemTooltip_prices = true;
    mockSettings.itemTooltip_enhancementMilestones = true;
    mockSettings.itemTooltip_enhancementPath = true;
    vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/test');
    for (const itemName of ['Test', 'Test +1']) {
        const tip = buildTooltipElement();
        const label = document.createElement('div');
        label.className = 'ItemTooltipText_name__2JAHA';
        label.textContent = itemName;
        tip.append(label);
        dataManager.getItemDetails.mockReturnValueOnce({ name: itemName, enhancementCosts: [] });
        await tooltipPrices.handleTooltip(tip);
        expect(getEnhancingParams).not.toHaveBeenCalled();
        expect(getAutoDetectedParams).not.toHaveBeenCalled();
    }

    for (const [itemName, isTradable] of [
        ['Test', true],
        ['Test +1', false],
    ]) {
        const tip = buildTooltipElement();
        tip.innerHTML += '<div class="ItemTooltipText_name__2JAHA">' + itemName + '</div>';
        dataManager.getItemDetails.mockReturnValueOnce({ name: itemName, enhancementCosts: [{}], isTradable });
        await tooltipPrices.handleTooltip(tip);
        expect(getEnhancingParams).toHaveBeenCalledTimes(1);
        expect(getAutoDetectedParams).toHaveBeenCalledTimes(isTradable ? 0 : 1);
    }
});
