// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const {
    fakeDataManager,
    mockOnClass,
    mockCalculateOfflineEconomics,
    mockGetItemDetails,
    settingValues,
    settingChangeCallbacks,
} = vi.hoisted(() => {
    const listeners = new Map();
    return {
        settingValues: { offlineProgressEconomics: true, profitCalc_pricingMode: 'hybrid' },
        settingChangeCallbacks: new Map(),
        mockGetItemDetails: vi.fn(() => null),
        mockCalculateOfflineEconomics: vi.fn(),
        mockOnClass: vi.fn(),
        fakeDataManager: {
            characterData: null,
            on: (event, handler) => {
                if (!listeners.has(event)) listeners.set(event, new Set());
                listeners.get(event).add(handler);
            },
            off: (event, handler) => {
                listeners.get(event)?.delete(handler);
            },
            emit: (event, data) => {
                for (const handler of Array.from(listeners.get(event) || [])) handler(data);
            },
            listenerCount: (event) => listeners.get(event)?.size || 0,
        },
    };
});

vi.mock('../../core/data-manager.js', () => ({
    default: Object.assign(fakeDataManager, { getItemDetails: mockGetItemDetails }),
}));
vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn((key) => settingValues[key] ?? true),
        getSettingValue: vi.fn((key, def) => settingValues[key] ?? def),
        getPricingModeLabel: vi.fn(() => 'Buy: Ask / Sell: Ask'),
        onSettingChange: (key, cb) => {
            if (!settingChangeCallbacks.has(key)) settingChangeCallbacks.set(key, new Set());
            settingChangeCallbacks.get(key).add(cb);
        },
        offSettingChange: (key, cb) => {
            settingChangeCallbacks.get(key)?.delete(cb);
        },
    },
}));
vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: mockOnClass.mockImplementation(() => vi.fn()),
    },
}));
vi.mock('../../utils/offline-economics-calculator.js', () => ({
    calculateOfflineEconomics: mockCalculateOfflineEconomics,
}));
vi.mock('../../utils/market-data.js', () => ({ formatPrice: vi.fn((n) => String(Math.round(n))) }));

let capturedCleanupCallback = null;
vi.mock('../../utils/dom-observer-helpers.js', () => ({
    createMutationWatcher: vi.fn((_el, callback) => {
        capturedCleanupCallback = callback;
        return vi.fn();
    }),
}));

import offlineProgressEconomics, { buildBlock } from './offline-progress-economics.js';

function buildModalNode() {
    const modalContent = document.createElement('div');
    modalContent.className = 'OfflineProgressModal_modalContent__3ZsUb';
    modalContent.innerHTML = `
        <div class="OfflineProgressModal_header__3HqPY">Welcome Back!</div>
        <div class="OfflineProgressModal_itemList__26h-Y">
            <div class="OfflineProgressModal_offlineProgress__3P0VR">
                <div class="OfflineProgressModal_label__2HwFG">Offline duration</div>
                <div>3h 0m</div>
            </div>
        </div>
    `;
    document.body.appendChild(modalContent);
    return modalContent;
}

const SAMPLE_ECONOMICS = {
    revenue: 100,
    cost: 20,
    profit: 80,
    revenuePerDay: 300,
    costPerDay: 60,
    profitPerDay: 240,
    durationSeconds: 28800,
    isPartial: false,
    unvaluedItems: [],
    lines: [],
};

function triggerCharacterInitialized(overrides = {}) {
    fakeDataManager.emit('character_initialized', {
        offlineItems: [{ itemHrid: '/items/cheese', enhancementLevel: 0, offlineCount: 10 }],
        currentTimestamp: '2026-08-19T12:00:00.000Z',
        character: { lastOfflineTime: '2026-08-19T04:00:00.000Z' },
        ...overrides,
    });
}

