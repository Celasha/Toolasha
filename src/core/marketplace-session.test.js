// @vitest-environment jsdom

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { marketplaceSession, MARKETPLACE_OWNER } from './marketplace-session.js';
import {
    createMaterialTab,
    removeMaterialTabsForOwner,
    getVisibleMarketplaceTabContainer,
    watchNativeTabExit,
} from '../utils/marketplace-tabs.js';
import { createAutofillManager, readMarketplaceRuntimeState } from '../utils/marketplace-autofill.js';

import { makeMarketplaceComponent } from '../test-support/marketplace-component.js';

const modalObservers = new Set();
vi.mock('./dom-observer.js', () => ({
    default: {
        onClass(_id, _cls, callback) {
            const registration = { callback };
            modalObservers.add(registration);
            return () => modalObservers.delete(registration);
        },
    },
}));

afterEach(() => {
    marketplaceSession.endAll();
    modalObservers.clear();
    document.body.innerHTML = '';
});

test('marketplace owner keys are stable across bundles and tab attributes', () => {
    expect(Object.isFrozen(MARKETPLACE_OWNER)).toBe(true);
    expect(MARKETPLACE_OWNER).toEqual({
        ACTIONS: 'ACTIONS',
        CRAFTING_PLAN: 'CRAFTING_PLAN',
        HOUSE: 'HOUSE',
        GUILD: 'GUILD',
        ABILITY_BOOK: 'ABILITY_BOOK',
        SELL_QUEUE: 'SELL_QUEUE',
        SHORTCUTS: 'SHORTCUTS',
        LABYRINTH_SUPPLIES: 'LABYRINTH_SUPPLIES',
    });
});

describe('MarketplaceSessionService', () => {
    test('only the active token can end a session', () => {
        expect(marketplaceSession.getActive()).toBeNull();
        expect(marketplaceSession.isActive(undefined)).toBe(false);
        expect(marketplaceSession.isActive(null)).toBe(false);
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        expect(typeof id).toBe('number');
        expect(marketplaceSession.getActive()).toEqual({ owner: MARKETPLACE_OWNER.ACTIONS, sessionId: id });
        expect(marketplaceSession.end(id + 1)).toBe(false);
        expect(marketplaceSession.isActive(id)).toBe(true);
        expect(marketplaceSession.end(id)).toBe(true);
        expect(marketplaceSession.end(id)).toBe(false);
        expect(marketplaceSession.isActive(id)).toBe(false);
    });

    test.each([MARKETPLACE_OWNER.ACTIONS, MARKETPLACE_OWNER.SELL_QUEUE])(
        'replacement by %s revokes the first token before synchronous cleanup',
        (owner) => {
            const timeline = [];
            const first = marketplaceSession.start({
                owner: MARKETPLACE_OWNER.ACTIONS,
                onEnd(reason) {
                    timeline.push({
                        reason,
                        active: marketplaceSession.getActive(),
                        valid: marketplaceSession.isActive(first),
                    });
                },
            });
            const next = marketplaceSession.start({ owner });
            expect(timeline).toEqual([{ reason: 'replaced', active: null, valid: false }]);
            expect(marketplaceSession.end(first)).toBe(false);
            expect(marketplaceSession.end(null)).toBe(false);
            expect(marketplaceSession.getActive()).toEqual({ owner, sessionId: next });
            expect(marketplaceSession.isActive(next)).toBe(true);
        }
    );

    test('only one session can be active at a time', () => {
        const id1 = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const id2 = marketplaceSession.start({ owner: MARKETPLACE_OWNER.HOUSE });
        const id3 = marketplaceSession.start({ owner: MARKETPLACE_OWNER.GUILD });
        expect(marketplaceSession.isActive(id1)).toBe(false);
        expect(marketplaceSession.isActive(id2)).toBe(false);
        expect(marketplaceSession.isActive(id3)).toBe(true);
        marketplaceSession.end(id3);
    });

    test('onEnd called with "ended" when explicitly ended', () => {
        const calls = [];
        const id = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.HOUSE,
            onEnd: (reason) => calls.push(reason),
        });
        marketplaceSession.end(id);
        expect(calls).toEqual(['ended']);
    });

    test('onEnd called with "ended" from endAll()', () => {
        const calls = [];
        marketplaceSession.start({
            owner: MARKETPLACE_OWNER.GUILD,
            onEnd: (reason) => calls.push(reason),
        });
        marketplaceSession.endAll();
        expect(calls).toEqual(['ended']);
    });

    test('throwing onEnd during replacement does not leave registry in indeterminate state', () => {
        marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ACTIONS,
            onEnd: () => {
                throw new Error('onEnd error');
            },
        });

        expect(() => {
            marketplaceSession.start({ owner: MARKETPLACE_OWNER.CRAFTING_PLAN });
        }).not.toThrow();

        const active = marketplaceSession.getActive();
        expect(active?.owner).toBe(MARKETPLACE_OWNER.CRAFTING_PLAN);
        marketplaceSession.endAll();
    });
});

