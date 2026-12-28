// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import { marketplaceSession, MARKETPLACE_OWNER } from '../../core/marketplace-session.js';
import { MarketplaceShortcuts } from './marketplace-shortcuts.js';
import { makeMarketplaceComponent } from '../../test-support/marketplace-component.js';

// Localized (non-English) display names, e.g. translations['/items/cheese'] = '奶酪'.
const translations = vi.hoisted(() => ({}));

vi.mock('../../utils/game-i18n.js', () => ({
    translateGameName: (namespace, key, fallback) => fallback,
    getItemName: (hrid, fallback) => translations[hrid] ?? fallback,
}));

function createActionMenu() {
    const menu = document.createElement('div');
    menu.innerHTML = '<button type="button">Existing action</button>';
    return menu;
}

function makeModal(component, title = 'Buy Now') {
    const modal = document.createElement('div');
    modal.className = 'Modal_modalContainer__test';
    modal.innerHTML = `
        <div class="MarketplacePanel_header__test">${title}</div>
        <div class="MarketplacePanel_quantityInputs__test">
            <input type="number" value="1">
        </div>
    `;
    document.body.appendChild(modal);
    const input = modal.querySelector('input');
    Object.defineProperty(input, '__reactFiber$test', {
        configurable: true,
        value: {
            stateNode: null,
            return: {
                stateNode: component,
                return: null,
            },
        },
    });
    return { modal, input };
}

beforeEach(() => {
    vi.useFakeTimers();
    marketplaceSession.endAll();
    document.body.innerHTML = '';
});

afterEach(() => {
    marketplaceSession.endAll();
    vi.clearAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    for (const key of Object.keys(translations)) {
        delete translations[key];
    }
    dataManager.characterItems = null;
});

describe('MarketplaceShortcuts dropdown lifecycle', () => {
    test('buildDropdown does not add a document listener per action menu', () => {
        const feature = new MarketplaceShortcuts();
        const addListenerSpy = vi.spyOn(document, 'addEventListener');

        feature.buildDropdown(createActionMenu(), '/items/test_item', 0);
        feature.buildDropdown(createActionMenu(), '/items/other_item', 0);

        expect(addListenerSpy).not.toHaveBeenCalledWith('click', expect.any(Function));
    });

    test('one shared close handler closes every rendered dropdown', () => {
        const feature = new MarketplaceShortcuts();
        const first = feature.buildDropdown(createActionMenu(), '/items/test_item', 0);
        const second = feature.buildDropdown(createActionMenu(), '/items/other_item', 0);
        document.body.append(first, second);

        first.querySelector('.mwi-marketplace-dropdown-toggle').click();
        second.querySelector('.mwi-marketplace-dropdown-toggle').click();
        expect(first._dropdownPanel.style.display).toBe('flex');
        expect(second._dropdownPanel.style.display).toBe('flex');

        feature.closeAllDropdowns();

        expect(first._dropdownPanel.style.display).toBe('none');
        expect(second._dropdownPanel.style.display).toBe('none');
    });

    test("the dropdown panel is portaled to <body> as a fixed-position element positioned under its toggle, escaping the game action menu's own clipped/scrollable box", () => {
        const feature = new MarketplaceShortcuts();
        const actionMenu = createActionMenu();
        document.body.appendChild(actionMenu);
        const dropdown = feature.buildDropdown(actionMenu, '/items/test_item', 0);
        actionMenu.appendChild(dropdown);

        const panel = dropdown._dropdownPanel;
        expect(panel.parentElement).toBe(document.body);
        expect(actionMenu.contains(panel)).toBe(false);

        const toggle = dropdown.querySelector('.mwi-marketplace-dropdown-toggle');
        vi.spyOn(toggle, 'getBoundingClientRect')
            .mockReturnValueOnce({ bottom: 22, left: 18, width: 86 })
            .mockReturnValueOnce({ bottom: 51, left: 40, width: 105 });
        toggle.click();
        expect(panel.style).toMatchObject({ top: '26px', left: '18px', width: '86px' });
        toggle.click();
        toggle.click();
        expect(panel.style).toMatchObject({ top: '55px', left: '40px', width: '105px' });

        expect(panel.style.position).toBe('fixed');
        expect(panel.style.display).toBe('flex');
    });
});