describe('offline-progress-economics', () => {
    beforeEach(() => {
        settingValues.offlineProgressEconomics = true;
        settingValues.profitCalc_pricingMode = 'hybrid';
        mockCalculateOfflineEconomics.mockReset().mockReturnValue(SAMPLE_ECONOMICS);
        mockGetItemDetails.mockReset().mockReturnValue(null);
        mockOnClass.mockClear();
        fakeDataManager.characterData = null;
        capturedCleanupCallback = null;
    });

    afterEach(() => {
        offlineProgressEconomics.disable();
        document.body.innerHTML = '';
    });

    test('injects the economics block after character_initialized delivers offline items and the modal mounts', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();

        const modalNode = buildModalNode();
        const onClassCallback = mockOnClass.mock.calls[0][2];
        onClassCallback(modalNode);

        const block = document.querySelector('#mwi-offline-economics');
        expect(block).not.toBeNull();
        expect(block.previousElementSibling.className).toContain('OfflineProgressModal_itemList');
    });

    test('catches up on offline data cached before initialize() ran (the real-world boot order)', () => {
        // dataManager's own character_initialized handler already fired and cached the payload
        // via `characterData` before this feature's own (featureRegistry-gated) initialize()
        // call ever subscribed - initialize() must not rely solely on catching the live event.
        fakeDataManager.characterData = {
            offlineItems: [{ itemHrid: '/items/cheese', enhancementLevel: 0, offlineCount: 10 }],
            currentTimestamp: '2026-08-19T12:00:00.000Z',
            character: { lastOfflineTime: '2026-08-19T04:00:00.000Z' },
        };

        offlineProgressEconomics.initialize();

        const modalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](modalNode);

        expect(document.querySelector('#mwi-offline-economics')).not.toBeNull();
    });

    test('catches up on a native modal that was already mounted before initialize() ran (real-world boot order, no manual mockOnClass trigger)', () => {
        // The native modal renders from the same event this feature's own initialize() is
        // chained behind, so it is very likely already in the DOM by the time domObserver.onClass
        // gets registered - that watcher only reacts to *future* insertions.
        fakeDataManager.characterData = {
            offlineItems: [{ itemHrid: '/items/cheese', enhancementLevel: 0, offlineCount: 10 }],
            currentTimestamp: '2026-08-19T12:00:00.000Z',
            character: { lastOfflineTime: '2026-08-19T04:00:00.000Z' },
        };
        buildModalNode();

        offlineProgressEconomics.initialize();

        expect(document.querySelector('#mwi-offline-economics')).not.toBeNull();
    });

    test('does not inject anything when there is no cached offline data (e.g. an ordinary login with no offline items)', () => {
        offlineProgressEconomics.initialize();
        fakeDataManager.emit('character_initialized', {
            offlineItems: [],
            currentTimestamp: '2026-08-19T12:00:00.000Z',
            character: { lastOfflineTime: '2026-08-19T04:00:00.000Z' },
        });

        const modalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](modalNode);

        expect(document.querySelector('#mwi-offline-economics')).toBeNull();
    });

    test('processing the same modal node twice only injects the block once', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();

        const modalNode = buildModalNode();
        const onClassCallback = mockOnClass.mock.calls[0][2];
        onClassCallback(modalNode);
        const first = modalNode.querySelector('#mwi-offline-economics');
        onClassCallback(modalNode);

        expect(mockCalculateOfflineEconomics).toHaveBeenCalledOnce();
        expect(modalNode.querySelector('#mwi-offline-economics')).toBe(first);
        expect(document.querySelectorAll('#mwi-offline-economics')).toHaveLength(1);
    });

    test('character_switching removes the injected block and clears cached offline data', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();
        const modalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](modalNode);
        expect(document.querySelector('#mwi-offline-economics')).not.toBeNull();

        fakeDataManager.emit('character_switching', {});

        expect(document.querySelector('#mwi-offline-economics')).toBeNull();

        // A second modal for a different character with no fresh character_initialized must not
        // resurrect the old block.
        document.body.innerHTML = '';
        const secondModalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](secondModalNode);
        expect(document.querySelector('#mwi-offline-economics')).toBeNull();
    });

    test('replacing a modal disconnects its watcher and a stale callback cannot remove the new block', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();
        const onModal = mockOnClass.mock.calls[0][2];
        const first = buildModalNode();
        onModal(first);
        const staleCallback = capturedCleanupCallback;
        const firstCleanup = offlineProgressEconomics.cleanupObserver;
        const second = buildModalNode();
        onModal(second);
        expect(firstCleanup).toHaveBeenCalledOnce();
        const secondCleanup = offlineProgressEconomics.cleanupObserver;
        first.remove();
        staleCallback();
        expect(second.querySelector('#mwi-offline-economics')).not.toBeNull();
        expect(secondCleanup).not.toHaveBeenCalled();
        fakeDataManager.emit('character_switching', {});
        expect(secondCleanup).toHaveBeenCalledOnce();

        triggerCharacterInitialized();
        onModal(buildModalNode());
        const lastCleanup = offlineProgressEconomics.cleanupObserver;
        offlineProgressEconomics.disable();
        expect(lastCleanup).toHaveBeenCalledOnce();
    });

    test('the injected block is removed once the native modal closes', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();
        const modalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](modalNode);
        expect(document.querySelector('#mwi-offline-economics')).not.toBeNull();

        modalNode.remove();
        capturedCleanupCallback();

        expect(modalNode.querySelector('#mwi-offline-economics')).toBeNull();
        expect(settingChangeCallbacks.get('profitCalc_pricingMode').size).toBe(0);
    });

    test('a pricing mode change while the modal is open recomputes and replaces the block', () => {
        offlineProgressEconomics.initialize();
        triggerCharacterInitialized();
        const modalNode = buildModalNode();
        mockOnClass.mock.calls[0][2](modalNode);

        mockCalculateOfflineEconomics.mockReturnValue({ ...SAMPLE_ECONOMICS, revenue: 999 });
        for (const cb of settingChangeCallbacks.get('profitCalc_pricingMode')) cb('optimistic');

        expect(mockCalculateOfflineEconomics).toHaveBeenCalledTimes(2);
        expect(document.querySelectorAll('#mwi-offline-economics')).toHaveLength(1);
        expect(document.querySelector('#mwi-offline-economics').textContent).toContain('999');
    });

    test('does nothing when the feature setting is disabled', () => {
        settingValues.offlineProgressEconomics = false;
        offlineProgressEconomics.initialize();

        expect(fakeDataManager.listenerCount('character_initialized')).toBe(0);
        expect(mockOnClass).not.toHaveBeenCalled();
    });

    test('initialize -> disable -> initialize registers exactly one character_initialized listener', () => {
        offlineProgressEconomics.initialize();
        offlineProgressEconomics.disable();
        offlineProgressEconomics.initialize();

        expect(fakeDataManager.listenerCount('character_initialized')).toBe(1);
        expect(fakeDataManager.listenerCount('character_switching')).toBe(1);
    });
});

