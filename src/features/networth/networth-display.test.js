/* @vitest-environment jsdom */

import { beforeEach, describe, expect, test, vi, afterEach } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: {
        COLOR_WARNING: '#ffa500',
        COLOR_ACCENT: '#22c55e',
        getSetting: vi.fn(() => true),
    },
}));

vi.mock('../../core/i18n.js', () => ({
    t: vi.fn((key, params) => {
        if (key === 'marketHistory.sellLabel') return 'Sell';
        if (key === 'marketHistory.buyLabel') return 'Buy';
        if (key === 'marketData.outlierPriceWarningTooltip') return 'outlier-tooltip';
        return params ? `${key}:${JSON.stringify(params)}` : key;
    }),
}));

vi.mock('../../core/data-manager.js', () => ({ default: {} }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => () => {}) } }));
vi.mock('../../utils/formatters.js', () => ({
    networthFormatter: (v) => `N${v}`,
    formatKMB: (v) => `K${v}`,
}));
vi.mock('./networth-history-chart.js', () => ({ default: {} }));
vi.mock('../market/expected-value-calculator.js', () => ({ default: { isInitialized: false } }));
vi.mock('../combat-stats/combat-stats-calculator.js', () => ({ DUNGEON_CHEST_CHEST_KEYS: {} }));
vi.mock('../../utils/dungeon-key-cost.js', () => ({ getKeyPriceInfo: vi.fn(() => ({ price: 0, isOutlier: false })) }));
vi.mock('./networth-exclusion-popup.js', () => ({ default: { open: vi.fn() } }));
vi.mock('./networth-exclusions.js', () => ({ removeExclusion: vi.fn() }));

import config from '../../core/config.js';
import networthExclusionPopup from './networth-exclusion-popup.js';
import { networthHeaderDisplay, networthInventoryDisplay, getSharePercent } from './networth-display.js';

describe('NetworthInventoryDisplay outlier warning icons', () => {
    test('renderEquipmentBreakdown emits one row per item with value cell and outlier icon only when flagged', () => {
        const html = networthInventoryDisplay.renderEquipmentBreakdown([
            { name: 'Sinister Cape', value: 1000, isOutlier: true },
            { name: 'Normal Sword', value: 500, isOutlier: false },
        ]);
        const rows = html.split('<div class="mwi-nw-row').slice(1);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toContain('Sinister Cape');
        expect(rows[0]).toContain('⚠');
        expect(rows[0]).toContain('>N1000</span>');
        expect(rows[1]).toContain('Normal Sword');
        expect(rows[1]).toContain('>N500</span>');
        expect(rows[1]).not.toContain('⚠');
    });

    test('renderListingsBreakdown marks the listing type as a muted count span', () => {
        const html = networthInventoryDisplay.renderListingsBreakdown([
            { name: 'Rare Gem', value: 2000, isSell: true, isOutlier: true },
            { name: 'Common Ore', value: 100, isSell: false, isOutlier: false },
        ]);
        const host = document.createElement('div');
        host.innerHTML = html;
        const rows = host.querySelectorAll('.mwi-nw-row');
        expect(rows).toHaveLength(2);
        for (const [i, name, type, value] of [
            [0, 'Rare Gem', '(Sell)', 'N2000'],
            [1, 'Common Ore', '(Buy)', 'N100'],
        ]) {
            expect(rows[i].textContent).toContain(name);
            expect(rows[i].querySelector('.mwi-nw-count').textContent).toBe(type);
            expect(rows[i].querySelector('.mwi-nw-val').textContent).toBe(value);
        }
        expect(rows[0].textContent).toContain('⚠');
        expect(rows[1].textContent).not.toContain('⚠');
    });

    test('renderHousesBreakdown renders level as a muted count span', () => {
        const html = networthInventoryDisplay.renderHousesBreakdown([
            { name: 'Library', level: 7, cost: 371, isOutlier: false },
        ]);
        expect(html).toContain('Library');
        expect(html).toContain('mwi-nw-count">7</span>');
        expect(html).toContain('>N371</span>');
    });

    test('renderInventoryBreakdown renders coin row and category nodes', () => {
        const html = networthInventoryDisplay.renderInventoryBreakdown({
            byCategory: {
                Gems: {
                    totalValue: 130,
                    items: [{ name: 'Ruby', count: 55, value: 130, isOutlier: false, itemHrid: '/items/ruby' }],
                },
            },
            breakdown: [{ itemHrid: '/items/coin', name: 'Coin', count: 1, value: 148 }],
        });
        expect(html).toContain('mwi-nw-val">N148</span>');
        expect(html).toContain('id="mwi-nw-cat-gems"');
        expect(html).toContain('Ruby');
    });

    test('renderOpenableItemRow keeps a details node with chest id', () => {
        const html = networthInventoryDisplay.renderOpenableItemRow({
            name: 'Mystery Chest',
            count: 1,
            value: 5000,
            isOutlier: true,
            itemHrid: '/items/mystery_chest',
        });
        const host = document.createElement('div');
        host.innerHTML = html;
        const summary = host.querySelector('details#mwi-nw-chest-mystery_chest > summary');
        expect(summary.textContent).toContain('Mystery Chest');
        expect(summary.textContent).toContain('⚠');
    });

    test('no icon markup appears anywhere when nothing is flagged', () => {
        const html = networthInventoryDisplay.renderEquipmentBreakdown([
            { name: 'Plain Item', value: 10, isOutlier: false },
        ]);
        expect(html).toContain('Plain Item');
        expect(html).toContain('N10');
        expect(html).not.toContain('⚠');
    });
});

