import { beforeEach, describe, expect, test, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
    state: {
        actions: [],
        inventory: [],
        details: {},
        itemDetails: {},
        timings: {},
        combat: null,
        drinks: {},
        run: null,
        runs: [],
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getCurrentActions: vi.fn(() => state.actions),
        getInventory: vi.fn(() => state.inventory),
        getActionDetails: vi.fn((hrid) => state.details[hrid]),
        getItemDetails: vi.fn((hrid) => state.itemDetails[hrid]),
        getInitClientData: vi.fn(() => ({ itemDetailMap: {} })),
    },
}));

vi.mock('../actions/action-time-display.js', () => ({
    default: {
        buildInventoryLookup: vi.fn((inventory) => {
            const byHrid = {};
            const byEnhancedKey = {};
            for (const item of inventory) {
                byHrid[item.itemHrid] = (byHrid[item.itemHrid] || 0) + item.count;
                const key = `${item.itemHrid}::${item.enhancementLevel || 0}`;
                byEnhancedKey[key] = (byEnhancedKey[key] || 0) + item.count;
            }
            return { byHrid, byEnhancedKey };
        }),
        calculateSingleQueueActionTime: vi.fn((actionObj) => state.timings[actionObj.actionHrid]),
        parseItemHash: vi.fn((hash) => {
            const [itemHrid, level] = hash.split('::');
            return { itemHrid, level: Number(level || 0) };
        }),
    },
}));

vi.mock('../combat/dungeon-tracker.js', () => ({
    default: { getCurrentRun: vi.fn(() => state.run) },
}));

vi.mock('../combat/dungeon-tracker-storage.js', () => ({
    default: {
        getTeamKey: vi.fn((names) => names.sort().join(',')),
        getAllRuns: vi.fn(async () => state.runs),
    },
}));

vi.mock('../combat-stats/combat-stats-data-collector.js', () => ({
    default: { getLatestData: vi.fn(() => state.combat) },
}));

vi.mock('../../utils/action-context.js', () => ({
    resolveActionContext: vi.fn(() => ({ equipment: new Map(), drinks: [] })),
    resolveCurrentActionContext: vi.fn(() => ({ equipment: new Map(), drinks: [] })),
}));

vi.mock('../../utils/drink-calculator.js', () => ({
    calculateDrinkRemainingSeconds: vi.fn((type) => state.drinks[type] || []),
}));

vi.mock('../../utils/tea-parser.js', () => ({
    getDrinkConcentration: vi.fn(() => 0),
    parseArtisanBonus: vi.fn(() => 0),
    parseGatheringBonus: vi.fn(() => 0),
    parseGourmetBonus: vi.fn(() => 0),
}));

vi.mock('../../core/loadout-state.js', () => ({
    default: { findSnapshotForActionType: vi.fn(() => null), getEffectiveSnapshot: vi.fn(() => null) },
}));

const { getCombatUse, getDrinkUse, getItemConsumption, getKeyUse, getPerRunUse, getQueueUse } =
    await import('./item-consumption.js');

const { default: actionTimeDisplay } = await import('../actions/action-time-display.js');

const CHEESE = '/items/cheese';
const MILK = '/items/milk';
const INV = '/item_locations/inventory';

function craft(hrid, inputs, extra = {}) {
    return { hrid, type: '/action_types/cooking', inputItems: inputs, outputItems: [], ...extra };
}

function timing(overrides) {
    return {
        totalTime: 600,
        actionTimeSeconds: 600,
        count: 100,
        baseActionsNeeded: 100,
        isTrulyInfinite: false,
        isInfinite: false,
        materialLimit: null,
        limitType: null,
        timingUnavailable: false,
        ...overrides,
    };
}

function queued(actionHrid, extra = {}) {
    return { id: actionHrid, actionHrid, hasMaxCount: true, maxCount: 100, currentCount: 0, ...extra };
}

beforeEach(() => {
    state.actions = [];
    state.inventory = [];
    state.details = {};
    state.itemDetails = {};
    state.timings = {};
    state.combat = null;
    state.drinks = {};
    state.run = null;
    state.runs = [];
});

