// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    actions: [],
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getCurrentActions: vi.fn(() => mocks.actions),
    },
}));

const { default: alchemyProfit } = await import('./alchemy-profit.js');

test('reads alchemy requirements and drops from valid icons without market data', async () => {
    document.body.innerHTML = `
        <div class="SkillActionDetail_itemRequirements__x">
            <div class="Item_itemContainer__x"><svg><use></use></svg></div>
            <div class="Item_itemContainer__x">
                <svg><use href="#sword"></use></svg>
                <div class="Item_enhancementLevel__x">+4</div>
            </div>
        </div>
        <div class="SkillActionDetail_dropTable__x">
            <div class="Item_itemContainer__x"><svg><use href="#coin"></use></svg></div>
        </div>`;
    expect(await alchemyProfit.extractRequirements()).toEqual([{ itemHrid: '/items/sword', enhancementLevel: 4 }]);
    expect(await alchemyProfit.extractDrops()).toEqual([{ itemHrid: '/items/coin', enhancementLevel: 0 }]);
});

describe('Alchemy current-action subtype resolution', () => {
    beforeEach(() => {
        mocks.actions = [];
    });

    test('uses the front Coinify action instead of a queued Transmute action', () => {
        mocks.actions = [
            { id: 'pirate', ordinal: 0, isDone: false, actionHrid: '/actions/alchemy/coinify' },
            { id: 'moonstone', ordinal: 1, isDone: false, actionHrid: '/actions/alchemy/transmute' },
        ];

        expect(alchemyProfit.getCurrentActionHrid()).toBe('/actions/alchemy/coinify');
    });

    test('uses the front Transmute action instead of a queued Coinify action', () => {
        mocks.actions = [
            { id: 'moonstone', ordinal: 0, isDone: false, actionHrid: '/actions/alchemy/transmute' },
            { id: 'pirate', ordinal: 1, isDone: false, actionHrid: '/actions/alchemy/coinify' },
        ];

        expect(alchemyProfit.getCurrentActionHrid()).toBe('/actions/alchemy/transmute');
    });

    test('does not treat a queued Alchemy action as current while another action is at the front', () => {
        mocks.actions = [
            { id: 'twilight', ordinal: 0, isDone: false, actionHrid: '/actions/combat/twilight_zone' },
            { id: 'moonstone', ordinal: 1, isDone: false, actionHrid: '/actions/alchemy/transmute' },
        ];

        expect(alchemyProfit.getCurrentActionHrid()).toBeNull();
    });
});
