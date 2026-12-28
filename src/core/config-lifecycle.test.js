import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    characterId: 'character-a',
    loadedSettings: {},
    loadSettings: vi.fn(),
    setCharacterId: vi.fn(),
}));

vi.mock('./settings-storage.js', () => ({
    default: {
        buildDefaults: vi.fn(() => ({})),
        loadSettings: mocks.loadSettings,
        setCharacterId: mocks.setCharacterId,
        saveSettings: vi.fn(),
    },
}));

vi.mock('./settings-schema.js', () => ({ settingsGroups: {} }));

vi.mock('./data-manager.js', () => ({
    default: {
        getCurrentCharacterId: vi.fn(() => mocks.characterId),
        getCurrentCharacterName: vi.fn(() => 'Character A'),
    },
}));

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.characterId = 'character-a';
    mocks.loadedSettings = {};
    mocks.loadSettings.mockImplementation(async () => mocks.loadedSettings);
});

describe('Config settings reload lifecycle', () => {
    test('feature updates wait for the pending settings write', async () => {
        const { default: config } = await import('./config.js');
        const { default: storage } = await import('./settings-storage.js');
        config.features = { sample: { settingKey: 'sample' } };
        config.settingsMap = { sample: { isTrue: true } };
        let finish;
        storage.saveSettings.mockReturnValueOnce(
            new Promise((resolve) => {
                finish = resolve;
            })
        );
        const done = vi.fn();
        const update = config.setFeatureEnabled('sample', false).then(done);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(storage.saveSettings).toHaveBeenCalledWith({ sample: { isTrue: false } });
        expect(done).not.toHaveBeenCalled();
        finish();
        await update;
        expect(done).toHaveBeenCalledOnce();
    });

    test('notifies changed settings during a normal load', async () => {
        const { default: config } = await import('./config.js');
        const callback = vi.fn();
        config.settingsMap = { queueMonitor: { isTrue: false } };
        config.settingChangeCallbacks = { queueMonitor: [callback] };
        mocks.loadedSettings = { queueMonitor: { isTrue: true } };

        await config.loadSettings();

        expect(callback).toHaveBeenCalledWith(true);
    });

    test('suppresses setting callbacks during a full character reinitialization', async () => {
        const { default: config } = await import('./config.js');
        const callback = vi.fn();
        config.settingsMap = { queueMonitor: { isTrue: false } };
        config.settingChangeCallbacks = { queueMonitor: [callback] };
        mocks.loadedSettings = { queueMonitor: { isTrue: true } };

        await config.loadSettings({ notifyChanges: false });

        expect(config.settingsMap.queueMonitor.isTrue).toBe(true);
        expect(callback).not.toHaveBeenCalled();
    });
});
