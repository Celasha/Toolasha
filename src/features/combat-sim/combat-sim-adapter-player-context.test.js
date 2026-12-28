import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    characterData: null,
    characterGuildBuffMap: {},
    guildBuildingLevelMap: {},
    personalActionTypeBuffsMap: {},
    mooPassBuffs: [],
}));

// Mirrors the real game's guildBuffDetailMap shape: one "_combat" and one "_skilling" entry per
// shrine, each carrying a shrineHrid grouping field and an isCombat flag - the same shape
// getCombatGuildBuffHridForShrine() resolves against.
const GUILD_BUFF_DETAIL_MAP = {
    '/guild_buffs/force_combat': { shrineHrid: '/guild_shrines/force', isCombat: true },
    '/guild_buffs/force_skilling': { shrineHrid: '/guild_shrines/force', isCombat: false },
    '/guild_buffs/tempo_combat': { shrineHrid: '/guild_shrines/tempo', isCombat: true },
    '/guild_buffs/tempo_skilling': { shrineHrid: '/guild_shrines/tempo', isCombat: false },
    '/guild_buffs/spirit_combat': { shrineHrid: '/guild_shrines/spirit', isCombat: true },
    '/guild_buffs/spirit_skilling': { shrineHrid: '/guild_shrines/spirit', isCombat: false },
    '/guild_buffs/rarity_combat': { shrineHrid: '/guild_shrines/rarity', isCombat: true },
    '/guild_buffs/rarity_skilling': { shrineHrid: '/guild_shrines/rarity', isCombat: false },
    '/guild_buffs/scholar_combat': { shrineHrid: '/guild_shrines/scholar', isCombat: true },
    '/guild_buffs/scholar_skilling': { shrineHrid: '/guild_shrines/scholar', isCombat: false },
};

// Mirrors the real game's personalBuffTypeDetailMap shape (TLA-039 defect C) - each entry carries
// whether it's usable in combat and the buff.uniqueHrid identity that both characterBuffs[].hrid
// (via this map) and the personalActionTypeBuffsMap aggregate entries resolve to.
const PERSONAL_BUFF_TYPE_DETAIL_MAP = {
    '/personal_buff_types/wisdom': {
        usableInActionTypeMap: { '/action_types/combat': true },
        buff: { uniqueHrid: '/buff_uniques/personal_wisdom' },
    },
    '/personal_buff_types/damage': {
        usableInActionTypeMap: { '/action_types/combat': true },
        buff: { uniqueHrid: '/buff_uniques/personal_damage' },
    },
    '/personal_buff_types/attack_speed': {
        usableInActionTypeMap: { '/action_types/combat': true },
        buff: { uniqueHrid: '/buff_uniques/personal_attack_speed' },
    },
    '/personal_buff_types/gathering': {
        usableInActionTypeMap: { '/action_types/foraging': true },
        buff: { uniqueHrid: '/buff_uniques/personal_gathering' },
    },
};

vi.mock('../../core/loadout-state.js', () => ({
    default: {
        getUsableSnapshotByName: vi.fn(() => null),
    },
}));

// Minimal current-shape achievement maps (TLA044-01) - a single combat-usable tier with one member.
const ACHIEVEMENT_DETAIL_MAP = {
    '/achievements/novice_x': { tierHrid: '/achievement_tiers/novice' },
};
const ACHIEVEMENT_TIER_DETAIL_MAP = {
    '/achievement_tiers/novice': {
        buff: { uniqueHrid: '/buff_uniques/achievement_novice_experience', typeHrid: '/buff_types/wisdom' },
        usableInActionTypeMap: { '/action_types/combat': true },
    },
};

vi.mock('../../core/data-manager.js', () => ({
    default: {
        get characterData() {
            return mocks.characterData;
        },
        get personalActionTypeBuffsMap() {
            return mocks.personalActionTypeBuffsMap;
        },
        getInitClientData: vi.fn(() => ({
            itemDetailMap: {},
            guildBuffDetailMap: GUILD_BUFF_DETAIL_MAP,
            personalBuffTypeDetailMap: PERSONAL_BUFF_TYPE_DETAIL_MAP,
            achievementDetailMap: ACHIEVEMENT_DETAIL_MAP,
            achievementTierDetailMap: ACHIEVEMENT_TIER_DETAIL_MAP,
        })),
        getCommunityBuffLevel: vi.fn(() => 0),
        getCharacterGuildBuffLevel: vi.fn((hrid) => mocks.characterGuildBuffMap[hrid] || 0),
        getGuildBuildingLevel: vi.fn((hrid) => mocks.guildBuildingLevelMap[hrid] ?? 20),
        getMooPassBuffs: vi.fn(() => mocks.mooPassBuffs),
        characterEquipment: undefined,
    },
}));

