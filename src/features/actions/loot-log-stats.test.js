/* @vitest-environment jsdom */

/**
 * Regression coverage for the DOM-row-to-WebSocket-entry matching in LootLogStats.
 *
 * Previously this matched by reverse-parsing the displayed, locale-formatted start-time text
 * against a handful of hardcoded date regexes (CN/EN-US/DE) - any other browser locale (e.g.
 * en-CA's "2026-08-13, 7:13:20 a.m.") never matched, so Total Value/Daily Output were silently
 * never injected for those users, regardless of timing. Matching is now purely positional: the
 * native panel renders one row per lootLog array entry, newest first, so a row's index among
 * its siblings maps directly to an array index - no date parsing involved.
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';

const itemPrices = {};

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn((key) => key === 'lootLogStats'),
        getSettingValue: vi.fn((key, defaultValue) => defaultValue),
        COLOR_GOLD: '#ffd700',
        COLOR_INFO: '#60a5fa',
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn(() => null),
        getActionDetails: vi.fn(() => null),
        getInitClientData: vi.fn(() => ({ skillDetailMap: {} })),
    },
}));

vi.mock('../../utils/market-data.js', () => ({
    getItemPrices: vi.fn((hrid) => itemPrices[hrid] || null),
}));

// Controllable game-i18n dictionary for translation-resolution tests.
// vi.mock factories are hoisted before module evaluation, so the shared dict
// must live in vi.hoisted; factories look up gameI18nDict[ns] dynamically so
// beforeEach can swap the objects wholesale. Unmocked exports keep the real
// implementation, which returns its fallback under jsdom - the same semantics
// the pre-existing assertions rely on.
const gameI18nDict = vi.hoisted(() => ({
    actionNames: {},
    actionCategoryNames: {},
    skillNames: {},
}));

vi.mock('../../utils/game-i18n.js', async (importOriginal) => {
    const actual = await importOriginal();
    const fromDict =
        (ns) =>
        (hrid, fb = '') =>
            gameI18nDict[ns][hrid] ?? fb ?? '';
    return {
        ...actual,
        getActionName: vi.fn(fromDict('actionNames')),
        getActionCategoryName: vi.fn(fromDict('actionCategoryNames')),
        getSkillName: vi.fn(fromDict('skillNames')),
    };
});

vi.mock('../market/expected-value-calculator.js', () => ({
    default: { isInitialized: false },
}));

vi.mock('./loot-log-history.js', () => ({
    default: {
        mergeAndSave: vi.fn(),
        getHistoricalEntries: vi.fn(async () => []),
        dedupeStoredEntries: vi.fn(async () => 0),
        _load: vi.fn(async () => []),
    },
}));

const { default: lootLogStatsFeature } = await import('./loot-log-stats.js');

function buildActionLootRow() {
    const row = document.createElement('div');
    row.className = 'LootLogPanel_actionLoot__32gl_';

    const header = document.createElement('div');
    header.innerHTML = '<span>Combat - Golem Cave (5)</span>';

    const startTime = document.createElement('div');
    startTime.textContent = 'Start Time: 8/14/2026, 5:26:41 AM';

    const duration = document.createElement('div');
    duration.textContent = 'Duration: 1h 2m 3s';

    row.append(header, startTime, duration);
    return row;
}

describe('LootLogStats position-based matching', () => {
    let instance;

    beforeEach(async () => {
        document.body.innerHTML = '';
        for (const key of Object.keys(itemPrices)) delete itemPrices[key];
        instance = await lootLogStatsFeature.initialize();
    });

    test('maps DOM row index 0 (newest/topmost) to the LAST lootLog array entry, and index 1 to the second-to-last', () => {
        itemPrices['/items/older_drop'] = { ask: 100, bid: 90 };
        itemPrices['/items/newer_drop'] = { ask: 5, bid: 4 };

        const rowNewest = buildActionLootRow();
        const rowOlder = buildActionLootRow();
        document.body.append(rowNewest, rowOlder);

        instance.currentLootLogData = [
            {
                startTime: '2026-08-14T00:00:00Z',
                endTime: '2026-08-14T01:00:00Z',
                actionCount: 1,
                actionHrid: '/actions/combat/golem_cave',
                drops: { '/items/older_drop': 10 },
            },
            {
                startTime: '2026-08-14T02:00:00Z',
                endTime: '2026-08-14T03:00:00Z',
                actionCount: 2,
                actionHrid: '/actions/combat/golem_cave',
                drops: { '/items/newer_drop': 10 },
            },
        ];

        instance.processLootLogElement(rowNewest, 0, 2);
        instance.processLootLogElement(rowOlder, 1, 2);

        // rowNewest (index 0) must resolve to the array's LAST entry (newer_drop)...
        expect(rowNewest.textContent).toContain('newer drop');
        expect(rowNewest.textContent).not.toContain('older drop');

        // ...and rowOlder (index 1) to the second-to-last entry (older_drop).
        expect(rowOlder.textContent).toContain('older drop');
        expect(rowOlder.textContent).not.toContain('newer drop');
    });

    test('skips and does not mark processed when the rendered row count does not yet match the data length', () => {
        const row = buildActionLootRow();
        document.body.append(row);
        instance.currentLootLogData = [
            {
                startTime: '2026-08-14T00:00:00Z',
                endTime: '2026-08-14T01:00:00Z',
                actionCount: 1,
                actionHrid: '/actions/combat/golem_cave',
                drops: {},
            },
        ];

        // totalCount (3) doesn't match currentLootLogData.length (1) - e.g. mid-render.
        instance.processLootLogElement(row, 0, 3);

        expect(row.querySelector('.mwi-loot-log-value')).toBeNull();
        expect(instance.processedLogs.has(row)).toBe(false);

        // Retried later with the correct count once the DOM has caught up.
        instance.processLootLogElement(row, 0, 1);

        expect(row.querySelector('.mwi-loot-log-value')).not.toBeNull();
        expect(instance.processedLogs.has(row)).toBe(true);
    });

    test('skips enhancement actions but still marks the row processed', () => {
        const row = buildActionLootRow();
        document.body.append(row);
        instance.currentLootLogData = [
            {
                startTime: '2026-08-14T00:00:00Z',
                endTime: '2026-08-14T01:00:00Z',
                actionCount: 1,
                actionHrid: '/actions/enhancing/enhance',
                drops: {},
            },
        ];

        instance.processLootLogElement(row, 0, 1);

        expect(row.querySelector('.mwi-loot-log-value')).toBeNull();
        expect(instance.processedLogs.has(row)).toBe(true);
    });

    test('retains the same element when the matching log is unchanged', () => {
        const row = buildActionLootRow();
        document.body.append(row);
        instance.currentLootLogData = [
            {
                startTime: '2026-08-14T00:00:00Z',
                endTime: '2026-08-14T01:00:00Z',
                actionCount: 1,
                actionHrid: '/actions/combat/golem_cave',
                drops: {},
            },
        ];

        instance.processLootLogElement(row, 0, 1);
        const firstInjection = row.querySelector('.mwi-loot-log-value');
        expect(firstInjection).not.toBeNull();

        instance.processLootLogElement(row, 0, 1);

        expect(row.querySelector('.mwi-loot-log-value')).toBe(firstInjection);
    });

    test('refreshes Total XP/Value when the same still-in-progress row grows in place', () => {
        // A long-running aggregated action (e.g. "Explore Labyrinth (100)") keeps the same DOM
        // row and index/totalCount the whole time - React just updates its props as more runs
        // complete. The injected stats must track that growth, not freeze at whatever partial
        // total existed when the row first mounted.
        itemPrices['/items/radiant_fabric'] = { ask: 5, bid: 4 };
        const row = buildActionLootRow();
        document.body.append(row);
        instance.currentLootLogData = [
            {
                startTime: '2026-10-10T11:08:08Z',
                endTime: '2026-10-10T11:09:08Z',
                actionCount: 1,
                actionHrid: '/actions/labyrinth/explore',
                drops: { '/items/radiant_fabric': 1 },
                xpGains: { '/skills/stamina': 100 },
            },
        ];

        instance.processLootLogElement(row, 0, 1);
        expect(row.querySelector('.mwi-loot-log-value').textContent).toContain('Total XP: 100');
        expect(row.querySelector('.mwi-loot-log-value').firstElementChild.textContent).toContain('5/4');

        // Same ongoing action, 100 runs later: actionCount/endTime/drops/xpGains have all grown,
        // but it's still the one and only (topmost) row, so index and totalCount are unchanged.
        instance.currentLootLogData = [
            {
                startTime: '2026-10-10T11:08:08Z',
                endTime: '2026-10-10T12:11:35Z',
                actionCount: 100,
                actionHrid: '/actions/labyrinth/explore',
                drops: { '/items/radiant_fabric': 142 },
                xpGains: { '/skills/stamina': 692362 },
            },
        ];
        instance.processLootLogElement(row, 0, 1);

        const text = row.querySelector('.mwi-loot-log-value').textContent;
        expect(text).toContain('Total XP: 692.4K');
        expect(text).not.toContain('Total XP: 100');
        expect(row.querySelector('.mwi-loot-log-value').firstElementChild.textContent).toContain('710/568');
    });
});

describe('LootLogStats rewriteNativeNumberText', () => {
    let instance;

    beforeEach(async () => {
        document.body.innerHTML = '';
        instance = await lootLogStatsFeature.initialize();
    });

    function elWithText(text) {
        const el = document.createElement('span');
        el.textContent = text;
        return el;
    }

    test('promotes an already-abbreviated native K figure to M, matching the Total XP formatter', () => {
        const el = elWithText('5688K');
        instance.rewriteNativeNumberText(el);
        expect(el.textContent).toBe('5.7M');
    });

    test('promotes a native K figure that rounds down to M', () => {
        const el = elWithText('2321K');
        instance.rewriteNativeNumberText(el);
        expect(el.textContent).toBe('2.3M');
    });

    test('reformats a plain comma-separated native number', () => {
        const el = elWithText('8,000,000');
        instance.rewriteNativeNumberText(el);
        expect(el.textContent).toBe('8.0M');
    });

    test('leaves small plain counts like item quantities untouched in value, just reformatted', () => {
        const el = elWithText('68');
        instance.rewriteNativeNumberText(el);
        expect(el.textContent).toBe('68');
    });

    test('leaves genuinely unparseable text untouched', () => {
        const el = elWithText('N/A');
        instance.rewriteNativeNumberText(el);
        expect(el.textContent).toBe('N/A');
    });

    test('does nothing when the element has no text node child', () => {
        const el = document.createElement('span');
        const icon = document.createElement('svg');
        el.appendChild(icon);
        expect(() => instance.rewriteNativeNumberText(el)).not.toThrow();
        expect(el.firstChild).toBe(icon);
    });
});

describe('LootLogStats Analytics (pivot table) button and panel', () => {
    let instance;

    function buildPanelHeader() {
        const panel = document.createElement('div');
        panel.className = 'LootLogPanel_lootLogPanel__2013X';
        const heading = document.createElement('h1');
        heading.textContent = 'Loot & XP Log';
        const refreshWrap = document.createElement('div');
        const refreshBtn = document.createElement('button');
        refreshBtn.textContent = 'Refresh';
        refreshWrap.appendChild(refreshBtn);
        panel.append(heading, refreshWrap);
        return panel;
    }

    beforeEach(async () => {
        document.body.innerHTML = '';
        instance = await lootLogStatsFeature.initialize();
    });

    test('injects a 📊 button immediately after the native Refresh button', () => {
        const panel = buildPanelHeader();
        document.body.appendChild(panel);

        instance.injectAnalyticsButton(panel);

        const btn = panel.querySelector('.mwi-loot-log-analytics-btn');
        expect(btn).not.toBeNull();
        expect(btn.textContent).toBe('📊');
        expect(btn.previousElementSibling.textContent).toBe('Refresh');
    });

    test('never injects a second button into the same panel', () => {
        const panel = buildPanelHeader();
        document.body.appendChild(panel);

        instance.injectAnalyticsButton(panel);
        instance.injectAnalyticsButton(panel);

        expect(panel.querySelectorAll('.mwi-loot-log-analytics-btn')).toHaveLength(1);
    });

    test('does nothing if the panel has no Refresh button (e.g. mid-render)', () => {
        const panel = document.createElement('div');
        expect(() => instance.injectAnalyticsButton(panel)).not.toThrow();
        expect(panel.querySelector('.mwi-loot-log-analytics-btn')).toBeNull();
    });

    test('clicking the button opens an overlay attached to the document, and the close button removes it', async () => {
        const panel = buildPanelHeader();
        document.body.appendChild(panel);
        instance.injectAnalyticsButton(panel);
        const open = vi.spyOn(instance, 'openAnalyticsPanel');
        panel.querySelector('.mwi-loot-log-analytics-btn').click();
        await open.mock.results[0].value;

        const overlay = document.querySelector('.mwi-loot-log-analytics-overlay');
        expect(overlay).not.toBeNull();
        expect(overlay.textContent).toContain('Loot & XP Log Analytics');

        overlay.querySelector('h2 + span').click();
        expect(document.querySelector('.mwi-loot-log-analytics-overlay')).toBeNull();
    });

    test('the pivot table aggregates current-session entries by action, summing time/XP/drops', async () => {
        instance.currentLootLogData = [
            {
                characterActionId: 1,
                actionHrid: '/actions/woodcutting/arcane_tree',
                actionCount: 100,
                startTime: '2026-08-01T00:00:00Z',
                endTime: '2026-08-01T01:00:00Z',
                totalActiveMillis: 3_600_000,
                drops: { '/items/arcane_log::0': 100 },
                xpGains: { '/skills/woodcutting': 5000 },
            },
            {
                characterActionId: 2,
                actionHrid: '/actions/woodcutting/arcane_tree',
                actionCount: 200,
                startTime: '2026-08-02T00:00:00Z',
                endTime: '2026-08-02T02:00:00Z',
                totalActiveMillis: 7_200_000,
                drops: { '/items/arcane_log::0': 200 },
                xpGains: { '/skills/woodcutting': 10000 },
            },
        ];

        await instance.openAnalyticsPanel();

        const overlay = document.querySelector('.mwi-loot-log-analytics-overlay');
        expect(overlay.textContent).toContain('1 action');
        const cells = overlay.querySelector('tbody tr').cells;
        expect(cells[1].textContent).toBe('300');
        expect(cells[2].textContent).toContain('3h');
        // A single-skill action's total would just repeat the one XP chip - must not show one.
        expect(overlay.querySelector('.mwi-loot-log-xp-total')).toBeNull();

        instance.closeAnalyticsPanel();
    });

    test('a multi-skill action (e.g. Labyrinth) shows a Total XP/hr line summing every skill, aggregated across all sessions', async () => {
        instance.currentLootLogData = [
            {
                characterActionId: 1,
                actionHrid: '/actions/labyrinth/explore',
                actionCount: 10,
                startTime: '2026-08-01T00:00:00Z',
                endTime: '2026-08-01T01:00:00Z',
                totalActiveMillis: 3_600_000, // 1h
                drops: {},
                xpGains: { '/skills/stamina': 1000, '/skills/attack': 2000 },
            },
            {
                characterActionId: 2,
                actionHrid: '/actions/labyrinth/explore',
                actionCount: 10,
                startTime: '2026-08-02T00:00:00Z',
                endTime: '2026-08-02T01:00:00Z',
                totalActiveMillis: 3_600_000, // 1h - second stored session, same action
                drops: {},
                xpGains: { '/skills/stamina': 1000, '/skills/attack': 2000 },
            },
        ];

        await instance.openAnalyticsPanel();

        const overlay = document.querySelector('.mwi-loot-log-analytics-overlay');
        // Total time across both sessions is 2h; total XP across both skills per session is
        // 3000, summed across sessions is 6000 -> 3000/hr averaged over the whole 2h, not 6000/hr
        // as it would be if computed per single stored session.
        const totalChip = overlay.querySelector('.mwi-loot-log-xp-total');
        expect(totalChip).not.toBeNull();
        expect(totalChip.textContent).toContain('6.0K');
        expect(totalChip.textContent).toContain('(3.0K/hr)');

        instance.closeAnalyticsPanel();
    });

    test('the Labyrinth split toggle switches between one total row and one row per run', async () => {
        const lab = (startTime) => ({
            actionHrid: '/actions/labyrinth/explore',
            actionCount: 10,
            startTime,
            endTime: startTime,
            totalActiveMillis: 1000,
            drops: {},
            xpGains: {},
        });
        instance.splitLabyrinthRuns = false;
        instance.currentLootLogData = [lab('2026-08-01T00:00:00Z'), lab('2026-08-02T00:00:00Z')];

        await instance.openAnalyticsPanel();
        const rowCount = () =>
            document.querySelectorAll('.mwi-loot-log-analytics-overlay tbody > tr[style*="cursor"]').length;
        expect(rowCount()).toBe(1);

        const checkbox = document.querySelector('.mwi-loot-log-split-labyrinth');
        checkbox.checked = true;
        checkbox.dispatchEvent(new Event('change'));
        expect(rowCount()).toBe(2);
        expect(document.querySelectorAll('.mwi-loot-log-analytics-overlay').length).toBe(1);
        expect(document.querySelector('.mwi-loot-log-split-labyrinth').checked).toBe(true);

        instance.splitLabyrinthRuns = false;
        instance.closeAnalyticsPanel();
    });

    test('cleanup removes any injected button and closes an open panel', async () => {
        const panel = buildPanelHeader();
        document.body.appendChild(panel);
        instance.injectAnalyticsButton(panel);
        await instance.openAnalyticsPanel();

        instance.cleanup();

        expect(document.querySelector('.mwi-loot-log-analytics-btn')).toBeNull();
        expect(document.querySelector('.mwi-loot-log-analytics-overlay')).toBeNull();
    });
});

describe('LootLogStats getActionCategory game-i18n resolution', () => {
    let instance;

    beforeEach(async () => {
        document.body.innerHTML = '';
        gameI18nDict.actionNames = {};
        gameI18nDict.actionCategoryNames = {};
        gameI18nDict.skillNames = {};
        dataManager.getActionDetails.mockReset();
        dataManager.getActionDetails.mockReturnValue(null);
        instance = await lootLogStatsFeature.initialize();
    });

    test('layer 1: prefers actionCategoryNames via the action detail category HRID', () => {
        gameI18nDict.actionCategoryNames['/action_categories/labyrinth/labyrinth'] = '迷宫';
        // Even if skillNames also has a translation, layer 1 must win.
        gameI18nDict.skillNames['/skills/labyrinth'] = 'WRONG_LAYER';
        dataManager.getActionDetails.mockReturnValue({
            category: '/action_categories/labyrinth/labyrinth',
        });

        expect(instance.getActionCategory('/actions/labyrinth/explore')).toBe('迷宫');
    });

    test('layer 1 degrade: detail category present but actionCategoryNames misses -> falls through to skillNames', () => {
        gameI18nDict.skillNames['/skills/labyrinth'] = '迷宫技能';
        dataManager.getActionDetails.mockReturnValue({
            category: '/action_categories/labyrinth/labyrinth',
        });

        expect(instance.getActionCategory('/actions/labyrinth/explore')).toBe('迷宫技能');
    });

    test('detail present but without a category field falls through to the English fallback cleanly', () => {
        dataManager.getActionDetails.mockReturnValue({});
        expect(instance.getActionCategory('/actions/foraging/good')).toBe('Foraging');
    });

    test('layer 2: falls back to skillNames (/skills/<category segment>) when the action detail is missing', () => {
        gameI18nDict.skillNames['/skills/cooking'] = '烹饪';

        expect(instance.getActionCategory('/actions/cooking/donut')).toBe('烹饪');
    });

    test('layer 3: falls back to capitalized English HRID segment when both dictionaries miss', () => {
        expect(instance.getActionCategory('/actions/foraging/good')).toBe('Foraging');
        expect(instance.getActionCategory('/actions/labyrinth/explore')).toBe('Labyrinth');
    });
});
