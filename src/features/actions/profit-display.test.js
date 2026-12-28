/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { calculateProductionProfit } from './production-profit.js';

import {
    formatMissingLabel,
    displayProductionProfit,
    getBonusDropPerHourTotals,
    getBonusDropTotalsForActions,
    formatMarketTaxText,
} from './profit-display.js';

vi.mock('./production-profit.js', () => ({ calculateProductionProfit: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

describe('formatMissingLabel', () => {
    it('returns the provided value when not missing', () => {
        const label = formatMissingLabel(false, '123/hr');

        expect(label).toBe('123/hr');
    });

    it('returns a missing placeholder when data is missing', () => {
        const label = formatMissingLabel(true, '123/hr');

        expect(label).toBe('-- ⚠');
    });
});

describe('getBonusDropPerHourTotals', () => {
    it('scales per-hour drops and revenue by efficiency', () => {
        const drop = { dropsPerHour: 10, revenuePerHour: 50 };

        const result = getBonusDropPerHourTotals(drop, 1.5);

        expect(result.dropsPerHour).toBe(15);
        expect(result.revenuePerHour).toBe(75);
    });
});

describe('getBonusDropTotalsForActions', () => {
    it('uses per-action values when provided', () => {
        const drop = { dropsPerAction: 0.5, revenuePerAction: 2 };

        const result = getBonusDropTotalsForActions(drop, 100, 50);

        expect(result.totalDrops).toBe(50);
        expect(result.totalRevenue).toBe(200);
    });

    it('falls back to per-hour values when per-action missing', () => {
        const drop = { dropsPerHour: 20, revenuePerHour: 40 };

        const result = getBonusDropTotalsForActions(drop, 3, 10);

        expect(result.totalDrops).toBe(6);
        expect(result.totalRevenue).toBe(12);
    });

    it('aligns per-hour scaling with action totals over time', () => {
        const drop = { dropsPerHour: 10, revenuePerHour: 50 };
        const efficiencyMultiplier = 1.5;
        const actionsPerHour = 100;
        const actionsCount = 45;

        const perHour = getBonusDropPerHourTotals(drop, efficiencyMultiplier);
        const actionTotals = getBonusDropTotalsForActions(drop, actionsCount, actionsPerHour);
        const hoursNeeded = actionsCount / (actionsPerHour * efficiencyMultiplier);

        expect(actionTotals.totalDrops).toBeCloseTo(perHour.dropsPerHour * hoursNeeded, 6);
        expect(actionTotals.totalRevenue).toBeCloseTo(perHour.revenuePerHour * hoursNeeded, 6);
    });
});

describe('formatMarketTaxText', () => {
    it('shows the taxed amount when not excluded and not missing', () => {
        const result = formatMarketTaxText(false, false, 1000, '/hr');

        expect(result.line).toContain('4%');
        expect(result.line).toContain('1.00K/hr');
        expect(result.section).toContain('1.00K/hr');
    });

    it('shows a missing placeholder when the price is missing, regardless of amount', () => {
        const result = formatMarketTaxText(false, true, 1000, '/hr');

        expect(result.line).toContain('-- ⚠');
        expect(result.section).toContain('-- ⚠');
    });

    it('shows Excluded wording when excludeSellTax is on, ignoring missing/amount entirely', () => {
        const result = formatMarketTaxText(true, true, 1000, '/hr', true);
        expect(result.line).toBe('• Market Tax: Excluded (producing for personal use)');
        expect(result.section).toBe('Market Tax: Excluded');
    });

    it('appends a warning glyph when estimated and not excluded/missing', () => {
        const normal = formatMarketTaxText(false, false, 1000, '/hr', false);
        const estimated = formatMarketTaxText(false, false, 1000, '/hr', true);

        expect(estimated.line).not.toBe(normal.line);
        expect(estimated.line).toContain('⚠');
    });
});

it('refreshes the active production summary and breakdown together for a partial hour of completed actions', async () => {
    vi.spyOn(config, 'getSetting').mockImplementation((key) => key === 'actionPanel_showProfitDetail');
    vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({ type: '/action_types/crafting' });
    vi.spyOn(dataManager, 'getItemDetails').mockReturnValue({ isTradable: true });
    calculateProductionProfit.mockResolvedValue({
        itemHrid: '/items/cloth',
        itemName: 'Cloth',
        actionsPerHour: 100,
        efficiencyMultiplier: 1.5,
        totalEfficiency: 50,
        levelEfficiency: 50,
        houseEfficiency: 0,
        teaEfficiency: 0,
        equipmentEfficiency: 0,
        artisanBonus: 0,
        itemsPerHour: 150,
        outputPrice: 10,
        gourmetBonus: 0.1,
        gourmetBonusItems: 15,
        bonusRevenue: {
            totalBonusRevenue: 125,
            bonusDrops: [
                {
                    itemName: 'Essence',
                    type: 'essence',
                    dropRate: 0.25,
                    dropsPerHour: 25,
                    revenuePerHour: 125,
                    dropsPerAction: 0.25,
                    revenuePerAction: 1.25,
                },
            ],
        },
        materialCosts: [{ itemName: 'Cotton', amount: 1, askPrice: 2, totalCost: 2 }],
        totalMaterialCost: 2,
        materialCostPerHour: 300,
        teaCosts: [{ itemName: 'Tea', drinksPerHour: 10, pricePerDrink: 3, totalCost: 30 }],
        totalTeaCostPerHour: 30,
        marketTax: 73.5,
        profitPerHour: 1434,
        profitPerDay: 34416,
    });
    const panel = document.createElement('div');
    panel.innerHTML = '<div class="maxActionCountInput"><input value="45"></div>';
    const render = () => displayProductionProfit(panel, '/actions/crafting/cloth', '.drops');
    await render();
    const initial = panel.querySelector('.mwi-actions-breakdown');
    expect(initial.textContent).toContain('Essence Drops: 56');
    expect(initial.textContent).toContain('Drink Costs: 9');
    expect(initial.textContent).toContain('Net Profit: 430');
    const oldSummary = panel.querySelector('#mwi-production-profit > .mwi-section-header + div');
    expect(oldSummary.textContent).toContain('Total profit: 430');

    await render();
    const input = panel.querySelector('input');
    input.value = '20';
    input.dispatchEvent(new Event('input'));
    expect(oldSummary.textContent).toContain('Total profit: 430');
    expect(panel.querySelector('.mwi-actions-breakdown').textContent).toContain('Net Profit: 191');
    const activeSummary = panel.querySelector('#mwi-production-profit > .mwi-section-header + div');
    expect(activeSummary.textContent).toContain('Total profit: 191');
    input.value = '∞';
    input.dispatchEvent(new Event('input'));
    expect(activeSummary.textContent).toContain('Total profit: ∞');
    expect(panel.querySelector('.mwi-actions-breakdown')).toBeNull();
});
