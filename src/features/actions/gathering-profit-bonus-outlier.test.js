/* @vitest-environment jsdom */
import { afterEach, expect, test, vi } from 'vitest';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import { displayGatheringProfit } from './profit-display.js';

vi.mock('./gathering-profit.js', () => ({ calculateGatheringProfit: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

test.each([true, false])('summary and row warnings for a substituted gathering output (%s)', async (isOutlier) => {
    vi.spyOn(config, 'getSetting').mockImplementation((key) => key === 'actionPanel_showProfitDetail');
    vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({ type: '/action_types/foraging' });
    const panel = document.createElement('div');
    const output = { itemsPerHour: 10, priceEach: 50, revenuePerHour: 500 };
    calculateGatheringProfit.mockResolvedValue({
        profitPerHour: 1000,
        profitPerDay: 24000,
        revenuePerHour: 1000,
        profitPerAction: 10,
        drinkCostPerHour: 0,
        marketTax: 0,
        totalEfficiency: 0,
        details: {},
        actionsPerHour: 100,
        hasOutlierPrices: isOutlier,
        baseOutputs: [
            { ...output, name: 'Flax', isOutlier },
            { ...output, name: 'Cotton' },
        ],
    });

    await displayGatheringProfit(panel, '/actions/foraging/test', '.drops');

    const summary = panel.querySelector('#mwi-foraging-profit > .mwi-section-header + div');
    expect(summary.textContent.includes('⚠')).toBe(isOutlier);
    const lines = [...panel.querySelectorAll('div')].filter((el) => !el.children.length);
    const outputLine = (name) => lines.find((el) => el.textContent.includes(name + ' (Base)')).textContent;
    expect(outputLine('Flax').includes('⚠')).toBe(isOutlier);
    expect(outputLine('Cotton')).not.toContain('⚠');
});
