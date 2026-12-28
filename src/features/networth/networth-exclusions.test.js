import { expect, test, vi } from 'vitest';

const { character, getJSON, setJSON } = vi.hoisted(() => ({
    character: vi.fn(),
    getJSON: vi.fn(),
    setJSON: vi.fn(),
}));
vi.mock('../../core/data-manager.js', () => ({ default: { getCurrentCharacterId: character } }));
vi.mock('../../core/storage.js', () => ({ default: { getJSON, setJSON } }));

import {
    addExclusion,
    clearExclusions,
    getExclusions,
    initExclusions,
    isExcluded,
    removeExclusion,
} from './networth-exclusions.js';

test('indexes ordered exclusions by type and updates the index on edits', async () => {
    character.mockReturnValue('a');
    const writes = [];
    setJSON.mockImplementation((key, list, store) => writes.push([key, structuredClone(list), store]));
    getJSON.mockResolvedValueOnce([{ type: 'item', value: 'test' }]);
    await initExclusions();
    expect(isExcluded('item', 'test')).toBe(true);
    expect(isExcluded('loadout', 'test')).toBe(false);
    await addExclusion('loadout', 'test');
    await addExclusion('loadout', 'test');
    expect(getExclusions()).toEqual([
        { type: 'item', value: 'test' },
        { type: 'loadout', value: 'test' },
    ]);
    await removeExclusion('item', 'test');
    expect(isExcluded('item', 'test')).toBe(false);
    expect(isExcluded('loadout', 'test')).toBe(true);
    await clearExclusions();
    expect(getExclusions()).toEqual([]);
    expect(isExcluded('loadout', 'test')).toBe(false);
    const key = 'networth_exclusions_a';
    const item = { type: 'item', value: 'test' };
    const loadout = { type: 'loadout', value: 'test' };
    expect(writes).toEqual([
        [key, [item, loadout], 'settings'],
        [key, [loadout], 'settings'],
        [key, [], 'settings'],
    ]);
});

test('late exclusions cannot replace a new character’s index', async () => {
    let resolveOld;
    character.mockReturnValue('b');
    getJSON.mockReturnValueOnce(
        new Promise((resolve) => {
            resolveOld = resolve;
        })
    );
    const old = initExclusions();
    character.mockReturnValue('c');
    getJSON.mockResolvedValueOnce([{ type: 'item', value: 'current' }]);
    await initExclusions();
    resolveOld([{ type: 'item', value: 'old' }]);
    await old;
    expect(isExcluded('item', 'old')).toBe(false);
    expect(isExcluded('item', 'current')).toBe(true);
});
