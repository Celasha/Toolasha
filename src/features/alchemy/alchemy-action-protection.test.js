// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import protection from './alchemy-action-protection.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';

const EQUIPMENT = '/item_categories/equipment';

function renderPanel(enhancementText) {
    document.body.innerHTML = `
        <div class="AlchemyPanel_tabsComponentContainer__x"><div role="tab" aria-selected="true">Decompose</div></div>
        <div class="SkillActionDetail_alchemyComponent__x">
            <div class="SkillActionDetail_itemRequirements__x">
                <div class="Item_itemContainer__x">
                    <svg><use href="/sprite.svg#cheese_sword"></use></svg>
                    <div class="Item_enhancementLevel__x">${enhancementText}</div>
                </div>
            </div>
            <div class="SkillActionDetail_buttonsContainer__x"><button>Start</button></div>
        </div>`;
    return document.querySelector('button');
}

// A blocked click has its default action cancelled
function isBlocked(button) {
    return !button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

describe('Alchemy action protection: enhanced items only', () => {
    let stored;

    beforeEach(() => {
        vi.useFakeTimers();
        stored = { alchemyProtectedCategories: { decompose: [EQUIPMENT] } };
        vi.spyOn(config, 'getSetting').mockReturnValue(true);
        vi.spyOn(dataManager, 'getCurrentCharacterId').mockReturnValue('1');
        vi.spyOn(dataManager, 'getItemDetails').mockReturnValue({ categoryHrid: EQUIPMENT });
        vi.spyOn(dataManager, 'getInitClientData').mockReturnValue(null);
        vi.spyOn(storage, 'getJSON').mockImplementation(async (key) => stored[key.replace(/_1$/, '')] ?? null);
    });

    afterEach(() => {
        protection.cleanup();
        document.body.innerHTML = '';
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('saves first-run defaults immediately before enabling protection', async () => {
        stored = {};
        let release;
        const save = vi.spyOn(storage, 'setJSON').mockImplementation(
            () =>
                new Promise((resolve) => {
                    release = resolve;
                })
        );
        const registrations = vi.spyOn(document, 'addEventListener');
        const initializing = protection.initialize();
        await Promise.resolve();
        expect(save).toHaveBeenCalledWith(
            'alchemyProtectedCategories_1',
            { coinify: [], decompose: [], transmute: [] },
            'settings',
            true
        );
        expect(registrations).not.toHaveBeenCalledWith('click', expect.any(Function), true);
        release(true);
        await initializing;
        expect(registrations).toHaveBeenCalledWith('click', expect.any(Function), true);
    });

    it('protects unenhanced items when the option is off', async () => {
        await protection.initialize();
        expect(isBlocked(renderPanel(''))).toBe(true);
    });

    it('lets unenhanced items through when the option is on', async () => {
        stored.alchemyProtectedEnhancedOnly = { decompose: [EQUIPMENT] };
        await protection.initialize();
        expect(isBlocked(renderPanel(''))).toBe(false);
    });

    it('still protects enhanced items when the option is on', async () => {
        stored.alchemyProtectedEnhancedOnly = { decompose: [EQUIPMENT] };
        await protection.initialize();
        expect(isBlocked(renderPanel('+5'))).toBe(true);
    });
});
