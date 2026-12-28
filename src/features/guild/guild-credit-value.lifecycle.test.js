// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';

const { handlers, cleanup, getInventory } = vi.hoisted(() => ({
    handlers: new Map(),
    cleanup: vi.fn(),
    getInventory: vi.fn(() => []),
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass(name, _selector, callback) {
            handlers.set(name, callback);
            return () => handlers.delete(name);
        },
    },
}));
vi.mock('../../core/config.js', () => ({ default: { getSetting: (_key, fallback) => fallback } }));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInventory,
        getInitClientData: () => ({
            itemDetailMap: {
                '/items/red_guild_credit': { name: 'Red Credit' },
                '/items/ore': {
                    name: 'Ore',
                    guildCreditConversions: [
                        { creditItemHrid: '/items/red_guild_credit', itemCount: 1, creditCount: 2 },
                    ],
                },
                '/items/gem': {
                    name: 'Gem',
                    guildCreditConversions: [
                        { creditItemHrid: '/items/red_guild_credit', itemCount: 1, creditCount: 2 },
                    ],
                },
            },
        }),
    },
}));
vi.mock('../../utils/market-data.js', () => ({
    getItemPriceOutlierInfo: (hrid, { mode }) => ({
        value: hrid === '/items/ore' ? (mode === 'ask' ? 12 : 9) : 10,
        isOutlier: false,
    }),
}));
vi.mock('../../utils/marketplace-autofill.js', () => ({
    createAutofillManager: () => ({ initialize: vi.fn(), exitSession: vi.fn(), cleanup }),
}));
vi.mock('../../utils/marketplace-tabs.js', () => ({
    removeShrineMarketTabs: vi.fn(),
    removeMaterialTabsForOwner: vi.fn(),
}));

import guildCreditValue from './guild-credit-value.js';

afterEach(() => {
    guildCreditValue.cleanup();
    document.body.replaceChildren();
    vi.clearAllMocks();
});

test('exchange re-render keeps one active observer and releases native input and autofill on cleanup', async () => {
    guildCreditValue.initialize();
    const modal = document.createElement('div');
    document.body.appendChild(modal);
    modal.innerHTML = `
        <div class="GuildPanel_header">Red Credit</div>
        <div class="ItemSelector_itemContainer"><svg><use href="items_sprite.svg#gem"></use></svg></div>
        <input class="Input_input"><button>Exchange</button>`;
    handlers.get('GuildCreditValue')(modal);
    handlers.get('GuildCreditValue')(modal);
    const selector = modal.querySelector('.ItemSelector_itemContainer');
    getInventory.mockClear();
    selector.setAttribute('data-selected', '1');
    await Promise.resolve();
    expect(getInventory).toHaveBeenCalledOnce();
    expect(modal.querySelectorAll('.mwi-exchange-advisor')).toHaveLength(1);

    const ranking = modal.querySelector('.mwi-guild-credit-value');
    const firstChoice = () => ranking.querySelector('tbody tr td').textContent;
    expect(firstChoice()).toBe('Gem');
    ranking.querySelector('th:last-child').click();
    expect(firstChoice()).toBe('Ore');
    ranking.querySelector('th:nth-last-child(2)').click();
    expect(firstChoice()).toBe('Gem');

    const advisor = modal.querySelector('.mwi-exchange-advisor');
    modal.querySelector('input').dispatchEvent(new Event('input'));
    expect(modal.querySelector('.mwi-exchange-advisor')).not.toBe(advisor);
    expect(modal.querySelectorAll('.mwi-exchange-advisor')).toHaveLength(1);
    guildCreditValue.cleanup();
    expect(cleanup).toHaveBeenCalledOnce();
    modal.appendChild(ranking);
    modal.querySelector('input').dispatchEvent(new Event('input'));
    selector.setAttribute('data-selected', '2');
    await Promise.resolve();
    expect(getInventory).toHaveBeenCalledOnce();
    expect(modal.querySelector('.mwi-exchange-advisor')).toBeNull();
});

test('pending shrine level observer cannot restore costs after cleanup', async () => {
    guildCreditValue.initialize();
    const modal = document.createElement('div');
    document.body.appendChild(modal);
    modal.innerHTML = `
        <div class="GuildPanel_level">1</div>
        <div class="GuildPanel_itemRequirements">
            <div class="Item_itemContainer"><svg><use href="items_sprite.svg#red_guild_credit"></use></svg></div>
            <span class="GuildPanel_inputCount">10</span>
        </div>
        <button>Upgrade</button>`;
    handlers.get('GuildCreditValue-Shrine')(modal);
    const costs = modal.querySelector('.mwi-shrine-cost');
    expect(costs.querySelector('tbody tr:nth-child(2) td').textContent).toContain('Gem');
    costs.querySelector('th:last-child').click();
    expect(costs.querySelector('tbody tr:nth-child(2) td').textContent).toContain('Ore');
    modal.querySelector('.GuildPanel_inputCount').textContent = '11';
    modal.querySelector('button').click();
    modal.querySelector('.GuildPanel_level').textContent = '2';
    await Promise.resolve();
    const updated = modal.querySelector('.mwi-shrine-cost');
    expect(updated).not.toBe(costs);
    expect(updated.querySelector('tbody tr:nth-child(2) td:nth-child(2)').textContent).toBe('6');
    modal.querySelector('button').click();
    guildCreditValue.cleanup();
    modal.querySelector('.GuildPanel_level').textContent = '3';
    await Promise.resolve();
    expect(modal.querySelector('.mwi-shrine-cost')).toBeNull();
});