import {
    buildGameDataPayload,
    buildPlayerDTO,
    buildPlayerDTOFromProfile,
    COMBAT_SHRINE_HRIDS,
    getCombatGuildBuffHridForShrine,
} from './combat-sim-adapter.js';

function baseCharacterData(overrides = {}) {
    return {
        characterSkills: [],
        characterItems: [],
        characterAchievements: [],
        characterBuffs: [],
        ...overrides,
    };
}

describe('buildPlayerDTO - per-player Shrine/MooPass/achievement/personal-buff context (CSIM-AUD-019/021)', () => {
    afterEach(() => vi.restoreAllMocks());
    beforeEach(() => {
        vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
        vi.clearAllMocks();
        mocks.characterData = baseCharacterData();
        mocks.characterGuildBuffMap = {};
        mocks.guildBuildingLevelMap = {};
        mocks.personalActionTypeBuffsMap = {};
        mocks.mooPassBuffs = [];
    });

    test('shrineLevels is seeded from the purchased/active combat guild-buff level, not the shrine building cap', () => {
        // Spirit's combat buff is purchased to 20; Force's combat buff is at 0 (never purchased),
        // even though its skilling variant (unrelated buff hrid, not read here) might be nonzero.
        mocks.characterGuildBuffMap = {
            '/guild_buffs/spirit_combat': 20,
            '/guild_buffs/force_combat': 0,
        };

        const dto = buildPlayerDTO();

        expect(dto.shrineLevels).toEqual({ '/guild_shrines/spirit': 20 });
        expect(Object.keys(dto.shrineLevels)).not.toContain('/guild_shrines/force');
    });

    test('a purchased level higher than the shrine building cap is clamped down (e.g. after switching to a guild with lower shrines)', () => {
        // Simulates a guild switch mid-session: characterGuildBuffMap (live-updated via
        // guild_buffs_updated) already reflects the new guild's higher purchased level, but
        // guildBuildingLevelMap momentarily still shows the new guild's lower unlocked cap - the
        // sim must never use the higher, cap-exceeding figure.
        mocks.characterGuildBuffMap = { '/guild_buffs/force_combat': 15 };
        mocks.guildBuildingLevelMap = { '/guild_shrines/force': 4 };

        const dto = buildPlayerDTO();

        expect(dto.shrineLevels).toEqual({ '/guild_shrines/force': 4 });
    });

    test('a purchased level at or below the cap is never clamped down further than necessary', () => {
        mocks.characterGuildBuffMap = { '/guild_buffs/force_combat': 3 };
        mocks.guildBuildingLevelMap = { '/guild_shrines/force': 4 };

        const dto = buildPlayerDTO();

        expect(dto.shrineLevels).toEqual({ '/guild_shrines/force': 3 });
    });

    test('a shrine with no unlocked cap at all (0) omits the shrine even if a stale purchased level lingers', () => {
        mocks.characterGuildBuffMap = { '/guild_buffs/force_combat': 5 };
        mocks.guildBuildingLevelMap = { '/guild_shrines/force': 0 };

        const dto = buildPlayerDTO();

        expect(Object.keys(dto.shrineLevels)).not.toContain('/guild_shrines/force');
    });

    test('never carries the old frozen guildCombatBuffs field - Shrine effects are shrineLevels-only', () => {
        const dto = buildPlayerDTO();
        expect(dto.guildCombatBuffs).toBeUndefined();
    });

    test('hasMooPass reflects live getMooPassBuffs()', () => {
        mocks.mooPassBuffs = [{ typeHrid: '/buff_types/wisdom' }];
        expect(buildPlayerDTO().hasMooPass).toBe(true);

        mocks.mooPassBuffs = [];
        expect(buildPlayerDTO().hasMooPass).toBe(false);
    });

    test('characterAchievements is preserved verbatim from live character data', () => {
        mocks.characterData = baseCharacterData({
            characterAchievements: [{ achievementHrid: '/achievements/x', isCompleted: true }],
        });
        expect(buildPlayerDTO().characterAchievements).toEqual([
            { achievementHrid: '/achievements/x', isCompleted: true },
        ]);
    });

    test('TLA044-01: buildGameDataPayload carries achievementDetailMap and achievementTierDetailMap', () => {
        const payload = buildGameDataPayload();
        expect(payload.achievementDetailMap).toBe(ACHIEVEMENT_DETAIL_MAP);
        expect(payload.achievementTierDetailMap).toBe(ACHIEVEMENT_TIER_DETAIL_MAP);
    });

    test('PB-04 (no expiry evidence): personalCombatBuffs stays permanent (remainingDurationNs: null) when no matching instance exists', () => {
        mocks.personalActionTypeBuffsMap = {
            '/action_types/combat': [{ uniqueHrid: '/buff_uniques/personal_wisdom', typeHrid: '/buff_types/wisdom' }],
        };
        mocks.characterData = baseCharacterData({ characterBuffs: [] });

        const dto = buildPlayerDTO();
        expect(dto.personalCombatBuffs.buffs).toHaveLength(1);
        expect(dto.personalCombatBuffs.buffs[0].remainingDurationNs).toBeNull();
    });

    test('PB-01/PB-06: personalCombatBuffs models the remaining lifetime from characterBuffs.expiresAt, matched by identity', () => {
        mocks.personalActionTypeBuffsMap = {
            '/action_types/combat': [{ uniqueHrid: '/buff_uniques/personal_wisdom', typeHrid: '/buff_types/wisdom' }],
        };
        const now = Date.now();
        mocks.characterData = baseCharacterData({
            characterBuffs: [{ hrid: '/personal_buff_types/wisdom', expiresAt: new Date(now + 60_000).toISOString() }],
        });

        const dto = buildPlayerDTO();
        expect(dto.personalCombatBuffs.buffs[0].remainingDurationNs).toBe(60_000 * 1e6);
    });

    test('PB-02/PB-07: two independent combat buffs each keep their own expiry - the shorter-lived one never steals/grants the other its expiry', () => {
        mocks.personalActionTypeBuffsMap = {
            '/action_types/combat': [
                { uniqueHrid: '/buff_uniques/personal_wisdom', typeHrid: '/buff_types/wisdom' },
                { uniqueHrid: '/buff_uniques/personal_damage', typeHrid: '/buff_types/damage' },
            ],
        };
        const now = Date.now();
        mocks.characterData = baseCharacterData({
            characterBuffs: [
                { hrid: '/personal_buff_types/wisdom', expiresAt: new Date(now + 60_000).toISOString() }, // ~1min
                { hrid: '/personal_buff_types/damage', expiresAt: new Date(now + 1_200_000).toISOString() }, // ~20min
            ],
        });

        const dto = buildPlayerDTO();
        const wisdom = dto.personalCombatBuffs.buffs.find((e) => e.buff.uniqueHrid === '/buff_uniques/personal_wisdom');
        const damage = dto.personalCombatBuffs.buffs.find((e) => e.buff.uniqueHrid === '/buff_uniques/personal_damage');

        expect(wisdom.remainingDurationNs).toBe(60_000 * 1e6);
        expect(damage.remainingDurationNs).toBe(1_200_000 * 1e6);
    });

    test('PB-05: a skilling-only personal buff instance (not usable in combat) never grants a combat buff an expiry', () => {
        mocks.personalActionTypeBuffsMap = {
            '/action_types/combat': [{ uniqueHrid: '/buff_uniques/personal_wisdom', typeHrid: '/buff_types/wisdom' }],
        };
        const now = Date.now();
        mocks.characterData = baseCharacterData({
            // Only a skilling-only Gathering instance is active - no combat-applicable evidence exists.
            characterBuffs: [
                { hrid: '/personal_buff_types/gathering', expiresAt: new Date(now + 60_000).toISOString() },
            ],
        });

        const dto = buildPlayerDTO();
        expect(dto.personalCombatBuffs.buffs[0].remainingDurationNs).toBeNull();
    });

    test('PB-04: an already-expired instance is ignored, the buff stays permanent rather than instantly gone', () => {
        mocks.personalActionTypeBuffsMap = {
            '/action_types/combat': [{ uniqueHrid: '/buff_uniques/personal_wisdom', typeHrid: '/buff_types/wisdom' }],
        };
        const now = Date.now();
        mocks.characterData = baseCharacterData({
            characterBuffs: [{ hrid: '/personal_buff_types/wisdom', expiresAt: new Date(now - 60_000).toISOString() }],
        });

        const dto = buildPlayerDTO();
        expect(dto.personalCombatBuffs.buffs[0].remainingDurationNs).toBeNull();
    });

    test('an empty personal combat buff aggregate never fabricates an expiry', () => {
        mocks.personalActionTypeBuffsMap = {};
        const dto = buildPlayerDTO();
        expect(dto.personalCombatBuffs).toEqual({ buffs: [] });
    });
});

