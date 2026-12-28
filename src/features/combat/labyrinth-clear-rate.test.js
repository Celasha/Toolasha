/**
 * Tests for LabyrinthClearRate's Apply Skip feature.
 *
 * Apply opens Edit and fills in the recommendation. The player clicks the native
 * Save button next to the controls to submit one change at a time.
 *
 * The critical regression this guards against: the existing setting_updated handler wipes all
 * computed recommendations on ANY settings change (deliberately, since e.g. crate changes can
 * invalidate cached calculations). Our own Apply Skip save also fires setting_updated, so
 * without a fix, clicking Apply Skip once would immediately wipe every other room's
 * recommendation, breaking the repeat-click flow after the very first click.
 */

/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
        getSettingValue: vi.fn((_key, defaultValue) => defaultValue),
        setSettingValue: vi.fn(),
    },
}));

vi.mock('../../core/storage.js', () => ({
    default: { getJSON: vi.fn(async () => ({})), setJSON: vi.fn(async () => {}) },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        characterData: { characterSetting: {} },
        getSkills: vi.fn(() => []),
        getInitClientData: vi.fn(() => ({})),
    },
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('../combat-sim/combat-sim-adapter.js', () => ({
    buildPlayerDTO: vi.fn(),
    buildGameDataPayload: vi.fn(),
    applyLoadoutSnapshotToDTO: vi.fn(),
}));

vi.mock('../combat-sim/combat-sim-runner.js', async () => {
    const actual = await vi.importActual('../combat-sim/combat-sim-runner.js');
    return {
        runLabyrinthAttempts: vi.fn(),
        mergeLabyrinthResults: actual.mergeLabyrinthResults,
        getAttemptWorkerCount: vi.fn(() => 4),
    };
});

vi.mock('../../core/loadout-state.js', () => ({
    default: {
        getUsableSnapshotById: vi.fn(() => null),
        onUpdate: vi.fn(),
        offUpdate: vi.fn(),
    },
}));

const {
    LabyrinthClearRate,
    isClearRateDecisive,
    isClearRatePrecise,
    isClearTimeDecisive,
    parseClearTime,
    formatClearTimeInput,
} = await import('./labyrinth-clear-rate.js');
const dataManager = (await import('../../core/data-manager.js')).default;
const loadoutState = (await import('../../core/loadout-state.js')).default;
const webSocketHook = (await import('../../core/websocket.js')).default;
const config = (await import('../../core/config.js')).default;
const storage = (await import('../../core/storage.js')).default;
const domObserver = (await import('../../core/dom-observer.js')).default;
const combatAdapter = await import('../combat-sim/combat-sim-adapter.js');
const simRunner = await import('../combat-sim/combat-sim-runner.js');

let savedCalls = [];

/**
 * Build a room row matching the real game's Automation tab markup (confirmed against a live
 * DOM snapshot): a skipThreshold cell showing "<span>value</span><button>Edit</button>" in view
 * mode, swapping to "-/+ buttons, a number input, <button>Save</button>" in edit mode. The fake
 * Save handler records the submitted value and reverts to view mode, mirroring the real
 * component's synchronous editingThresholdKey reset.
 */
function buildRoomRow({ roomHrid, isSkill, settingKey, currentValue }) {
    dataManager.characterData.characterSetting[settingKey] = currentValue;

    const tr = document.createElement('tr');

    const labelTd = document.createElement('td');
    const spriteFile = isSkill ? 'skills_sprite' : 'monsters_sprite';
    const slug = roomHrid.split('/').pop();
    labelTd.innerHTML = `
        <div class="LabyrinthPanel_roomLabel__Sju5O">
            <svg><use href="/static/media/${spriteFile}.abc123.svg#${slug}"></use></svg>
            <span>Room</span>
        </div>
    `;

    const loadoutTd = document.createElement('td');
    const thresholdTd = document.createElement('td');
    const cell = document.createElement('div');
    cell.className = 'LabyrinthPanel_skipThreshold__1qXz5';
    thresholdTd.appendChild(cell);

    function renderViewMode() {
        cell.innerHTML = `<span>≥ ${dataManager.characterData.characterSetting[settingKey]}</span>`;
        const editButton = document.createElement('button');
        editButton.textContent = 'Edit';
        editButton.addEventListener('click', renderEditMode);
        cell.appendChild(editButton);
    }

    function renderEditMode() {
        cell.innerHTML = '';
        const minus = document.createElement('button');
        minus.textContent = '−';
        const plus = document.createElement('button');
        plus.textContent = '+';
        cell.appendChild(minus);
        cell.appendChild(plus);

        const input = document.createElement('input');
        input.type = 'number';
        input.value = String(dataManager.characterData.characterSetting[settingKey]);
        let typedValue = input.value;
        input.addEventListener('input', () => {
            typedValue = input.value;
        });
        cell.appendChild(input);

        const saveButton = document.createElement('button');
        saveButton.textContent = 'Save';
        saveButton.addEventListener('click', () => {
            const value = Number(typedValue);
            savedCalls.push({ roomHrid, settingKey, value });
            dataManager.characterData.characterSetting[settingKey] = value;
            renderViewMode();
        });
        cell.appendChild(saveButton);
    }

    renderViewMode();

    tr.appendChild(labelTd);
    tr.appendChild(loadoutTd);
    tr.appendChild(thresholdTd);
    return { tr, cell };
}

function buildAutomationTable(rooms) {
    const table = document.createElement('table');
    table.className = 'LabyrinthPanel_automationTable__abc';
    const tbody = document.createElement('tbody');
    table.appendChild(tbody);

    const cells = rooms.map((room) => {
        const { tr, cell } = buildRoomRow(room);
        tbody.appendChild(tr);
        return cell;
    });

    document.body.appendChild(table);
    return cells;
}

/**
 * Call applyNextRecommendedSkip() (auto-fills the value but never auto-clicks Save - a genuine
 * click is required, per TLA-062), then simulate that click on the given cell's resulting Save
 * button beside the controls.
 */
function applySkipAndClickSave(feature, cell) {
    const previousSaves = savedCalls.length;
    feature.applyNextRecommendedSkip();
    const saveButton = Array.from(cell.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save');
    expect(savedCalls).toHaveLength(previousSaves);
    expect(saveButton).toBeDefined();
    saveButton.click();
}

beforeEach(() => {
    vi.clearAllMocks();
    savedCalls = [];
    document.body.innerHTML = '';
    dataManager.characterData = { characterSetting: {} };
    dataManager.getSkills.mockReset().mockReturnValue([]);
    dataManager.getInitClientData.mockReset().mockReturnValue({});
    loadoutState.getUsableSnapshotById.mockReset().mockReturnValue(null);
    combatAdapter.buildPlayerDTO.mockReset();
    combatAdapter.buildGameDataPayload.mockReset();
    combatAdapter.applyLoadoutSnapshotToDTO.mockReset();
    simRunner.runLabyrinthAttempts.mockReset();
});

describe('loadout-state cache invalidation', () => {
    test('subscribes to effective loadout updates so Highest-mode inventory changes invalidate cached simulations', () => {
        const feature = new LabyrinthClearRate();
        feature.initialize();

        expect(loadoutState.onUpdate).toHaveBeenCalledWith(feature.loadoutsHandler);
        const handler = feature.loadoutsHandler;
        feature.combatCache.set('old', { clearChance: 1 });
        feature.recommendations.set('/monsters/test', { threshold: 10 });

        handler();

        expect(feature.combatCache.size).toBe(0);
        expect(feature.recommendations.size).toBe(0);

        feature.disable();
        expect(loadoutState.offUpdate).toHaveBeenCalledWith(handler);
    });

    test('an in-flight simulation cannot repopulate the cache with a pre-update effective loadout', async () => {
        const feature = new LabyrinthClearRate();
        feature.isInitialized = true;
        feature.buildCombatCacheKey = vi.fn(() => 'combat-key');
        feature.getLabyrinthLoadoutId = vi.fn(() => 123);
        feature.buildLabyrinthPlayerDTO = vi.fn(() => ({ name: 'player' }));
        feature.getCrateHrids = vi.fn(() => []);
        feature.getLabyrinthCombatBuffs = vi.fn(() => []);

        combatAdapter.buildGameDataPayload.mockReturnValue({});
        dataManager.getInitClientData.mockReturnValue({
            combatMonsterDetailMap: {
                '/monsters/test': { name: 'Test' },
            },
        });
        loadoutState.getUsableSnapshotById.mockReturnValue({ name: 'Highest Loadout' });

        let resolveOldSimulation;
        const oldSimulation = new Promise((resolve) => {
            resolveOldSimulation = resolve;
        });
        simRunner.runLabyrinthAttempts.mockReturnValueOnce(oldSimulation).mockResolvedValueOnce({
            labyAttemptCount: 2,
            encounters: 2,
            simulatedTime: 20e9,
        });

        const resultPromise = feature.computeCombatClear('/monsters/test', 100, true, 2);
        // computeCombatClear() now routes through runSimSerialized(), which defers the actual
        // call by one microtask (its own sim queue starts empty/settled, so this is immediate,
        // not a real wait) so it can queue behind any still-running simulation from this feature.
        await Promise.resolve();
        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(1);

        // Model a Core effective-loadout update while the old (+5) worker is still running.
        // The cache was already empty, so this specifically verifies the in-flight race rather
        // than ordinary synchronous invalidation.
        feature.loadoutRevision += 1;
        feature.combatCache.clear();

        resolveOldSimulation({
            labyAttemptCount: 2,
            encounters: 0,
            simulatedTime: 20e9,
        });

        const result = await resultPromise;

        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(2);
        expect(result).toMatchObject({ clearChance: 1, winRate: 1, loadoutName: 'Highest Loadout' });
        expect(feature.combatCache.get('combat-key')).toMatchObject({ clearChance: 1, winRate: 1 });
    });

    test('two concurrent computeCombatClear calls (mirroring runRecommendations vs processSimQueue) queue instead of cancelling each other', async () => {
        // Regression for a reported bug: raising the sim length made worker runs long enough that
        // runRecommendations()'s sequential binary search and processSimQueue()'s DOM-triggered
        // badge fills (two independent async loops both hitting computeCombatClear()) would
        // overlap. combat-sim-runner.js cancels any in-flight run whenever a new one starts, so
        // the second call would kill the first's worker mid-flight ("Error: Cancelled"), silently
        // corrupting the first call's result instead of throwing.
        const feature = new LabyrinthClearRate();
        feature.isInitialized = true;
        feature.getLabyrinthLoadoutId = vi.fn(() => 123);
        feature.buildLabyrinthPlayerDTO = vi.fn(() => ({ name: 'player' }));
        feature.getCrateHrids = vi.fn(() => []);
        feature.getLabyrinthCombatBuffs = vi.fn(() => []);

        combatAdapter.buildGameDataPayload.mockReturnValue({});
        dataManager.getInitClientData.mockReturnValue({ combatMonsterDetailMap: {} });
        loadoutState.getUsableSnapshotById.mockReturnValue({ name: 'Loadout' });

        let resolveFirst;
        const firstSim = new Promise((resolve) => {
            resolveFirst = resolve;
        });
        simRunner.runLabyrinthAttempts.mockReturnValueOnce(firstSim).mockResolvedValueOnce({
            labyAttemptCount: 1,
            encounters: 1,
            simulatedTime: 10e9,
        });

        const firstCallPromise = feature.computeCombatClear('/monsters/a', 50, true, 1);
        await Promise.resolve();
        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(1);

        // A DOM mutation fires injectOverlays() -> processSimQueue() -> computeCombatClear() for
        // a different room while the first call's worker is still running.
        const secondCallPromise = feature.computeCombatClear('/monsters/b', 60, true, 1);
        await Promise.resolve();
        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(1);

        resolveFirst({ labyAttemptCount: 1, encounters: 1, simulatedTime: 10e9 });
        const firstResult = await firstCallPromise;
        const secondResult = await secondCallPromise;

        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(2);
        expect(firstResult.clearChance).toBe(1);
        expect(secondResult.clearChance).toBe(1);
    });

    test('an effective loadout change aborts an in-flight recommendation run instead of publishing a partial result', async () => {
        const feature = new LabyrinthClearRate();
        const cell = document.createElement('div');
        cell.className = 'LabyrinthPanel_skipThreshold__test';
        document.body.appendChild(cell);
        feature.extractRoomHrid = vi.fn(() => '/monsters/test');

        let resolveThreshold;
        const pendingThreshold = new Promise((resolve) => {
            resolveThreshold = resolve;
        });
        feature.findRecommendedThresholdCombat = vi.fn(() => pendingThreshold);

        const run = feature.runRecommendations();
        expect(feature.recommendRunning).toBe(true);

        feature.loadoutRevision += 1;
        feature.recommendations.clear();
        resolveThreshold(42);
        await run;

        expect(feature.recommendations.size).toBe(0);
        expect(feature.recommendRunning).toBe(false);
    });
});

describe('loadout equipment resolution boundary', () => {
    test('fails closed instead of coercing an unresolved loadout enhancement to +0', () => {
        const feature = new LabyrinthClearRate();
        loadoutState.getUsableSnapshotById.mockReturnValueOnce({
            equipment: [
                {
                    itemHrid: '/items/milking_tool',
                    itemLocationHrid: '/item_locations/milking_tool',
                    enhancementLevel: null,
                },
            ],
        });
        dataManager.getInitClientData.mockReturnValueOnce({
            itemDetailMap: {
                '/items/milking_tool': {
                    equipmentDetail: {
                        noncombatStats: { actionSpeed: 0.1 },
                        noncombatEnhancementBonuses: { actionSpeed: 0.01 },
                    },
                },
            },
            enhancementLevelTotalBonusMultiplierTable: {},
        });

        expect(feature.getLoadoutEquipmentBuffs(123, 'milking')).toBeNull();
    });

    test('fails closed when saved equipment metadata is unavailable instead of simulating a partial loadout', () => {
        const feature = new LabyrinthClearRate();
        loadoutState.getUsableSnapshotById.mockReturnValueOnce({
            equipment: [
                {
                    itemHrid: '/items/milking_tool',
                    itemLocationHrid: '/item_locations/milking_tool',
                    enhancementLevel: 7,
                },
            ],
        });
        dataManager.getInitClientData.mockReturnValueOnce({ itemDetailMap: {} });

        expect(feature.getLoadoutEquipmentBuffs(123, 'milking')).toBeNull();
    });

    test('fails closed when game item metadata is not initialized for a non-empty saved loadout', () => {
        const feature = new LabyrinthClearRate();
        loadoutState.getUsableSnapshotById.mockReturnValueOnce({
            equipment: [
                {
                    itemHrid: '/items/milking_tool',
                    itemLocationHrid: '/item_locations/milking_tool',
                    enhancementLevel: 7,
                },
            ],
        });
        dataManager.getInitClientData.mockReturnValueOnce({});

        expect(feature.getLoadoutEquipmentBuffs(123, 'milking')).toBeNull();
    });
});

describe('signed labyrinth skip threshold semantics', () => {
    test('preserves native negative skill and combat skip thresholds instead of coercing them to zero', () => {
        const feature = new LabyrinthClearRate();
        dataManager.characterData.characterSetting = {
            labyrinthSkipMilking: -16,
            labyrinthSkipPyreHunter: -77,
        };

        expect(feature.getSkipThreshold('/skills/milking')).toBe(-16);
        expect(feature.getCombatSkipThreshold('/monsters/pyre_hunter')).toBe(-77);
    });

    test('maps signed skill thresholds to the same effectiveLevel + threshold - 1 room boundary as native MWI', () => {
        const feature = new LabyrinthClearRate();
        dataManager.characterData.characterSetting = { labyrinthSkipMilking: -16 };
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/milking', level: 60 }]);

        expect(feature.getTargetRoomLevel('/skills/milking')).toBe(43);

        dataManager.characterData.characterSetting.labyrinthSkipMilking = 0;
        expect(feature.getTargetRoomLevel('/skills/milking')).toBe(59);
    });

    test('maps signed combat thresholds instead of treating non-positive values as no room', () => {
        const feature = new LabyrinthClearRate();
        dataManager.characterData.characterSetting = { labyrinthSkipPyreHunter: -16 };
        dataManager.characterData.combatUnit = { combatDetails: { combatLevel: 60 } };

        expect(feature.getCombatRoomLevel('/monsters/pyre_hunter')).toBe(43);

        dataManager.characterData.characterSetting.labyrinthSkipPyreHunter = 0;
        expect(feature.getCombatRoomLevel('/monsters/pyre_hunter')).toBe(59);
    });

    test('keeps the clear-rate badge reachable for a negative current skill threshold', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            {
                roomHrid: '/skills/milking',
                isSkill: true,
                settingKey: 'labyrinthSkipMilking',
                currentValue: -16,
            },
        ]);
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/milking', level: 60 }]);

        feature.injectOverlays();

        const badge = document.querySelector('.mwi-labyrinth-clear');
        expect(badge.title).toContain('Room Level: 43');
        expect(badge.textContent).not.toBe('...');
    });

    test('keeps the combat clear-rate simulation reachable for a negative current threshold', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            {
                roomHrid: '/monsters/pyre_hunter',
                isSkill: false,
                settingKey: 'labyrinthSkipPyreHunter',
                currentValue: -22,
            },
        ]);
        dataManager.characterData.combatUnit = { combatDetails: { combatLevel: 60 } };
        feature.processSimQueue = vi.fn();

        feature.injectOverlays();

        const badge = document.querySelector('.mwi-labyrinth-clear');
        expect(badge).not.toBeNull();
        expect(badge.textContent).toBe('...');
        expect(feature.simQueue).toHaveLength(1);
        expect(feature.simQueue[0]).toMatchObject({
            monsterHrid: '/monsters/pyre_hunter',
            roomLevel: 37,
        });
    });
});

