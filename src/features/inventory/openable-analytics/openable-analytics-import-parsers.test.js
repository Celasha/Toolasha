import { beforeEach, describe, expect, test, vi } from 'vitest';
import { t } from '../../../core/i18n.js';

const mocks = vi.hoisted(() => ({
    itemDetailMap: {},
    openableLootDropMap: {},
    currentCharacterId: null,
    currentCharacterName: null,
}));

vi.mock('../../../core/data-manager.js', () => ({
    default: {
        getInitClientData: vi.fn(() => ({
            itemDetailMap: mocks.itemDetailMap,
            openableLootDropMap: mocks.openableLootDropMap,
        })),
        getItemDetails: vi.fn((hrid) => mocks.itemDetailMap[hrid] || null),
        getCurrentCharacterId: vi.fn(() => mocks.currentCharacterId),
        getCurrentCharacterName: vi.fn(() => mocks.currentCharacterName),
    },
}));

const { buildItemNameToHridMap, detectImportSource, parseCombatSuiteExport, parseEdibleExport } =
    await import('./openable-analytics-import-parsers.js');

beforeEach(() => {
    mocks.itemDetailMap = {
        '/items/large_treasure_chest': { name: 'Large Treasure Chest' },
        '/items/coin': { name: 'Coin' },
        '/items/pearl': { name: 'Pearl' },
        '/items/bag_of_10_cowbells': { name: 'Bag Of 10 Cowbells' },
        '/items/cowbell': { name: 'Cowbell' },
    };
    // A non-empty drop table so a resolved container with real itemTotals is never silently
    // treated as "known non-monetary with no loot" purely because a test's itemTotals is empty.
    mocks.openableLootDropMap = {
        '/items/large_treasure_chest': [{ itemHrid: '/items/coin', dropRate: 0.9 }],
        '/items/bag_of_10_cowbells': [{ itemHrid: '/items/cowbell', dropRate: 1, minCount: 10, maxCount: 10 }],
    };
    mocks.currentCharacterId = null;
    mocks.currentCharacterName = null;
});

describe('buildItemNameToHridMap', () => {
    test('builds a lowercased name -> HRID map from current game data', () => {
        const map = buildItemNameToHridMap();

        expect(map['coin']).toBe('/items/coin');
        expect(map['large treasure chest']).toBe('/items/large_treasure_chest');
    });
});

describe('detectImportSource (section 16)', () => {
    test('recognizes an MWI Combat Suite export by its chests shape', () => {
        const result = detectImportSource(JSON.stringify({ chests: {} }));

        expect(result.source).toBe('mwi-combat-suite');
    });

    test('recognizes an Edible Tools export by its Chest_Open_Data shape', () => {
        const result = detectImportSource(JSON.stringify({ Chest_Open_Data: {} }));

        expect(result.source).toBe('edible');
    });

    test.each([
        ['not json', t('openableAnalytics.importParseFailedGeneric')],
        [JSON.stringify({ foo: 'bar' }), t('openableAnalytics.importUnrecognizedFormat')],
        ['[1,2,3]', t('openableAnalytics.importUnsupportedFormat')],
        [JSON.stringify({ chests: {}, Chest_Open_Data: {} }), t('openableAnalytics.importAmbiguousFormat')],
    ])('rejects %s with a specific reason', (input, error) => {
        expect(detectImportSource(input)).toEqual({ source: null, error });
    });
});

