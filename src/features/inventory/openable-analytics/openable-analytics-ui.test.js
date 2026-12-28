/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDeferred } from '../../../test-support/deferred.js';

function emptyAggregate() {
    return {
        eventsCount: 0,
        containersOpened: 0,
        actualValueTotal: 0,
        actualValuePartialEvents: 0,
        expectedValueTotal: 0,
        expectedValueAvailableEvents: 0,
        valuationRecordCount: 0,
        luckEligibleRecordCount: 0,
        hasImportedData: false,
        itemTotals: {},
        itemValueTotals: {},
    };
}

const mocks = vi.hoisted(() => ({
    aggregates: {},
    knownContainers: [],
    sessionContainers: [],
    importSourceKeys: [],
    importedContainerHrids: {},
    domObserverRegistrations: [],
    stateChangeCallbacks: [],
    currentCharacterName: 'Vovchigus',
    importContainersResult: { results: [], persisted: true },
    removeImportResult: true,
    resetContainerResult: true,
    resetAllResult: true,
    openingCost: { cost: 0, complete: true },
    entryKeyCost: null,
    characterLuck: null,
}));

vi.mock('../../../core/config.js', () => ({
    default: {
        COLOR_PROFIT: '#047857',
        COLOR_LOSS: '#f87171',
        COLOR_TEXT_PRIMARY: '#fff',
        COLOR_TEXT_SECONDARY: '#888',
        COLOR_ACCENT: '#22c55e',
        COLOR_INFO: '#60a5fa',
        COLOR_WARNING: '#ffa500',
        getSettingValue: vi.fn((key, defaultValue) => defaultValue),
    },
}));

vi.mock('../../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn((hrid) => ({ name: hrid.split('/').pop() })),
        getCurrentCharacterName: vi.fn(() => mocks.currentCharacterName),
    },
}));

vi.mock('../../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn((_name, classNames, callback) => {
            const registration = { classNames, callback };
            mocks.domObserverRegistrations.push(registration);
            return () => {
                mocks.domObserverRegistrations = mocks.domObserverRegistrations.filter((r) => r !== registration);
            };
        }),
    },
}));

vi.mock('./openable-analytics-modal-injector.js', () => ({ default: { initialize: vi.fn(), cleanup: vi.fn() } }));

vi.mock('./openable-analytics-import-parsers.js', () => ({
    detectImportSource: vi.fn(),
    parseEdibleExport: vi.fn(),
    parseCombatSuiteExport: vi.fn(),
}));

vi.mock('./openable-analytics-cost.js', () => ({
    calculateOpeningCost: vi.fn(() => mocks.openingCost),
    calculateEntryKeyCost: vi.fn(() => mocks.entryKeyCost),
}));

vi.mock('./openable-analytics-character.js', () => ({
    calculateCharacterLuck: vi.fn(() => mocks.characterLuck),
}));

vi.mock('./openable-analytics-data-collector.js', () => ({
    default: {
        getKnownContainers: vi.fn(() => mocks.knownContainers),
        getSessionContainers: vi.fn(() => mocks.sessionContainers),
        getSessionAggregate: vi.fn((hrid) => mocks.aggregates[hrid] || emptyAggregate()),
        getLifetimeAggregate: vi.fn((hrid) => mocks.aggregates[hrid] || emptyAggregate()),
        getLiveLifetimeAggregate: vi.fn((hrid) => mocks.aggregates[hrid] || emptyAggregate()),
        getImportSourceKeys: vi.fn(() => mocks.importSourceKeys),
        getImportedContainerHrids: vi.fn((source) => mocks.importedContainerHrids[source] || new Set()),
        onStateChange: vi.fn((cb) => {
            mocks.stateChangeCallbacks.push(cb);
            return () => {
                mocks.stateChangeCallbacks = mocks.stateChangeCallbacks.filter((c) => c !== cb);
            };
        }),
        importContainers: vi.fn(async () => mocks.importContainersResult),
        removeImport: vi.fn(async () => mocks.removeImportResult),
        resetContainer: vi.fn(async (hrid) => {
            mocks.knownContainers = mocks.knownContainers.filter((id) => id !== hrid);
            mocks.sessionContainers = mocks.sessionContainers.filter((id) => id !== hrid);
            mocks.stateChangeCallbacks.forEach((callback) => callback());
            return mocks.resetContainerResult;
        }),
        resetAll: vi.fn(async () => {
            mocks.knownContainers = [];
            mocks.sessionContainers = [];
            mocks.stateChangeCallbacks.forEach((callback) => callback());
            return mocks.resetAllResult;
        }),
    },
}));