describe('consume() — one-shot sessions', () => {
    test('consumeOnFill: true — consume() ends the session and returns true', () => {
        const calls = [];
        const id = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ABILITY_BOOK,
            consumeOnFill: true,
            onEnd: (reason) => calls.push(reason),
        });

        const consumed = marketplaceSession.consume(id);
        expect(consumed).toBe(true);
        expect(marketplaceSession.isActive(id)).toBe(false);
        expect(marketplaceSession.consume(id)).toBe(false);
        expect(calls).toEqual(['ended']);
    });

    test('consumeOnFill: false — consume() is a no-op', () => {
        const id = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ACTIONS,
            consumeOnFill: false,
        });

        const consumed = marketplaceSession.consume(id);
        expect(consumed).toBe(false);
        expect(marketplaceSession.isActive(id)).toBe(true);
        marketplaceSession.end(id);
    });

    test('consume() with wrong token is a no-op', () => {
        const id = marketplaceSession.start({
            owner: MARKETPLACE_OWNER.ABILITY_BOOK,
            consumeOnFill: true,
        });

        const consumed = marketplaceSession.consume(id + 999);
        expect(consumed).toBe(false);
        expect(marketplaceSession.isActive(id)).toBe(true);
        marketplaceSession.end(id);
    });
});

describe('endAll()', () => {
    test('endAll() invalidates active session before callers inspect it', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.CRAFTING_PLAN });
        marketplaceSession.endAll();
        expect(marketplaceSession.isActive(id)).toBe(false);
        expect(marketplaceSession.getActive()).toBeNull();
    });

    test('endAll() reports whether it ended an active session', () => {
        expect(marketplaceSession.endAll()).toBe(false);
        marketplaceSession.start({ owner: MARKETPLACE_OWNER.GUILD });
        expect(marketplaceSession.endAll()).toBe(true);
        expect(marketplaceSession.endAll()).toBe(false);
        expect(marketplaceSession.getActive()).toBeNull();
    });
});

describe('clearAllMarketplaceUI()', () => {
    test('removes all [data-mwi-custom-tab] elements from the DOM', () => {
        document.body.innerHTML = `
            <div data-mwi-custom-tab="true" id="t1"></div>
            <div data-mwi-custom-tab="true" id="t2"></div>
            <span id="keep"></span>
        `;
        marketplaceSession.clearAllMarketplaceUI();
        expect(document.getElementById('t1')).toBeNull();
        expect(document.getElementById('t2')).toBeNull();
        expect(document.getElementById('keep')).not.toBeNull();
    });

    test('removes all [data-mwi-shrine-tab] elements from the DOM', () => {
        document.body.innerHTML = `
            <div data-mwi-shrine-tab="true" id="s1"></div>
        `;
        marketplaceSession.clearAllMarketplaceUI();
        expect(document.getElementById('s1')).toBeNull();
    });
});

