// @vitest-environment jsdom

import { afterEach, describe, expect, test, vi } from 'vitest';
import { CollectionNavigation } from './collection-navigation.js';

const mocks = vi.hoisted(() => ({ gameData: null }));

vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: vi.fn(() => mocks.gameData) },
}));

// Localized (non-English) display names, e.g. translations['/items/griffin_leather'] = '狮鹫皮革'.
const translations = vi.hoisted(() => ({}));

vi.mock('../../utils/game-i18n.js', () => ({
    getItemName: (hrid, fallback) => translations[hrid] ?? fallback,
}));

afterEach(() => {
    document.body.innerHTML = '';
    for (const key of Object.keys(translations)) {
        delete translations[key];
    }
});

describe('CollectionNavigation tile lifecycle', () => {
    test('disable removes tile listeners and restores tile state', () => {
        const feature = new CollectionNavigation();
        const tile = document.createElement('div');
        tile.className = 'Collection_tierGray__test';
        tile.style.cursor = 'default';
        tile.innerHTML = '<svg><use href="#test_item"></use></svg>';
        document.body.appendChild(tile);
        const showPopover = vi.spyOn(feature, 'showPopover').mockImplementation(() => {});

        feature.handleCollectionTile(tile);
        expect(tile.dataset.mwiCollectionNav).toBe('true');
        tile.click();
        expect(showPopover).toHaveBeenCalledTimes(1);

        feature.disable();
        tile.click();

        expect(showPopover).toHaveBeenCalledTimes(1);
        expect(tile.dataset.mwiCollectionNav).toBeUndefined();
        expect(tile.style.cursor).toBe('default');
        expect(feature.tileClickHandlers.size).toBe(0);
    });

    test('batches pruning across tile callbacks and rescans, including an empty panel', async () => {
        const feature = new CollectionNavigation();
        const panel = document.createElement('div');
        document.body.appendChild(panel);
        panel.innerHTML = '<div class="Collection_tierGray__test"></div>'.repeat(64);
        const prune = vi.spyOn(feature, 'pruneDetachedTileHandlers');

        for (const tile of panel.children) feature.handleCollectionTile(tile);
        feature.rescanGrayTiles(panel);
        await Promise.resolve();

        expect(prune).toHaveBeenCalledTimes(1);
        expect(feature.tileClickHandlers.size).toBe(64);
        const first = panel.firstChild;
        expect(first.dataset.mwiCollectionNav).toBe('true');
        panel.replaceChildren();
        feature.rescanGrayTiles(panel);
        await Promise.resolve();
        expect(feature.tileClickHandlers.size).toBe(0);
        expect(first.style.cursor).toBe('');
        expect(first.dataset.mwiCollectionNav).toBeUndefined();
        feature.disable();
    });

    test('watches the replacement panel after the first panel unmounts', async () => {
        const feature = new CollectionNavigation();
        const panel = document.createElement('div');
        document.body.appendChild(panel);
        feature.attachPanelObserver(panel);
        const replacement = document.createElement('div');
        panel.replaceWith(replacement);
        feature.attachPanelObserver(replacement);
        replacement.innerHTML = '<div class="Collection_tierGray__test"></div>';
        await Promise.resolve();

        expect(feature.tileClickHandlers.has(replacement.firstChild)).toBe(true);
        feature.disable();
    });

    test('prunes detached tile handler references', () => {
        const feature = new CollectionNavigation();
        const tile = document.createElement('div');
        tile.className = 'Collection_tierGray__test';
        tile.innerHTML = '<svg><use href="#test_item"></use></svg>';

        const show = vi.spyOn(feature, 'showPopover').mockImplementation(() => {});
        feature.handleCollectionTile(tile);
        expect(feature.tileClickHandlers.size).toBe(1);
        feature.pruneDetachedTileHandlers();
        tile.click();
        expect(show).not.toHaveBeenCalled();
        document.body.appendChild(tile);
        feature.handleCollectionTile(tile);
        tile.click();
        expect(show).toHaveBeenCalledTimes(1);
        feature.disable();
    });

    test('retries incomplete tooltip markup without duplicating buttons', () => {
        const feature = new CollectionNavigation();
        mocks.gameData = { itemDetailMap: { '/items/milk': { name: 'Milk' } } };
        const tip = document.createElement('div');
        tip.innerHTML = '<div class="Collection_actionMenu"></div>';
        feature.handleTooltip(tip);
        tip.insertAdjacentHTML('beforeend', '<span class="Collection_name">Milk</span>');
        feature.handleTooltip(tip);
        feature.handleTooltip(tip);
        expect(tip.querySelectorAll('button')).toHaveLength(2);
    });
});

describe('localized name lookup', () => {
    test('extractItemHridFromName resolves localized names and ★ → (R) refined variants', () => {
        mocks.gameData = {
            itemDetailMap: {
                '/items/griffin_leather': { name: 'Griffin Leather' },
                '/items/griffin_bulwark_r': { name: 'Griffin Bulwark (R)' },
            },
        };
        translations['/items/griffin_leather'] = '狮鹫皮革';
        translations['/items/griffin_bulwark_r'] = '狮鹫壁垒 (R)';

        const feature = new CollectionNavigation();
        expect(feature.extractItemHridFromName('狮鹫皮革')).toBe('/items/griffin_leather');
        expect(feature.extractItemHridFromName('Griffin Leather')).toBe('/items/griffin_leather');
        // zh renders refined items with ★ while the data name carries "(R)".
        expect(feature.extractItemHridFromName('狮鹫壁垒 ★')).toBe('/items/griffin_bulwark_r');
        expect(feature.extractItemHridFromName('Griffin Bulwark ★')).toBe('/items/griffin_bulwark_r');
    });
});
