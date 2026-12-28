/* @vitest-environment jsdom */
/**
 * Tests for Skilling Simulator/Optimizer per-Skill loadout retargeting (TLA-024/OPT-24).
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    selectionByActionType: new Map(), // actionTypeHrid -> {status, snapshot}
    usableByName: new Map(), // name -> snapshot
}));

vi.mock('../../core/loadout-state.js', () => ({
    default: {
        findSnapshotSelectionForActionType: vi.fn(
            (actionTypeHrid) => mocks.selectionByActionType.get(actionTypeHrid) || { status: 'none', snapshot: null }
        ),
        getUsableSnapshotByName: vi.fn((name) => mocks.usableByName.get(name) || null),
        getAllSnapshots: vi.fn(() => []),
        resolveSnapshot: vi.fn(() => null),
    },
}));

const { t } = await import('../../core/i18n.js');
const { SkillingSimulatorUI } = await import('./skilling-optimizer-ui.js');
const { default: domObserver } = await import('../../core/dom-observer.js');

function usableSnapshot(name, { equipment = [], drinks = [] } = {}) {
    return { name, isUsableForCalculation: true, equipment, drinks };
}

describe('per-Skill loadout retargeting (TLA-024/OPT-24)', () => {
    beforeEach(() => {
        mocks.selectionByActionType = new Map();
        mocks.usableByName = new Map();
    });

    test('a usable canonical loadout seeds Simulator equipment/drinks and Optimizer Compare together', () => {
        const snap = usableSnapshot('Forager Set', {
            equipment: [{ itemHrid: '/items/axe', itemLocationHrid: '/item_locations/main_hand', enhancementLevel: 4 }],
            drinks: [{ itemHrid: '/items/foraging_tea' }, {}, {}],
        });
        mocks.selectionByActionType.set('/action_types/foraging', { status: 'usable', snapshot: snap });
        mocks.usableByName.set('Forager Set', snap);

        const ui = new SkillingSimulatorUI();
        ui.currentSkill = 'Foraging';
        ui._ensureRetargetedForCurrentSkill();

        expect(ui.equipment.get('/item_locations/main_hand')).toEqual({ itemHrid: '/items/axe', enhancementLevel: 4 });
        expect(ui.teas).toEqual(['/items/foraging_tea', null, null]);
        expect(ui.optimizerLoadout).toBe(snap);
        expect(ui._simulatorLoadoutUnavailableName).toBeNull();
    });

    test('an unavailable preferred loadout fails closed and is not substituted with Current Gear/+0/stale gear', () => {
        mocks.selectionByActionType.set('/action_types/woodcutting', {
            status: 'unavailable',
            snapshot: { name: 'Old Woodcutting Set', isUsableForCalculation: false },
        });

        const ui = new SkillingSimulatorUI();
        // Simulate stale gear from a previously selected Skill still sitting in memory.
        ui.equipment = new Map([['/item_locations/main_hand', { itemHrid: '/items/old_axe', enhancementLevel: 10 }]]);
        ui.teas = ['/items/old_tea', null, null];
        ui.optimizerLoadout = { name: 'Some Other Loadout' };

        ui.currentSkill = 'Woodcutting';
        ui._ensureRetargetedForCurrentSkill();

        expect(ui.equipment.size).toBe(0);
        expect(ui.teas).toEqual([null, null, null]);
        expect(ui._simulatorLoadoutUnavailableName).toBe('Old Woodcutting Set');
        // Represented as unavailable (existing "(Unavailable)" rendering path), not dropped or
        // silently replaced by a different baseline.
        expect(ui.optimizerLoadout).toEqual({ name: 'Old Woodcutting Set' });
    });

    test('manual override after auto-selection is preserved until the next actual Skill change', async () => {
        const { default: loadouts } = await import('../../core/loadout-state.js');
        loadouts.findSnapshotSelectionForActionType.mockClear();
        const snap = usableSnapshot('Auto Seeded');
        mocks.selectionByActionType.set('/action_types/brewing', { status: 'usable', snapshot: snap });
        mocks.usableByName.set('Auto Seeded', snap);

        const ui = new SkillingSimulatorUI();
        ui.currentSkill = 'Brewing';
        ui._ensureRetargetedForCurrentSkill();
        expect(ui._retargetedForSkill).toBe('Brewing');

        // Manual edit after auto-selection.
        ui.equipment.set('/item_locations/main_hand', { itemHrid: '/items/manual_pick', enhancementLevel: 0 });

        // An unrelated call (e.g. a panel rebuild from switching mode) for the SAME Skill must not
        // re-seed and wipe the manual edit.
        ui._ensureRetargetedForCurrentSkill();
        expect(ui.equipment.get('/item_locations/main_hand')).toEqual({
            itemHrid: '/items/manual_pick',
            enhancementLevel: 0,
        });
        ui.teas = ['/items/manual_tea', null, null];
        ui.currentSkill = 'Milking';
        ui._ensureRetargetedForCurrentSkill();

        expect(ui.equipment.size).toBe(0);
        expect(ui.teas).toEqual([null, null, null]);
        expect(ui.optimizerLoadout).toBeNull();
        expect(ui._simulatorLoadoutUnavailableName).toBeNull();
        expect(loadouts.findSnapshotSelectionForActionType.mock.calls).toEqual([
            ['/action_types/brewing'],
            ['/action_types/milking'],
        ]);
    });
});

describe('Equipment Progression table cell builders (Cost/Profit/XP-ratio/Payback columns)', () => {
    test('_makeCostCell shows a dash placeholder when there is no cost and no incomplete-price flag', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeCostCell(0, false, null).textContent).toBe('—');
    });

    test('_makeCostCell shows the formatted cost', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeCostCell(2_000_000, false, null).textContent).toContain('2.0M');
    });

    test('_makeCostCell marks an unresolved price as approximate with a leading "~"', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeCostCell(0, true, null).textContent).toContain('~');
    });

    test('_makeDeltaCell shows a dash when there is no gain over baseline', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeDeltaCell(0, 10_000, null).textContent).toBe('—');
        expect(ui._makeDeltaCell(-50, 10_000, null).textContent).toBe('—');
        expect(ui._makeDeltaCell(50, 0, null).textContent).toBe('—');
    });

    test('_makeDeltaCell shows the raw gain and a gain percentage', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeDeltaCell(600, 10_000, null).textContent).toBe('+600 (+6.0%)');
    });

    test('_makeRatioCell shows a dash without a cost, a gain, or a baseline to divide by', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeRatioCell(500, 100_000, 0, false).textContent).toBe('—');
        expect(ui._makeRatioCell(-50, 100_000, 1_000_000, false).textContent).toBe('—');
        expect(ui._makeRatioCell(500, 0, 1_000_000, false).textContent).toBe('—');
    });

    test('_makeRatioCell shows gold cost per 0.01 percentage point of XP/hr gain', () => {
        const ui = new SkillingSimulatorUI();
        // 5% XP gain (pctPoints = (5,000/100,000)*100 = 5) for a 1M gold cost.
        // 5 / 0.01 = 500 increments; 1M / 500 = 2,000.
        expect(ui._makeRatioCell(5_000, 100_000, 1_000_000, false).textContent).toBe('2.0K');
    });

    test('_makeRatioCell marks an incomplete cost as approximate', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makeRatioCell(5_000, 100_000, 1_000_000, true).textContent).toBe('~2.0K');
    });

    test('the metric row keeps the different XP and Gold ratios in their own columns', () => {
        const ui = new SkillingSimulatorUI();
        const row = document.createElement('tr');
        ui._appendMetricCells(row, { cost: 1_000_000, xpScore: 105_000, goldScore: 22_000 }, 100_000, 20_000, null);
        expect(row.cells).toHaveLength(6);
        expect(row.cells[2].textContent).toBe('1.0K');
        expect(row.cells[4].textContent).toBe('2.0K');
        expect(ui._makeRatioCell(0, 10_000, 1_000_000, false).textContent).toBe('—');
    });

    test('_makePaybackCell shows a dash without a cost or a real Gold/hr gain', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makePaybackCell(0, false, 100_000).textContent).toBe('—');
        expect(ui._makePaybackCell(1_000_000, false, 0).textContent).toBe('—');
    });

    test('_makePaybackCell shows a compact payback time derived from the Gold/hr gain', () => {
        const ui = new SkillingSimulatorUI();
        // 1,000,000 gold cost / 100,000 gold/hr gain = 10 hours to break even.
        expect(ui._makePaybackCell(1_000_000, false, 100_000).textContent).toBe('10h');
    });

    test('_makePaybackCell marks an unresolved price as approximate', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._makePaybackCell(1_000_000, true, 100_000).textContent).toBe('~10h');
    });
});

describe('_computeSlotMetrics - Equipment Progression sort metrics', () => {
    function makeSlotData(entryOverrides) {
        return {
            name: 'Test Slot',
            candidateCount: 1,
            progression: [
                {
                    breakpoint: 7,
                    enhancementLevel: 7,
                    itemHrid: '/items/test_item',
                    itemName: 'Test Item',
                    score: 0,
                    hasMissingPrice: false,
                    cost: 0,
                    costIsIncomplete: false,
                    xpScore: 0,
                    goldScore: 0,
                    isChange: true,
                    ...entryOverrides,
                },
            ],
        };
    }

    test('no breakpoint beats baseline -> entry is null and every derived metric is unranked', () => {
        const ui = new SkillingSimulatorUI();
        const slotData = makeSlotData({ xpScore: 100, goldScore: 0 });
        const metrics = ui._computeSlotMetrics(slotData, /* xpBaseline */ 100, /* goldBaseline */ 0);
        expect(metrics.entry).toBeNull();
        expect(metrics.xpPerMillion).toBeNull();
        expect(metrics.paybackHours).toBeNull();
        expect(metrics.xpRatio).toBeNull();
        expect(metrics.profitRatio).toBeNull();
    });

    test('XP gain over a real cost produces XP/hr-per-1M-gold, a gain percentage, and a G/0.01% Exp/Hr ratio', () => {
        const ui = new SkillingSimulatorUI();
        const slotData = makeSlotData({ cost: 2_000_000, xpScore: 10_600, goldScore: 0 });
        const metrics = ui._computeSlotMetrics(slotData, 10_000, 0);
        expect(metrics.entry).not.toBeNull();
        expect(metrics.xpDelta).toBe(600);
        expect(metrics.xpPct).toBeCloseTo(6);
        expect(metrics.xpPerMillion).toBeCloseTo(300);
        expect(metrics.paybackHours).toBeNull();
        // Matches _makeRatioCell exactly: cost / ((xpDelta/xpBaseline)*100 / 0.01)
        expect(metrics.xpRatio).toBeCloseTo(2_000_000 / 600);
        expect(metrics.profitRatio).toBeNull(); // goldBaseline is 0 here, so unrankable
    });

    test('Gold gain over a real cost produces a payback time in hours and a G/0.01% Profit ratio', () => {
        const ui = new SkillingSimulatorUI();
        const slotData = makeSlotData({ cost: 1_000_000, xpScore: 0, goldScore: 56_000 });
        const metrics = ui._computeSlotMetrics(slotData, 0, 50_000);
        expect(metrics.goldDelta).toBe(6_000);
        expect(metrics.paybackHours).toBeCloseTo(1_000_000 / 6_000);
        expect(metrics.xpPerMillion).toBeNull();
        // Matches _makeProfitRatioCell exactly: cost / ((goldDelta/goldBaseline)*100 / 0.01)
        expect(metrics.profitRatio).toBeCloseTo(1_000_000 / 1_200);
        expect(metrics.xpRatio).toBeNull(); // xpBaseline is 0 here, so unrankable
    });

    test('a zero net cost with a real gain is the best possible xpPerMillion/payback, but the ratio columns require a strictly positive cost', () => {
        const ui = new SkillingSimulatorUI();
        const slotData = makeSlotData({ cost: 0, xpScore: 500, goldScore: 500 });
        const metrics = ui._computeSlotMetrics(slotData, 100, 100);
        expect(metrics.xpPerMillion).toBe(Infinity);
        expect(metrics.paybackHours).toBe(0);
        expect(metrics.xpRatio).toBeNull();
        expect(metrics.profitRatio).toBeNull();
    });

    test('incomplete cost has approximate ratios and no payback or XP per million', () => {
        const ui = new SkillingSimulatorUI();
        const slotData = makeSlotData({ cost: 1_000_000, costIsIncomplete: true, xpScore: 105_000, goldScore: 22_000 });
        const metrics = ui._computeSlotMetrics(slotData, 100_000, 20_000);
        expect(metrics.xpPerMillion).toBeNull();
        expect(metrics.paybackHours).toBeNull();
        expect(metrics.xpRatio).toBeCloseTo(2000);
        expect(metrics.profitRatio).toBeCloseTo(1000);
        const row = document.createElement('tr');
        ui._appendMetricCells(row, metrics.entry, 100_000, 20_000, null);
        expect(row.cells[2].textContent).toBe('~1.0K');
        expect(row.cells[4].textContent).toBe('~2.0K');
    });
});

