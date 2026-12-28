// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import combat from './combat-sim-ui.js';
import lab from './lab-sim-ui.js';
import dataManager from '../../core/data-manager.js';
import loadoutState from '../../core/loadout-state.js';
import * as runner from './combat-sim-runner.js';
import * as advisor from './upgrade-advisor.js';

afterEach(() => {
    combat.destroy();
    lab.destroy();
});

test.each(['_renderUpgradeResults', '_renderSkillingUpgradeResults'])(
    '%s sorts the current results only after a second run',
    (method) => {
        const container = document.createElement('div');
        const token = (description) => ({
            costType: 'token',
            candidate: { description },
            tokenCost: 10,
            winRateDelta: 0.1,
            clearRateDelta: 0.1,
        });
        lab[method]({ results: [token('old')] }, container);
        lab[method]({ results: [token('b'), token('a')] }, container);
        const changes = new MutationObserver(() => {});
        changes.observe(container, { childList: true });
        container.querySelector('[data-sort-key="desc"]').click();
        expect(changes.takeRecords()).toHaveLength(1);
        changes.disconnect();
        expect(
            Array.from(container.querySelectorAll('tbody tr td:first-child'), (el) => el.textContent.trim())
        ).toEqual(['a', 'b']);
    }
);

test('sim panels preserve their dedicated controls and stop tracking a drag after destroy', () => {
    lab.buildPanel();
    expect(lab.getSelectedCrates()).toEqual([
        '/items/expert_tea_crate',
        '/items/expert_coffee_crate',
        '/items/expert_food_crate',
    ]);
    lab.panel.querySelector('#mwi-labsim-tab-maxlevel').click();
    expect(lab.panel.querySelector('#mwi-labsim-maxlevel-content').style.display).toBe('flex');
    combat.buildPanel();
    expect(combat.panel.querySelector('#mwi-csim-seek-progress-text').textContent).toBe('0%');
    expect(combat.panel.querySelector('#mwi-csim-upgrade-progress-text').textContent).toBe('0 / 0');
    for (const ui of [combat, lab]) {
        ui.panel.querySelector('[style*="cursor: grab"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(ui.isDragging).toBe(true);
        ui.destroy();
        expect(ui.isDragging).toBe(false);
    }
});

test('a missing native Labyrinth loadout blocks both runs until a monster selects Current Gear', async () => {
    const previous = dataManager.characterData;
    try {
        dataManager.characterData = { characterSetting: { labyrinthLoadoutIronCyclops: 42, labyrinthLoadoutRat: 0 } };
        vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({ itemDetailMap: {}, actionDetailMap: {} });
        vi.spyOn(loadoutState, 'getSnapshotById').mockReturnValue(null);
        vi.spyOn(loadoutState, 'getAllSnapshots').mockReturnValue([]);
        vi.spyOn(loadoutState, 'getUsableSnapshotByName').mockReturnValue(null);
        const run = vi.spyOn(runner, 'runLabyrinthSimulation').mockRejectedValue(new Error('Cancelled'));
        const upgrade = vi.spyOn(advisor, 'runLabyrinthUpgradeAnalysis').mockResolvedValue({ results: [] });
        lab.buildPanel();
        const input = {
            hrid: 'other',
            equipment: {},
            abilities: [],
            food: [],
            drinks: [],
            houseRooms: {},
            attackLevel: 11,
        };
        lab._editor.openWithExternalDTO(input, 'Test');
        expect(input.hrid).toBe('other');
        lab._editor.getEditedDTOs().player1.attackLevel = 26;
        const monster = lab.panel.querySelector('#mwi-labsim-monster');
        monster.replaceChildren(new Option('Cyclops', '/monsters/iron_cyclops'), new Option('Rat', '/monsters/rat'));
        monster.dispatchEvent(new Event('change'));
        expect(lab._editor.getUnavailableLoadoutName()).toBe('Saved loadout #42');
        await lab._onSimulate();
        await lab._onUpgradeAnalyze();
        expect(run).not.toHaveBeenCalled();
        expect(upgrade).not.toHaveBeenCalled();
        expect(lab.panel.querySelector('#mwi-labsim-status').textContent).toContain('Saved loadout #42');
        monster.value = '/monsters/rat';
        monster.dispatchEvent(new Event('change'));
        expect(lab._editor.getUnavailableLoadoutName()).toBe('');
        await lab._onSimulate();
        await lab._onUpgradeAnalyze();
        expect(run.mock.calls[0][0]).toMatchObject({
            monsterHrid: '/monsters/rat',
            playerDTOs: [{ hrid: 'player1', attackLevel: 11 }],
        });
        expect(upgrade).toHaveBeenCalledTimes(1);
    } finally {
        dataManager.characterData = previous;
        vi.restoreAllMocks();
    }
});
