// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('./settings-storage.js', () => ({
    default: { setCharacterId: vi.fn(), loadSettings: vi.fn() },
}));
vi.mock('./websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn(), onSocketEvent: vi.fn(), offSocketEvent: vi.fn() },
}));
vi.mock('./storage.js', () => ({ default: { get: vi.fn(async () => []) } }));
vi.mock('../features/settings/custom-price-overrides.js', () => ({ initCustomPriceOverrides: vi.fn() }));

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

test.each(['immediate', 'delayed'])('settings UI cleanup preserves the registry’s %s reload', async (timing) => {
    const { default: config } = await import('./config.js');
    const { default: dataManager } = await import('./data-manager.js');
    const { default: registry } = await import('./feature-registry.js');
    const { default: settingsUI } = await import('../features/settings/settings-ui.js');
    const { default: settingsStorage } = await import('./settings-storage.js');
    vi.spyOn(settingsUI, 'observeSettingsPanel').mockImplementation(() => {});
    vi.spyOn(dataManager, 'getCurrentCharacterId').mockReturnValue('char-b');
    vi.spyOn(dataManager, 'getCurrentCharacterName').mockReturnValue('CharB');
    const clear = vi.spyOn(config, 'clearSettingsCache');
    const cleanup = vi.spyOn(settingsUI, 'cleanupDOM');
    registry.setupCharacterSwitchHandler();
    settingsStorage.loadSettings.mockResolvedValueOnce({});
    await settingsUI.initialize();
    config.settingsMap = { oldFlag: { isTrue: true } };

    // A storage fallback can resolve in microtasks. IndexedDB can finish after the UI receives character_initialized.
    settingsStorage.loadSettings.mockImplementation(async () => {
        if (timing === 'delayed') await new Promise((resolve) => setTimeout(resolve, 10));
        return { newFlag: { isTrue: true } };
    });
    const change = { oldId: 'char-a', newId: 'char-b' };
    dataManager.emit('character_switching', change);
    expect(config.settingsMap).toEqual({});
    dataManager.emit('character_switched', change);
    dataManager.emit('character_initialized', change);
    await vi.runAllTimersAsync();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(config.settingsMap).toEqual({ newFlag: { isTrue: true } });
    settingsUI.cleanup();
});
