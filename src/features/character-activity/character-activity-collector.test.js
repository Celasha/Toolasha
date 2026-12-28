/* @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    on: vi.fn(),
    off: vi.fn(),
    currentCharacterId: 'char-a',
    currentCharacterName: 'Alice',
    offlineHourCap: 10,
    mooPassExpireTime: null,
    liveProjection: { segments: [], terminalCause: 'idle', terminalAt: 1000, certainty: 'trustworthy' },
    savedRecords: new Map(),
    savedPrefs: null,
    settingValue: true,
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: mocks.on,
        off: mocks.off,
        getCurrentCharacterId: vi.fn(() => mocks.currentCharacterId),
        getCurrentCharacterName: vi.fn(() => mocks.currentCharacterName),
        getOfflineHourCap: vi.fn(() => mocks.offlineHourCap),
        getMooPassExpireTime: vi.fn(() => mocks.mooPassExpireTime),
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => mocks.settingValue),
        getSettingValue: vi.fn((key, defaultValue) => defaultValue),
    },
}));

vi.mock('./character-activity-projection.js', () => ({
    computeLiveProjection: vi.fn(() => mocks.liveProjection),
}));

vi.mock('./character-activity-storage.js', () => ({
    saveCharacterActivity: vi.fn(async (characterId, record, immediate) => {
        mocks.savedRecords.set(characterId, { record, immediate });
        return true;
    }),
    saveAccountPreferences: vi.fn(async (prefs) => {
        mocks.savedPrefs = prefs;
        return true;
    }),
}));

const { saveAccountPreferences } = await import('./character-activity-storage.js');
const { default: characterActivityCollector } = await import('./character-activity-collector.js');

beforeEach(() => {
    characterActivityCollector.cleanup();
    vi.clearAllMocks();
    mocks.offlineHourCap = 10;
    mocks.mooPassExpireTime = null;
    mocks.liveProjection = { segments: [], terminalCause: 'idle', terminalAt: 1000, certainty: 'trustworthy' };
    mocks.currentCharacterId = 'char-a';
    mocks.currentCharacterName = 'Alice';
    mocks.savedRecords.clear();
    mocks.savedPrefs = null;
});

describe('lifecycle registration', () => {
    test('initialize registers actions_updated, character_info_updated, and character_switching handlers', async () => {
        await characterActivityCollector.initialize();

        expect(mocks.on).toHaveBeenCalledWith('actions_updated', expect.any(Function));
        expect(mocks.on).toHaveBeenCalledWith('character_info_updated', expect.any(Function));
        expect(mocks.on).toHaveBeenCalledWith('character_switching', expect.any(Function));
    });

    test('initialize persists an initial projection for the current character', async () => {
        await characterActivityCollector.initialize();

        expect(mocks.savedRecords.has('char-a')).toBe(true);
        expect(mocks.savedRecords.get('char-a').record.characterId).toBe('char-a');
        expect(mocks.savedRecords.get('char-a').record.projection).toBe(mocks.liveProjection);
    });

    test('TLA-025 item 16: the initial persist is immediate, not the normal 3s-debounced write', async () => {
        await characterActivityCollector.initialize();

        expect(mocks.savedRecords.get('char-a').immediate).toBe(true);
        expect(saveAccountPreferences).toHaveBeenLastCalledWith(
            { enabled: true, dateFormat: 'MM-DD', timeFormat: '24hour' },
            true
        );
    });

    test('persisted record captures the current offline cap and MooPass expiry', async () => {
        mocks.offlineHourCap = 14;
        mocks.mooPassExpireTime = 99999;

        await characterActivityCollector.initialize();

        expect(mocks.savedRecords.get('char-a').record.offline).toEqual({ hourCap: 14, mooPassExpireTime: 99999 });
    });
});

describe('refresh triggers', () => {
    test('actions_updated recomputes and persists a fresh record (debounced write, not immediate)', async () => {
        await characterActivityCollector.initialize();
        const handler = mocks.on.mock.calls.find(([event]) => event === 'actions_updated')[1];

        mocks.liveProjection = { ...mocks.liveProjection, terminalCause: 'infinite', terminalAt: null };
        mocks.offlineHourCap = 14;
        mocks.savedRecords.clear();
        await handler();

        expect(mocks.savedRecords.get('char-a').immediate).toBe(false);
        expect(mocks.savedRecords.get('char-a').record).toMatchObject({
            projection: mocks.liveProjection,
            offline: { hourCap: 14 },
        });
    });

    test('character_switching flushes immediately (not debounced) before the character changes', async () => {
        await characterActivityCollector.initialize();
        const handler = mocks.on.mock.calls.find(([event]) => event === 'character_switching')[1];

        mocks.savedRecords.clear();
        await handler();

        expect(mocks.savedRecords.get('char-a').immediate).toBe(true);
    });
});

describe('checkpointForCharacterSelect (TLA-025D)', () => {
    test('TLA025D-01: persists the current activity snapshot immediately', async () => {
        await characterActivityCollector.initialize();
        mocks.liveProjection = { ...mocks.liveProjection, terminalCause: 'infinite', terminalAt: null };
        mocks.offlineHourCap = 14;
        mocks.savedRecords.clear();

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedRecords.get('char-a').immediate).toBe(true);
        expect(mocks.savedRecords.get('char-a').record.characterId).toBe('char-a');
        expect(mocks.savedRecords.get('char-a').record.projection).toBe(mocks.liveProjection);
        expect(mocks.savedRecords.get('char-a').record.offline.hourCap).toBe(14);
    });

    test('TLA025D-09: does not also persist the account-preferences mirror (no 3s-debounce dependency)', async () => {
        await characterActivityCollector.initialize();
        mocks.savedPrefs = null;

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedPrefs).toBeNull();
    });

    test('TLA025D-03: does not persist when DataManager reports a different current character', async () => {
        await characterActivityCollector.initialize();
        mocks.savedRecords.clear();
        mocks.currentCharacterId = 'char-b';

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedRecords.has('char-a')).toBe(false);
        expect(mocks.savedRecords.has('char-b')).toBe(false);
    });

    test('TLA025D-04: no-op when the collector was never initialized', async () => {
        mocks.savedRecords.clear();

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedRecords.size).toBe(0);
    });

    test('TLA025D-10: a checkpoint invoked after cleanup() cannot write for the old character', async () => {
        await characterActivityCollector.initialize();
        characterActivityCollector.cleanup();
        mocks.savedRecords.clear();

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedRecords.has('char-a')).toBe(false);
    });

    test('TLA025D-07: a later checkpoint after re-initialize can persist again', async () => {
        await characterActivityCollector.initialize();
        await characterActivityCollector.checkpointForCharacterSelect();
        characterActivityCollector.cleanup();
        await characterActivityCollector.initialize();
        mocks.savedRecords.clear();

        await characterActivityCollector.checkpointForCharacterSelect();

        expect(mocks.savedRecords.get('char-a').immediate).toBe(true);
    });
});

describe('lifecycle generation guard', () => {
    test('a stale handler from before cleanup() cannot persist after a new initialize()', async () => {
        await characterActivityCollector.initialize();
        const staleHandler = mocks.on.mock.calls.find(([event]) => event === 'actions_updated')[1];

        characterActivityCollector.cleanup();
        mocks.currentCharacterId = 'char-b';
        await characterActivityCollector.initialize();
        mocks.savedRecords.clear();
        saveAccountPreferences.mockClear();

        await staleHandler();

        expect(mocks.savedRecords.size).toBe(0);
        expect(saveAccountPreferences).not.toHaveBeenCalled();
    });

    test('cleanup unregisters every handler it registered', async () => {
        const add = vi.spyOn(window, 'addEventListener');
        const remove = vi.spyOn(window, 'removeEventListener');
        try {
            await characterActivityCollector.initialize();
            const unload = add.mock.calls.find(([event]) => event === 'beforeunload');
            expect(unload).toBeDefined();
            characterActivityCollector.cleanup();
            expect(mocks.off.mock.calls).toEqual(mocks.on.mock.calls);
            expect(remove).toHaveBeenCalledWith('beforeunload', unload[1]);
        } finally {
            add.mockRestore();
            remove.mockRestore();
        }
    });
});