describe('MarketplaceShortcuts session-owned quantity autofill', () => {
    test('claims exclusive ownership and ends the previous marketplace workflow', () => {
        const previousEnd = vi.fn();
        marketplaceSession.start({ owner: MARKETPLACE_OWNER.ACTIONS, onEnd: previousEnd });
        const feature = new MarketplaceShortcuts();

        feature.startPendingAutofill({
            quantity: 12,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'buy',
        });

        expect(previousEnd).toHaveBeenCalledWith('replaced');
        expect(marketplaceSession.getActive()).toEqual({
            sessionId: feature.pendingAutofill.sessionId,
            owner: MARKETPLACE_OWNER.SHORTCUTS,
        });
        feature.endPendingAutofill();
    });

    test('fills only the exact item and mode, then ends its owned session', () => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 42,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'buy',
        });
        const component = makeMarketplaceComponent({ itemHrid: '/items/other_item' });
        const { modal, input } = makeModal(component);
        const onInput = vi.fn();
        modal.addEventListener('input', onInput);

        feature.autofillQuantity(modal);
        vi.advanceTimersByTime(100);
        expect(input.value).toBe('1');
        expect(feature.pendingAutofill).not.toBeNull();

        component.state.itemHrid = '/items/cheese';
        vi.advanceTimersByTime(150);

        expect(input.value).toBe('42');
        expect(onInput).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ target: input }));
        expect(feature.pendingAutofill).toBeNull();
        expect(marketplaceSession.getActive()).toBeNull();
    });

    test.each([
        [{ enhancementLevelInput: 1 }, 'Buy Now'],
        [{ isSell: true }, 'Buy Now'],
        [{ isPostNewListing: true }, 'Buy Now'],
        [{ isInstantOrder: false }, 'Buy Now'],
        [{ showPostListing: false }, 'Buy Now'],
        [{}, 'Buy Listing'],
    ])('rejects a mismatched state %j or header %s', (state, title) => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 7,
            itemHrid: '/items/cheese',
            enhancementLevel: 2,
            actionType: 'buy',
        });
        const component = makeMarketplaceComponent({
            enhancementLevel: 2,
            enhancementLevelInput: 2,
            ...state,
        });
        const { modal, input } = makeModal(component, title);
        feature.autofillQuantity(modal);
        vi.advanceTimersByTime(1500);

        expect(input.value).toBe('1');
        expect(feature.pendingAutofill).not.toBeNull();
        feature.endPendingAutofill();
    });

    test('expires an unmatched shortcut session and clears every retry timer', () => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 7,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'buy',
        });
        const { modal, input } = makeModal(makeMarketplaceComponent({ itemHrid: '/items/other_item' }));
        vi.advanceTimersByTime(9950);

        feature.autofillQuantity(modal);
        expect(marketplaceSession.getActive()?.owner).toBe(MARKETPLACE_OWNER.SHORTCUTS);

        expect(feature.pendingAutofillWriteTimers.size).toBeGreaterThan(0);
        vi.advanceTimersByTime(50);
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(1500);
        expect(input.value).toBe('1');

        expect(feature.pendingAutofill).toBeNull();
        expect(feature.pendingAutofillWriteTimers.size).toBe(0);
        expect(feature.pendingAutofillExpiryTimer).toBeNull();
        expect(marketplaceSession.getActive()).toBeNull();
    });

    test('a replacing workflow cancels a scheduled write before it can reach the modal', () => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 42,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'buy',
        });
        const { modal, input } = makeModal(makeMarketplaceComponent());

        feature.autofillQuantity(modal);
        marketplaceSession.start({ owner: MARKETPLACE_OWNER.HOUSE });
        vi.advanceTimersByTime(100);

        expect(input.value).toBe('1');
        expect(feature.pendingAutofill).toBeNull();
    });

    test('retargets an unavailable instant order to the matching new-listing modal', () => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 9,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'sell',
        });
        feature.retargetPendingAutofill('sell-listing');
        const component = makeMarketplaceComponent({
            isSell: true,
            isPostNewListing: true,
            isInstantOrder: false,
        });
        const { modal, input } = makeModal(component, 'Sell Listing');

        feature.autofillQuantity(modal);
        vi.advanceTimersByTime(100);

        expect(input.value).toBe('9');
        expect(marketplaceSession.getActive()).toBeNull();
    });

    test('a zero-quantity shortcut still owns the navigation but performs no write', () => {
        const feature = new MarketplaceShortcuts();
        feature.startPendingAutofill({
            quantity: 0,
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            actionType: 'buy',
        });
        const { modal, input } = makeModal(makeMarketplaceComponent());

        feature.autofillQuantity(modal);
        vi.advanceTimersByTime(100);

        expect(input.value).toBe('1');
        expect(feature.pendingAutofill).toBeNull();
        expect(marketplaceSession.getActive()).toBeNull();
    });
});

