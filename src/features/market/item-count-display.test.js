/* @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => true), getSettingValue: vi.fn((_key, fallback) => fallback) },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn(),
        off: vi.fn(),
        getInventory: vi.fn(() => []),
        getEquipment: vi.fn(() => new Map()),
    },
}));
vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: vi.fn(() => () => {}),
        onReady: vi.fn((_name, callback) => {
            callback();
            return () => {};
        }),
    },
}));

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import itemCountDisplay from './item-count-display.js';

function addPanel() {
    const container = document.createElement('div');
    container.className = 'MarketplacePanel_marketItems__test';
    container.innerHTML = '<div class="Item_clickable"><svg><use></use></svg></div>';
    Object.defineProperty(container.querySelector('use'), 'href', { value: { baseVal: '#iron_bar' } });
    document.body.append(container);
    return container;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    dataManager.getInventory.mockReturnValue([]);
    dataManager.getEquipment.mockReturnValue(new Map());
});
afterEach(() => {
    itemCountDisplay.disable();
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.replaceChildren();
});

test('inventory events outside the market need no timer or page scan, including after panel removal', () => {
    itemCountDisplay.initialize();
    const update = dataManager.on.mock.calls[0][1];
    const scan = vi.spyOn(document, 'querySelector');
    const scanAll = vi.spyOn(document, 'querySelectorAll');
    update();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(250);
    expect(scan).not.toHaveBeenCalled();
    expect(scanAll).not.toHaveBeenCalled();
    const panel = addPanel();
    domObserver.onClass.mock.calls[0][2](panel);
    expect(panel.querySelector('.mwi-item-count')).toBeTruthy();
    panel.remove();
    scan.mockClear();
    scanAll.mockClear();
    update();
    expect(scan).not.toHaveBeenCalled();
    expect(scanAll).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(dataManager.getInventory).toHaveBeenCalledTimes(1);
});

test('keeps stable counts in place, updates changed stacks and cancels pending work on disable', () => {
    const panel = addPanel();
    const tile = panel.firstElementChild;
    itemCountDisplay.initialize();
    const update = dataManager.on.mock.calls[0][1];
    expect(tile.style.opacity).toBe('0.25');
    dataManager.getInventory.mockReturnValue([
        { itemHrid: '/items/iron_bar', itemLocationHrid: '/item_locations/inventory', count: 3 },
    ]);
    dataManager.getEquipment.mockReturnValue(new Map([['slot', { itemHrid: '/items/iron_bar' }]]));
    update();
    vi.advanceTimersByTime(250);
    expect(tile.textContent).toBe('4');
    expect(tile.style.opacity).toBe('1');
    const observer = new MutationObserver(() => {});
    observer.observe(tile, { attributes: true, subtree: true, childList: true });
    update();
    vi.advanceTimersByTime(250);
    const records = observer.takeRecords();
    observer.disconnect();
    expect(records).toHaveLength(0);
    update();
    itemCountDisplay.disable();
    vi.advanceTimersByTime(250);
    expect(tile.querySelector('.mwi-item-count')).toBeNull();
});

test('finds a grid retagged in place under a market root mounted before observer readiness', () => {
    let ready;
    const unregister = vi.fn();
    domObserver.onReady.mockImplementationOnce((_name, callback) => {
        ready = callback;
        return unregister;
    });
    itemCountDisplay.initialize();
    const root = document.createElement('div');
    root.className = 'MarketplacePanel_marketplacePanel';
    const panel = addPanel();
    const panelClass = panel.className;
    panel.className = 'placeholder';
    root.append(panel);
    document.body.append(root);
    ready();
    expect(panel.querySelector('.mwi-item-count')).toBeNull();
    panel.className = panelClass;
    const update = dataManager.on.mock.calls[0][1];
    update();
    vi.advanceTimersByTime(250);
    expect(panel.querySelector('.mwi-item-count')).toBeTruthy();
    itemCountDisplay.disable();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(dataManager.off).toHaveBeenCalledExactlyOnceWith('items_updated', update);
});
