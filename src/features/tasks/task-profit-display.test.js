/**
 * Tests for Task Profit Display helpers
 */

import { describe, test, expect, vi, afterEach } from 'vitest';
import dataManager from '../../core/data-manager.js';
import taskProfitDisplay, {
    calculateTaskCompletionSeconds,
    calculateTaskEfficiencyRating,
    calculateTaskRemainingXp,
    getRelativeEfficiencyGradientColor,
} from './task-profit-display.js';
import { calculateExpPerHour } from '../../utils/experience-calculator.js';

vi.mock('../../utils/experience-calculator.js', () => ({ calculateExpPerHour: vi.fn(() => null) }));

const createProfitData = ({
    actionsPerHour = 600,
    efficiencyMultiplier = 1,
    quantity = 100,
    currentProgress = 0,
    rewardTotal = 0,
    rewardError = null,
    tokensReceived = 0,
    totalProfit = rewardTotal,
} = {}) => ({
    action: {
        details: {
            actionsPerHour,
            efficiencyMultiplier,
        },
    },
    taskInfo: {
        quantity,
        currentProgress,
    },
    rewards: {
        total: rewardTotal,
        error: rewardError,
        breakdown: {
            tokensReceived,
        },
    },
    totalProfit,
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('calculateTaskCompletionSeconds', () => {
    test('returns null when required data is missing', () => {
        expect(calculateTaskCompletionSeconds({})).toBe(null);
        expect(calculateTaskCompletionSeconds(createProfitData({ actionsPerHour: 0 }))).toBe(null);
        expect(calculateTaskCompletionSeconds(createProfitData({ quantity: 0 }))).toBe(null);
    });

    test('returns 0 when task is already complete', () => {
        const profitData = createProfitData({ quantity: 50, currentProgress: 50 });
        expect(calculateTaskCompletionSeconds(profitData)).toBe(0);
    });

    test('calculates seconds using efficiency multiplier', () => {
        const profitData = createProfitData({
            actionsPerHour: 600,
            quantity: 100,
            currentProgress: 40,
            efficiencyMultiplier: 2,
        });

        expect(calculateTaskCompletionSeconds(profitData)).toBe(180);
    });

    test('does not let task speed push actions below the minimum action time', () => {
        vi.spyOn(dataManager, 'getTaskSpeedBonus').mockReturnValue(20);
        const profitData = createProfitData({ actionsPerHour: 1100, quantity: 100 });

        expect(calculateTaskCompletionSeconds(profitData)).toBe(300);
    });
});

describe('task badge time saved', () => {
    const buildFor = (baseTimeSeconds, badgeSpeed) => {
        vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
            actionDetailMap: {
                '/actions/milking/cow': { type: '/action_types/milking', baseTimeCost: baseTimeSeconds * 1e9 },
            },
            itemDetailMap: {},
        });
        vi.spyOn(dataManager, 'getSkills').mockReturnValue([]);
        vi.spyOn(dataManager, 'getEquipment').mockReturnValue(new Map());
        vi.spyOn(dataManager, 'isTaskAction').mockReturnValue(true);
        vi.spyOn(dataManager, 'getTaskSpeedBonus').mockReturnValue(badgeSpeed);

        return taskProfitDisplay.buildSpeedTimeHTML({
            taskInfo: { actionHrid: '/actions/milking/cow', quantity: 100, currentProgress: 40 },
        });
    };

    test('shows the time the badge saves over the remaining actions', () => {
        expect(buildFor(12, 20)).toContain('Time saved by task badge: 0h 02m 00s');
    });

    test('hides the line when the action is already at the minimum time', () => {
        expect(buildFor(3, 20)).not.toContain('Time saved by task badge');
    });
});

