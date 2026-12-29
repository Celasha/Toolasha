/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDeferred } from '../../test-support/deferred.js';

vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn(),
        off: vi.fn(),
        getCurrentActions: vi.fn(() => []),
        getInventory: vi.fn(() => []),
        getEquipment: vi.fn(() => ({})),
        getSkills: vi.fn(() => ({})),
        getInitClientData: vi.fn(() => ({ itemDetailMap: {} })),
        getActionDetails: vi.fn(),
        getItemDetails: vi.fn(),
        getActionDrinkSlots: vi.fn(() => []),
        getCommunityBuffLevel: vi.fn(() => 0),
        getAchievementBuffFlatBoost: vi.fn(() => 0),
        getPersonalBuffFlatBoost: vi.fn(() => 0),
        getHouseRooms: vi.fn(() => new Map()),
        isTaskAction: vi.fn(() => false),
        getTaskSpeedBonus: vi.fn(() => 0),
        getElapsedSecondsInCurrentUnit: vi.fn(() => 0),
        characterData: { guildActionTypeBuffsMap: {} },
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => false),
        getSettingValue: vi.fn((_key, fallback) => fallback),
        onSettingChange: vi.fn(),
        offSettingChange: vi.fn(),
        setSetting: vi.fn(),
        COLOR_TEXT_SECONDARY: '#999999',
        COLOR_TOOLTIP_INFO: '#999999',
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('../../core/tooltip-observer.js', () => ({
    default: { subscribe: vi.fn(), unsubscribe: vi.fn() },
}));

vi.mock('../../api/marketplace.js', () => ({
    default: { isLoaded: vi.fn(() => false) },
}));

vi.mock('./gathering-profit.js', () => ({
    calculateGatheringProfit: vi.fn(),
}));

vi.mock('../market/profit-calculator.js', () => ({
    default: { calculateProfit: vi.fn() },
}));

vi.mock('../market/alchemy-profit-calculator.js', () => ({
    default: {},
}));

vi.mock('../../utils/action-calculator.js', () => ({
    calculateActionStats: vi.fn(),
}));

vi.mock('../../utils/action-context.js', () => ({
    resolveActionContext: vi.fn(() => ({ equipment: new Map(), drinks: [], source: 'saved-loadout' })),
    resolveCurrentActionContext: vi.fn(() => ({ equipment: new Map(), drinks: [], source: 'current' })),
}));

vi.mock('../../utils/formatters.js', () => ({
    timeReadable: vi.fn((s) => `${s}s`),
    formatWithSeparator: vi.fn((n) => `${n}`),
    formatDateTime: vi.fn((date) => date.toTimeString().slice(0, 8)),
}));

vi.mock('../../utils/efficiency.js', () => ({
    calculateEfficiencyMultiplier: vi.fn(() => 1),
}));

vi.mock('../../utils/tea-parser.js', () => ({
    parseArtisanBonus: vi.fn(() => 0),
    getDrinkConcentration: vi.fn(() => 0),
    parseGatheringBonus: vi.fn(() => 0),
    parseGourmetBonus: vi.fn(() => 0),
}));

vi.mock('../../utils/buff-parser.js', () => ({
    getAlchemySuccessBonus: vi.fn(() => 0),
}));

vi.mock('../../utils/profit-helpers.js', () => ({
    calculateProductionActionTotalsFromBase: vi.fn(),
    calculateGatheringActionTotalsFromBase: vi.fn(),
    calculateActionsPerHour: vi.fn(() => 0),
    calculateEffectiveActionsPerHour: vi.fn(() => 0),
}));

vi.mock('../enhancement/enhancement-xp.js', () => ({
    calculateEnhancementPredictions: vi.fn(),
}));

vi.mock('../../utils/enhancement-calculator.js', () => ({
    BASE_SUCCESS_RATES: [],
    isMathJsAvailable: vi.fn(() => true),
}));

import { ActionTimeDisplay } from './action-time-display.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import marketAPI from '../../api/marketplace.js';
import { calculateActionStats } from '../../utils/action-calculator.js';
import { resolveActionContext, resolveCurrentActionContext } from '../../utils/action-context.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import profitCalculator from '../market/profit-calculator.js';
import { calculateEfficiencyMultiplier } from '../../utils/efficiency.js';
import { calculateEnhancementPredictions } from '../enhancement/enhancement-xp.js';
import { isMathJsAvailable } from '../../utils/enhancement-calculator.js';

/**
 * MutationObserver callbacks fire on the microtask queue — flush it before asserting.
 */
async function flushMutations() {
    await Promise.resolve();
    await Promise.resolve();
}