describe('getRoomsNeedingSkipUpdate', () => {
    test('returns only rooms whose current threshold differs from the recommendation', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.recommendations.set('/skills/foraging', { threshold: 20 });

        const rooms = feature.getRoomsNeedingSkipUpdate();

        expect(rooms).toHaveLength(1);
        expect(rooms[0].roomHrid).toBe('/skills/milking');
        expect(rooms[0].recommendedThreshold).toBe(15);
    });

    test('does not re-queue an already-correct negative recommendation forever', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            {
                roomHrid: '/monsters/pyre_hunter',
                isSkill: false,
                settingKey: 'labyrinthSkipPyreHunter',
                currentValue: -22,
            },
        ]);
        feature.recommendations.set('/monsters/pyre_hunter', { threshold: -22 });

        expect(feature.getRoomsNeedingSkipUpdate()).toEqual([]);
    });

    test('returns an empty array when no recommendations have been computed', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);

        expect(feature.getRoomsNeedingSkipUpdate()).toEqual([]);
    });
});

describe('applyNextRecommendedSkip', () => {
    test('fills the recommendation and saves once when the player clicks Save', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        applySkipAndClickSave(feature, cell);

        expect(savedCalls).toHaveLength(1);
        expect(savedCalls[0]).toEqual({ roomHrid: '/skills/milking', settingKey: 'labyrinthSkipMilking', value: 15 });
        expect(dataManager.characterData.characterSetting.labyrinthSkipMilking).toBe(15);
    });

    test('applies a negative recommendation once, then advances to the next mismatched room after confirmation', () => {
        const feature = new LabyrinthClearRate();
        const [pyreHunterCell, frostSniperCell] = buildAutomationTable([
            {
                roomHrid: '/monsters/pyre_hunter',
                isSkill: false,
                settingKey: 'labyrinthSkipPyreHunter',
                currentValue: 17,
            },
            {
                roomHrid: '/monsters/frost_sniper',
                isSkill: false,
                settingKey: 'labyrinthSkipFrostSniper',
                currentValue: 10,
            },
        ]);
        feature.recommendations.set('/monsters/pyre_hunter', { threshold: -22 });
        feature.recommendations.set('/monsters/frost_sniper', { threshold: 44 });
        feature.initialize();

        applySkipAndClickSave(feature, pyreHunterCell);
        expect(savedCalls).toEqual([
            { roomHrid: '/monsters/pyre_hunter', settingKey: 'labyrinthSkipPyreHunter', value: -22 },
        ]);
        expect(feature.getRoomsNeedingSkipUpdate().map((room) => room.roomHrid)).toEqual(['/monsters/frost_sniper']);

        // Authoritative confirmation for the first save must arrive before a second Apply Skip
        // click is allowed to submit anything (TLA-048).
        feature.settingHandler({ characterSetting: { ...dataManager.characterData.characterSetting } });

        applySkipAndClickSave(feature, frostSniperCell);
        expect(savedCalls[1]).toEqual({
            roomHrid: '/monsters/frost_sniper',
            settingKey: 'labyrinthSkipFrostSniper',
            value: 44,
        });
        expect(feature.getRoomsNeedingSkipUpdate()).toEqual([]);
    });

    test('does nothing when every visible room already matches its recommendation', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 15 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        feature.applyNextRecommendedSkip();

        expect(savedCalls).toHaveLength(0);
    });

    test('does not touch a room that is already being edited manually (avoids discarding unsaved input)', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        // Simulate the user having manually clicked Edit themselves and typed something unsaved.
        cell.querySelector('button').click(); // clicks the real Edit button, entering edit mode
        cell.querySelector('input').value = '999';

        feature.applyNextRecommendedSkip();

        expect(savedCalls).toHaveLength(0);
        expect(cell.querySelector('input').value).toBe('999'); // untouched
    });

    test('sets the correct settingKey/value for a combat room', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            {
                roomHrid: '/monsters/fire_sprite',
                isSkill: false,
                settingKey: 'labyrinthSkipFireSprite',
                currentValue: 0,
            },
        ]);
        feature.recommendations.set('/monsters/fire_sprite', { threshold: 42 });

        applySkipAndClickSave(feature, cell);

        expect(savedCalls).toEqual([
            { roomHrid: '/monsters/fire_sprite', settingKey: 'labyrinthSkipFireSprite', value: 42 },
        ]);
    });
});

