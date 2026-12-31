/* @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from 'vitest';

const mockCheckOutlier = vi.hoisted(() => vi.fn());
const mockGetPricesBatch = vi.hoisted(() => vi.fn(() => new Map()));
const mockCalculateDungeonTokenValue = vi.hoisted(() => vi.fn());
const mockGetGuildCreditValue = vi.hoisted(() => vi.fn());
const mockCalculateLabyrinthItemValue = vi.hoisted(() => vi.fn());
const mockCalculateExpectedValue = vi.hoisted(() => vi.fn());

vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => false), getSettingValue: vi.fn(), isFeatureEnabled: vi.fn(() => false) },
}));
vi.mock('../../api/marketplace.js', () => ({ default: { getPricesBatch: mockGetPricesBatch, getPrice: vi.fn() } }));
vi.mock('../../api/market-values.js', () => ({ default: { checkOutlier: mockCheckOutlier } }));
vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: vi.fn(() => ({})), getInventory: vi.fn(() => []) },
}));
vi.mock('../enhancement/tooltip-enhancement.js', () => ({ calculateEnhancementPath: vi.fn() }));
vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: vi.fn(() => ({})) }));
vi.mock('../networth/networth-cache.js', () => ({ default: {} }));
vi.mock('../market/expected-value-calculator.js', () => ({
    default: { isInitialized: true, getDropPrice: vi.fn(), calculateExpectedValue: mockCalculateExpectedValue },
}));
vi.mock('../../utils/dungeon-key-cost.js', () => ({
    getKeyPriceInfo: vi.fn((hrid) => ({ price: hrid.endsWith('_entry_key') ? 50 : 30, isOutlier: false })),
}));
vi.mock('../../utils/market-data.js', () => ({ getItemPrice: vi.fn() }));
vi.mock('../../utils/dom-observer-helpers.js', () => ({ createMutationWatcher: vi.fn() }));
vi.mock('../../utils/token-valuation.js', () => ({
    calculateDungeonTokenValue: mockCalculateDungeonTokenValue,
    calculateLabyrinthItemValue: mockCalculateLabyrinthItemValue,
    LABYRINTH_VALUED_HRIDS: new Set(['/items/labyrinth_token', '/items/seal_of_damage']),
    DUNGEON_TOKEN_HRIDS: new Set([
        '/items/chimerical_token',
        '/items/sinister_token',
        '/items/enchanted_token',
        '/items/pirate_token',
    ]),
}));

vi.mock('../../utils/guild-credit-conversion.js', () => ({
    GUILD_CREDIT_HRIDS: new Set(['/items/brown_guild_credit']),
    getGuildCreditValue: mockGetGuildCreditValue,
}));

const { default: inventoryBadgeManager } = await import('./inventory-badge-manager.js');

function buildItemContainer({ ariaLabel, href, count }) {
    const container = document.createElement('div');
    container.innerHTML = `<svg aria-label="${ariaLabel}">${href ? `<use href="${href}"></use>` : ''}</svg>`;
    if (count !== undefined) {
        const countElem = document.createElement('div');
        countElem.className = 'Item_count';
        countElem.textContent = String(count);
        container.appendChild(countElem);
    }
    return container;
}

describe('InventoryBadgeManager.getItemHridFromContainer', () => {
    test('resolves the HRID from the sprite href, ignoring the translated aria-label', () => {
        // Regression coverage for a locale bug: a French client renders aria-label="Bûche de
        // Séquoia" for the same item whose sprite href is always the stable, untranslated HRID.
        // The old implementation matched on aria-label text against an English name map and
        // failed for every item on any non-English locale.
        const container = buildItemContainer({ ariaLabel: 'Bûche de Séquoia', href: '#redwood_log' });

        expect(inventoryBadgeManager.getItemHridFromContainer(container)).toBe('/items/redwood_log');
    });

    test('resolves correctly regardless of the aria-label language', () => {
        const container = buildItemContainer({ ariaLabel: 'Redwood Log', href: '#redwood_log' });

        expect(inventoryBadgeManager.getItemHridFromContainer(container)).toBe('/items/redwood_log');
    });

    test('returns null when the container has no <use> sprite element', () => {
        const container = buildItemContainer({ ariaLabel: 'Redwood Log', href: null });

        expect(inventoryBadgeManager.getItemHridFromContainer(container)).toBeNull();
    });

    test('returns null when the href has no fragment to extract', () => {
        const container = document.createElement('div');
        container.innerHTML = '<svg><use href="sprite.svg"></use></svg>';

        expect(inventoryBadgeManager.getItemHridFromContainer(container)).toBeNull();
    });
});

describe('InventoryBadgeManager.calculateItemPrices - outlier guard', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
    });

    test('clears stale market warnings when the tile is reused for a trainee charm', async () => {
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({
            itemDetailMap: {
                '/items/trainee_charm': { equipmentDetail: { type: '/equipment_types/charm' }, sellPrice: 40 },
            },
        });
        const tile = buildItemContainer({ ariaLabel: 'Trainee Charm', href: '#trainee_charm', count: 2 });
        tile.dataset.priceOutlier = '1';
        await inventoryBadgeManager.calculateItemPrices([tile], [], new Map());
        expect(tile.dataset.priceOutlier).toBe('0');
        expect(tile.dataset.askValue).toBe('80');
    });

    test('flags dataset.priceOutlier and uses the corrected price when the batch guard substitutes it', async () => {
        mockGetPricesBatch.mockReturnValue(new Map([['/items/redwood_log:0', { ask: 1_000_000, bid: 900 }]]));
        mockCheckOutlier.mockImplementation((itemHrid, _level, rawValue) => {
            if (itemHrid === '/items/redwood_log' && rawValue === 1_000_000) {
                return { value: 1000, isOutlier: true };
            }
            return { value: rawValue, isOutlier: false };
        });

        const itemElem = buildItemContainer({ ariaLabel: 'Redwood Log', href: '#redwood_log', count: 5 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.priceOutlier).toBe('1');
        expect(itemElem.dataset.askPrice).toBe('1000');
    });

    test('does not flag dataset.priceOutlier when nothing was substituted', async () => {
        mockGetPricesBatch.mockReturnValue(new Map([['/items/redwood_log:0', { ask: 1000, bid: 900 }]]));
        mockCheckOutlier.mockImplementation((_itemHrid, _level, rawValue) => ({ value: rawValue, isOutlier: false }));

        const itemElem = buildItemContainer({ ariaLabel: 'Redwood Log', href: '#redwood_log', count: 5 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.priceOutlier).toBe('0');
    });
});

describe('InventoryBadgeManager.calculateItemPrices - dungeon chests', () => {
    test.each([
        ['constellation_chest', 'the entry key and the chest key', '350'],
        ['constellation_refinement_chest', 'only the chest key', '600'],
    ])('%s is valued after %s', async (slug, _keys, stackValue) => {
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: { [`/items/${slug}`]: { isOpenable: true } } });
        mockCalculateExpectedValue.mockReturnValue({ expectedValue: 150 });
        const tile = buildItemContainer({ ariaLabel: slug, href: `#${slug}`, count: 5 });
        await inventoryBadgeManager.calculateItemPrices([tile], [], new Map());
        expect(tile.dataset.askValue).toBe(stackValue);
        expect(tile.dataset.bidValue).toBe(stackValue);
    });
});

describe('InventoryBadgeManager.calculateItemPrices - dungeon tokens', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
    });

    test('values a dungeon token via its best shop gold-per-token rate, times the stack count', async () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 2800, isOutlier: false });

        const itemElem = buildItemContainer({ ariaLabel: 'Pirate Token', href: '#pirate_token', count: 42 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(mockCalculateDungeonTokenValue).toHaveBeenCalledWith(
            '/items/pirate_token',
            'profitCalc_pricingMode',
            null
        );
        expect(itemElem.dataset.askPrice).toBe('2800');
        expect(itemElem.dataset.bidPrice).toBe('2800');
        expect(itemElem.dataset.askValue).toBe(String(2800 * 42));
        expect(itemElem.dataset.bidValue).toBe(String(2800 * 42));
        expect(itemElem.dataset.priceOutlier).toBe('0');
    });

    test('flags priceOutlier when the winning shop item price was outlier-substituted', async () => {
        mockCalculateDungeonTokenValue.mockReturnValue({ value: 1500, isOutlier: true });

        const itemElem = buildItemContainer({ ariaLabel: 'Sinister Token', href: '#sinister_token', count: 42 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.priceOutlier).toBe('1');
    });

    test('leaves a dungeon token at 0 (no badge) when no shop item has a usable price', async () => {
        mockCalculateDungeonTokenValue.mockReturnValue(null);

        const itemElem = buildItemContainer({ ariaLabel: 'Enchanted Token', href: '#enchanted_token', count: 42 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.askValue).toBe('0');
        expect(itemElem.dataset.bidValue).toBe('0');
        expect(itemElem.dataset.priceOutlier).toBe('0');
    });

    test('still zeroes a non-convertible currency (task token) without calling the dungeon valuator', async () => {
        const itemElem = buildItemContainer({ ariaLabel: 'Task Token', href: '#task_token', count: 42 });

        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(mockCalculateDungeonTokenValue).not.toHaveBeenCalled();
        expect(itemElem.dataset.askValue).toBe('0');
        expect(itemElem.dataset.bidValue).toBe('0');
    });
});

describe('InventoryBadgeManager.calculateItemPrices - guild credits', () => {
    function buildCreditElem() {
        const itemElem = buildItemContainer({
            ariaLabel: 'Brown Guild Credit',
            href: '#brown_guild_credit',
            count: 42,
        });
        return itemElem;
    }

    beforeEach(async () => {
        vi.clearAllMocks();
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
        const { default: config } = await import('../../core/config.js');
        config.getSetting.mockReturnValue(undefined);
        mockGetGuildCreditValue.mockImplementation((hrid, map, side) =>
            side === 'buy' ? { value: 400, isOutlier: false } : { value: 1000, isOutlier: false }
        );
    });

    test('values a credit stack ask-based for the ask total and bid-based for the bid total', async () => {
        const itemElem = buildCreditElem();
        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.askValue).toBe(String(1000 * 42));
        expect(itemElem.dataset.bidValue).toBe(String(400 * 42));
        expect(itemElem.dataset.priceOutlier).toBe('0');
    });

    test('leaves credits at 0 when the shared setting is off', async () => {
        const { default: config } = await import('../../core/config.js');
        config.getSetting.mockImplementation((key) => (key === 'networth_includeGuildCredits' ? false : undefined));
        const itemElem = buildCreditElem();
        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(mockGetGuildCreditValue).not.toHaveBeenCalled();
        expect(itemElem.dataset.askValue).toBe('0');
        expect(itemElem.dataset.bidValue).toBe('0');
        expect(itemElem.dataset.priceOutlier).not.toBe('1');
    });
});

describe('InventoryBadgeManager.calculateItemPrices - Labyrinth tokens and scrolls', () => {
    function buildScrollElem() {
        const itemElem = buildItemContainer({ ariaLabel: 'Scroll Of Damage', href: '#seal_of_damage', count: 6 });
        return itemElem;
    }

    beforeEach(async () => {
        vi.clearAllMocks();
        const { default: dataManager } = await import('../../core/data-manager.js');
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
        const { default: config } = await import('../../core/config.js');
        config.getSetting.mockReturnValue(undefined);
        mockCalculateLabyrinthItemValue.mockReturnValue({ value: 600, isOutlier: false });
    });

    test('values a scroll stack from the Labyrinth shop valuation', async () => {
        const itemElem = buildScrollElem();
        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(itemElem.dataset.askValue).toBe(String(600 * 6));
        expect(itemElem.dataset.bidValue).toBe(String(600 * 6));
    });

    test('leaves scrolls at the old unvalued behavior when the setting is off', async () => {
        const { default: config } = await import('../../core/config.js');
        config.getSetting.mockImplementation((key) => (key === 'networth_includeLabyrinthValues' ? false : undefined));
        const itemElem = buildScrollElem();
        await inventoryBadgeManager.calculateItemPrices([itemElem], [], new Map());

        expect(mockCalculateLabyrinthItemValue).not.toHaveBeenCalled();
        expect(itemElem.dataset.askValue).toBe('0');
    });
});

describe('InventoryBadgeManager full refresh', () => {
    test('batches wrappers and avoids redundant badge queries and dataset writes on an inventory update', async () => {
        const { default: dataManager } = await import('../../core/data-manager.js');
        vi.clearAllMocks();
        dataManager.getInitClientData.mockReturnValue({ itemDetailMap: {} });
        const item = { itemHrid: '/items/redwood_log', count: 5, itemLocationHrid: '/item_locations/inventory' };
        dataManager.getInventory.mockReturnValue([item]);
        mockGetPricesBatch.mockImplementation(() => new Map([['/items/redwood_log:0', { ask: 100, bid: 90 }]]));
        mockCheckOutlier.mockImplementation((_hrid, _level, value) => ({ value, isOutlier: false }));
        const inventory = document.createElement('div');
        const tile = `<div class="Item_itemContainer"><svg><use href="#redwood_log"></use></svg>
            <div class="Item_count">5</div></div>`;
        inventory.innerHTML = `<div>${tile.repeat(20)}</div>`.repeat(8);
        document.body.append(inventory);
        const manager = new inventoryBadgeManager.constructor();
        manager.currentInventoryElem = inventory;
        const checkBadge = vi.spyOn(manager, 'itemHasBadges');
        const render = vi.fn();
        manager.registerProvider('test', render);

        const refresh = async () => {
            manager.lastRenderTime = 0;
            manager.lastCalculationTime = 0;
            manager.invalidateCache();
            await manager.renderAllBadges();
        };
        await refresh();
        const first = inventory.querySelector('.Item_itemContainer');
        expect(first.dataset.askValue).toBe('500');
        vi.clearAllMocks();
        const records = [];
        const observer = new MutationObserver((batch) => records.push(...batch));
        observer.observe(inventory, { attributes: true, subtree: true });
        first.querySelector('.Item_count').textContent = '6';
        await refresh();
        observer.disconnect();
        expect(mockGetPricesBatch).toHaveBeenCalledTimes(1);
        expect(checkBadge).not.toHaveBeenCalled();
        expect(render).toHaveBeenCalledTimes(160);
        expect(first.dataset.askValue).toBe('600');
        expect(first.dataset.bidValue).toBe('540');
        expect(records.map((record) => record.attributeName).sort()).toEqual(['data-ask-value', 'data-bid-value']);
        inventory.remove();
        vi.clearAllMocks();
        await refresh();
        expect(mockGetPricesBatch).not.toHaveBeenCalled();
        expect(render).not.toHaveBeenCalled();
    });

    test('a remounted inventory is priced and rendered even when the previous pass is in flight', async () => {
        const manager = new inventoryBadgeManager.constructor();
        const inventory = document.createElement('div');
        inventory.innerHTML = '<div><div class="Item_itemContainer"></div></div>';
        const replacement = inventory.cloneNode(true);
        document.body.append(inventory);
        manager.currentInventoryElem = inventory;
        const render = vi.fn();
        manager.registerProvider('test', render);
        const prices = vi.spyOn(manager, 'calculateItemPrices').mockResolvedValue();
        const pending = manager.renderAllBadges();
        inventory.replaceWith(replacement);
        manager.currentInventoryElem = replacement;
        await pending;
        expect(prices).toHaveBeenCalledTimes(2);
        expect(render).toHaveBeenCalledExactlyOnceWith(replacement.querySelector('.Item_itemContainer'));
        replacement.remove();
    });
});

test('badge fallback uses the first secondary output, fresh asks and material-only Artisan reduction', async () => {
    const { default: dataManager } = await import('../../core/data-manager.js');
    const { getItemPrice } = await import('../../utils/market-data.js');
    const itemHrid = '/items/secondary';
    const actionDetailMap = {
        first: {
            outputItems: [{ itemHrid: '/items/other' }, { itemHrid, count: 2 }],
            inputItems: [{ itemHrid: '/items/input', count: 3 }],
            upgradeItemHrid: '/items/upgrade',
        },
        second: { outputItems: [{ itemHrid, count: 1 }] },
    };
    dataManager.getInitClientData.mockReturnValue({ actionDetailMap });
    const quotes = { '/items/input': 10, '/items/upgrade': 100 };
    getItemPrice.mockImplementation((hrid, { mode }) => (mode === 'ask' ? quotes[hrid] : 0));
    expect(inventoryBadgeManager.calculateCraftingCost(itemHrid)).toBe((27 + 100) / 2);
    quotes['/items/input'] = 20;
    quotes['/items/upgrade'] = 200;
    expect(inventoryBadgeManager.calculateCraftingCost(itemHrid)).toBe((54 + 200) / 2);
    expect(inventoryBadgeManager.calculateCraftingCost('/items/unknown')).toBe(0);
});