describe('ActionTimeDisplay action-name observer self-mutation guard', () => {
    let instance;
    let actionNameElement;

    beforeEach(() => {
        document.body.innerHTML = '';
        actionNameElement = document.createElement('div');
        actionNameElement.textContent = 'Foraging';
        document.body.appendChild(actionNameElement);
        instance = new ActionTimeDisplay();
    });

    afterEach(() => {
        if (instance.actionNameObserver) {
            instance.actionNameObserver();
        }
    });

    test('ignores repeated marker additions and removals', async () => {
        const updateSpy = vi.spyOn(instance, 'updateDisplay').mockImplementation(() => {});
        instance.reconnectActionNameObserver(actionNameElement);

        // Reproduces the confirmed production defect: a mutation adding/removing only our
        // own `.mwi-appended-stats` marker reaches a live observer on this element (this
        // happens for real via the leaked duplicate observer setupActionNameObserver used to
        // create). Without the guard, this would call updateDisplay() again, which would
        // re-edit the marker, which the observer would see again — forever.
        for (let i = 0; i < 5; i++) {
            instance.appendStatsToActionName(actionNameElement, `stats ${i}`);
            await flushMutations();
            instance.clearAppendedStats(actionNameElement);
            await flushMutations();
        }

        expect(updateSpy).not.toHaveBeenCalled();
    });

    test('still calls updateDisplay for a genuine game/React change to the header', async () => {
        const updateSpy = vi.spyOn(instance, 'updateDisplay').mockImplementation(() => {});
        instance.reconnectActionNameObserver(actionNameElement);

        actionNameElement.textContent = 'Foraging (7)';
        await flushMutations();

        expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    test('setupActionNameObserver disconnects any previous observer instead of leaking a duplicate', async () => {
        const updateSpy = vi.spyOn(instance, 'updateDisplay').mockImplementation(() => {});

        // Calling this twice in a row reproduces how the persistent Header_actionName class
        // watcher and waitForActionPanel can both fire for the same element during a
        // character switch. Before the fix, the first observer was never disconnected here,
        // leaving two live observers on the same node.
        instance.setupActionNameObserver(actionNameElement);
        instance.setupActionNameObserver(actionNameElement);
        actionNameElement.textContent = 'Foraging (7)';
        await flushMutations();
        expect(updateSpy).toHaveBeenCalledTimes(1);
        const next = document.createElement('div');
        instance.setupActionNameObserver(next);
        actionNameElement.textContent = 'Old action';
        await flushMutations();
        expect(updateSpy).toHaveBeenCalledTimes(1);
        next.textContent = 'Current action';
        await flushMutations();
        expect(updateSpy).toHaveBeenCalledTimes(2);
    });

    test('isSelfInflictedMutation returns false for a mixed batch containing a genuine change', () => {
        const markerSpan = document.createElement('span');
        markerSpan.className = 'mwi-appended-stats';
        const otherSpan = document.createElement('span');

        const mutations = [
            { type: 'childList', addedNodes: [markerSpan], removedNodes: [] },
            { type: 'childList', addedNodes: [otherSpan], removedNodes: [] },
        ];

        expect(instance.isSelfInflictedMutation(mutations)).toBe(false);
    });
});

describe('ActionTimeDisplay atomic current vs prediction contexts (TLA-027)', () => {
    let instance;
    const TYPE = '/action_types/woodcutting';
    const ACTION = '/actions/woodcutting/arcane_tree';
    const actionDetails = { type: TYPE, levelRequirement: { skillHrid: '/skills/woodcutting', level: 80 } };
    const currentContext = {
        equipment: new Map([['/item_locations/tool', { itemHrid: '/items/holy_hatchet', enhancementLevel: 5 }]]),
        drinks: [{ itemHrid: '/items/current_tea' }],
        source: 'current',
    };
    const predictionContext = {
        equipment: new Map([['/item_locations/tool', { itemHrid: '/items/rainbow_hatchet', enhancementLevel: 5 }]]),
        drinks: [{ itemHrid: '/items/saved_tea' }],
        source: 'saved-loadout',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        config.getSetting.mockImplementation(() => false);
        instance = new ActionTimeDisplay();
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/woodcutting', level: 83 }]);
        dataManager.getActionDetails.mockReturnValue(actionDetails);
        dataManager.getCurrentActions.mockReturnValue([{ id: 1, ordinal: 0, actionHrid: ACTION }]);
        resolveCurrentActionContext.mockReturnValue(currentContext);
        resolveActionContext.mockReturnValue(predictionContext);
        calculateActionStats.mockReturnValue({ actionTime: 10, totalEfficiency: 0 });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test('explicit current context reaches calculateActionStats atomically without re-resolving prediction context', () => {
        instance.calculateActionTime(actionDetails, ACTION, currentContext);

        expect(calculateActionStats).toHaveBeenCalledWith(
            actionDetails,
            expect.objectContaining({
                equipment: currentContext.equipment,
                actionContext: currentContext,
            })
        );
        expect(resolveActionContext).not.toHaveBeenCalled();
    });

    test('future queue calculation defaults to the saved-loadout-aware prediction context', () => {
        instance.calculateActionTime(actionDetails, ACTION);

        expect(resolveActionContext).toHaveBeenCalledWith(TYPE);
        expect(calculateActionStats).toHaveBeenCalledWith(
            actionDetails,
            expect.objectContaining({
                equipment: predictionContext.equipment,
                actionContext: predictionContext,
            })
        );
    });

    test('calculateSingleQueueActionTime forwards an explicit context atomically to calculateActionTime, without re-resolving prediction', () => {
        // This is the layer calculateCurrentActionTime uses for the currently active action -
        // proving it passes resolveCurrentActionContext()'s result straight through.
        instance.calculateSingleQueueActionTime(
            { id: 1, hasMaxCount: true, maxCount: 1, currentCount: 0, actionHrid: ACTION },
            actionDetails,
            { byHrid: {} },
            currentContext
        );

        expect(calculateActionStats).toHaveBeenCalledWith(
            actionDetails,
            expect.objectContaining({ equipment: currentContext.equipment, actionContext: currentContext })
        );
        expect(resolveActionContext).not.toHaveBeenCalled();
    });

    test('live-state refresh is signature-gated so ordinary unchanged items_updated work does not rerender', () => {
        const updateSpy = vi.spyOn(instance, 'updateDisplay').mockImplementation(() => {});
        instance.lastLiveContextSignature = instance.buildLiveContextSignature(
            dataManager.getCurrentActions()[0],
            actionDetails
        );

        instance.scheduleLiveContextRefresh();
        vi.advanceTimersByTime(50);
        expect(updateSpy).not.toHaveBeenCalled();

        resolveCurrentActionContext.mockReturnValue({
            ...currentContext,
            equipment: new Map([['/item_locations/tool', { itemHrid: '/items/rainbow_hatchet', enhancementLevel: 5 }]]),
        });
        instance.scheduleLiveContextRefresh();
        vi.advanceTimersByTime(50);
        expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    test('rapid repeated live-state notifications inside the debounce window coalesce into a single refresh', () => {
        const updateSpy = vi.spyOn(instance, 'updateDisplay').mockImplementation(() => {});
        instance.lastLiveContextSignature = 'stale';

        instance.scheduleLiveContextRefresh();
        instance.scheduleLiveContextRefresh();
        instance.scheduleLiveContextRefresh();
        vi.advanceTimersByTime(50);

        expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    test('Action Bar profit uses the supplied current context instead of saved-loadout defaults', async () => {
        config.getSetting.mockImplementation((key) => key === 'actionBar_showProfit');
        instance.profitElement = document.createElement('div');
        const action = { actionHrid: ACTION };
        dataManager.getActionDetails.mockReturnValue({ ...actionDetails, dropTable: [{}] });
        calculateGatheringProfit.mockResolvedValue({
            profitPerHour: 1000,
            actionsPerHour: 100,
            efficiencyMultiplier: 1,
        });

        await instance.updateActionBarProfit(action, Infinity, currentContext);

        expect(calculateGatheringProfit).toHaveBeenCalledWith(ACTION, { actionContext: currentContext });
        expect(profitCalculator.calculateProfit).not.toHaveBeenCalled();
    });

    test('Action Bar profit defaults to resolveCurrentActionContext when no context is explicitly supplied', async () => {
        config.getSetting.mockImplementation((key) => key === 'actionBar_showProfit');
        instance.profitElement = document.createElement('div');
        const action = { actionHrid: ACTION };
        dataManager.getActionDetails.mockReturnValue({ ...actionDetails, dropTable: [{}] });
        calculateGatheringProfit.mockResolvedValue({
            profitPerHour: 500,
            actionsPerHour: 50,
            efficiencyMultiplier: 1,
        });

        await instance.updateActionBarProfit(action, Infinity);

        expect(resolveCurrentActionContext).toHaveBeenCalledWith(TYPE);
        expect(calculateGatheringProfit).toHaveBeenCalledWith(ACTION, { actionContext: currentContext });
    });
});

describe('ActionTimeDisplay live invalidation subscribes to the common buffs_updated event (TLA-028)', () => {
    let instance;

    beforeEach(() => {
        vi.clearAllMocks();
        config.getSetting.mockImplementation((key) => key === 'actionBar_enabled');
        config.getSettingValue.mockImplementation((_key, fallback) => fallback);
        instance = new ActionTimeDisplay();
    });

    afterEach(() => {
        instance.disable();
    });

    test('subscribes to the common buffs_updated event rather than enumerating individual native buff message types', async () => {
        await instance.initialize();

        const subscribedEvents = dataManager.on.mock.calls.map(([event]) => event);
        expect(subscribedEvents).toContain('buffs_updated');
        expect(subscribedEvents).not.toContain('personal_buffs_updated');
        expect(subscribedEvents).not.toContain('house_rooms_updated');
    });

    test('still subscribes to the non-buff live-state events needed for the signature gate', async () => {
        await instance.initialize();

        const subscribedEvents = dataManager.on.mock.calls.map(([event]) => event);
        expect(subscribedEvents).toContain('items_updated');
        expect(subscribedEvents).toContain('consumables_updated');
        expect(subscribedEvents).toContain('skills_updated');
        expect(subscribedEvents).toContain('action_completed');
    });

    test('disable() cleans up the buffs_updated subscription', async () => {
        await instance.initialize();
        const [, handler] = dataManager.on.mock.calls.find(([event]) => event === 'buffs_updated');
        instance.disable();
        expect(dataManager.off).toHaveBeenCalledWith('buffs_updated', handler);
    });
});

describe('ActionTimeDisplay current-unit partial progress (TLA-015)', () => {
    let instance;

    const actionDetails = { type: '/action_types/cheesesmithing' };
    const inventoryLookup = { byHrid: {}, byEnhancedKey: {} };

    beforeEach(() => {
        vi.clearAllMocks();
        instance = new ActionTimeDisplay();
        calculateActionStats.mockReturnValue({ actionTime: 135, totalEfficiency: 0 });
        calculateEfficiencyMultiplier.mockReturnValue(1);
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(0);
    });

    function makeAction(overrides = {}) {
        return {
            id: 1,
            hasMaxCount: true,
            maxCount: 1,
            currentCount: 0,
            actionHrid: '/actions/cheesesmithing/holy_hammer',
            ...overrides,
        };
    }

    test('T2 - 60s elapsed of a 135s action: remaining is 75s, not 135s', () => {
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(60);
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.totalTime).toBe(75);
    });

    test('T3 - near-complete current unit (134s of 135s elapsed): remaining is ~1s', () => {
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(134);
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.totalTime).toBe(1);
    });

    test('T4 - current partial unit plus two future full units: 75 + 135 + 135, not 3x135', () => {
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(60);
        const action = makeAction({ maxCount: 3, currentCount: 0 });
        const result = instance.calculateSingleQueueActionTime(action, actionDetails, inventoryLookup);
        expect(result.totalTime).toBe(345);
    });

    test('elapsed subtraction is clamped so total time never goes negative', () => {
        // Defensive edge case: elapsed reported >= full unit duration should never invert the sign.
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(140);
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.totalTime).toBe(0);
    });

    test('cold/unknown provenance (no boundary yet): behaves exactly as before the fix, no fabricated partial', () => {
        // getElapsedSecondsInCurrentUnit defaults to 0 when data-manager has no trustworthy boundary —
        // this must reproduce the pre-fix "full remaining time" result, not some invented estimate.
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.totalTime).toBe(135);
        expect(dataManager.getElapsedSecondsInCurrentUnit).toHaveBeenCalledWith(1, 0, 135);
    });

    test('queued (non-current) actions are unaffected — elapsed lookup uses that action own id/count', () => {
        // calculateSingleQueueActionTime is shared by the current action and by queued-action loops;
        // the lookup key is scoped by (actionId, currentCount) so a queued action never inherits the
        // front action's elapsed time.
        const queuedAction = makeAction({ id: 99, maxCount: 4, currentCount: 2 });
        instance.calculateSingleQueueActionTime(queuedAction, actionDetails, inventoryLookup);
        expect(dataManager.getElapsedSecondsInCurrentUnit).toHaveBeenCalledWith(99, 2, 135);
    });

    test('enhancing: 60s elapsed of a 90s attempt reduces materialTime-equivalent total by the same amount', () => {
        calculateEnhancementPredictions.mockReturnValue({
            expectedAttempts: 3,
            expectedProtections: 0,
            perActionTime: 90,
            successMultiplier: 1,
        });
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(60);

        const enhancingAction = {
            id: 2,
            hasMaxCount: true,
            maxCount: 5,
            currentCount: 0,
            enhancingMaxLevel: 10,
            primaryItemHash: '/item_locations/inventory::/items/cheese_sword::0',
        };
        const enhancingDetails = { type: '/action_types/enhancing' };

        const result = instance.calculateEnhancingQueueTime(enhancingAction, enhancingDetails, inventoryLookup);
        // realisticActions = min(5, 3) = 3 attempts of 90s = 270s, minus 60s already elapsed in the
        // current attempt = 210s.
        expect(result.totalTime).toBe(210);
    });

    test("enhancing with Philosopher's Mirror: elapsed is subtracted from the guaranteed-success total too", () => {
        calculateEnhancementPredictions.mockReturnValue({
            expectedAttempts: 12,
            expectedProtections: 0,
            perActionTime: 90,
            successMultiplier: 1,
        });
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(30);

        const enhancingAction = {
            id: 3,
            hasMaxCount: false,
            currentCount: 0,
            primaryItemHash: '/item_locations/inventory::/items/cheese_sword::0',
            secondaryItemHash: '/item_locations/inventory::/items/philosophers_mirror::0',
            enhancingMaxLevel: 5,
        };
        const enhancingDetails = { type: '/action_types/enhancing' };

        const result = instance.calculateEnhancingQueueTime(enhancingAction, enhancingDetails, {
            byHrid: { '/items/philosophers_mirror': 15 },
            byEnhancedKey: {},
        });
        expect(result.count).toBe(5);
        // Guaranteed success: targetLevel(5) - currentLevel(0) = 5 attempts of 90s = 450s, minus 30s.
        expect(result.totalTime).toBe(420);
    });
});

describe('ActionTimeDisplay enhancing queue time when math.js failed to load', () => {
    let instance;
    const inventoryLookup = { byHrid: {}, byEnhancedKey: {} };

    beforeEach(() => {
        vi.clearAllMocks();
        instance = new ActionTimeDisplay();
    });

    function makeEnhancingAction(overrides = {}) {
        return {
            id: 4,
            hasMaxCount: true,
            maxCount: 800,
            currentCount: 0,
            enhancingMaxLevel: 10,
            actionHrid: '/actions/enhancing/enhance',
            primaryItemHash: '/item_locations/inventory::/items/cheese_sword::0',
            ...overrides,
        };
    }
    const enhancingDetails = { type: '/action_types/enhancing' };

    test('calculateEnhancingQueueTime tags a math.js-caused null prediction as timingUnavailable, not a genuine "nothing to compute"', () => {
        calculateEnhancementPredictions.mockReturnValue(null);
        isMathJsAvailable.mockReturnValue(false);

        const result = instance.calculateEnhancingQueueTime(makeEnhancingAction(), enhancingDetails, inventoryLookup);

        expect(result).toEqual({ timingUnavailable: true });
    });

    test('a null prediction with math.js available is left as a genuine null (unchanged behavior)', () => {
        calculateEnhancementPredictions.mockReturnValue(null);
        isMathJsAvailable.mockReturnValue(true);

        const result = instance.calculateEnhancingQueueTime(makeEnhancingAction(), enhancingDetails, inventoryLookup);

        expect(result).toBeNull();
    });

    test('calculateSingleQueueActionTime surfaces timingUnavailable instead of silently reporting 0s for a finite enhancing action', () => {
        calculateEnhancementPredictions.mockReturnValue(null);
        isMathJsAvailable.mockReturnValue(false);

        const result = instance.calculateSingleQueueActionTime(
            makeEnhancingAction(),
            enhancingDetails,
            inventoryLookup
        );

        expect(result.timingUnavailable).toBe(true);
        expect(result.totalTime).toBe(0);
    });

    test('calculateSingleQueueActionTime still reports [∞] (not timingUnavailable) for an unbounded enhancing action with a genuine null prediction', () => {
        calculateEnhancementPredictions.mockReturnValue(null);
        isMathJsAvailable.mockReturnValue(true);

        const result = instance.calculateSingleQueueActionTime(
            makeEnhancingAction({ hasMaxCount: false }),
            enhancingDetails,
            inventoryLookup
        );

        expect(result.timingUnavailable).toBeUndefined();
        expect(result.isTrulyInfinite).toBe(true);
        expect(result.totalTime).toBe(Infinity);
    });
});

describe('ActionTimeDisplay Current Action Bar DOM ownership (TLA-035)', () => {
    let instance;
    let actionNameElement;

    function connectedTimeRows() {
        return document.querySelectorAll('[id="mwi-action-time-display"]');
    }

    function connectedProfitRows() {
        return document.querySelectorAll('[id="mwi-action-profit-display"]');
    }

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        actionNameElement = document.createElement('div');
        actionNameElement.className = 'Header_actionName__31-L2';
        actionNameElement.textContent = 'Crushed Amethyst';
        document.body.appendChild(actionNameElement);
        instance = new ActionTimeDisplay();
    });

    test('orphan profit only - stale profit row with no valid panel reference is replaced by exactly one', () => {
        const staleProfit = document.createElement('div');
        staleProfit.id = 'mwi-action-profit-display';
        staleProfit.textContent = 'Profit: +906.7K/hr · remaining +3.53M';
        document.body.appendChild(staleProfit);

        instance.createDisplayPanel();

        expect(connectedProfitRows()).toHaveLength(1);
        expect(connectedProfitRows()[0]).not.toBe(staleProfit);
        expect(staleProfit.isConnected).toBe(false);
        expect(connectedTimeRows()).toHaveLength(1);
    });

    test('stale time + profit pair - recreation leaves exactly one of each', () => {
        const staleTime = document.createElement('div');
        staleTime.id = 'mwi-action-time-display';
        document.body.appendChild(staleTime);
        const staleProfit = document.createElement('div');
        staleProfit.id = 'mwi-action-profit-display';
        document.body.appendChild(staleProfit);

        instance.createDisplayPanel();

        expect(connectedTimeRows()).toHaveLength(1);
        expect(connectedProfitRows()).toHaveLength(1);
        expect(staleTime.isConnected).toBe(false);
        expect(staleProfit.isConnected).toBe(false);
    });

    test('duplicate stale profit rows - recreation removes all stale duplicates, not merely the first match', () => {
        const staleProfitOne = document.createElement('div');
        staleProfitOne.id = 'mwi-action-profit-display';
        document.body.appendChild(staleProfitOne);
        const staleProfitTwo = document.createElement('div');
        staleProfitTwo.id = 'mwi-action-profit-display';
        document.body.appendChild(staleProfitTwo);

        instance.createDisplayPanel();

        expect(connectedProfitRows()).toHaveLength(1);
        expect(staleProfitOne.isConnected).toBe(false);
        expect(staleProfitTwo.isConnected).toBe(false);
    });

    test('repeated recreation/remount never increases the row count above one pair', () => {
        instance.createDisplayPanel();
        instance.displayElement = null;
        instance.profitElement = null;
        instance.createDisplayPanel();
        instance.displayElement = null;
        instance.profitElement = null;
        instance.createDisplayPanel();

        expect(connectedTimeRows()).toHaveLength(1);
        expect(connectedProfitRows()).toHaveLength(1);
    });

    test('character switch / panel replacement - old rows do not remain beside the new character rows', () => {
        instance.createDisplayPanel();
        const oldTime = instance.displayElement;
        const oldProfit = instance.profitElement;
        expect(oldTime.isConnected).toBe(true);
        expect(oldProfit.isConnected).toBe(true);

        // Native remount replaces the action name container but leaves our old siblings behind,
        // exactly as the confirmed runtime evidence shows.
        const newActionNameElement = document.createElement('div');
        newActionNameElement.className = 'Header_actionName__31-L2';
        newActionNameElement.textContent = 'Redwood Tree';
        oldTime.previousElementSibling.replaceWith(newActionNameElement);

        instance.handleCharacterSwitch();

        expect(oldTime.isConnected).toBe(false);
        expect(oldProfit.isConnected).toBe(false);
        expect(connectedTimeRows()).toHaveLength(1);
        expect(connectedProfitRows()).toHaveLength(1);
        expect(connectedTimeRows()[0]).not.toBe(oldTime);
        expect(connectedProfitRows()[0]).not.toBe(oldProfit);
        expect(newActionNameElement.nextElementSibling).toBe(connectedTimeRows()[0]);
        expect(connectedTimeRows()[0].nextElementSibling).toBe(connectedProfitRows()[0]);
    });

    test('normal steady state - one correct time row and one correct profit row exist side by side', () => {
        instance.createDisplayPanel();

        expect(connectedTimeRows()).toHaveLength(1);
        expect(connectedProfitRows()).toHaveLength(1);
        expect(instance.displayElement.nextSibling).toBe(instance.profitElement);
    });

    test('disable/cleanup removes Toolasha-owned rows without touching native MWI nodes', async () => {
        config.getSetting.mockImplementation(() => true);
        await instance.initialize();
        instance.createDisplayPanel();
        expect(connectedTimeRows()).toHaveLength(1);
        expect(connectedProfitRows()).toHaveLength(1);

        instance.disable();

        expect(connectedTimeRows()).toHaveLength(0);
        expect(connectedProfitRows()).toHaveLength(0);
        expect(actionNameElement.isConnected).toBe(true);
    });

    test('async safety - an in-flight profit calculation from before a character switch cannot populate the new row', async () => {
        config.getSetting.mockImplementation((key) => key === 'actionBar_showProfit');
        instance.createDisplayPanel();
        const oldProfitElement = instance.profitElement;

        dataManager.getActionDetails.mockReturnValue({ type: '/action_types/woodcutting', dropTable: [{}] });
        let resolveGathering;
        calculateGatheringProfit.mockReturnValue(
            new Promise((resolve) => {
                resolveGathering = resolve;
            })
        );

        const staleCall = instance.updateActionBarProfit({ actionHrid: '/actions/old' }, Infinity);

        // Character switch happens while the old calculation is still in flight.
        instance.handleCharacterSwitch();
        instance.createDisplayPanel();
        const newProfitElement = instance.profitElement;
        expect(newProfitElement).not.toBe(oldProfitElement);

        resolveGathering({ profitPerHour: 999999, actionsPerHour: 100, efficiencyMultiplier: 1 });
        await staleCall;

        expect(newProfitElement.innerHTML).toBe('');
        expect(oldProfitElement.innerHTML).toBe('');
    });
});

function getQueueMountCallback() {
    const call = domObserver.onClass.mock.calls.find(
        ([featureId, className]) =>
            featureId === 'ActionTimeDisplay-Queue' && className === 'QueuedActions_queuedActionsEditMenu'
    );
    return call?.[2];
}

function makeQueueMenu(entries = [{ ordinal: 1, name: 'Chop Redwood Tree' }]) {
    const queueMenu = document.createElement('div');
    queueMenu.className = 'QueuedActions_queuedActionsEditMenu__abc';

    entries.forEach(({ ordinal, name }) => {
        const actionDiv = document.createElement('div');
        actionDiv.className = 'QueuedActions_action__xyz';

        const actionTextContainer = document.createElement('div');
        actionTextContainer.className = 'QueuedActions_actionText__xyz';

        const textDiv = document.createElement('div');
        textDiv.className = 'QueuedActions_text__xyz';
        textDiv.textContent = `#${ordinal}${name}`;

        actionTextContainer.appendChild(textDiv);
        actionDiv.appendChild(actionTextContainer);
        queueMenu.appendChild(actionDiv);
    });

    document.body.appendChild(queueMenu);
    return queueMenu;
}

describe('ActionTimeDisplay Queued Actions edit-menu width stability (TLA-040)', () => {
    let instance;

    const STYLE_ID = 'toolasha-queue-edit-menu-width-styles';
    const MARKER_CLASS = 'toolasha-queue-edit-menu-enhanced';

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        document.head.querySelectorAll('style').forEach((el) => el.remove());
        instance = new ActionTimeDisplay();
        config.getSetting.mockImplementation((key) => key === 'actionQueue');
        config.getSettingValue.mockImplementation((_key, fallback) => fallback);
        marketAPI.isLoaded.mockReturnValue(false);

        dataManager.getCurrentActions.mockReturnValue([
            {
                id: 1,
                hasMaxCount: true,
                maxCount: 10,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/redwood',
                ordinal: 1,
            },
        ]);
        dataManager.getActionDetails.mockReturnValue({ type: '/action_types/woodcutting', name: 'Chop Redwood Tree' });
        calculateActionStats.mockReturnValue({ actionTime: 10, totalEfficiency: 0 });
        calculateEfficiencyMultiplier.mockReturnValue(1);
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(0);
    });

    afterEach(() => instance.disable());

    test('one observer handles a delayed first row and a temporarily empty queue', async () => {
        const setup = vi.spyOn(instance, 'setupQueueMenuObserver');
        instance.initializeQueueObserver();
        const menu = makeQueueMenu();
        const row = menu.firstElementChild;
        row.remove();
        getQueueMountCallback()(menu);
        dataManager.getCurrentActions.mockReturnValueOnce([]);
        menu.append(row);
        await flushMutations();
        expect(row.querySelector('.mwi-queue-action-time')).toBeNull();

        menu.replaceChildren();
        await flushMutations();
        menu.append(row);
        await flushMutations();
        expect(row.querySelector('.mwi-queue-action-time')?.textContent).toMatch(/^\[100s\]/);
        expect(setup).toHaveBeenCalledOnce();
    });

    test('a reorder during a pending quote wins and late profit markup does not trigger another calculation', async () => {
        const [first] = dataManager.getCurrentActions();
        dataManager.getCurrentActions.mockReturnValue([first, { ...first, id: 2, ordinal: 2 }]);
        marketAPI.isLoaded.mockReturnValue(true);
        const pending = createDeferred();
        vi.spyOn(instance, 'calculateProfitForAction').mockResolvedValue(25).mockReturnValueOnce(pending.promise);
        const profit = vi.spyOn(instance, 'calculateAndDisplayTotalProfit');
        instance.initializeQueueObserver();
        const menu = makeQueueMenu([
            { ordinal: 1, name: 'Chop Redwood Tree' },
            { ordinal: 2, name: 'Chop Redwood Tree' },
        ]);
        const list = document.createElement('div');
        list.className = 'QueuedActions_actions__xyz';
        list.append(...menu.children);
        menu.append(list);
        getQueueMountCallback()(menu);
        list.prepend(list.lastElementChild);
        await flushMutations();
        expect(profit).toHaveBeenCalledTimes(2);
        await profit.mock.results[1].value;
        pending.resolve(999);
        await profit.mock.results[0].value;
        await flushMutations();
        expect(profit).toHaveBeenCalledTimes(2);
        expect(menu.querySelectorAll('.mwi-queue-action-time')).toHaveLength(2);
        for (const row of list.children) {
            expect(row.querySelector('.mwi-queue-action-profit').textContent).toContain('+25');
        }
        expect(menu.nextElementSibling.id).toBe('mwi-queue-total-time');
        expect(menu.nextElementSibling.textContent).toContain('+50');
    });

    test.each(['replacement', 'disable', 'detach'])('a late quote cannot reclaim the menu after %s', async (end) => {
        marketAPI.isLoaded.mockReturnValue(true);
        const pending = createDeferred();
        vi.spyOn(instance, 'calculateProfitForAction').mockReturnValueOnce(pending.promise);
        const profit = vi.spyOn(instance, 'calculateAndDisplayTotalProfit');
        const inject = vi.spyOn(instance, 'injectQueueTimes');
        instance.initializeQueueObserver();
        const mount = getQueueMountCallback();
        const menu = makeQueueMenu();
        mount(menu);
        const total = menu.nextElementSibling;

        let replacement;
        if (end === 'disable') instance.disable();
        else if (end === 'detach') menu.remove();
        else {
            marketAPI.isLoaded.mockReturnValue(false);
            replacement = makeQueueMenu();
            mount(replacement);
        }

        pending.resolve(999);
        await profit.mock.results[0].value;
        expect(menu.querySelector('.mwi-queue-action-profit').textContent).toBe('');
        expect(total.textContent).not.toContain('999');
        inject.mockClear();
        menu.replaceChildren();
        await flushMutations();
        expect(inject).not.toHaveBeenCalled();
        if (replacement) {
            replacement.replaceChildren();
            await flushMutations();
            expect(inject).toHaveBeenCalledExactlyOnceWith(replacement);
        }
    });

    test('QW-01/QW-02: injected stylesheet gives the marker class one fixed 414px preferred inner width', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).toContain(`.${MARKER_CLASS} {`);
        expect(css).toMatch(/^\s*width: min\(414px, calc\(100vw - 64px\)\);/m);
        expect(css).toContain('max-width: min(414px, calc(100vw - 64px));');
    });

    test('QW-07/QW-08: min-width formula preserves the native 280px floor and only shrinks below it when the viewport cannot fit it', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).toContain('min-width: min(280px, calc(100vw - 64px));');
    });

    test('QW-14: uses dvw with a vw fallback rather than a stale one-time JS pixel measurement', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).toContain('@supports (width: 100dvw)');
        expect(css).toMatch(/^\s*width: min\(414px, calc\(100dvw - 64px\)\);/m);
    });

    test('QW-05: Toolasha timing/profit rows are constrained to wrap inside the marker width instead of driving it', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).toContain(`.${MARKER_CLASS} .mwi-queue-action-time`);
        expect(css).toContain(`.${MARKER_CLASS} .mwi-queue-action-profit`);
        expect(css).toContain('overflow-wrap: anywhere;');
        expect(css).toContain('white-space: normal;');
    });

    test('TLA-070: queue rows wrap instead of overflowing horizontally, so the delete button never requires scrolling to reach', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).toContain('overflow-x: hidden;');
        expect(css).toContain(`.${MARKER_CLASS} [class^="QueuedActions_action__"]`);
        expect(css).toContain('flex-wrap: wrap;');
        expect(css).toContain(`.${MARKER_CLASS} [class*="QueuedActions_actionText"]`);
    });

    test('TLA-079: the text column has a trivial flex-basis so a long completion date does not force the whole row to wrap, and the delete button stays right-aligned if it ever does', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        // flex-basis:0 (via the shorthand) keeps the row's line-fit check from treating the text
        // column's content length as a reason to wrap the whole row - only genuinely extreme
        // cases should ever reach the flex-wrap fallback above.
        expect(css).toContain(`.${MARKER_CLASS} [class*="QueuedActions_actionText"]`);
        expect(css).toContain('flex: 1 1 0%;');

        // If a wrap ever still happens, the delete ("warning" colored) button must stay pinned
        // to the row's right edge instead of landing left-aligned on its own line.
        expect(css).toContain(`.${MARKER_CLASS} [class^="QueuedActions_action__"] [class*="Button_warning__"]`);
        expect(css).toContain('margin-left: auto;');
    });

    test('QW-15: no global MUI tooltip/popper selector, and the separate hover-tooltip surface, is touched', () => {
        instance.initializeQueueObserver();
        const css = document.getElementById(STYLE_ID).textContent;

        expect(css).not.toContain('MuiTooltip');
        expect(css).not.toContain('MuiPopper');
        expect(css).not.toContain('QueuedActions_queuedActionsTooltip');
    });

    test('QW-01/QW-03/QW-04: the marker is applied to every mounted edit menu regardless of its content, so width never depends on queue order/content', () => {
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu();

        onMount(queueMenu);

        expect(queueMenu.classList.contains(MARKER_CLASS)).toBe(true);
        const secondMenu = makeQueueMenu([]);
        onMount(secondMenu);
        expect(secondMenu.classList.contains(MARKER_CLASS)).toBe(true);
    });

    test('QW-06: native timing calculation is unchanged — the injected row still carries the real computed time text', () => {
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu();

        const setup = vi.spyOn(instance, 'setupQueueMenuObserver');
        onMount(queueMenu);
        expect(setup).toHaveBeenCalledOnce();

        const timeDiv = queueMenu.querySelector('.mwi-queue-action-time');
        expect(timeDiv).not.toBeNull();
        expect(timeDiv.textContent).toMatch(/^\[100s\]/);
    });

    test('the actionQueue setting being off suppresses the per-row time text and the bottom total time, independent of actionQueue_showValue', () => {
        config.getSetting.mockImplementation(() => false);
        config.getSettingValue.mockImplementation((key, fallback) =>
            key === 'actionQueue_showValue' ? false : fallback
        );
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu();

        onMount(queueMenu);

        expect(queueMenu.querySelector('.mwi-queue-action-time')).toBeNull();
        expect(document.querySelector('#mwi-queue-total-time')).toBeNull();
    });

    test('actionQueue off but actionQueue_showValue on still renders the bottom summary box for the (async) profit line, with no stray leading line break', async () => {
        config.getSetting.mockImplementation(() => false);
        config.getSettingValue.mockImplementation((key, fallback) =>
            key === 'actionQueue_showValue' ? true : fallback
        );
        marketAPI.isLoaded.mockReturnValue(true);
        vi.spyOn(instance, 'calculateProfitForAction').mockResolvedValue(123);
        const profit = vi.spyOn(instance, 'calculateAndDisplayTotalProfit');
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu();

        onMount(queueMenu);

        const totalDiv = document.querySelector('#mwi-queue-total-time');
        expect(totalDiv).not.toBeNull();
        expect(totalDiv.innerHTML).toBe('');
        await profit.mock.results[0].value;
        expect(totalDiv.textContent).toContain('+123');
        expect(totalDiv.querySelector('br')).toBeNull();
    });

    test('the hover tooltip (injectQueueTimesTooltip) renders nothing at all when actionQueue is off', () => {
        config.getSetting.mockImplementation(() => false);
        const tooltipContent = document.createElement('div');
        const actionDiv = document.createElement('div');
        actionDiv.className = 'QueuedActions_action__xyz';
        tooltipContent.appendChild(actionDiv);

        instance.injectQueueTimesTooltip(tooltipContent);

        expect(tooltipContent.querySelector('.mwi-queue-action-time')).toBeNull();
    });

    test('QW-16: re-initializing never appends a duplicate stylesheet', () => {
        instance.initializeQueueObserver();
        instance.ensureQueueEditMenuStyles();
        instance.ensureQueueEditMenuStyles();

        expect(document.head.querySelectorAll(`#${STYLE_ID}`)).toHaveLength(1);
    });

    test('QW-16: remounting/reordering the same menu never duplicates the marker class', () => {
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu();

        onMount(queueMenu);
        onMount(queueMenu);

        const markerOccurrences = queueMenu.className.split(/\s+/).filter((c) => c === MARKER_CLASS);
        expect(markerOccurrences).toHaveLength(1);
    });

    test('QW-16: disable() removes the stylesheet, leaving no stale width override behind', () => {
        instance.initializeQueueObserver();
        expect(document.getElementById(STYLE_ID)).not.toBeNull();

        instance.disable();

        expect(document.getElementById(STYLE_ID)).toBeNull();
    });
});

