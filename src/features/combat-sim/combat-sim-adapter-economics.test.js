import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    resolveSellSideValue: vi.fn(),
    resolveBuySideValue: vi.fn(),
    getKeyPriceInfo: vi.fn(() => ({ price: null, isOutlier: false })),
    getPrice: vi.fn(),
    itemDetails: {},
}));

const gameI18nTranslations = vi.hoisted(() => ({ map: {} }));

vi.mock('../../utils/game-i18n.js', () => ({
    getItemName: (hrid, fallback = '') => gameI18nTranslations.map[hrid] ?? fallback,
    getActionName: (hrid, fallback = '') => fallback,
    getMonsterName: (hrid, fallback = '') => fallback,
    getAbilityName: (hrid, fallback = '') => fallback,
    translateGameName: (namespace, key, fallback = '') => fallback,
}));

vi.mock('../../api/marketplace.js', () => ({
    default: {
        getPrice: mocks.getPrice,
        on: vi.fn(),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn((itemHrid) => mocks.itemDetails[itemHrid] || null),
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSettingValue: vi.fn(() => 'hybrid'),
    },
}));

vi.mock('../../utils/dungeon-key-cost.js', () => ({
    getKeyPriceInfo: (...args) => mocks.getKeyPriceInfo(...args),
}));

vi.mock('../market/expected-value-calculator.js', () => ({
    default: {
        resolveSellSideValue: (...args) => mocks.resolveSellSideValue(...args),
        resolveBuySideValue: (...args) => mocks.resolveBuySideValue(...args),
    },
}));

import { calculateSimRevenue, calculateDungeonKeyCosts, resolveKeyPrice } from './combat-sim-adapter.js';

function simResult(overrides = {}) {
    return {
        deaths: {},
        dropRateMultiplier: {},
        rareFindMultiplier: {},
        combatDropQuantity: {},
        debuffOnLevelGap: {},
        numberOfPlayers: 1,
        difficultyTier: 0,
        isDungeon: false,
        consumablesUsed: {},
        ...overrides,
    };
}

describe('calculateSimRevenue - localized entry names (#39)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        for (const key of Object.keys(gameI18nTranslations.map)) delete gameI18nTranslations.map[key];
        mocks.itemDetails = {};
        mocks.itemDetails['/items/foraging_essence'] = { name: 'Foraging Essence' };
        mocks.itemDetails['/items/alchemy_tea'] = { name: 'Alchemy Tea' };
        mocks.resolveSellSideValue.mockReturnValue({ value: 100, source: 'market', needsTax: false });
        mocks.resolveBuySideValue.mockReturnValue({ value: 50, isOutlier: false });
    });

    test('drop entry name uses the localized item name when available', () => {
        gameI18nTranslations.map['/items/foraging_essence'] = '觅得精华';
        const gameData = { combatMonsterDetailMap: { '/monsters/bear': { dropTable: [] } } };
        gameData.combatMonsterDetailMap['/monsters/bear'].dropTable = [
            { itemHrid: '/items/foraging_essence', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
        ];
        const result = simResult({ deaths: { '/monsters/bear': 10 } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 10);

        expect(revenue.dropEntries).toHaveLength(1);
        expect(revenue.dropEntries[0].name).toBe('觅得精华');
    });

    test('consumable entry name uses the localized item name when available', () => {
        gameI18nTranslations.map['/items/alchemy_tea'] = '炼金茶';
        const result = simResult({ consumablesUsed: { player1: { '/items/alchemy_tea': 10 } } });

        const revenue = calculateSimRevenue(result, { combatMonsterDetailMap: {} }, 'player1', 10);

        expect(revenue.consumableEntries).toHaveLength(1);
        expect(revenue.consumableEntries[0].name).toBe('炼金茶');
    });

    test('entry names fall back to the English data name when no translation exists', () => {
        const gameData = { combatMonsterDetailMap: { '/monsters/bear': { dropTable: [] } } };
        gameData.combatMonsterDetailMap['/monsters/bear'].dropTable = [
            { itemHrid: '/items/foraging_essence', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
        ];
        const result = simResult({
            deaths: { '/monsters/bear': 10 },
            consumablesUsed: { player1: { '/items/alchemy_tea': 10 } },
        });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 10);

        expect(revenue.dropEntries[0].name).toBe('Foraging Essence');
        expect(revenue.consumableEntries[0].name).toBe('Alchemy Tea');
    });
});