describe('calculateTaskEfficiencyRating', () => {
    test('returns null when completion time is unavailable', () => {
        const profitData = createProfitData({ actionsPerHour: 0 });
        expect(calculateTaskEfficiencyRating(profitData, 'tokens')).toBe(null);
    });

    test('calculates token efficiency per hour', () => {
        const profitData = createProfitData({
            actionsPerHour: 60,
            quantity: 120,
            currentProgress: 60,
            tokensReceived: 30,
        });

        const result = calculateTaskEfficiencyRating(profitData, 'tokens');
        expect(result).toEqual({ value: 15, unitLabel: 'tokens/hr', error: null });
    });

    test('calculates gold efficiency per hour', () => {
        const profitData = createProfitData({
            actionsPerHour: 30,
            quantity: 60,
            currentProgress: 30,
            rewardTotal: 1600,
            totalProfit: 1200,
        });

        const result = calculateTaskEfficiencyRating(profitData, 'gold');
        expect(result).toEqual({ value: 600, unitLabel: 'gold/hr', error: null });
    });

    test('returns warning when gold rewards are unavailable', () => {
        const profitData = createProfitData({
            actionsPerHour: 60,
            quantity: 60,
            rewardError: 'Market data not loaded',
        });

        const result = calculateTaskEfficiencyRating(profitData, 'gold');
        expect(result).toEqual({ value: null, unitLabel: 'gold/hr', error: 'Market data not loaded' });
    });

    test('returns warning when total profit is unavailable', () => {
        const profitData = createProfitData({
            actionsPerHour: 60,
            quantity: 60,
            totalProfit: null,
        });

        const result = calculateTaskEfficiencyRating(profitData, 'gold');
        expect(result).toEqual({ value: null, unitLabel: 'gold/hr', error: 'Missing price data' });
    });
});

test.each(['gathering', 'production'])('groups bonus drops by type and uses the full %s quantity', (type) => {
    const data = createProfitData({ quantity: 10, currentProgress: 3 });
    data.type = type;
    data.action.breakdown = { quantity: 10, perAction: 7 };
    data.action.details.bonusRevenue = {
        bonusDrops: [
            { type: 'rare_find', itemName: 'Star', dropsPerAction: 0.1, priceEach: 0, missingPrice: true },
            { type: 'essence', itemName: 'Moon', dropsPerAction: 0.5, priceEach: 14, revenuePerAction: 7 },
        ],
    };
    const html = taskProfitDisplay.buildBreakdownHTML(data);
    expect(html).toContain('Essence Drops: 70');
    expect(html).toContain('Moon: 5.00 drops @ 14 = 70');
    expect(html).toContain('Star: 1.00 drops @ 0 ⚠ = 0');
    expect(html.indexOf('Moon:')).toBeLessThan(html.indexOf('Star:'));
    expect(html).toContain('(10× @ 7 each)');
});

describe('getRelativeEfficiencyGradientColor', () => {
    test('returns fallback color for invalid values', () => {
        expect(getRelativeEfficiencyGradientColor(Number.NaN, 0, 10, '#ff0000', '#00ff00', '#888')).toBe('#888');
        expect(getRelativeEfficiencyGradientColor(5, 10, 10, '#ff0000', '#00ff00', '#888')).toBe('#888');
        expect(getRelativeEfficiencyGradientColor(5, 0, 10, '#ff', '#00ff00', '#888')).toBe('#888');
    });

    test('maps relative values to gradient', () => {
        expect(getRelativeEfficiencyGradientColor(-5, 0, 10, '#ff0000', '#00ff00', '#888')).toBe('rgb(255, 0, 0)');
        expect(getRelativeEfficiencyGradientColor(10, 0, 10, '#ff0000', '#00ff00', '#888')).toBe('rgb(0, 255, 0)');
        expect(getRelativeEfficiencyGradientColor(5, 0, 10, '#ff0000', '#00ff00', '#888')).toBe('rgb(128, 128, 0)');
        expect(getRelativeEfficiencyGradientColor(0, 0, 10, '#ff0000', '#00ff00', '#888')).toBe('rgb(255, 0, 0)');
    });
});

describe('calculateTaskRemainingXp', () => {
    const task = (currentProgress) => ({
        taskInfo: { actionHrid: '/actions/cheesesmithing/x', quantity: 10, currentProgress },
    });

    test('returns null without an action or once nothing remains', () => {
        expect(calculateTaskRemainingXp({})).toBe(null);
        expect(calculateTaskRemainingXp(task(10))).toBe(null);
    });

    test('multiplies the remaining actions by the XP per action', () => {
        calculateExpPerHour.mockReturnValueOnce({ modifiedXP: 12.5 });
        expect(calculateTaskRemainingXp(task(4))).toBe(75);
    });
});