describe('ActionTimeDisplay finite-count actions also respect the material/resource limit (TLA-025)', () => {
    let instance;

    const actionDetails = {
        type: '/action_types/cheesesmithing',
        inputItems: [{ itemHrid: '/items/iron', count: 1 }],
    };

    beforeEach(() => {
        vi.clearAllMocks();
        instance = new ActionTimeDisplay();
        calculateActionStats.mockReturnValue({ actionTime: 10, totalEfficiency: 0 });
        calculateEfficiencyMultiplier.mockReturnValue(1);
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(0);
    });

    function makeAction(overrides = {}) {
        return {
            id: 1,
            hasMaxCount: true,
            maxCount: 100,
            currentCount: 0,
            actionHrid: '/actions/cheesesmithing/iron_bar',
            ...overrides,
        };
    }

    test('materials run out before the requested count: count/time reflect the material limit, not maxCount', () => {
        const inventoryLookup = { byHrid: { '/items/iron': 40 }, byEnhancedKey: {} };
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.count).toBe(40);
        expect(result.totalTime).toBe(400); // 40 actions * 10s
        expect(result.limitType).toBe('material:/items/iron');
    });

    test('materials are plentiful: count/time reflect maxCount, and limitType is cleared (not misreported as materials)', () => {
        const inventoryLookup = { byHrid: { '/items/iron': 1000 }, byEnhancedKey: {} };
        const result = instance.calculateSingleQueueActionTime(makeAction(), actionDetails, inventoryLookup);
        expect(result.count).toBe(100);
        expect(result.totalTime).toBe(1000);
        expect(result.limitType).toBeNull();
    });

    test('no input items at all: unaffected by the material-limit check (still just maxCount-currentCount)', () => {
        const inventoryLookup = { byHrid: {}, byEnhancedKey: {} };
        const result = instance.calculateSingleQueueActionTime(
            makeAction(),
            { type: '/action_types/cheesesmithing' },
            inventoryLookup
        );
        expect(result.count).toBe(100);
        expect(result.totalTime).toBe(1000);
        expect(result.limitType).toBeNull();
    });
});

