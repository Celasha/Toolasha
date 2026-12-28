/**
 * Tests for TaskAutoReroll — manual per-HRID reroll-reminder classification.
 */

/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach } from 'vitest';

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
        getJSON: vi.fn(async (key, _area, defaultValue) => storageData[key] ?? defaultValue),
        setJSON: vi.fn(async (key, value) => {
            storageData[key] = value;
        }),
    },
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

function makeCard() {
    const card = document.createElement('div');
    card.className = 'RandomTask_randomTask';
    document.body.appendChild(card);
    return card;
}

describe('TaskAutoReroll — per-card classification', () => {
    let feature;

    beforeEach(async () => {
        vi.resetModules();
        Object.keys(storageData).forEach((k) => delete storageData[k]);
        document.body.innerHTML = '';

        const { TaskAutoReroll } = await import('./task-auto-reroll.js');
        feature = new TaskAutoReroll();
        feature.autoRerollHrids = new Set(['/actions/combat/gloom_moth']);
    });

    test('a listed HRID gets the red outline and "Reroll!" badge', () => {
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-autoreroll-badge')?.textContent).toBe('Reroll!');
    });

    test('an unlisted HRID gets neither the outline nor the badge', () => {
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/other' });

        feature._processTaskCard(card);

        expect(card.style.outline).toBe('');
        expect(card.querySelector('.mwi-autoreroll-badge')).toBeNull();
    });

    test('a listed HRID still shows the red border even when the card is manually protected', () => {
        const card = makeCard();
        card.dataset.mwiProtected = '1';
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-autoreroll-badge')?.textContent).toBe('Reroll!');
    });

    test('toggling a flagged card off removes the existing outline and badge', async () => {
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/gloom_moth' });
        feature._processTaskCard(card);
        expect(card.querySelector('.mwi-autoreroll-badge')).not.toBeNull();

        await feature.toggleHrid('/actions/combat/gloom_moth');

        expect(card.style.outline).toBe('');
        expect(card.querySelector('.mwi-autoreroll-badge')).toBeNull();
    });

    test('toggleHrid saves the updated list under a character-scoped key', async () => {
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/combat/new_target' });

        await feature.toggleHrid('/actions/combat/new_target');

        expect(storageData['taskAutoRerollHrids_111111']).toContain('/actions/combat/new_target');
        expect(card.querySelector('.mwi-autoreroll-badge')).not.toBeNull();
    });
});

describe('TaskAutoReroll — skill-level "select all <Skill>" flagging', () => {
    let feature;

    beforeEach(async () => {
        vi.resetModules();
        Object.keys(storageData).forEach((k) => delete storageData[k]);
        document.body.innerHTML = '';

        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getInitClientData = vi.fn(() => ({
            actionDetailMap: {
                '/actions/brewing/brew_beer': { type: '/action_types/brewing' },
                '/actions/alchemy/transmute': { type: '/action_types/alchemy' },
            },
        }));

        const { TaskAutoReroll } = await import('./task-auto-reroll.js');
        feature = new TaskAutoReroll();
    });

    test('a task whose action skill type is in the flagged set gets the red border without an explicit HRID', () => {
        feature.autoRerollSkillTypes = new Set(['/action_types/brewing']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/brewing/brew_beer' });

        feature._processTaskCard(card);

        expect(card.dataset.mwiAutoReroll).toBe('1');
        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-autoreroll-badge')?.textContent).toBe('Reroll!');
    });

    test('a task in a different skill type than the flagged one is not flagged', () => {
        feature.autoRerollSkillTypes = new Set(['/action_types/brewing']);
        const card = makeCard();
        vi.spyOn(feature, '_getQuestFromCard').mockReturnValue({ actionHrid: '/actions/alchemy/transmute' });

        feature._processTaskCard(card);

        expect(card.dataset.mwiAutoReroll).toBe('');
    });

    test('toggleSkillType saves the updated set under a character-scoped key and returns the new state', async () => {
        const result = await feature.toggleSkillType('/action_types/brewing');

        expect(result).toBe(true);
        expect(storageData['taskAutoRerollSkillTypes_111111']).toEqual(['/action_types/brewing']);

        const result2 = await feature.toggleSkillType('/action_types/brewing');
        expect(result2).toBe(false);
        expect(storageData['taskAutoRerollSkillTypes_111111']).toEqual([]);
    });
});