describe('_sortValueFor - Equipment Progression sort ordering', () => {
    test('a slot with nothing actionable always sorts last, regardless of mode', () => {
        const ui = new SkillingSimulatorUI();
        for (const mode of ['value', 'payback', 'cost', 'xpGain', 'goldGain', 'xpRatio', 'profitRatio']) {
            expect(ui._sortValueFor({ entry: null }, 'xp', mode)).toBe(Infinity);
        }
    });

    test('"payback" mode ranks by paybackHours ascending, with no-payback rows unranked', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._sortValueFor({ entry: {}, paybackHours: 5 }, 'xp', 'payback')).toBe(5);
        expect(ui._sortValueFor({ entry: {}, paybackHours: null }, 'xp', 'payback')).toBe(Infinity);
    });

    test('"cost" mode ranks by raw cost ascending', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._sortValueFor({ entry: {}, cost: 2_000_000 }, 'xp', 'cost')).toBe(2_000_000);
    });

    test('"xpGain"/"goldGain" modes rank by percentage descending (negated for ascending sort)', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._sortValueFor({ entry: {}, xpPct: 6 }, 'xp', 'xpGain')).toBe(-6);
        expect(ui._sortValueFor({ entry: {}, goldPct: 12 }, 'xp', 'goldGain')).toBe(-12);
    });

    test('"xpRatio"/"profitRatio" modes rank by the G/0.01% ratio ascending (cheapest first), with unrankable rows sorted last', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._sortValueFor({ entry: {}, xpRatio: 3333.33 }, 'xp', 'xpRatio')).toBeCloseTo(3333.33);
        expect(ui._sortValueFor({ entry: {}, xpRatio: null }, 'xp', 'xpRatio')).toBe(Infinity);
        expect(ui._sortValueFor({ entry: {}, profitRatio: 166.67 }, 'xp', 'profitRatio')).toBeCloseTo(166.67);
        expect(ui._sortValueFor({ entry: {}, profitRatio: null }, 'xp', 'profitRatio')).toBe(Infinity);
    });

    test('"value" mode uses XP/hr-per-gold for an XP-goal skill and payback for a Gold-goal skill', () => {
        const ui = new SkillingSimulatorUI();
        expect(ui._sortValueFor({ entry: {}, xpPerMillion: 300 }, 'xp', 'value')).toBe(-300);
        expect(ui._sortValueFor({ entry: {}, xpPerMillion: null }, 'xp', 'value')).toBe(Infinity);
        expect(ui._sortValueFor({ entry: {}, paybackHours: 10 }, 'gold', 'value')).toBe(10);
        expect(ui._sortValueFor({ entry: {}, paybackHours: null }, 'gold', 'value')).toBe(Infinity);
    });
});