describe('ActionTimeDisplay calculation failure fails closed instead of a fake zero-duration result (TLA-025)', () => {
    let instance;

    beforeEach(() => {
        vi.clearAllMocks();
        instance = new ActionTimeDisplay();
    });

    test('calculateActionTime returning null (e.g. unresolvable action stats) sets timingUnavailable, not a real 0s result', () => {
        calculateActionStats.mockReturnValue(null);
        const inventoryLookup = { byHrid: {}, byEnhancedKey: {} };
        const action = { id: 1, hasMaxCount: true, maxCount: 5, currentCount: 0, actionHrid: '/actions/woodcutting/x' };

        const result = instance.calculateSingleQueueActionTime(
            action,
            { type: '/action_types/woodcutting' },
            inventoryLookup
        );

        expect(result.timingUnavailable).toBe(true);
        expect(result.totalTime).toBe(0);
    });

    test('a genuinely successful calculation never sets timingUnavailable', () => {
        calculateActionStats.mockReturnValue({ actionTime: 10, totalEfficiency: 0 });
        calculateEfficiencyMultiplier.mockReturnValue(1);
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(0);
        const inventoryLookup = { byHrid: {}, byEnhancedKey: {} };
        const action = { id: 1, hasMaxCount: true, maxCount: 5, currentCount: 0, actionHrid: '/actions/woodcutting/x' };

        const result = instance.calculateSingleQueueActionTime(
            action,
            { type: '/action_types/woodcutting' },
            inventoryLookup
        );

        expect(result.timingUnavailable).toBeUndefined();
        expect(result.totalTime).toBe(50);
    });
});