const { default: dataManager } = await import('../../../core/data-manager.js');
const { default: openableAnalyticsDataCollector } = await import('./openable-analytics-data-collector.js');
const { detectImportSource, parseEdibleExport, parseCombatSuiteExport } =
    await import('./openable-analytics-import-parsers.js');
const {
    default: openableAnalyticsUI,
    INVENTORY_FILTER_CONTAINER_CLASS,
    INVENTORY_BUTTON_CLASS,
    NETWORTH_ICON_ROW_CLASS,
    NETWORTH_BUTTON_CLASS,
} = await import('./openable-analytics-ui.js');

function filterContainerCallbacks() {
    return mocks.domObserverRegistrations
        .filter((r) => r.classNames === INVENTORY_FILTER_CONTAINER_CLASS)
        .map((r) => r.callback);
}

function networthRowCallbacks() {
    return mocks.domObserverRegistrations
        .filter((r) => r.classNames === NETWORTH_ICON_ROW_CLASS)
        .map((r) => r.callback);
}

function networthRow() {
    const row = document.createElement('div');
    row.className = NETWORTH_ICON_ROW_CLASS;
    const toggle = document.createElement('div');
    toggle.id = 'mwi-networth-toggle';
    row.appendChild(toggle);
    document.body.appendChild(row);
    return row;
}

beforeEach(() => {
    mocks.aggregates = {
        '/items/chest': {
            eventsCount: 1,
            containersOpened: 6,
            actualValueTotal: 489000,
            actualValuePartialEvents: 0,
            expectedValueTotal: 725000,
            expectedValueAvailableEvents: 1,
            valuationRecordCount: 1,
            luckEligibleRecordCount: 1,
            hasImportedData: false,
            itemTotals: { '/items/coin': 42938, '/items/shard_of_protection': 8, '/items/pearl': 1 },
            itemValueTotals: { '/items/coin': 42938, '/items/shard_of_protection': 400000 },
        },
    };
    mocks.knownContainers = ['/items/chest'];
    mocks.sessionContainers = [];
    mocks.importSourceKeys = [];
    mocks.importedContainerHrids = {};
    mocks.domObserverRegistrations = [];
    mocks.stateChangeCallbacks = [];
    mocks.currentCharacterName = 'Vovchigus';
    mocks.importContainersResult = { results: [], persisted: true };
    mocks.removeImportResult = true;
    mocks.resetContainerResult = true;
    mocks.resetAllResult = true;
    mocks.openingCost = { cost: 0, complete: true };
    mocks.entryKeyCost = null;
    mocks.characterLuck = {
        includedCount: 2,
        excludedCount: 0,
        openings: 16,
        actualTotal: 2000,
        expectedTotal: 1500,
        luckValue: 500,
        luckPercent: 33.3,
        stdDev: 250,
        sigma: 2,
    };
    vi.clearAllMocks();
    document.body.innerHTML = '';
    // Original Storage getter (localStorage) is jsdom-provided; clear between tests.
    localStorage.clear();
    openableAnalyticsUI.cleanup();
    openableAnalyticsUI.initialize();
});

function popup() {
    return document.querySelector('.toolasha-openable-analytics-popup');
}

function accordionRow(containerHrid) {
    return [...popup().querySelectorAll('[data-container-hrid]')].find(
        (el) => el.dataset.containerHrid === containerHrid
    );
}