describe('_renderOptimizerResults - Equipment Progression sort control', () => {
    function makeSlot(name, { cost, xpDelta, xpBaseline, goldDelta = 0, goldBaseline = 0 }) {
        return {
            name,
            candidateCount: 1,
            progression: [
                {
                    breakpoint: 7,
                    enhancementLevel: 7,
                    itemHrid: `/items/${name.toLowerCase()}`,
                    itemName: name,
                    score: xpBaseline + xpDelta,
                    hasMissingPrice: false,
                    cost,
                    costIsIncomplete: false,
                    xpScore: xpBaseline + xpDelta,
                    goldScore: goldBaseline + goldDelta,
                    isChange: true,
                },
            ],
        };
    }

    function slotLabelOrder(container) {
        return [...container.querySelectorAll('tbody tr')]
            .map((tr) => tr.querySelector('td')?.querySelector('span')?.textContent)
            .filter((t) => ['Alpha', 'Bravo', 'Charlie'].includes(t));
    }

    function buildResult() {
        const xpBaseline = 10_000;
        return {
            goal: 'xp',
            xpBaseline,
            goldBaseline: 0,
            slots: {
                '/item_locations/a': makeSlot('Alpha', { cost: 3_000_000, xpDelta: 600, xpBaseline }),
                '/item_locations/b': makeSlot('Bravo', { cost: 1_000_000, xpDelta: 100, xpBaseline }),
                '/item_locations/c': makeSlot('Charlie', { cost: 500_000, xpDelta: 1_000, xpBaseline }),
            },
        };
    }

    test('defaults to "Best Value" (XP/hr per gold, descending) ahead of raw slot order', () => {
        const ui = new SkillingSimulatorUI();
        const container = document.createElement('div');
        ui._renderOptimizerResults(container, buildResult(), null, null);
        // Ratios: Charlie 2000, Alpha 200, Bravo 100 - not the raw a/b/c insertion order.
        expect(slotLabelOrder(container)).toEqual(['Charlie', 'Alpha', 'Bravo']);
    });

    test('sort changes move intact tier groups and keep the house room last without rebuilding results', () => {
        const ui = new SkillingSimulatorUI();
        const container = document.createElement('div');
        const result = buildResult();
        const tiers = result.slots['/item_locations/a'].progression;
        tiers.push({ ...tiers[0], itemHrid: '/items/upgrade', itemName: 'Upgrade', enhancementLevel: 10 });
        result.houseRoomCandidate = { ...tiers[0], roomName: 'Shed', currentLevel: 1, targetLevel: 2 };
        ui._renderOptimizerResults(container, result, null, null);

        const select = container.querySelector('select');
        const [charlie, alpha, upgrade, bravo, house] = container.querySelectorAll('tbody tr');
        expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
        expect(upgrade.textContent).toContain('Upgrade');
        expect(house.textContent).toContain('Shed');
        select.value = 'cost';
        select.dispatchEvent(new Event('change'));
        expect(container.querySelector('select')).toBe(select);
        const rows = container.querySelectorAll('tbody tr');
        [charlie, bravo, alpha, upgrade, house].forEach((row, i) => expect(rows[i]).toBe(row));
        select.value = 'slot';
        select.dispatchEvent(new Event('change'));
        expect(slotLabelOrder(container)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });

    test('switching to "Cost (cheapest)" re-renders in ascending cost order without re-Optimizing', () => {
        const ui = new SkillingSimulatorUI();
        const container = document.createElement('div');
        ui._renderOptimizerResults(container, buildResult(), null, null);

        const select = container.querySelector('select');
        select.value = 'cost';
        select.dispatchEvent(new Event('change'));

        // Costs: Charlie 500k, Bravo 1M, Alpha 3M.
        expect(slotLabelOrder(container)).toEqual(['Charlie', 'Bravo', 'Alpha']);
        expect(ui.optimizerSortMode).toBe('cost');
    });

    test('switching to "G/0.01% Exp/Hr (cheapest)" re-renders in ascending xpRatio order', () => {
        const ui = new SkillingSimulatorUI();
        const container = document.createElement('div');
        ui.optimizerSortMode = 'slot';
        ui._renderOptimizerResults(container, buildResult(), null, null);
        expect(slotLabelOrder(container)).toEqual(['Alpha', 'Bravo', 'Charlie']);

        const select = container.querySelector('select');
        select.value = 'xpRatio';
        select.dispatchEvent(new Event('change'));

        // xpRatio = cost / ((xpDelta/xpBaseline)*10000): Charlie 500, Alpha 5000, Bravo 10000.
        expect(slotLabelOrder(container)).toEqual(['Charlie', 'Alpha', 'Bravo']);
        expect(ui.optimizerSortMode).toBe('xpRatio');
    });

    test('switching to "G/0.01% Profit (cheapest)" re-renders in ascending profitRatio order', () => {
        const ui = new SkillingSimulatorUI();
        const goldBaseline = 100_000;
        const result = {
            goal: 'gold',
            xpBaseline: 0,
            goldBaseline,
            slots: {
                '/item_locations/a': makeSlot('Alpha', {
                    cost: 3_000_000,
                    xpDelta: 0,
                    xpBaseline: 0,
                    goldDelta: 6_000,
                    goldBaseline,
                }),
                '/item_locations/b': makeSlot('Bravo', {
                    cost: 1_000_000,
                    xpDelta: 0,
                    xpBaseline: 0,
                    goldDelta: 1_000,
                    goldBaseline,
                }),
                '/item_locations/c': makeSlot('Charlie', {
                    cost: 500_000,
                    xpDelta: 0,
                    xpBaseline: 0,
                    goldDelta: 10_000,
                    goldBaseline,
                }),
            },
        };
        const container = document.createElement('div');
        ui.optimizerSortMode = 'slot';
        ui._renderOptimizerResults(container, result, null, null);
        expect(slotLabelOrder(container)).toEqual(['Alpha', 'Bravo', 'Charlie']);

        const select = container.querySelector('select');
        select.value = 'profitRatio';
        select.dispatchEvent(new Event('change'));

        // profitRatio = cost / ((goldDelta/goldBaseline)*10000):
        // Alpha 3e6/600=5000, Bravo 1e6/100=10000, Charlie 5e5/1000=500.
        expect(slotLabelOrder(container)).toEqual(['Charlie', 'Alpha', 'Bravo']);
        expect(ui.optimizerSortMode).toBe('profitRatio');
    });

    test('"Slot Order" preserves the original insertion order', () => {
        const ui = new SkillingSimulatorUI();
        const container = document.createElement('div');
        ui.optimizerSortMode = 'slot';
        ui._renderOptimizerResults(container, buildResult(), null, null);
        expect(slotLabelOrder(container)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });
});

describe("_groupTiers - tier cost follows the tier's first breakpoint", () => {
    const entry = (itemHrid, enhancementLevel, cost, extra = {}) => ({
        itemHrid,
        itemName: itemHrid,
        enhancementLevel,
        score: 100,
        hasMissingPrice: false,
        isOutlier: false,
        xpScore: 110,
        goldScore: 120,
        cost,
        costIsIncomplete: false,
        ...extra,
    });

    test('a tier spanning several breakpoints keeps the first breakpoint cost, matching its scores and label', () => {
        const ui = new SkillingSimulatorUI();
        const tiers = ui._groupTiers([
            entry('/items/brewers_bottoms', 7, 285e6),
            entry('/items/brewers_bottoms', 10, 5e9, { xpScore: 130, goldScore: 140, isOutlier: true }),
            entry('/items/brewers_bottoms', 20, 577.7e9, { xpScore: 200, goldScore: 300, hasMissingPrice: true }),
        ]);

        expect(tiers).toHaveLength(1);
        expect(tiers[0].fromLevel).toBe(7);
        expect(tiers[0].toLevel).toBe(20);
        expect(tiers[0].cost).toBe(285e6);
        expect(tiers[0].xpScore).toBe(110);
        expect(tiers[0].goldScore).toBe(120);
        expect(tiers[0]).toMatchObject({ hasMissingPrice: true, isOutlier: false });
    });

    test('a missing winner closes the preceding tier and a later winner starts a fresh one', () => {
        const ui = new SkillingSimulatorUI();
        const progression = [
            entry('/items/cape', 7, 100),
            entry(null, 10, 0),
            entry('/items/cape', 12, 300),
            entry(null, 13, 0),
        ];
        const tbody = document.createElement('tbody');
        ui._appendSlotTableRows(
            tbody,
            { progression, locationHrid: '/item_locations/back', name: 'Back' },
            null,
            0,
            0,
            null
        );
        expect(tbody.rows).toHaveLength(2);
        expect(tbody.rows[0].textContent).toContain('+7–+7');
        expect(tbody.rows[1].textContent).toContain('+12–+12');
    });

    test('costIsIncomplete also stays with the first breakpoint', () => {
        const ui = new SkillingSimulatorUI();
        const tiers = ui._groupTiers([
            entry('/items/brewers_bottoms', 7, 285e6),
            entry('/items/brewers_bottoms', 20, 0, { costIsIncomplete: true }),
        ]);

        expect(tiers[0].costIsIncomplete).toBe(false);
    });

    test('a new item starts a new tier with its own first-breakpoint cost', () => {
        const ui = new SkillingSimulatorUI();
        const tiers = ui._groupTiers([
            entry('/items/a', 7, 1e6),
            entry('/items/a', 10, 9e6),
            entry('/items/b', 12, 4e6),
            entry('/items/b', 20, 8e9),
        ]);

        expect(tiers.map((tier) => tier.cost)).toEqual([1e6, 4e6]);
    });
});

test('the run button recovers from a failed simulation and skips work after panel replacement', () => {
    vi.useFakeTimers();
    const ui = new SkillingSimulatorUI();
    ui.currentMode = 'simulator';
    ui.currentSkill = 'Crafting';
    const run = vi.spyOn(ui, '_runSimulation').mockImplementation(() => {
        throw new Error('simulated failure');
    });
    const panel = ui._buildPanel();
    document.body.appendChild(panel);
    try {
        const label = t('skillingOptimizer.simulateButton');
        const button = [...panel.querySelectorAll('button')].find((btn) => btn.textContent === label);
        button.click();
        expect(button.disabled).toBe(true);
        expect(button.textContent).toBe(t('skillingOptimizer.simulatingButton'));
        expect(run).not.toHaveBeenCalled();
        expect(() => vi.advanceTimersByTime(50)).toThrow('simulated failure');
        expect(button.disabled).toBe(false);
        expect(button.textContent).toBe(label);
        button.click();
        panel.remove();
        vi.advanceTimersByTime(50);
        expect(run).toHaveBeenCalledTimes(1);
    } finally {
        panel.remove();
        ui.cleanup();
        vi.useRealTimers();
    }
});

test('item search reuses rows, keeps locked choices separate and cancels delayed listeners on close', () => {
    vi.useFakeTimers();
    const ui = new SkillingSimulatorUI();
    const makeRow = vi.spyOn(ui, '_makePickerRow');
    const onSelect = vi.fn();
    const anchor = document.createElement('button');
    try {
        ui._openItemPicker(
            anchor,
            [
                { hrid: '/items/b', name: 'Beta', available: false },
                { hrid: '/items/a', name: 'Alpha' },
            ],
            null,
            onSelect
        );
        const input = ui._picker.querySelector('input');
        const list = ui._picker.lastElementChild;
        const [empty, alpha, separator, beta] = list.children;
        expect(alpha.textContent).toBe('Alpha');
        expect(beta.textContent).toBe('Beta');
        input.value = 'ALP';
        input.dispatchEvent(new Event('input'));
        expect(beta.style.display).toBe('none');
        expect(separator.style.display).toBe('none');
        expect(empty.style.display).not.toBe('none');
        input.value = '';
        input.dispatchEvent(new Event('input'));
        expect(separator.style.display).not.toBe('none');
        expect(beta.style.display).toBe('flex');
        expect(makeRow).toHaveBeenCalledTimes(2);
        beta.click();
        expect(onSelect).not.toHaveBeenCalled();
        alpha.click();
        expect(onSelect).toHaveBeenCalledWith('/items/a');
        expect(ui._picker).toBeNull();
        const addListener = vi.spyOn(document, 'addEventListener');
        try {
            vi.advanceTimersByTime(100);
            expect(addListener).not.toHaveBeenCalledWith('click', expect.any(Function), true);
        } finally {
            addListener.mockRestore();
        }
    } finally {
        ui.cleanup();
        vi.useRealTimers();
    }
});

describe('tab injection watcher', () => {
    let ui;

    beforeEach(() => {
        document.body.innerHTML = '';
        ui = new SkillingSimulatorUI();
    });

    afterEach(() => {
        ui.cleanup();
        vi.restoreAllMocks();
    });

    function tabBar() {
        const bar = document.createElement('div');
        bar.innerHTML = '<div role="tablist"><button role="tab">Loadouts</button></div>';
        return bar;
    }

    test('registers with the shared observer instead of watching the whole document', () => {
        const register = vi.spyOn(domObserver, 'register');

        ui.initialize();

        expect(register).toHaveBeenCalledTimes(1);
        expect(register.mock.calls[0][0]).toBe('SkillingSimulatorUI');
    });

    test('only wakes for a tab list or the Loadouts panel', () => {
        const register = vi.spyOn(domObserver, 'register');
        ui.initialize();
        const { filter } = register.mock.calls[0][2];

        const panel = document.createElement('div');
        panel.className = 'LoadoutsPanel_loadoutsPanel__x1';
        const unrelated = document.createElement('div');
        unrelated.innerHTML = '<span class="Item_item__a">x</span>';

        expect(filter(tabBar())).toBe(true);
        expect(filter(panel)).toBe(true);
        expect(filter(unrelated)).toBe(false);
    });

    test('adds the tab when the tab bar appears later, and not twice', () => {
        const register = vi.spyOn(domObserver, 'register');
        ui.initialize();
        const callback = register.mock.calls[0][1];
        expect(document.querySelector('.toolasha-skilling-opt-tab')).toBeNull();

        document.body.appendChild(tabBar());
        callback();
        callback();

        expect(document.querySelectorAll('.toolasha-skilling-opt-tab')).toHaveLength(1);
    });

    test('unregisters on cleanup', () => {
        const unregister = vi.fn();
        vi.spyOn(domObserver, 'register').mockReturnValue(unregister);
        ui.initialize();

        ui.cleanup();

        expect(unregister).toHaveBeenCalledTimes(1);
    });
});

test.each(['drag', 'resize'])('cleanup releases an active %s gesture', (kind) => {
    const ui = new SkillingSimulatorUI();
    const panel = document.createElement('div');
    document.body.appendChild(panel);
    ui.panel = panel;
    const handle = document.createElement('div');
    panel.appendChild(handle);
    if (kind === 'drag') ui._setupDrag(handle, null);
    else ui._setupResize(handle);
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 15, clientY: 20 }));
    expect(kind === 'drag' ? panel.style.left : panel.style.width).not.toBe('');
    ui.cleanup();
    const layout = panel.style.cssText;
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 1000, clientY: 1000 }));
    expect(panel.style.cssText).toBe(layout);
    expect(ui.isDragging).toBe(false);
});
