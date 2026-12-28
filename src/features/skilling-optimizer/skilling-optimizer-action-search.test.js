/* @vitest-environment jsdom */
/**
 * Tests for the Skilling Optimizer/Simulator action-picker search filter: typing into the
 * search box filters visible action rows by name without changing what's actually selected.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { t } from '../../core/i18n.js';

const mocks = vi.hoisted(() => ({
    actions: [],
}));

vi.mock('../../core/loadout-state.js', () => ({
    default: {
        findSnapshotSelectionForActionType: vi.fn(() => ({ status: 'none', snapshot: null })),
        getUsableSnapshotByName: vi.fn(() => null),
        getAllSnapshots: vi.fn(() => []),
        resolveSnapshot: vi.fn(() => null),
    },
}));

vi.mock('../../utils/dom-observer-helpers.js', () => ({ createMutationWatcher: vi.fn(() => vi.fn()) }));

vi.mock('./skilling-optimizer-engine.js', () => ({
    calculateSkillPerformance: vi.fn(),
    getSkillActionsForDisplay: vi.fn(() => mocks.actions),
    getItemsForSlot: vi.fn(() => []),
    getSkillDrinkItems: vi.fn(() => []),
    getPlayerSkillLevel: vi.fn(() => 1),
    optimizeSkill: vi.fn(),
    findOptimalTeas: vi.fn(),
    SKILL_NAMES: [],
    SKILLING_LOCATIONS: {},
    SLOT_DISPLAY_NAMES: {},
    SKILL_TOOL_LOCATION: {},
}));

const { SkillingSimulatorUI } = await import('./skilling-optimizer-ui.js');

function makeAnchor() {
    const parent = document.createElement('div');
    const anchorBtn = document.createElement('button');
    parent.appendChild(anchorBtn);
    document.body.appendChild(parent);
    return anchorBtn;
}

function action(name, hrid, overrides = {}) {
    return { name, hrid, available: true, requiredLevel: 1, ...overrides };
}

describe('action picker search filter', () => {
    beforeEach(() => {
        mocks.actions = [action('Redwood Tree', '/actions/redwood'), action('Oak Tree', '/actions/oak')];
    });

    let ui;
    afterEach(() => {
        ui._closePicker();
        document.body.replaceChildren();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });
    function openPicker(selected = null) {
        ui = new SkillingSimulatorUI();
        ui.selectedActionHrids = selected;
        ui.currentSkill = 'Woodcutting';
        ui.currentLevel = 50;
        const anchorBtn = makeAnchor();
        ui._openActionPicker(anchorBtn, () => 'label');
        return ui._picker;
    }

    test('renders a search input above the action rows', () => {
        const popup = openPicker();
        const input = popup.querySelector('input[type="text"]');
        const firstAction = popup.querySelectorAll('label')[1];
        expect(input.compareDocumentPosition(firstAction) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test('typing filters rows by case-insensitive name match', () => {
        const popup = openPicker();
        const search = popup.querySelector('input[type="text"]');

        search.value = 'red';
        search.dispatchEvent(new Event('input'));

        const rows = [...popup.querySelectorAll('label')];
        const redwoodRow = rows.find((r) => r.textContent.includes('Redwood Tree'));
        const oakRow = rows.find((r) => r.textContent.includes('Oak Tree'));

        expect(redwoodRow.style.display).not.toBe('none');
        expect(oakRow.style.display).toBe('none');

        expect(redwoodRow.style.getPropertyPriority('display')).toBe('important');
        expect(oakRow.style.getPropertyPriority('display')).toBe('important');
    });

    test('clearing the search shows every row again', () => {
        const popup = openPicker();
        const search = popup.querySelector('input[type="text"]');

        search.value = 'red';
        search.dispatchEvent(new Event('input'));
        search.value = '';
        search.dispatchEvent(new Event('input'));

        const rows = [...popup.querySelectorAll('label')];
        const oakRow = rows.find((r) => r.textContent.includes('Oak Tree'));
        expect(oakRow.style.display).not.toBe('none');
    });

    test('the All row is never hidden by the search filter', () => {
        const popup = openPicker();
        const search = popup.querySelector('input[type="text"]');

        search.value = 'nonexistent action name';
        search.dispatchEvent(new Event('input'));

        const rows = [...popup.querySelectorAll('label')];
        const allRow = rows.find((r) => r.textContent.trim() === t('skillingOptimizer.allActionsOption'));
        expect(allRow.style.display).not.toBe('none');
    });

    test('filtering does not change actual selection state', () => {
        const popup = openPicker(new Set(['/actions/oak']));
        const search = popup.querySelector('input[type="text"]');

        search.value = 'red';
        search.dispatchEvent(new Event('input'));

        expect(ui.selectedActionHrids).toEqual(new Set(['/actions/oak']));
    });
    test('All restores ordinary actions while a locked action remains explicitly selectable', () => {
        mocks.actions[1].available = false;
        const popup = openPicker();
        const [all, ordinary, locked] = popup.querySelectorAll('input[type=checkbox]');
        all.click();
        expect(ui.selectedActionHrids).toEqual(new Set());
        expect(ordinary.checked).toBe(false);
        all.click();
        expect(ui.selectedActionHrids).toBeNull();
        expect(ordinary.checked).toBe(true);
        expect(locked.checked).toBe(false);
        ui._openActionPicker(makeAnchor(), () => 'label');
        const reopened = ui._picker.querySelectorAll('input[type=checkbox]')[2];
        expect(reopened.checked).toBe(false);
        reopened.click();
        expect(ui.selectedActionHrids).toEqual(new Set(['/actions/redwood', '/actions/oak']));
    });
    test('closing before delayed capture cancels outside click registration', () => {
        vi.useFakeTimers();
        const add = vi.spyOn(document, 'addEventListener');
        openPicker();
        ui._closePicker();
        vi.advanceTimersByTime(101);
        expect(add).not.toHaveBeenCalledWith('click', expect.any(Function), true);
    });
});
