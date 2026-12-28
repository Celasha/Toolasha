// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
    mockConfig,
    mockDataManager,
    mockOnClass,
    mockCreateMaterialTab,
    mockGetVisibleMarketplaceTabContainer,
    mockNavigateToMarketplace,
    mockClickMarketplaceNavigationButton,
    mockSetupMarketplaceCleanupObserver,
    race,
} = vi.hoisted(() => ({
    mockConfig: {
        getSetting: vi.fn(() => true),
        onSettingChange: vi.fn(),
    },
    mockDataManager: {
        getInventory: vi.fn(),
        getInitClientData: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
    },
    mockOnClass: vi.fn(),
    mockCreateMaterialTab: vi.fn(),
    mockGetVisibleMarketplaceTabContainer: vi.fn(),
    mockNavigateToMarketplace: vi.fn(() => true),
    mockClickMarketplaceNavigationButton: vi.fn(() => true),
    mockSetupMarketplaceCleanupObserver: vi.fn(() => vi.fn()),
    // TLA-033: tracks cleanup-observer arm timing relative to navigateToMarketplace calls.
    race: { callOrder: [], capturedOnTabsGone: null },
}));

vi.mock('../../core/config.js', () => ({ default: mockConfig }));
vi.mock('../../core/data-manager.js', () => ({ default: mockDataManager }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: mockOnClass } }));
vi.mock('../../utils/marketplace-tabs.js', async (importOriginal) => ({
    ...(await importOriginal()),
    createMaterialTab: mockCreateMaterialTab,
    setupMarketplaceCleanupObserver: vi.fn((opts) => {
        race.callOrder.push('setupMarketplaceCleanupObserver');
        race.capturedOnTabsGone = opts.onTabsGone;
        return mockSetupMarketplaceCleanupObserver(opts);
    }),
    navigateToMarketplace: (...args) => {
        race.callOrder.push('navigateToMarketplace');
        return mockNavigateToMarketplace(...args);
    },
    getVisibleMarketplaceTabContainer: mockGetVisibleMarketplaceTabContainer,
    clickMarketplaceNavigationButton: mockClickMarketplaceNavigationButton,
}));

import { marketplaceSession, MARKETPLACE_OWNER } from '../../core/marketplace-session.js';
import sellQueue from './sell-queue.js';

function makeMarketplaceTabs() {
    const tabs = document.createElement('div');
    const listings = document.createElement('button');
    listings.textContent = 'Market Listings';
    const myListings = document.createElement('button');
    myListings.textContent = 'My Listings';
    listings.setAttribute('role', 'tab');
    myListings.setAttribute('role', 'tab');
    myListings.setAttribute('aria-selected', 'true');
    tabs.append(listings, myListings);
    document.body.appendChild(tabs);
    return tabs;
}

function emitTooltip(tooltipHandler, itemHrid) {
    const tooltip = document.createElement('div');
    const link = document.createElement('a');
    link.href = `https://www.milkywayidle.com/items/${itemHrid.split('/').pop()}`;
    tooltip.appendChild(link);
    tooltipHandler(tooltip);
}

function shiftRightClick(target) {
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true }));
}

