// @vitest-environment jsdom

import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: { onSettingChange: vi.fn(), getSetting: () => true },
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { register: () => vi.fn() } }));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getItemDetails: vi.fn((hrid) => ({
            equipmentDetail: { levelRequirements: [{ level: hrid === '/items/a' ? 10 : 20 }] },
        })),
    },
}));

const { default: display } = await import('./equipment-level-display.js');
const { default: dataManager } = await import('../../core/data-manager.js');

afterEach(() => {
    display.disable();
    document.body.replaceChildren();
});

test('a warm scan reads only the sprite per unchanged icon and still detects a reused node', () => {
    document.body.innerHTML = `<div class="Item_itemContainer__x7kH1">
        <div class="Item_item__2De2O Item_clickable__3viV6"><svg><use href="#a"></use></svg></div>
        <div class="Item_item__2De2O Item_clickable__3viV6">
            <svg><use href="#a"></use></svg><div class="Item_name__2C42x"></div>
        </div>
    </div>`;
    display.initialize();
    expect(document.querySelectorAll('.script_itemLevel')).toHaveLength(1);
    const icon = document.querySelector('.Item_clickable__3viV6');
    expect(icon.textContent).toBe('10');
    const select = vi.spyOn(icon, 'querySelector');
    display.addItemLevels();
    expect(select.mock.calls).toEqual([['use']]);
    icon.querySelector('use').setAttribute('href', '#b');
    display.addItemLevels();
    expect(icon.textContent).toBe('20');
});

test('retries missing details and restores overlays after registry cleanup', () => {
    document.body.innerHTML =
        '<div class="Item_itemContainer__x7kH1"><div class="Item_item__2De2O Item_clickable__3viV6"><svg><use href="#a"></use></svg></div></div>';
    dataManager.getItemDetails.mockReturnValueOnce(null);
    display.initialize();
    expect(document.querySelector('.script_itemLevel')).toBeNull();
    display.addItemLevels();
    expect(document.querySelector('.script_itemLevel').textContent).toBe('10');
    display.cleanup();
    expect(document.querySelector('.script_itemLevel')).toBeNull();
    display.initialize();
    expect(document.querySelectorAll('.script_itemLevel')).toHaveLength(1);
});