const RICH_ECONOMICS = {
    revenue: 150,
    cost: 30,
    profit: 120,
    revenuePerDay: 450,
    costPerDay: 90,
    profitPerDay: 360,
    durationSeconds: 28800,
    isPartial: true,
    unvaluedItems: [
        { itemHrid: '/items/mystery_box', enhancementLevel: 0, offlineCount: 2 },
        { itemHrid: '/items/broken_widget', enhancementLevel: 0, offlineCount: -1 },
    ],
    lines: [
        {
            itemHrid: '/items/cheese',
            enhancementLevel: 0,
            quantity: 10,
            side: 'sell',
            unitValue: 10,
            totalValue: 100,
            source: 'market',
        },
        {
            itemHrid: '/items/coin',
            enhancementLevel: 0,
            quantity: 50,
            side: 'sell',
            unitValue: 1,
            totalValue: 50,
            source: 'coin',
        },
        {
            itemHrid: '/items/log',
            enhancementLevel: 3,
            quantity: 5,
            side: 'buy',
            unitValue: 6,
            totalValue: 30,
            source: 'market',
        },
    ],
};

describe('buildBlock - expandable Revenue/Cost details', () => {
    beforeEach(() => {
        mockGetItemDetails.mockReset().mockReturnValue(null);
    });

    test('renders flagged totals with a plain warning and tooltip only on affected rows', () => {
        const block = buildBlock({
            ...RICH_ECONOMICS,
            hasOutlierPrices: true,
            lines: RICH_ECONOMICS.lines.map((line) => ({ ...line, isOutlier: line.side === 'sell' })),
        });
        const [, revenue, cost, profit] = block.children;
        for (const wrapper of [revenue, profit]) {
            const amount = wrapper.firstElementChild.lastElementChild;
            expect(amount.textContent).toMatch(/ ⚠$/);
            expect(amount.textContent).not.toContain('<span');
            expect(amount.title).not.toBe('');
        }
        expect(cost.textContent).not.toContain('⚠');
    });

    test('Revenue and Cost show a + prefix (expandable), Profit does not', () => {
        const block = buildBlock(RICH_ECONOMICS);
        const [, revenueWrapper, costWrapper, profitWrapper] = block.children;

        expect(revenueWrapper.firstElementChild.textContent).toContain('+ Revenue');
        expect(costWrapper.firstElementChild.textContent).toContain('+ Cost');
        expect(profitWrapper.firstElementChild.textContent).not.toContain('+ Profit');
        expect(profitWrapper.children).toHaveLength(1); // no details element at all
    });

    test('clicking Revenue reveals only its own sell-side line items and gained unvalued items', () => {
        const block = buildBlock(RICH_ECONOMICS);
        const revenueWrapper = block.children[1];
        const [row, details] = revenueWrapper.children;

        expect(details.style.display).toBe('none');
        row.dispatchEvent(new Event('click', { bubbles: true }));

        expect(details.style.display).toBe('block');
        expect(row.textContent).toContain('- Revenue');
        expect(details.textContent).toContain('10x'); // cheese line
        expect(details.textContent).toContain('50x'); // coin line
        expect(details.textContent).toContain('mystery_box');
        expect(details.textContent).not.toContain('log'); // cost-side line must not leak in
        expect(details.textContent).not.toContain('broken_widget'); // consumed unvalued item
    });

    test('clicking Cost reveals only its own buy-side line items and consumed unvalued items, with enhancement level shown', () => {
        const block = buildBlock(RICH_ECONOMICS);
        const costWrapper = block.children[2];
        const [row, details] = costWrapper.children;

        expect(details.style.display).toBe('none');
        row.click();
        expect(details.style.display).toBe('block');
        expect(row.textContent).toContain('- Cost');
        expect(details.textContent).toContain('log +3');
        expect(details.textContent).toContain('broken_widget');
        expect(details.textContent).not.toContain('cheese');
        expect(details.textContent).not.toContain('mystery_box');
    });

    test('clicking a row twice collapses it again', () => {
        const block = buildBlock(RICH_ECONOMICS);
        const revenueWrapper = block.children[1];
        const [row, details] = revenueWrapper.children;

        row.dispatchEvent(new Event('click', { bubbles: true }));
        expect(details.style.display).toBe('block');

        row.dispatchEvent(new Event('click', { bubbles: true }));
        expect(details.style.display).toBe('none');
        expect(row.textContent).toContain('+ Revenue');
    });

    test('a row with no line items and no unvalued items renders as plain, non-expandable text', () => {
        const emptyEconomics = { ...RICH_ECONOMICS, lines: [], unvaluedItems: [], isPartial: false };
        const block = buildBlock(emptyEconomics);
        const [, revenueWrapper] = block.children;

        expect(revenueWrapper.children).toHaveLength(1);
        expect(revenueWrapper.firstElementChild.textContent).not.toContain('+ Revenue');
        expect(revenueWrapper.firstElementChild.style.cursor).not.toBe('pointer');
    });

    test('line items within a row are sorted highest total value first, regardless of input order', () => {
        const economics = {
            ...RICH_ECONOMICS,
            unvaluedItems: [],
            lines: [
                {
                    itemHrid: '/items/small_thing',
                    enhancementLevel: 0,
                    quantity: 1,
                    side: 'sell',
                    unitValue: 5,
                    totalValue: 5,
                    source: 'market',
                },
                {
                    itemHrid: '/items/big_thing',
                    enhancementLevel: 0,
                    quantity: 100,
                    side: 'sell',
                    unitValue: 5,
                    totalValue: 500,
                    source: 'market',
                },
                {
                    itemHrid: '/items/medium_thing',
                    enhancementLevel: 0,
                    quantity: 1,
                    side: 'sell',
                    unitValue: 50,
                    totalValue: 50,
                    source: 'market',
                },
            ],
        };

        const block = buildBlock(economics);
        const [, revenueWrapper] = block.children;
        const details = revenueWrapper.children[1];
        const order = Array.from(details.children).map((row) => row.textContent);

        expect(order[0]).toContain('big_thing');
        expect(order[1]).toContain('medium_thing');
        expect(order[2]).toContain('small_thing');
    });

    test('the block stretches to fill the width of its native parent instead of shrinking to content', () => {
        const block = buildBlock(RICH_ECONOMICS);
        expect(block.style.alignSelf).toBe('stretch');
        expect(block.style.width).toBe('100%');
    });
});
