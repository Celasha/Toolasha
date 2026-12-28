/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDeferred } from '../../../test-support/deferred.js';

const mocks = vi.hoisted(() => ({
    registrations: [],
    latestRecord: null,
    lifetimeAggregate: null,
    isMonetaryRewardModal: vi.fn(() => true),
    settings: { openableAnalytics_sidePanel: true },
    openingCost: { cost: 0, complete: true },
    entryKeyCost: null,
    incomeStdDev: 100,
    onUpdateCallback: null,
    itemsSpriteUrl: 'https://example.com/items-sprite.svg',
}));

vi.mock('../../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn((_name, classNames, callback) => {
            const registration = { classNames, callback };
            mocks.registrations.push(registration);
            return () => {
                mocks.registrations = mocks.registrations.filter((r) => r !== registration);
            };
        }),
    },
}));

vi.mock('../../../core/config.js', () => ({
    default: {
        COLOR_PROFIT: '#047857',
        COLOR_LOSS: '#f87171',
        COLOR_WARNING: '#ffa500',
        COLOR_TEXT_SECONDARY: '#888888',
        COLOR_TEXT_PRIMARY: '#ffffff',
        Z_FLOATING_PANEL: 1100,
        getSetting: vi.fn((key) => mocks.settings[key]),
    },
}));

vi.mock('../../../core/data-manager.js', () => ({
    default: { getItemDetails: vi.fn() },
}));

vi.mock('../../market/expected-value-calculator.js', () => ({
    default: { getDropBreakdown: vi.fn(() => []) },
}));

vi.mock('./openable-analytics-data-collector.js', () => ({
    default: {
        getLatestRecord: vi.fn(() => mocks.latestRecord),
        getLifetimeAggregate: vi.fn(() => mocks.lifetimeAggregate),
        onUpdate: vi.fn((callback) => {
            mocks.onUpdateCallback = callback;
            return () => {
                mocks.onUpdateCallback = null;
            };
        }),
    },
}));

vi.mock('./openable-analytics-modal-injector.js', () => ({
    isMonetaryRewardModal: (...args) => mocks.isMonetaryRewardModal(...args),
    MODAL_CONTENT_CLASS: 'Inventory_modalContent',
}));

vi.mock('./openable-analytics-cost.js', () => ({
    calculateOpeningCost: vi.fn(() => mocks.openingCost),
    calculateEntryKeyCost: vi.fn(() => mocks.entryKeyCost),
}));

vi.mock('./openable-analytics-variance.js', () => ({
    calculateIncomeStdDev: vi.fn(() => mocks.incomeStdDev),
}));

vi.mock('../../../utils/asset-manifest.js', () => ({
    default: { getSpriteUrl: vi.fn(async () => mocks.itemsSpriteUrl) },
}));

const { default: openableAnalyticsSidePanel, PANEL_ID } = await import('./openable-analytics-side-panel.js');
const { default: assetManifest } = await import('../../../utils/asset-manifest.js');
const { default: dataManager } = await import('../../../core/data-manager.js');
const { default: expectedValueCalculator } = await import('../../market/expected-value-calculator.js');

function monetaryRecord(overrides = {}) {
    return {
        containerHrid: '/items/chest',
        containerCount: 6,
        gainedItems: [{ itemHrid: '/items/coin', count: 100 }],
        actualValue: 1470000,
        actualValueComplete: true,
        expectedValue: 1200000,
        expectedValueAvailable: true,
        expectedValueComplete: true,
        luckValue: 270000,
        luckPercent: 22.5,
        ...overrides,
    };
}

function buildModal({ left = 500, top = 100 } = {}) {
    const container = document.createElement('div');
    container.className = 'Inventory_modalContent__3ObSx';
    document.body.appendChild(container);
    container.getBoundingClientRect = () => ({ left, top, right: left + 300, bottom: top + 400, width: 300 });
    return container;
}

function fooDrop() {
    return {
        itemHrid: '/items/foo',
        itemName: 'Foo',
        dropRate: 0.5,
        avgCount: 2,
        priceEach: 100,
        expectedValue: 100,
        hasPriceData: true,
    };
}
function currentStat(panel, label) {
    const card = panel.firstElementChild;
    return [...card.querySelectorAll('div')].find((el) => el.textContent === label).nextElementSibling.textContent;
}

