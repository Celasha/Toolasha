// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    gameData: null,
    askPrices: {}, // itemHrid -> {ask, bid}
    ev: {}, // itemHrid -> expectedValue
    pricingMode: 'hybrid', // profitCalc_pricingMode ('hybrid' -> ask side, 'conservative' -> bid side)
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSettingValue: vi.fn((key, fallback) => (key === 'profitCalc_pricingMode' ? mocks.pricingMode : fallback)),
        getSetting: vi.fn(() => undefined),
        isFeatureEnabled: vi.fn(() => true),
        COLOR_TOOLTIP_INFO: '#2563eb',
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: vi.fn(() => mocks.gameData), getItemDetails: vi.fn(() => null) },
}));

vi.mock('../../utils/market-data.js', () => ({
    getItemPrices: vi.fn((itemHrid) => mocks.askPrices[itemHrid] ?? null),
    getItemPrice: vi.fn((itemHrid) => mocks.askPrices[itemHrid]?.ask ?? -1),
    getItemPriceOutlierInfo: vi.fn((itemHrid, opts) => {
        const prices = mocks.askPrices[itemHrid];
        if (!prices) return { value: null, isOutlier: false };
        const value = opts?.mode === 'bid' ? prices.bid : prices.ask;
        return { value: value ?? null, isOutlier: false };
    }),
}));

vi.mock('../market/expected-value-calculator.js', () => ({
    default: {
        calculateExpectedValue: vi.fn((itemHrid) =>
            mocks.ev[itemHrid] != null ? { expectedValue: mocks.ev[itemHrid] } : null
        ),
    },
}));

// Localized (non-English) display names, e.g. translations['/items/griffin_leather'] = '狮鹫皮革'.
const translations = vi.hoisted(() => ({}));

vi.mock('../../utils/game-i18n.js', () => ({
    getItemName: (hrid, fallback) => translations[hrid] ?? fallback,
}));

import { dungeonTokenTooltips } from './dungeon-token-tooltips.js';
import { getCurrencyOpportunityValue } from '../profile/score/special-currency-valuation.js';

function resetMocks() {
    mocks.askPrices = {};
    mocks.ev = {};
    mocks.pricingMode = 'hybrid';
    mocks.gameData = {
        itemDetailMap: {
            '/items/task_crystal': { name: 'Task Crystal', isOpenable: false },
            '/items/large_artisans_crate': { name: "Large Artisan's Crate", isOpenable: true },
            '/items/griffin_leather': { name: 'Griffin Leather', isOpenable: false },
            '/items/manticore_sting': { name: 'Manticore Sting', isOpenable: false },
            '/items/labyrinth_essence': { name: 'Labyrinth Essence', isOpenable: false },
            '/items/pathbreaker_lodestone': { name: 'Pathbreaker Lodestone', isOpenable: false },
        },
        shopItemDetailMap: {
            '/shop_items/griffin_leather': {
                itemHrid: '/items/griffin_leather',
                costs: [{ itemHrid: '/items/chimerical_token', count: 600 }],
            },
            '/shop_items/manticore_sting': {
                itemHrid: '/items/manticore_sting',
                costs: [{ itemHrid: '/items/chimerical_token', count: 1000 }],
            },
        },
        taskShopItemDetailMap: {
            '/task_shop_items/task_crystal': {
                itemHrid: '/items/task_crystal',
                cost: { itemHrid: '/items/task_token', count: 50 },
            },
            '/task_shop_items/large_artisans_crate': {
                itemHrid: '/items/large_artisans_crate',
                cost: { itemHrid: '/items/task_token', count: 30 },
            },
        },
        labyrinthShopItemDetailMap: {
            '/labyrinth_shop_items/labyrinth_essence': {
                itemHrid: '/items/labyrinth_essence',
                cost: { itemHrid: '/items/labyrinth_token', count: 1 },
                outputCount: 10,
            },
            '/labyrinth_shop_items/pathbreaker_lodestone': {
                itemHrid: '/items/pathbreaker_lodestone',
                cost: { itemHrid: '/items/labyrinth_token', count: 1000 },
                outputCount: 1,
            },
        },
    };
}

