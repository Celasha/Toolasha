/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    riskOfRuinEnabled: true,
    settingChangeHandlers: {},
}));

vi.mock('../../core/config.js', () => ({
    default: {
        Z_FLOATING_PANEL: 1000,
        getSetting: vi.fn((key) => (key === 'riskOfRuin' ? mocks.riskOfRuinEnabled : false)),
        getSettingValue: vi.fn((_key, fallback) => fallback),
        onSettingChange: vi.fn((key, callback) => {
            mocks.settingChangeHandlers[key] = callback;
        }),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: vi.fn(() => ({ itemDetailMap: {} })),
        getItemDetails: vi.fn(() => null),
        getInventory: vi.fn(() => []),
    },
}));

vi.mock('../../utils/protection-substitute-lookup.js', () => ({
    suggestProtectionSubstituteProxyPrice: vi.fn(() => null),
}));

vi.mock('../settings/custom-price-overrides.js', () => ({
    setCustomPriceOverride: vi.fn(async () => {}),
}));

const { PANEL_ID, LAUNCHER_ID } = vi.hoisted(() => ({
    PANEL_ID: 'mwi-risk-of-ruin-panel',
    LAUNCHER_ID: 'mwi-risk-of-ruin-launcher',
}));

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import riskOfRuinUI from './risk-of-ruin-ui.js';
import { suggestProtectionSubstituteProxyPrice } from '../../utils/protection-substitute-lookup.js';
import { setCustomPriceOverride } from '../settings/custom-price-overrides.js';

describe('RiskOfRuinUI feature toggle', () => {
    beforeEach(() => {
        mocks.riskOfRuinEnabled = true;
        document.body.innerHTML = '';
        riskOfRuinUI.disable();
    });

    afterEach(() => {
        riskOfRuinUI.disable();
    });

    test('registers a live setting listener for the riskOfRuin toggle at module load', () => {
        // setupSettingListener() runs once at module load (see the bottom of
        // risk-of-ruin-ui.js), before any test body executes, so by the time this test runs
        // the handler must already be registered - proving the toggle is wired up live, not
        // just read once at startup (which previously required a page refresh to take effect).
        expect(config.onSettingChange).toHaveBeenCalledWith('riskOfRuin', expect.any(Function));
    });

    test('initialize() is a no-op when the riskOfRuin setting is disabled', () => {
        mocks.riskOfRuinEnabled = false;
        riskOfRuinUI.initialize();

        expect(document.getElementById(PANEL_ID)).toBeNull();
        expect(document.getElementById(LAUNCHER_ID)).toBeNull();
    });

    test('builds each list only on first use, preserves first matches and releases lookups on disable', () => {
        const transmute = { transmuteDropTable: [{}] };
        const itemDetailMap = {
            '/items/a': { name: 'Shared', alchemyDetail: transmute },
            '/items/b': { name: 'Shared', alchemyDetail: transmute, enhancementCosts: [{}] },
            '/items/c': { name: 'Tool', enhancementCosts: [{}] },
        };
        const ownKeys = vi.fn(Reflect.ownKeys);
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: new Proxy(itemDetailMap, { ownKeys }) });
        try {
            riskOfRuinUI.initialize();
            const panel = riskOfRuinUI.panel;
            const selectMode = (mode) => {
                const select = panel.querySelector('#mwi-ror-mode');
                select.value = mode;
                select.dispatchEvent(new Event('change'));
                return panel.querySelector('#mwi-ror-item').list;
            };
            expect(panel.querySelector('datalist')).toBeNull();
            expect(ownKeys).not.toHaveBeenCalled();

            const transmuteList = selectMode('alchemy');
            expect(panel.querySelectorAll('datalist')).toHaveLength(1);
            expect(transmuteList.options).toHaveLength(2);
            expect(riskOfRuinUI._resolveItemHrid('Shared', transmuteList.id)).toBe('/items/a');
            const enhanceList = selectMode('enhancement');
            expect(enhanceList.options).toHaveLength(2);
            expect(riskOfRuinUI._resolveItemHrid('Shared', enhanceList.id)).toBe('/items/b');
            expect(riskOfRuinUI._resolveItemHrid('/items/c', enhanceList.id)).toBe('/items/c');
            expect(selectMode('alchemy')).toBe(transmuteList);
            expect(ownKeys).toHaveBeenCalledTimes(2);

            riskOfRuinUI.disable();
            riskOfRuinUI.initialize();
            expect(riskOfRuinUI._resolveItemHrid('Shared', transmuteList.id)).toBeNull();
        } finally {
            dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
        }
    });

    test('disabling during a drag releases both document listeners', () => {
        riskOfRuinUI.initialize();
        const header = riskOfRuinUI.panel.querySelector('#mwi-ror-close').parentElement;
        const listen = vi.spyOn(document, 'addEventListener');
        const unlisten = vi.spyOn(document, 'removeEventListener');
        try {
            header.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 }));
            document.dispatchEvent(new MouseEvent('mousemove', { clientX: 35, clientY: 40 }));
            expect(riskOfRuinUI.panel.style.left).toBe('25px');
            riskOfRuinUI.disable();
            for (const event of ['mousemove', 'mouseup']) {
                const handler = listen.mock.calls.find(([name]) => name === event)[1];
                expect(unlisten).toHaveBeenCalledWith(event, handler);
            }
        } finally {
            listen.mockRestore();
            unlisten.mockRestore();
        }
    });

    test('turning the setting off and on removes and rebuilds both controls', () => {
        riskOfRuinUI.initialize();
        expect(document.getElementById(PANEL_ID)).not.toBeNull();
        expect(document.getElementById(LAUNCHER_ID)).not.toBeNull();

        mocks.riskOfRuinEnabled = false;
        mocks.settingChangeHandlers.riskOfRuin(false);

        expect(document.getElementById(PANEL_ID)).toBeNull();
        expect(document.getElementById(LAUNCHER_ID)).toBeNull();
        mocks.riskOfRuinEnabled = true;
        mocks.settingChangeHandlers.riskOfRuin(true);

        expect(document.getElementById(PANEL_ID)).not.toBeNull();
        expect(document.getElementById(LAUNCHER_ID)).not.toBeNull();
    });
});