describe('getPerRunUse', () => {
    test('applies the artisan reduction to recipe inputs only', () => {
        const details = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 10 }], { upgradeItemHrid: CHEESE });

        expect(getPerRunUse(details, {}, 0.1, MILK, 0)).toEqual({ perRun: 9, approximate: false });
        expect(getPerRunUse(details, {}, 0.1, CHEESE, 0)).toEqual({ perRun: 1, approximate: false });
        expect(getPerRunUse(details, {}, 0.1, '/items/other', 0)).toBeNull();
        expect(getPerRunUse(details, {}, 0.1, MILK, 3)).toBeNull();
    });

    test('alchemy: exact for the item and coins, approximate for the catalyst', () => {
        state.itemDetails['/items/sword'] = { itemLevel: 10, alchemyDetail: { bulkMultiplier: 2 } };
        const details = { hrid: '/actions/alchemy/decompose', type: '/action_types/alchemy' };
        const action = {
            primaryItemHash: '/items/sword::0',
            secondaryItemHash: '/items/catalyst_of_decomposition::0',
        };

        expect(getPerRunUse(details, action, 0, '/items/sword', 0)).toEqual({ perRun: 2, approximate: false });
        expect(getPerRunUse(details, action, 0, '/items/sword', 1)).toBeNull();
        expect(getPerRunUse(details, action, 0, '/items/coin', 0)).toEqual({ perRun: 200, approximate: false });
        expect(getPerRunUse(details, action, 0, '/items/catalyst_of_decomposition', 0)).toEqual({
            perRun: 0.6,
            approximate: true,
        });
    });
});

describe('getQueueUse', () => {
    test('reports what the queue uses and what is left when the stock outlasts it', () => {
        state.inventory = [{ itemHrid: MILK, count: 1000, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 4 }]);
        state.timings['/actions/cooking/a'] = timing({ count: 100 });

        expect(getQueueUse(MILK)).toEqual({ kind: 'afterQueue', used: 400, left: 600, approximate: false });
    });

    test('reports when the item runs out, counting the time of the actions before it', () => {
        state.inventory = [
            { itemHrid: MILK, count: 50, itemLocationHrid: INV },
            { itemHrid: CHEESE, count: 5000, itemLocationHrid: INV },
        ];
        state.actions = [queued('/actions/cooking/a'), queued('/actions/cooking/b')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: CHEESE, count: 1 }]);
        state.details['/actions/cooking/b'] = craft('/actions/cooking/b', [{ itemHrid: MILK, count: 5 }]);
        state.timings['/actions/cooking/a'] = timing({ count: 100, totalTime: 1000 });
        state.timings['/actions/cooking/b'] = timing({
            count: 10,
            totalTime: 200,
            limitType: `material:${MILK}`,
        });

        expect(getQueueUse(MILK)).toEqual({ kind: 'depletes', seconds: 1200, approximate: false });
    });

    test('reports a run-out when the queue is sized to use up the whole stock', () => {
        state.inventory = [{ itemHrid: MILK, count: 300, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 3 }]);
        state.timings['/actions/cooking/a'] = timing({ count: 100, totalTime: 900 });

        expect(getQueueUse(MILK)).toEqual({ kind: 'depletes', seconds: 900, approximate: false });
    });

    test('an item the queue does not use has no result', () => {
        state.inventory = [{ itemHrid: MILK, count: 50, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: CHEESE, count: 1 }]);
        state.timings['/actions/cooking/a'] = timing();

        expect(getQueueUse(MILK)).toBeNull();
    });

    test('an item you do not hold has no result', () => {
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 1 }]);
        state.timings['/actions/cooking/a'] = timing();

        expect(getQueueUse(MILK)).toBeNull();
    });

    test('fails closed on an action whose outcome cannot be predicted', () => {
        state.inventory = [{ itemHrid: MILK, count: 50, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 1 }]);
        state.timings['/actions/cooking/a'] = timing({ count: 10 });
        expect(getQueueUse(MILK)).toMatchObject({ used: 10, left: 40 });

        state.actions.unshift(queued('/actions/enhancing/enhance'));
        state.timings['/actions/enhancing/enhance'] = timing();
        state.details['/actions/enhancing/enhance'] = {
            hrid: '/actions/enhancing/enhance',
            type: '/action_types/enhancing',
        };

        expect(getQueueUse(MILK)).toBeNull();
    });

    test('fails closed when timing is unavailable', () => {
        state.inventory = [{ itemHrid: MILK, count: 50, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 1 }]);
        state.timings['/actions/cooking/a'] = timing({ timingUnavailable: true });

        expect(getQueueUse(MILK)).toBeNull();
    });

    test('does not claim what is left when an earlier action can drop the item at random', () => {
        state.inventory = [{ itemHrid: MILK, count: 100, itemLocationHrid: INV }];
        state.actions = [queued('/actions/milking/cow'), queued('/actions/cooking/a')];
        state.details['/actions/milking/cow'] = {
            hrid: '/actions/milking/cow',
            type: '/action_types/milking',
            inputItems: [],
            outputItems: [],
            dropTable: [{ itemHrid: MILK }],
        };
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: MILK, count: 1 }]);
        state.timings['/actions/milking/cow'] = timing({ count: 10 });
        state.timings['/actions/cooking/a'] = timing({ count: 20 });

        expect(getQueueUse(MILK)).toEqual({ kind: 'afterQueue', used: 20, left: null, approximate: false });
    });

    test('marks an alchemy catalyst as approximate', () => {
        const catalyst = '/items/catalyst_of_decomposition';
        state.inventory = [{ itemHrid: catalyst, count: 30, itemLocationHrid: INV }];
        state.actions = [queued('/actions/alchemy/decompose', { primaryItemHash: '/items/sword::0' })];
        state.actions[0].secondaryItemHash = `${catalyst}::0`;
        state.details['/actions/alchemy/decompose'] = {
            hrid: '/actions/alchemy/decompose',
            type: '/action_types/alchemy',
            inputItems: [],
            outputItems: [],
        };
        state.itemDetails['/items/sword'] = { itemLevel: 1, alchemyDetail: { bulkMultiplier: 1 } };
        state.timings['/actions/alchemy/decompose'] = timing({ count: 10 });

        expect(getQueueUse(catalyst)).toEqual({ kind: 'afterQueue', used: 6, left: 24, approximate: true });
    });
});