describe('ActionTimeDisplay queue completion display style setting (actionQueue_completionTimeStyle)', () => {
    let instance;

    // Three queued actions whose durations (1h05m, 2h35m, 1h43m) sum to the same running totals
    // (1h05m -> 3h40m -> 5h23m) used as the worked example when this setting was requested.
    const ACTION_DETAILS_BY_HRID = {
        '/actions/woodcutting/redwood': { type: '/action_types/woodcutting', name: 'Chop Redwood Tree' },
        '/actions/woodcutting/oak': { type: '/action_types/woodcutting', name: 'Chop Oak Tree' },
        '/actions/woodcutting/birch': { type: '/action_types/woodcutting', name: 'Chop Birch Tree' },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        document.head.querySelectorAll('style').forEach((el) => el.remove());
        instance = new ActionTimeDisplay();
        config.getSetting.mockImplementation((key) => key === 'actionQueue');

        dataManager.getCurrentActions.mockReturnValue([
            {
                id: 1,
                hasMaxCount: true,
                maxCount: 3900,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/redwood',
                ordinal: 1,
            },
            {
                id: 2,
                hasMaxCount: true,
                maxCount: 9300,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/oak',
                ordinal: 2,
            },
            {
                id: 3,
                hasMaxCount: true,
                maxCount: 6180,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/birch',
                ordinal: 3,
            },
        ]);
        dataManager.getActionDetails.mockImplementation((hrid) => ACTION_DETAILS_BY_HRID[hrid]);
        calculateActionStats.mockReturnValue({ actionTime: 1, totalEfficiency: 0 });
        calculateEfficiencyMultiplier.mockReturnValue(1);
        dataManager.getElapsedSecondsInCurrentUnit.mockReturnValue(0);
    });

    function renderQueueMenu() {
        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu([
            { ordinal: 1, name: 'Chop Redwood Tree' },
            { ordinal: 2, name: 'Chop Oak Tree' },
            { ordinal: 3, name: 'Chop Birch Tree' },
        ]);
        onMount(queueMenu);
        return [...queueMenu.querySelectorAll('.mwi-queue-action-time')].map((el) => el.textContent);
    }

    test.each(['default', 'relative', 'both'])('shows cumulative completion for every row in %s mode', (style) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date(2026, 0, 12, 8, 0, 0));
            config.getSettingValue.mockImplementation((key, fallback) =>
                key === 'actionQueue_completionTimeStyle' && style !== 'default' ? style : fallback
            );
            const rows = renderQueueMenu();
            expect(rows).toHaveLength(3);
            const durations = ['3900s', '13200s', '19380s'];
            const clocks = ['09:05:00', '11:40:00', '13:23:00'];
            rows.forEach((text, index) => {
                const relative = t('actionTimeDisplay.completeIn', { time: durations[index] });
                const absolute = t('actionTimeDisplay.completeAt', { time: clocks[index] });
                if (style === 'default') expect(text).not.toContain(t('actionTimeDisplay.completeIn', { time: '' }));
                else expect(text).toContain(relative);
                if (style === 'relative') expect(text).not.toContain(t('actionTimeDisplay.completeAt', { time: '' }));
                else expect(text).toContain(absolute);
            });
        } finally {
            vi.useRealTimers();
        }
    });

    test.each(['absolute', 'relative', 'both'])('infinity suppresses later completion text in %s mode', (style) => {
        dataManager.getCurrentActions.mockReturnValue([
            {
                id: 1,
                hasMaxCount: false,
                maxCount: 0,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/redwood',
                ordinal: 1,
            },
            {
                id: 2,
                hasMaxCount: true,
                maxCount: 9300,
                currentCount: 0,
                actionHrid: '/actions/woodcutting/oak',
                ordinal: 2,
            },
        ]);
        config.getSettingValue.mockImplementation((key, fallback) =>
            key === 'actionQueue_completionTimeStyle' ? style : fallback
        );

        instance.initializeQueueObserver();
        const onMount = getQueueMountCallback();
        const queueMenu = makeQueueMenu([
            { ordinal: 1, name: 'Chop Redwood Tree' },
            { ordinal: 2, name: 'Chop Oak Tree' },
        ]);
        onMount(queueMenu);

        const rows = [...queueMenu.querySelectorAll('.mwi-queue-action-time')].map((el) => el.textContent);

        expect(rows).toEqual(['[∞]', '[9300s]']);
    });
});

