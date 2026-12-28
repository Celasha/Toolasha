/**
 * Tests for SettingsStorage.importSettings character isolation
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

const storageData = {};
vi.mock('./storage.js', () => ({
    default: {
        getJSON: vi.fn(async (key, _area, defaultValue) => structuredClone(storageData[key] ?? defaultValue)),
        setJSON: vi.fn(async (key, value) => {
            storageData[key] = structuredClone(value);
            return true;
        }),
        delete: vi.fn(async (key) => {
            delete storageData[key];
            return true;
        }),
    },
}));

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    Object.keys(storageData).forEach((k) => delete storageData[k]);
});

test('defaults sent to IndexedDB omit dynamic UI callbacks and survive structured cloning', async () => {
    const { default: settings } = await import('./settings-storage.js');
    settings.setCharacterId('111111');
    const defaults = settings.buildDefaults();
    await settings.saveSettings(defaults);
    const saved = storageData.script_settingsMap_111111;
    expect(saved.combatSim_defaultLoadout).toBeDefined();
    expect(saved.combatSim_defaultLoadout).not.toHaveProperty('options');
    expect((await settings.loadSettings()).combatSim_defaultLoadout).toEqual(saved.combatSim_defaultLoadout);
});

describe('SettingsStorage.importSettings — character isolation', () => {
    const objects = [
        { id: '111111', name: 'Alice' },
        { id: '222222', name: 'Bob' },
    ];
    const scalars = ['111111', '222222'];
    test.each([
        ['resident objects', objects, false],
        ['resident scalars', scalars, false],
        ['imported objects', objects, true],
        ['imported scalars', scalars, true],
    ])('isolates six-digit ids with %s', async (_format, known, fromImport) => {
        storageData.known_character_ids = fromImport ? [] : known;
        const { default: s } = await import('./settings-storage.js');
        s.setCharacterId('111111');
        const data = {
            ...(fromImport && { known_character_ids: known }),
            script_settingsMap_111111: { a: 1 },
            script_settingsMap_222222: { b: 2 },
            script_settingsMap: { c: 3 },
        };
        expect(await s.importSettings(JSON.stringify(data))).toEqual({ imported: fromImport ? 3 : 2, skipped: 1 });
        expect(storageData).toStrictEqual({
            known_character_ids: known,
            script_settingsMap_111111: { a: 1 },
            script_settingsMap: { c: 3 },
        });
    });

    test('numeric and string representations of the same ID are treated identically', async () => {
        storageData['known_character_ids'] = [{ id: '111111', name: 'Alice' }];
        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.setCharacterId(111111); // numeric — should be normalized to string

        const importData = {
            script_settingsMap_111111: { a: 1 },
        };
        const result = await s.importSettings(JSON.stringify(importData));

        expect(result.imported).toBe(1);
        expect(result.skipped).toBe(0);
        expect(storageData['script_settingsMap_111111']).toEqual({ a: 1 });
    });

    test('24-character hex IDs are still recognized and skipped for other characters', async () => {
        storageData['known_character_ids'] = [];
        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.currentCharacterId = 'aabbccddeeff001122334455';

        const importData = {
            script_settingsMap_aabbccddeeff001122334455: { mine: true },
            script_settingsMap_000000000000000000000000: { theirs: true },
        };
        const result = await s.importSettings(JSON.stringify(importData));

        expect(result.imported).toBe(1);
        expect(result.skipped).toBe(1);
        expect(storageData['script_settingsMap_000000000000000000000000']).toBeUndefined();

        expect(storageData.script_settingsMap_aabbccddeeff001122334455).toEqual({ mine: true });
    });

    test('imported and skipped counts match actual writes', async () => {
        storageData['known_character_ids'] = [
            { id: '111111', name: 'Alice' },
            { id: '222222', name: 'Bob' },
            { id: '333333', name: 'Carol' },
        ];
        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.currentCharacterId = '111111';

        const importData = {
            script_settingsMap: { g: 1 },
            script_settingsMap_111111: { a: 1 },
            script_settingsMap_222222: { b: 2 },
            script_settingsMap_333333: { c: 3 },
        };
        const result = await s.importSettings(JSON.stringify(importData));

        expect(result).toEqual({ imported: 2, skipped: 2 });
        expect(storageData).toEqual({
            known_character_ids: expect.any(Array),
            script_settingsMap: { g: 1 },
            script_settingsMap_111111: { a: 1 },
        });
    });
});

describe('SettingsStorage.syncSettingsToAllCharacters — task data copy', () => {
    test('copies protected-task list and auto-reroll targets to selected characters', async () => {
        storageData['known_character_ids'] = [
            { id: '111111', name: 'Alice' },
            { id: '222222', name: 'Bob' },

            { id: '333333', name: 'Carol' },
        ];
        storageData['taskProtectedHrids_111111'] = ['/monsters/a', '/monsters/b'];
        storageData['taskAutoRerollHrids_111111'] = ['/actions/gathering/x'];

        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.currentCharacterId = '111111';

        const count = await s.syncSettingsToAllCharacters({ some: 'setting' }, ['222222']);

        expect(count).toBe(1);
        expect(storageData['taskProtectedHrids_222222']).toEqual(['/monsters/a', '/monsters/b']);
        expect(storageData['taskAutoRerollHrids_222222']).toEqual(['/actions/gathering/x']);

        expect(Object.keys(storageData).some((key) => key.endsWith('_333333'))).toBe(false);
        expect(storageData['script_settingsMap_222222']).toEqual({ some: 'setting' });
    });

    test('does not write task keys the current character has none of', async () => {
        storageData['known_character_ids'] = [
            { id: '111111', name: 'Alice' },
            { id: '222222', name: 'Bob' },
        ];

        storageData.taskProtectedHrids_222222 = ['existing'];
        storageData.taskAutoRerollHrids_222222 = ['other'];

        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.currentCharacterId = '111111';

        await s.syncSettingsToAllCharacters({}, ['222222']);

        expect(storageData.taskProtectedHrids_222222).toEqual(['existing']);
        expect(storageData.taskAutoRerollHrids_222222).toEqual(['other']);
    });

    test('never writes task keys back onto the current character', async () => {
        storageData['known_character_ids'] = [
            { id: '111111', name: 'Alice' },
            { id: '222222', name: 'Bob' },
        ];
        storageData['taskProtectedHrids_111111'] = ['/monsters/a'];

        const mod = await import('./settings-storage.js');
        const s = mod.default;
        s.currentCharacterId = '111111';

        await s.syncSettingsToAllCharacters({}, ['111111', '222222']);

        const { default: storage } = await import('./storage.js');
        expect(storage.setJSON.mock.calls.map(([key]) => key)).toEqual([
            'script_settingsMap_222222',
            'taskProtectedHrids_222222',
        ]);
        expect(storageData['taskProtectedHrids_111111']).toEqual(['/monsters/a']);
        expect(storageData['taskProtectedHrids_222222']).toEqual(['/monsters/a']);
    });
});

describe('SettingsStorage known characters', () => {
    test('removing a character drops it from the list and deletes its saved settings', async () => {
        storageData['known_character_ids'] = [
            { id: '111111', name: 'Alice' },
            { id: '222222', name: 'Bob' },
        ];
        storageData['script_settingsMap_222222'] = { a: 1 };
        storageData['script_settingsMap_111111'] = { b: 2 };
        const { default: s } = await import('./settings-storage.js');
        s.setCharacterId('111111');

        expect(await s.removeKnownCharacter('222222')).toBe(true);

        expect(storageData['known_character_ids']).toEqual([{ id: '111111', name: 'Alice' }]);
        expect(storageData['script_settingsMap_222222']).toBeUndefined();
        expect(storageData['script_settingsMap_111111']).toEqual({ b: 2 });
    });

    test('the character in play, or one that is not listed, is never removed', async () => {
        storageData['known_character_ids'] = [{ id: '111111', name: 'Alice' }];
        storageData['script_settingsMap_111111'] = { b: 2 };
        const { default: s } = await import('./settings-storage.js');
        s.setCharacterId('111111');

        expect(await s.removeKnownCharacter('111111')).toBe(false);
        expect(await s.removeKnownCharacter('999999')).toBe(false);
        expect(storageData['known_character_ids']).toHaveLength(1);
        expect(storageData['script_settingsMap_111111']).toEqual({ b: 2 });
    });

    test('a character that was removed re-adds itself when it loads again', async () => {
        storageData['known_character_ids'] = [{ id: '222222', name: 'Bob' }];
        storageData['script_settingsMap_111111'] = {};
        const { default: s } = await import('./settings-storage.js');
        s.setCharacterId('111111', 'Alice');

        await s.loadSettings();

        expect(storageData['known_character_ids']).toEqual([
            { id: '222222', name: 'Bob' },
            { id: '111111', name: 'Alice' },
        ]);
    });
});
