/**
 * Tests for Shop Max Buy Button: injecting a "Max" button into Shop/Task Shop/Labyrinth
 * Shop/Cowbell Store buy dialogs and filling in the most affordable quantity.
 */

/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const settingValues = { shop_maxBuyButton: true };
const observerRegistrations = [];

const {
    mockResolveCostLines,
    mockComputeMaxAffordable,
    mockResolveCommunityBuffCostLines,
    mockNormalizeCostLinesToUnit,
    mockSetReactInputValue,
    mockT,
    mockAddStyles,
    mockRemoveStyles,
} = vi.hoisted(() => ({
    mockResolveCostLines: vi.fn(),
    mockComputeMaxAffordable: vi.fn(),
    mockResolveCommunityBuffCostLines: vi.fn(),
    mockNormalizeCostLinesToUnit: vi.fn(),
    mockSetReactInputValue: vi.fn(),
    mockT: vi.fn((key) => key),
    mockAddStyles: vi.fn(),
    mockRemoveStyles: vi.fn(),
}));

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn((key) => settingValues[key]) },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn((name, classNames, callback) => {
            observerRegistrations.push({ name, classNames, callback });
            return () => {
                const index = observerRegistrations.findIndex((r) => r.name === name);
                if (index !== -1) observerRegistrations.splice(index, 1);
            };
        }),
    },
}));

vi.mock('../../core/i18n.js', () => ({ t: mockT }));

vi.mock('../../utils/dom.js', () => ({
    addStyles: mockAddStyles,
    removeStyles: mockRemoveStyles,
}));

vi.mock('../../utils/shop-max-buy.js', () => ({
    resolveCostLines: mockResolveCostLines,
    computeMaxAffordable: mockComputeMaxAffordable,
    resolveCommunityBuffCostLines: mockResolveCommunityBuffCostLines,
    normalizeCostLinesToUnit: mockNormalizeCostLinesToUnit,
}));

vi.mock('../../utils/react-input.js', () => ({
    setReactInputValue: mockSetReactInputValue,
}));

import shopMaxBuyButton from './shop-max-buy-button.js';

function buildModal(disabled = false) {
    // The real Buy button is a sibling of the input *row*, not of inputContainer itself -
    // container.parentElement only reaches TasksPanel_buyRow, NOT the Buy button one level up.
    // Only the broader TasksPanel_modalContent ancestor (found via .closest()) actually contains
    // both - this mirrors the real bug (parentElement was too narrow to reach the real button).
    document.body.innerHTML = `
        <div class="TasksPanel_modalContent__2_F_Z">
            <div class="TasksPanel_buyRow__1Xyz">
                <div class="TasksPanel_inputContainer__1DTU-">
                    <div class="None">
                        <div class="Input_inputContainer__22GnD">
                            <input type="number" value="1">
                        </div>
                        <div class="TasksPanel_error__32YiV"></div>
                    </div>
                </div>
                <div class="None">You Pay: 50</div>
            </div>
            <button class="Button_button__1Fe9z Button_success__6d6kU" ${disabled ? 'disabled' : ''}>Buy</button>
        </div>
    `;
    const buyButton = document.querySelector('button[class*="Button_success"]');
    // jsdom never computes layout, so offsetParent is always null unless stubbed - stub it here
    // so every test's "real" Buy button passes the visibility filter by default.
    Object.defineProperty(buyButton, 'offsetParent', { value: document.body, configurable: true });
    return document.querySelector('[class*="TasksPanel_inputContainer"]');
}

