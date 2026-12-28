/**
 * Regression test: config.onSettingsLoaded fires whenever loadSettings() repopulates
 * settingsMap from storage, even when notifyChanges is false (the character-switch path).
 * Long-lived infrastructure outside the feature registry (e.g. the persistent Action
 * Filter) relies on this to resync after a character switch, since per-setting
 * onSettingChange callbacks are intentionally suppressed during that reinitialization.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('./settings-storage.js', () => ({
    default: {
        setCharacterId: vi.fn(),
        loadSettings: vi.fn(async () => ({})),
        buildDefaults: vi.fn(() => ({})),
    },
}));
vi.mock('./settings-schema.js', () => ({ settingsGroups: [] }));
vi.mock('./data-manager.js', () => ({
    default: {
        getCurrentCharacterId: vi.fn(() => 'char-1'),
        getCurrentCharacterName: vi.fn(() => 'TestCharacter'),
    },
}));

const { default: config } = await import('./config.js');
const { default: settingsStorage } = await import('./settings-storage.js');

describe('Config — onSettingsLoaded (character-switch settings resync)', () => {
    beforeEach(() => {
        config.settingsMap = {};
        config.settingsLoadedCallbacks = [];
        config.settingChangeCallbacks = {};
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    test.each([undefined, { notifyChanges: false }])(
        'exposes the newly loaded value to callbacks with %j',
        async (options) => {
            config.settingsMap = { profitCalc_pricingMode: { value: 'hybrid' } };
            settingsStorage.loadSettings.mockResolvedValueOnce({
                profitCalc_pricingMode: { value: 'optimistic' },
            });
            const seen = [];
            config.onSettingsLoaded(() => seen.push(config.getSettingValue('profitCalc_pricingMode')));

            await config.loadSettings(options);

            expect(seen).toEqual(['optimistic']);
        }
    );

    test('suppresses per-setting callbacks when notifyChanges is false', async () => {
        config.settingsMap = { profitCalc_pricingMode: { value: 'hybrid' } };
        settingsStorage.loadSettings.mockResolvedValueOnce({
            profitCalc_pricingMode: { value: 'optimistic' },
        });
        const changeSpy = vi.fn();
        config.onSettingChange('profitCalc_pricingMode', changeSpy);

        await config.loadSettings({ notifyChanges: false });

        expect(changeSpy).not.toHaveBeenCalled();
    });

    test('notifies listeners before the caller resumes initialization', async () => {
        settingsStorage.loadSettings.mockResolvedValueOnce({
            profitCalc_pricingMode: { value: 'optimistic' },
        });
        const order = [];
        config.onSettingsLoaded(() => order.push(config.getSettingValue('profitCalc_pricingMode')));

        const loadPromise = config.loadSettings({ notifyChanges: false });
        order.push('load-in-flight');
        await loadPromise;
        order.push('load-complete');

        expect(order).toEqual(['load-in-flight', 'optimistic', 'load-complete']);
    });

    test('offSettingsLoaded unregisters the callback', async () => {
        settingsStorage.loadSettings.mockResolvedValueOnce({
            profitCalc_pricingMode: { value: 'optimistic' },
        });
        const loadedSpy = vi.fn();
        config.onSettingsLoaded(loadedSpy);
        config.offSettingsLoaded(loadedSpy);

        await config.loadSettings({ notifyChanges: false });

        expect(loadedSpy).not.toHaveBeenCalled();
    });

    test('does not fire when characterId is unknown (settingsMap only populated with schema defaults)', async () => {
        const dataManager = (await import('./data-manager.js')).default;
        dataManager.getCurrentCharacterId.mockReturnValueOnce(null);
        const loadedSpy = vi.fn();
        config.onSettingsLoaded(loadedSpy);

        await config.loadSettings({ notifyChanges: false });

        expect(loadedSpy).not.toHaveBeenCalled();
    });
});