describe('TLA041E-25: shared special-currency valuation stays consistent with the Token Tooltip formula', () => {
    beforeEach(resetMocks);

    test('dungeon token: tooltip best Gold/Token matches the shared opportunity-value formula', () => {
        mocks.askPrices['/items/griffin_leather'] = { ask: 600, bid: 500 }; // 1 gold/token
        mocks.askPrices['/items/manticore_sting'] = { ask: 3000, bid: 2900 }; // 3 gold/token, best

        const shopItems = dungeonTokenTooltips._getDungeonShopItems('/items/chimerical_token');
        const tooltipBest = shopItems[0].goldPerToken;

        const shared = getCurrencyOpportunityValue('/items/chimerical_token', { opportunityCache: new Map() });

        expect(tooltipBest).toBe(3);
        expect(shared).toEqual({ value: 3, complete: true, isOutlier: false });
    });

    test('task token (openable EV path): tooltip best Gold/Token matches the shared opportunity-value formula', () => {
        mocks.askPrices['/items/task_crystal'] = { ask: 5000, bid: 4900 }; // 100 gold/token
        mocks.ev['/items/large_artisans_crate'] = 6000; // 200 gold/token, best

        const shopItems = dungeonTokenTooltips._getTaskShopItems();
        const tooltipBest = shopItems[0].goldPerToken;

        const shared = getCurrencyOpportunityValue('/items/task_token', { opportunityCache: new Map() });

        expect(tooltipBest).toBe(200);
        expect(shared).toEqual({ value: 200, complete: true, isOutlier: false });
    });

    test('labyrinth token (outputCount-aware): tooltip best Gold/Token matches the shared opportunity-value formula', () => {
        mocks.askPrices['/items/labyrinth_essence'] = { ask: 2, bid: 1 }; // 2 * 10 / 1 = 20 gold/token
        mocks.askPrices['/items/pathbreaker_lodestone'] = { ask: 5000, bid: 4000 }; // 5000 * 1 / 1000 = 5 gold/token

        const shopItems = dungeonTokenTooltips._getLabyrinthShopItems();
        const tooltipBest = shopItems[0].goldPerToken;

        const shared = getCurrencyOpportunityValue('/items/labyrinth_token', { opportunityCache: new Map() });

        expect(tooltipBest).toBe(20);
        expect(shared).toEqual({ value: 20, complete: true, isOutlier: false });
    });
});

describe('_getGuildTokenShopItems', () => {
    beforeEach(resetMocks);

    test('ranks Guild Credit conversions by Gold/Token, valuing each via the cheapest tradeable item route', () => {
        mocks.gameData.itemDetailMap['/items/guild_token'] = {
            name: 'Guild Token',
            guildCreditConversions: [
                { creditItemHrid: '/items/brown_guild_credit', itemCount: 10, creditCount: 1 },
                { creditItemHrid: '/items/silver_guild_credit', itemCount: 1, creditCount: 10 },
            ],
        };
        mocks.gameData.itemDetailMap['/items/brown_guild_credit'] = { name: 'Brown Guild Credit' };
        mocks.gameData.itemDetailMap['/items/silver_guild_credit'] = { name: 'Silver Guild Credit' };
        mocks.gameData.itemDetailMap['/items/expensive'] = {
            name: 'Expensive',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 1, creditCount: 1 }],
        };
        mocks.askPrices['/items/expensive'] = { ask: 2000 };
        mocks.gameData.itemDetailMap['/items/item_x'] = {
            name: 'Item X',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 1, creditCount: 1 }],
        };
        mocks.gameData.itemDetailMap['/items/item_y'] = {
            name: 'Item Y',
            guildCreditConversions: [{ creditItemHrid: '/items/silver_guild_credit', itemCount: 1, creditCount: 1 }],
        };
        mocks.askPrices['/items/item_x'] = { ask: 1000 };
        mocks.askPrices['/items/item_y'] = { ask: 20 };

        const shopItems = dungeonTokenTooltips._getGuildTokenShopItems();

        // Brown: 1000/credit via Item X; 10 tokens/credit -> 100 gold/token
        // Silver: 20/credit via Item Y; 1 token/10 credits -> 200 gold/token, best
        expect(shopItems).toEqual([
            { name: 'Silver Guild Credit', cost: 1, askPrice: 200, goldPerToken: 200, isOutlier: false },
            { name: 'Brown Guild Credit', cost: 10, askPrice: 1000, goldPerToken: 100, isOutlier: false },
        ]);
    });

    test('returns an empty array when no credit conversion resolves a value', () => {
        mocks.gameData.itemDetailMap['/items/guild_token'] = {
            name: 'Guild Token',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 10, creditCount: 1 }],
        };

        expect(dungeonTokenTooltips._getGuildTokenShopItems()).toEqual([]);
    });
});