describe('calculateSimRevenue - canonical sell-side valuation + tax reuse (CSIM-AUD-012)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.itemDetails = {};
    });

    test('applies market tax to a resolved sell value that needsTax', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 1000, source: 'market', needsTax: true });
        const gameData = { combatMonsterDetailMap: { '/monsters/bear': { dropTable: [] } } };
        const result = simResult({ deaths: { '/monsters/bear': 10 } });
        gameData.combatMonsterDetailMap['/monsters/bear'].dropTable = [
            { itemHrid: '/items/gold_ore', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
        ];

        const revenue = calculateSimRevenue(result, gameData, 'player1', 10);

        // 10 kills * 1 gold_ore each = 10 total / 10 hours = 1/hr, * (1000 * 0.96 tax) = 960/hr
        expect(revenue.revenuePerHour).toBeCloseTo(960);
    });

    test('does not apply tax when resolveSellSideValue says needsTax is false (e.g. Coin)', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 1, source: 'coin', needsTax: false });
        const gameData = {
            combatMonsterDetailMap: {
                '/monsters/bear': {
                    dropTable: [
                        { itemHrid: '/items/coin', dropRate: 1, minCount: 100, maxCount: 100, minDifficultyTier: 0 },
                    ],
                },
            },
        };
        const result = simResult({ deaths: { '/monsters/bear': 1 } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.revenuePerHour).toBeCloseTo(100);
    });

    test('an unresolvable price is excluded from revenue and flags hasMissingPrices, never a silent exact-looking zero (CSIM-AUD-013)', () => {
        mocks.resolveSellSideValue.mockReturnValue(null);
        const gameData = {
            combatMonsterDetailMap: {
                '/monsters/bear': {
                    dropTable: [
                        { itemHrid: '/items/unpriced', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
                    ],
                },
            },
        };
        const result = simResult({ deaths: { '/monsters/bear': 1 } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.revenuePerHour).toBe(0);
        expect(revenue.hasMissingPrices).toBe(true);
    });

    test('hasMissingPrices is false when every drop resolves', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 10, source: 'market', needsTax: false });
        const gameData = {
            combatMonsterDetailMap: {
                '/monsters/bear': {
                    dropTable: [
                        { itemHrid: '/items/log', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
                    ],
                },
            },
        };
        const result = simResult({ deaths: { '/monsters/bear': 1 } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.hasMissingPrices).toBe(false);
    });
});

describe('calculateSimRevenue - dungeon key cost included in own return (CSIM-AUD-014)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getKeyPriceInfo.mockImplementation((keyHrid) =>
            keyHrid === '/items/chimerical_entry_key' ? { price: 50, isOutlier: false } : { price: 0, isOutlier: false }
        );
    });

    test('a dungeon result folds key cost into costPerHour/netPerHour and reports keyCostPerHour explicitly', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 0, source: 'market', needsTax: false });
        const gameData = {
            actionDetailMap: {
                '/actions/combat/chimerical_dungeon': {
                    combatZoneInfo: {
                        dungeonInfo: {
                            rewardDropTable: [
                                {
                                    itemHrid: '/items/chimerical_chest',
                                    dropRate: 1,
                                    minCount: 1,
                                    maxCount: 1,
                                },
                            ],
                        },
                    },
                },
            },
        };
        const result = simResult({
            isDungeon: true,
            dungeonsCompleted: 10,
            zoneName: '/actions/combat/chimerical_dungeon',
            numberOfPlayers: 1,
        });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 10);

        // Dungeon completion reward math: chestsPerCompletion = (5/numberOfPlayers)*(1+combatDropQuantity) = 5.
        // 10 dungeonsCompleted * 5 chests = 50 chimerical_chest -> 50 entry keys -> 50 * 50 ask = 2500 / 10hr = 250/hr.
        expect(revenue.keyCostPerHour).toBeCloseTo(250);
        expect(revenue.costPerHour).toBeCloseTo(250);
        expect(revenue.netPerHour).toBeCloseTo(-250);
        expect(mocks.getPrice).not.toHaveBeenCalled();
    });

    test('a non-dungeon result has zero key cost', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 0, source: 'market', needsTax: false });
        const gameData = { combatMonsterDetailMap: {} };
        const result = simResult({ isDungeon: false });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.keyCostPerHour).toBe(0);
    });
});

