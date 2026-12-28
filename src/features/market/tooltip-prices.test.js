/* @vitest-environment jsdom */

import { describe, expect, test, vi } from 'vitest';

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
vi.mock('../../utils/dungeon-key-cost.js', () => ({ getKeyPrice: vi.fn(() => 0) }));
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

function buildTooltipElement() {
    const tooltipElement = document.createElement('div');
    const tooltipText = document.createElement('div');
    tooltipText.className = 'ItemTooltipText_itemTooltipText__zFq3A';
    tooltipElement.appendChild(tooltipText);
    document.body.appendChild(tooltipElement);
    return tooltipElement;
}

describe('TooltipPrices.injectPriceDisplay outlier warning icons', () => {
    test('flags only the ask side when askOutlier is true', () => {
        const tooltipElement = buildTooltipElement();
        tooltipPrices.injectPriceDisplay(
            tooltipElement,
            { ask: 1000, bid: 900, askOutlier: true, bidOutlier: false },
            1
        );

        const priceDiv = tooltipElement.querySelector('.market-price-injected');
        expect(priceDiv.innerHTML).toContain(
            '1,000 <span style="color: #ffa500;" title="outlier-tooltip">⚠</span> / 900'
        );
    });

    test('flags only the bid side when bidOutlier is true', () => {
        const tooltipElement = buildTooltipElement();
        tooltipPrices.injectPriceDisplay(
            tooltipElement,
            { ask: 1000, bid: 900, askOutlier: false, bidOutlier: true },
            1
        );

        const priceDiv = tooltipElement.querySelector('.market-price-injected');
        expect(priceDiv.innerHTML).toContain(
            '1,000 / 900 <span style="color: #ffa500;" title="outlier-tooltip">⚠</span>'
        );
    });

    test('no icon markup when neither side was flagged', () => {
        const tooltipElement = buildTooltipElement();
        tooltipPrices.injectPriceDisplay(
            tooltipElement,
            { ask: 1000, bid: 900, askOutlier: false, bidOutlier: false },
            1
        );

        const priceDiv = tooltipElement.querySelector('.market-price-injected');
        expect(priceDiv.innerHTML).not.toContain('⚠');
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

    function openContainerTooltip() {
        vi.spyOn(tooltipPrices, 'extractItemHridFromName').mockReturnValue('/items/purdoras_box_combat');
        mockCalculateExpectedValue.mockReturnValue(null);
        return tooltipPrices.handleTooltip(buildContainerTooltip());
    }

    test('values untradeable drops through shop redemption by default', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        mockSettings.openableAnalytics_valueUntradeables = true;

        await openContainerTooltip();

        expect(mockCalculateExpectedValue).toHaveBeenCalledWith('/items/purdoras_box_combat', { allowIndirect: true });
    });

    test('leaves them unpriced when the untradeable-valuation setting is off', async () => {
        mockSettings.itemTooltip_expectedValue = true;
        mockSettings.openableAnalytics_valueUntradeables = false;

        await openContainerTooltip();

        expect(mockCalculateExpectedValue).toHaveBeenCalledWith('/items/purdoras_box_combat', { allowIndirect: false });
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
        isCraftCostIncludingSubMaterials.mockReturnValue(false);

        const html = tooltipPrices.buildDetailedProfitDisplay(profitData, false);

        expect(html).not.toContain('tooltipPrices.bestPlanLabel');
        isCraftCostIncludingSubMaterials.mockReturnValue(true);
    });
});

test('a repeated gathering tooltip computes new rates without modifying cached sources', async () => {
    const itemHrid = '/items/test';
    const actionDetailMap = {
        solo: { name: 'Solo', type: '/action_types/foraging', dropTable: [{ itemHrid, dropRate: 1 }] },
        rare: { name: 'Rare', type: '/action_types/milking', rareDropTable: [{ itemHrid, dropRate: 0.001 }] },
    };
    dataManager.getInitClientData.mockReturnValue({ actionDetailMap });
    calculateGatheringProfit.mockResolvedValue({ baseOutputs: [{ itemHrid, itemsPerHour: 5 }], profitPerHour: 42 });
    const first = await tooltipPrices.findGatheringSources(itemHrid);
    expect(first.soloActions[0]).toMatchObject({ actionHrid: 'solo', itemsPerHour: 5, profitPerHour: 42 });
    expect(first.zoneActions[0]).toMatchObject({ actionHrid: 'rare', itemsPerDay: 120, isRareDrop: true });
    calculateGatheringProfit.mockResolvedValue({ baseOutputs: [{ itemHrid, itemsPerHour: 9 }] });
    const second = await tooltipPrices.findGatheringSources(itemHrid);
    expect(second.soloActions[0].itemsPerHour).toBe(9);
    expect(second.zoneActions[0].itemsPerDay).toBe(216);
    expect(first.zoneActions[0].itemsPerDay).toBe(120);
    expect(await tooltipPrices.findGatheringSources('/items/unknown')).toBeNull();
});

test('skips enhancement gear lookups for items without enhancement costs', async () => {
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
    }
    expect(getEnhancingParams).not.toHaveBeenCalled();
    expect(getAutoDetectedParams).not.toHaveBeenCalled();
});