describe('_chestDepthCapItems (EV-share cost attribution)', () => {
    test('attributes costPerAction to each item in proportion to its share of total expected value', () => {
        const dropBreakdown = [
            { itemHrid: '/items/a', dropRate: 1, avgCount: 2, hasPriceData: true, expectedValue: 200 },
            { itemHrid: '/items/b', dropRate: 0.5, avgCount: 4, hasPriceData: true, expectedValue: 300 },
        ];

        const items = riskOfRuinUI._chestDepthCapItems(dropBreakdown, 1000);

        expect(items).toEqual([
            { itemHrid: '/items/a', quantityPerAction: 2, costShare: 400 },
            { itemHrid: '/items/b', quantityPerAction: 2, costShare: 600 },
        ]);
    });

    test('excludes items with no resolvable price, a zero dropRate, or a zero avgCount', () => {
        const dropBreakdown = [
            { itemHrid: '/items/a', dropRate: 1, avgCount: 2, hasPriceData: true, expectedValue: 200 },
            { itemHrid: '/items/no-price', dropRate: 1, avgCount: 1, hasPriceData: false, expectedValue: 0 },
            { itemHrid: '/items/no-drop', dropRate: 0, avgCount: 5, hasPriceData: true, expectedValue: 999 },
            { itemHrid: '/items/no-count', dropRate: 1, avgCount: 0, hasPriceData: true, expectedValue: 999 },
        ];

        const items = riskOfRuinUI._chestDepthCapItems(dropBreakdown, 500);

        expect(items).toEqual([{ itemHrid: '/items/a', quantityPerAction: 2, costShare: 500 }]);
    });

    test('a single tracked item gets the full costPerAction as its costShare, exactly reproducing the original formula', () => {
        const dropBreakdown = [
            { itemHrid: '/items/a', dropRate: 1, avgCount: 2, hasPriceData: true, expectedValue: 12345 },
        ];

        const items = riskOfRuinUI._chestDepthCapItems(dropBreakdown, 100);

        expect(items).toEqual([{ itemHrid: '/items/a', quantityPerAction: 2, costShare: 100 }]);
    });

    test('falls back to the full costPerAction per item when total expected value is zero', () => {
        const dropBreakdown = [
            { itemHrid: '/items/a', dropRate: 1, avgCount: 1, hasPriceData: true, expectedValue: 0 },
            { itemHrid: '/items/b', dropRate: 1, avgCount: 1, hasPriceData: true, expectedValue: 0 },
        ];

        const items = riskOfRuinUI._chestDepthCapItems(dropBreakdown, 500);

        expect(items).toEqual([
            { itemHrid: '/items/a', quantityPerAction: 1, costShare: 500 },
            { itemHrid: '/items/b', quantityPerAction: 1, costShare: 500 },
        ]);
    });
});