describe('calculateSimRevenue - outlier guard propagation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.itemDetails = {};
    });

    test('flags a drop entry as outlier when resolveSellSideValue says so', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 10, source: 'market', needsTax: false, isOutlier: true });
        const gameData = {
            combatMonsterDetailMap: {
                '/monsters/bear': {
                    dropTable: [
                        { itemHrid: '/items/log', dropRate: 1, minCount: 1, maxCount: 1, minDifficultyTier: 0 },
                    ],
                },
            },
        };
        const result = simResult({ deaths: { '/monsters/bear': 1 } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.dropEntries[0].isOutlier).toBe(true);
    });

    test('flags a consumable entry as outlier when resolveBuySideValue says so, instead of reading marketAPI.getPrice raw', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 0, source: 'market', needsTax: false });
        mocks.resolveBuySideValue.mockReturnValue({ value: 25, isOutlier: true });
        const gameData = { combatMonsterDetailMap: {} };
        const result = simResult({ consumablesUsed: { player1: { '/items/potion': 5 } } });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        expect(revenue.consumableEntries[0]).toMatchObject({ unitCost: 25, isOutlier: true });
        expect(mocks.resolveBuySideValue).toHaveBeenCalledWith('/items/potion');
    });

    test('charges outlier key costs and flags the individual entries', () => {
        mocks.resolveSellSideValue.mockReturnValue({ value: 0, source: 'market', needsTax: false });
        mocks.getKeyPriceInfo.mockReturnValue({ price: 50, isOutlier: true });
        const gameData = {
            actionDetailMap: {
                '/actions/combat/chimerical_dungeon': {
                    combatZoneInfo: {
                        dungeonInfo: {
                            rewardDropTable: [
                                { itemHrid: '/items/chimerical_chest', dropRate: 1, minCount: 1, maxCount: 1 },
                            ],
                        },
                    },
                },
            },
        };
        const result = simResult({
            isDungeon: true,
            dungeonsCompleted: 1,
            zoneName: '/actions/combat/chimerical_dungeon',
            numberOfPlayers: 1,
        });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);
        const entries = calculateDungeonKeyCosts(new Map([['/items/chimerical_chest', 5]]), resolveKeyPrice);
        expect(entries).toContainEqual(
            expect.objectContaining({ itemHrid: '/items/chimerical_entry_key', isOutlier: true, totalCost: 250 })
        );
        expect(revenue.keyCostPerHour).toBe(entries.reduce((total, key) => total + key.totalCost, 0));
    });
});

describe('calculateSimRevenue - dungeon keys follow the key pricing setting', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.itemDetails = {};
        mocks.resolveSellSideValue.mockReturnValue({ value: 0, source: 'market', needsTax: false });
        // The plain buy price is high; the key price (say the cheaper craft cost) is low
        mocks.resolveBuySideValue.mockReturnValue({ value: 1000, isOutlier: false });
        mocks.getKeyPriceInfo.mockReturnValue({ price: 10, isOutlier: false });
    });

    test('keys are priced through the key pricing setting, not as a plain market buy', () => {
        const gameData = {
            actionDetailMap: {
                '/actions/combat/chimerical_dungeon': {
                    combatZoneInfo: {
                        dungeonInfo: {
                            rewardDropTable: [
                                { itemHrid: '/items/chimerical_chest', dropRate: 1, minCount: 1, maxCount: 1 },
                            ],
                        },
                    },
                },
            },
        };
        const result = simResult({
            isDungeon: true,
            dungeonsCompleted: 1,
            zoneName: '/actions/combat/chimerical_dungeon',
            numberOfPlayers: 5,
        });

        const revenue = calculateSimRevenue(result, gameData, 'player1', 1);

        // One chest: an entry key and a chest key at 10 each
        expect(revenue.keyCostPerHour).toBeCloseTo(20);
        expect(mocks.getKeyPriceInfo).toHaveBeenCalledWith('/items/chimerical_entry_key');
        expect(mocks.getKeyPriceInfo).toHaveBeenCalledWith('/items/chimerical_chest_key');
    });
});
