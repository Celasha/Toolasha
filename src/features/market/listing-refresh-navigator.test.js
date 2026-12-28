/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => true) },
}));

vi.mock('../../utils/marketplace-tabs.js', () => ({
    navigateToMarketplace: vi.fn(() => true),
}));

const { default: listingNextNavigator } = await import('./listing-next-navigator.js');
const { default: listingRefreshNavigator } = await import('./listing-refresh-navigator.js');
const { navigateToMarketplace } = await import('../../utils/marketplace-tabs.js');
const { default: domObserver } = await import('../../core/dom-observer.js');

const COUNT_CONTAINER_HTML =
    '<div class="MarketplacePanel_listingCount_abc"><button type="button">Upgrade Capacity</button></div>';

function tableHtml(rows) {
    const trs = rows
        .map(
            (r) =>
                `<tr data-item-hrid="${r.itemHrid}" data-enhancement-level="${r.enhancementLevel ?? 0}" data-listing-id="${r.listingId}"></tr>`
        )
        .join('');
    return `<table class="MarketplacePanel_myListingsTable_xyz"><tbody>${trs}</tbody></table>`;
}

beforeEach(() => {
    document.body.innerHTML =
        COUNT_CONTAINER_HTML +
        tableHtml([
            { itemHrid: '/items/a', listingId: 'L1' },
            { itemHrid: '/items/b', listingId: 'L2' },
            { itemHrid: '/items/c', listingId: 'L3' },
        ]);
    vi.clearAllMocks();
});

afterEach(() => {
    listingRefreshNavigator.cleanup();
    listingNextNavigator.cleanup();
    vi.restoreAllMocks();
});

describe('listingRefreshNavigator._watch() self-mutation safety', () => {
    test('repeated ensureButton passes (via _watch) perform no additional childList mutation once the button exists', () => {
        const observer = new MutationObserver(() => {});
        observer.observe(document.body, { childList: true, subtree: true });

        listingRefreshNavigator._watch();
        expect(observer.takeRecords()).toHaveLength(1);

        listingRefreshNavigator._watch();
        expect(observer.takeRecords().length).toBe(0);

        listingRefreshNavigator._watch();
        expect(observer.takeRecords().length).toBe(0);

        observer.disconnect();
    });
});

describe('listingRefreshNavigator session lifecycle', () => {
    test('Refresh starts a session and navigates to the first listing', () => {
        listingRefreshNavigator._watch();
        listingRefreshNavigator.refreshBtn.click();
        expect(navigateToMarketplace).toHaveBeenCalledTimes(1);
        expect(navigateToMarketplace).toHaveBeenCalledWith('/items/a', 0);
        const progress = listingRefreshNavigator.getSessionProgress();
        expect(progress).toEqual({
            current: { itemHrid: '/items/a', enhancementLevel: 0, listingId: 'L1' },
            index: 0,
            total: 3,
            isLast: false,
        });
    });

    test('advanceSession moves exactly one listing forward and navigates', () => {
        listingRefreshNavigator._startSession();
        navigateToMarketplace.mockClear();

        const advanced = listingRefreshNavigator.advanceSession();

        expect(advanced).toBe(true);
        expect(navigateToMarketplace).toHaveBeenCalledTimes(1);
        expect(navigateToMarketplace).toHaveBeenCalledWith('/items/b', 0);
        expect(listingRefreshNavigator.getSessionProgress().index).toBe(1);
    });

    test('advanceSession is false and does not navigate once already on the last listing', () => {
        listingRefreshNavigator._startSession();
        listingRefreshNavigator.advanceSession();
        listingRefreshNavigator.advanceSession();
        navigateToMarketplace.mockClear();

        const advanced = listingRefreshNavigator.advanceSession();

        expect(advanced).toBe(false);
        expect(navigateToMarketplace).not.toHaveBeenCalled();
        expect(listingRefreshNavigator.getSessionProgress().isLast).toBe(true);
    });

    test('endSession clears the session', () => {
        listingRefreshNavigator._startSession();
        listingRefreshNavigator.endSession();

        expect(listingRefreshNavigator.getSessionProgress()).toBeNull();
    });

    test('getSessionProgress is null when no session has been started', () => {
        expect(listingRefreshNavigator.getSessionProgress()).toBeNull();
    });
});