describe('getDrinkUse', () => {
    beforeEach(() => {
        state.inventory = [{ itemHrid: '/items/tea', count: 12, itemLocationHrid: INV }];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', []);
        state.drinks['/action_types/cooking'] = [{ itemHrid: '/items/tea', totalSeconds: 8000 }];
        state.drinks['/action_types/brewing'] = [{ itemHrid: '/items/tea', totalSeconds: 9000 }];
    });

    test('lists the skills with a running or queued action that slot the drink', () => {
        state.details['/actions/brewing/b'] = { type: '/action_types/brewing' };
        state.actions = [queued('/actions/cooking/a'), queued('/actions/brewing/b'), queued('/actions/cooking/a')];

        expect(getDrinkUse('/items/tea')).toEqual([
            { actionTypeHrid: '/action_types/cooking', seconds: 8000, stock: 12 },
            { actionTypeHrid: '/action_types/brewing', seconds: 9000, stock: 12 },
        ]);
    });

    test('says nothing without a running or queued action of that skill', () => {
        expect(getDrinkUse('/items/tea')).toEqual([]);
    });
});

describe('getCombatUse', () => {
    beforeEach(() => {
        state.inventory = [{ itemHrid: '/items/donut', count: 120, itemLocationHrid: INV }];
        state.combat = {
            players: [
                { isCurrentPlayer: false, consumables: [{ itemHrid: '/items/donut', consumptionRate: 1 }] },
                { isCurrentPlayer: true, consumables: [{ itemHrid: '/items/donut', consumptionRate: 0.02 }] },
            ],
        };
    });

    test('uses the measured rate and the stock you hold now, only while fighting', () => {
        state.actions = [queued('/actions/combat/fly')];
        expect(getCombatUse('/items/donut')).toEqual({ seconds: 6000 });

        state.actions = [queued('/actions/cooking/a')];
        expect(getCombatUse('/items/donut')).toBeNull();
    });

    test('says nothing for a queued fight, with no measured rate, or for an item not in use', () => {
        state.actions = [queued('/actions/cooking/a'), queued('/actions/combat/fly')];
        expect(getCombatUse('/items/donut')).toBeNull();

        state.actions = [queued('/actions/combat/fly')];
        state.combat.players[1].consumables[0].consumptionRate = 0;
        expect(getCombatUse('/items/donut')).toBeNull();
        state.combat.players[1].consumables[0].consumptionRate = 0.02;
        state.inventory.push({ itemHrid: '/items/other', count: 10, itemLocationHrid: INV });
        expect(getCombatUse('/items/other')).toBeNull();
    });
});

