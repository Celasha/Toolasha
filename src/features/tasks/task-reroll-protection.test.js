/**
 * Tests for TaskRerollProtection cap-protection storage scoping.
 *
 * Regression coverage: "Block rerolls at" (coin/cowbell cap thresholds) used bare,
 * non-character-scoped storage keys, so changing it on one character silently changed it
 * for every other character on the next character switch/refresh.
 */

/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import config from '../../core/config.js';
import storage from '../../core/storage.js';
import dataManager from '../../core/data-manager.js';
import { TaskRerollProtection } from './task-reroll-protection.js';
import { setAutoRerollRule, setTokenRule } from './task-card-visual-state.js';

const storageData = {};

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => true) },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: { getCurrentCharacterId: vi.fn(() => '111111') },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('../../core/storage.js', () => ({
    default: {
        get: vi.fn(async (key, _area, defaultValue) => storageData[key] ?? defaultValue),
        set: vi.fn(async (key, value) => {
            storageData[key] = value;
        }),
        getJSON: vi.fn(async (key, _area, defaultValue) => storageData[key] ?? defaultValue),
        setJSON: vi.fn(async (key, value) => {
            storageData[key] = value;
        }),
    },
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

const instances = [];

function makeFeature() {
    const feature = new TaskRerollProtection();
    instances.push(feature);
    return feature;
}

function makeCard() {
    const card = document.createElement('div');
    card.className = 'RandomTask_randomTask';
    document.body.appendChild(card);
    return card;
}

function payClick(card) {
    const btn = card.querySelector('button') ?? card.appendChild(document.createElement('button'));
    btn.textContent = 'Pay 10K';
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    btn.dispatchEvent(event);
    return event.defaultPrevented;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    Object.keys(storageData).forEach((k) => delete storageData[k]);
    dataManager.getCurrentCharacterId.mockReturnValue('111111');
    dataManager.getInitClientData = vi.fn(() => ({}));
    config.getSetting.mockImplementation((key) => key !== 'taskRerollProtection_hideHighlight');
});

afterEach(() => {
    for (const feature of instances.splice(0)) feature.disable();
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('TaskRerollProtection — cap protection storage is character-scoped', () => {
    test('initial migration saves all three scoped values without waiting for a debounce', async () => {
        await makeFeature()._loadCapProtection();
        expect(storage.set.mock.calls).toEqual([
            ['taskCapProtection_111111', false, 'settings', true],
            ['taskCapCoinThreshold_111111', 320000, 'settings', true],
            ['taskCapCowbellThreshold_111111', 32, 'settings', true],
        ]);
    });

    test('switching during the legacy read never migrates the old values into the new character', async () => {
        const feature = makeFeature();
        storage.get
            .mockImplementationOnce(async (_key, _store, missing) => missing)
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(10000)
            .mockImplementationOnce(async () => {
                dataManager.getCurrentCharacterId.mockReturnValue('other');
                return 1;
            });
        await feature._loadCapProtection();
        expect(feature.capProtectionEnabled).toBe(false);
        expect(storage.set).not.toHaveBeenCalled();
    });

    test('saves cap protection settings under keys scoped to the current character, not global keys', async () => {
        const feature = makeFeature();
        feature.capProtectionEnabled = true;
        feature.coinThreshold = 80000;
        feature.cowbellThreshold = 2;

        await feature._saveCapProtection();

        expect(storageData['taskCapProtection_111111']).toBe(true);
        expect(storageData['taskCapCoinThreshold_111111']).toBe(80000);
        expect(storageData['taskCapCowbellThreshold_111111']).toBe(2);
        expect(storageData['taskCapProtection']).toBeUndefined();
        expect(storageData['taskCapCoinThreshold']).toBeUndefined();
        expect(storageData['taskCapCowbellThreshold']).toBeUndefined();
    });

    test('a second character does not inherit the first character saved cap thresholds', async () => {
        const charOne = makeFeature();
        charOne.capProtectionEnabled = true;
        charOne.coinThreshold = 80000;
        charOne.cowbellThreshold = 2;
        await charOne._saveCapProtection();

        dataManager.getCurrentCharacterId.mockReturnValue('222222');
        const charTwo = makeFeature();
        await charTwo.initialize();

        expect(charTwo.capProtectionEnabled).toBe(false);
        expect(charTwo.coinThreshold).toBe(320000);
        expect(charTwo.cowbellThreshold).toBe(32);
    });

    test('re-initializing as the original character reloads its own saved cap thresholds', async () => {
        const charOne = makeFeature();
        charOne.capProtectionEnabled = true;
        charOne.coinThreshold = 80000;
        charOne.cowbellThreshold = 2;
        await charOne._saveCapProtection();

        const reloaded = makeFeature();
        await reloaded.initialize();

        expect(reloaded.capProtectionEnabled).toBe(true);
        expect(reloaded.coinThreshold).toBe(80000);
        expect(reloaded.cowbellThreshold).toBe(2);
    });
});

describe('TaskRerollProtection — one-time migration from the legacy global cap-protection keys', () => {
    test('a character with no scoped value yet inherits the legacy global value and persists it as its own', async () => {
        storageData['taskCapProtection'] = true;
        storageData['taskCapCoinThreshold'] = 80000;
        storageData['taskCapCowbellThreshold'] = 2;

        const feature = makeFeature();
        await feature.initialize();

        expect(feature.capProtectionEnabled).toBe(true);
        expect(feature.coinThreshold).toBe(80000);
        expect(feature.cowbellThreshold).toBe(2);
        expect(storageData['taskCapProtection_111111']).toBe(true);
        expect(storageData['taskCapCoinThreshold_111111']).toBe(80000);
        expect(storageData['taskCapCowbellThreshold_111111']).toBe(2);
    });

    test('once a character has a scoped value, later changes to the legacy global key no longer affect it', async () => {
        storageData['taskCapProtection'] = true;
        storageData['taskCapCoinThreshold'] = 80000;
        storageData['taskCapCowbellThreshold'] = 2;

        const first = makeFeature();
        await first.initialize(); // migrates and persists the scoped key for 111111

        // Legacy global key changes afterward (e.g. another still-unmigrated character wrote it)
        storageData['taskCapCoinThreshold'] = 160000;
        storageData.taskCapProtection = false;
        storageData.taskCapCowbellThreshold = 16;

        const reloaded = makeFeature();
        await reloaded.initialize();

        expect(reloaded.coinThreshold).toBe(80000); // unaffected by the later legacy-key change
        expect(reloaded.capProtectionEnabled).toBe(true);
        expect(reloaded.cowbellThreshold).toBe(2);
    });

    test('a character with no legacy global value and no scoped value falls back to hardcoded defaults', async () => {
        dataManager.getCurrentCharacterId.mockReturnValue('333333');

        const feature = makeFeature();
        await feature.initialize();

        expect(feature.capProtectionEnabled).toBe(false);
        expect(feature.coinThreshold).toBe(320000);
        expect(feature.cowbellThreshold).toBe(32);
    });
});

describe('TaskRerollProtection — per-card visual state', () => {
    test('a protected HRID with no other signal gets the green outline', async () => {
        const feature = makeFeature();
        feature.protectedHrids = new Set(['/actions/combat/gloom_moth']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('76, 175, 80');
    });

    test('a protected HRID that is also flagged elsewhere (e.g. auto-reroll) shows red, not green', async () => {
        const feature = makeFeature();
        feature.protectedHrids = new Set(['/actions/combat/gloom_moth']);
        const card = makeCard();
        card.dataset.mwiAutoReroll = '1';
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.dataset.mwiProtected).toBe('1');
    });

    test('a protected task with no reroll-worthy signal still blocks the reroll click for 3s', async () => {
        const feature = makeFeature();
        feature.protectedHrids = new Set(['/actions/combat/gloom_moth']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });
        feature._processTaskCard(card);

        expect(payClick(card)).toBe(true);
        expect(card.dataset.mwiRerollLocked).toBe('1');
        vi.advanceTimersByTime(2999);
        expect(payClick(card)).toBe(true);
        vi.advanceTimersByTime(1);
        expect(payClick(card)).toBe(false);
        expect(payClick(card)).toBe(true);
        feature.disable();
        expect(payClick(card)).toBe(false);
    });

    test('a reroll-worthy protected task (shown red) no longer blocks the reroll click', async () => {
        const feature = makeFeature();
        feature.protectedHrids = new Set(['/actions/combat/gloom_moth']);
        const card = makeCard();
        card.dataset.mwiAutoReroll = '1';
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });
        feature._processTaskCard(card);

        expect(payClick(card)).toBe(false);
        expect(card.dataset.mwiRerollLocked).not.toBe('1');
    });

    test('stale red flags cannot authorize a reroll after React replaces the quest', async () => {
        const feature = makeFeature();
        feature.protectedHrids = new Set(['new']);
        const card = makeCard();
        card.dataset.mwiAutoReroll = '1';
        card.dataset.mwiTokenFlag = '1';
        setAutoRerollRule(card, { _isQuestFlagged: (quest) => quest.actionHrid === 'old' });
        setTokenRule(card, { qualifiesNow: () => false });
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: 'new' });
        feature._processTaskCard(card);
        expect(payClick(card)).toBe(true);
    });

    test('a reroll-worthy task still blocks on the cost cap — only the protected-list block is bypassed', async () => {
        const feature = makeFeature();
        feature.capProtectionEnabled = true;
        feature.coinThreshold = 10000;
        const card = makeCard();
        card.dataset.mwiTokenFlag = '1';
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/unrelated' });
        feature._processTaskCard(card);

        expect(payClick(card)).toBe(true);
        expect(card.dataset.mwiRerollLocked).toBe('1');
    });
});

