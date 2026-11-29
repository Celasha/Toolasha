// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../core/storage.js', () => ({
    default: { setJSON: vi.fn(async () => {}), getJSON: vi.fn(async () => null), get: vi.fn(async () => null) },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: { getCurrentCharacterId: vi.fn(() => 'char-1'), on: vi.fn() },
}));
vi.mock('../../core/settings-storage.js', () => ({
    default: { setSetting: vi.fn(async () => true) },
}));
vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => false),
        setSetting: vi.fn(),
        setSettingValue: vi.fn(),
        applyColorSettings: vi.fn(),
    },
}));

import settingsUI from './settings-ui.js';

function tab(label, selected) {
    const button = document.createElement('button');
    button.setAttribute('role', 'tab');
    button.textContent = label;
    button.setAttribute('aria-selected', String(selected));
    button.setAttribute('tabindex', selected ? '0' : '-1');
    if (selected) button.classList.add('Mui-selected');
    return button;
}

describe('SettingsUI tab switching', () => {
    let gameTabs;
    let toolashaTab;
    let marketplaceTab;
    let panels;

    beforeEach(() => {
        document.body.innerHTML = '';

        gameTabs = [tab('Game', true), tab('Account', false)];
        toolashaTab = tab('Toolasha', false);
        // A tab bar elsewhere on the page that the game keeps selected
        marketplaceTab = tab('Market Listings', true);

        panels = document.createElement('div');
        for (let i = 0; i < gameTabs.length; i++) panels.appendChild(document.createElement('div'));
        const toolashaPanel = document.createElement('div');
        panels.appendChild(toolashaPanel);

        document.body.append(...gameTabs, toolashaTab, marketplaceTab, panels);
        settingsUI.setupTabSwitching(toolashaTab, toolashaPanel, gameTabs, panels);
    });

    test('selecting the Toolasha tab deselects the settings tabs and selects Toolasha', () => {
        toolashaTab.click();

        expect(toolashaTab.getAttribute('aria-selected')).toBe('true');
        expect(toolashaTab.classList.contains('Mui-selected')).toBe(true);
        expect(gameTabs[0].getAttribute('aria-selected')).toBe('false');
        expect(gameTabs[0].classList.contains('Mui-selected')).toBe(false);
    });

    test('never touches the selected state of tabs outside the settings panel', () => {
        toolashaTab.click();
        gameTabs[1].click();

        expect(marketplaceTab.getAttribute('aria-selected')).toBe('true');
        expect(marketplaceTab.getAttribute('tabindex')).toBe('0');
        expect(marketplaceTab.classList.contains('Mui-selected')).toBe(true);
    });
});
