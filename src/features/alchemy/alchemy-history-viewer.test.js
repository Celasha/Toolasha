// @vitest-environment jsdom

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockTransmuteSessions = [
    {
        id: 't1',
        startTime: Date.parse('2026-01-01T00:00:00Z'),
        inputItemHrid: '/items/milk',
        totalAttempts: 10,
        totalSuccesses: 8,
        results: {
            '/items/cheese': { count: 5, totalValue: 500, priceEach: 100 },
            '/items/milk': { count: 3, isSelfReturn: true },
        },
    },
];

const mockCoinifySessions = [
    {
        id: 'c1',
        startTime: Date.parse('2026-01-02T00:00:00Z'),
        inputItemHrid: '/items/cheese',
        enhancementLevel: 5,
        totalAttempts: 20,
        totalSuccesses: 15,
        totalCoinsEarned: 12345,
        catalystOfCoinificationUsed: 3,
        primeCatalystUsed: 0,
    },
];

const mockDecomposeSessions = [
    {
        id: 'd1',
        startTime: Date.parse('2026-01-03T00:00:00Z'),
        inputItemHrid: '/items/cheese',
        enhancementLevel: 3,
        totalAttempts: 30,
        totalSuccesses: 25,
        results: {
            '/items/milk': { count: 10, totalValue: 1000, priceEach: 100 },
        },
        catalystOfDecompositionUsed: 2,
        primeCatalystUsed: 1,
    },
];

const { mockTransmuteTracker, mockCoinifyTracker, mockDecomposeTracker } = vi.hoisted(() => ({
    mockTransmuteTracker: {
        loadSessions: vi.fn(async () => mockTransmuteSessions),
        deleteSessions: vi.fn(async () => {}),
        clearHistory: vi.fn(async () => {}),
    },
    mockCoinifyTracker: {
        loadSessions: vi.fn(async () => mockCoinifySessions),
        deleteSessions: vi.fn(async () => {}),
        clearHistory: vi.fn(async () => {}),
    },
    mockDecomposeTracker: {
        loadSessions: vi.fn(async () => mockDecomposeSessions),
        deleteSessions: vi.fn(async () => {}),
        clearHistory: vi.fn(async () => {}),
    },
}));

const settingValues = {
    alchemy_transmuteHistory: true,
    alchemy_coinifyHistory: true,
    alchemy_decomposeHistory: true,
};

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn((key) => settingValues[key]),
        getSettingValue: vi.fn((key, fallback) => fallback),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn((hrid) => ({ name: hrid.split('/').pop() })),
    },
}));

vi.mock('./transmute-history-tracker.js', () => ({ transmuteHistoryTracker: mockTransmuteTracker }));
vi.mock('./coinify-history-tracker.js', () => ({ coinifyHistoryTracker: mockCoinifyTracker }));
vi.mock('./decompose-history-tracker.js', () => ({ decomposeHistoryTracker: mockDecomposeTracker }));

import { AlchemyHistoryViewer } from './alchemy-history-viewer.js';
import domObserver from '../../core/dom-observer.js';

/**
 * Build a minimal fake native alchemy tab bar with the given English tab-text labels, matching
 * how the real game's [role="tablist"] looks before injection.
 * @param {string[]} labels
 * @returns {HTMLElement}
 */
function buildTablist(labels) {
    const tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    labels.forEach((label) => {
        const btn = document.createElement('button');
        btn.textContent = label;
        tablist.appendChild(btn);
    });
    document.body.appendChild(tablist);
    return tablist;
}

beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
    settingValues.alchemy_transmuteHistory = true;
    settingValues.alchemy_coinifyHistory = true;
    settingValues.alchemy_decomposeHistory = true;
    mockTransmuteTracker.loadSessions.mockImplementation(async () => mockTransmuteSessions);
    mockCoinifyTracker.loadSessions.mockImplementation(async () => mockCoinifySessions);
    mockDecomposeTracker.loadSessions.mockImplementation(async () => mockDecomposeSessions);
});