describe('listingRefreshNavigator lifecycle', () => {
    test('initialize -> cleanup -> initialize does not accumulate Refresh buttons', () => {
        listingRefreshNavigator.initialize();
        expect(document.querySelectorAll('.MarketplacePanel_listingCount_abc button').length).toBe(2);

        listingRefreshNavigator.cleanup();
        expect(document.querySelectorAll('.MarketplacePanel_listingCount_abc button').length).toBe(1);

        listingRefreshNavigator.initialize();
        expect(document.querySelectorAll('.MarketplacePanel_listingCount_abc button').length).toBe(2);

        listingRefreshNavigator.cleanup();
    });

    test('initialize() is a no-op when already initialized (no duplicate watcher)', () => {
        listingRefreshNavigator.initialize();
        const watcherAfterFirst = listingRefreshNavigator.watcher;

        listingRefreshNavigator.initialize();
        expect(listingRefreshNavigator.watcher).toBe(watcherAfterFirst);

        listingRefreshNavigator.cleanup();
    });

    test('cleanup clears any active session', () => {
        listingRefreshNavigator.initialize();
        listingRefreshNavigator._startSession();
        listingRefreshNavigator.cleanup();

        expect(listingRefreshNavigator.getSessionProgress()).toBeNull();
    });
});

describe('listingRefreshNavigator shared-observer watcher', () => {
    afterEach(() => {
        domObserver.stop();
    });

    test('registers with the shared observer and only wakes for the listing count area', () => {
        const register = vi.spyOn(domObserver, 'register');

        listingRefreshNavigator.initialize();

        expect(register).toHaveBeenCalledTimes(1);
        const { filter } = register.mock.calls[0][2];
        const countArea = document.createElement('div');
        countArea.innerHTML = COUNT_CONTAINER_HTML;
        const unrelated = document.createElement('div');
        unrelated.innerHTML = '<span class="Item_item__a">x</span>';
        expect(filter(countArea)).toBe(true);
        expect(filter(unrelated)).toBe(false);
    });

    test('puts the button back when the game re-renders the listing count area', async () => {
        domObserver.start();
        listingRefreshNavigator.initialize();
        expect(document.querySelectorAll('.MarketplacePanel_listingCount_abc button')).toHaveLength(2);

        document.body.innerHTML = COUNT_CONTAINER_HTML;
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(document.querySelectorAll('.MarketplacePanel_listingCount_abc button')).toHaveLength(2);
    });
});

test('Next observes only a mounted order book and resumes an unfinished session', async () => {
    const update = vi.spyOn(listingNextNavigator, '_update');
    const market = document.createElement('div');
    market.className = 'MarketplacePanel_marketplacePanel';
    market.innerHTML = '<div class="MarketplacePanel_marketNavButtonContainer_abc"><button>Refresh</button></div>';
    const refresh = market.querySelector('button');
    vi.spyOn(listingNextNavigator, '_getCurrentItem').mockReturnValue({ itemHrid: '/items/a', enhancementLevel: 0 });
    domObserver.start();
    try {
        listingNextNavigator.initialize();
        expect(listingNextNavigator.watcher).toBeNull();
        document.body.append(document.createElement('div'));
        await Promise.resolve();
        expect(update).not.toHaveBeenCalled();

        listingRefreshNavigator._startSession();
        expect(listingNextNavigator.watcher).toBeNull();
        document.body.append(market);
        await Promise.resolve();
        await Promise.resolve();
        expect(listingNextNavigator.watcher).toBeTypeOf('function');
        expect(refresh.style.display).toBe('none');
        update.mockClear();
        document.body.append(document.createElement('div'));
        await Promise.resolve();
        expect(update).not.toHaveBeenCalled();
        market.append(document.createElement('div'));
        await Promise.resolve();
        expect(update).toHaveBeenCalledTimes(1);

        market.remove();
        await Promise.resolve();
        expect(refresh.style.display).toBe('');
        expect(listingNextNavigator.watcher).toBeNull();
        expect(listingRefreshNavigator.getSessionProgress().index).toBe(0);
        document.body.append(market);
        await Promise.resolve();
        expect(listingNextNavigator.watcher).toBeTypeOf('function');
        expect(refresh.style.display).toBe('none');
        listingRefreshNavigator.endSession();
        expect(listingNextNavigator.watcher).toBeNull();
        listingRefreshNavigator._startSession();
        listingRefreshNavigator.cleanup();
        expect(listingNextNavigator.watcher).toBeNull();
        listingNextNavigator.cleanup();
        listingRefreshNavigator._startSession();
        expect(listingNextNavigator.watcher).toBeNull();
    } finally {
        domObserver.stop();
    }
});