describe('ActionTimeDisplay Action Bar profit row clears when the current action changes to one with no profit (#783)', () => {
    let instance;
    let actionNameElement;
    const BREW = '/actions/brewing/tea';
    const LABYRINTH = '/actions/labyrinth/explore';
    const COMBAT = '/actions/combat/zone';

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        actionNameElement = document.createElement('div');
        actionNameElement.className = 'Header_actionName__31-L2';
        actionNameElement.textContent = 'Tea';
        document.body.appendChild(actionNameElement);
        config.getSetting.mockImplementation((key) => key === 'actionBar_showProfit');
        dataManager.getActionDetails.mockImplementation((hrid) => {
            if (hrid === BREW) return { name: 'Tea', type: '/action_types/brewing', dropTable: [{}] };
            if (hrid === LABYRINTH) return { name: 'Explore Labyrinth', type: '/action_types/labyrinth' };
            if (hrid === COMBAT) return { name: 'Zone', type: '/action_types/combat' };
            return undefined;
        });
        instance = new ActionTimeDisplay();
        instance.createDisplayPanel();
        instance.profitElement.innerHTML = 'Profit: +1.96M/hr · Remaining: +29.13M';
    });

    test('a header that matches no cached action (Labyrinth decorated text) empties the profit row', () => {
        actionNameElement.textContent = 'Labyrinth - Shadow Archer Lv.44';
        dataManager.getCurrentActions.mockReturnValue([{ actionHrid: LABYRINTH, ordinal: 0 }]);

        instance.updateDisplay();

        expect(instance.profitElement.innerHTML).toBe('');
    });

    test('an empty header empties the profit row', () => {
        actionNameElement.textContent = '';

        instance.updateDisplay();

        expect(instance.profitElement.innerHTML).toBe('');
    });

    test('an in-flight profit calculation for the previous action cannot write back after a no-match switch', async () => {
        let resolveProfit;
        calculateGatheringProfit.mockReturnValue(
            new Promise((resolve) => {
                resolveProfit = resolve;
            })
        );
        instance.profitElement.innerHTML = '';
        const pending = instance.updateActionBarProfit({ actionHrid: BREW }, Infinity);

        actionNameElement.textContent = 'Labyrinth - Shadow Archer Lv.44';
        dataManager.getCurrentActions.mockReturnValue([{ actionHrid: LABYRINTH, ordinal: 0 }]);
        instance.updateDisplay();

        resolveProfit({ profitPerHour: 1960000, actionsPerHour: 100, efficiencyMultiplier: 1 });
        await pending;

        expect(instance.profitElement.innerHTML).toBe('');
    });

    test('an in-flight profit calculation cannot write back after switching to a combat action either', async () => {
        let resolveProfit;
        calculateGatheringProfit.mockReturnValue(
            new Promise((resolve) => {
                resolveProfit = resolve;
            })
        );
        instance.profitElement.innerHTML = '';
        const pending = instance.updateActionBarProfit({ actionHrid: BREW }, Infinity);

        actionNameElement.textContent = 'Zone';
        dataManager.getCurrentActions.mockReturnValue([{ actionHrid: COMBAT, ordinal: 0 }]);
        instance.updateDisplay();

        resolveProfit({ profitPerHour: 1960000, actionsPerHour: 100, efficiencyMultiplier: 1 });
        await pending;

        expect(instance.profitElement.innerHTML).toBe('');
    });
});

