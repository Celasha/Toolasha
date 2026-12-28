// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
    mockReadMarketplaceRuntimeState,
    mockGetVisibleMarketplaceTabContainer,
    mockNavigateToMarketplace,
    mockWatchNativeTabExit,
    mockAutofillManager,
    mockGetItemPrices,
    mockGetItemName,
    mockGetAbilityName,
} = vi.hoisted(() => ({
    mockReadMarketplaceRuntimeState: vi.fn(),
    mockGetVisibleMarketplaceTabContainer: vi.fn(),
    mockNavigateToMarketplace: vi.fn(() => true),
    mockWatchNativeTabExit: vi.fn(() => vi.fn()),
    mockAutofillManager: {
        initialize: vi.fn(),
        startSession: vi.fn(),
        arm: vi.fn(() => true),
        exitSession: vi.fn(),
        cleanup: vi.fn(),
    },
    mockGetItemPrices: vi.fn(() => ({ ask: 0, bid: 0, askOutlier: false, bidOutlier: false })),
    mockGetItemName: vi.fn((_hrid, fallback) => fallback),
    mockGetAbilityName: vi.fn((_hrid, fallback) => fallback),
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        onSettingChange: vi.fn(),
    },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        characterData: null,
        getInitClientData: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
    },
}));
vi.mock('../../utils/market-data.js', () => ({ getItemPrices: mockGetItemPrices }));
vi.mock('../../utils/game-i18n.js', () => ({
    getItemName: mockGetItemName,
    getAbilityName: mockGetAbilityName,
}));
vi.mock('../../utils/formatters.js', () => ({
    numberFormatter: vi.fn((value) => String(value)),
    formatKMB: vi.fn((value) => String(value)),
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => vi.fn()) } }));
vi.mock('../../utils/marketplace-tabs.js', () => ({
    navigateToMarketplace: mockNavigateToMarketplace,
    getVisibleMarketplaceTabContainer: mockGetVisibleMarketplaceTabContainer,
    watchNativeTabExit: mockWatchNativeTabExit,
}));
vi.mock('../../utils/marketplace-autofill.js', () => ({
    createAutofillManager: vi.fn(() => mockAutofillManager),
    readMarketplaceRuntimeState: mockReadMarketplaceRuntimeState,
}));

import { marketplaceSession, MARKETPLACE_OWNER } from '../../core/marketplace-session.js';
import dataManager from '../../core/data-manager.js';
import { AbilityBookCalculator } from './ability-book-calculator.js';