describe('ShopMaxBuyButton', () => {
    function mountTaskModal() {
        shopMaxBuyButton.initialize();
        const container = buildModal();
        const { callback } = observerRegistrations.find((r) => r.classNames === 'TasksPanel_inputContainer');
        callback(container);
        return {
            container,
            callback,
            input: container.querySelector('input'),
            max: container.querySelector('.toolasha-shop-max-buy-button'),
        };
    }

    const taskConfig = { costStyle: 'icon', modalContentClass: 'TasksPanel_modalContent' };

    beforeEach(() => {
        shopMaxBuyButton.disable();
        vi.clearAllMocks();
        mockSetReactInputValue.mockReset();
        mockResolveCostLines.mockReset();
        observerRegistrations.length = 0;
        settingValues.shop_maxBuyButton = true;
        document.body.innerHTML = '';
        vi.useFakeTimers();
    });

    afterEach(() => {
        shopMaxBuyButton.disable();
        vi.useRealTimers();
    });

    test('registers an observer for each of the 4 buy-dialog panels', () => {
        shopMaxBuyButton.initialize();

        const classNames = observerRegistrations.map((r) => r.classNames);
        expect(classNames).toEqual(
            expect.arrayContaining([
                'ShopPanel_inputContainer',
                'TasksPanel_inputContainer',
                'LabyrinthPanel_inputContainer',
                'CowbellStorePanel_inputContainer',
            ])
        );
    });

    test('does nothing when the setting is disabled', () => {
        settingValues.shop_maxBuyButton = false;

        shopMaxBuyButton.initialize();

        expect(observerRegistrations).toEqual([]);
    });

    test('injects exactly one Max button next to the input, after the Input_inputContainer wrapper', () => {
        const { container } = mountTaskModal();

        const buttons = container.querySelectorAll('.toolasha-shop-max-buy-button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0].previousElementSibling.className).toContain('Input_inputContainer');
    });

    test('is idempotent: calling the observer callback twice does not duplicate the button', () => {
        const { container, callback } = mountTaskModal();
        callback(container);

        expect(container.querySelectorAll('.toolasha-shop-max-buy-button')).toHaveLength(1);
    });

    test('clicking Max fills the computed candidate when Buy stays enabled', async () => {
        const costs = [{ itemHrid: '/items/task_token', perUnitAmount: 50 }];
        mockResolveCostLines.mockReturnValue(costs);
        mockComputeMaxAffordable.mockReturnValue(4);

        const { container, input, max } = mountTaskModal();
        max.click();
        await vi.runAllTimersAsync();

        expect(mockResolveCostLines).toHaveBeenCalledWith(container, 'icon');
        expect(mockComputeMaxAffordable).toHaveBeenCalledWith(costs);
        expect(mockSetReactInputValue).toHaveBeenCalledExactlyOnceWith(input, 4, { focus: false });
    });

    test('does nothing when computeMaxAffordable returns null (cannot afford even 1)', async () => {
        mockResolveCostLines.mockReturnValue([{ itemHrid: '/items/task_token', perUnitAmount: 999 }]);
        mockComputeMaxAffordable.mockReturnValue(null);

        const { max } = mountTaskModal();
        max.click();
        await vi.runAllTimersAsync();
        expect(mockComputeMaxAffordable).toHaveBeenCalledWith([{ itemHrid: '/items/task_token', perUnitAmount: 999 }]);

        expect(mockSetReactInputValue).not.toHaveBeenCalled();
    });

    test('searches for the largest accepted quantity using only the Buy button in this modal', async () => {
        mockComputeMaxAffordable.mockReturnValue(10);

        const { input, max } = mountTaskModal();
        const buyButton = document.querySelector('button[class*="Button_success"]');
        const disabledThreshold = 6;
        const decoy = buyButton.cloneNode(true);
        decoy.disabled = true;
        Object.defineProperty(decoy, 'offsetParent', { value: document.body });
        document.body.prepend(decoy);

        mockSetReactInputValue.mockImplementation((targetInput, value) => {
            targetInput.value = String(value);
            buyButton.disabled = value > disabledThreshold;
        });

        max.click();
        await vi.runAllTimersAsync();
        expect(mockSetReactInputValue).toHaveBeenNthCalledWith(1, input, 10, { focus: false });
        expect(mockSetReactInputValue).toHaveBeenLastCalledWith(input, disabledThreshold, { focus: false });
        expect(buyButton.disabled).toBe(false);
    });

    test('disable() unregisters all 4 observers', () => {
        shopMaxBuyButton.initialize();
        expect(observerRegistrations).toHaveLength(4);

        shopMaxBuyButton.disable();

        expect(observerRegistrations).toHaveLength(0);
    });

    test('initialize() injects the button stylesheet; disable() removes it', () => {
        shopMaxBuyButton.initialize();
        expect(mockAddStyles).toHaveBeenCalledWith(
            expect.stringContaining('toolasha-shop-max-buy-button'),
            expect.any(String)
        );
        const styleId = mockAddStyles.mock.calls[0][1];

        shopMaxBuyButton.disable();
        expect(mockRemoveStyles).toHaveBeenCalledExactlyOnceWith(styleId);
    });

    test('degrades to fill-only (no binary search) when zero visible Buy buttons are found in scope', async () => {
        mockComputeMaxAffordable.mockReturnValue(4);
        const container = buildModal(true);
        const input = container.querySelector('input[type="number"]');
        const buyButton = document.querySelector('button[class*="Button_success"]');
        // Not visible per the offsetParent filter.
        Object.defineProperty(buyButton, 'offsetParent', { value: null, configurable: true });

        const result = shopMaxBuyButton.handleMaxClick(container, input, taskConfig);
        await vi.runAllTimersAsync();
        await result;
        expect(mockSetReactInputValue).toHaveBeenCalledExactlyOnceWith(input, 4, { focus: false });
    });

    test('degrades to fill-only (no binary search) when multiple visible Buy buttons are found in scope', async () => {
        mockComputeMaxAffordable.mockReturnValue(4);
        const container = buildModal(true); // first button disabled
        const input = container.querySelector('input[type="number"]');

        const secondButton = document.createElement('button');
        secondButton.className = 'Button_button__1Fe9z Button_success__6d6kU';
        secondButton.disabled = true;
        Object.defineProperty(secondButton, 'offsetParent', { value: document.body, configurable: true });
        document.querySelector('[class*="TasksPanel_modalContent"]').appendChild(secondButton);

        const result = shopMaxBuyButton.handleMaxClick(container, input, taskConfig);
        await vi.runAllTimersAsync();
        await result;
        expect(mockSetReactInputValue).toHaveBeenCalledExactlyOnceWith(input, 4, { focus: false });
    });
});

describe('ShopMaxBuyButton.resolveUnitCostLines', () => {
    const input = { value: '10' };
    const container = {};

    beforeEach(() => {
        mockResolveCostLines.mockReset();
        mockResolveCommunityBuffCostLines.mockReset();
        mockNormalizeCostLinesToUnit.mockReset();
    });

    test('Cowbell Store uses the per-minute cost from game data when it resolves', () => {
        const lines = [{ itemHrid: '/items/cowbell', perUnitAmount: 10 }];
        mockResolveCommunityBuffCostLines.mockReturnValue(lines);

        const result = shopMaxBuyButton.resolveUnitCostLines(container, input, {
            key: 'cowbellStore',
            costStyle: 'icon',
        });

        expect(mockResolveCommunityBuffCostLines).toHaveBeenCalledWith(container);
        expect(result).toBe(lines);
        expect(mockResolveCostLines).not.toHaveBeenCalled();
    });

    test('Cowbell Store falls back to dividing the displayed total by the typed quantity', () => {
        const pageLines = [{ itemHrid: '/items/cowbell', perUnitAmount: 100 }];
        const unitLines = [{ itemHrid: '/items/cowbell', perUnitAmount: 10 }];
        mockResolveCommunityBuffCostLines.mockReturnValue(null);
        mockResolveCostLines.mockReturnValue(pageLines);
        mockNormalizeCostLinesToUnit.mockReturnValue(unitLines);

        const result = shopMaxBuyButton.resolveUnitCostLines(container, input, {
            key: 'cowbellStore',
            costStyle: 'icon',
        });

        expect(mockResolveCostLines).toHaveBeenCalledWith(container, 'icon');
        expect(mockNormalizeCostLinesToUnit).toHaveBeenCalledWith(pageLines, 10);
        expect(result).toBe(unitLines);
    });

    test('other panels still read the cost row directly', () => {
        const lines = [{ itemHrid: '/items/task_token', perUnitAmount: 50 }];
        mockResolveCostLines.mockReturnValue(lines);

        const result = shopMaxBuyButton.resolveUnitCostLines(container, input, { key: 'tasks', costStyle: 'icon' });

        expect(mockResolveCostLines).toHaveBeenCalledWith(container, 'icon');
        expect(result).toBe(lines);
        expect(mockResolveCommunityBuffCostLines).not.toHaveBeenCalled();
    });
});
