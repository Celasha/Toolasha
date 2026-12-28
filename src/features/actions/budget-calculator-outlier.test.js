// @vitest-environment jsdom

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getInitClientData: vi.fn(),
    calculateMaterialRequirements: vi.fn(),
    getItemPriceOutlierInfo: vi.fn(),
}));

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => true) },
}));
vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => vi.fn()) },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: mocks.getInitClientData },
}));
vi.mock('../../utils/material-calculator.js', () => ({
    calculateMaterialRequirements: mocks.calculateMaterialRequirements,
}));
vi.mock('../../utils/market-data.js', () => ({
    getItemPriceOutlierInfo: mocks.getItemPriceOutlierInfo,
}));
vi.mock('../../utils/react-input.js', () => ({ setReactInputValue: vi.fn() }));
vi.mock('../../utils/game-lookups.js', () => ({
    getActionHridFromName: vi.fn(),
    getActionHridFromFiber: vi.fn(() => '/actions/crafting/make_widget'),
}));
vi.mock('./production-tools-layout.js', () => ({
    getOrCreateProductionToolsBlock: vi.fn(() => null),
    normalizeProductionToolsBlock: vi.fn(),
}));

import { BudgetCalculator } from './budget-calculator.js';

const ACTION_HRID = '/actions/crafting/make_widget';
const MAT_HRID = '/items/ore';

function gameData() {
    return {
        actionDetailMap: {
            [ACTION_HRID]: { type: '/action_types/crafting', inputItems: [{ itemHrid: MAT_HRID, count: 1 }] },
        },
        itemDetailMap: { [MAT_HRID]: { isTradable: true } },
    };
}

function materialsForN(n) {
    const missingPerUnit = 10;
    return [
        {
            itemHrid: MAT_HRID,
            itemName: 'Ore',
            isTradeable: true,
            required: n * missingPerUnit,
            have: 0,
            missing: n * missingPerUnit,
        },
    ];
}

describe('BudgetCalculator - outlier guard propagation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        mocks.getInitClientData.mockReturnValue(gameData());
        mocks.calculateMaterialRequirements.mockImplementation((_hrid, n) => materialsForN(n));
    });

    function clickCalculate(budgetText) {
        const calculator = new BudgetCalculator();
        const panel = document.createElement('div');
        document.body.appendChild(panel);
        const ui = calculator._createUI(panel);
        panel.appendChild(ui);

        const input = ui.querySelector('input');
        const calcBtn = ui.querySelector('button');
        input.value = budgetText;
        calcBtn.click();
    }

    test('an outlier ask price is clamped before it skews the binary-searched affordable unit count', () => {
        // At the raw price, each unit would cost 10,000 and the budget would buy none.
        mocks.getItemPriceOutlierInfo.mockReturnValue({ value: 50, isOutlier: true });

        clickCalculate('2000');

        // 10 missing/unit * 50/unit = 500/unit cost -> budget 2000 affords 4 units.
        const overlay = document.getElementById('mwi-budget-modal-overlay');
        expect(overlay).not.toBeNull();
        expect(overlay.querySelector('strong:last-child').textContent).toBe('4 units');
    });

    test('shows the outlier warning icon on the Ask Price cell when a material price was substituted', () => {
        mocks.getItemPriceOutlierInfo.mockReturnValue({ value: 50, isOutlier: true });

        clickCalculate('2000');

        const overlay = document.getElementById('mwi-budget-modal-overlay');
        expect(overlay.querySelector('tbody tr td:nth-child(5)').textContent).toContain('⚠');
    });

    test('does not show the outlier warning icon when no material price was substituted', () => {
        mocks.getItemPriceOutlierInfo.mockReturnValue({ value: 50, isOutlier: false });

        clickCalculate('2000');

        const overlay = document.getElementById('mwi-budget-modal-overlay');
        expect(overlay.innerHTML).not.toContain('⚠');
    });
});