describe('localized name lookup', () => {
    beforeEach(() => {
        resetMocks();
        for (const key of Object.keys(translations)) {
            delete translations[key];
        }
    });

    test('extractItemHridFromName resolves localized (non-English) display names', () => {
        // zh client: the tooltip renders the game's translated name while the
        // game data only carries the English name.
        translations['/items/griffin_leather'] = '狮鹫皮革';

        expect(dungeonTokenTooltips.extractItemHridFromName('狮鹫皮革')).toBe('/items/griffin_leather');
        // English names keep working alongside the localized ones.
        expect(dungeonTokenTooltips.extractItemHridFromName('Griffin Leather')).toBe('/items/griffin_leather');
    });

    test('exact English matches stay intact when no translation is available', () => {
        expect(dungeonTokenTooltips.extractItemHridFromName('Task Crystal')).toBe('/items/task_crystal');
        const replacement = { ...mocks.gameData.itemDetailMap, '/items/task_crystal': { name: 'Renamed Crystal' } };
        mocks.gameData.itemDetailMap = replacement;
        expect(dungeonTokenTooltips.extractItemHridFromName('Task Crystal')).toBeNull();
        expect(dungeonTokenTooltips.extractItemHridFromName('Renamed Crystal')).toBe('/items/task_crystal');
    });
});

describe('outlier flag propagation on shop item rows', () => {
    beforeEach(resetMocks);

    test('_getDungeonShopItems carries askOutlier through as isOutlier', () => {
        mocks.askPrices['/items/griffin_leather'] = { ask: 600, bid: 500, askOutlier: true };
        mocks.askPrices['/items/manticore_sting'] = { ask: 3000, bid: 2900, askOutlier: false };

        const shopItems = dungeonTokenTooltips._getDungeonShopItems('/items/chimerical_token');

        const griffin = shopItems.find((item) => item.name === 'Griffin Leather');
        const manticore = shopItems.find((item) => item.name === 'Manticore Sting');
        expect(griffin.isOutlier).toBe(true);
        expect(manticore.isOutlier).toBe(false);
    });

    test('_getTaskShopItems only flags isOutlier for the ask-sourced value, never for EV', () => {
        mocks.askPrices['/items/task_crystal'] = { ask: 5000, bid: 4900, askOutlier: true };
        mocks.ev['/items/large_artisans_crate'] = 6000;
        mocks.askPrices['/items/large_artisans_crate'] = { ask: 5500, bid: 5000, askOutlier: true };

        const shopItems = dungeonTokenTooltips._getTaskShopItems();

        const crystal = shopItems.find((item) => item.name === 'Task Crystal');
        const crate = shopItems.find((item) => item.name === "Large Artisan's Crate");
        expect(crystal.isOutlier).toBe(true);
        expect(crystal.valueSource).toBe('ask');
        expect(crate.isOutlier).toBe(false);
        expect(crate.valueSource).toBe('EV');
        mocks.ev['/items/large_artisans_crate'] = 5000;
        expect(dungeonTokenTooltips._getTaskShopItems().find((i) => i.name === "Large Artisan's Crate")).toMatchObject({
            askPrice: 5500,
            valueSource: 'ask',
            isOutlier: true,
        });
    });

    test('_getLabyrinthShopItems carries askOutlier through as isOutlier', () => {
        mocks.askPrices['/items/labyrinth_essence'] = { ask: 2, bid: 1, askOutlier: true };
        mocks.askPrices['/items/pathbreaker_lodestone'] = { ask: 5000, bid: 4000, askOutlier: false };

        const shopItems = dungeonTokenTooltips._getLabyrinthShopItems();

        const essence = shopItems.find((item) => item.name === 'Labyrinth Essence');
        const lodestone = shopItems.find((item) => item.name === 'Pathbreaker Lodestone');
        expect(essence.isOutlier).toBe(true);
        expect(lodestone.isOutlier).toBe(false);
    });
});

