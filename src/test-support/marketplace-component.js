import { vi } from 'vitest';

/** Create a fresh marketplace component for one React fiber. */
export function makeMarketplaceComponent(overrides = {}) {
    return {
        state: {
            marketTabKey: 'MarketListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            enhancementLevelInput: 0,
            isSell: false,
            showPostListing: true,
            isPostNewListing: false,
            isInstantOrder: true,
            quantityInput: 1,
            priceInput: 10,
            ...overrides,
        },
        setState: vi.fn(),
        handleQuantityInputChanged: vi.fn(),
    };
}