describe('createMaterialTab / removeMaterialTabsForOwner', () => {
    test('removeMaterialTabsForOwner removes only tabs for that owner', () => {
        document.body.innerHTML = '<div id="container"></div>';
        const container = document.getElementById('container');

        const refTab = document.createElement('button');
        refTab.innerHTML = '<span class="TabsComponent_badge__x">badge</span>';

        const matA = { itemHrid: '/items/iron_ore', itemName: 'Iron Ore', missing: 5, required: 10, isTradeable: true };
        const matB = { itemHrid: '/items/coal', itemName: 'Coal', missing: 3, required: 8, isTradeable: true };

        const tabA = createMaterialTab(matA, refTab, () => {}, MARKETPLACE_OWNER.ACTIONS);
        const tabB = createMaterialTab(matB, refTab, () => {}, MARKETPLACE_OWNER.CRAFTING_PLAN);

        container.appendChild(tabA);
        container.appendChild(tabB);

        const extra = document.createElement('div');
        extra.dataset.mwiCustomTab = 'true';
        extra.dataset.mwiTabOwner = MARKETPLACE_OWNER.ACTIONS;
        container.appendChild(extra);
        expect(container.children.length).toBe(3);
        removeMaterialTabsForOwner(MARKETPLACE_OWNER.ACTIONS);
        expect(container.children.length).toBe(1);
        expect(container.children[0].getAttribute('data-mwi-tab-owner')).toBe(MARKETPLACE_OWNER.CRAFTING_PLAN);
    });

    test('createMaterialTab sets data-mwi-tab-owner to the passed MARKETPLACE_OWNER key', () => {
        const refTab = document.createElement('button');
        refTab.innerHTML = '<span class="TabsComponent_badge__x">badge</span>';
        const mat = { itemHrid: '/items/gold', itemName: 'Gold', missing: 1, required: 5, isTradeable: true };

        const tab = createMaterialTab(mat, refTab, () => {}, MARKETPLACE_OWNER.HOUSE);
        expect(tab.getAttribute('data-mwi-tab-owner')).toBe(MARKETPLACE_OWNER.HOUSE);
        expect(tab.getAttribute('data-mwi-custom-tab')).toBe('true');
    });
});

describe('visible Marketplace tab container', () => {
    test('getVisibleMarketplaceTabContainer returns null when panel is display:none', () => {
        document.body.innerHTML = `
            <div class="MainPanel_subPanelContainer__x" style="display:none">
                <div class="MarketplacePanel_marketplacePanel__x">
                    <div class="MuiTabs-flexContainer" role="tablist">
                        <button>Market Listings</button>
                    </div>
                </div>
            </div>
        `;
        expect(getVisibleMarketplaceTabContainer()).toBeNull();
    });

    test('getVisibleMarketplaceTabContainer returns null when no Marketplace panel exists', () => {
        document.body.innerHTML = '<div id="other"></div>';
        expect(getVisibleMarketplaceTabContainer()).toBeNull();
    });

    test('getVisibleMarketplaceTabContainer returns tablist when panel is visible with native tabs', () => {
        document.body.innerHTML = `
            <div class="MarketplacePanel_marketplacePanel__x">
                <div class="MuiTabs-flexContainer" role="tablist">
                    <button>Market Listings</button>
                    <button>My Listings</button>
                </div>
            </div>
        `;
        expect(getVisibleMarketplaceTabContainer()).not.toBeNull();
    });
});

function makeMarketplaceRuntimeState(overrides = {}) {
    return makeMarketplaceComponent({
        itemHrid: '/items/iron_ore',
        enhancementLevelInput: overrides.enhancementLevel ?? 0,
        ...overrides,
    }).state;
}

