/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ quest: { monsterHrid: 'm' }, lookups: 0 }));

vi.mock('../../core/config.js', () => ({
    default: { getSetting: (key) => key === 'taskMapIndex', onSettingChange: () => {}, COLOR_ACCENT: '#0f0' },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({
            actionDetailMap: {
                a: {
                    hrid: '/actions/combat/x',
                    category: 'c',
                    combatZoneInfo: { fightInfo: { randomSpawnInfo: { spawns: [{ combatMonsterHrid: 'm' }] } } },
                },
            },
            actionCategoryDetailMap: { c: { sortIndex: 5 } },
            combatMonsterDetailMap: { m: { name: 'M' } },
        }),
        getMonsterHridFromName: () => 'm',
    },
}));
vi.mock('../../utils/game-lookups.js', () => ({
    getQuestFromTaskCard: () => {
        state.lookups++;
        return state.quest;
    },
}));
vi.mock('../../utils/performance-monitor.js', () => ({
    default: { enabled: false, handlerTotalsEnabled: false, record() {} },
}));

const { default: domObserver } = await import('../../core/dom-observer.js');
const { default: zoneIndices } = await import('./zone-indices.js');

function addCards(count) {
    const list = document.createElement('div');
    for (let i = 0; i < count; i++) {
        const card = document.createElement('div');
        card.className = 'RandomTask_randomTask__x';
        card.innerHTML = '<div class="RandomTask_name__y">Kill - M</div>';
        list.appendChild(card);
    }
    document.body.appendChild(list);
    return list;
}

describe('ZoneIndices task indices', () => {
    beforeEach(() => {
        state.quest = { monsterHrid: 'm' };
        state.lookups = 0;
        vi.useFakeTimers();
        domObserver.start();
        zoneIndices.initialize();
    });

    afterEach(() => {
        zoneIndices.disable();
        domObserver.stop();
        document.body.innerHTML = '';
        vi.useRealTimers();
    });

    it('adds one index per combat task card', async () => {
        addCards(3);
        await vi.advanceTimersByTimeAsync(250);

        const spans = document.querySelectorAll('span.script_taskMapIndex');
        expect(spans).toHaveLength(3);
        expect(spans[0].textContent).toBe('Z5');
    });

    it('stops once the indices are placed, instead of re-running on its own insertions', async () => {
        addCards(10);
        await vi.advanceTimersByTimeAsync(300);
        const settled = state.lookups;
        expect(settled).toBe(10);
        expect(document.querySelectorAll('span.script_taskMapIndex')).toHaveLength(10);

        await vi.advanceTimersByTimeAsync(600);

        expect(state.lookups).toBe(settled);
    });

    it('leaves an unchanged index in place', async () => {
        addCards(1);
        await vi.advanceTimersByTimeAsync(250);
        const span = document.querySelector('span.script_taskMapIndex');
        expect(span?.textContent).toBe('Z5');

        zoneIndices.addTaskIndices();

        expect(document.querySelector('span.script_taskMapIndex')).toBe(span);
    });

    it('drops the index when a task stops being a combat task', async () => {
        addCards(1);
        await vi.advanceTimersByTimeAsync(250);

        expect(document.querySelector('span.script_taskMapIndex')?.textContent).toBe('Z5');
        state.quest = { monsterHrid: null };
        zoneIndices.addTaskIndices();

        expect(document.querySelector('span.script_taskMapIndex')).toBeNull();
    });
});
