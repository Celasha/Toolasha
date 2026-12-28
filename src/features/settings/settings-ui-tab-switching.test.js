// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../core/storage.js', () => ({
    default: { setJSON: vi.fn(async () => {}), getJSON: vi.fn(async () => null), get: vi.fn(async () => null) },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: { getCurrentCharacterId: vi.fn(() => 'char-1'), on: vi.fn() },
}));
vi.mock('../../core/settings-storage.js', () => ({
    default: { setSetting: vi.fn(async () => true), loadSettings: vi.fn() },
}));
vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => false),
        getSettingValue: vi.fn(() => false),
        setSetting: vi.fn(),
        setSettingValue: vi.fn(),
        applyColorSettings: vi.fn(),
    },
}));

import observer from '../../core/dom-observer.js';
import settingsStorage from '../../core/settings-storage.js';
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

describe('settings panel discovery', () => {
    function mounted() {
        const container = document.createElement('div');
        container.className = 'SettingsPanel_tabsComponentContainer__test';
        container.innerHTML = `
            <div class="MuiTabs-flexContainer"><button role="tab">Game</button></div>
            <div class="TabsComponent_tabPanelsContainer__test"><div class="TabPanel_tabPanel__test"></div></div>
        `;
        return container;
    }

    function delayNextRead() {
        let resolve;
        const pending = new Promise((done) => {
            resolve = done;
        });
        settingsStorage.loadSettings.mockReturnValueOnce(pending);
        return resolve;
    }

    beforeEach(() => {
        document.body.replaceChildren();
        settingsStorage.loadSettings.mockReset().mockResolvedValue({});
        vi.spyOn(settingsUI, 'createTabPanel').mockImplementation(() => {
            const panel = document.createElement('div');
            panel.id = 'toolasha-settings';
            panel.className = 'TabPanel_tabPanel__test';
            panel.style.display = 'none';
            return panel;
        });
        vi.spyOn(settingsUI, 'applyDisabledByState').mockImplementation(() => {});
        settingsUI.observeSettingsPanel();
    });

    afterEach(() => {
        settingsUI.cleanupDOM();
        settingsUI.settingsPanelCallbacks = [];
        observer.stop();
        vi.restoreAllMocks();
    });

    test('ignores unrelated page changes and catches late tabs, remount and removal during a settings read', async () => {
        const notify = vi.fn();
        const resolve = delayNextRead();
        settingsUI.onSettingsPanelAppear(notify);
        const initial = mounted();
        document.body.append(initial);
        observer.start();
        expect(notify).toHaveBeenCalledTimes(1);
        const replacement = mounted();
        initial.replaceWith(replacement);
        await Promise.resolve();
        resolve({});
        await Promise.resolve();
        await Promise.resolve();
        expect(initial.querySelector('#toolasha-settings-tab')).toBeNull();
        expect(replacement.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        notify.mockClear();
        const query = vi.spyOn(document, 'querySelector');
        const queryAll = vi.spyOn(document, 'querySelectorAll');
        document.body.append(document.createElement('span'));
        await Promise.resolve();
        expect(query).not.toHaveBeenCalled();
        expect(queryAll).not.toHaveBeenCalled();
        expect(notify).not.toHaveBeenCalled();
        replacement.querySelector('#toolasha-settings-tab').remove();
        await Promise.resolve();
        await Promise.resolve();
        expect(replacement.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        const late = mounted();
        const children = [...late.children];
        late.replaceChildren();
        replacement.replaceWith(late);
        await Promise.resolve();
        await Promise.resolve();
        late.append(...children);
        await Promise.resolve();
        await Promise.resolve();
        expect(late.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
    });

    test.each([false, true])('targets overlapping replacement tabs (pending read %s)', async (pending) => {
        const resolve = pending ? delayNextRead() : null;
        const initial = mounted();
        document.body.append(initial);
        observer.start();
        await Promise.resolve();
        expect(initial.querySelectorAll('#toolasha-settings-tab')).toHaveLength(pending ? 0 : 1);

        const replacement = mounted();
        document.body.append(replacement);
        await Promise.resolve();
        resolve?.({});
        await Promise.resolve();
        expect(replacement.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        expect(replacement.querySelectorAll('#toolasha-settings')).toHaveLength(1);
        expect(initial.querySelector('#toolasha-settings-tab, #toolasha-settings')).toBeNull();
        expect(settingsStorage.loadSettings).toHaveBeenCalledTimes(pending ? 1 : 2);

        initial.remove();
        await Promise.resolve();
        expect(document.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        expect(document.querySelectorAll('#toolasha-settings')).toHaveLength(1);
    });

    test('discards a pending read on cleanup even when its container remains connected', async () => {
        const tabs = mounted();
        document.body.append(tabs);
        const resolveOld = delayNextRead();
        const resolveNew = delayNextRead();
        observer.start();
        settingsUI.cleanupDOM();
        settingsUI.observeSettingsPanel();
        resolveOld({ stale: true });
        await Promise.resolve();
        expect(tabs.querySelector('#toolasha-settings-tab, #toolasha-settings')).toBeNull();
        resolveNew({ fresh: true });
        await Promise.resolve();
        expect(settingsUI.currentSettings).toEqual({ fresh: true });
        expect(tabs.querySelectorAll('#toolasha-settings')).toHaveLength(1);
    });

    test('clears an orphan panel when observation starts during an overlapping mount', async () => {
        const initial = mounted();
        const replacement = mounted();
        const orphan = document.createElement('div');
        orphan.id = 'toolasha-settings';
        replacement.lastElementChild.append(orphan);
        document.body.append(initial, replacement);
        observer.start();
        await Promise.resolve();
        expect(initial.querySelector('#toolasha-settings-tab')).toBeNull();
        expect(replacement.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        expect(replacement.querySelectorAll('#toolasha-settings')).toHaveLength(1);
        expect(orphan.isConnected).toBe(false);
    });

    test('restores a removed button without duplicating the settings panel or losing selection', async () => {
        const tabs = mounted();
        document.body.append(tabs);
        observer.start();
        await Promise.resolve();
        const button = tabs.querySelector('#toolasha-settings-tab');
        const panel = tabs.querySelector('#toolasha-settings');
        button.click();
        button.remove();
        await Promise.resolve();
        await Promise.resolve();

        expect(tabs.querySelectorAll('#toolasha-settings-tab')).toHaveLength(1);
        expect(tabs.querySelectorAll('#toolasha-settings')).toHaveLength(1);
        expect(tabs.querySelector('#toolasha-settings-tab').getAttribute('aria-selected')).toBe('true');
        expect(panel.style.display).toBe('block');
        const switches = vi.spyOn(panel.parentElement, 'querySelectorAll');
        tabs.querySelector('button[role="tab"]').click();
        expect(switches).toHaveBeenCalledTimes(1);
        expect(panel.style.display).toBe('none');
        settingsUI.cleanupDOM();
        tabs.querySelector('button[role="tab"]').click();
        expect(switches).toHaveBeenCalledTimes(1);
        expect(settingsUI.createTabPanel).toHaveBeenCalledTimes(1);
        expect(settingsStorage.loadSettings).toHaveBeenCalledTimes(1);
    });
});