describe('ActionTimeDisplay combat header keeps the loot chips from stretching the bars', () => {
    const COMBAT = '/actions/combat/zone';
    let instance;
    let lootContainer;

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = `
            <div class="Header_myActions__x"><div class="Header_currentAction__x">
                <div class="Header_actionName__31-L2">Zone</div>
                <div class="Header_lootContainer__x"><div class="Header_loot__x">2425 Coin</div></div>
            </div></div>`;
        lootContainer = document.querySelector('.Header_lootContainer__x');
        dataManager.getActionDetails.mockImplementation((hrid) =>
            hrid === COMBAT ? { name: 'Zone', type: '/action_types/combat' } : undefined
        );
        dataManager.getCurrentActions.mockReturnValue([{ actionHrid: COMBAT, ordinal: 0 }]);
        instance = new ActionTimeDisplay();
        instance.createDisplayPanel();
    });

    test('in full width mode the loot container adds nothing to the width but still fills it', () => {
        config.getSetting.mockImplementation(() => false);

        instance.updateDisplay();

        expect(lootContainer.style.width).toBe('0px');
        expect(lootContainer.style.minWidth).toBe('100%');
    });

    test('compact width mode leaves the game layout alone and undoes the lock', () => {
        config.getSetting.mockImplementation((key) => key === 'actionBar_compactWidth');
        lootContainer.style.width = '0';
        lootContainer.style.minWidth = '100%';

        instance.updateDisplay();

        expect(lootContainer.style.width).toBe('');
        expect(lootContainer.style.minWidth).toBe('');
    });
});