describe('parseCombatSuiteExport', () => {
    function exportJson(overrides = {}) {
        return JSON.stringify({
            player: 'Celasha',
            chests: {
                '/items/large_treasure_chest': {
                    name: 'Large Treasure Chest',
                    total: {
                        opened: 3671,
                        actualValue: 689082381,
                        expectedValue: 687488727.6,
                        luck: '0.2%',
                        loot: {
                            '/items/coin': { name: 'Coin', count: 246365372, unitPrice: 1, totalValue: 246365372 },
                            '/items/pearl': { name: 'Pearl', count: 4479, unitPrice: 12544, totalValue: 56184576 },
                        },
                    },
                },
                ...overrides,
            },
        });
    }

    test('reads cumulative opened count and item totals, ignoring the source’s own valuation fields', () => {
        const { status, containers, warnings } = parseCombatSuiteExport(exportJson());

        expect(status).toBe('ready');
        expect(warnings).toHaveLength(0);
        expect(containers).toHaveLength(1);
        expect(containers[0]).toEqual({
            containerHrid: '/items/large_treasure_chest',
            containerCount: 3671,
            itemTotals: { '/items/coin': 246365372, '/items/pearl': 4479 },
            sourceDataComplete: true,
        });
    });

    test('reads top-level player metadata for ownership preflight', () => {
        const result = parseCombatSuiteExport(exportJson());

        expect(result.ownerName).toBe('Celasha');
    });

    test('section 19: owner matches current character -> no mismatch warning', () => {
        mocks.currentCharacterName = 'Celasha';
        const result = parseCombatSuiteExport(exportJson());

        expect(result.ownerMismatch).toBe(false);
    });

    test('section 19: owner differs from current character -> explicit mismatch flag', () => {
        mocks.currentCharacterName = 'SomeoneElse';
        const result = parseCombatSuiteExport(exportJson());

        expect(result.ownerMismatch).toBe(true);
    });

    test('section 19: owner metadata absent -> neither matched nor mismatched, caller must warn explicitly', () => {
        const result = parseCombatSuiteExport(JSON.stringify({ chests: JSON.parse(exportJson()).chests }));

        expect(result.ownerName).toBeNull();
        expect(result.ownerMismatch).toBeNull();
    });

    test.each([0, undefined])('ignores empty opened count %s without a warning', (opened) => {
        const { containers, warnings } = parseCombatSuiteExport(
            exportJson({ '/items/purples_gift': { name: 'Purples Gift', total: { opened, loot: {} } } })
        );

        expect(containers).toHaveLength(1);
        expect(warnings).toHaveLength(0);
    });

    test('invalid JSON is reported as an explicit invalid state, not empty', () => {
        const result = parseCombatSuiteExport('not json');

        expect(result.status).toBe('invalid');
        expect(result.containers).toHaveLength(0);
        expect(result.message).toBeTruthy();
    });

    test('no "chests" key is reported as invalid', () => {
        const result = parseCombatSuiteExport(JSON.stringify({ player: 'x' }));

        expect(result.status).toBe('invalid');
    });

    test('section 17: a syntactically valid export with no relevant opening history is a safe no-op, not implicit deletion', () => {
        const result = parseCombatSuiteExport(
            JSON.stringify({ chests: { '/items/large_treasure_chest': { total: { opened: 0, loot: {} } } } })
        );

        expect(result.status).toBe('empty');
        expect(result.containers).toHaveLength(0);
        expect(result.message).toMatch(/not.*changed/i);
    });

    test('section 18: rejects a malformed HRID key rather than importing it', () => {
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({ chests: { 'not-a-real-hrid': { total: { opened: 5, loot: {} } } } })
        );

        expect(containers).toHaveLength(0);
        expect(warnings.some((w) => w.includes('invalid item id'))).toBe(true);
    });

    test('section 18: rejects array-shaped "chests" rather than coercing it', () => {
        const result = parseCombatSuiteExport(JSON.stringify({ chests: [] }));

        expect(result.status).toBe('invalid');
    });

    test.each(['100', -5, 5.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid opening count %s', (opened) => {
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({ chests: { '/items/large_treasure_chest': { total: { opened, loot: {} } } } })
        );
        expect(containers).toHaveLength(0);
        expect(warnings.some((w) => w.includes('invalid opened count'))).toBe(true);
    });

    test('section 18: a missing loot block on a real opened count fails closed rather than becoming Actual 0 / huge Expected', () => {
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({ chests: { '/items/large_treasure_chest': { total: { opened: 100 } } } })
        );

        expect(containers).toHaveLength(0);
        expect(warnings.some((w) => w.includes('loot data is missing'))).toBe(true);
    });

    test('section 18: an explicitly present empty loot map is a legitimate zero-loot import, not corruption', () => {
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({
                chests: { '/items/purples_gift': { total: { opened: 100, loot: {} } } },
            })
        );

        expect(warnings.filter((w) => w.includes('missing') || w.includes('malformed'))).toHaveLength(0);
        expect(containers[0]).toMatchObject({ containerHrid: '/items/purples_gift', containerCount: 100 });
    });

    test('section 19: a syntactically valid unknown historical HRID is preserved, not discarded', () => {
        const { containers } = parseCombatSuiteExport(
            JSON.stringify({
                chests: {
                    '/items/long_removed_chest': {
                        total: { opened: 10, loot: { '/items/coin': { count: 100 } } },
                    },
                },
            })
        );

        expect(containers).toHaveLength(1);
        expect(containers[0].containerHrid).toBe('/items/long_removed_chest');
    });

    test('section 19: a current-known non-monetary container with empty imported loot is silently skipped', () => {
        mocks.openableLootDropMap = {}; // /items/large_treasure_chest has no drop model
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({ chests: { '/items/large_treasure_chest': { total: { opened: 5, loot: {} } } } })
        );

        expect(containers).toHaveLength(0);
        expect(warnings).toHaveLength(0);
    });

    test.each([
        [120, false],
        [119, true],
    ])('keeps only contradictory cowbell counts (%i gained)', (count, keep) => {
        const { containers, warnings } = parseCombatSuiteExport(
            JSON.stringify({
                chests: {
                    '/items/bag_of_10_cowbells': {
                        name: 'Bag Of 10 Cowbells',
                        total: { opened: 12, loot: { '/items/cowbell': { count } } },
                    },
                },
            })
        );
        expect(warnings).toEqual([]);
        expect(containers.map((c) => c.containerHrid)).toEqual(keep ? ['/items/bag_of_10_cowbells'] : []);
    });
});