function attachMarketplacePanelFiber(panel, states) {
    const hostFiber = { stateNode: panel, return: null };
    let cursor = hostFiber;
    for (const state of states) {
        const componentFiber = {
            stateNode: {
                state,
                setState: vi.fn(),
                handleQuantityInputChanged: vi.fn(),
            },
            return: null,
        };
        cursor.return = componentFiber;
        cursor = componentFiber;
    }
    Object.defineProperty(panel, '__reactFiber$toolashaTest', {
        configurable: true,
        value: hostFiber,
    });

    for (const input of document.querySelectorAll('[class*="Modal_modalContainer"] input[type="number"]')) {
        Object.defineProperty(input, '__reactFiber$toolashaTest', {
            configurable: true,
            value: { stateNode: input, return: hostFiber.return },
        });
    }

    return hostFiber;
}

describe('readMarketplaceRuntimeState', () => {
    test('returns null when no Marketplace panel exists in the DOM', () => {
        document.body.innerHTML = '<div id="root"></div>';
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('returns null when the Marketplace panel itself is hidden', () => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test" style="display:none"></div>';
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [makeMarketplaceRuntimeState()]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('returns null when a non-immediate ancestor is hidden', () => {
        document.body.innerHTML = `
            <div style="display:none">
                <div><div class="MarketplacePanel_marketplacePanel__test"></div></div>
            </div>
        `;
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [makeMarketplaceRuntimeState()]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('returns null when two visible Marketplace panels exist', () => {
        document.body.innerHTML = `
            <div class="MarketplacePanel_marketplacePanel__one"></div>
            <div class="MarketplacePanel_marketplacePanel__two"></div>
        `;
        const panels = document.querySelectorAll('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panels[0], [makeMarketplaceRuntimeState()]);
        attachMarketplacePanelFiber(panels[1], [makeMarketplaceRuntimeState({ itemHrid: '/items/coal' })]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('returns null when the visible panel has no React host fiber', () => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test"></div>';
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('does not accept a stale root candidate unrelated to the visible panel', () => {
        document.body.innerHTML = `
            <div id="root"></div>
            <div class="MarketplacePanel_marketplacePanel__test"></div>
        `;
        const root = document.getElementById('root');
        root._reactRootContainer = {
            current: { stateNode: { state: makeMarketplaceRuntimeState({ itemHrid: '/items/stale' }) } },
        };
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [{ unrelated: true }]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('returns state from the unique visible panel fiber ancestry', () => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test"></div>';
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [makeMarketplaceRuntimeState()]);

        expect(readMarketplaceRuntimeState()).toEqual(makeMarketplaceRuntimeState());
    });

    test('returns null when the visible panel ancestry has multiple matching components', () => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test"></div>';
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [
            makeMarketplaceRuntimeState(),
            makeMarketplaceRuntimeState({ itemHrid: '/items/coal' }),
        ]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test.each(['bad', NaN, Infinity, -1, 1.5])('returns null for malformed enhancementLevel %s', (enhancementLevel) => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test"></div>';
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        attachMarketplacePanelFiber(panel, [makeMarketplaceRuntimeState({ enhancementLevel })]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });

    test('fails closed when the owning component lies beyond the ancestry bound', () => {
        document.body.innerHTML = '<div class="MarketplacePanel_marketplacePanel__test"></div>';
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        const nonMatchingStates = Array.from({ length: 256 }, (_, index) => ({ index }));
        attachMarketplacePanelFiber(panel, [...nonMatchingStates, makeMarketplaceRuntimeState()]);
        expect(readMarketplaceRuntimeState()).toBeNull();
    });
});

describe('arm() — atomic target generations', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    function emitModal(modal) {
        for (const { callback } of modalObservers) callback(modal);
        vi.advanceTimersByTime(0);
    }

    function setupModal(stateOverrides = {}, { numInputs = 1, withFiber = true } = {}) {
        const inputs = Array.from({ length: numInputs }, () => '<input type="number" value="" />').join('');
        document.body.innerHTML = `
            <div class="MarketplacePanel_marketplacePanel__test"></div>
            <div class="Modal_modalContainer__test">
                <div class="MarketplacePanel_header__test">Buy Now</div>
                <div class="MarketplacePanel_quantityInputs__test">${inputs}</div>
            </div>
        `;
        const panel = document.querySelector('[class*="MarketplacePanel_marketplacePanel"]');
        if (withFiber) {
            attachMarketplacePanelFiber(panel, [makeMarketplaceRuntimeState(stateOverrides)]);
        }
        return document.querySelector('[class*="Modal_modalContainer"]');
    }

    function armedManager(name, sessionId, quantityProvider) {
        const manager = createAutofillManager(name);
        manager.initialize();
        manager.startSession({ sessionId });
        expect(manager.arm({ sessionId, itemHrid: '/items/iron_ore', quantityProvider })).toBe(true);
        return manager;
    }

    test('double initialization leaves one observer and cleanup discards the previous target', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = armedManager('Lifecycle', id, () => 44);
        mgr.initialize();
        expect(modalObservers.size).toBe(1);
        mgr.cleanup();
        expect(modalObservers.size).toBe(0);
        mgr.initialize();
        expect(modalObservers.size).toBe(1);
        emitModal(setupModal());
        vi.advanceTimersByTime(1500);
        expect(document.querySelector('input').value).toBe('');
        mgr.cleanup();
        expect(modalObservers.size).toBe(0);
    });

    test('exit cancels pending work only for the matching token', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const provider = vi.fn(() => 42);
        const manager = armedManager('Exit', id, provider);
        const modal = setupModal();
        for (const { callback } of modalObservers) callback(modal);
        manager.exitSession(id);
        vi.advanceTimersByTime(1500);
        expect(provider).not.toHaveBeenCalled();
        expect(modal.querySelector('input').value).toBe('');
        expect(marketplaceSession.isActive(id)).toBe(true);

        manager.startSession({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: provider });
        manager.exitSession(id + 1);
        emitModal(modal);
        expect(provider).toHaveBeenCalledTimes(1);
        expect(modal.querySelector('input').value).toBe('42');
        manager.cleanup();
    });

    test.each([
        ['two quantity inputs', { numInputs: 2 }],
        ['no input fiber', { withFiber: false }],
    ])('rejects %s without consuming a one-shot session', (_label, options) => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ABILITY_BOOK, consumeOnFill: true });
        const manager = armedManager('Ambiguous', id, () => 17);
        const modal = setupModal({}, options);
        emitModal(modal);
        vi.advanceTimersByTime(1500);
        for (const input of modal.querySelectorAll('input')) expect(input.value).toBe('');
        expect(marketplaceSession.isActive(id)).toBe(true);
        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('17');
        expect(marketplaceSession.isActive(id)).toBe(false);
        manager.cleanup();
    });

    test.each([MARKETPLACE_OWNER.ACTIONS, MARKETPLACE_OWNER.CRAFTING_PLAN])(
        'only the latest provider writes after replacement by %s',
        (owner) => {
            const stale = vi.fn(() => 92);
            const previous = armedManager(
                'Previous',
                marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS }),
                stale
            );
            const current = armedManager('Current', marketplaceSession.start({ owner }), () => 21);
            const modal = setupModal();
            const writes = [];
            modal.addEventListener('input', (event) => writes.push(event.target.value));
            emitModal(modal);
            vi.advanceTimersByTime(1500);
            expect(stale).not.toHaveBeenCalled();
            expect(writes).toEqual(['21']);
            previous.cleanup();
            current.cleanup();
        }
    );

    test('stale session arm is a no-op and does not clear the newer target', () => {
        const idA = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmStaleSession');
        mgr.initialize();
        mgr.startSession({ sessionId: idA });
        mgr.arm({ sessionId: idA, itemHrid: '/items/iron_ore', quantityProvider: () => 10 });

        const idB = marketplaceSession.start({ owner: MARKETPLACE_OWNER.CRAFTING_PLAN });
        mgr.startSession({ sessionId: idB });
        mgr.arm({ sessionId: idB, itemHrid: '/items/coal', quantityProvider: () => 20 });
        mgr.arm({ sessionId: idA, itemHrid: '/items/iron_ore', quantityProvider: () => 999 });

        emitModal(setupModal({ itemHrid: '/items/coal' }));
        expect(document.querySelector('input').value).toBe('20');

        mgr.cleanup();
        marketplaceSession.end(idB);
    });

    test('unsupported mode for the current session disarms the previous target', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmUnsupportedMode');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => 10 });
        mgr.arm({ sessionId: id, itemHrid: '/items/coal', modalMode: 'sell', quantityProvider: () => 20 });

        emitModal(setupModal({ itemHrid: '/items/iron_ore' }));
        expect(document.querySelector('input').value).toBe('');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('invalid provider for the current session disarms the previous target', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmInvalidProvider');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => 10 });
        expect(mgr.arm({ sessionId: id, itemHrid: '/items/coal', quantityProvider: null })).toBe(false);

        emitModal(setupModal({ itemHrid: '/items/iron_ore' }));
        expect(document.querySelector('input').value).toBe('');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('autofill fills when target and panel state match exactly', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmHappyPath');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => 42 });

        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('42');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('a newer accepted arm atomically supersedes the previous target', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmSupersede');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => 10 });
        mgr.arm({ sessionId: id, itemHrid: '/items/coal', quantityProvider: () => 20 });

        emitModal(setupModal({ itemHrid: '/items/coal' }));
        expect(document.querySelector('input').value).toBe('20');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('provider-side re-arm prevents the captured generation from writing', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmProviderRearm');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({
            sessionId: id,
            itemHrid: '/items/iron_ore',
            quantityProvider: () => {
                mgr.arm({ sessionId: id, itemHrid: '/items/coal', quantityProvider: () => 20 });
                return 10;
            },
        });

        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('');

        emitModal(setupModal({ itemHrid: '/items/coal' }));
        expect(document.querySelector('input').value).toBe('20');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('provider-side session end prevents the captured generation from writing', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmProviderEnd');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({
            sessionId: id,
            itemHrid: '/items/iron_ore',
            quantityProvider: () => {
                marketplaceSession.end(id);
                return 10;
            },
        });

        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('');

        mgr.cleanup();
    });

    test.each([NaN, Infinity, -Infinity, 0, -1, '5'])('invalid quantity %s never writes', (quantity) => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmInvalidQuantity');
        mgr.initialize();
        mgr.startSession({ sessionId: id });
        mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => quantity });

        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('missing or malformed item identity does not arm', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('ArmInvalidItem');
        mgr.initialize();
        mgr.startSession({ sessionId: id });

        expect(mgr.arm({ sessionId: id, itemHrid: '/items/iron_ore', quantityProvider: () => 10 })).toBe(true);
        expect(mgr.arm({ sessionId: id, itemHrid: null, quantityProvider: () => 10 })).toBe(false);

        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('');

        mgr.cleanup();
        marketplaceSession.end(id);
    });

    test('deprecated split mutators require a token-scoped identity draft', () => {
        const id = marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS });
        const mgr = createAutofillManager('LegacyDraft');
        mgr.initialize();
        mgr.startSession({ sessionId: id });

        expect(mgr.setQuantityProvider(() => 8, id)).toBe(false);
        expect(mgr.setItem('/items/iron_ore', 0, id + 1)).toBe(false);
        expect(mgr.setItem('/items/iron_ore', 0, id)).toBe(true);

        expect(mgr.setQuantityProvider(() => 29, id + 1)).toBe(false);
        expect(mgr.setQuantityProvider(() => 33, id)).toBe(true);
        emitModal(setupModal());
        expect(document.querySelector('input').value).toBe('33');

        mgr.cleanup();
        marketplaceSession.end(id);
    });
});

