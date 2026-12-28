// @vitest-environment jsdom

/**
 * Tests for panel-observer.js's live-buff invalidation wiring (TLA-028).
 *
 * panel-observer.js owns the persistently-mounted Enhancement calculator's refresh lifecycle.
 * Before this fix it only refreshed on items_updated/consumables_updated, so an achievement
 * tier/community buff/house room/etc. change while the panel stayed open left success%, speed%,
 * rare-find% and XP/hr stale. It must now also refresh on the common buffs_updated event.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ dataHandlers: new Map(), registrations: [] }));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn((event, handler) => mocks.dataHandlers.set(event, handler)),
        off: vi.fn((event, handler) => {
            if (mocks.dataHandlers.get(event) === handler) mocks.dataHandlers.delete(event);
        }),
        getInitClientData: vi.fn(() => ({ itemDetailMap: {} })),
    },
}));

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        getSettingValue: vi.fn((_key, defaultValue) => defaultValue),
    },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn((_name, classNames, callback) => {
            mocks.registrations.push({ classNames, callback });
            return vi.fn();
        }),
    },
}));

vi.mock('./enhancement-display.js', () => ({
    displayEnhancementStats: vi.fn(),
    getProtectionItemFromUI: vi.fn(),
}));

vi.mock('./inline-xp-rate.js', () => ({ removeInlineXpRate: vi.fn() }));

vi.mock('./profit-display.js', () => ({
    displayGatheringProfit: vi.fn(),
    displayProductionProfit: vi.fn(),
}));

vi.mock('../../utils/dom.js', () => ({ getOriginalText: vi.fn() }));
vi.mock('../../utils/dom-observer-helpers.js', () => ({ createMutationWatcher: vi.fn(() => vi.fn()) }));
vi.mock('./action-filter.js', () => ({ default: { initialize: vi.fn(), cleanup: vi.fn() } }));
vi.mock('../../utils/game-lookups.js', () => ({
    getActionHridFromName: vi.fn(),
    getItemHridFromName: vi.fn(),
    getItemHridFromIconHref: vi.fn(),
}));
vi.mock('../../utils/enhancement-config.js', () => ({ getEnhancingParams: vi.fn() }));
vi.mock('../enhancement/tooltip-enhancement.js', () => ({ calculateEnhancementPath: vi.fn() }));

import dataManager from '../../core/data-manager.js';
import { displayEnhancementStats } from './enhancement-display.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import { getItemHridFromName } from '../../utils/game-lookups.js';
import { initActionPanelObserver, disablePanelObserver } from './panel-observer.js';

describe('panel-observer enhancement refresh subscribes to the common buffs_updated event (TLA-028)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        vi.useFakeTimers();
        vi.useFakeTimers();
        vi.clearAllMocks();
        mocks.dataHandlers.clear();
    });

    afterEach(() => {
        disablePanelObserver();
        vi.useRealTimers();
    });

    test('initActionPanelObserver registers a buffs_updated listener alongside items_updated/consumables_updated', () => {
        initActionPanelObserver();

        const subscribedEvents = dataManager.on.mock.calls.map(([event]) => event);
        expect(subscribedEvents).toContain('buffs_updated');
        expect(subscribedEvents).toContain('items_updated');
        expect(subscribedEvents).toContain('consumables_updated');
    });

    test('disablePanelObserver unregisters the buffs_updated listener', () => {
        initActionPanelObserver();

        disablePanelObserver();

        expect(dataManager.off).toHaveBeenCalledWith('buffs_updated', expect.any(Function));
        expect(mocks.dataHandlers.has('buffs_updated')).toBe(false);
    });

    test('coalesces item and buff refreshes and cancels a pending refresh on disable', () => {
        initActionPanelObserver();
        const panel = buildEnhancingPanel();
        panel.className = 'SkillActionDetail_enhancingComponent__17bOx';
        panel.dataset.mwiItemHrid = '/items/gator_vest';
        document.body.append(panel);
        mocks.dataHandlers.get('items_updated')();
        mocks.dataHandlers.get('buffs_updated')();
        vi.advanceTimersByTime(450);
        expect(displayEnhancementStats).toHaveBeenCalledExactlyOnceWith(panel, '/items/gator_vest');
        mocks.dataHandlers.get('buffs_updated')();
        disablePanelObserver();
        vi.runAllTimers();
        expect(displayEnhancementStats).toHaveBeenCalledOnce();
        dataManager.on.mockClear();
        initActionPanelObserver();
        expect(dataManager.on.mock.calls.filter(([event]) => event === 'buffs_updated')).toHaveLength(1);
    });
});

function buildEnhancingPanel() {
    const panel = document.createElement('div');
    const output = document.createElement('div');
    output.className = 'SkillActionDetail_enhancingOutput__VPHbY';
    output.appendChild(document.createElement('img'));
    const nameEl = document.createElement('div');
    nameEl.className = 'Item_name__2C42x';
    nameEl.textContent = 'Gator Vest';
    output.appendChild(nameEl);
    panel.appendChild(output);
    return panel;
}

function getEnhancingPanelCallback() {
    return mocks.registrations.find((r) => r.classNames === 'SkillActionDetail_enhancingComponent__17bOx').callback;
}

describe('setupProtectionSlotObserver only marks itself done once actually attached (protection-level autofill race fix)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        vi.clearAllMocks();
        mocks.dataHandlers.clear();
        mocks.registrations = [];
        dataManager.getInitClientData.mockReturnValue({
            itemDetailMap: { '/items/gator_vest': { itemLevel: 1 } },
        });
        getItemHridFromName.mockReturnValue('/items/gator_vest');
        initActionPanelObserver();
    });

    afterEach(() => {
        disablePanelObserver();
        vi.useRealTimers();
    });

    test('retries tab binding if the buttons mount after the panel', () => {
        const panel = buildEnhancingPanel();
        const mount = getEnhancingPanelCallback();
        mount(panel);
        expect(panel.dataset.mwiTabListenersAdded).toBeUndefined();
        panel.insertAdjacentHTML(
            'beforeend',
            '<button role="tab">Enhance</button><button role="tab">Current Action</button>'
        );
        mount(panel);
        expect(panel.dataset.mwiTabListenersAdded).toBe('true');
    });

    test('does not mark itself done when the protection-item slot has not rendered yet', () => {
        const panel = buildEnhancingPanel();
        const onEnhancingPanel = getEnhancingPanelCallback();

        onEnhancingPanel(panel);

        expect(panel.dataset.mwiProtectObserverAdded).toBeUndefined();
    });

    test('attaches the observer on a later pass once the protection-item slot exists, instead of being permanently skipped', () => {
        const panel = buildEnhancingPanel();
        const onEnhancingPanel = getEnhancingPanelCallback();

        onEnhancingPanel(panel); // first pass: protection-item slot not rendered yet

        const protectionContainer = document.createElement('div');
        protectionContainer.className = 'protectionItemInputContainer__abc123';
        panel.appendChild(protectionContainer);

        onEnhancingPanel(panel); // second pass: slot now exists

        expect(panel.dataset.mwiProtectObserverAdded).toBe('true');
        const watcherCallsOnProtectionSlot = createMutationWatcher.mock.calls.filter(
            ([target]) => target === protectionContainer
        );
        expect(watcherCallsOnProtectionSlot).toHaveLength(1);
    });
});