describe('TaskRerollProtection — skill-level "select all <Skill>" protection', () => {
    beforeEach(() => {
        dataManager.getInitClientData = vi.fn(() => ({
            actionDetailMap: {
                '/actions/brewing/brew_beer': { type: '/action_types/brewing' },
                '/actions/alchemy/transmute': { type: '/action_types/alchemy' },
            },
        }));
    });

    test('a task whose action skill type is in the protected set is protected without an explicit HRID', async () => {
        const feature = makeFeature();
        feature.protectedSkillTypes = new Set(['/action_types/brewing']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/brewing/brew_beer' });

        feature._processTaskCard(card);

        expect(card.dataset.mwiProtected).toBe('1');
    });

    test('a task in a different skill type than the protected one is not protected', async () => {
        const feature = makeFeature();
        feature.protectedSkillTypes = new Set(['/action_types/brewing']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/alchemy/transmute' });

        feature._processTaskCard(card);

        expect(card.dataset.mwiProtected).toBe('');
    });

    test('toggleSkillType saves the updated set under a character-scoped key and returns the new state', async () => {
        const feature = makeFeature();

        const result = await feature.toggleSkillType('/action_types/brewing');

        expect(result).toBe(true);
        expect(storageData['taskProtectedSkillTypes_111111']).toEqual(['/action_types/brewing']);

        const result2 = await feature.toggleSkillType('/action_types/brewing');
        expect(result2).toBe(false);
        expect(storageData['taskProtectedSkillTypes_111111']).toEqual([]);
    });

    test('a click on a skill-protected task (no explicit HRID) is blocked the same as an explicit HRID match', async () => {
        const feature = makeFeature();
        feature.protectedSkillTypes = new Set(['/action_types/brewing']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/brewing/brew_beer' });
        feature._processTaskCard(card);

        expect(payClick(card)).toBe(true);
        expect(card.dataset.mwiRerollLocked).toBe('1');
    });
});

test('closing or disabling the protection popup removes its backdrop and pending search', () => {
    const feature = makeFeature();
    feature.openConfigPopup();
    const input = document.querySelector('#mwi-task-protection-popup input');
    vi.advanceTimersByTime(1);
    input.dispatchEvent(new Event('input'));
    expect(vi.getTimerCount()).toBe(1);
    document.querySelector('#mwi-task-protection-close').click();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.body.children).toHaveLength(0);
    feature.openConfigPopup();
    feature.disable();
    expect(document.body.children).toHaveLength(0);
});