function makeOrderModal(title = 'Buy Now') {
    const modal = document.createElement('div');
    modal.className = 'Modal_modalContainer__test';
    modal.innerHTML = `
        <div class="MarketplacePanel_header__test">${title}</div>
        <div class="MarketplacePanel_modalContent__test">
            <div class="MarketplacePanel_inputContainer__test">
                <div class="MarketplacePanel_priceInputs__test">
                    <div class="MarketplacePanel_buttonContainer__test"><button>Min</button></div>
                    <div class="MarketplacePanel_buttonContainer__test"><button>-</button></div>
                    <div class="MarketplacePanel_priceDisplay__test">3,340</div>
                    <div class="MarketplacePanel_buttonContainer__test"><button>+</button></div>
                    <div class="MarketplacePanel_buttonContainer__test"><button>Max</button></div>
                </div>
            </div>
            <div class="MarketplacePanel_inputContainer__test">
                <div class="MarketplacePanel_quantityInputs__test">
                    <div class="MarketplacePanel_buttonContainer__test"><button>1</button></div>
                    <input type="text" value="1">
                    <div class="MarketplacePanel_buttonContainer__test"><button>Max</button></div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    return { modal, quantityInput: modal.querySelector('input') };
}

describe('MarketplaceShortcuts quick-input and multiplier buttons', () => {
    // The marketplace update switched the quantity field from type="number" to type="text"
    // (to support typed compact values like "5k"); these buttons must still find it.
    test('injectQuickInputButtons adds preset buttons when the quantity input is type="text"', () => {
        const feature = new MarketplaceShortcuts();
        const { modal, quantityInput } = makeOrderModal();

        feature.injectQuickInputButtons(modal);
        vi.advanceTimersByTime(150);

        const row = modal.querySelector('.mwi-mp-quick-input');
        expect(row).not.toBeNull();
        expect(row.querySelectorAll('.mwi-quick-input-btn')).toHaveLength(3);
        row.querySelector('.mwi-quick-input-btn').click();
        expect(quantityInput.value).toBe('10');
    });

    test('injectMultiplierButtons adds ÷2/×2 to the quantity row when its input is type="text"', () => {
        const feature = new MarketplaceShortcuts();
        const { modal, quantityInput } = makeOrderModal();

        feature.injectMultiplierButtons(modal);
        vi.advanceTimersByTime(100);

        const [divide, multiply] = modal.querySelectorAll('.mwi-mp-multiplier button');
        expect([divide.textContent, multiply.textContent]).toEqual(['÷2', '×2']);
        quantityInput.value = '7';
        divide.click();
        expect(quantityInput.value).toBe('3');
        multiply.click();
        expect(quantityInput.value).toBe('6');
    });

    test('injectOwnedCount reads an enhancement level typed as type="text"', () => {
        dataManager.characterItems = [
            { itemHrid: '/items/cheese', enhancementLevel: 0, count: 5, itemLocationHrid: '/item_locations/inventory' },
            { itemHrid: '/items/cheese', enhancementLevel: 5, count: 3, itemLocationHrid: '/item_locations/inventory' },
        ];
        const feature = new MarketplaceShortcuts();
        const { modal } = makeOrderModal();
        modal.insertAdjacentHTML('afterbegin', '<svg><use href="#cheese"></use></svg>');
        modal.insertAdjacentHTML(
            'beforeend',
            '<div class="MarketplacePanel_inputContainer__test">' +
                '<div>Enhancement Level<input type="text" value="5"></div>' +
                '</div>'
        );

        feature.injectOwnedCount(modal);
        vi.advanceTimersByTime(100);

        const ownedEl = modal.querySelector('.mwi-owned-count');
        expect(ownedEl).not.toBeNull();
        expect(ownedEl.textContent).toContain('3');
    });
});

describe('MarketplaceShortcuts localized name lookup', () => {
    test('findItemHrid resolves localized names and ★ → (R) refined variants', () => {
        vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
            itemDetailMap: {
                '/items/cheese': { name: 'Cheese' },
                '/items/griffin_bulwark_r': { name: 'Griffin Bulwark (R)' },
            },
        });
        translations['/items/cheese'] = '奶酪';
        translations['/items/griffin_bulwark_r'] = '狮鹫壁垒 (R)';

        const feature = new MarketplaceShortcuts();
        expect(feature.findItemHrid('奶酪')).toBe('/items/cheese');
        expect(feature.findItemHrid('Cheese')).toBe('/items/cheese');
        // zh renders refined items with ★ while the data name carries "(R)".
        expect(feature.findItemHrid('狮鹫壁垒 ★')).toBe('/items/griffin_bulwark_r');
        expect(feature.findItemHrid('Griffin Bulwark ★')).toBe('/items/griffin_bulwark_r');
        expect(feature.findItemHrid('Unknown Item')).toBeNull();
    });
});
