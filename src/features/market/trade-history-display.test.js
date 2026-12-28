import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const configMock = {
    getSetting: vi.fn(() => true),
    onSettingChange: vi.fn(),
    offSettingChange: vi.fn(),
};
const dataManagerMock = {
    on: vi.fn(),
    off: vi.fn(),
};
const tradeHistoryMock = {
    getHistory: vi.fn(() => null),
};

vi.mock('../../core/config.js', () => ({ default: configMock }));
vi.mock('../../core/data-manager.js', () => ({ default: dataManagerMock }));
vi.mock('./trade-history.js', () => ({ default: tradeHistoryMock }));
vi.mock('../../utils/formatters.js', () => ({ formatKMB3Digits: (value) => String(value) }));

describe('TradeHistoryDisplay lifecycle', () => {
    let display;

    beforeEach(async () => {
        vi.clearAllMocks();
        vi.resetModules();
        vi.stubGlobal('document', { querySelectorAll: vi.fn(() => []) });

        const mod = await import('./trade-history-display.js');
        display = mod.default;
        display.disable();
        vi.clearAllMocks();
    });

    afterEach(() => {
        display.disable();
        vi.unstubAllGlobals();
    });

    test('keeps exactly one working comparison-mode listener across reinitialization', () => {
        const active = new Set();
        configMock.onSettingChange.mockImplementation((_key, callback) => active.add(callback));
        configMock.offSettingChange.mockImplementation((_key, callback) => active.delete(callback));
        display.initialize();
        const firstHandler = display.comparisonModeHandler;

        expect(configMock.onSettingChange).toHaveBeenCalledTimes(1);
        expect(configMock.onSettingChange).toHaveBeenCalledWith('market_tradeHistoryComparisonMode', firstHandler);

        display.disable();
        expect(configMock.offSettingChange).toHaveBeenCalledWith('market_tradeHistoryComparisonMode', firstHandler);
        expect(active.size).toBe(0);
        display.initialize();
        display.initialize();
        expect(active.size).toBe(1);
        display.currentItemHrid = '/items/log';
        display.currentEnhancementLevel = 2;
        for (const callback of active) callback();
        expect(tradeHistoryMock.getHistory).toHaveBeenCalledExactlyOnceWith('/items/log', 2);
        display.disable();
        expect(active.size).toBe(0);
    });
});