describe('_handleGuildCredit', () => {
    beforeEach(() => {
        resetMocks();
        mocks.gameData.itemDetailMap['/items/expensive'] = {
            name: 'Expensive',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 2, creditCount: 1 }],
        };
        mocks.askPrices['/items/expensive'] = { ask: 600, bid: 500 };
        mocks.gameData.itemDetailMap['/items/coal'] = {
            name: 'Coal',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 10, creditCount: 1 }],
        };
        mocks.askPrices['/items/coal'] = { ask: 100, bid: 40 };
    });

    function makeTooltip() {
        const tooltip = document.createElement('div');
        tooltip.innerHTML = '<div class="ItemTooltipText_itemTooltipText__zFq3A"></div>';
        return tooltip;
    }

    test('retries a late-populated token tooltip and injects once', async () => {
        const tooltip = makeTooltip();
        await dungeonTokenTooltips.handleTooltip(tooltip);
        tooltip.firstChild.innerHTML = '<div class="ItemTooltipText_name__2JAHA">Task Token</div>';
        mocks.gameData.itemDetailMap['/items/task_token'] = { name: 'Task Token' };
        mocks.askPrices['/items/task_crystal'] = { ask: 5000 };
        await dungeonTokenTooltips.handleTooltip(tooltip);
        await dungeonTokenTooltips.handleTooltip(tooltip);
        expect(tooltip.querySelectorAll('.dungeon-token-shop-injected')).toHaveLength(1);
    });
    test('injects the cheapest-conversion value and names the winning source item', () => {
        const tooltip = makeTooltip();
        dungeonTokenTooltips._handleGuildCredit(tooltip, '/items/brown_guild_credit', false);
        expect(tooltip.textContent).toContain('Value: 1.0K gold');
        expect(tooltip.textContent).toContain('10 × Coal');
    });

    test('injects nothing when no source item is priced', () => {
        mocks.askPrices['/items/coal'] = { ask: 0, bid: 0 };
        mocks.askPrices['/items/expensive'] = { ask: 0, bid: 0 };
        const tooltip = makeTooltip();
        dungeonTokenTooltips._handleGuildCredit(tooltip, '/items/brown_guild_credit', false);
        expect(tooltip.querySelector('.dungeon-token-shop-injected')).toBeNull();
    });
});