describe('getItemConsumption', () => {
    test('skips inventory and queue projection when an owned item is unrelated to a recipe and drinks', () => {
        state.inventory = [{ itemHrid: MILK, count: 10, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [{ itemHrid: CHEESE, count: 1 }]);
        state.timings['/actions/cooking/a'] = timing();
        actionTimeDisplay.calculateSingleQueueActionTime.mockClear();
        actionTimeDisplay.buildInventoryLookup.mockClear();

        expect(getItemConsumption(MILK)).toBeNull();
        expect(actionTimeDisplay.calculateSingleQueueActionTime).not.toHaveBeenCalled();
        expect(actionTimeDisplay.buildInventoryLookup).not.toHaveBeenCalled();
    });

    test('still projects upgrades and checks unrelated recipes for slotted drinks', () => {
        state.inventory = [{ itemHrid: MILK, count: 10, itemLocationHrid: INV }];
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [], { upgradeItemHrid: MILK });
        state.timings['/actions/cooking/a'] = timing({ count: 5 });
        state.drinks['/action_types/cooking'] = [{ itemHrid: '/items/tea', totalSeconds: 100 }];

        expect(getItemConsumption(MILK).queue).toMatchObject({ used: 5, left: 5 });
        expect(getItemConsumption('/items/tea').drinks).toEqual([
            { actionTypeHrid: '/action_types/cooking', seconds: 100, stock: 0 },
        ]);
    });

    test('has nothing for coins or when nothing applies', () => {
        state.actions = [queued('/actions/cooking/a')];
        state.details['/actions/cooking/a'] = craft('/actions/cooking/a', [], { coinCost: 2 });
        state.timings['/actions/cooking/a'] = timing({ count: 10 });
        state.inventory = [{ itemHrid: '/items/coin', count: 50, itemLocationHrid: INV }];
        expect(getQueueUse('/items/coin')).toMatchObject({ used: 20, left: 30 });
        expect(getItemConsumption('/items/coin')).toBeNull();
        expect(getItemConsumption(MILK)).toBeNull();
    });
});

describe('getKeyUse', () => {
    const KEY = '/items/chimerical_entry_key';
    const MIN = 60 * 1000;

    function clears(count, overrides = {}) {
        return Array.from({ length: count }, (_, i) => ({
            timestamp: new Date(Date.UTC(2026, 0, 1) + i * MIN).toISOString(),
            duration: 10 * MIN,
            dungeonName: 'Chimerical Den',
            teamKey: 'Ann,Bob',
            ...overrides,
        }));
    }

    beforeEach(() => {
        state.inventory = [{ itemHrid: KEY, count: 6, itemLocationHrid: INV }];
        state.details['/actions/combat/chimerical_den'] = {
            hrid: '/actions/combat/chimerical_den',
            combatZoneInfo: { dungeonInfo: { keyItemHrid: KEY } },
        };
        state.run = {
            dungeonHrid: '/actions/combat/chimerical_den',
            dungeonName: 'Chimerical Den',
            keyCountsMap: { Bob: 5, Ann: 6 },
        };
        state.runs = clears(5);
    });

    test('multiplies the keys you hold by the recent clear time of this dungeon and team', async () => {
        expect(await getKeyUse(KEY)).toEqual({ seconds: 6 * 10 * 60, sampleSize: 5 });
    });

    test('ignores other teams, other dungeons and failed runs', async () => {
        state.runs = [
            ...clears(2),
            ...clears(5, { teamKey: 'Ann,Cy' }),
            ...clears(5, { dungeonName: 'Pirate Cove' }),
            ...clears(5, { result: 'fail' }),
        ];

        expect(await getKeyUse(KEY)).toBeNull();
    });

    test('says nothing outside an active dungeon or for a different item', async () => {
        state.inventory.push({ itemHrid: '/items/pirate_entry_key', count: 6, itemLocationHrid: INV });
        expect(await getKeyUse('/items/pirate_entry_key')).toBeNull();

        state.run = null;
        expect(await getKeyUse(KEY)).toBeNull();
    });
});