describe('tab injection', () => {
    test('injects exactly one tab, not one per type, with a single dedup-guard dataset marker', () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose', 'Unrefine', 'Current Action']);
        const viewer = new AlchemyHistoryViewer();

        viewer.initialize();

        const injected = document.querySelectorAll('[data-mwi-alchemy-history-tab="true"]');
        expect(injected).toHaveLength(1);
    });

    test('repeated DOM mutation callbacks do not double-inject the tab', () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();

        const register = vi.spyOn(domObserver, 'register').mockReturnValue(() => {});
        viewer.initialize();
        const callback = register.mock.calls[0][1];
        register.mockRestore();
        document.body.replaceChildren();
        buildTablist(['Coinify', 'Decompose']);
        callback();
        callback();

        const injected = document.querySelectorAll('[data-mwi-alchemy-history-tab="true"]');
        expect(injected).toHaveLength(1);
    });

    test('injects nothing when every tracker setting is disabled', () => {
        settingValues.alchemy_transmuteHistory = false;
        settingValues.alchemy_coinifyHistory = false;
        settingValues.alchemy_decomposeHistory = false;
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();

        viewer.initialize();

        expect(document.querySelectorAll('[data-mwi-alchemy-history-tab="true"]')).toHaveLength(0);
        expect(viewer.enabledTypes).toEqual([]);
    });

    test('with only one tracker enabled, that type is the sole active type', () => {
        settingValues.alchemy_coinifyHistory = false;
        settingValues.alchemy_decomposeHistory = false;
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();

        viewer.initialize();

        expect(viewer.enabledTypes).toEqual(['transmute']);
        expect(viewer.activeType).toBe('transmute');
    });
    test('date filter survives its opening click and closes on outside click or disable', async () => {
        buildTablist(['Transmute']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('transmute');
        const button = viewer.modal.querySelector('th button');
        button.click();
        const date = viewer.activeFilterPopup.querySelector('input[type=date]');
        date.click();
        expect(date.isConnected).toBe(true);
        document.body.click();
        expect(date.isConnected).toBe(false);
        button.click();
        const popup = viewer.activeFilterPopup;
        viewer.disable();
        expect(popup.isConnected).toBe(false);
        expect(viewer.popupCloseHandler).toBeNull();
    });
});

describe('switcher visibility', () => {
    test('hidden when only one type is enabled', async () => {
        settingValues.alchemy_coinifyHistory = false;
        settingValues.alchemy_decomposeHistory = false;
        buildTablist(['Transmute']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();

        await viewer.openModal();

        const switcher = viewer.modal.querySelector('.mwi-alchemy-history-switcher');
        expect(switcher.style.display).toBe('none');
    });

    test('shown with one button per enabled type when more than one is enabled', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();

        await viewer.openModal();

        const switcher = viewer.modal.querySelector('.mwi-alchemy-history-switcher');
        expect(switcher.style.display).toBe('flex');
        expect(switcher.querySelectorAll('button')).toHaveLength(3);
    });
});

describe('per-type column/filter differences', () => {
    test('transmute has a results column and no catalyst/enhancement columns', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('transmute');

        const columns = viewer.buildColumns(viewer.activeConfig);
        const keys = columns.map((c) => c.key);

        expect(keys).toContain('results');
        expect(keys).not.toContain('enhancementLevel');
        expect(keys).not.toContain('_successRate');
        expect(keys.filter((k) => k.startsWith('_catalyst'))).toHaveLength(0);
        expect(viewer.activeConfig.hasResults).toBe(true);
    });

    test('coinify has enhancement/success-rate/coins/catalyst columns but no results column or filter', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('coinify');

        const columns = viewer.buildColumns(viewer.activeConfig);
        const keys = columns.map((c) => c.key);

        expect(keys).toContain('enhancementLevel');
        expect(keys).toContain('_successRate');
        expect(keys).toContain('totalCoinsEarned');
        expect(keys.filter((k) => k.startsWith('_catalyst'))).toHaveLength(2);
        expect(keys).not.toContain('results');
        expect(viewer.activeConfig.hasResults).toBe(false);

        // showFilterPopup silently no-ops for 'results' when hasResults is false
        viewer.showFilterPopup('results', document.createElement('button'));
        expect(viewer.activeFilterPopup).toBeNull();
    });

    test('decompose has both results and enhancement/success-rate/catalyst columns', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('decompose');

        const columns = viewer.buildColumns(viewer.activeConfig);
        const keys = columns.map((c) => c.key);

        expect(keys).toContain('results');
        expect(keys).toContain('enhancementLevel');
        expect(keys).toContain('_successRate');
        expect(keys.filter((k) => k.startsWith('_catalyst'))).toHaveLength(2);
        expect(keys).not.toContain('totalCoinsEarned');
    });
});

