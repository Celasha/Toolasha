/* @vitest-environment jsdom */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const { state } = vi.hoisted(() => ({ state: { consumption: null, keyUse: null, hrid: '/items/milk' } }));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        onSettingChange: vi.fn(),
        COLOR_TOOLTIP_INFO: '#8cf',
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => vi.fn()) },
}));

vi.mock('../../utils/dom.js', () => ({
    default: {
        createStyledDiv: vi.fn((styles, text, className) => {
            const div = document.createElement('div');
            div.className = className;
            return div;
        }),
        fixTooltipOverflow: vi.fn(),
    },
}));

vi.mock('../../utils/game-i18n.js', () => ({
    getActionTypeName: vi.fn((hrid) => (hrid === '/action_types/cooking' ? 'Cooking' : hrid)),
}));

vi.mock('../../utils/game-lookups.js', () => ({
    getItemHridFromName: vi.fn((name) => (name === 'Milk' ? state.hrid : null)),
}));

vi.mock('./item-consumption.js', () => ({
    getItemConsumption: vi.fn(() => state.consumption),
    getKeyUse: vi.fn(async () => state.keyUse),
}));

const { default: tooltipConsumption, buildConsumptionLines } = await import('./tooltip-consumption.js');
const { getItemConsumption } = await import('./item-consumption.js');

function tooltip(name) {
    const el = document.createElement('div');
    el.innerHTML = `<div class="ItemTooltipText_itemTooltipText__zFq3A"><div class="ItemTooltipText_name__2JAHA">${name}</div></div>`;
    document.body.appendChild(el);
    return el;
}

describe('buildConsumptionLines', () => {
    test('formats each way the item is used', () => {
        const lines = buildConsumptionLines({
            queue: { kind: 'afterQueue', used: 400, left: 600, approximate: false },
            drinks: [{ actionTypeHrid: '/action_types/cooking', seconds: 7200, stock: 12 }],
            combat: { seconds: 3600 },
        });

        expect(lines).toEqual([
            'Queue: uses 400, 600 left after',
            'Cooking: lasts 2h (12 in stock)',
            'Combat: ~1h at your recent use rate',
        ]);
    });

    test('flags an assumption with ~ and handles run-out and unknown remainder', () => {
        expect(
            buildConsumptionLines({ queue: { kind: 'depletes', seconds: 600, approximate: true }, drinks: [] })[0]
        ).toBe('Queue: runs out in ~10m');
        expect(
            buildConsumptionLines({ queue: { kind: 'depletes', seconds: 0, approximate: false }, drinks: [] })
        ).toEqual(['Queue: not enough for the next run']);
        expect(
            buildConsumptionLines({
                queue: { kind: 'afterQueue', used: 5, left: null, approximate: false },
                drinks: [],
            })
        ).toEqual(['Queue: uses 5']);
    });
});

describe('TooltipConsumption', () => {
    beforeEach(() => {
        state.consumption = { queue: { kind: 'afterQueue', used: 5, left: 10, approximate: false }, drinks: [] };
        state.keyUse = null;
        document.body.innerHTML = '';
        vi.mocked(getItemConsumption).mockClear();
    });

    test('adds the key line to the same block once the run history has been read', async () => {
        let resolveHistory;
        state.keyUse = new Promise((resolve) => {
            resolveHistory = resolve;
        });
        const el = tooltip('Milk');
        const pending = tooltipConsumption.handleTooltip(el);
        const block = el.querySelector('.consumption-injected');
        expect(block.textContent).toContain('Queue: uses 5, 10 left after');
        expect(block.textContent).not.toContain('Keys:');

        resolveHistory({ seconds: 7200, sampleSize: 8 });
        await pending;
        expect(el.querySelector('.consumption-injected')).toBe(block);

        expect(el.querySelectorAll('.consumption-injected')).toHaveLength(1);
        expect(el.textContent).toContain('Queue: uses 5, 10 left after');
        expect(el.textContent).toContain('Keys: ~2h at your recent clear pace (last 8 clears)');
    });

    test('shows the key line on its own when nothing else applies', async () => {
        state.consumption = null;
        state.keyUse = { seconds: 600, sampleSize: 3 };
        const el = tooltip('Milk');
        await tooltipConsumption.handleTooltip(el);

        expect(el.querySelectorAll('.consumption-injected')).toHaveLength(1);
        expect(el.textContent).toContain('Keys: ~10m');
    });

    test('adds the block once and passes the enhancement level through', async () => {
        const el = tooltip('Milk +3');
        await tooltipConsumption.handleTooltip(el);
        await tooltipConsumption.handleTooltip(el);

        expect(el.querySelectorAll('.consumption-injected')).toHaveLength(1);
        expect(el.textContent).toContain('Queue: uses 5, 10 left after');
        expect(getItemConsumption).toHaveBeenCalledOnce();
        expect(getItemConsumption).toHaveBeenCalledWith('/items/milk', 3);
    });

    test('adds nothing for unknown items or when the item is not in use', async () => {
        const unknown = tooltip('Mystery');
        await tooltipConsumption.handleTooltip(unknown);
        expect(unknown.querySelector('.consumption-injected')).toBeNull();

        state.consumption = null;
        const idle = tooltip('Milk');
        await tooltipConsumption.handleTooltip(idle);
        expect(idle.querySelector('.consumption-injected')).toBeNull();
    });
});
