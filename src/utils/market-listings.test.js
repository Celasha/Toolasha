/**
 * Tests for market listing merge utilities
 */

import { describe, test, expect } from 'vitest';
import { mergeMarketListings } from './market-listings.js';

describe('mergeMarketListings', () => {
    test('replaces existing listings by id', () => {
        const current = [
            { id: 1, price: 100, status: '/market_listing_status/active' },
            { id: 2, price: 200, status: '/market_listing_status/active' },
        ];
        const updates = [{ id: 2, price: 250, status: '/market_listing_status/active' }];

        const result = mergeMarketListings(current, updates);

        expect(result).toEqual([
            { id: 1, price: 100, status: '/market_listing_status/active' },
            { id: 2, price: 250, status: '/market_listing_status/active' },
        ]);
        expect(current).toEqual([
            { id: 1, price: 100, status: '/market_listing_status/active' },
            { id: 2, price: 200, status: '/market_listing_status/active' },
        ]);
    });

    test('adds new listings when id is missing', () => {
        const current = [{ id: 1, price: 100, status: '/market_listing_status/active' }];
        const updates = [{ id: 3, price: 300, status: '/market_listing_status/active' }];

        const result = mergeMarketListings(current, updates);

        expect(result).toEqual([
            { id: 1, price: 100, status: '/market_listing_status/active' },
            { id: 3, price: 300, status: '/market_listing_status/active' },
        ]);
    });

    test('ignores updates without ids', () => {
        const current = [{ id: 1, price: 100, status: '/market_listing_status/active' }];
        const updates = [{ price: 250 }, null];

        const result = mergeMarketListings(current, updates);

        expect(result).toEqual([{ id: 1, price: 100, status: '/market_listing_status/active' }]);
    });

    test('handles non-array inputs', () => {
        const result = mergeMarketListings(null, undefined);

        expect(result).toEqual([]);
    });

    test('removes cancelled listings', () => {
        const current = [
            { id: 1, price: 100, status: '/market_listing_status/active' },
            { id: 2, price: 200, status: '/market_listing_status/active' },
        ];
        const updates = [{ id: 2, price: 200, status: '/market_listing_status/cancelled' }];

        const result = mergeMarketListings(current, updates);

        expect(result).toEqual([{ id: 1, price: 100, status: '/market_listing_status/active' }]);
    });

    test('removes expired listings', () => {
        const current = [{ id: 1, price: 100, status: '/market_listing_status/active' }];
        const updates = [{ id: 1, price: 100, status: '/market_listing_status/expired' }];

        const result = mergeMarketListings(current, updates);

        expect(result).toEqual([]);
    });

    test.each([
        [0, 0, false],
        [5, 0, true],
        [0, 50000, true],
    ])(
        'filled listing with %d items and %d coins unclaimed is retained: %s',
        (unclaimedItemCount, unclaimedCoinCount, keep) => {
            const current = [{ id: 1, price: 100, status: '/market_listing_status/active' }];
            const update = {
                id: 1,
                price: 100,
                status: '/market_listing_status/filled',
                unclaimedItemCount,
                unclaimedCoinCount,
            };
            const expected = keep ? [{ ...update }] : [];
            expect(mergeMarketListings(current, [update])).toEqual(expected);
        }
    );
});
