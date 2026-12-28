/**
 * @vitest-environment jsdom
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: () => null, on: vi.fn(), off: vi.fn() },
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../core/config.js', () => ({ default: { getSetting: () => false, isFeatureEnabled: () => false } }));
vi.mock('../../core/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../utils/asset-manifest.js', () => ({ default: { fetchManifest: () => Promise.resolve({}) } }));
vi.mock('../../utils/game-lookups.js', () => ({
    getActionHridFromName: vi.fn(),
    getQuestFromTaskCard: vi.fn(),
}));
vi.mock('./task-icon-filters.js', () => ({ default: { shouldShowDungeonBadge: () => true } }));

import taskIcons from './task-icons.js';

describe('taskIcons.getTaskNameText', () => {
    it('leaves out a zone index badge left over from an earlier combat task', () => {
        const name = document.createElement('div');
        name.innerHTML = 'Crafting - Earrings Of Essence Find<span class="script_taskMapIndex">Z5</span>';

        expect(taskIcons.getTaskNameText(name)).toBe('Crafting - Earrings Of Essence Find');
    });

    it('returns the trimmed text when there is no badge', () => {
        const name = document.createElement('div');
        name.textContent = '  Defeat - Magnetic Golem ';

        expect(taskIcons.getTaskNameText(name)).toBe('Defeat - Magnetic Golem');
    });
});

it('runs one icon pass before paint and drops pending work across cleanup', async () => {
    const { default: observer } = await import('../../core/dom-observer.js');
    const render = vi.spyOn(taskIcons, 'processAllTaskCards').mockImplementation(() => {});
    vi.spyOn(taskIcons, 'fetchAndInjectMonsterSprite').mockResolvedValue();
    try {
        const { default: dataManager } = await import('../../core/data-manager.js');
        taskIcons.initialize();
        const switchHandler = dataManager.on.mock.lastCall[1];
        await Promise.resolve();
        render.mockClear();
        const added = observer.onClass.mock.calls.find(([name]) => name === 'TaskIcons-Task')[2];
        for (let i = 0; i < 30; i++) added();
        await Promise.resolve();
        expect(render).toHaveBeenCalledTimes(1);
        added();
        taskIcons.cleanup();
        expect(dataManager.off).toHaveBeenCalledWith('character_switching', switchHandler);
        document.dispatchEvent(new Event('mwi-task-icon-filter-changed'));
        await Promise.resolve();
        expect(render).toHaveBeenCalledTimes(1);
    } finally {
        vi.restoreAllMocks();
    }
});

it('counts matching dungeons once and supports standalone dungeon drawing for known monsters', async () => {
    const card = document.createElement('div');
    const monsterHrid = '/monsters/fly';
    const spawn = { combatMonsterHrid: monsterHrid };
    const fixedSpawnsMap = { 1: [spawn] };
    const randomSpawnInfoMap = { 1: { spawns: [spawn] } };
    const dungeon = (dungeonInfo) => ({ combatZoneInfo: { isDungeon: true, dungeonInfo } });
    taskIcons.actionsByHrid = new Map([
        ['/actions/combat/a', dungeon({ randomSpawnInfoMap, fixedSpawnsMap })],
        ['/actions/combat/b', dungeon({ fixedSpawnsMap })],
    ]);
    taskIcons.monstersByHrid = new Map([[monsterHrid, {}]]);
    const draw = vi.spyOn(taskIcons, 'addIconOverlay').mockResolvedValue();
    try {
        expect(taskIcons.countDungeonsForMonster(monsterHrid)).toBe(2);
        expect(taskIcons.countDungeonsForMonster('/monsters/unknown')).toBe(0);
        await taskIcons.addDungeonIcons(card, monsterHrid, 25);
        expect(draw.mock.calls).toEqual([
            [card, 'a', 'dungeon', '50%', '25%'],
            [card, 'b', 'dungeon', '25%', '25%'],
        ]);
        taskIcons.monstersByHrid.clear();
        await taskIcons.addDungeonIcons(card, monsterHrid, 25);
        expect(draw).toHaveBeenCalledTimes(2);
    } finally {
        taskIcons.cleanup();
        draw.mockRestore();
    }
});