describe('AbilityBookCalculator marketplace lifecycle', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        marketplaceSession.endAll();
        mockReadMarketplaceRuntimeState.mockReset();
        mockGetVisibleMarketplaceTabContainer.mockReset();
        mockNavigateToMarketplace.mockClear();
        mockWatchNativeTabExit.mockClear();
        mockAutofillManager.exitSession.mockClear();
    });

    afterEach(() => {
        marketplaceSession.endAll();
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    test('navigation installs native-tab cancellation before exact item identity converges', async () => {
        const calculator = new AbilityBookCalculator();
        const sessionId = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ABILITY_BOOK,
            onEnd: () => calculator.teardownAbilityBookSession(),
        });
        calculator._abilityBookSessionId = sessionId;
        mockGetVisibleMarketplaceTabContainer.mockReturnValue(document.createElement('div'));
        mockReadMarketplaceRuntimeState.mockReturnValue({
            marketTabKey: 'MarketListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/another_book',
            enhancementLevel: 0,
            isSell: false,
        });

        const navigation = calculator.navigateAbilityBookToItem('/items/critical_aura', sessionId);
        await vi.advanceTimersByTimeAsync(100);

        expect(mockWatchNativeTabExit).toHaveBeenCalledTimes(1);
        const onNativeExit = mockWatchNativeTabExit.mock.calls[0][1];
        onNativeExit();
        await vi.advanceTimersByTimeAsync(100);

        await expect(navigation).resolves.toBe(false);
        expect(marketplaceSession.isActive(sessionId)).toBe(false);
    });

    test('navigation rejects the sell-side order book for the same item', async () => {
        const calculator = new AbilityBookCalculator();
        const sessionId = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ABILITY_BOOK });
        calculator._abilityBookSessionId = sessionId;
        mockGetVisibleMarketplaceTabContainer.mockReturnValue(document.createElement('div'));
        mockReadMarketplaceRuntimeState.mockReturnValue({
            marketTabKey: 'MarketListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/critical_aura',
            enhancementLevel: 0,
            isSell: true,
        });

        const navigation = calculator.navigateAbilityBookToItem('/items/critical_aura', sessionId);
        await vi.advanceTimersByTimeAsync(3000);

        await expect(navigation).resolves.toBe(false);
        marketplaceSession.end(sessionId);
    });

    test('navigation resolves only after the exact ability-book order book is active', async () => {
        const calculator = new AbilityBookCalculator();
        const sessionId = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ABILITY_BOOK });
        calculator._abilityBookSessionId = sessionId;
        mockGetVisibleMarketplaceTabContainer.mockReturnValue(document.createElement('div'));
        mockReadMarketplaceRuntimeState.mockReturnValue({
            marketTabKey: 'MarketListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/critical_aura',
            enhancementLevel: 0,
            isSell: false,
        });

        const navigation = calculator.navigateAbilityBookToItem('/items/critical_aura', sessionId);
        await vi.advanceTimersByTimeAsync(100);

        await expect(navigation).resolves.toBe(true);
        expect(mockWatchNativeTabExit).toHaveBeenCalledTimes(1);
        expect(calculator._abilityBookVisibilityInterval).not.toBeNull();

        marketplaceSession.end(sessionId);
        calculator.teardownAbilityBookSession();
    });

    test('visibility monitor ends ownership after leaving the exact item order book', () => {
        const calculator = new AbilityBookCalculator();
        const sessionId = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ABILITY_BOOK,
            onEnd: () => calculator.teardownAbilityBookSession(),
        });
        calculator._abilityBookSessionId = sessionId;
        mockGetVisibleMarketplaceTabContainer.mockReturnValue(document.createElement('div'));
        mockReadMarketplaceRuntimeState.mockReturnValue({
            marketTabKey: 'MyListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/critical_aura',
            enhancementLevel: 0,
            isSell: false,
        });

        calculator.startAbilityBookVisibilityMonitor(sessionId, '/items/critical_aura');
        vi.advanceTimersByTime(600);

        expect(marketplaceSession.isActive(sessionId)).toBe(false);
        expect(mockAutofillManager.exitSession).toHaveBeenCalledWith(sessionId);
    });

    test('visibility monitor keeps ownership while the exact target remains active', () => {
        const calculator = new AbilityBookCalculator();
        const sessionId = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ABILITY_BOOK });
        calculator._abilityBookSessionId = sessionId;
        mockGetVisibleMarketplaceTabContainer.mockReturnValue(document.createElement('div'));
        mockReadMarketplaceRuntimeState.mockReturnValue({
            marketTabKey: 'MarketListings',
            marketListingsView: 'OrderBook',
            itemHrid: '/items/critical_aura',
            enhancementLevel: 0,
            isSell: false,
        });

        calculator.startAbilityBookVisibilityMonitor(sessionId, '/items/critical_aura');
        vi.advanceTimersByTime(1000);

        expect(marketplaceSession.isActive(sessionId)).toBe(true);
        marketplaceSession.end(sessionId);
        calculator.teardownAbilityBookSession();
    });
});