describe('getSharePercent', () => {
    test('returns a 64/36 style split for positive totals', () => {
        expect(
            getSharePercent({ totalNetworth: 2066, currentAssets: { total: 1320 }, fixedAssets: { total: 746 } })
        ).toEqual({ currentPct: 64, fixedPct: 36 });
    });

    test('returns null when either side is zero', () => {
        expect(
            getSharePercent({ totalNetworth: 100, currentAssets: { total: 100 }, fixedAssets: { total: 0 } })
        ).toBeNull();
        expect(
            getSharePercent({ totalNetworth: 100, currentAssets: { total: 0 }, fixedAssets: { total: 100 } })
        ).toBeNull();
        expect(
            getSharePercent({ totalNetworth: 0, currentAssets: { total: 0 }, fixedAssets: { total: 0 } })
        ).toBeNull();
    });

    test('returns null for missing data', () => {
        expect(getSharePercent(null)).toBeNull();
        expect(getSharePercent({})).toBeNull();
    });
});

function makeNetworthData() {
    return {
        totalNetworth: 2066,
        coins: 148,
        currentAssets: {
            total: 1320,
            equipped: { value: 943, breakdown: [{ name: 'Cape', value: 310, isOutlier: true }] },
            inventory: {
                value: 372,
                byCategory: {
                    Gems: {
                        totalValue: 130,
                        items: [{ name: 'Ruby', count: 55, value: 130, isOutlier: false, itemHrid: '/items/ruby' }],
                    },
                },
                breakdown: [{ itemHrid: '/items/coin', name: 'Coin', count: 1, value: 148 }],
            },
            listings: { value: 5, breakdown: [{ name: 'Gem', isSell: true, value: 3, isOutlier: false }] },
        },
        fixedAssets: {
            total: 746,
            houses: { totalCost: 231, breakdown: [{ name: 'Library', level: 7, cost: 371, isOutlier: false }] },
            abilities: {
                totalCost: 400,
                equippedCost: 296,
                equippedBreakdown: [{ name: 'Frost', cost: 781, isOutlier: false }],
                otherBreakdown: [{ name: 'Fireball', cost: 298, isOutlier: false }],
            },
            abilityBooks: { totalCost: 10, breakdown: [{ name: 'Book', count: 12, value: 10 }] },
            guildShrines: { totalCost: 115, breakdown: [{ name: 'Scholar', level: 5, cost: 451, isOutlier: false }] },
        },
        excluded: { total: 855, items: [{ type: 'item', name: 'Goblet', value: 'x"1', amount: 120 }] },
    };
}