describe('_alchemyDepthCapItems (EV-share cost attribution)', () => {
    function breakdown({ mainBranches = [], bonusDrops = [], successRate = 1 } = {}) {
        return { successRate, mainBranches, bonusDrops };
    }

    test('attributes costPerAction across main branches and bonus drops by their share of expected value', () => {
        const data = breakdown({
            successRate: 0.5,
            mainBranches: [{ itemHrid: '/items/a', dropRate: 0.25, count: 2, payout: 1600, isSelfReturn: false }],
            bonusDrops: [{ itemHrid: '/items/b', dropRate: 0.5, count: 1, payout: 600 }],
        });
        // Main EV is 1600 x 0.5 x 0.25 = 200.
        // b: expectedValue = payout * dropRate = 600 * 0.5 = 300
        // totalEV = 500

        const items = riskOfRuinUI._alchemyDepthCapItems(data, 1000);

        expect(items).toEqual([
            { itemHrid: '/items/a', quantityPerAction: 0.25, costShare: 400 },
            { itemHrid: '/items/b', quantityPerAction: 0.5, costShare: 600 },
        ]);
    });

    test('excludes self-return branches, zero-count branches/bonuses, and zero-expected-value candidates', () => {
        const data = breakdown({
            successRate: 1,
            mainBranches: [
                { itemHrid: '/items/self-return', dropRate: 1, count: 1, payout: 999, isSelfReturn: true },
                { itemHrid: '/items/zero-count', dropRate: 1, count: 0, payout: 999, isSelfReturn: false },
                { itemHrid: '/items/zero-payout', dropRate: 1, count: 1, payout: 0, isSelfReturn: false },
                { itemHrid: '/items/kept', dropRate: 1, count: 1, payout: 500, isSelfReturn: false },
            ],
            bonusDrops: [{ itemHrid: '/items/zero-bonus-count', dropRate: 1, count: 0, payout: 999 }],
        });

        const items = riskOfRuinUI._alchemyDepthCapItems(data, 500);

        expect(items).toEqual([{ itemHrid: '/items/kept', quantityPerAction: 1, costShare: 500 }]);
    });

    test('a single tracked item gets the full costPerAction as its costShare, exactly reproducing the original formula', () => {
        const data = breakdown({
            successRate: 1,
            mainBranches: [{ itemHrid: '/items/a', dropRate: 1, count: 3, payout: 42, isSelfReturn: false }],
        });

        const items = riskOfRuinUI._alchemyDepthCapItems(data, 100);

        expect(items).toEqual([{ itemHrid: '/items/a', quantityPerAction: 3, costShare: 100 }]);
    });
});

describe('_protectionSubstituteCellHTML', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    test('renders a dash when the drop is not a known protection substitute', () => {
        suggestProtectionSubstituteProxyPrice.mockReturnValue(null);

        const html = riskOfRuinUI._protectionSubstituteCellHTML({ itemHrid: '/items/jade' });

        expect(html).toBe('—');
    });

    test('renders the suggested price, source item name, and an Apply button with the right data attributes', () => {
        suggestProtectionSubstituteProxyPrice.mockReturnValue({
            price: 192000,
            isOutlier: false,
            viaItemHrid: '/items/mirror_of_protection',
        });
        dataManager.getItemDetails.mockReturnValueOnce({ name: 'Protective Mirror' });
        const html = riskOfRuinUI._protectionSubstituteCellHTML({ itemHrid: '/items/chimerical_quiver' });

        const host = document.createElement('div');
        host.innerHTML = html;
        expect(host.textContent).toContain('192,000');
        expect(host.textContent).toContain('Protective Mirror');
        const apply = host.querySelector('button.mwi-ror-apply-substitute-price');
        expect(apply.dataset.itemHrid).toBe('/items/chimerical_quiver');
        expect(apply.dataset.suggestedPrice).toBe('192000');
    });
});

describe('_handleApplySubstitutePriceClick', () => {
    beforeEach(() => {
        mocks.riskOfRuinEnabled = true;
        riskOfRuinUI.initialize();
    });
    afterEach(() => {
        riskOfRuinUI.disable();
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    test('saves the suggested price via setCustomPriceOverride and reruns the calculation', async () => {
        const runSpy = vi.spyOn(riskOfRuinUI, '_run').mockImplementation(() => {});
        suggestProtectionSubstituteProxyPrice.mockReturnValue({
            price: 192000,
            isOutlier: false,
            viaItemHrid: '/items/mirror_of_protection',
        });
        const results = riskOfRuinUI.panel.querySelector('#mwi-ror-results');
        results.innerHTML = riskOfRuinUI._protectionSubstituteCellHTML({ itemHrid: '/items/chimerical_quiver' });
        let finishSaving;
        const saving = new Promise((resolve) => {
            finishSaving = resolve;
        });
        setCustomPriceOverride.mockReturnValueOnce(saving);
        results.querySelector('button').click();
        expect(setCustomPriceOverride).toHaveBeenCalledExactlyOnceWith('/items/chimerical_quiver', 0, null, 192000);
        expect(runSpy).not.toHaveBeenCalled();
        finishSaving();
        await saving;
        expect(runSpy).toHaveBeenCalledOnce();
    });

    test('does nothing when the click target is not the Apply button', async () => {
        const runSpy = vi.spyOn(riskOfRuinUI, '_run').mockImplementation(() => {});
        riskOfRuinUI.panel.querySelector('#mwi-ror-results').click();
        await Promise.resolve();

        expect(setCustomPriceOverride).not.toHaveBeenCalled();
        expect(runSpy).not.toHaveBeenCalled();
    });
});