afterEach(() => openableAnalyticsSidePanel.cleanup());
beforeEach(() => {
    mocks.registrations = [];
    mocks.latestRecord = monetaryRecord();
    mocks.lifetimeAggregate = {
        containersOpened: 0,
        actualValueTotal: 0,
        actualValuePartialEvents: 0,
        expectedValueTotal: 0,
        expectedValueAvailableEvents: 0,
        expectedValuePartialEvents: 0,
        valuationRecordCount: 0,
        luckEligibleRecordCount: 0,
        eventsCount: 0,
        hasImportedData: false,
    };
    mocks.isMonetaryRewardModal.mockReturnValue(true);
    mocks.settings = { openableAnalytics_sidePanel: true };
    mocks.openingCost = { cost: 0, complete: true };
    mocks.entryKeyCost = null;
    mocks.incomeStdDev = 100;
    dataManager.getItemDetails.mockReset();
    expectedValueCalculator.getDropBreakdown.mockReset().mockReturnValue([]);
    document.body.innerHTML = '';
    openableAnalyticsSidePanel.cleanup();
    openableAnalyticsSidePanel.initialize();
});

function modalCallback() {
    return mocks.registrations.find((r) => r.classNames === 'Inventory_modalContent').callback;
}

describe('OpenableAnalyticsSidePanel', () => {
    test('renders a Current and History card into a body-appended panel for a monetary reward modal', () => {
        const modal = buildModal();
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        expect(panel).not.toBeNull();
        expect(panel.parentElement).toBe(document.body);
        expect(panel.textContent).toContain('Current');
        expect(panel.textContent).toContain('History');
    });

    test('does not render anything for a non-monetary modal (e.g. a buff-only opening)', () => {
        mocks.isMonetaryRewardModal.mockReturnValue(false);
        const modal = buildModal();
        modalCallback()(modal);

        expect(document.getElementById(PANEL_ID)).toBeNull();
    });

    test('does not render anything when the side-panel setting is disabled', () => {
        mocks.settings.openableAnalytics_sidePanel = false;
        const modal = buildModal();
        modalCallback()(modal);

        expect(document.getElementById(PANEL_ID)).toBeNull();
    });

    test('removes an existing panel when the modal stops being a monetary reward (e.g. re-rendered as buff-only)', () => {
        const modal = buildModal();
        modalCallback()(modal);
        expect(document.getElementById(PANEL_ID)).not.toBeNull();

        mocks.isMonetaryRewardModal.mockReturnValue(false);
        modalCallback()(modal);

        expect(document.getElementById(PANEL_ID)).toBeNull();
    });

    test('always anchors to the left of the modal when there is room', () => {
        const modal = buildModal({ left: 500 });
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        Object.defineProperty(panel, 'scrollWidth', { value: 280 });
        openableAnalyticsSidePanel.positionPanel(panel, modal);
        expect(panel.style.width).toBe('280px');
        expect(panel.style.top).toBe('100px');
        expect(panel.style.left).toBe('212px');
    });

    test('shrinks the panel width rather than flipping to the right when the modal is near the left edge', () => {
        const modal = buildModal({ left: 50 });
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        // available room = 50 - 8(gap) - 10(margin) = 32, clamped up to MIN_PANEL_WIDTH (150)
        expect(panel.style.width).toBe('150px');
        expect(parseFloat(panel.style.left)).toBe(10); // clamped to the viewport margin, never negative
    });

    test('cleanup removes any rendered panel and stops watching', () => {
        const modal = buildModal();
        modalCallback()(modal);
        expect(document.getElementById(PANEL_ID)).not.toBeNull();

        openableAnalyticsSidePanel.cleanup();
        expect(mocks.registrations).toHaveLength(0);
        expect(mocks.onUpdateCallback).toBeNull();

        expect(document.getElementById(PANEL_ID)).toBeNull();
    });

    test('the close button removes the panel, and a data refresh does not bring it back', () => {
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('#' + PANEL_ID + ' [data-close-panel]').click();
        expect(document.getElementById(PANEL_ID)).toBeNull();

        mocks.onUpdateCallback();
        expect(document.getElementById(PANEL_ID)).toBeNull();
    });

    test('the panel shows again for the next opening after it was closed', () => {
        const modal = buildModal();
        modalCallback()(modal);
        document.querySelector('#' + PANEL_ID + ' [data-close-panel]').click();

        mocks.latestRecord = monetaryRecord();
        modalCallback()(modal);

        expect(document.getElementById(PANEL_ID)).not.toBeNull();
    });

    test('TLA-071: a modal hidden via CSS instead of being removed from the DOM is still cleaned up, via the periodic poll', () => {
        vi.useFakeTimers();
        try {
            const modal = buildModal();
            modalCallback()(modal);
            expect(document.getElementById(PANEL_ID)).not.toBeNull();

            // Modal stays in the DOM (no childList mutation ever fires) but is hidden in place -
            // the MutationObserver fast path can never catch this, only the poll safety net.
            modal.style.display = 'none';
            vi.advanceTimersByTime(1000);

            expect(document.getElementById(PANEL_ID)).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    test('TLA-071: the visibility poll is stopped once the panel is removed, so it never fires again', () => {
        vi.useFakeTimers();
        try {
            const modal = buildModal();
            modalCallback()(modal);
            expect(vi.getTimerCount()).toBeGreaterThan(0);

            mocks.isMonetaryRewardModal.mockReturnValue(false);
            modalCallback()(modal);
            expect(document.getElementById(PANEL_ID)).toBeNull();

            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('OpenableAnalyticsSidePanel entry key cost / net profit', () => {
    test('shows no Entry key cost / Net profit rows for a non-dungeon container', () => {
        mocks.openingCost = { cost: 100, complete: true };
        mocks.entryKeyCost = null;
        const modal = buildModal();
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        expect(panel.textContent).not.toContain('Entry key cost');
        expect(panel.textContent).not.toContain('Net profit');
    });

    test('shows Entry key cost and Net profit (profit minus entry key cost) for a dungeon chest', () => {
        mocks.latestRecord = monetaryRecord({ actualValue: 600, containerCount: 1 });
        mocks.openingCost = { cost: 100, complete: true };
        mocks.entryKeyCost = { cost: 50, complete: true };
        const modal = buildModal();
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        expect(currentStat(panel, 'Entry key cost')).toBe('50');
        expect(currentStat(panel, 'Net profit')).toBe('+450');
    });

    test('Net profit is unavailable when the entry key price cannot be resolved', () => {
        mocks.latestRecord = monetaryRecord({ actualValue: 600, containerCount: 1 });
        mocks.openingCost = { cost: 100, complete: true };
        mocks.entryKeyCost = { cost: 0, complete: false };
        const modal = buildModal();
        modalCallback()(modal);

        const panel = document.getElementById(PANEL_ID);
        expect(panel.textContent).toContain('Entry key cost');
        expect(currentStat(panel, 'Net profit')).toBe('—');
    });
});

describe('OpenableAnalyticsSidePanel expandable breakdown rows', () => {
    test('clicking "Expected income" toggles its drop breakdown open and closed', () => {
        expectedValueCalculator.getDropBreakdown.mockReturnValue([fooDrop()]);
        const modal = buildModal();
        modalCallback()(modal);

        const toggle = document.querySelector('[data-toggle-key="current-expected"]');
        const content = document.querySelector('[data-content-key="current-expected"]');
        expect(toggle).not.toBeNull();
        expect(content.style.display).toBe('none');

        toggle.click();
        expect(content.style.display).toBe('block');
        expect(content.textContent).toContain('Foo');

        toggle.click();
        expect(content.style.display).toBe('none');
    });

    test('"Expected income" breakdown is priced on the same basis as the Expected income total (allowIndirect)', () => {
        mocks.settings.expectedValue_otherSideFallback = false;
        mocks.settings.openableAnalytics_valueUntradeables = true;
        expectedValueCalculator.getDropBreakdown.mockReturnValue([fooDrop()]);
        const modal = buildModal();
        modalCallback()(modal);

        const toggle = document.querySelector('[data-toggle-key="current-expected"]');
        toggle.click();

        expect(expectedValueCalculator.getDropBreakdown).toHaveBeenCalledWith('/items/chest', {
            allowIndirect: true,
            allowOtherSide: false,
        });
        expect(expectedValueCalculator.getDropBreakdown).toHaveBeenCalledTimes(1);
        expect(document.querySelector('[data-content-key="current-expected"]').textContent).toContain('600');
    });

    test('"Expected income" breakdown merges multiple drop-table rows for the same item into one', () => {
        expectedValueCalculator.getDropBreakdown.mockReturnValue([
            fooDrop(),
            {
                itemHrid: '/items/foo',
                itemName: 'Foo',
                dropRate: 0.1,
                avgCount: 1,
                priceEach: 100,
                expectedValue: 25,
                hasPriceData: true,
            },
        ]);
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-expected"]').click();
        const content = document.querySelector('[data-content-key="current-expected"]');

        expect(content.textContent.match(/Foo/g)).toHaveLength(1);
        // monetaryRecord() defaults containerCount to 6; merged expectedValue (100 + 25) × 6 = 750.
        expect(content.textContent).toContain('750');
    });

    test('"Income" is expandable on both Current (per-opening) and History (cumulative lifetime)', () => {
        mocks.latestRecord = monetaryRecord({
            actualValueBreakdown: [{ itemHrid: '/items/foo', count: 3, value: 300, resolved: true }],
        });
        mocks.lifetimeAggregate = {
            ...mocks.lifetimeAggregate,
            itemTotals: { '/items/foo': 12 },
            itemValueTotals: { '/items/foo': 1200 },
        };
        dataManager.getItemDetails.mockReturnValue({ name: 'Foo' });
        const modal = buildModal();
        modalCallback()(modal);

        const currentToggle = document.querySelector('[data-toggle-key="current-income"]');
        expect(currentToggle).not.toBeNull();
        const sibling = document.querySelector('[data-content-key="history-income"]');
        expect(sibling.style.display).toBe('none');
        currentToggle.click();
        expect(sibling.style.display).toBe('none');
        const currentContent = document.querySelector('[data-content-key="current-income"]');
        expect(currentContent.style.display).toBe('block');
        expect(currentContent.textContent).toContain('300');
        expect(currentContent.textContent).toContain('Foo');
        expect(currentContent.textContent).toContain('this opening');

        const historyToggle = document.querySelector('[data-toggle-key="history-income"]');
        expect(historyToggle).not.toBeNull();
        historyToggle.click();
        const historyContent = document.querySelector('[data-content-key="history-income"]');
        expect(historyContent.style.display).toBe('block');
        expect(currentContent.style.display).toBe('block');
        expect(historyContent.textContent).toContain('Foo');
        expect(historyContent.textContent).toContain('×12');
        expect(historyContent.textContent).toContain('lifetime openings');
    });

    test('History Income breakdown flags an item that has never been resolved to a price', () => {
        mocks.lifetimeAggregate = {
            ...mocks.lifetimeAggregate,
            itemTotals: { '/items/mystery': 5 },
            itemValueTotals: {},
        };
        dataManager.getItemDetails.mockReturnValue({ name: 'Mystery Item' });
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="history-income"]').click();
        const content = document.querySelector('[data-content-key="history-income"]');
        expect(content.style.display).toBe('block');
        expect(content.textContent).toContain('Mystery Item');
        expect(content.textContent).toContain('no price yet');
    });

    test('an unpriced item in the Income breakdown is flagged instead of silently shown as priced', () => {
        mocks.latestRecord = monetaryRecord({
            actualValueBreakdown: [{ itemHrid: '/items/mystery', count: 1, value: 0, resolved: false }],
        });
        dataManager.getItemDetails.mockReturnValue({ name: 'Mystery Item' });
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-income"]').click();
        const content = document.querySelector('[data-content-key="current-income"]');
        expect(content.style.display).toBe('block');
        expect(content.textContent).toContain('Mystery Item');
        expect(content.textContent).toContain('no price yet');
    });

    test('expanded state survives a full re-render triggered by a data refresh', () => {
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-expected"]').click();
        expect(document.querySelector('[data-content-key="current-expected"]').style.display).toBe('block');

        mocks.latestRecord = monetaryRecord({ containerCount: 8 });
        expectedValueCalculator.getDropBreakdown.mockReturnValue([fooDrop()]);
        mocks.onUpdateCallback();
        expect(document.querySelector('[data-content-key="current-expected"]').textContent).toContain('800');

        expect(document.querySelector('[data-content-key="current-expected"]').style.display).toBe('block');
    });
});

describe('OpenableAnalyticsSidePanel item icons', () => {
    test('renders an item icon next to each row in the Expected income breakdown', async () => {
        expectedValueCalculator.getDropBreakdown.mockReturnValue([fooDrop()]);
        await assetManifest.getSpriteUrl.mock.results.at(-1).value;
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-expected"]').click();
        const content = document.querySelector('[data-content-key="current-expected"]');
        const use = content.querySelector('svg use');
        expect(use.getAttribute('href')).toBe(`${mocks.itemsSpriteUrl}#foo`);
    });

    test('renders an item icon next to each row in the Income breakdown', async () => {
        mocks.latestRecord = monetaryRecord({
            actualValueBreakdown: [{ itemHrid: '/items/foo', count: 3, value: 300, resolved: true }],
        });
        dataManager.getItemDetails.mockReturnValue({ name: 'Foo' });
        await assetManifest.getSpriteUrl.mock.results.at(-1).value;
        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-income"]').click();
        const content = document.querySelector('[data-content-key="current-income"]');
        const use = content.querySelector('svg use');
        expect(use.getAttribute('href')).toBe(`${mocks.itemsSpriteUrl}#foo`);
    });

    test('renders icons automatically only after the pending manifest resolves', async () => {
        expectedValueCalculator.getDropBreakdown.mockReturnValue([fooDrop()]);
        const sprite = createDeferred();
        openableAnalyticsSidePanel.cleanup();
        assetManifest.getSpriteUrl.mockReturnValueOnce(sprite.promise);
        openableAnalyticsSidePanel.initialize();

        const modal = buildModal();
        modalCallback()(modal);

        document.querySelector('[data-toggle-key="current-expected"]').click();
        const content = document.querySelector('[data-content-key="current-expected"]');
        expect(content.querySelector('svg')).toBeNull();
        expect(content.textContent).toContain('Foo');
        sprite.resolve(mocks.itemsSpriteUrl);
        await sprite.promise;
        expect(document.querySelector('[data-content-key="current-expected"] use').getAttribute('href')).toBe(
            mocks.itemsSpriteUrl + '#foo'
        );
    });
});