describe('parseEdibleExport', () => {
    function edibleJson(overrides = {}) {
        return JSON.stringify({
            Chest_Open_Data: {
                p1: {
                    玩家昵称: 'Celasha',
                    开箱数据: {
                        'Large Treasure Chest': {
                            总计开箱数量: 100,
                            获得物品: {
                                Coin: { 数量: 5000 },
                                Pearl: { 数量: 12 },
                            },
                        },
                    },
                },
                ...overrides,
            },
        });
    }

    test('resolves chest and item display names to HRIDs via the current game data', () => {
        const { status, containers, warnings } = parseEdibleExport(edibleJson());

        expect(status).toBe('ready');
        expect(warnings).toHaveLength(0);
        expect(containers).toEqual([
            {
                containerHrid: '/items/large_treasure_chest',
                containerCount: 100,
                itemTotals: { '/items/coin': 5000, '/items/pearl': 12 },
                sourceDataComplete: true,
            },
        ]);
    });

    test('TLA-030: Edible deterministic Bag Of 10 Cowbells history is skipped too', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: {
                    玩家昵称: 'Celasha',
                    开箱数据: {
                        'Bag Of 10 Cowbells': {
                            总计开箱数量: 7,
                            获得物品: { Cowbell: { 数量: 70 } },
                        },
                    },
                },
            },
        });

        const result = parseEdibleExport(raw);
        expect(result.status).toBe('empty');
        expect(result.containers).toHaveLength(0);
        expect(result.warnings).toHaveLength(0);
    });

    test('requests player selection when the export has more than one player and none can be resolved automatically', () => {
        const result = parseEdibleExport(edibleJson({ p2: { 玩家昵称: 'Other', 开箱数据: {} } }));

        expect(result.needsPlayerSelection).toBe(true);
        expect(result.players).toEqual([
            { id: 'p1', name: 'Celasha' },
            { id: 'p2', name: 'Other' },
        ]);
    });

    test.each([
        ['id over conflicting name', 'p2', 'Celasha', undefined],
        ['unique name', null, 'Other', undefined],
        ['manual choice', 'p1', 'Celasha', 'p2'],
    ])('imports the matching player by %s', (_, id, name, playerId) => {
        mocks.currentCharacterId = id;
        mocks.currentCharacterName = name;
        const raw = edibleJson({
            p2: {
                玩家昵称: 'Other',
                开箱数据: { 'Large Treasure Chest': { 总计开箱数量: 4, 获得物品: { Coin: { 数量: 123 } } } },
            },
        });
        const result = parseEdibleExport(raw, { playerId });
        expect(result.needsPlayerSelection).toBeFalsy();
        expect(result).toMatchObject({
            status: 'ready',
            ownerName: 'Other',
            containers: [{ containerCount: 4, itemTotals: { '/items/coin': 123 } }],
        });
    });

    test('section 20: an ambiguous name match (two players share the current character name) still requires a picker', () => {
        mocks.currentCharacterName = 'Celasha';
        const result = parseEdibleExport(edibleJson({ p2: { 玩家昵称: 'Celasha', 开箱数据: {} } }));

        expect(result.needsPlayerSelection).toBe(true);
    });

    test('skips and warns about an unmatched gained-item name while still importing the container', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: {
                    玩家昵称: 'Celasha',
                    开箱数据: {
                        'Large Treasure Chest': {
                            总计开箱数量: 100,
                            获得物品: { Coin: { 数量: 5000 }, 'Some Unknown Item': { 数量: 3 } },
                        },
                    },
                },
            },
        });

        const { containers, warnings } = parseEdibleExport(raw);

        expect(containers[0].itemTotals).toEqual({ '/items/coin': 5000 });
        expect(containers[0].sourceDataComplete).toBe(false);
        expect(warnings.some((w) => w.includes('1 gained item'))).toBe(true);
    });

    test('invalid JSON is reported as an explicit invalid state', () => {
        const result = parseEdibleExport('not json');

        expect(result.status).toBe('invalid');
        expect(result.containers).toHaveLength(0);
    });

    test('no Chest_Open_Data is reported as invalid', () => {
        const result = parseEdibleExport(JSON.stringify({ Edible_Tools_Set: {} }));

        expect(result.status).toBe('invalid');
    });

    test('section 20: no resolvable chest/item names at all is an explicit locale/format failure, not valid-empty', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: { 玩家昵称: 'Celasha', 开箱数据: { 'Coffre Inconnu': { 总计开箱数量: 5, 获得物品: {} } } },
            },
        });

        const result = parseEdibleExport(raw);

        expect(result.status).toBe('invalid');
    });

    test('section 17: a syntactically valid export with no relevant opening history is a safe no-op', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: {
                    玩家昵称: 'Celasha',
                    开箱数据: { 'Large Treasure Chest': { 总计开箱数量: 0, 获得物品: {} } },
                },
            },
        });

        const result = parseEdibleExport(raw);

        expect(result.status).toBe('empty');
        expect(result.message).toMatch(/not.*changed/i);
    });

    test('section 18: rejects a string count instead of coercing "100" to 100', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: {
                    玩家昵称: 'Celasha',
                    开箱数据: { 'Large Treasure Chest': { 总计开箱数量: '100', 获得物品: {} } },
                },
            },
        });

        const { containers, warnings } = parseEdibleExport(raw);

        expect(containers).toHaveLength(0);
        expect(warnings.some((w) => w.includes('invalid opened count'))).toBe(true);
    });

    test('section 18: a missing gained-item block on a real opened count fails closed', () => {
        const raw = JSON.stringify({
            Chest_Open_Data: {
                p1: { 玩家昵称: 'Celasha', 开箱数据: { 'Large Treasure Chest': { 总计开箱数量: 100 } } },
            },
        });

        const { containers, warnings } = parseEdibleExport(raw);

        expect(containers).toHaveLength(0);
        expect(warnings.some((w) => w.includes('missing'))).toBe(true);
    });

    describe('ownership metadata (PR667-FINAL-3)', () => {
        test('single-player export matching the current character -> ownerMismatch: false', () => {
            mocks.currentCharacterName = 'Celasha';
            const result = parseEdibleExport(edibleJson());

            expect(result.ownerName).toBe('Celasha');
            expect(result.ownerMismatch).toBe(false);
        });

        test('single-player export belonging to another named character -> ownerMismatch: true', () => {
            mocks.currentCharacterName = 'SomeoneElse';
            const result = parseEdibleExport(edibleJson());

            expect(result.ownerName).toBe('Celasha');
            expect(result.ownerMismatch).toBe(true);
        });

        test('exact current-character-ID match is accepted as matched even if the nickname differs', () => {
            mocks.currentCharacterId = 'p1';
            mocks.currentCharacterName = 'SomeoneElse';
            const result = parseEdibleExport(edibleJson());

            expect(result.ownerMismatch).toBe(false);
        });

        test('an explicitly selected player (multi-player picker) carries ownership metadata into preflight', () => {
            mocks.currentCharacterName = 'Other';
            const raw = edibleJson({ p2: { 玩家昵称: 'Other', 开箱数据: {} } });

            const result = parseEdibleExport(raw, { playerId: 'p1' });

            expect(result.ownerName).toBe('Celasha');
            expect(result.ownerMismatch).toBe(true);
        });

        test('no ID match and no current character name available -> explicit unknown state, not a silent omission', () => {
            const result = parseEdibleExport(edibleJson());

            expect(result.ownerName).toBe('Celasha');
            expect(result.ownerMismatch).toBeNull();
        });

        test('a player with no recorded nickname and no ID match -> explicit unknown state', () => {
            mocks.currentCharacterName = 'Celasha';
            const raw = JSON.stringify({
                Chest_Open_Data: {
                    p1: {
                        开箱数据: {
                            'Large Treasure Chest': { 总计开箱数量: 100, 获得物品: { Coin: { 数量: 5000 } } },
                        },
                    },
                },
            });

            const result = parseEdibleExport(raw);

            expect(result.ownerName).toBeNull();
            expect(result.ownerMismatch).toBeNull();
        });

        test('ownership metadata is present on a valid-empty result, not only on ready', () => {
            mocks.currentCharacterName = 'SomeoneElse';
            const raw = JSON.stringify({
                Chest_Open_Data: {
                    p1: {
                        玩家昵称: 'Celasha',
                        开箱数据: { 'Large Treasure Chest': { 总计开箱数量: 0, 获得物品: {} } },
                    },
                },
            });

            const result = parseEdibleExport(raw);

            expect(result.status).toBe('empty');
            expect(result.ownerMismatch).toBe(true);
        });
    });
});