describe('update() panel structure', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="mwi-nw-test-host"></div>';
        networthInventoryDisplay.container = document.getElementById('mwi-nw-test-host');
    });

    afterEach(() => {
        networthInventoryDisplay.disable();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    test('renders icon row (🎁 anchor), share bar, flat sections and node details', () => {
        networthInventoryDisplay.update(makeNetworthData());
        const c = networthInventoryDisplay.container;
        expect(c.querySelector('.mwi-networth-icon-row')).toBeTruthy();
        expect(c.querySelector('.mwi-nw-sharebar')).toBeTruthy();
        expect(c.querySelector('#mwi-nw-equipment')).toBeTruthy();
        expect(c.querySelector('#mwi-nw-inventory')).toBeTruthy();
        expect(c.querySelector('#mwi-nw-listings')).toBeTruthy();
        expect(c.querySelector('#mwi-nw-houses')).toBeTruthy();
        expect(c.querySelector('#mwi-nw-abilities')).toBeTruthy();
        expect(c.querySelectorAll('.mwi-nw-section').length).toBe(3);
        expect(c.querySelector('.mwi-excluded-remove')).toBeTruthy();
    });

    test('open state of details nodes survives an update', () => {
        networthInventoryDisplay.update(makeNetworthData());
        const panel = networthInventoryDisplay.container;
        panel.querySelector('#mwi-networth-toggle').click();
        panel.querySelector('#mwi-nw-inventory').open = true;
        const updated = makeNetworthData();
        updated.currentAssets.inventory.byCategory.Gems.items[0].name = 'Revised Gem';
        networthInventoryDisplay.update(updated);
        const inventory = panel.querySelector('#mwi-nw-inventory');
        expect(inventory.open).toBe(true);
        expect(inventory.textContent).toContain('Revised Gem');
    });

    test('coalesces hidden breakdowns while keeping the summary controls and current data live', () => {
        const panel = networthInventoryDisplay;
        panel.update(makeNetworthData());
        const iconRow = panel.container.querySelector('.mwi-networth-icon-row');
        const toggle = iconRow.querySelector('#mwi-networth-toggle');
        const extraButton = iconRow.appendChild(document.createElement('button'));
        panel.container.querySelector('#mwi-nw-inventory').open = true;
        const breakdown = vi.spyOn(panel, 'renderInventoryBreakdown');
        try {
            const latest = makeNetworthData();
            latest.totalNetworth = 9876;
            latest.currentAssets.inventory.byCategory.Gems.items[0].name = 'Latest Gem';
            panel.update(makeNetworthData());
            panel.update(latest);
            expect(breakdown).not.toHaveBeenCalled();
            expect(extraButton.isConnected).toBe(true);
            expect(iconRow.querySelector('.mwi-nw-big').textContent).toBe('N9876');
            iconRow.querySelector('#mwi-networth-exclusions-btn').click();
            expect(networthExclusionPopup.open).toHaveBeenCalledExactlyOnceWith(latest, expect.any(Function));

            toggle.click();
            expect(breakdown).toHaveBeenCalledOnce();
            expect(panel.container.querySelector('#mwi-nw-inventory').open).toBe(true);
            expect(panel.container.textContent).toContain('Latest Gem');
            panel.update(makeNetworthData());
            expect(panel.container.textContent).toContain('Ruby');
            expect(breakdown).toHaveBeenCalledTimes(2);

            config.getSetting.mockReturnValueOnce(false);
            panel.update(latest);
            expect(panel.container.querySelector('#mwi-networth-chart-btn')).toBeNull();
            expect(panel.container.querySelector('#mwi-nw-inventory').open).toBe(true);
            expect(panel.container.querySelector('#mwi-networth-details').style.display).toBe('');
        } finally {
            breakdown.mockRestore();
        }
    });

    test('top-level group nodes render collapsed by default', () => {
        networthInventoryDisplay.update(makeNetworthData());
        const c = networthInventoryDisplay.container;
        for (const id of [
            'mwi-nw-equipment',
            'mwi-nw-inventory',
            'mwi-nw-listings',
            'mwi-nw-houses',
            'mwi-nw-abilities',
            'mwi-nw-ability-books',
            'mwi-nw-shrines',
        ]) {
            expect(c.querySelector(`#${id}`)?.open).toBe(false);
        }
    });

    test('panel detail area starts collapsed on first render and keeps toggle state afterwards', () => {
        networthInventoryDisplay.update(makeNetworthData());
        const c = networthInventoryDisplay.container;
        const rootDetails = c.querySelector('#mwi-networth-details');
        expect(rootDetails.style.display).toBe('none');

        const toggle = c.querySelector('#mwi-networth-toggle');
        toggle.click();
        expect(rootDetails.style.display).toBe('block');
        networthInventoryDisplay.update(makeNetworthData());
        expect(c.querySelector('#mwi-networth-details').style.display).toBe('');
        toggle.click();
        expect(c.querySelector('#mwi-networth-details').style.display).toBe('none');
    });

    test('omits the share bar when one side is zero', () => {
        const data = makeNetworthData();
        data.fixedAssets.total = 0;
        data.fixedAssets.houses.totalCost = 0;
        data.fixedAssets.abilities.totalCost = 0;
        data.fixedAssets.abilityBooks.totalCost = 0;
        data.fixedAssets.guildShrines.totalCost = 0;
        networthInventoryDisplay.update(data);
        expect(networthInventoryDisplay.container.querySelector('.mwi-nw-sharebar')).toBeNull();
    });
});

