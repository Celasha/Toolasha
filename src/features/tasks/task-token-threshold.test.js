/**
 * Tests for TaskTokenThreshold — automatic reroll-reminder classification by Task Token reward.
 */

/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const storageData = {};

const mockParseTaskData = vi.fn();
const mocks = vi.hoisted(() => ({ itemSpriteUrl: 'https://example.com/items_sprite.abc123.svg' }));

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
    },
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('./task-profit-display.js', () => ({
    default: { parseTaskData: mockParseTaskData },
}));

vi.mock('../../utils/asset-manifest.js', () => ({
    default: { fetchManifest: vi.fn(async () => ({ items: mocks.itemSpriteUrl })) },
}));

function makeCard() {
    const card = document.createElement('div');
    card.className = 'RandomTask_randomTask';
    document.body.appendChild(card);
    return card;
}

describe('TaskTokenThreshold — storage is character-scoped', () => {
    beforeEach(() => {
        vi.resetModules();
        Object.keys(storageData).forEach((k) => delete storageData[k]);
        mockParseTaskData.mockReset();
    });

    test('saves and reloads both threshold and direction separately for each character', async () => {
        const dataManager = (await import('../../core/data-manager.js')).default;
        const { TaskTokenThreshold } = await import('./task-token-threshold.js');
        dataManager.getCurrentCharacterId.mockReturnValue('111111');
        const feature = new TaskTokenThreshold();
        await feature.setThreshold(8, 'above');
        expect(storageData.taskTokenThreshold_value_111111).toBe(8);
        expect(storageData.taskTokenThreshold_direction_111111).toBe('above');

        dataManager.getCurrentCharacterId.mockReturnValue('222222');
        const other = new TaskTokenThreshold();
        await other.initialize();
        expect(other.threshold).toBeNull();
        expect(other.direction).toBe('below');
        other.disable();

        dataManager.getCurrentCharacterId.mockReturnValue('111111');
        const reloaded = new TaskTokenThreshold();
        await reloaded.initialize();
        expect(reloaded.threshold).toBe(8);
        expect(reloaded.direction).toBe('above');
        reloaded.disable();
    });
});

describe('TaskTokenThreshold — per-card classification', () => {
    let feature;

    beforeEach(async () => {
        vi.resetModules();
        Object.keys(storageData).forEach((k) => delete storageData[k]);
        mockParseTaskData.mockReset();
        document.body.innerHTML = '';

        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getCurrentCharacterId.mockReturnValue('111111');

        const { TaskTokenThreshold } = await import('./task-token-threshold.js');
        feature = new TaskTokenThreshold();
        feature.threshold = 8;
    });

    test('a card below the threshold gets the red outline and "Low tokens!" badge', () => {
        mockParseTaskData.mockReturnValue({ taskTokenReward: 5 });
        const card = makeCard();

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-token-badge')?.textContent).toBe('Low tokens!');
    });

    test.each([8, 9])('below rule ignores reward %i at or above the threshold', (taskTokenReward) => {
        mockParseTaskData.mockReturnValue({ taskTokenReward });
        const card = makeCard();

        feature._processTaskCard(card);

        expect(card.style.outline).toBe('');
        expect(card.querySelector('.mwi-token-badge')).toBeNull();
    });

    test('a previously-flagged card that no longer qualifies has its outline and badge cleared', () => {
        mockParseTaskData.mockReturnValue({ taskTokenReward: 5 });
        const card = makeCard();
        feature._processTaskCard(card);
        expect(card.querySelector('.mwi-token-badge')).not.toBeNull();

        mockParseTaskData.mockReturnValue({ taskTokenReward: 20 });
        feature._processTaskCard(card);

        expect(card.style.outline).toBe('');
        expect(card.querySelector('.mwi-token-badge')).toBeNull();
    });

    test('a task that is manually protected is still flagged when it qualifies (reroll signal overrides protection)', () => {
        mockParseTaskData.mockReturnValue({ taskTokenReward: 5 });
        const card = makeCard();
        card.dataset.mwiProtected = '1';

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-token-badge')?.textContent).toBe('Low tokens!');
    });

    test('a card with an active manual auto-reroll signal shows the "Reroll!" badge instead of the token badge', () => {
        mockParseTaskData.mockReturnValue({ taskTokenReward: 5 });
        const card = makeCard();
        card.dataset.mwiAutoReroll = '1';

        feature._processTaskCard(card);

        expect(card.querySelector('.mwi-token-badge')).toBeNull();
        expect(card.querySelector('.mwi-autoreroll-badge')?.textContent).toBe('Reroll!');
        expect(card.style.outline).toContain('239, 68, 68');
    });

    test('parseTaskData returning null is a no-op, not a crash', () => {
        mockParseTaskData.mockReturnValue(null);
        const card = makeCard();

        expect(() => feature._processTaskCard(card)).not.toThrow();
        expect(card.querySelector('.mwi-token-badge')).toBeNull();
    });

    test('no threshold configured yet means no card is ever flagged', () => {
        feature.threshold = null;
        mockParseTaskData.mockReturnValue({ taskTokenReward: 0 });
        const card = makeCard();

        feature._processTaskCard(card);

        expect(mockParseTaskData).not.toHaveBeenCalled();
        expect(card.querySelector('.mwi-token-badge')).toBeNull();
    });

    test('"above" direction flags a card whose reward exceeds the cutoff with "High tokens!"', () => {
        feature.direction = 'above';
        mockParseTaskData.mockReturnValue({ taskTokenReward: 20 });
        const card = makeCard();

        feature._processTaskCard(card);

        expect(card.style.outline).toContain('239, 68, 68');
        expect(card.querySelector('.mwi-token-badge')?.textContent).toBe('High tokens!');
    });

    test.each([5, 8])('above rule ignores reward %i at or below the threshold', (taskTokenReward) => {
        feature.direction = 'above';
        mockParseTaskData.mockReturnValue({ taskTokenReward });
        const card = makeCard();

        feature._processTaskCard(card);

        expect(card.style.outline).toBe('');
        expect(card.querySelector('.mwi-token-badge')).toBeNull();
    });

    test('switching direction updates the badge text on an already-flagged card', async () => {
        mockParseTaskData.mockReturnValue({ taskTokenReward: 5 });
        const card = makeCard();
        feature._processTaskCard(card);
        expect(card.querySelector('.mwi-token-badge')?.textContent).toBe('Low tokens!');

        mockParseTaskData.mockReturnValue({ taskTokenReward: 20 });
        await feature.setThreshold(8, 'above');

        expect(card.querySelector('.mwi-token-badge')?.textContent).toBe('High tokens!');
    });
});

