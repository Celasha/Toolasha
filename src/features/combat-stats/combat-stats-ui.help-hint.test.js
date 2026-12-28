// @vitest-environment jsdom

import { describe, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: {
        getSettingValue: vi.fn((_key, def) => def),
        onSettingChange: vi.fn(),
    },
}));
vi.mock('../../core/data-manager.js', () => ({ default: { getInitClientData: vi.fn(() => ({})) } }));
vi.mock('../../api/marketplace.js', () => ({ default: { on: vi.fn(), getPrice: vi.fn() } }));
vi.mock('./combat-stats-data-collector.js', () => ({ default: {} }));
vi.mock('../market/expected-value-calculator.js', () => ({ default: { resolveSellSideValue: vi.fn(() => null) } }));

import combatStatsUI, { createHelpHint } from './combat-stats-ui.js';

describe('createHelpHint', () => {
    test('is a small "?" whose hover text is the explanation', () => {
        const hint = createHelpHint('What z means');

        expect(hint.textContent).toBe('?');
        expect(hint.title).toBe('What z means');
        expect(hint.style.cursor).toBe('help');
    });
});

test('expanding costs keeps daily quantities, key pricing and consumable tracking separate', () => {
    const prices = { ask: 12, bid: 12 };
    const item = { count: 2, consumedPerDay: 8, pricePerItem: 6, totalCost: 12 };
    const card = combatStatsUI.createPlayerCard(
        {
            name: 'Alice',
            income: prices,
            dailyIncome: prices,
            dailyProfit: prices,
            dailyMarketTax: { ask: 0, bid: 0 },
            consumableCosts: 12,
            dailyConsumableCosts: 48,
            keyCosts: prices,
            dailyKeyCosts: 48,
            consumableBreakdown: [{ ...item, itemHrid: '/items/tea', itemName: 'Tea', elapsedSeconds: 60 }],
            keyBreakdown: [{ ...item, itemHrid: '/items/sinister_entry_key', itemName: 'Key' }],
            totalExp: 0,
            expPerHour: 0,
            deathCount: 0,
            deathsPerHour: 0,
        },
        '#eee'
    );
    const expand = (label) => {
        const row = [...card.querySelectorAll('span')].find((el) => el.textContent === '▶ ' + label).parentElement;
        row.click();
        return row.nextElementSibling;
    };
    const consumables = expand('Consumable Costs:');
    expect(consumables.textContent).toContain('No consumption yet');
    expect(consumables.children[1].lastElementChild.textContent).toBe('12');
    const keys = expand('Daily Key Costs:');
    expect(keys.textContent).toContain('Pricing:');
    expect(keys.textContent).not.toContain('No consumption yet');
    expect(keys.children[2].lastElementChild.textContent).toBe('48');
});