describe('TLA-062: visual Save/Apply Skip swap', () => {
    test('applyNextRecommendedSkip hides Apply Skip and restyles the real Save button in its place', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.injectRecommendControls();
        const applyButton = document.getElementById('mwi-apply-skip-btn');

        feature.applyNextRecommendedSkip();

        const saveButton = Array.from(cell.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save');
        expect(applyButton.style.visibility).toBe('hidden');
        expect(saveButton.style.position).toBe('fixed');
        expect(saveButton.style.cursor).toBe('pointer');
        expect(feature._pendingSaveButton).toBe(saveButton);
    });

    test('clicking the swapped Save button immediately un-hides Apply Skip and restores its original style', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.injectRecommendControls();
        const applyButton = document.getElementById('mwi-apply-skip-btn');

        feature.applyNextRecommendedSkip();
        const saveButton = Array.from(cell.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save');
        saveButton.click();

        expect(applyButton.style.visibility).toBe('');
        expect(saveButton.style.position).toBe('');
        expect(feature._pendingSaveButton).toBeNull();
    });

    test('the timeout failsafe restores the swap if the user never clicks the Save button at all', () => {
        vi.useFakeTimers();
        try {
            const feature = new LabyrinthClearRate();
            buildAutomationTable([
                { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            ]);
            feature.recommendations.set('/skills/milking', { threshold: 15 });
            feature.injectRecommendControls();
            const applyButton = document.getElementById('mwi-apply-skip-btn');

            feature.applyNextRecommendedSkip();
            expect(applyButton.style.visibility).toBe('hidden');

            vi.advanceTimersByTime(30000);

            expect(applyButton.style.visibility).toBe('');
            expect(feature._pendingSaveButton).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    test('disable() restores the swap if the feature is torn down mid-flight', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.injectRecommendControls();

        feature.applyNextRecommendedSkip();
        const saveButton = feature._pendingSaveButton;
        expect(saveButton.style.position).toBe('fixed');
        expect(feature._pendingSaveButton).not.toBeNull();

        feature.disable();

        expect(saveButton.style.position).toBe('');
        expect(feature._pendingSaveButton).toBeNull();
    });

    test('self-corrects on the next poll tick if the initial position read was transiently wrong', () => {
        vi.useFakeTimers();
        try {
            const feature = new LabyrinthClearRate();
            buildAutomationTable([
                { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            ]);
            feature.recommendations.set('/skills/milking', { threshold: 15 });
            feature.injectRecommendControls();
            const applyButton = document.getElementById('mwi-apply-skip-btn');

            // jsdom has no real layout, so getBoundingClientRect() always returns a zero rect
            // regardless of timing - simulate the real bug (a transient bad read right after the
            // swap) by overriding it to report different values on successive calls, exactly like
            // a mid-reflow measurement settling one tick later would.
            let callCount = 0;
            applyButton.getBoundingClientRect = vi.fn(() => {
                callCount += 1;
                return callCount === 1
                    ? { top: -999, left: 0, width: 0, height: 0 }
                    : { top: 100, left: 200, width: 90, height: 24 };
            });

            feature.applyNextRecommendedSkip();
            expect(applyButton.getBoundingClientRect).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(200);

            expect(applyButton.getBoundingClientRect).toHaveBeenCalledTimes(2);
            const saveButton = feature._pendingSaveButton;
            expect(saveButton.style.top).toBe('100px');
            expect(saveButton.style.left).toBe('200px');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('TLA-048: Apply Skip one-save-in-flight reentrancy guard', () => {
    test('TLA048-01: an immediate second invocation before ACK is ignored - exactly one Save, first room only', () => {
        const feature = new LabyrinthClearRate();
        const [milkingCell, foragingCell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.recommendations.set('/skills/foraging', { threshold: 30 });

        feature.applyNextRecommendedSkip();
        feature.applyNextRecommendedSkip(); // immediate second call, before any setting_updated

        const saveButton = Array.from(milkingCell.querySelectorAll('button')).find(
            (b) => b.textContent.trim() === 'Save'
        );
        saveButton.click();

        feature.applyNextRecommendedSkip();
        expect(foragingCell.querySelector('input')).toBeNull();
        expect(savedCalls).toHaveLength(1);
        expect(savedCalls[0]).toEqual({ roomHrid: '/skills/milking', settingKey: 'labyrinthSkipMilking', value: 15 });
        expect(feature._pendingSelfAppliedKey).toBe('labyrinthSkipMilking');
        expect(feature._pendingSelfAppliedValue).toBe(15);
        expect(feature.recommendations.size).toBe(2); // not corrupted by the ignored invocation
    });

    test('TLA048-02: a real DOM double-click on the Apply Skip button before ACK produces only one Save', () => {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.injectRecommendControls();

        const button = document.getElementById('mwi-apply-skip-btn');
        expect(button.disabled).toBe(false);

        button.click();
        expect(button.disabled).toBe(true); // busy state reflected immediately, before any ACK
        expect(button.textContent).toBe('Apply Skip (saving...)');

        button.click(); // second real click while still awaiting ACK

        const saveButton = Array.from(cell.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save');
        saveButton.click();
        expect(savedCalls).toHaveLength(1); // no second Save
    });

    test('TLA048-03: exact self ACK preserves recommendations, releases the guard, and unlocks the next room', () => {
        const feature = new LabyrinthClearRate();
        const [milkingCell, foragingCell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.recommendations.set('/skills/foraging', { threshold: 30 });
        feature.initialize();
        feature.injectRecommendControls();

        applySkipAndClickSave(feature, milkingCell);
        feature.settingHandler({ characterSetting: { ...dataManager.characterData.characterSetting } });

        expect(feature.recommendations.size).toBe(2);
        expect(feature._pendingSelfAppliedKey).toBeNull();
        const button = document.getElementById('mwi-apply-skip-btn');
        expect(button.disabled).toBe(false);
        expect(button.textContent).toBe('Apply Skip (1)');

        applySkipAndClickSave(feature, foragingCell);
        expect(savedCalls[1]).toEqual({ roomHrid: '/skills/foraging', settingKey: 'labyrinthSkipForaging', value: 30 });
    });

    test('TLA048-04: an unrelated setting update arriving mid-flight still invalidates and releases the guard', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.initialize();

        feature.applyNextRecommendedSkip();
        expect(feature._pendingSelfAppliedKey).not.toBeNull();

        // A crate/unrelated setting change arrives before our own ACK.
        feature.settingHandler({ characterSetting: { labyrinthTeaCrateHrid: '/items/some_crate' } });

        expect(feature.recommendations.size).toBe(0); // still invalidated, exactly as before this fix
        expect(feature._pendingSelfAppliedKey).toBeNull(); // guard released, not stuck forever
    });

    test('TLA048-05: a mismatched/stale self confirmation still fails closed and does not leave the guard stuck', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.initialize();

        feature.applyNextRecommendedSkip();
        feature.settingHandler({ characterSetting: { labyrinthSkipMilking: 999 } }); // wrong value

        expect(feature.recommendations.size).toBe(0); // fails closed, not a fabricated success
        expect(feature._pendingSelfAppliedKey).toBeNull(); // released regardless, not permanently stuck
    });

    test('TLA048-06: disable() clears in-flight transaction state so reinitialization cannot inherit a phantom busy button', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        feature.applyNextRecommendedSkip();
        expect(feature._pendingSelfAppliedKey).not.toBeNull();

        feature.disable();

        expect(feature._pendingSelfAppliedKey).toBeNull();
        expect(feature._pendingSelfAppliedValue).toBeNull();
    });

    test('TLA-061: a setting_updated confirmation that never arrives releases the guard via timeout instead of sticking forever', () => {
        vi.useFakeTimers();
        try {
            const feature = new LabyrinthClearRate();
            buildAutomationTable([
                { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
                { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
            ]);
            feature.recommendations.set('/skills/milking', { threshold: 15 });
            feature.recommendations.set('/skills/foraging', { threshold: 30 });
            feature.injectRecommendControls();

            // The user never clicks the relocated Save button at all - as in a dropped/rejected
            // confirmation, no setting_updated event ever fires.
            feature.applyNextRecommendedSkip();
            const button = document.getElementById('mwi-apply-skip-btn');
            expect(feature._pendingSelfAppliedKey).not.toBeNull();
            expect(button.textContent).toBe('Apply Skip (saving...)');
            expect(button.disabled).toBe(true);

            vi.advanceTimersByTime(30000);

            expect(feature._pendingSelfAppliedKey).toBeNull();
            expect(feature._pendingSelfAppliedValue).toBeNull();
            // Neither room was ever actually saved (the user never clicked Save), so both remain
            // mismatched - confirms the release came from the timeout, not a save that quietly
            // succeeded without a matching confirmation.
            expect(button.disabled).toBe(false);
            expect(button.textContent).toBe('Apply Skip (2)');
        } finally {
            vi.useRealTimers();
        }
    });

    test('TLA-061: a real confirmation cancels its timeout so a stale timer cannot later release a different in-flight save early', () => {
        vi.useFakeTimers();
        try {
            const feature = new LabyrinthClearRate();
            const [milkingCell] = buildAutomationTable([
                { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
                { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
            ]);
            feature.recommendations.set('/skills/milking', { threshold: 15 });
            feature.recommendations.set('/skills/foraging', { threshold: 30 });
            feature.initialize();

            feature.applyNextRecommendedSkip(); // starts save #1's 30s timeout at t=0
            vi.advanceTimersByTime(3000); // t=3000

            // The user clicks the relocated Save button at t=3000 - writes the setting and
            // reverts milking's row to view mode, so save #2 can legitimately start afterward.
            const saveButton = Array.from(milkingCell.querySelectorAll('button')).find(
                (b) => b.textContent.trim() === 'Save'
            );
            saveButton.click();
            feature.settingHandler({ characterSetting: { ...dataManager.characterData.characterSetting } });
            expect(feature._pendingSelfAppliedKey).toBeNull(); // save #1 confirmed; its timeout must be cancelled

            feature.applyNextRecommendedSkip(); // starts save #2's 30s timeout at t=3000 (fires at t=33000)
            expect(feature._pendingSelfAppliedKey).toBe('labyrinthSkipForaging');

            vi.advanceTimersByTime(27000); // t=30000 - save #1's original (leaked, if buggy) deadline
            expect(feature._pendingSelfAppliedKey).toBe('labyrinthSkipForaging'); // still in flight, not released early

            vi.advanceTimersByTime(3000); // t=33000 - save #2's own deadline
            expect(feature._pendingSelfAppliedKey).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('settingHandler self-triggered-save exemption', () => {
    test('does not clear recommendations when the event confirms our own Apply Skip save', () => {
        const feature = new LabyrinthClearRate();
        const [milkingCell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
            { roomHrid: '/skills/foraging', isSkill: true, settingKey: 'labyrinthSkipForaging', currentValue: 20 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.recommendations.set('/skills/foraging', { threshold: 30 });
        feature.initialize();

        applySkipAndClickSave(feature, milkingCell);
        feature.settingHandler({ characterSetting: { ...dataManager.characterData.characterSetting } });

        expect(feature.recommendations.size).toBe(2);
        expect(feature.recommendations.get('/skills/foraging')).toEqual({ threshold: 30 });
    });

    test('preserves recommendations when a negative Apply Skip value is confirmed exactly', () => {
        const feature = new LabyrinthClearRate();
        const [pyreHunterCell] = buildAutomationTable([
            {
                roomHrid: '/monsters/pyre_hunter',
                isSkill: false,
                settingKey: 'labyrinthSkipPyreHunter',
                currentValue: 17,
            },
            {
                roomHrid: '/monsters/frost_sniper',
                isSkill: false,
                settingKey: 'labyrinthSkipFrostSniper',
                currentValue: 10,
            },
        ]);
        feature.recommendations.set('/monsters/pyre_hunter', { threshold: -22 });
        feature.recommendations.set('/monsters/frost_sniper', { threshold: 44 });
        feature.initialize();

        applySkipAndClickSave(feature, pyreHunterCell);
        feature.settingHandler({ characterSetting: { ...dataManager.characterData.characterSetting } });

        expect(feature.recommendations.size).toBe(2);
        expect(feature.getRoomsNeedingSkipUpdate().map((room) => room.roomHrid)).toEqual(['/monsters/frost_sniper']);
    });

    test('still clears recommendations for an unrelated/external setting change', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.initialize();

        feature.settingHandler({ characterSetting: { labyrinthTeaCrateHrid: '/items/some_crate' } });

        expect(feature.recommendations.size).toBe(0);
    });

    test('clears recommendations if the confirmed value does not match what we expected (stale/mismatched confirmation)', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });
        feature.initialize();

        feature.applyNextRecommendedSkip();
        // Confirmation arrives showing a different value than what we just applied.
        feature.settingHandler({ characterSetting: { labyrinthSkipMilking: 999 } });

        expect(feature.recommendations.size).toBe(0);
    });
});

describe('_updateApplyButtonState', () => {
    test('enables the button and shows the remaining count when rooms need updating', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        const button = document.createElement('button');
        button.id = 'mwi-apply-skip-btn';
        document.body.appendChild(button);

        feature._updateApplyButtonState();

        expect(button.textContent).toBe('Apply Skip (1)');
        expect(button.disabled).toBe(false);
    });

    test('disables the button and shows zero when nothing needs updating', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 15 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 15 });

        const button = document.createElement('button');
        button.id = 'mwi-apply-skip-btn';
        document.body.appendChild(button);

        feature._updateApplyButtonState();

        expect(button.textContent).toBe('Apply Skip (0)');
        expect(button.disabled).toBe(true);
    });

    test('does not count an already-matching negative row as still pending', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            {
                roomHrid: '/monsters/pyre_hunter',
                isSkill: false,
                settingKey: 'labyrinthSkipPyreHunter',
                currentValue: -22,
            },
        ]);
        feature.recommendations.set('/monsters/pyre_hunter', { threshold: -22 });

        const button = document.createElement('button');
        button.id = 'mwi-apply-skip-btn';
        document.body.appendChild(button);

        feature._updateApplyButtonState();

        expect(button.textContent).toBe('Apply Skip (0)');
        expect(button.disabled).toBe(true);
    });
});

function buildRoomGridCell(x, y) {
    const cell = document.createElement('div');
    cell.className = 'LabyrinthPanel_roomCell__3CSgp';
    cell.dataset.roomX = String(x);
    cell.dataset.roomY = String(y);
    document.body.appendChild(cell);
    return cell;
}

describe('room-grid tile badges (the interactive maze view, distinct from the Automation tab table)', () => {
    test('badges a visible skilling room tile using roomData indexed by [y][x]', () => {
        const feature = new LabyrinthClearRate();
        const cell = buildRoomGridCell(1, 2);
        feature.roomData = [
            [{}, {}, {}],
            [{}, {}, {}],
            [{}, { skillHrid: '/skills/milking', recommendedLevel: 40 }, {}],
        ];
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/milking', level: 50 }]);

        feature.injectOverlays();

        const badge = cell.querySelector('.mwi-labyrinth-grid-clear');
        expect(badge.title).toContain('Room Level: 40');
        expect(badge.textContent).not.toBe('');
    });

    test('badges a visible combat room tile and queues its simulation like the Automation tab does', () => {
        const feature = new LabyrinthClearRate();
        const cell = buildRoomGridCell(0, 0);
        feature.roomData = [[{ monsterHrid: '/monsters/pyre_hunter', recommendedLevel: 55 }]];
        feature.processSimQueue = vi.fn();

        feature.injectOverlays();

        const badge = cell.querySelector('.mwi-labyrinth-grid-clear');
        expect(badge).not.toBeNull();
        expect(badge.textContent).toBe('...');
        expect(feature.simQueue).toHaveLength(1);
        expect(feature.simQueue[0]).toMatchObject({ monsterHrid: '/monsters/pyre_hunter', roomLevel: 55 });
    });

    test('skips fog/unrevealed tiles (empty room object) and already-cleared tiles', () => {
        const feature = new LabyrinthClearRate();
        const fogCell = buildRoomGridCell(0, 0);
        const clearedCell = buildRoomGridCell(1, 0);
        feature.roomData = [[{}, { monsterHrid: '/monsters/pyre_hunter', recommendedLevel: 55, isCleared: true }]];

        feature.injectOverlays();

        expect(fogCell.querySelector('.mwi-labyrinth-grid-clear')).toBeNull();
        expect(clearedCell.querySelector('.mwi-labyrinth-grid-clear')).toBeNull();
    });

    test('falls back to the init payload roomData when no labyrinth_updated event has arrived yet', () => {
        const feature = new LabyrinthClearRate();
        const cell = buildRoomGridCell(0, 0);
        dataManager.characterData.labyrinth = {
            roomData: [[{ skillHrid: '/skills/milking', recommendedLevel: 40 }]],
        };
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/milking', level: 50 }]);

        feature.injectOverlays();

        expect(cell.querySelector('.mwi-labyrinth-grid-clear')).not.toBeNull();
    });

    test('runs alongside the Automation tab table when both are present, without duplicating badge classes', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        const gridCell = buildRoomGridCell(0, 0);
        feature.roomData = [[{ skillHrid: '/skills/foraging', recommendedLevel: 30 }]];
        dataManager.getSkills.mockReturnValue([{ skillHrid: '/skills/foraging', level: 40 }]);

        feature.injectOverlays();
        feature.injectOverlays();
        expect(document.querySelectorAll('.mwi-labyrinth-clear')).toHaveLength(1);
        expect(gridCell.querySelectorAll('.mwi-labyrinth-grid-clear')).toHaveLength(1);
    });

    test('does nothing when the grid has no roomData yet (neither live nor init payload)', () => {
        const feature = new LabyrinthClearRate();
        buildRoomGridCell(0, 0);

        expect(() => feature.injectOverlays()).not.toThrow();
        expect(document.querySelector('.mwi-labyrinth-grid-clear')).toBeNull();
    });
});

describe('skilling/enhancing success chance floor matches the in-game guide minimum (5%)', () => {
    const zeroMetrics = () => ({
        skillLevelBonus: 0,
        efficiencyBonus: 0,
        actionSpeedBonus: 0,
        successBonus: -1,
        doubleProgressBonus: 0,
    });
    test.each(['computeSkillingClearWithParams', 'computeEnhancingClearWithParams'])(
        '%s clamps low chances but permits higher chances',
        (method) => {
            const feature = new LabyrinthClearRate();
            expect(feature[method](zeroMetrics(), 1, 100).successChance).toBe(0.05);
            expect(feature[method]({ ...zeroMetrics(), successBonus: 0 }, 100, 100).successChance).toBe(0.7);
        }
    );
});

describe('labyrinth room tooltips show expected XP for every room type we can compute it for', () => {
    test('computeEnhancingClear sets xpPerRoom using the same roomLevel-based estimate as skilling rooms', () => {
        const feature = new LabyrinthClearRate();
        feature.getSkillingMetrics = vi.fn(() => ({
            skillLevelBonus: 0,
            efficiencyBonus: 0,
            actionSpeedBonus: 0,
            successBonus: 0,
            doubleProgressBonus: 0,
        }));

        const result = feature.computeEnhancingClear(204);

        expect(result.xpPerRoom).toBe(204 * 50);
    });

    test('formatTooltip for an enhancing result shows "Room Level: N | XP/room: N" instead of the old bare room-level line', () => {
        const feature = new LabyrinthClearRate();
        const tooltip = feature.formatTooltip(
            {
                type: 'enhancing',
                successChance: 0.187,
                doubleChance: 0.13,
                attempts: 20,
                actionSeconds: 5.88,
                targetLevel: 5,
                effectiveLevel: 113,
                roomLevel: 204,
                xpPerRoom: 10200,
            },
            204
        );

        expect(tooltip).toContain('Room Level: 204 | XP/room: 10200');
        expect(tooltip).not.toMatch(/Room Level: 204(?! \|)/);
    });

    test('computeCombatClear sums simulated per-skill XP and averages it over every room attempt (win or lose), matching how winRate is derived', async () => {
        const feature = new LabyrinthClearRate();
        feature.isInitialized = true;
        feature.getLabyrinthLoadoutId = vi.fn(() => 123);
        feature.buildLabyrinthPlayerDTO = vi.fn(() => ({ hrid: 'player1' }));
        feature.getCrateHrids = vi.fn(() => []);
        feature.getLabyrinthCombatBuffs = vi.fn(() => []);

        combatAdapter.buildGameDataPayload.mockReturnValue({});
        dataManager.getInitClientData.mockReturnValue({ combatMonsterDetailMap: {} });
        loadoutState.getUsableSnapshotById.mockReturnValue({ name: 'Loadout' });

        // 2 room attempts total, only one of which actually killed the monster (the other timed
        // out/lost and contributed no XP) - real sim-tracked XP split across combat skills.
        simRunner.runLabyrinthAttempts.mockResolvedValueOnce({
            labyAttemptCount: 2,
            encounters: 1,
            simulatedTime: 20e9,
            experienceGained: {
                player1: { stamina: 30, attack: 90, melee: 30, defense: 0, intelligence: 0, ranged: 0, magic: 0 },
            },
        });

        const result = await feature.computeCombatClear('/monsters/test', 100, true, 2);

        // Total XP (30+90+30=150) averaged over 2 attempts, not just the 1 that succeeded.
        expect(result.xpPerRoom).toBe(75);
    });

    test('formatTooltip for a combat result includes an "Expected XP: N per room" line', () => {
        const feature = new LabyrinthClearRate();
        const tooltip = feature.formatTooltip(
            {
                type: 'combat',
                winRate: 0.75,
                avgFightSeconds: 12,
                xpPerRoom: 1234.6,
                monsterName: 'Test Monster',
                roomLevel: 100,
                loadoutName: 'Loadout',
            },
            100
        );

        expect(tooltip).toContain('Expected XP: 1235 per room');
    });
});

describe('updateBadge — grid overlay text does not overflow the ~46px room tile', () => {
    test('below 100% clear chance, splits percent and time onto two lines instead of one long line', () => {
        const feature = new LabyrinthClearRate();
        const badge = document.createElement('span');
        badge.className = 'mwi-labyrinth-grid-clear';

        feature.updateBadge(badge, { clearChance: 0.97, expectedSeconds: 83 }, 100);
        expect(badge.querySelector('br')).not.toBeNull();
        expect(badge.innerHTML).toBe('97%<br>1:23');
    });

    test('at or above 100% clear chance, shows only the time on a single line (already fits)', () => {
        const feature = new LabyrinthClearRate();
        const badge = document.createElement('span');
        badge.className = 'mwi-labyrinth-grid-clear';

        feature.updateBadge(badge, { clearChance: 1, expectedSeconds: 15 }, 100);

        expect(badge.textContent).toBe('15s');
        expect(badge.querySelector('br')).toBeNull();
    });

    test('re-rendering an existing badge (async sim result replacing a placeholder) replaces prior content instead of appending', () => {
        const feature = new LabyrinthClearRate();
        const badge = document.createElement('span');
        badge.className = 'mwi-labyrinth-grid-clear';
        badge.textContent = '...';

        feature.updateBadge(badge, { clearChance: 0.62, expectedSeconds: 145 }, 100);

        expect(badge.textContent).toBe('62%2:25');
        expect(badge.childNodes.length).toBe(3); // "62%", <br>, "2:25" -- no leftover "..." node
    });

    test('an error result still shows a plain message without a two-line split', () => {
        const feature = new LabyrinthClearRate();
        const badge = document.createElement('span');
        badge.className = 'mwi-labyrinth-grid-clear';
        feature.updateBadge(badge, { clearChance: 0.62, expectedSeconds: 145 }, 100);
        expect(badge.style.backgroundColor).not.toBe('');

        feature.updateBadge(badge, { error: 'Configured loadout is unavailable' }, 100);

        expect(badge.style.backgroundColor).toBe('');
        expect(badge.textContent).toBe('Loadout unavailable');
        expect(badge.querySelector('br')).toBeNull();
    });
});

describe('Automation-tab badge and tile colors', () => {
    afterEach(() => {
        config.getSetting.mockImplementation(() => true);
    });

    test('an inline Automation-tab badge stays on one line even when updated asynchronously', () => {
        const feature = new LabyrinthClearRate();
        const badge = document.createElement('span');
        badge.className = 'mwi-labyrinth-clear';

        feature.updateBadge(badge, { clearChance: 0.62, expectedSeconds: 145 }, 100);

        expect(badge.querySelector('br')).toBeNull();
        expect(badge.textContent).toBe('62% 2:25');
    });

    test('tile colors are vivid by default and dark when "dim tile colors" is on', () => {
        const feature = new LabyrinthClearRate();

        config.getSetting.mockImplementation((key) => key !== 'labyrinthDimTileColors');
        expect(feature.getGridBadgeColor(0.99)).toBe('#1fbf60');
        expect(feature.getGridBadgeColor(0.1)).toBe('#d84b4b');

        config.getSetting.mockImplementation(() => true);
        expect(feature.getGridBadgeColor(0.99)).toBe('#116935');
        expect(feature.getGridBadgeColor(0.1)).toBe('#772929');
    });

    test('Automation-tab clear rates can be turned off without removing the room tile badges', () => {
        const feature = new LabyrinthClearRate();
        vi.spyOn(feature, 'extractRoomHrid').mockReturnValue('/skills/milking');
        const spy = vi.spyOn(feature, 'computeSkillingClear');
        document.body.innerHTML = '<div class="LabyrinthPanel_skipThreshold__x"><span>≥ 5</span></div>';
        const tile = buildRoomGridCell(0, 0);
        feature.roomData = [[{ skillHrid: '/skills/foraging', recommendedLevel: 40 }]];
        config.getSetting.mockImplementation((key) => key !== 'labyrinthClearRateAutomation');
        feature.injectOverlays();
        expect(spy).toHaveBeenCalledExactlyOnceWith('/skills/foraging', 40);
        expect(tile.querySelector('.mwi-labyrinth-grid-clear').title).toContain('Room Level: 40');
        expect(document.querySelector('.mwi-labyrinth-clear')).toBeNull();
    });
});

describe('independent toggles: room-tile calculator vs live clear chance', () => {
    function setToggles({ clearRate, live }) {
        config.getSetting.mockImplementation((key) => {
            if (key === 'labyrinthClearRate') return clearRate;
            if (key === 'labyrinthLiveProgress') return live;
            return true;
        });
    }

    function registeredEvents() {
        return webSocketHook.on.mock.calls.map(([event]) => event);
    }

    afterEach(() => {
        config.getSetting.mockImplementation(() => true);
    });

    test('live chance alone registers only the live handler - no observers or loadout subscription', () => {
        setToggles({ clearRate: false, live: true });
        const feature = new LabyrinthClearRate();
        feature.initialize();

        expect(registeredEvents()).toEqual(['labyrinth_room_progress']);
        expect(domObserver.onClass).not.toHaveBeenCalled();
        expect(loadoutState.onUpdate).not.toHaveBeenCalled();
        feature.disable();
    });

    test('calculator alone keeps the room-tile handlers but not the live one', () => {
        setToggles({ clearRate: true, live: false });
        const feature = new LabyrinthClearRate();
        feature.initialize();

        expect(registeredEvents()).toEqual(expect.arrayContaining(['labyrinth_updated', 'setting_updated']));
        expect(registeredEvents()).not.toContain('labyrinth_room_progress');
        expect(domObserver.onClass).toHaveBeenCalled();
        feature.disable();
    });

    test('both on registers everything; both off registers nothing', () => {
        setToggles({ clearRate: true, live: true });
        const both = new LabyrinthClearRate();
        both.initialize();
        expect(registeredEvents()).toContain('labyrinth_room_progress');
        expect(registeredEvents()).toContain('labyrinth_updated');
        both.disable();
        vi.clearAllMocks();
        setToggles({ clearRate: false, live: false });
        new LabyrinthClearRate().initialize();
        expect(domObserver.onClass).not.toHaveBeenCalled();
        expect(loadoutState.onUpdate).not.toHaveBeenCalled();
        expect(webSocketHook.on).not.toHaveBeenCalled();
    });

    test('initializing twice registers each half once, and disable removes the live handler', () => {
        setToggles({ clearRate: true, live: true });
        const feature = new LabyrinthClearRate();
        feature.initialize();
        feature.initialize();
        expect(registeredEvents().sort()).toEqual(['labyrinth_room_progress', 'labyrinth_updated', 'setting_updated']);
        expect(domObserver.onClass).toHaveBeenCalledOnce();
        expect(loadoutState.onUpdate).toHaveBeenCalledOnce();
        feature.disable();
        for (const [event, handler] of webSocketHook.on.mock.calls)
            expect(webSocketHook.off).toHaveBeenCalledWith(event, handler);
        expect(loadoutState.offUpdate).toHaveBeenCalledWith(loadoutState.onUpdate.mock.calls[0][0]);
    });
});

describe('sim attempts for tile badges and Recommend', () => {
    function buildFeature() {
        const feature = new LabyrinthClearRate();
        feature.isInitialized = true;
        feature.getLabyrinthLoadoutId = vi.fn(() => 123);
        feature.buildLabyrinthPlayerDTO = vi.fn(() => ({ hrid: 'player1' }));
        feature.getCrateHrids = vi.fn(() => []);
        feature.getLabyrinthCombatBuffs = vi.fn(() => []);
        combatAdapter.buildGameDataPayload.mockReturnValue({});
        dataManager.getInitClientData.mockReturnValue({ combatMonsterDetailMap: {} });
        loadoutState.getUsableSnapshotById.mockReturnValue({ name: 'Loadout' });
        return feature;
    }

    function simResult(wins, attempts) {
        return { labyAttemptCount: attempts, encounters: wins, simulatedTime: attempts * 60e9, experienceGained: {} };
    }

    // Every round returns exactly the attempts it was asked for, at a fixed win rate.
    function simAtWinRate(winRate) {
        simRunner.runLabyrinthAttempts.mockImplementation(async ({ attempts }) =>
            simResult(Math.round(attempts * winRate), attempts)
        );
    }

    function attemptsPerCall() {
        return simRunner.runLabyrinthAttempts.mock.calls.map((call) => call[0].attempts);
    }

    function setAttemptsSetting(value) {
        config.getSetting.mockImplementation((key) => (key === 'labyrinthSimAttempts' ? value : true));
    }

    afterEach(() => {
        config.getSetting.mockImplementation(() => true);
    });

    test('isClearRateDecisive is true when the interval is clear of the target and false when it straddles it', () => {
        expect(isClearRateDecisive({ wins: 0, attempts: 30 }, 0.7)).toBe(true);
        expect(isClearRateDecisive({ wins: 30, attempts: 30 }, 0.7)).toBe(true);
        expect(isClearRateDecisive({ wins: 3000, attempts: 3000 }, 0.7)).toBe(true);
        expect(isClearRateDecisive({ wins: 21, attempts: 30 }, 0.7)).toBe(false);
        expect(isClearRateDecisive({ wins: 0, attempts: 30 }, 0.05)).toBe(false);
        expect(isClearRateDecisive({ wins: 0, attempts: 0 }, 0.7)).toBe(false);
        expect(isClearRateDecisive(null, 0.7)).toBe(false);
    });

    test('isClearRatePrecise needs a narrow interval, which takes far more attempts near 50%', () => {
        expect(isClearRatePrecise({ wins: 160, attempts: 160 })).toBe(true);
        expect(isClearRatePrecise({ wins: 80, attempts: 160 })).toBe(false);
        expect(isClearRatePrecise({ wins: 540, attempts: 1080 })).toBe(true);
        expect(isClearRatePrecise({ wins: 0, attempts: 0 })).toBe(false);
        expect(isClearRatePrecise(null)).toBe(false);
    });

    test('the configured attempt count is used, and falls back to 1000 when it is invalid', () => {
        const feature = buildFeature();

        setAttemptsSetting(800);
        expect(feature.getConfiguredSimAttempts()).toBe(800);
        setAttemptsSetting(0);
        expect(feature.getConfiguredSimAttempts()).toBe(1000);
        setAttemptsSetting(9999);
        expect(feature.getConfiguredSimAttempts()).toBe(1000);
        setAttemptsSetting(undefined);
        expect(feature.getConfiguredSimAttempts()).toBe(1000);
    });

    test('a clear-cut room stops after the first round', async () => {
        setAttemptsSetting(1000);
        const feature = buildFeature();
        simAtWinRate(1);

        const result = await feature.computeCombatClear('/monsters/test', 100);

        // 4 workers x 40 attempts, spread over those workers
        expect(attemptsPerCall()).toEqual([160]);
        expect(simRunner.runLabyrinthAttempts.mock.calls[0][0].workers).toBe(4);
        expect(result.attempts).toBe(160);
        expect(result.clearChance).toBe(1);
    });

    test('a borderline room keeps going in rounds until the attempt cap', async () => {
        setAttemptsSetting(1000);
        const feature = buildFeature();
        simAtWinRate(0.5);

        const result = await feature.computeCombatClear('/monsters/test', 100);

        expect(attemptsPerCall()).toEqual([160, 160, 160, 160, 160, 160, 40]);
        expect(result.attempts).toBe(1000);
        expect(result.wins).toBe(500);
        // Elapsed time adds up across rounds: 60s per attempt, half won
        expect(result.avgFightSeconds).toBe(60);
        expect(result.expectedSeconds).toBe(120);
    });

    test('results are cached per attempt count, so a different count is simulated again', async () => {
        setAttemptsSetting(160);
        const feature = buildFeature();
        simAtWinRate(1);

        await feature.computeCombatClear('/monsters/test', 100);
        await feature.computeCombatClear('/monsters/test', 100);
        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(1);

        await feature.computeCombatClear('/monsters/test', 100, true, 100);
        expect(simRunner.runLabyrinthAttempts).toHaveBeenCalledTimes(2);
        expect(simRunner.runLabyrinthAttempts.mock.calls[1][0].attempts).toBe(100);
    });

    test('a Recommend probe stops after the 100-attempt sim when the result is clearly past the target', async () => {
        const feature = buildFeature();
        simAtWinRate(1);

        const result = await feature.computeRecommendProbe('/monsters/test', 100, 0.7, 1000);

        expect(attemptsPerCall()).toEqual([100]);
        expect(result.clearChance).toBe(1);
    });

    test('a Recommend probe reruns at the full count when the quick result is too close to call', async () => {
        const feature = buildFeature();
        simAtWinRate(0.7);

        const result = await feature.computeRecommendProbe('/monsters/test', 100, 0.7, 1000);

        expect(attemptsPerCall()[0]).toBe(100);
        expect(attemptsPerCall().length).toBeGreaterThan(1);
        // Stops early once the 70% room is known to within 3 points (6 rounds of 160)
        expect(result.attempts).toBe(960);
    });

    test('a Recommend probe at or below the quick count runs a single sim', async () => {
        const feature = buildFeature();
        simAtWinRate(0.7);

        await feature.computeRecommendProbe('/monsters/test', 100, 0.7, 100);

        expect(attemptsPerCall()).toEqual([100]);
    });

    test('editing the Automation tab Sim Attempts box saves the setting the tile badges use', () => {
        const feature = buildFeature();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.injectRecommendControls();
        const attemptsInput = document.getElementById('mwi-recommend-sim-attempts');

        attemptsInput.value = '1200';
        attemptsInput.dispatchEvent(new Event('input'));
        expect(attemptsInput.dataset.userEdited).toBe('1');
        feature.injectRecommendControls();
        expect(attemptsInput.value).toBe('1200');
        attemptsInput.dispatchEvent(new Event('change'));

        expect(config.setSettingValue).toHaveBeenCalledWith('labyrinthSimAttempts', 1200);
        expect(attemptsInput.value).toBe('1200');
        expect(attemptsInput.dataset.userEdited).toBeUndefined();
    });

    test('the Sim Attempts box clamps typed values to 50-5000 before saving', () => {
        const feature = buildFeature();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.injectRecommendControls();
        const attemptsInput = document.getElementById('mwi-recommend-sim-attempts');

        attemptsInput.value = '90000';
        attemptsInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthSimAttempts', 5000);
        expect(attemptsInput.value).toBe('5000');

        attemptsInput.value = '';
        attemptsInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthSimAttempts', 50);
        expect(attemptsInput.value).toBe('50');
    });
    test('editing the Target Win % box saves the recommend target setting, clamped to 1-100', () => {
        const feature = buildFeature();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.injectRecommendControls();
        const rateInput = document.getElementById('mwi-recommend-target-rate');

        rateInput.value = '50';
        rateInput.dispatchEvent(new Event('input'));
        expect(rateInput.dataset.userEdited).toBe('1');
        feature.injectRecommendControls();
        expect(rateInput.value).toBe('50');
        rateInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthRecommendTargetRate', 50);
        expect(rateInput.dataset.userEdited).toBeUndefined();

        rateInput.value = '250';
        rateInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthRecommendTargetRate', 100);

        rateInput.value = '';
        rateInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthRecommendTargetRate', 1);
    });
});

describe('Recommend max time', () => {
    test('parses m:ss and plain seconds, and treats anything else as no limit', () => {
        expect(parseClearTime('5:00')).toBe(300);
        expect(parseClearTime('0:45')).toBe(45);
        expect(parseClearTime(' 90 ')).toBe(90);
        expect(parseClearTime('')).toBe(0);
        expect(parseClearTime('abc')).toBe(0);
        expect(formatClearTimeInput(300)).toBe('5:00');
        expect(formatClearTimeInput(75)).toBe('1:15');
        expect(formatClearTimeInput(0)).toBe('');
    });

    test('a time near the limit is too close to call, one far from it is not', () => {
        expect(isClearTimeDecisive({ expectedSeconds: 290 }, 300)).toBe(false);
        expect(isClearTimeDecisive({ expectedSeconds: 100 }, 300)).toBe(true);
        expect(isClearTimeDecisive({ expectedSeconds: 290 }, 0)).toBe(true);
        expect(isClearTimeDecisive({ expectedSeconds: Infinity }, 300)).toBe(true);
    });

    test('the search stops at the highest threshold that is also inside the time limit', () => {
        const feature = new LabyrinthClearRate();
        feature.getEffectiveLevel = () => 100;
        feature.computeSkillingClear = (_hrid, roomLevel) => ({ clearChance: 1, expectedSeconds: roomLevel });

        feature._recommendMaxSeconds = 0;
        expect(feature.findRecommendedThreshold('/skills/milking', 0.7)).toBe(300);

        feature._recommendMaxSeconds = 120;
        // room level = floor(100 + threshold - 1) <= 120
        expect(feature.findRecommendedThreshold('/skills/milking', 0.7)).toBe(21);

        // Even the easiest room (level 1) takes longer than this
        feature._recommendMaxSeconds = 0.5;
        expect(feature.findRecommendedThreshold('/skills/milking', 0.7)).toBeNull();
    });

    test('editing the Max Time box saves the setting in seconds', () => {
        const feature = new LabyrinthClearRate();
        buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.injectRecommendControls();
        const timeInput = document.getElementById('mwi-recommend-max-time');

        timeInput.value = '5:00';
        timeInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthRecommendMaxSeconds', 300);
        expect(timeInput.value).toBe('5:00');

        timeInput.value = 'nonsense';
        timeInput.dispatchEvent(new Event('change'));
        expect(config.setSettingValue).toHaveBeenLastCalledWith('labyrinthRecommendMaxSeconds', 0);
        expect(timeInput.value).toBe('');
    });
});

describe('Recommend per-room offset', () => {
    function setup() {
        const feature = new LabyrinthClearRate();
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/enhancing', isSkill: true, settingKey: 'labyrinthSkipEnhancing', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/enhancing', { threshold: 15 });
        return { feature, cell };
    }

    test('the offset is added to what the search found, for the badge and for Apply Skip', () => {
        const { feature, cell } = setup();
        feature.roomOffsets.set('/skills/enhancing', 10);

        expect(feature.getEffectiveRecommendation('/skills/enhancing')).toBe(25);
        expect(feature.getRoomsNeedingSkipUpdate()[0].recommendedThreshold).toBe(25);

        feature.injectRecommendationBadges();
        const badge = cell.querySelector('.mwi-labyrinth-recommend');
        expect(badge.textContent).toBe('Rec: +25');
        expect(badge.title).toContain('Searched 15, plus your offset of +10');
    });

    test('a room with no threshold found stays without one whatever its offset', () => {
        const { feature, cell } = setup();
        feature.recommendations.set('/skills/enhancing', { threshold: null });
        feature.roomOffsets.set('/skills/enhancing', 10);

        expect(feature.getEffectiveRecommendation('/skills/enhancing')).toBeNull();
        expect(feature.getRoomsNeedingSkipUpdate()).toEqual([]);
        feature.injectRecommendationBadges();
        expect(cell.querySelector('.mwi-labyrinth-recommend').textContent).toBe('Rec: none');
    });

    test('typing an offset saves it, updates the Apply Skip count and needs no new search', () => {
        const { feature, cell } = setup();
        feature.getRoomOffsetsKey = () => 'labyrinthRecommendOffsets_1';
        feature.injectRecommendControls();
        feature.injectOffsetInputs(document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]'));
        const input = cell.querySelector('.mwi-labyrinth-offset');

        input.value = '10';
        input.dispatchEvent(new Event('change'));

        expect(feature.roomOffsets.get('/skills/enhancing')).toBe(10);
        expect(storage.setJSON).toHaveBeenCalledWith(
            'labyrinthRecommendOffsets_1',
            { '/skills/enhancing': 10 },
            'settings'
        );
        expect(feature.getEffectiveRecommendation('/skills/enhancing')).toBe(25);

        input.value = '0';
        input.dispatchEvent(new Event('change'));
        expect(feature.roomOffsets.has('/skills/enhancing')).toBe(false);
        expect(input.value).toBe('');
    });

    test('the offset box is not mistaken for a room being edited, and survives a redraw of the cell', () => {
        const { feature, cell } = setup();
        feature.injectOffsetInputs(document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]'));
        expect(cell.querySelectorAll('.mwi-labyrinth-offset')).toHaveLength(1);

        // Apply Skip refuses to start while a room's real threshold box is open; ours must not count
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        feature.applyNextRecommendedSkip();
        expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('already being edited'));
        warn.mockRestore();

        feature.injectOffsetInputs(document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]'));
        expect(cell.querySelectorAll('.mwi-labyrinth-offset')).toHaveLength(1);
    });
});

describe('Recommend badge says which limit stopped the next level', () => {
    function searchSkill({ maxSeconds, targetRate = 0.7 }) {
        const feature = new LabyrinthClearRate();
        feature.getEffectiveLevel = () => 100;
        // Win rate falls and time rises with the room level
        feature.computeSkillingClear = (_hrid, level) => ({
            clearChance: Math.max(0, 1 - (level - 100) / 100),
            expectedSeconds: level,
        });
        feature._recommendMaxSeconds = maxSeconds;
        const threshold = feature.findRecommendedThreshold('/skills/milking', targetRate);
        return { feature, threshold };
    }

    test('names the win rate when that is what the next level misses', () => {
        const { feature, threshold } = searchSkill({ maxSeconds: 0 });
        expect(threshold).toBe(31);
        expect(feature.recommendLimits.get('/skills/milking')).toBe('rate');
    });

    test('names the time when the time limit bites first', () => {
        const { feature, threshold } = searchSkill({ maxSeconds: 110 });
        expect(threshold).toBe(11);
        expect(feature.recommendLimits.get('/skills/milking')).toBe('time');
    });

    test('names the time when only the time is missed, and both when both are', () => {
        const { feature } = searchSkill({ maxSeconds: 125 });
        // 125 s allows up to level 125 (win rate 0.75 there), so the level above misses only the time
        expect(feature.recommendLimits.get('/skills/milking')).toBe('time');
        feature._recommendMaxSeconds = 130;
        expect(feature.getMissedLimit({ clearChance: 0.1, expectedSeconds: 500 }, 0.7)).toBe('both');
    });

    test('puts the reason in the badge hover, and nothing when no level above was tested', () => {
        const { feature } = searchSkill({ maxSeconds: 110 });
        const [cell] = buildAutomationTable([
            { roomHrid: '/skills/milking', isSkill: true, settingKey: 'labyrinthSkipMilking', currentValue: 5 },
        ]);
        feature.recommendations.set('/skills/milking', { threshold: 11 });

        feature.injectRecommendationBadges();
        expect(cell.querySelector('.mwi-labyrinth-recommend').title).toContain(
            '+12 would take longer than the max time'
        );

        feature.recommendLimits.clear();
        feature.injectRecommendationBadges();
        expect(cell.querySelector('.mwi-labyrinth-recommend').title).not.toContain('would');
    });
});