describe('persistent Inventory panel entry point (OA-RUNTIME-1)', () => {
    test('catches up on a target that already exists before initialize', () => {
        openableAnalyticsUI.cleanup();
        const preExisting = document.createElement('div');
        preExisting.className = INVENTORY_FILTER_CONTAINER_CLASS;
        document.body.appendChild(preExisting);

        openableAnalyticsUI.initialize();

        expect(preExisting.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('injects a button into a target that mounts later', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);

        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('multiple existing matching targets each get exactly one control', () => {
        openableAnalyticsUI.cleanup();
        const a = document.createElement('div');
        const b = document.createElement('div');
        a.className = INVENTORY_FILTER_CONTAINER_CLASS;
        b.className = INVENTORY_FILTER_CONTAINER_CLASS;
        document.body.appendChild(a);
        document.body.appendChild(b);

        openableAnalyticsUI.initialize();

        expect(a.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
        expect(b.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('does not inject a second button if one is already present (idempotent on re-render)', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);

        filterContainerCallbacks().forEach((cb) => cb(filterContainer));
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('is a real <button> with an accessible label', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        const button = filterContainer.querySelector(`.${INVENTORY_BUTTON_CLASS}`);
        expect(button.tagName).toBe('BUTTON');
        expect(button.getAttribute('aria-label')).toBe('Openable Analytics');
    });

    test('clicking the button opens Lifetime with all rows collapsed', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        filterContainer.querySelector(`.${INVENTORY_BUTTON_CLASS}`).onclick();

        expect(popup()).not.toBeNull();
        expect(popup().querySelectorAll('details[open]')).toHaveLength(0);
        expect(accordionRow('/items/chest')).toBeDefined();
    });

    test('cleanup unregisters the observer so a later re-initialize does not double-register', () => {
        openableAnalyticsUI.cleanup();
        expect(mocks.domObserverRegistrations).toHaveLength(0);
        openableAnalyticsUI.initialize();

        expect(filterContainerCallbacks()).toHaveLength(1);
        expect(networthRowCallbacks()).toHaveLength(1);
    });
});

describe('Net Worth icon row entry point', () => {
    test('mounts into an existing Net Worth icon row on initialize', () => {
        openableAnalyticsUI.cleanup();
        const row = networthRow();

        openableAnalyticsUI.initialize();

        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('mounts into a Net Worth icon row that appears later', () => {
        const row = networthRow();

        networthRowCallbacks().forEach((cb) => cb(row));

        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('re-render of the Net Worth row (fresh node via innerHTML replace) does not duplicate the button', () => {
        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));

        // Simulate networth-display.js rebuilding the row's contents in place.
        row.innerHTML = '<div id="mwi-networth-toggle"></div>';
        networthRowCallbacks().forEach((cb) => cb(row));

        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('once the Net Worth row exists, the filter-row button is not created', () => {
        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));

        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(0);
    });

    test('a pre-existing filter-row button is removed once the Net Worth row appears', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));
        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);

        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(0);
        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('falls back on a new filter row once the preferred Net Worth row disappears', () => {
        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));
        expect(row.querySelector('.' + NETWORTH_BUTTON_CLASS)).not.toBeNull();
        row.remove();
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);
    });

    test('cleanup removes an already-injected Net Worth row button', () => {
        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));
        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(1);

        openableAnalyticsUI.cleanup();

        expect(row.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`)).toHaveLength(0);
    });

    test('clicking the Net Worth row button opens Lifetime with all rows collapsed', () => {
        const row = networthRow();
        networthRowCallbacks().forEach((cb) => cb(row));

        row.querySelector(`.${NETWORTH_BUTTON_CLASS}`).onclick();

        expect(popup()).not.toBeNull();
        expect(popup().querySelectorAll('details[open]')).toHaveLength(0);
        expect(accordionRow('/items/chest')).toBeDefined();
    });
});

describe('PR667-FINAL-1: Inventory button lifecycle', () => {
    test('cleanup removes an already-injected Inventory button', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        filterContainerCallbacks().forEach((cb) => cb(filterContainer));
        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(1);

        openableAnalyticsUI.cleanup();

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(0);
    });

    test('a stale/captured observer callback invoked after cleanup cannot inject a button', () => {
        const filterContainer = document.createElement('div');
        document.body.appendChild(filterContainer);
        const staleCallbacks = filterContainerCallbacks();

        openableAnalyticsUI.cleanup();
        staleCallbacks.forEach((cb) => cb(filterContainer));

        expect(filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`)).toHaveLength(0);
    });

    test('initialize -> cleanup -> initialize produces exactly one working button, not zero and not duplicates', () => {
        const filterContainer = document.createElement('div');
        filterContainer.className = INVENTORY_FILTER_CONTAINER_CLASS;
        document.body.appendChild(filterContainer);

        openableAnalyticsUI.cleanup();
        openableAnalyticsUI.initialize();
        openableAnalyticsUI.cleanup();
        openableAnalyticsUI.initialize();

        const buttons = filterContainer.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`);
        expect(buttons).toHaveLength(1);
        buttons[0].click();
        expect(accordionRow('/items/chest')).toBeDefined();
    });
});

describe('View Analytics entry point (section 9)', () => {
    test('the injected View Analytics action opens Lifetime and scrolls the requested row into view', async () => {
        const { default: injector } = await import('./openable-analytics-modal-injector.js');
        const previous = Element.prototype.scrollIntoView;
        const scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll;
        try {
            injector.initialize.mock.lastCall[0].onViewAnalytics('/items/chest');
            const row = accordionRow('/items/chest');
            expect(row.open).toBe(true);
            expect(scroll.mock.contexts).toEqual([row]);
            expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
        } finally {
            if (previous) Element.prototype.scrollIntoView = previous;
            else delete Element.prototype.scrollIntoView;
        }
    });
});

describe('Session vs Lifetime scope (section 9)', () => {
    test('Session only lists containers that actually exist in the current in-memory Session', () => {
        mocks.sessionContainers = [];
        mocks.knownContainers = ['/items/chest'];
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.setScope('session');

        expect(popup().textContent).toContain('No tracked chest, crate, or cache openings this session.');
    });

    test('switching scope clears the expanded selection if the container does not exist in the new scope', () => {
        mocks.sessionContainers = [];
        mocks.knownContainers = ['/items/chest'];
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        openableAnalyticsUI.setScope('session');

        expect(popup().querySelectorAll('details[open]')).toHaveLength(0);
        openableAnalyticsUI.setScope('lifetime');
        expect(accordionRow('/items/chest').open).toBe(false);
    });

    test('switching scope preserves the expanded selection if the container exists in both', () => {
        mocks.sessionContainers = ['/items/chest'];
        mocks.knownContainers = ['/items/chest'];
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(accordionRow('/items/chest').querySelector('summary').textContent).toContain('×6');
        openableAnalyticsDataCollector.getSessionAggregate.mockReturnValueOnce({
            ...emptyAggregate(),
            containersOpened: 2,
        });
        openableAnalyticsUI.setScope('session');
        expect(accordionRow('/items/chest').querySelector('summary').textContent).toContain('×2');
        expect(accordionRow('/items/chest').open).toBe(true);
    });
});

describe('character-wide Luck summary', () => {
    function summary() {
        return popup().querySelector('.toolasha-openable-analytics-character');
    }

    beforeEach(() => {
        mocks.knownContainers = ['/items/chest', '/items/crate'];
    });

    test('supplies each container aggregate and shows total Luck and sigma', async () => {
        const { calculateCharacterLuck } = await import('./openable-analytics-character.js');
        mocks.aggregates['/items/crate'] = { ...emptyAggregate(), containersOpened: 10 };
        openableAnalyticsUI.showPopup();

        expect(calculateCharacterLuck).toHaveBeenCalledWith(
            mocks.knownContainers.map((containerHrid) => ({
                containerHrid,
                aggregate: mocks.aggregates[containerHrid],
            }))
        );
        expect(summary().textContent).toContain('All containers');
        expect(summary().textContent).toContain('+500');
        expect(summary().textContent).toContain('+2.00σ');
    });

    test('is not shown for a single container, which would only repeat its own row', () => {
        mocks.knownContainers = ['/items/chest'];
        openableAnalyticsUI.showPopup();

        expect(summary()).toBeNull();
    });

    test('is not shown when no container has a trustworthy Luck', () => {
        mocks.characterLuck = { ...mocks.characterLuck, includedCount: 0, luckValue: null };
        openableAnalyticsUI.showPopup();

        expect(summary()).toBeNull();
    });

    test('says how many containers were left out', () => {
        mocks.characterLuck = { ...mocks.characterLuck, excludedCount: 1 };
        openableAnalyticsUI.showPopup();

        expect(summary().textContent).toContain('1 container(s) left out');
    });

    test('leaves the sigma line out when the spread cannot be modelled', () => {
        mocks.characterLuck = { ...mocks.characterLuck, stdDev: null, sigma: null };
        openableAnalyticsUI.showPopup();

        expect(summary().textContent).not.toContain('σ');
    });
});

describe('one-open accordion behavior (section 9)', () => {
    beforeEach(() => {
        mocks.aggregates['/items/crate'] = emptyAggregate();
        mocks.knownContainers = ['/items/chest', '/items/crate'];
    });

    test('expanding a second row collapses the first', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        accordionRow('/items/crate').querySelector('summary').click();

        expect(accordionRow('/items/chest').open).toBe(false);
        expect(accordionRow('/items/crate').open).toBe(true);
    });

    test('clicking an already-expanded row collapses it and clears selection', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        accordionRow('/items/chest').querySelector('summary').click();

        expect(accordionRow('/items/chest').open).toBe(false);
        expect(openableAnalyticsUI.expandedContainer).toBeNull();
    });

    test('rows are sorted by game-native order (item sortIndex), not alphabetically or by recent activity', () => {
        const original = dataManager.getItemDetails.getMockImplementation();
        dataManager.getItemDetails.mockImplementation((hrid) => ({
            name: hrid.split('/').pop(),
            sortIndex: hrid === '/items/crate' ? 1 : 2,
        }));

        openableAnalyticsUI.showPopup();
        const names = [...popup().querySelectorAll('summary')].map((el) => el.textContent);
        // crate has the lower sortIndex, so it must lead even though "chest" < "crate" alphabetically
        expect(names[0]).toContain('crate');

        dataManager.getItemDetails.mockImplementation(original);
    });

    test('accordion rows show an item icon when the items sprite is available', () => {
        const spriteUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        spriteUse.setAttribute('href', 'https://example.com/items_sprite.svg#other_item');
        document.body.appendChild(spriteUse);

        openableAnalyticsUI.showPopup();

        const icon = accordionRow('/items/chest').querySelector('summary svg use');
        expect(icon?.getAttribute('href')).toBe('https://example.com/items_sprite.svg#chest');
    });
});

describe('unrelated live update safety (section 9)', () => {
    test('a state-change notification refreshes content without stealing the current selection', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(mocks.stateChangeCallbacks).toHaveLength(1);
        openableAnalyticsUI.popupBody.scrollTop = 135;
        mocks.aggregates['/items/chest'].containersOpened = 12;
        mocks.stateChangeCallbacks.forEach((cb) => cb());
        expect(accordionRow('/items/chest').querySelector('summary').textContent).toContain('×12');
        expect(openableAnalyticsUI.popupBody.scrollTop).toBe(135);

        expect(accordionRow('/items/chest').open).toBe(true);
    });

    test('does not refresh (or throw) when the popup is not mounted', () => {
        openableAnalyticsUI.closePopup();

        expect(mocks.stateChangeCallbacks).toHaveLength(1);
        mocks.stateChangeCallbacks[0]();
        expect(popup()).toBeNull();
        expect(openableAnalyticsDataCollector.getKnownContainers).not.toHaveBeenCalled();
    });
});

function detailValue(row, label) {
    return [...row.querySelectorAll('div')].find((el) => el.textContent === label).nextElementSibling.textContent;
}

describe('Actual/Expected/Luck detail contract (section 10)', () => {
    test('does not repeat Tracked opening events / Containers opened / Partial-data rows from the old dashboard', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(popup().textContent).not.toContain('Tracked opening events');
        expect(popup().textContent).not.toContain('Partial-data events');
        expect(popup().textContent).not.toContain('Containers opened');
    });

    test('shows Actual [Partial] and Luck as an unavailable dash when Actual is incomplete', () => {
        mocks.aggregates['/items/chest'] = {
            ...mocks.aggregates['/items/chest'],
            actualValuePartialEvents: 1,
            luckEligibleRecordCount: 0,
        };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(popup().textContent).toContain('[Partial]');
        const row = accordionRow('/items/chest');
        expect(detailValue(row, 'Luck ⓘ')).toBe('—');
        expect(row.querySelector('summary').lastElementChild.textContent).toBe('—');
    });

    test('complete Expected of exactly zero still shows an absolute Luck value, omitting only the percent', () => {
        mocks.aggregates['/items/chest'] = {
            ...mocks.aggregates['/items/chest'],
            actualValueTotal: 500,
            expectedValueTotal: 0,
            expectedValueAvailableEvents: 1,
            valuationRecordCount: 1,
            luckEligibleRecordCount: 1,
        };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        expect(detailValue(row, 'Luck ⓘ')).toBe('+500');
        expect(row.querySelector('summary').lastElementChild.textContent).toBe('+500');
        expect(row.textContent).not.toContain('%');
    });
});

describe('Profit (section 10)', () => {
    test('shows Actual minus key cost when both are fully priced', () => {
        mocks.openingCost = { cost: 60000, complete: true };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        expect(row.textContent).toContain('Profit');
        // actualValueTotal (489000) - cost (60000) = 429000
        expect(row.textContent).toContain('+429.00K');
    });

    test('shows a dash when the key cost could not be fully priced', () => {
        mocks.openingCost = { cost: 0, complete: false };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        const profitHeader = [...row.querySelectorAll('div')].find((el) => el.textContent === 'Profit');
        expect(profitHeader.nextElementSibling.textContent).toBe('—');
    });

    test('shows a dash when Actual itself is incomplete, even if the key is fully priced', () => {
        mocks.aggregates['/items/chest'] = {
            ...mocks.aggregates['/items/chest'],
            actualValuePartialEvents: 1,
        };
        mocks.openingCost = { cost: 60000, complete: true };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        const profitHeader = [...row.querySelectorAll('div')].find((el) => el.textContent === 'Profit');
        expect(profitHeader.nextElementSibling.textContent).toBe('—');
    });

    test('passes the container total opened count to the cost calculator', async () => {
        const { calculateOpeningCost } = await import('./openable-analytics-cost.js');
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(calculateOpeningCost).toHaveBeenCalledWith('/items/chest', 6);
    });
});

describe('Entry key cost / Net profit (dungeon chests)', () => {
    test('shows no Entry key cost / Net profit row for a non-dungeon container', () => {
        mocks.openingCost = { cost: 60000, complete: true };
        mocks.entryKeyCost = null;
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        expect(row.textContent).not.toContain('Entry key cost');
        expect(row.textContent).not.toContain('Net profit');
    });

    test('shows Entry key cost and Net profit (profit minus entry key cost) for a dungeon chest', () => {
        mocks.openingCost = { cost: 60000, complete: true };
        mocks.entryKeyCost = { cost: 9000, complete: true };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        expect(row.textContent).toContain('Entry key cost');
        expect(row.textContent).toContain('Net profit');
        // profit = actualValueTotal (489000) - openingCost (60000) = 429000
        // netProfit = profit - entryKeyCost (9000) = 420000
        expect(detailValue(row, 'Entry key cost')).toBe('9.00K');
        expect(row.textContent).toContain('+420.00K');
    });

    test('shows a dash for Net profit when the entry key could not be fully priced', () => {
        mocks.openingCost = { cost: 60000, complete: true };
        mocks.entryKeyCost = { cost: 0, complete: false };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const row = accordionRow('/items/chest');
        const netProfitHeader = [...row.querySelectorAll('div')].find((el) => el.textContent === 'Net profit');
        expect(netProfitHeader.nextElementSibling.textContent).toBe('—');
    });

    test('passes the container total opened count to the entry key cost calculator', async () => {
        const { calculateEntryKeyCost } = await import('./openable-analytics-cost.js');
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(calculateEntryKeyCost).toHaveBeenCalledWith('/items/chest', 6);
    });
});

describe('Loot table (section 11)', () => {
    test('renamed from "Aggregated Item Outcomes" to "Loot"', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(popup().textContent).toContain('Loot');
        expect(popup().textContent).not.toContain('Aggregated Item Outcomes');
    });

    test('a resolved positive value sorts before a resolved zero, which sorts before an unavailable value', () => {
        mocks.aggregates['/items/chest'] = {
            ...emptyAggregate(),
            itemTotals: { '/items/a': 1, '/items/b': 1, '/items/c': 1 },
            itemValueTotals: { '/items/a': 0, '/items/b': 100 },
        };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const rows = [...accordionRow('/items/chest').querySelectorAll('table tr')].slice(1); // skip header
        expect(rows[0].textContent).toContain('b'); // positive value first
        expect(rows[1].textContent).toContain('a'); // known zero second
        expect(rows[2].textContent).toContain('c'); // unavailable last
    });

    test('unavailable value renders as a dash, not N/A', () => {
        mocks.aggregates['/items/chest'] = {
            ...emptyAggregate(),
            itemTotals: { '/items/mystery': 1 },
            itemValueTotals: {},
        };
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        expect(accordionRow('/items/chest').querySelector('tr:last-child td:last-child').textContent).toBe('—');
    });
});

describe('Manage Data (section 14)', () => {
    test('is collapsed by default', () => {
        openableAnalyticsUI.showPopup();

        expect(popup().querySelector('.toolasha-openable-analytics-manage-data').open).toBe(false);
    });

    test('lists each import source with a Remove Import action', () => {
        mocks.importSourceKeys = ['import:edible'];
        openableAnalyticsUI.showPopup();
        popup().querySelector('.toolasha-openable-analytics-manage-data summary').click();

        expect(popup().textContent).toContain('Edible Tools');
        expect(popup().textContent).toContain('Remove Import');
    });

    test('Delete Container action only appears when a container is currently expanded', () => {
        openableAnalyticsUI.showPopup(); // nothing expanded

        expect(popup().textContent).not.toMatch(/Delete .* Data/);

        accordionRow('/items/chest').querySelector('summary').click();
        expect(popup().textContent).toMatch(/Delete .* Data/);
    });

    test('removeImport keeps the popup open and shows a status message', async () => {
        openableAnalyticsDataCollector.removeImport.mockImplementationOnce(async () => {
            mocks.importSourceKeys = [];
            return true;
        });
        mocks.importSourceKeys = ['import:edible'];
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        await openableAnalyticsUI.handleRemoveImport('import:edible');

        expect(popup()).not.toBeNull();
        expect(openableAnalyticsDataCollector.removeImport).toHaveBeenCalledWith('import:edible');
        expect(popup().textContent).toContain('Removed Edible Tools import.');
        expect(popup().textContent).not.toContain('Remove Import');
    });

    test('Delete All uses native confirm() and does not silently close the popup', async () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup();

        await openableAnalyticsUI.handleDeleteAll();

        expect(confirmSpy).toHaveBeenCalled();
        expect(popup()).not.toBeNull();
        expect(openableAnalyticsDataCollector.resetAll).toHaveBeenCalledOnce();
        expect(accordionRow('/items/chest')).toBeUndefined();
    });

    test('Delete All does nothing when confirm() is declined', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(false);

        await openableAnalyticsUI.handleDeleteAll();

        expect(openableAnalyticsDataCollector.resetAll).not.toHaveBeenCalled();
    });
});

afterEach(() => vi.restoreAllMocks());
describe('PR667-FINAL-2: destructive reset failure visibility', () => {
    test('resetContainer() returning false produces a visible failure state', async () => {
        mocks.resetContainerResult = false;
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        await openableAnalyticsUI.handleDeleteContainer('/items/chest');
        expect(openableAnalyticsDataCollector.resetContainer).toHaveBeenCalledWith('/items/chest');
        expect(accordionRow('/items/chest')).toBeUndefined();
        expect(popup().textContent).toContain('Could not save this deletion');
    });

    test('resetAll() returning false produces a visible failure state', async () => {
        mocks.resetAllResult = false;
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        await openableAnalyticsUI.handleDeleteAll();

        expect(popup().textContent).toContain('Could not save this deletion');
    });

    test('a successful container deletion does not show a false error', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        await openableAnalyticsUI.handleDeleteContainer('/items/chest');

        expect(openableAnalyticsDataCollector.resetContainer).toHaveBeenCalledWith('/items/chest');
        expect(accordionRow('/items/chest')).toBeUndefined();
        expect(popup().textContent).not.toContain('Could not save this deletion');
    });

    test('a successful Delete All does not show a false error', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        await openableAnalyticsUI.handleDeleteAll();

        expect(openableAnalyticsDataCollector.resetAll).toHaveBeenCalledOnce();
        expect(accordionRow('/items/chest')).toBeUndefined();
        expect(popup().textContent).not.toContain('Could not save this deletion');
    });

    test('closing the popup during a failed async container delete does not recreate/reopen it', async () => {
        const saving = createDeferred();
        openableAnalyticsDataCollector.resetContainer.mockReturnValueOnce(saving.promise);
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });

        const pending = openableAnalyticsUI.handleDeleteContainer('/items/chest');
        expect(openableAnalyticsDataCollector.resetContainer).toHaveBeenCalledWith('/items/chest');
        expect(accordionRow('/items/chest').querySelector('button').disabled).toBe(true);
        openableAnalyticsUI.closePopup();
        saving.resolve(false);
        await pending;

        expect(popup()).toBeNull();
    });
});

describe('PR667-FINAL-3: Edible ownership mismatch is shown in the UI, not only Combat Suite', () => {
    test('an Edible import with ownerMismatch: true shows the same warning wording as Combat Suite', () => {
        parseEdibleExport.mockReturnValue({
            status: 'ready',
            containers: [{ containerHrid: '/items/chest', containerCount: 5, itemTotals: {} }],
            warnings: [],
            ownerName: 'SomeoneElse',
            ownerMismatch: true,
        });
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        openableAnalyticsUI.beginImport('{"Chest_Open_Data":{}}', 'edible');

        expect(popup().textContent).toContain('does not match the current character');
    });
});

describe('async mutation safety (section 24)', () => {
    test.each([true, false])('Delete All cannot resurrect a closed popup after resolving %s', async (persisted) => {
        const saving = createDeferred();
        openableAnalyticsDataCollector.resetAll.mockReturnValueOnce(saving.promise);
        openableAnalyticsUI.showPopup();
        vi.spyOn(window, 'confirm').mockReturnValue(true);

        const pending = openableAnalyticsUI.handleDeleteAll();
        expect(openableAnalyticsDataCollector.resetAll).toHaveBeenCalledOnce();
        openableAnalyticsUI.closePopup();
        saving.resolve(persisted);
        await pending;

        expect(popup()).toBeNull();
    });

    test('handleConfirmImport does not reopen a closed popup after its await', async () => {
        const saving = createDeferred();
        openableAnalyticsDataCollector.importContainers.mockReturnValueOnce(saving.promise);
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.pendingImport = {
            totalOpenings: 1,
            prefixedSource: 'import:edible',
            containers: [{ containerHrid: '/items/chest', containerCount: 1, itemTotals: {} }],
            warnings: [],
        };

        const pending = openableAnalyticsUI.handleConfirmImport();
        expect(openableAnalyticsDataCollector.importContainers).toHaveBeenCalledWith(
            'import:edible',
            expect.any(Array)
        );
        openableAnalyticsUI.closePopup();
        saving.resolve({ persisted: true });
        await pending;

        expect(popup()).toBeNull();
    });
});

describe('import auto-detect and preflight (sections 16, 21)', () => {
    test('an unsupported/unparseable paste shows an inline error, not a thrown exception', () => {
        detectImportSource.mockReturnValue({ source: null, error: 'Not a supported format.' });
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        expect(() => openableAnalyticsUI.beginImport('not json')).not.toThrow();
        expect(popup().textContent).toContain('Not a supported format.');
    });

    test.each([
        ['Import', false, false],
        ['Replace Import…', true, false],
        ['Import', false, true],
    ])('offers %s and checks overlap (same source %s, live %s)', (action, same, live) => {
        detectImportSource.mockReturnValue({ source: 'mwi-combat-suite' });
        parseCombatSuiteExport.mockReturnValue({
            status: 'ready',
            containers: [{ containerHrid: '/items/chest', containerCount: 5, itemTotals: {} }],
            warnings: [],
        });
        mocks.importSourceKeys = same ? ['import:mwi-combat-suite'] : [];
        mocks.importedContainerHrids['import:mwi-combat-suite'] = new Set(['/items/chest']);
        mocks.aggregates['/items/chest'] = { ...emptyAggregate(), eventsCount: live ? 3 : 0 };
        openableAnalyticsUI.showPopup();
        popup().querySelector('.toolasha-openable-analytics-manage-data summary').click();
        openableAnalyticsUI.beginImport('{"chests":{}}');
        const control = [...popup().querySelectorAll('button')].find((button) => button.textContent === action);
        expect(control.disabled).toBe(false);
        expect(popup().textContent.includes('cannot be reliably deduplicated')).toBe(live);
    });

    test('a valid-empty export shows a no-op status message', () => {
        detectImportSource.mockReturnValue({ source: 'edible' });
        parseEdibleExport.mockReturnValue({
            status: 'empty',
            message: 'No opening history found in this export. Existing import was not changed.',
            containers: [],
            warnings: [],
        });
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.manageDataOpen = true;
        openableAnalyticsUI.renderBody();

        openableAnalyticsUI.beginImport('{"Chest_Open_Data":{}}');

        expect(popup().textContent).toContain('Existing import was not changed');
    });

    test('FileReader failure shows an inline error and leaves the expanded container intact', () => {
        openableAnalyticsUI.showPopup({ containerHrid: '/items/chest' });
        popup().querySelector('.toolasha-openable-analytics-manage-data summary').click();
        const input = popup().querySelector('input[type="file"]');
        const file = new File(['{}'], 'import.json');
        Object.defineProperty(input, 'files', { value: [file] });
        const read = vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function () {
            this.dispatchEvent(new Event('error'));
        });
        input.dispatchEvent(new Event('change'));
        expect(read).toHaveBeenCalledWith(file);
        expect(accordionRow('/items/chest').open).toBe(true);
        expect(openableAnalyticsDataCollector.importContainers).not.toHaveBeenCalled();
        expect(popup().textContent).toContain('Could not read the selected file.');
    });
});

describe('character lifecycle (section 8)', () => {
    test('cleanup removes the popup and persistent entry point observer registration', () => {
        openableAnalyticsUI.showPopup();
        expect(popup()).not.toBeNull();

        openableAnalyticsUI.cleanup();

        expect(popup()).toBeNull();
        expect(mocks.domObserverRegistrations).toHaveLength(0);
        expect(mocks.stateChangeCallbacks).toHaveLength(0);
    });

    test('a stale onStateChange callback from before cleanup cannot refresh/reopen after cleanup', () => {
        openableAnalyticsUI.showPopup();
        const staleCallbacks = [...mocks.stateChangeCallbacks];

        openableAnalyticsUI.cleanup();

        expect(() => staleCallbacks.forEach((cb) => cb())).not.toThrow();
        expect(popup()).toBeNull();
    });

    test('character A ON -> B OFF -> A ON: a fresh initialize starts with a clean, non-mounted popup', () => {
        openableAnalyticsUI.showPopup();
        openableAnalyticsUI.cleanup(); // switch to B, feature off

        openableAnalyticsUI.initialize(); // switch back to A
        expect(popup()).toBeNull();
    });
});