describe('watchNativeTabExit', () => {
    function createTablist() {
        document.body.innerHTML = `
            <div class="MuiTabs-flexContainer" role="tablist">
                <button role="tab">Market Listings</button>
                <button role="tab" data-mwi-custom-tab="true">Iron Ore</button>
                <button role="tab" data-mwi-shrine-tab="true">Shrine</button>
            </div>
        `;
        return document.querySelector('[role="tablist"]');
    }

    test('fires onExit when a native tab is clicked', () => {
        const tablist = createTablist();
        const onExit = vi.fn();
        watchNativeTabExit(tablist, onExit);

        tablist.querySelector('[role="tab"]:not([data-mwi-custom-tab]):not([data-mwi-shrine-tab])').click();
        expect(onExit).toHaveBeenCalledOnce();
    });

    test('fires onExit when a child element inside a native tab is clicked', () => {
        document.body.innerHTML = `
            <div class="MuiTabs-flexContainer" role="tablist">
                <button role="tab"><span class="label">Market Listings</span></button>
                <button role="tab" data-mwi-custom-tab="true">Iron Ore</button>
            </div>
        `;
        const tablist = document.querySelector('[role="tablist"]');
        const onExit = vi.fn();
        watchNativeTabExit(tablist, onExit);

        // Click the nested span — closest('[role="tab"]') must resolve to the button
        tablist.querySelector('span.label').click();
        expect(onExit).toHaveBeenCalledOnce();
    });

    test('does not fire onExit when a custom tab is clicked', () => {
        const tablist = createTablist();
        const onExit = vi.fn();
        watchNativeTabExit(tablist, onExit);

        tablist.querySelector('[data-mwi-custom-tab]').click();
        expect(onExit).not.toHaveBeenCalled();
    });

    test('does not fire onExit when a shrine tab is clicked', () => {
        const tablist = createTablist();
        const onExit = vi.fn();
        watchNativeTabExit(tablist, onExit);

        tablist.querySelector('[data-mwi-shrine-tab]').click();
        expect(onExit).not.toHaveBeenCalled();
    });

    test('does not fire on initial aria-selected state — only on actual click', () => {
        const tablist = createTablist();
        const nativeTab = tablist.querySelector('[role="tab"]:not([data-mwi-custom-tab]):not([data-mwi-shrine-tab])');
        nativeTab.setAttribute('aria-selected', 'true');

        const onExit = vi.fn();
        watchNativeTabExit(tablist, onExit);

        expect(onExit).not.toHaveBeenCalled(); // no click occurred
    });

    test('cleanup removes the exact listener — no fire after unregister', () => {
        const tablist = createTablist();
        const onExit = vi.fn();
        const cleanup = watchNativeTabExit(tablist, onExit);

        cleanup();

        tablist.querySelector('[role="tab"]:not([data-mwi-custom-tab]):not([data-mwi-shrine-tab])').click();
        expect(onExit).not.toHaveBeenCalled();
    });

    test('resolved tab must belong to the captured tabContainer — click outside does not fire', () => {
        document.body.innerHTML = `
            <div id="tablist1" class="MuiTabs-flexContainer" role="tablist">
                <button role="tab">Market Listings</button>
            </div>
            <div id="tablist2" class="MuiTabs-flexContainer" role="tablist">
                <button role="tab">Other tab</button>
            </div>
        `;
        const tablist1 = document.getElementById('tablist1');
        const onExit = vi.fn();
        watchNativeTabExit(tablist1, onExit);

        // Click a tab in the second tablist — should not fire
        document.querySelector('#tablist2 [role="tab"]').click();
        expect(onExit).not.toHaveBeenCalled();
    });
});