describe('buildPlayerDTOFromProfile (teammate) - never inherits self/Player 1 context (CSIM-AUD-019)', () => {
    afterEach(() => {
        mocks.characterData = null;
        mocks.characterGuildBuffMap = {};
        mocks.mooPassBuffs = [];
    });
    test('teammate shrineLevels come from their own shared profile.guildBuffLevelMap, keyed by combat guild-buff hrid', () => {
        const profileData = {
            profile: {
                characterSkills: [],
                guildBuffLevelMap: { '/guild_buffs/scholar_combat': 15, '/guild_buffs/scholar_skilling': 99 },
                characterAchievements: [{ achievementHrid: '/achievements/teammate_only' }],
                sharableCharacter: { hasMooPass: true },
            },
        };

        const dto = buildPlayerDTOFromProfile(profileData);

        // Only the combat variant feeds combat-sim shrineLevels - the skilling variant (99) at the
        // same shrine must never leak in as if it were the combat level.
        expect(dto.shrineLevels).toEqual({ '/guild_shrines/scholar': 15 });
        expect(dto.hasMooPass).toBe(true);
        expect(dto.characterAchievements).toEqual([{ achievementHrid: '/achievements/teammate_only' }]);
        // Personal/scroll buff lifetime evidence is not present in a shared-profile payload -
        // stays explicitly neutral/unknown, never inherited from self.
        expect(dto.personalCombatBuffs).toEqual({ buffs: [] });
    });

    test('a teammate with no guild/MooPass/achievement evidence stays neutral, not fabricated from self', () => {
        mocks.characterData = baseCharacterData({
            characterAchievements: [{ achievementHrid: 'self', isCompleted: true }],
        });
        mocks.characterGuildBuffMap = { '/guild_buffs/tempo_combat': 6 };
        mocks.mooPassBuffs = [{ typeHrid: '/buff_types/wisdom' }];
        const dto = buildPlayerDTOFromProfile({ profile: { characterSkills: [] } });

        expect(dto.shrineLevels).toEqual({});
        expect(dto.hasMooPass).toBe(false);
        expect(dto.characterAchievements).toEqual([]);
    });

    test('all 5 known shrines resolve to their own combat guild-buff hrid, unrelated buff hrids are ignored', () => {
        const profileData = {
            profile: {
                characterSkills: [],
                guildBuffLevelMap: {
                    '/guild_buffs/unrelated_hrid': 99,
                    '/guild_buffs/force_combat': 10,
                    '/guild_buffs/force_skilling': 99,
                    '/guild_buffs/tempo_combat': 2,
                    '/guild_buffs/spirit_combat': 3,
                    '/guild_buffs/scholar_combat': 4,
                    '/guild_buffs/rarity_combat': 5,
                },
            },
        };
        const dto = buildPlayerDTOFromProfile(profileData);
        expect(dto.shrineLevels).toEqual({
            '/guild_shrines/force': 10,
            '/guild_shrines/tempo': 2,
            '/guild_shrines/spirit': 3,
            '/guild_shrines/scholar': 4,
            '/guild_shrines/rarity': 5,
        });
        expect(Object.keys(dto.shrineLevels).sort()).toEqual([...COMBAT_SHRINE_HRIDS].sort());
    });

    test('a shrine hrid used directly as a guildBuffLevelMap key (the pre-fix bug shape) is never read', () => {
        // Regression guard: guildBuffLevelMap is keyed by guild-buff hrid, never by shrine hrid -
        // this shape never actually occurs in real payloads and must stay ignored.
        const profileData = {
            profile: {
                characterSkills: [],
                guildBuffLevelMap: { '/guild_shrines/force': 10 },
            },
        };
        const dto = buildPlayerDTOFromProfile(profileData);
        expect(dto.shrineLevels).toEqual({});
    });
});

describe('getCombatGuildBuffHridForShrine', () => {
    test('resolves a shrine hrid to its own combat guild-buff hrid, never the skilling variant', () => {
        expect(getCombatGuildBuffHridForShrine('/guild_shrines/tempo', GUILD_BUFF_DETAIL_MAP)).toBe(
            '/guild_buffs/tempo_combat'
        );
    });

    test('returns null for a shrine with no matching combat buff entry', () => {
        expect(getCombatGuildBuffHridForShrine('/guild_shrines/unknown', GUILD_BUFF_DETAIL_MAP)).toBeNull();
    });

    test('returns null for a missing/empty guildBuffDetailMap rather than throwing', () => {
        expect(getCombatGuildBuffHridForShrine('/guild_shrines/force', {})).toBeNull();
        expect(getCombatGuildBuffHridForShrine('/guild_shrines/force', null)).toBeNull();
        expect(getCombatGuildBuffHridForShrine('/guild_shrines/force', undefined)).toBeNull();
    });
});
