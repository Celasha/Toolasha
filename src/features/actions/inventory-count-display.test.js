// @vitest-environment jsdom

import { afterEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import { InventoryCountDisplay } from './inventory-count-display.js';

afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

describe('InventoryCountDisplay tile registration', () => {
    test('does not rebuild the inventory map when a registered tile is only reordered', async () => {
        const feature = new InventoryCountDisplay();
        const panel = document.createElement('div');
        panel.innerHTML = '<div class="SkillAction_name__test">Test Action</div>';
        document.body.appendChild(panel);

        vi.spyOn(feature, '_getActionHridFromTile').mockReturnValue('/actions/test_action');
        vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({
            type: '/action_types/crafting',
            outputItems: [{ itemHrid: '/items/test_item' }],
        });
        const inventorySpy = vi.spyOn(dataManager, 'getInventory').mockReturnValue([]);

        feature._injectTile(panel);
        const first = panel.querySelector('.mwi-inv-count-tile');
        await Promise.resolve(); // Let the per-batch inventory cache expire.
        feature._injectTile(panel);
        expect(panel.querySelector('.mwi-inv-count-tile')).toBe(first);

        expect(inventorySpy).toHaveBeenCalledTimes(1);
        expect(panel.querySelectorAll('.mwi-inv-count-tile')).toHaveLength(1);
    });
});

describe('InventoryCountDisplay level 100 gathering tiles', () => {
    test('counts the new material rather than the level 80 resource it also drops', () => {
        const feature = new InventoryCountDisplay();
        const panel = document.createElement('div');
        panel.innerHTML = '<div class="SkillAction_name__test">Ancient Arcane Tree</div>';
        document.body.appendChild(panel);

        vi.spyOn(feature, '_getActionHridFromTile').mockReturnValue('/actions/woodcutting/ancient_arcane_tree');
        vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({
            type: '/action_types/woodcutting',
            dropTable: [
                { itemHrid: '/items/arcane_log', dropRate: 1 },
                { itemHrid: '/items/ancient_log', dropRate: 0.1 },
            ],
        });
        vi.spyOn(dataManager, 'getInventory').mockReturnValue([
            { itemHrid: '/items/arcane_log', itemLocationHrid: '/item_locations/inventory', count: 66600 },
            { itemHrid: '/items/ancient_log', itemLocationHrid: '/item_locations/inventory', count: 42 },
        ]);

        feature._injectTile(panel);

        expect(panel.querySelector('.mwi-inv-count-tile').textContent).toBe('42');
    });
});

test('a batch of tiles shares one inventory scan and picks up later changes', async () => {
    const feature = new InventoryCountDisplay();
    vi.spyOn(feature, '_getActionHridFromTile').mockReturnValue('/actions/test_action');
    vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({
        type: '/action_types/crafting',
        outputItems: [{ itemHrid: '/items/test_item' }],
    });
    const item = { itemHrid: '/items/test_item', itemLocationHrid: '/item_locations/inventory', count: 42 };
    const inventory = vi.spyOn(dataManager, 'getInventory').mockReturnValue([item]);
    const addTile = () => {
        const panel = document.createElement('div');
        panel.innerHTML = '<div class="SkillAction_name">Test</div>';
        document.body.appendChild(panel);
        feature._injectTile(panel);
        return panel.querySelector('.mwi-inv-count-tile');
    };
    for (let i = 0; i < 50; i++) expect(addTile().textContent).toBe('42');
    expect(inventory).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    item.count = 43;
    expect(addTile().textContent).toBe('43');
    expect(inventory).toHaveBeenCalledTimes(2);
});
