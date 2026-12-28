// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../core/data-manager.js', () => ({
    default: { getMarketListings: vi.fn(() => []), on: vi.fn(), off: vi.fn() },
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { register: vi.fn() } }));
vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => false), getSettingValue: vi.fn((key, fallback) => fallback) },
}));
vi.mock('../../core/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../api/marketplace.js', () => ({
    default: { getPricesBatch: vi.fn(() => new Map()), on: vi.fn(), off: vi.fn() },
}));
vi.mock('./estimated-listing-age.js', () => ({
    default: {
        orderBooksCache: {},
        getStalenessTooltip: vi.fn(() => ''),
        getStalenessColor: vi.fn(() => '#fff'),
        estimateTimestamp: vi.fn(() => 0),
    },
}));

import listingPriceDisplay from './listing-price-display.js';
import estimatedListingAge from './estimated-listing-age.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';

describe('ListingPriceDisplay - outlier guard propagation (Top Order Price)', () => {
    beforeEach(() => {
        estimatedListingAge.orderBooksCache = {};
    });

    test('_getTopOrderPrice flags the price-cache fallback when the key was substituted', () => {
        const priceCache = new Map([['/items/ore:0', { ask: 500, bid: 400 }]]);
        const outlierKeys = new Set(['/items/ore:0']);

        const result = listingPriceDisplay._getTopOrderPrice('/items/ore', 0, true, priceCache, new Set(), outlierKeys);

        expect(result).toEqual({ price: 500, isOutlier: true });
    });

    test('_getTopOrderPrice does not flag the price-cache fallback when the key is clean', () => {
        const priceCache = new Map([['/items/ore:0', { ask: 500, bid: 400 }]]);

        const result = listingPriceDisplay._getTopOrderPrice('/items/ore', 0, true, priceCache, new Set(), new Set());

        expect(result).toEqual({ price: 500, isOutlier: false });
    });

    test('_getTopOrderPrice ignores outlierKeys when a live order book price is available', () => {
        estimatedListingAge.orderBooksCache['/items/ore'] = {
            orderBooks: { 0: { asks: [{ listingId: 1, price: 999 }], bids: [] } },
        };
        const outlierKeys = new Set(['/items/ore:0']);

        const result = listingPriceDisplay._getTopOrderPrice('/items/ore', 0, true, new Map(), new Set(), outlierKeys);

        expect(result).toEqual({ price: 999, isOutlier: false });
    });

    test('createTopOrderPriceCell appends the warning icon when the fallback price was substituted', () => {
        const priceCache = new Map([['/items/ore:0', { ask: 500, bid: 400 }]]);
        const outlierKeys = new Set(['/items/ore:0']);

        const cell = listingPriceDisplay.createTopOrderPriceCell(
            '/items/ore',
            0,
            true,
            450,
            priceCache,
            new Set(),
            outlierKeys
        );

        expect(cell.textContent).toContain('⚠');
    });

    test('createTopOrderPriceCell does not append the warning icon when a live order book price is used', () => {
        estimatedListingAge.orderBooksCache['/items/ore'] = {
            orderBooks: { 0: { asks: [{ listingId: 1, price: 999 }], bids: [] } },
        };
        const outlierKeys = new Set(['/items/ore:0']);

        const cell = listingPriceDisplay.createTopOrderPriceCell(
            '/items/ore',
            0,
            true,
            450,
            new Map(),
            new Set(),
            outlierKeys
        );

        expect(cell.textContent).not.toContain('⚠');
    });

    test('the injected price columns follow the game Price column format, or the Number format mode setting', () => {
        const priceCache = new Map([['/items/ore:0', { ask: 80100, bid: 80100 }]]);
        const build = () =>
            listingPriceDisplay.createTopOrderPriceCell('/items/ore', 0, true, 450, priceCache, new Set(), new Set());

        expect(build().textContent).toContain('80100');

        config.getSettingValue.mockImplementation((key, fallback) =>
            key === 'market_listingPriceFormat' ? 'setting' : fallback
        );
        expect(build().textContent).toContain('80.10K');
        config.getSettingValue.mockImplementation((key, fallback) => fallback);
    });
});

describe('ListingPriceDisplay - redraw after an order book visit', () => {
    afterEach(() => {
        listingPriceDisplay.disable();
        vi.restoreAllMocks();
        vi.useRealTimers();
        document.body.replaceChildren();
    });

    test('redraws the mounted My Listings table even with Top Order Age off', () => {
        vi.useFakeTimers();
        document.body.innerHTML = '<table class="MarketplacePanel_myListingsTable__x mwi-listing-prices-set"></table>';
        const updateTable = vi.spyOn(listingPriceDisplay, 'updateTable').mockImplementation((table) => {
            expect(table.classList.contains('mwi-listing-prices-set')).toBe(false);
        });

        listingPriceDisplay.setupWebSocketListeners();
        const [, handler] = dataManager.on.mock.calls.find(([event]) => event === 'market_item_order_books_updated');
        handler({ marketItemOrderBooks: { itemHrid: '/items/ore', orderBooks: [] } });
        vi.runAllTimers();

        expect(updateTable).toHaveBeenCalledWith(document.querySelector('table'));
    });
});