describe('AbilityBookCalculator live ability state (TLA-016)', () => {
    function makeLevelExperienceTable() {
        const table = {};
        for (let level = 0; level <= 200; level++) {
            table[level] = level * 1000;
        }
        // Report's Poke screenshot example - exact values matter for MATH-1/MATH-2.
        table[6] = 286;
        table[7] = 386;
        table[55] = 154009;
        return table;
    }

    function getLiveUpdateHandler() {
        const call = dataManager.on.mock.calls.find(([event]) => event === 'abilities_updated');
        return call?.[1];
    }

    beforeEach(() => {
        dataManager.characterData = null;
        dataManager.getInitClientData.mockReset();
        dataManager.getInitClientData.mockReturnValue({ levelExperienceTable: makeLevelExperienceTable() });
        dataManager.on.mockClear();
        dataManager.off.mockClear();
        mockAutofillManager.arm.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test('includes one additional book to learn an ability at level zero', () => {
        const calculator = new AbilityBookCalculator();
        expect(calculator.calculateBooksNeeded(0, 0, 1, 50)).toBe(21);
    });

    test('MATH-1/MATH-2: Poke screenshot and the preceding XP ceiling boundary', () => {
        const calculator = new AbilityBookCalculator();
        expect(calculator.calculateBooksNeeded(6, 358, 55, 50)).toBe(3074);
        expect(calculator.calculateBooksNeeded(6, 359, 55, 50)).toBe(3073);
    });

    test('ABC-1: calculator reflects a live ability update without a page reload', () => {
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        expect(panel.querySelector('#currentLevelValue').textContent).toBe('6');

        dataManager.characterData = {
            characterAbilities: [{ abilityHrid: '/abilities/poke', level: 7, experience: 410 }],
        };
        getLiveUpdateHandler()();

        expect(panel.querySelector('#currentLevelValue').textContent).toBe('7');
        calculator.disable();
        panel.remove();
    });

    test('ABC-2: displayed Books needed stays identical to the marketplace autofill quantity after a live update', async () => {
        vi.useFakeTimers();
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        dataManager.characterData = {
            characterAbilities: [{ abilityHrid: '/abilities/poke', level: 7, experience: 410 }],
        };
        getLiveUpdateHandler()();

        const displayedBooks = Number(panel.querySelector('#tillLevelNumber strong').textContent);

        const buyButton = Array.from(panel.querySelectorAll('button')).find(
            (button) => button.textContent === 'Buy on Marketplace'
        );
        // arm() (and its quantityProvider) is called synchronously before the click handler's
        // first await, so no timer advancement is needed to observe it.
        buyButton.click();

        const [{ quantityProvider }] = mockAutofillManager.arm.mock.calls.at(-1);
        expect(displayedBooks).toBe(152);
        expect(quantityProvider()).toBe(displayedBooks);

        calculator.disable();
        await vi.advanceTimersByTimeAsync(100);
        expect(calculator._abilityBookSessionId).toBeNull();
        panel.remove();
    });

    test('ABC-3: a valid selected target is preserved across a live ability update', () => {
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        const input = panel.querySelector('#tillLevelInput');
        input.value = '55';
        input.dispatchEvent(new Event('change'));

        dataManager.characterData = {
            characterAbilities: [{ abilityHrid: '/abilities/poke', level: 7, experience: 410 }],
        };
        getLiveUpdateHandler()();

        // Target 55 is still reachable from the new level 7, so it must not be reset.
        expect(input.value).toBe('55');
        expect(Number(panel.querySelector('#tillLevelNumber strong').textContent)).toBe(3072);

        calculator.disable();
        panel.remove();
    });

    test('ABC-3b: a target the live update has caught up to advances instead of staying stale/impossible', () => {
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        // Default target is currentLevel + 1 = 7.
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        dataManager.characterData = {
            characterAbilities: [{ abilityHrid: '/abilities/poke', level: 7, experience: 410 }],
        };
        getLiveUpdateHandler()();

        // The old target (7) is no longer reachable now that current level is 7 - it must advance,
        // not remain stale/impossible.
        expect(panel.querySelector('#tillLevelInput').value).toBe('8');

        calculator.disable();
        panel.remove();
    });

    test('ABC-4: disable() followed by initialize() does not duplicate the ability-update listener', () => {
        const calculator = new AbilityBookCalculator();

        calculator.initialize();
        const firstHandler = getLiveUpdateHandler();
        calculator.disable();

        dataManager.on.mockClear();
        calculator.initialize();
        const secondHandler = getLiveUpdateHandler();

        expect(dataManager.off).toHaveBeenCalledWith('abilities_updated', firstHandler);
        expect(dataManager.on.mock.calls.filter(([event]) => event === 'abilities_updated')).toHaveLength(1);
        expect(secondHandler).toBeTypeOf('function');

        calculator.disable();
    });

    test('the "Refresh page to update current level" limitation text is gone now that the calculator is reactive', () => {
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        expect(panel.querySelector('#currentLevelValue').textContent).toBe('6');
        expect(panel.textContent).not.toContain('Refresh page');

        calculator.disable();
        panel.remove();
    });

    test('flags the cost line with a warning icon when the ask price was substituted', () => {
        mockGetItemPrices.mockReturnValueOnce({ ask: 100, bid: 90, askOutlier: true, bidOutlier: false });
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        expect(panel.querySelector('#tillLevelNumber').innerHTML).toContain('⚠');

        calculator.disable();
        panel.remove();
    });

    test('does not flag the cost line when neither price was substituted', () => {
        mockGetItemPrices.mockReturnValueOnce({ ask: 100, bid: 90, askOutlier: false, bidOutlier: false });
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        expect(panel.querySelector('#tillLevelNumber').innerHTML).not.toContain('⚠');

        calculator.disable();
        panel.remove();
    });

    test('the outlier flag persists into updateDisplay() after the target level input changes', () => {
        mockGetItemPrices.mockReturnValueOnce({ ask: 100, bid: 90, askOutlier: false, bidOutlier: true });
        const calculator = new AbilityBookCalculator();
        calculator.initialize();

        const panel = document.createElement('div');
        document.body.appendChild(panel);
        calculator.injectCalculator(panel, { level: 6, xp: 359 }, 50, '/items/poke');

        const input = panel.querySelector('#tillLevelInput');
        input.value = '55';
        input.dispatchEvent(new Event('change'));

        const display = panel.querySelector('#tillLevelNumber');
        expect(display.textContent).toContain('276570');
        expect(display.innerHTML).toContain('⚠');

        calculator.disable();
        panel.remove();
    });
});

describe('AbilityBookCalculator.extractAbilityHrid locale handling', () => {
    const gameData = {
        abilityDetailMap: {
            '/abilities/speed_aura': { name: 'Speed Aura' },
        },
        itemDetailMap: {
            '/items/speed_aura': { name: 'Speed Aura', abilityBookDetail: { experienceGain: 125 } },
            '/items/iron_ore': { name: 'Iron Ore' },
        },
    };

    function buildPanel(title) {
        const panel = document.createElement('div');
        const h1 = document.createElement('h1');
        h1.className = 'ItemDictionary_title__27cTd';
        h1.textContent = title;
        panel.appendChild(h1);
        return panel;
    }

    beforeEach(() => {
        dataManager.getInitClientData.mockReset();
        dataManager.getInitClientData.mockReturnValue(gameData);
        mockGetItemName.mockImplementation((_hrid, fallback) => fallback);
        mockGetAbilityName.mockImplementation((_hrid, fallback) => fallback);
    });

    test('reports a rejected render through the dictionary handler', async () => {
        const calculator = new AbilityBookCalculator();
        const error = new Error('render failed');
        vi.spyOn(calculator, 'injectCalculator').mockRejectedValue(error);
        const report = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await calculator.handleItemDictionary(buildPanel('Speed Aura'));
            expect(report).toHaveBeenCalledWith('[AbilityBookCalculator] Error handling dictionary:', error);
        } finally {
            report.mockRestore();
        }
    });

    test('English title still resolves via the legacy hrid-slug match', () => {
        const calculator = new AbilityBookCalculator();
        dataManager.getInitClientData.mockReturnValue({
            abilityDetailMap: { '/abilities/speed_aura': { name: 'Haste' } },
            itemDetailMap: { '/items/speed_aura': { name: 'Haste Book', abilityBookDetail: {} } },
        });
        expect(calculator.extractAbilityHrid(buildPanel('Speed Aura'))).toBe('/abilities/speed_aura');
    });

    test('localized ability-book item title resolves via dual-name match', () => {
        mockGetItemName.mockImplementation((hrid, fallback) =>
            hrid === '/items/speed_aura' ? '极速光环之书' : fallback
        );
        const calculator = new AbilityBookCalculator();
        expect(calculator.extractAbilityHrid(buildPanel('极速光环之书'))).toBe('/abilities/speed_aura');
    });

    test('localized ability-name title resolves via dual-name match', () => {
        mockGetAbilityName.mockImplementation((hrid, fallback) =>
            hrid === '/abilities/speed_aura' ? '极速光环' : fallback
        );
        const calculator = new AbilityBookCalculator();
        expect(calculator.extractAbilityHrid(buildPanel('极速光环'))).toBe('/abilities/speed_aura');
    });

    test('non-ability-book title returns null', () => {
        const calculator = new AbilityBookCalculator();
        expect(calculator.extractAbilityHrid(buildPanel('Iron Ore'))).toBeNull();
    });
});