describe('gold and net worth values follow the accent color setting', () => {
    const originalAccent = config.COLOR_ACCENT;

    afterEach(() => {
        config.COLOR_ACCENT = originalAccent;
        networthInventoryDisplay.disable();
        networthHeaderDisplay.disable();
        vi.restoreAllMocks();
        document.head.querySelectorAll('#mwi-networth-panel-styles').forEach((el) => el.remove());
        document.body.innerHTML = '';
    });

    test('panel value and total styles use COLOR_ACCENT instead of a hardcoded amber', () => {
        config.COLOR_ACCENT = '#123456';
        document.body.innerHTML = '<div id="mwi-nw-test-host"></div>';
        networthInventoryDisplay.container = document.getElementById('mwi-nw-test-host');

        networthInventoryDisplay.update(makeNetworthData());
        networthInventoryDisplay.refresh();

        for (const selector of ['.mwi-nw-big', '.mwi-nw-val']) {
            const value = networthInventoryDisplay.container.querySelector(selector);
            expect(getComputedStyle(value).color).toBe('rgb(18, 52, 86)');
        }
    });

    test('avoids duplicate startup calculation, reuses the coin icon and refreshes on remount', () => {
        const feature = { isActive: false, recalculate: vi.fn(async () => {}) };
        document.body.innerHTML = '<svg><use href="items_sprite.svg#item"/></svg><div id="level"></div>';
        const level = document.getElementById('level');
        networthHeaderDisplay.setNetworthFeature(feature);
        try {
            networthHeaderDisplay.renderHeader(level);
            expect(feature.recalculate).not.toHaveBeenCalled();
            const icon = networthHeaderDisplay.container.querySelector('use');
            expect(icon).toBeTruthy();
            networthHeaderDisplay.update({ coins: 200 });
            expect(networthHeaderDisplay.container.querySelector('use')).toBe(icon);
            expect(networthHeaderDisplay.container.textContent).toContain('N200');

            feature.isActive = true;
            feature.currentData = { coins: 345 };
            networthHeaderDisplay.container.remove();
            networthHeaderDisplay.renderHeader(level);
            expect(networthHeaderDisplay.container.textContent).toContain('N345');
            expect(feature.recalculate).toHaveBeenCalledOnce();
        } finally {
            networthHeaderDisplay.disable();
            networthHeaderDisplay.setNetworthFeature(null);
        }
    });

    test('header gold line uses COLOR_ACCENT', () => {
        config.COLOR_ACCENT = '#123456';
        document.body.innerHTML = '<div id="mwi-nw-header-host"></div>';
        networthHeaderDisplay.container = document.getElementById('mwi-nw-header-host');

        networthHeaderDisplay.renderGoldDisplay('1M');

        const spans = networthHeaderDisplay.container.querySelectorAll('span');
        const valueSpan = Array.from(spans).find((el) => el.textContent === '1M');
        expect(valueSpan.style.color).toBe('rgb(18, 52, 86)');
    });
});