describe('renderResultsCell self-return branching', () => {
    test('transmute sorts self-returns last and labels them distinctly', () => {
        buildTablist(['Transmute']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        viewer.activeType = 'transmute';

        const cell = document.createElement('td');
        viewer.renderResultsCell(
            cell,
            {
                results: {
                    '/items/milk': { count: 3, isSelfReturn: true, totalValue: 900 },
                    '/items/cheese': { count: 5, totalValue: 500, priceEach: 100 },
                },
            },
            viewer.activeConfig
        );

        const lines = Array.from(cell.querySelectorAll('span'));
        const texts = lines.map((s) => s.textContent);
        // self-return (milk) must come after the real result (cheese)
        const cheeseIndex = texts.findIndex((t) => t.includes('cheese'));
        const milkIndex = texts.findIndex((t) => t.includes('self-return'));
        expect(cheeseIndex).toBeGreaterThanOrEqual(0);
        expect(milkIndex).toBeGreaterThan(cheeseIndex);
    });

    test('decompose has no self-return concept and never renders a self-return label', () => {
        buildTablist(['Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        viewer.activeType = 'decompose';

        const cell = document.createElement('td');
        const milk = mockDecomposeSessions[0].results['/items/milk'];
        viewer.renderResultsCell(
            cell,
            { results: { '/items/milk': { ...milk, isSelfReturn: true } } },
            viewer.activeConfig
        );
        expect(cell.textContent).toContain('milk');
        expect(cell.textContent).toContain('10');

        expect(cell.textContent).not.toContain('self-return');
    });

    test('flags a result row with the outlier warning icon when isOutlier is true', () => {
        buildTablist(['Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        viewer.activeType = 'decompose';

        const session = {
            results: { '/items/milk': { count: 10, totalValue: 1000, priceEach: 100, isOutlier: true } },
        };
        const cell = document.createElement('td');
        viewer.renderResultsCell(cell, session, viewer.activeConfig);

        expect(cell.textContent).toContain('⚠');
    });

    test('does not render the outlier icon when isOutlier is false', () => {
        buildTablist(['Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        viewer.activeType = 'decompose';

        const session = {
            results: { '/items/milk': { count: 10, totalValue: 1000, priceEach: 100, isOutlier: false } },
        };
        const cell = document.createElement('td');
        viewer.renderResultsCell(cell, session, viewer.activeConfig);

        expect(cell.textContent).toContain('milk');
        expect(cell.textContent).not.toContain('⚠');
    });
});

describe('switchType', () => {
    test('triggers a fresh loadSessions() call per switch', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();

        await viewer.openModal('transmute');
        expect(mockTransmuteTracker.loadSessions).toHaveBeenCalledTimes(1);

        await viewer.switchType('coinify');
        expect(mockCoinifyTracker.loadSessions).toHaveBeenCalledTimes(1);

        await viewer.switchType('transmute');
        expect(mockTransmuteTracker.loadSessions).toHaveBeenCalledTimes(2);
    });

    test('switching retains per-type filters, sort and page size but resets page number', async () => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('transmute');

        viewer.typeState.transmute.filters.selectedInputItems = ['/items/milk'];
        viewer.typeState.transmute.sortColumn = 'totalAttempts';
        viewer.typeState.transmute.currentPage = 2;
        await viewer.switchType('coinify');
        viewer.typeState.coinify.rowsPerPage = 10;

        await viewer.switchType('transmute');
        expect(viewer.typeState.transmute.currentPage).toBe(1);
        expect(viewer.typeState.transmute.filters.selectedInputItems).toEqual(['/items/milk']);
        expect(viewer.typeState.transmute.sortColumn).toBe('totalAttempts');
        expect(viewer.typeState.coinify.rowsPerPage).toBe(10);
    });
});

describe('CSV export per type', () => {
    const column = (viewer, kind) => viewer.activeConfig.csvColumns.find((col) => col.kind === kind);
    test('transmute CSV omits enhancement/catalyst columns and includes self-return formatting', async () => {
        buildTablist(['Transmute']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('transmute');

        const headers = viewer.activeConfig.csvColumns.map((col) => viewer.getCsvHeader(col, viewer.activeConfig));
        expect(headers).not.toContain('Enhancement Level');
        expect(headers).not.toContain('Enh. Level');
        expect(column(viewer, 'catalystUsed')).toBeUndefined();
        const value = viewer.getCsvValue(column(viewer, 'results'), mockTransmuteSessions[0], viewer.activeConfig);
        expect(value).toContain('self-return');
    });

    test('CSV results cell appends the outlier warning marker when a result was flagged', async () => {
        buildTablist(['Transmute']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('transmute');

        const session = {
            results: { '/items/cheese': { count: 5, totalValue: 500, priceEach: 100, isOutlier: true } },
        };
        const value = viewer.getCsvValue(column(viewer, 'results'), session, viewer.activeConfig);
        expect(value).toContain('⚠');
    });

    test('coinify CSV uses the "Enhancement Level" header and "—" for zero-attempt success rate', async () => {
        buildTablist(['Coinify']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('coinify');

        const enhHeader = viewer.getCsvHeader(column(viewer, 'enhancement'), viewer.activeConfig);
        expect(enhHeader).toBe('Enhancement Level');

        const zeroAttemptSession = { ...mockCoinifySessions[0], totalAttempts: 0, totalSuccesses: 0 };
        const rate = viewer.getCsvValue(column(viewer, 'successRate'), zeroAttemptSession, viewer.activeConfig);
        expect(rate).toBe('—');
    });

    test('decompose CSV uses the plain "Enh. Level" header and "0.0%" for zero-attempt success rate', async () => {
        buildTablist(['Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal('decompose');

        const enhHeader = viewer.getCsvHeader(column(viewer, 'enhancement'), viewer.activeConfig);
        expect(enhHeader).toBe('Enh. Level');

        const zeroAttemptSession = { ...mockDecomposeSessions[0], totalAttempts: 0, totalSuccesses: 0 };
        const rate = viewer.getCsvValue(column(viewer, 'successRate'), zeroAttemptSession, viewer.activeConfig);
        expect(rate).toBe('0.0%');
    });

    test('catalyst-used CSV header style differs between coinify ("X Used") and decompose (plain name)', async () => {
        buildTablist(['Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();

        await viewer.openModal('coinify');
        const coinifyHeader = viewer.getCsvHeader(column(viewer, 'catalystUsed'), viewer.activeConfig);
        expect(coinifyHeader).toBe('catalyst_of_coinification Used');

        await viewer.switchType('decompose');
        const decomposeHeader = viewer.getCsvHeader(column(viewer, 'catalystUsed'), viewer.activeConfig);
        expect(decomposeHeader).toBe('catalyst_of_decomposition');
    });

    test.each(['transmute', 'decompose', 'coinify'])('downloads a dated %s CSV', async (type) => {
        buildTablist(['Transmute', 'Coinify', 'Decompose']);
        const viewer = new AlchemyHistoryViewer();
        viewer.initialize();
        await viewer.openModal(type);
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        const mockURL = class extends URL {
            static createObjectURL() {
                return 'blob:mock';
            }
            static revokeObjectURL() {}
        };
        vi.stubGlobal('URL', mockURL);
        vi.useFakeTimers();
        try {
            vi.setSystemTime(new Date('2026-01-03T23:00:00Z'));
            viewer.exportHistory();
            expect(click).toHaveBeenCalledTimes(1);
            expect(click.mock.contexts[0].download).toBe(`${type}-history-2026-01-03.csv`);
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
            click.mockRestore();
            viewer.disable();
        }
    });
});

describe('tab watcher', () => {
    test('registers with the shared observer and only wakes for a tab list', () => {
        const register = vi.spyOn(domObserver, 'register');
        const unregister = vi.fn();
        register.mockReturnValue(unregister);
        const feature = new AlchemyHistoryViewer();

        feature.addAlchemyTab();
        feature.addAlchemyTab();

        expect(register).toHaveBeenCalledTimes(1);
        expect(register.mock.calls[0][0]).toBe('AlchemyHistoryViewer');
        const { filter } = register.mock.calls[0][2];
        const withTabs = document.createElement('div');
        withTabs.innerHTML = '<div role="tablist"></div>';
        const unrelated = document.createElement('div');
        unrelated.innerHTML = '<span class="Item_item__a">x</span>';
        expect(filter(withTabs)).toBe(true);
        expect(filter(unrelated)).toBe(false);

        register.mockRestore();
    });
});
