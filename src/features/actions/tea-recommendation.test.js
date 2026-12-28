/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const gameI18n = vi.hoisted(() => ({ translations: {} }));

vi.mock('../../utils/game-i18n.js', () => ({
    translateGameName: (ns, hrid, fallback = '') => gameI18n.translations[`${ns}.${hrid}`] ?? fallback,
    getItemName: (hrid, fallback = '') => gameI18n.translations[`itemNames.${hrid}`] ?? fallback,
    getActionName: (hrid, fallback = '') => gameI18n.translations[`actionNames.${hrid}`] ?? fallback,
}));

vi.mock('../../core/i18n.js', () => ({
    t: (key, params) =>
        key === 'teaRecommendation.goldActionsSummary' ? `${params.profitableCount}/${params.totalCount}` : key,
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        COLOR_INFO: '#4a9eff',
        COLOR_PROFIT: '#4ade80',
        COLOR_ACCENT: '#a78bfa',
        COLOR_BORDER: '#333333',
        COLOR_WARNING: '#facc15',
        COLOR_GOLD: '#fbbf24',
        COLOR_LOSS: '#f87171',
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({ itemDetailMap: { '/items/woodcutting_tea': { name: 'Woodcutting Tea' } } }),
        getItemDetails: vi.fn(() => null),
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('./action-filter.js', () => ({
    default: {
        initialize: vi.fn(async () => {}),
        getCurrentSkillName: vi.fn(() => null),
    },
}));

vi.mock('../alchemy/alchemy-profit.js', () => ({
    default: {
        getCurrentActionHrid: vi.fn(() => null),
        extractRequirements: vi.fn(async () => []),
    },
}));

// Keep the real localized skill lookup and tea lists.
vi.mock('../../utils/tea-optimizer.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, findOptimalTeas: vi.fn() };
});

const OPTIMAL_RESULT = {
    optimal: { teas: [], avgScore: 0, hasOutlierPrice: false, actionScores: [] },
    drinkConcentration: 0,
    actionsEvaluated: 0,
    playerLevel: 10,
    profitableActionsCount: 0,
    excludedActions: [],
    allResults: [],
    teaCostPerHour: { total: 0 },
};

describe('TeaRecommendation', () => {
    let feature;
    let actionFilter;
    let teaOptimizer;
    let button;

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.resetModules();
        vi.clearAllMocks();
        gameI18n.translations = {};
        button = document.createElement('button');
        document.body.append(button);

        actionFilter = (await import('./action-filter.js')).default;
        teaOptimizer = await import('../../utils/tea-optimizer.js');
        teaOptimizer.findOptimalTeas.mockReturnValue(OPTIMAL_RESULT);

        ({ default: feature } = await import('./tea-recommendation.js'));
        gameI18n.translations['skillNames./skills/woodcutting'] = '伐木';
        actionFilter.getCurrentSkillName.mockReturnValue('伐木');
        await feature.initialize();
    });

    afterEach(() => {
        feature.disable();
        button.remove();
        vi.useRealTimers();
    });

    test.each([
        ['xp', ['xp']],
        ['both', ['xp', 'gold']],
    ])('%s normalizes the localized skill for each optimization', async (mode, goals) => {
        await feature.showRecommendation(mode, button);
        expect(teaOptimizer.findOptimalTeas.mock.calls.map(([key, goal]) => [key, goal])).toEqual(
            goals.map((goal) => ['woodcutting', goal])
        );
    });

    test.each(['xp', 'both'])('replacing the %s popup releases its outside click handler', async (mode) => {
        await feature.showRecommendation(mode, button);
        await feature.showRecommendation(mode, button);
        const replacement = feature.currentPopup;
        vi.advanceTimersByTime(100);
        replacement.click();
        expect(replacement.isConnected).toBe(true);
        document.body.click();
        expect(replacement.isConnected).toBe(false);
    });

    test('disabling before the opening click settles cancels listener registration', async () => {
        await feature.showRecommendation('both', button);
        feature.disable();
        expect(vi.getTimerCount()).toBe(0);
    });

    test('a skill error never starts the optimizer and its timeout cannot dismiss the next result', async () => {
        actionFilter.getCurrentSkillName.mockReturnValueOnce('未知专业');
        await feature.showRecommendation('xp', button);
        expect(teaOptimizer.findOptimalTeas).not.toHaveBeenCalled();
        expect(feature.currentPopup.textContent).toContain('teaRecommendation.errorSkillNotDetected');

        await feature.showRecommendation('xp', button);
        const replacement = feature.currentPopup;
        vi.advanceTimersByTime(3000);
        expect(replacement.isConnected).toBe(true);
    });

    test('zero profitable actions and a tea pin survive a round trip through an action', async () => {
        teaOptimizer.findOptimalTeas.mockReturnValue({
            ...OPTIMAL_RESULT,
            actionsEvaluated: 1,
            optimal: { ...OPTIMAL_RESULT.optimal, actionScores: [{ action: 'Oak', score: -10 }] },
        });
        await feature.showRecommendation('gold', button);
        vi.advanceTimersByTime(100);
        const popup = feature.currentPopup;
        expect(popup.textContent).toContain('0/1');
        const tea = '/items/woodcutting_tea';
        popup.querySelector('[title="teaRecommendation.banTooltip"]').click();
        popup.querySelector('[title="teaRecommendation.pinTooltip"]').click();
        const constraints = { pinned: new Set([tea]), banned: new Set() };
        const clickLabel = (label) =>
            [...popup.querySelectorAll('span')].find((el) => el.textContent === label).click();
        popup.querySelector('[title="teaRecommendation.clickToExpandTooltip"]').click();
        clickLabel('Oak');
        expect(teaOptimizer.findOptimalTeas).toHaveBeenLastCalledWith(
            'woodcutting',
            'gold',
            null,
            'Oak',
            constraints,
            null
        );
        clickLabel('teaRecommendation.backToAllActionsLabel');
        expect(teaOptimizer.findOptimalTeas).toHaveBeenLastCalledWith(
            'woodcutting',
            'gold',
            null,
            null,
            constraints,
            null
        );
        expect(popup.isConnected).toBe(true);
    });
});