describe('TaskTokenThreshold — config button icon', () => {
    let feature;
    let mount;
    beforeEach(async () => {
        vi.resetModules();
        Object.keys(storageData).forEach((k) => delete storageData[k]);
        document.body.innerHTML = '';
        const domObserver = (await import('../../core/dom-observer.js')).default;
        domObserver.onClass.mockClear();
        const { TaskTokenThreshold } = await import('./task-token-threshold.js');
        feature = new TaskTokenThreshold();
        mount = async () => {
            await feature.initialize();
            const registrations = domObserver.onClass.mock.calls.filter(
                ([name]) => name === 'TaskTokenThreshold-Panel'
            );
            expect(registrations).toHaveLength(1);
            expect(registrations[0][1]).toBe('TasksPanel_taskSlotCount');
            return registrations[0][2];
        };
    });
    afterEach(() => feature.disable());

    function makePanel() {
        const parent = document.createElement('div');
        const panel = document.createElement('div');
        panel.className = 'TasksPanel_taskSlotCount';
        parent.appendChild(panel);
        document.body.appendChild(parent);
        return panel;
    }

    test('renders the real Task Token sprite icon once the asset manifest resolves, not the emoji glyph', async () => {
        const showPanel = await mount();
        const panel = makePanel();
        showPanel(panel);

        const btn = panel.parentElement.querySelector('.mwi-task-token-threshold-btn');
        const use = btn.querySelector('svg use');
        expect(use.getAttribute('href')).toBe(`${mocks.itemSpriteUrl}#task_token`);
        expect(btn.textContent).toBe('');
    });

    test('falls back to the emoji glyph if the asset manifest has no items sprite URL', async () => {
        const assetManifest = (await import('../../utils/asset-manifest.js')).default;
        assetManifest.fetchManifest.mockResolvedValueOnce({});

        const showPanel = await mount();
        const panel = makePanel();
        showPanel(panel);

        const btn = panel.parentElement.querySelector('.mwi-task-token-threshold-btn');
        expect(btn.querySelector('svg')).toBeNull();
        expect(btn.textContent).toBe('\u{1FA99}');
    });

    test('does not inject a second button if one already exists', async () => {
        const showPanel = await mount();
        const panel = makePanel();
        showPanel(panel);
        showPanel(panel);

        expect(panel.parentElement.querySelectorAll('.mwi-task-token-threshold-btn')).toHaveLength(1);
    });
});