describe('token tooltips follow the profit pricing mode price side', () => {
    beforeEach(() => {
        resetMocks();
        mocks.pricingMode = 'conservative'; // Buy: Ask / Sell: Bid -> bid side
    });

    test('dungeon token rows use the bid price and its outlier flag', () => {
        mocks.askPrices['/items/griffin_leather'] = { ask: 660, bid: 600, askOutlier: false, bidOutlier: true };
        mocks.askPrices['/items/manticore_sting'] = { ask: 3300, bid: 3000 };

        const shopItems = dungeonTokenTooltips._getDungeonShopItems('/items/chimerical_token');

        expect(shopItems[0]).toMatchObject({ name: 'Manticore Sting', askPrice: 3000, goldPerToken: 3 });
        expect(shopItems.find((i) => i.name === 'Griffin Leather').isOutlier).toBe(true);
    });

    test('a dungeon token row with no bid is dropped, as the net worth valuation does', () => {
        mocks.askPrices['/items/griffin_leather'] = { ask: 660, bid: 0 };
        expect(dungeonTokenTooltips._getDungeonShopItems('/items/chimerical_token')).toEqual([]);
    });

    test('task shop market price uses bid; EV still wins when higher', () => {
        mocks.askPrices['/items/task_crystal'] = { ask: 5500, bid: 5000 };
        mocks.ev['/items/large_artisans_crate'] = 6000;
        mocks.askPrices['/items/large_artisans_crate'] = { ask: 7500, bid: 5500, bidOutlier: true };

        const shopItems = dungeonTokenTooltips._getTaskShopItems();

        const crystal = shopItems.find((i) => i.name === 'Task Crystal');
        expect(crystal).toMatchObject({ askPrice: 5000, valueSource: 'bid' });
        expect(shopItems.find((i) => i.name === "Large Artisan's Crate")).toMatchObject({
            askPrice: 6000,
            valueSource: 'EV',
            isOutlier: false,
        });
        mocks.ev['/items/large_artisans_crate'] = 5000;
        expect(dungeonTokenTooltips._getTaskShopItems().find((i) => i.name === "Large Artisan's Crate")).toMatchObject({
            askPrice: 5500,
            valueSource: 'bid',
            isOutlier: true,
        });
    });

    test('labyrinth rows use bid prices times output count', () => {
        mocks.askPrices['/items/labyrinth_essence'] = { ask: 3, bid: 2 };

        const shopItems = dungeonTokenTooltips._getLabyrinthShopItems();

        expect(shopItems[0]).toMatchObject({ name: 'Labyrinth Essence', askPrice: 20, goldPerToken: 20 });
    });

    test('Guild Token rows use the bid-based credit value', () => {
        mocks.gameData.itemDetailMap['/items/guild_token'] = {
            name: 'Guild Token',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 1, creditCount: 10 }],
        };
        mocks.gameData.itemDetailMap['/items/coal'] = {
            name: 'Coal',
            guildCreditConversions: [{ creditItemHrid: '/items/brown_guild_credit', itemCount: 10, creditCount: 1 }],
        };
        mocks.gameData.itemDetailMap['/items/brown_guild_credit'] = { name: 'Brown Guild Credit' };
        mocks.askPrices['/items/coal'] = { ask: 100, bid: 40 };

        const rows = dungeonTokenTooltips._getGuildTokenShopItems();

        expect(rows[0].goldPerToken).toBe(4000); // 400 gold/credit (bid) x 10 credits per token
    });

    test.each([
        ['hybrid', 660],
        ['patientBuy', 600],
    ])('uses the selected %s price side', (mode, expected) => {
        mocks.pricingMode = mode;
        mocks.askPrices['/items/griffin_leather'] = { ask: 660, bid: 600 };

        expect(dungeonTokenTooltips._getDungeonShopItems('/items/chimerical_token')[0].askPrice).toBe(expected);
    });
});

describe('shop table Value column', () => {
    function renderValues(askPrices) {
        const tooltip = document.createElement('div');
        tooltip.innerHTML = '<div class="ItemTooltipText_itemTooltipText__zFq3A"></div>';
        const shopItems = askPrices.map((askPrice, i) => ({
            name: `Item ${i}`,
            cost: 1,
            askPrice,
            goldPerToken: askPrice,
            isOutlier: false,
        }));
        dungeonTokenTooltips._injectShopTable(tooltip, shopItems, 'Title', 'Gold/Token');
        return [...tooltip.querySelectorAll('tr')].slice(1).map((tr) => tr.children[2].textContent);
    }

    test('keeps thousands digits below 1B and switches to millions from 1B', () => {
        expect(renderValues([850, 8_360_000, 999_000_000, 5_140_000_000])).toEqual([
            '850',
            '8,360K',
            '999,000K',
            '5,140M',
        ]);
    });

    test('rounds non-round values to the nearest unit of the chosen suffix', () => {
        expect(renderValues([8_362_450, 12.6])).toEqual(['8,362K', '13']);
    });
});