describe('Sell Queue marketplace lifecycle', () => {
    let tooltipHandler;
    let marketTabs;
    let marketplaceVisible;
    let inventoryTarget;

    beforeEach(() => {
        vi.useFakeTimers();
        document.body.innerHTML = '';
        marketplaceSession.endAll();
        marketplaceVisible = false;
        marketTabs = makeMarketplaceTabs();
        inventoryTarget = document.createElement('button');
        const inventory = document.createElement('div');
        inventory.className = 'Inventory_items__test';
        inventory.appendChild(inventoryTarget);
        document.body.appendChild(inventory);

        mockConfig.getSetting.mockReturnValue(true);
        mockDataManager.getInventory.mockReturnValue([
            {
                itemHrid: '/items/cheese',
                itemLocationHrid: '/item_locations/inventory',
                count: 10,
            },
            {
                itemHrid: '/items/log',
                itemLocationHrid: '/item_locations/inventory',
                count: 20,
            },
        ]);
        mockDataManager.getInitClientData.mockReturnValue({
            itemDetailMap: {
                '/items/cheese': { name: 'Cheese', isTradable: true },
                '/items/log': { name: 'Log', isTradable: true },
            },
        });
        mockGetVisibleMarketplaceTabContainer.mockImplementation(() => (marketplaceVisible ? marketTabs : null));
        mockOnClass.mockImplementation((_id, _className, callback) => {
            tooltipHandler = callback;
            return vi.fn();
        });
        mockCreateMaterialTab.mockImplementation((material, _reference, _callback, owner) => {
            const tab = document.createElement('button');
            tab.setAttribute('data-mwi-custom-tab', 'true');
            tab.setAttribute('data-mwi-tab-owner', owner);
            tab.setAttribute('data-item-hrid', material.itemHrid);
            tab.innerHTML = '<span class="TabsComponent_badge__test"></span>';
            return tab;
        });
        vi.clearAllMocks();
        race.callOrder = [];
        race.capturedOnTabsGone = null;

        sellQueue.initialize();
    });

    afterEach(() => {
        sellQueue.cleanup();
        marketplaceSession.endAll();
        vi.clearAllTimers();
        vi.useRealTimers();
        document.body.innerHTML = '';
    });

    const visibleItems = () =>
        Array.from(
            marketTabs.querySelectorAll('[data-mwi-tab-owner="' + MARKETPLACE_OWNER.SELL_QUEUE + '"]'),
            (tab) => tab.dataset.itemHrid
        );

    async function addVisibleItems(...hrids) {
        marketplaceVisible = true;
        for (const hrid of hrids) {
            emitTooltip(tooltipHandler, hrid);
            shiftRightClick(inventoryTarget);
        }
        await vi.advanceTimersByTimeAsync(0);
    }

    test('claims ownership even when Marketplace is already visible', async () => {
        const previousEnd = vi.fn();
        marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS, onEnd: previousEnd });
        await addVisibleItems('/items/cheese');

        expect(previousEnd).toHaveBeenCalledWith('replaced');
        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SELL_QUEUE);
        expect(mockCreateMaterialTab).toHaveBeenCalledTimes(1);
        expect(mockNavigateToMarketplace).toHaveBeenCalledWith('/items/cheese', 0);
    });

    test('rapid additions while Marketplace is already visible rebuild tabs from the live queue', async () => {
        await addVisibleItems('/items/cheese', '/items/log');
        expect(visibleItems()).toEqual(['/items/cheese', '/items/log']);
        expect(mockSetupMarketplaceCleanupObserver).toHaveBeenCalledTimes(1);

        const update = mockDataManager.on.mock.calls.find(([name]) => name === 'items_updated')[1];
        mockDataManager.getInventory.mockReturnValue(
            [2, 5].map((count) => ({
                itemHrid: '/items/log',
                itemLocationHrid: '/item_locations/inventory',
                count,
            }))
        );
        update();
        expect(visibleItems()).toEqual(['/items/log']);
        expect(marketTabs.querySelector('[data-item-hrid]').textContent).toContain('7');
        expect(mockNavigateToMarketplace).toHaveBeenLastCalledWith('/items/log', 0);
        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SELL_QUEUE);
    });

    test('rapid additions share one pending Marketplace navigation without clearing the queue', async () => {
        emitTooltip(tooltipHandler, '/items/cheese');
        shiftRightClick(inventoryTarget);
        emitTooltip(tooltipHandler, '/items/log');
        shiftRightClick(inventoryTarget);

        expect(mockClickMarketplaceNavigationButton).toHaveBeenCalledTimes(1);
        marketplaceVisible = true;
        await vi.advanceTimersByTimeAsync(300);

        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SELL_QUEUE);
        expect(visibleItems()).toEqual(['/items/cheese', '/items/log']);
        expect(mockNavigateToMarketplace).toHaveBeenCalledWith('/items/cheese', 0);
        expect(mockNavigateToMarketplace).toHaveBeenCalledWith('/items/log', 0);
    });

    test('survives a retained "My Listings" native state and arms the observer only after its own navigation (TLA-033)', async () => {
        await addVisibleItems('/items/cheese');

        expect(race.callOrder).toEqual(['navigateToMarketplace', 'setupMarketplaceCleanupObserver']);
        expect(mockSetupMarketplaceCleanupObserver).toHaveBeenCalledWith(
            expect.objectContaining({ invalidStateGraceMs: 350 })
        );
        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SELL_QUEUE);
        marketTabs.children[1].click();
        expect(marketplaceSession.getActive()).toBeNull();
        expect(visibleItems()).toEqual([]);
    });

    test('ends the session when the cleanup observer reports no valid tab target', async () => {
        await addVisibleItems('/items/cheese');

        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SELL_QUEUE);
        expect(race.capturedOnTabsGone).toBeTypeOf('function');

        race.capturedOnTabsGone();

        expect(marketplaceSession.getActive()).toBeNull();
    });

    test('fail-closed: a failed first-item navigation ends the session and never arms the observer (TLA-033)', async () => {
        mockNavigateToMarketplace.mockReturnValueOnce(false);
        await addVisibleItems('/items/cheese');

        expect(race.callOrder).toEqual(['navigateToMarketplace']);
        expect(marketplaceSession.getActive()).toBeNull();
    });
});