describe('ActionTimeDisplay queued rows: the tooltip and the menu agree when materials are short', () => {
    let instance;
    const details = {
        name: 'Iron Bar',
        type: '/action_types/cheesesmithing',
        inputItems: [{ itemHrid: '/items/iron', count: 1 }],
    };
    const queued = {
        id: 2,
        hasMaxCount: true,
        maxCount: 100,
        currentCount: 0,
        actionHrid: '/actions/cheesesmithing/iron_bar',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.innerHTML = '';
        instance = new ActionTimeDisplay();
        config.getSetting.mockImplementation((key) => key === 'actionQueue');
        calculateActionStats.mockReturnValue({ actionTime: 10, totalEfficiency: 0 });
        dataManager.getCurrentActions.mockReturnValue([queued]);
        dataManager.getActionDetails.mockReturnValue(details);
        dataManager.getInventory.mockReturnValue([
            { itemHrid: '/items/iron', count: 40, itemLocationHrid: '/item_locations/inventory' },
        ]);
    });

    afterEach(() => {
        config.getSetting.mockImplementation(() => false);
        dataManager.getCurrentActions.mockReturnValue([]);
        dataManager.getInventory.mockReturnValue([]);
    });

    test('both show the requested count’s time and say how many the materials cover', () => {
        const menu = makeQueueMenu([{ ordinal: 2, name: 'Iron Bar' }]);
        instance.injectQueueTimes(menu);
        const menuText = menu.querySelector('.mwi-queue-action-time').textContent;
        menu.remove();

        const tooltip = makeQueueMenu([{ ordinal: 2, name: 'Iron Bar' }]);
        instance.injectQueueTimesTooltip(tooltip);
        const tooltipText = tooltip.querySelector('.mwi-queue-action-time').textContent;

        expect(menuText).toBe(tooltipText);
        expect(menuText).toContain('[1000s]');
        expect(menuText).toContain('materials on hand: 40');
    });
});
