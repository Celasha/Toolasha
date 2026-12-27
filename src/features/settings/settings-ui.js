/**
 * Settings UI Module
 * Injects Toolasha settings tab into the game's settings panel
 * Based on MWITools Extended approach
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import {
    settingsGroups,
    resolveSettingDefault,
    resolveTemplateItems,
    resolveTemplateVariableLabel,
    resolveTemplateVariableDescription,
} from '../../core/settings-schema.js';
import settingsStorage from '../../core/settings-storage.js';
import storage from '../../core/storage.js';
import settingsCSS from './settings-styles.css?raw';
import marketAPI from '../../api/marketplace.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import scrollSimulatorUI from '../combat/scroll-simulator-ui.js';
import ironCowMode, { IRON_COW_SETTINGS } from './iron-cow-mode.js';
import { getDetectedGearSettings, getEnhancingParams } from '../../utils/enhancement-config.js';
import { getItemName } from '../../utils/game-i18n.js';
import pformancePanel from '../dev/pformance-panel.js';
import { isSteamClient, openSupportGift, SUPPORT_CHARACTER_NAME } from './support-gift.js';
import {
    getCustomPriceOverrides,
    getCustomPriceOverridesAsync,
    setCustomPriceOverride,
    removeCustomPriceOverride,
    initCustomPriceOverrides,
} from './custom-price-overrides.js';
import { localizeDecimal } from '../../utils/formatters.js';

const COLLAPSED_GROUPS_KEY = 'toolasha_collapsedGroups';

/**
 * Normalize typed hex color text to lowercase #rrggbb.
 * Accepts an optional leading '#' and 3- or 6-digit forms.
 * @param {string} text - Raw user input
 * @returns {string|null} Normalized color, or null if invalid
 */
export function normalizeHexColor(text) {
    const hex = String(text ?? '')
        .trim()
        .replace(/^#/, '')
        .toLowerCase();
    if (/^[0-9a-f]{3}$/.test(hex)) {
        return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
        return `#${hex}`;
    }
    return null;
}

/**
 * Clamp a number setting to the min/max declared on its input (empty/absent bounds are ignored).
 * @param {number} value
 * @param {string|number|null|undefined} min - The input's min attribute
 * @param {string|number|null|undefined} max - The input's max attribute
 * @returns {number}
 */
export function clampToInputRange(value, min, max) {
    const lower = min === '' || min == null ? NaN : Number(min);
    const upper = max === '' || max == null ? NaN : Number(max);
    let result = value;
    if (!Number.isNaN(lower) && result < lower) result = lower;
    if (!Number.isNaN(upper) && result > upper) result = upper;
    return result;
}

class SettingsUI {
    constructor() {
        this.config = config;
        this.settingsPanel = null;
        this.settingsObserver = null;
        this.settingsObserverCleanup = null;
        this.currentSettings = {};
        this.isInjecting = false; // Guard against concurrent injection
        this.characterSwitchHandler = null; // Store listener reference to prevent duplicates
        this.settingsPanelCallbacks = []; // Callbacks to run when settings panel appears
        this.timerRegistry = createTimerRegistry();
        this.collapsedGroups = new Set();
    }

    /**
     * Initialize the settings UI
     */
    async initialize() {
        // Inject CSS styles (check if already injected)
        if (!document.getElementById('toolasha-settings-styles')) {
            this.injectStyles();
        }

        // Load custom price overrides cache
        await initCustomPriceOverrides();

        // Load current settings
        this.currentSettings = await settingsStorage.loadSettings();

        // Load collapsed groups state
        const savedCollapsed = await storage.get(COLLAPSED_GROUPS_KEY, 'settings', []);
        this.collapsedGroups = new Set(Array.isArray(savedCollapsed) ? savedCollapsed : []);

        // Set up handler for character switching (ONLY if not already registered)
        if (!this.characterSwitchHandler) {
            this.characterSwitchHandler = () => {
                this.handleCharacterSwitch();
            };
            dataManager.on('character_initialized', this.characterSwitchHandler);
        }

        // Wait for game's settings panel to load
        this.observeSettingsPanel();
    }

    /**
     * Register a callback to be called when settings panel appears
     * @param {Function} callback - Function to call when settings panel is detected
     */
    onSettingsPanelAppear(callback) {
        if (typeof callback === 'function') {
            this.settingsPanelCallbacks.push(callback);
        }
    }

    /**
     * Handle character switch
     * Clean up old observers and re-initialize for new character's settings panel
     */
    handleCharacterSwitch() {
        // Clean up old DOM references and observers (but keep listener registered)
        this.cleanupDOM();

        // Wait for settings panel to stabilize before re-observing
        const reobserveTimeout = setTimeout(() => {
            this.observeSettingsPanel();
        }, 500);
        this.timerRegistry.registerTimeout(reobserveTimeout);
    }

    /**
     * Cleanup DOM elements and observers only (internal cleanup during character switch)
     */
    cleanupDOM() {
        this.timerRegistry.clearAll();

        // Stop observer
        if (this.settingsObserver) {
            this.settingsObserver.disconnect();
            this.settingsObserver = null;
        }

        if (this.settingsObserverCleanup) {
            this.settingsObserverCleanup();
            this.settingsObserverCleanup = null;
        }

        // Remove settings tab
        const tab = document.querySelector('#toolasha-settings-tab');
        if (tab) {
            tab.remove();
        }

        // Remove settings panel
        const panel = document.querySelector('#toolasha-settings');
        if (panel) {
            panel.remove();
        }

        // Clear state
        this.settingsPanel = null;
        this.currentSettings = {};
        this.isInjecting = false;

        // Intentionally does NOT call config.clearSettingsCache() here. This method runs from
        // the character_initialized listener (see initialize() below), independently of and
        // unsynchronized with feature-registry.js's authoritative character-switch lifecycle,
        // which owns clearing the cache on character_switching and reloading it on
        // character_switched. A second, uncoordinated clearSettingsCache() call from this path
        // has no reload of its own to repair it, and — depending on whether config.loadSettings()
        // happens to resolve via a real async storage round trip or a microtask-only fast path
        // (e.g. storage.js's !this.db fallback during a dropped IndexedDB connection) — could
        // land after feature-registry's reload has already repopulated settingsMap, wiping it
        // back to {} with nothing left to restore it. This module's own DOM rebuild
        // (injectSettingsTab()) already re-reads fresh settings via settingsStorage.loadSettings()
        // independent of config.settingsMap, so clearing config's cache here was never required
        // for this module's own correctness — only feature-registry.js should own that cache.
    }

    /**
     * Inject CSS styles into page
     */
    injectStyles() {
        const styleEl = document.createElement('style');
        styleEl.id = 'toolasha-settings-styles';
        styleEl.textContent = settingsCSS;
        document.head.appendChild(styleEl);
    }

    /**
     * Observe for game's settings panel
     * Uses MutationObserver to detect when settings panel appears
     */
    observeSettingsPanel() {
        // Wait for DOM to be ready before observing
        const startObserver = () => {
            if (!document.body) {
                const observerDelay = setTimeout(startObserver, 10);
                this.timerRegistry.registerTimeout(observerDelay);
                return;
            }

            const onMutation = (_mutations) => {
                // Look for the settings tabs container
                const tabsContainer = document.querySelector('div[class*="SettingsPanel_tabsComponentContainer"]');

                if (tabsContainer) {
                    // Check if our tab already exists before injecting
                    if (!tabsContainer.querySelector('#toolasha-settings-tab')) {
                        this.injectSettingsTab();
                    }

                    // Call registered callbacks for other features
                    this.settingsPanelCallbacks.forEach((callback) => {
                        try {
                            callback();
                        } catch (error) {
                            console.error('[Toolasha Settings] Callback error:', error);
                        }
                    });

                    // Keep observer running - panel might be removed/re-added if user navigates away and back
                }
            };

            // Observe the main game panel for changes
            const gamePanel = document.querySelector('div[class*="GamePage_gamePanel"]');
            if (gamePanel) {
                this.settingsObserverCleanup = createMutationWatcher(gamePanel, onMutation, {
                    childList: true,
                    subtree: true,
                });
            } else {
                // Fallback: observe entire body if game panel not found (Firefox timing issue)
                console.warn('[Toolasha Settings] Could not find game panel, observing body instead');
                this.settingsObserverCleanup = createMutationWatcher(document.body, onMutation, {
                    childList: true,
                    subtree: true,
                });
            }

            // Store observer reference (for compatibility with existing cleanup path)
            this.settingsObserver = null;

            // Also check immediately in case settings is already open
            const existingTabsContainer = document.querySelector('div[class*="SettingsPanel_tabsComponentContainer"]');
            if (existingTabsContainer && !existingTabsContainer.querySelector('#toolasha-settings-tab')) {
                this.injectSettingsTab();

                // Call registered callbacks for other features
                this.settingsPanelCallbacks.forEach((callback) => {
                    try {
                        callback();
                    } catch (error) {
                        console.error('[Toolasha Settings] Callback error:', error);
                    }
                });
            }
        };

        startObserver();
    }

    /**
     * Inject Toolasha settings tab into game's settings panel
     */
    async injectSettingsTab() {
        // Guard against concurrent injection
        if (this.isInjecting) {
            return;
        }
        this.isInjecting = true;

        try {
            // Find tabs container (MWIt-E approach)
            const tabsComponentContainer = document.querySelector('div[class*="SettingsPanel_tabsComponentContainer"]');

            if (!tabsComponentContainer) {
                console.warn('[Toolasha Settings] Could not find tabsComponentContainer');
                return;
            }

            // Find the MUI tabs flexContainer
            const tabsContainer = tabsComponentContainer.querySelector('[class*="MuiTabs-flexContainer"]');
            const tabPanelsContainer = tabsComponentContainer.querySelector(
                '[class*="TabsComponent_tabPanelsContainer"]'
            );

            if (!tabsContainer || !tabPanelsContainer) {
                console.warn('[Toolasha Settings] Could not find tabs or panels container');
                return;
            }

            // Check if already injected
            if (tabsContainer.querySelector('#toolasha-settings-tab')) {
                return;
            }

            // Reload current settings from storage to ensure latest values
            this.currentSettings = await settingsStorage.loadSettings();

            // Get existing tabs for reference
            const existingTabs = Array.from(tabsContainer.querySelectorAll('button[role="tab"]'));

            // Create new tab button
            const tabButton = this.createTabButton();

            // Create tab panel
            const tabPanel = this.createTabPanel();

            // Setup tab switching
            this.setupTabSwitching(tabButton, tabPanel, existingTabs, tabPanelsContainer);

            // Append to DOM
            tabsContainer.appendChild(tabButton);
            tabPanelsContainer.appendChild(tabPanel);

            // Apply disabled state now that elements are in the document
            this.applyDisabledByState();

            // Populate auto-detected values if auto-detect is already on
            if (config.getSettingValue('enhanceSim_autoDetect', false)) {
                this.populateEnhanceSimFromDetection();
            }

            // Store reference
            this.settingsPanel = tabPanel;
        } catch (error) {
            console.error('[Toolasha Settings] Error during tab injection:', error);
        } finally {
            // Always reset the guard flag
            this.isInjecting = false;
        }
    }

    /**
     * Create tab button
     * @returns {HTMLElement} Tab button element
     */
    createTabButton() {
        const button = document.createElement('button');
        button.id = 'toolasha-settings-tab';
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', 'false');
        button.setAttribute('tabindex', '-1');
        button.className = 'MuiButtonBase-root MuiTab-root MuiTab-textColorPrimary';
        button.style.minWidth = '90px';

        const span = document.createElement('span');
        span.className = 'MuiTab-wrapper';
        span.textContent = t('settings.tabLabel');

        button.appendChild(span);

        return button;
    }

    /**
     * Create tab panel with all settings
     * @returns {HTMLElement} Tab panel element
     */
    createTabPanel() {
        const panel = document.createElement('div');
        panel.id = 'toolasha-settings';
        panel.className = 'TabPanel_tabPanel__tXMJF TabPanel_hidden__26UM3';
        panel.setAttribute('role', 'tabpanel');
        panel.style.display = 'none';

        // Create settings card
        const card = document.createElement('div');
        card.className = 'toolasha-settings-card';
        card.id = 'toolasha-settings-content';

        // Support line, above everything else
        this.addSupportNotice(card);

        // Add search box
        this.addSearchBox(card);

        // Add Iron Cow mode toggle banner
        this.addIronCowToggle(card);

        // Generate settings from config
        this.generateSettings(card);

        // Add utility buttons
        this.addUtilityButtons(card);

        // Add refresh notice
        this.addRefreshNotice(card);

        panel.appendChild(card);

        // Add change listener
        card.addEventListener('change', (e) => this.handleSettingChange(e));

        // Add click listener for template edit buttons
        card.addEventListener('click', (e) => {
            if (e.target.classList.contains('toolasha-template-edit-btn')) {
                const settingId = e.target.dataset.settingId;
                this.openTemplateEditor(settingId);
            }
            if (e.target.classList.contains('toolasha-text-vars-btn')) {
                const settingId = e.target.dataset.settingId;
                this.openTextVariablesHelper(settingId);
            }
            if (e.target.classList.contains('toolasha-custom-price-edit-btn')) {
                this.openCustomPriceOverridesEditor();
            }
            if (e.target.classList.contains('toolasha-scroll-defaults-btn')) {
                scrollSimulatorUI.openDefaultsPopup();
            }
        });

        return panel;
    }

    /**
     * Generate all settings UI from config
     * @param {HTMLElement} container - Container element
     */
    generateSettings(container) {
        for (const [groupKey, group] of Object.entries(settingsGroups)) {
            // Create collapsible group container
            const groupContainer = document.createElement('div');
            groupContainer.className = 'toolasha-settings-group';
            groupContainer.dataset.group = groupKey;

            // Add section header with collapse toggle
            const header = document.createElement('h3');
            header.className = 'toolasha-settings-group-header';
            header.innerHTML = `
                <span class="collapse-icon">▼</span>
                <span class="icon">${group.icon}</span>
                ${t(`settingsSchema.groups.${groupKey}.title`)}
            `;
            // Bind toggleGroup method to this instance
            header.addEventListener('click', this.toggleGroup.bind(this, groupContainer));

            // Create content container for this group
            const content = document.createElement('div');
            content.className = 'toolasha-settings-group-content';

            // Add computed stats summary for enhancement simulator group
            if (groupKey === 'enhancementSimulator') {
                const summary = document.createElement('div');
                summary.id = 'enhanceSim-stats-summary';
                summary.style.cssText =
                    'padding:8px 12px; margin-bottom:8px; background:#1a1a2e; border:1px solid #333; border-radius:4px; font-size:12px; color:#aaa; line-height:1.6;';
                summary.innerHTML = this.buildEnhanceSimSummaryHTML();
                content.appendChild(summary);
            }

            // Add settings in this group
            for (const [settingId, settingDef] of Object.entries(group.settings)) {
                if (settingDef.hidden) continue;
                const settingEl = this.createSettingElement(settingId, settingDef);
                content.appendChild(settingEl);
            }

            // Skip groups with no visible settings (all hidden or group is empty)
            if (content.children.length === 0) continue;

            groupContainer.appendChild(header);
            groupContainer.appendChild(content);

            if (this.collapsedGroups.has(groupKey)) {
                groupContainer.classList.add('collapsed');
            }

            container.appendChild(groupContainer);
        }
    }

    /**
     * Apply disabled/greyed-out state for settings controlled by a parent checkbox
     * Reads disabledBy from schema and applies opacity + pointer-events
     */
    applyDisabledByState() {
        for (const group of Object.values(settingsGroups)) {
            for (const [settingId, settingDef] of Object.entries(group.settings)) {
                if (!settingDef.disabledBy) continue;

                const parentEntry = this.config.settingsMap[settingDef.disabledBy];
                const parentValue = parentEntry?.isTrue ?? false;
                const settingEl = document.querySelector(`.toolasha-setting[data-setting-id="${settingId}"]`);
                if (!settingEl) continue;

                if (parentValue) {
                    settingEl.style.opacity = '0.4';
                    settingEl.style.pointerEvents = 'none';
                } else {
                    settingEl.style.opacity = '';
                    settingEl.style.pointerEvents = '';
                }
            }
        }

        // Iron Cow locking pass
        const ironCowActive = ironCowMode.isEnabled();
        for (const id of IRON_COW_SETTINGS) {
            const el = document.querySelector(`.toolasha-setting[data-setting-id="${id}"]`);
            if (!el) continue;
            if (ironCowActive) {
                el.style.opacity = '0.35';
                el.style.pointerEvents = 'none';
                el.dataset.ironCowLocked = 'true';
            } else if (el.dataset.ironCowLocked) {
                delete el.dataset.ironCowLocked;
                el.style.opacity = '';
                el.style.pointerEvents = '';
            }
        }
    }

    /**
     * Setup collapse icons for parent settings (settings that have dependents)
     * @param {HTMLElement} container - Settings container
     */
    /**
     * Toggle group collapse/expand
     * @param {HTMLElement} groupContainer - Group container element
     */
    toggleGroup(groupContainer) {
        groupContainer.classList.toggle('collapsed');
        const groupKey = groupContainer.dataset.group;
        if (groupContainer.classList.contains('collapsed')) {
            this.collapsedGroups.add(groupKey);
        } else {
            this.collapsedGroups.delete(groupKey);
        }
        storage.set(COLLAPSED_GROUPS_KEY, [...this.collapsedGroups], 'settings');
    }

    /**
     * Create a single setting UI element
     * @param {string} settingId - Setting ID
     * @param {Object} settingDef - Setting definition
     * @returns {HTMLElement} Setting element
     */
    createSettingElement(settingId, settingDef) {
        const div = document.createElement('div');
        div.className = 'toolasha-setting';
        div.dataset.settingId = settingId;
        div.dataset.type = settingDef.type || 'checkbox';

        // Add not-implemented class for red text
        if (settingDef.notImplemented) {
            div.classList.add('not-implemented');
        }

        // Create label container
        const labelContainer = document.createElement('div');
        labelContainer.className = 'toolasha-setting-label-container';
        labelContainer.style.display = 'flex';
        labelContainer.style.alignItems = 'center';
        labelContainer.style.flex = '1';
        labelContainer.style.gap = '6px';

        // Create label
        const label = document.createElement('span');
        label.className = 'toolasha-setting-label';
        label.textContent = t(`settingsSchema.settings.${settingId}.label`);

        // Add help text if present
        if (settingDef.help) {
            const help = document.createElement('span');
            help.className = 'toolasha-setting-help';
            help.textContent = t(`settingsSchema.settings.${settingId}.help`);
            label.appendChild(help);
        }

        labelContainer.appendChild(label);

        // Create input
        const inputHTML = this.generateSettingInput(settingId, settingDef);
        const inputContainer = document.createElement('div');
        inputContainer.className = 'toolasha-setting-input';
        inputContainer.innerHTML = inputHTML;

        div.appendChild(labelContainer);
        div.appendChild(inputContainer);

        return div;
    }

    /**
     * Generate input HTML for a setting
     * @param {string} settingId - Setting ID
     * @param {Object} settingDef - Setting definition
     * @returns {string} Input HTML
     */
    generateSettingInput(settingId, settingDef) {
        const currentSetting = this.currentSettings[settingId];
        const type = settingDef.type || 'checkbox';

        switch (type) {
            case 'checkbox': {
                const checked = currentSetting?.isTrue ?? settingDef.default ?? false;
                return `
                    <input type="checkbox" id="${settingId}" ${checked ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer; accent-color:#6b9fff;">
                `;
            }

            case 'text': {
                let value = currentSetting?.value ?? settingDef.default ?? '';
                // Migrate old template array format (previously type:'template') to plain string
                if (Array.isArray(value)) {
                    value = value.map((item) => (item.type === 'variable' ? item.key : (item.value ?? ''))).join('');
                } else if (typeof value === 'string' && value.startsWith('[')) {
                    try {
                        const arr = JSON.parse(value);
                        if (Array.isArray(arr)) {
                            value = arr
                                .map((item) => (item.type === 'variable' ? item.key : (item.value ?? '')))
                                .join('');
                        }
                    } catch {
                        /* leave as-is */
                    }
                }
                const hasVars = settingDef.templateVariables?.length > 0;
                const input = `
                    <input type="text"
                        id="${settingId}"
                        class="toolasha-text-input"
                        value="${String(value).replace(/"/g, '&quot;')}"
                        placeholder="${settingDef.placeholder || ''}">
                `;
                if (!hasVars) return input;
                return `
                    <div style="display:flex; gap:6px; align-items:center;">
                        ${input}
                        <button type="button"
                            class="toolasha-text-vars-btn"
                            data-setting-id="${settingId}"
                            style="
                                background: #4a7c59;
                                border: 1px solid #5a8c69;
                                border-radius: 4px;
                                padding: 6px 12px;
                                color: #e0e0e0;
                                cursor: pointer;
                                font-size: 13px;
                                white-space: nowrap;
                                flex-shrink: 0;
                            ">
                            ${t('settings.editTemplateButton')}
                        </button>
                    </div>
                `;
            }

            case 'template': {
                // Stored value is a JSON string of template items (legacy early
                // builds stored a raw array) — normalize before serializing into
                // the hidden input so the editor reads back the same items.
                const items =
                    resolveTemplateItems(currentSetting?.value) ??
                    resolveTemplateItems(resolveSettingDefault(settingDef)) ??
                    [];
                const jsonValue = JSON.stringify(items);
                const escapedValue = jsonValue.replace(/"/g, '&quot;');

                return `
                    <input type="hidden"
                        id="${settingId}"
                        value="${escapedValue}">
                    <button type="button"
                        class="toolasha-template-edit-btn"
                        data-setting-id="${settingId}"
                        style="
                            background: #4a7c59;
                            border: 1px solid #5a8c69;
                            border-radius: 4px;
                            padding: 6px 12px;
                            color: #e0e0e0;
                            cursor: pointer;
                            font-size: 13px;
                            white-space: nowrap;
                            transition: all 0.2s;
                        ">
                        ${t('settings.editTemplateButton')}
                    </button>
                `;
            }

            case 'number': {
                const value = currentSetting?.value ?? settingDef.default ?? 0;
                return `
                    <input type="number"
                        id="${settingId}"
                        class="toolasha-number-input"
                        value="${value}"
                        min="${settingDef.min ?? ''}"
                        max="${settingDef.max ?? ''}"
                        step="${settingDef.step ?? '1'}">
                `;
            }

            case 'select': {
                const value = currentSetting?.value ?? settingDef.default ?? '';
                const options =
                    typeof settingDef.options === 'function' ? settingDef.options() : settingDef.options || [];
                const optionsHTML = options
                    .map((option) => {
                        const optValue = typeof option === 'object' ? option.value : option;
                        const optLabel = typeof option === 'object' ? option.label : option;
                        // Dynamic option labels (e.g. saved loadout names) have no locale entry;
                        // Toolasha's t() returns the key itself when untranslated, so fall back to
                        // the raw label. '' values resolve via the conventional `_empty` key.
                        const optionKey = `settingsSchema.settings.${settingId}.options.${optValue === '' ? '_empty' : optValue}`;
                        const translated = t(optionKey);
                        let translatedLabel = translated === optionKey ? optLabel : translated;
                        if (translatedLabel.endsWith(' (Unavailable)')) {
                            translatedLabel =
                                translatedLabel.slice(0, -' (Unavailable)'.length) +
                                t('settingsSchema.selectUnavailableSuffix');
                        }
                        const selected = optValue === value ? 'selected' : '';
                        return `<option value="${optValue}" ${selected}>${translatedLabel}</option>`;
                    })
                    .join('');

                return `
                    <select id="${settingId}" class="toolasha-select-input">
                        ${optionsHTML}
                    </select>
                `;
            }

            case 'color': {
                const value = currentSetting?.value ?? settingDef.value ?? settingDef.default ?? '#000000';
                return `
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <input type="color"
                            id="${settingId}"
                            class="toolasha-color-input"
                            value="${value}">
                        <input type="text"
                            id="${settingId}_text"
                            class="toolasha-color-text-input"
                            value="${value}"
                            maxlength="7"
                            spellcheck="false"
                            style="width: 80px; padding: 4px; background: #2a2a2a; color: white; border: 1px solid #555; border-radius: 3px;">
                    </div>
                `;
            }

            case 'enhanceGear': {
                const val = currentSetting?.value ?? settingDef.default ?? { enabled: true, level: 0 };
                const enabled = val.enabled ?? true;
                const tier = val.tier || '';
                const level = val.level ?? 0;
                const hasTiers = settingDef.tiers && settingDef.tiers.length > 0;
                const checkedMeansAuto = settingDef.checkedMeansAuto || false;

                // Inputs disabled when: gear unchecked (not equipped) OR checkedMeansAuto and checked
                const inputsDisabled = checkedMeansAuto ? enabled : !enabled;
                const disabledStyle = inputsDisabled ? 'opacity:0.4; pointer-events:none;' : '';

                let tierHTML = '';
                if (hasTiers) {
                    const options = settingDef.tiers
                        .map((tierOpt) => {
                            const tierKey = `settingsSchema.tierLabels.${tierOpt.value}`;
                            const tierTranslated = t(tierKey);
                            const tierLabel = tierTranslated === tierKey ? tierOpt.label : tierTranslated;
                            return `<option value="${tierOpt.value}" ${tierOpt.value === tier ? 'selected' : ''}>${tierLabel}</option>`;
                        })
                        .join('');
                    tierHTML = `<select id="${settingId}_tier" class="toolasha-select-input" style="width:100px; font-size:12px; padding:2px 4px; ${disabledStyle}">${options}</select>`;
                }

                return `
                    <div style="display:flex; align-items:center; gap:6px;" data-checked-means-auto="${checkedMeansAuto}">
                        <input type="checkbox" id="${settingId}_enabled" ${enabled ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;">
                        ${tierHTML}
                        <input type="number" id="${settingId}_level" value="${level}" min="0" max="20" style="width:48px; background:#1a1a2e; color:#e0e0e0; border:1px solid #444; border-radius:3px; padding:2px 4px; font-size:12px; text-align:center; ${disabledStyle}">
                    </div>
                `;
            }

            case 'slider': {
                const value = currentSetting?.value ?? settingDef.default ?? 0;
                return `
                    <div style="display: flex; align-items: center; gap: 12px; width: 100%;">
                        <input type="range"
                            id="${settingId}"
                            class="toolasha-slider-input"
                            value="${value}"
                            min="${settingDef.min ?? 0}"
                            max="${settingDef.max ?? 1}"
                            step="${settingDef.step ?? 0.01}"
                            style="flex: 1;">
                        <span id="${settingId}_value" class="toolasha-slider-value" style="min-width: 50px; color: #aaa; font-size: 0.9em;">${value}</span>
                    </div>
                `;
            }

            case 'customPriceOverrides': {
                const overrides = getCustomPriceOverrides();
                const count = Object.keys(overrides).length;
                return `
                    <input type="hidden"
                        id="${settingId}"
                        value="">
                    <button type="button"
                        class="toolasha-custom-price-edit-btn"
                        data-setting-id="${settingId}"
                        style="
                            background: #4a7c59;
                            border: 1px solid #5a8c69;
                            border-radius: 4px;
                            padding: 6px 12px;
                            color: #e0e0e0;
                            cursor: pointer;
                            font-size: 13px;
                            white-space: nowrap;
                            transition: all 0.2s;
                        ">
                        ${t('settings.manageOverridesButton', { count })}
                    </button>
                `;
            }

            case 'checkboxWithButton': {
                const checkedCwb = currentSetting?.isTrue ?? settingDef.default ?? false;
                const btnLabel = settingDef.buttonLabel ?? t('settings.configureButtonDefault');
                return `
                    <div style="display:flex; align-items:center; gap:8px;">
                        <button type="button"
                            class="toolasha-scroll-defaults-btn"
                            data-setting-id="${settingId}"
                            style="
                                background: #4a7c59;
                                border: 1px solid #5a8c69;
                                border-radius: 4px;
                                padding: 4px 10px;
                                color: #e0e0e0;
                                cursor: pointer;
                                font-size: 12px;
                                white-space: nowrap;
                            ">
                            ${btnLabel}
                        </button>
                        <input type="checkbox"
                            id="${settingId}"
                            ${checkedCwb ? 'checked' : ''}
                            style="width:18px; height:18px; cursor:pointer;">
                    </div>
                `;
            }

            default:
                return `<span style="color: red;">${t('settings.unknownSettingType', { type })}</span>`;
        }
    }

    /**
     * Add the one-line "support Toolasha" notice. Its button opens the game's gift window with the
     * name filled in, or copies the name if the window can't be opened. Steam sells no gifts, so
     * the line has no button there.
     * @param {HTMLElement} container - Container element
     */
    addSupportNotice(container) {
        const notice = document.createElement('div');
        notice.className = 'toolasha-support-notice';
        notice.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px;';

        const text = document.createElement('span');
        text.textContent = t('settings.supportNotice', { name: SUPPORT_CHARACTER_NAME });
        notice.appendChild(text);

        if (!isSteamClient()) {
            const giftBtn = document.createElement('button');
            giftBtn.textContent = t('settings.supportSendGift');
            giftBtn.className = 'toolasha-utility-button';
            giftBtn.addEventListener('click', async () => {
                if (openSupportGift()) return;
                try {
                    await navigator.clipboard.writeText(SUPPORT_CHARACTER_NAME);
                    giftBtn.textContent = t('settings.supportNameCopied');
                } catch (error) {
                    console.error('[SettingsUI] Failed to copy the character name:', error);
                }
            });
            notice.appendChild(giftBtn);
        }

        container.appendChild(notice);
    }

    /**
     * Add search box to filter settings
     * @param {HTMLElement} container - Container element
     */
    addSearchBox(container) {
        const searchContainer = document.createElement('div');
        searchContainer.className = 'toolasha-search-container';
        searchContainer.style.cssText = `
            margin-bottom: 20px;
            display: flex;
            gap: 8px;
            align-items: center;
        `;

        // Search input
        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'toolasha-search-input';
        searchInput.placeholder = t('settings.searchPlaceholder');
        searchInput.style.cssText = `
            flex: 1;
            padding: 8px 12px;
            background: #2a2a2a;
            color: white;
            border: 1px solid #555;
            border-radius: 4px;
            font-size: 14px;
        `;

        // Clear button
        const clearButton = document.createElement('button');
        clearButton.textContent = t('settings.clearButton');
        clearButton.className = 'toolasha-search-clear';
        clearButton.style.cssText = `
            padding: 8px 16px;
            background: #444;
            color: white;
            border: 1px solid #555;
            border-radius: 4px;
            cursor: pointer;
            font-size: 14px;
        `;
        clearButton.style.display = 'none'; // Hidden by default

        // Filter function
        const filterSettings = (query) => {
            const lowerQuery = query.toLowerCase().trim();

            // If query is empty, show everything
            if (!lowerQuery) {
                // Show all settings
                document.querySelectorAll('.toolasha-setting').forEach((setting) => {
                    setting.style.display = 'flex';
                });
                // Show all groups
                document.querySelectorAll('.toolasha-settings-group').forEach((group) => {
                    group.style.display = 'block';
                });
                clearButton.style.display = 'none';
                return;
            }

            clearButton.style.display = 'block';

            // Filter settings
            document.querySelectorAll('.toolasha-settings-group').forEach((group) => {
                let visibleCount = 0;

                group.querySelectorAll('.toolasha-setting').forEach((setting) => {
                    const label = setting.querySelector('.toolasha-setting-label')?.textContent || '';
                    const help = setting.querySelector('.toolasha-setting-help')?.textContent || '';
                    const searchText = (label + ' ' + help).toLowerCase();

                    if (searchText.includes(lowerQuery)) {
                        setting.style.display = 'flex';
                        visibleCount++;
                    } else {
                        setting.style.display = 'none';
                    }
                });

                // Hide group if no visible settings
                if (visibleCount === 0) {
                    group.style.display = 'none';
                } else {
                    group.style.display = 'block';
                }
            });
        };

        // Input event listener
        searchInput.addEventListener('input', (e) => {
            filterSettings(e.target.value);
        });

        // Clear button event listener
        clearButton.addEventListener('click', () => {
            searchInput.value = '';
            filterSettings('');
            searchInput.focus();
        });

        searchContainer.appendChild(searchInput);
        searchContainer.appendChild(clearButton);
        container.appendChild(searchContainer);
    }

    /**
     * Add utility buttons (Reset, Export, Import, Fetch Prices)
     * @param {HTMLElement} container - Container element
     */
    addUtilityButtons(container) {
        const buttonsDiv = document.createElement('div');
        buttonsDiv.className = 'toolasha-utility-buttons';

        // Sync button (at top - most important)
        const syncBtn = document.createElement('button');
        syncBtn.textContent = t('settings.copySettingsToOthersButton');
        syncBtn.className = 'toolasha-utility-button toolasha-sync-button';
        syncBtn.addEventListener('click', () => this.handleSync());

        // Fetch Latest Prices button
        const fetchPricesBtn = document.createElement('button');
        fetchPricesBtn.textContent = t('settings.fetchPricesButton');
        fetchPricesBtn.className = 'toolasha-utility-button toolasha-fetch-prices-button';
        fetchPricesBtn.addEventListener('click', () => this.handleFetchPrices(fetchPricesBtn));

        // Reset button
        const resetBtn = document.createElement('button');
        resetBtn.textContent = t('settings.resetButton');
        resetBtn.className = 'toolasha-utility-button';
        resetBtn.addEventListener('click', () => this.handleReset());

        // Export button
        const exportBtn = document.createElement('button');
        exportBtn.textContent = t('settings.exportButton');
        exportBtn.className = 'toolasha-utility-button';
        exportBtn.addEventListener('click', () => this.handleExport());

        // Import button
        const importBtn = document.createElement('button');
        importBtn.textContent = t('settings.importButton');
        importBtn.className = 'toolasha-utility-button';
        importBtn.addEventListener('click', () => this.handleImport());

        // All Off button
        const allOffBtn = document.createElement('button');
        allOffBtn.textContent = t('settings.allOffButton');
        allOffBtn.className = 'toolasha-utility-button';
        allOffBtn.addEventListener('click', () => this.handleAllOff(restoreBtn));

        // Restore button (only shown when an All Off snapshot exists)
        const restoreBtn = document.createElement('button');
        restoreBtn.textContent = t('settings.restoreButton');
        restoreBtn.className = 'toolasha-utility-button';
        restoreBtn.style.display = 'none';
        restoreBtn.addEventListener('click', () => this.handleRestore(restoreBtn));

        // Show restore immediately if a snapshot already exists from a prior All Off
        this._getAllOffSnapshotKey().then((key) =>
            storage.getJSON(key, 'settings', null).then((snap) => {
                if (snap) restoreBtn.style.display = '';
            })
        );

        buttonsDiv.appendChild(syncBtn);
        buttonsDiv.appendChild(fetchPricesBtn);
        buttonsDiv.appendChild(allOffBtn);
        buttonsDiv.appendChild(restoreBtn);
        buttonsDiv.appendChild(resetBtn);
        buttonsDiv.appendChild(exportBtn);
        buttonsDiv.appendChild(importBtn);

        const pformanceBtn = document.createElement('button');
        pformanceBtn.textContent = t('settings.pformanceButton');
        pformanceBtn.className = 'toolasha-utility-button';
        pformanceBtn.addEventListener('click', () => pformancePanel.show());
        buttonsDiv.appendChild(pformanceBtn);

        container.appendChild(buttonsDiv);
    }

    /**
     * Add refresh notice
     * @param {HTMLElement} container - Container element
     */
    addRefreshNotice(container) {
        const notice = document.createElement('div');
        notice.className = 'toolasha-refresh-notice';
        notice.textContent = t('settings.refreshNotice');
        container.appendChild(notice);
    }

    /**
     * Setup tab switching functionality
     * @param {HTMLElement} tabButton - Toolasha tab button
     * @param {HTMLElement} tabPanel - Toolasha tab panel
     * @param {HTMLElement[]} existingTabs - Existing tab buttons
     * @param {HTMLElement} tabPanelsContainer - Tab panels container
     */
    setupTabSwitching(tabButton, tabPanel, existingTabs, tabPanelsContainer) {
        const switchToTab = (targetButton, targetPanel) => {
            // Hide all panels
            const allPanels = tabPanelsContainer.querySelectorAll('[class*="TabPanel_tabPanel"]');
            allPanels.forEach((panel) => {
                panel.style.display = 'none';
                panel.classList.add('TabPanel_hidden__26UM3');
            });

            // Deactivate this panel's own tabs only. Every other tab bar on the page (Marketplace, chat,
            // inventory) belongs to the game, which will not repaint a selection stripped from it.
            const allButtons = [...existingTabs, tabButton];
            allButtons.forEach((btn) => {
                btn.setAttribute('aria-selected', 'false');
                btn.setAttribute('tabindex', '-1');
                btn.classList.remove('Mui-selected');
            });

            // Activate target
            targetButton.setAttribute('aria-selected', 'true');
            targetButton.setAttribute('tabindex', '0');
            targetButton.classList.add('Mui-selected');
            targetPanel.style.display = 'block';
            targetPanel.classList.remove('TabPanel_hidden__26UM3');

            // Update title
            const titleEl = document.querySelector('[class*="SettingsPanel_title"]');
            if (titleEl) {
                if (targetButton.id === 'toolasha-settings-tab') {
                    const ver = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).Toolasha?.version || '';
                    titleEl.textContent = t('settings.toolashaTabTitle', { version: ver });
                } else {
                    titleEl.textContent = t('settings.nativeSettingsTabTitle');
                }
            }
        };

        // Click handler for Toolasha tab
        tabButton.addEventListener('click', () => {
            switchToTab(tabButton, tabPanel);
        });

        // Click handlers for existing tabs
        existingTabs.forEach((existingTab, index) => {
            existingTab.addEventListener('click', () => {
                const correspondingPanel = tabPanelsContainer.children[index];
                if (correspondingPanel) {
                    switchToTab(existingTab, correspondingPanel);
                }
            });
        });
    }

    /**
     * Handle setting change
     * @param {Event} event - Change event
     */
    async handleSettingChange(event) {
        let input = event.target;
        if (!input.id) return;

        // Typed hex box: validate, then route through the color picker so the normal color path saves it
        if (input.classList.contains('toolasha-color-text-input')) {
            const picker = document.getElementById(input.id.replace(/_text$/, ''));
            if (!picker) return;
            const normalized = normalizeHexColor(input.value);
            if (!normalized) {
                input.value = picker.value;
                return;
            }
            picker.value = normalized;
            input = picker;
        }

        let settingId = input.id;

        // Block changes to locked settings while Iron Cow mode is active
        if (ironCowMode.isEnabled() && IRON_COW_SETTINGS.has(settingId)) return;
        const settingEl = input.closest('.toolasha-setting');
        const type = settingEl?.dataset.type || 'checkbox';
        const isCheckboxType = type === 'checkbox' || type === 'checkboxWithButton';

        // Handle enhanceGear compound inputs
        if (type === 'enhanceGear') {
            // The real setting ID is on the container element
            settingId = settingEl?.dataset.settingId;
            if (!settingId) return;

            const enabledEl = document.getElementById(`${settingId}_enabled`);
            const tierEl = document.getElementById(`${settingId}_tier`);
            const levelEl = document.getElementById(`${settingId}_level`);

            const value = {
                enabled: enabledEl?.checked ?? true,
                tier: tierEl?.value || '',
                level: parseInt(levelEl?.value, 10) || 0,
            };

            // Update disabled state on sub-inputs
            const container = enabledEl?.parentElement;
            const checkedMeansAuto = container?.dataset.checkedMeansAuto === 'true';
            const inputsDisabled = checkedMeansAuto ? value.enabled : !value.enabled;
            const style = inputsDisabled ? 'opacity:0.4; pointer-events:none;' : '';
            if (tierEl)
                tierEl.style.cssText =
                    tierEl.style.cssText.replace(/opacity:[^;]*;?\s*pointer-events:[^;]*;?/g, '') + style;
            if (levelEl)
                levelEl.style.cssText =
                    levelEl.style.cssText.replace(/opacity:[^;]*;?\s*pointer-events:[^;]*;?/g, '') + style;

            await settingsStorage.setSetting(settingId, value);
            if (!this.currentSettings[settingId]) this.currentSettings[settingId] = {};
            this.currentSettings[settingId].value = value;
            this.config.setSettingValue(settingId, value);
            this.updateEnhanceSimSummary();
            return;
        }

        let value;

        // Get value based on type
        if (isCheckboxType) {
            value = input.checked;
        } else if (type === 'number' || type === 'slider') {
            value = parseFloat(input.value) || 0;
            if (type === 'number') {
                // Typed values bypass the input's min/max attributes, so enforce them here and
                // show the user the value that was actually saved.
                value = clampToInputRange(value, input.min, input.max);
                input.value = String(value);
            }
            // Update the slider value display if it's a slider
            if (type === 'slider') {
                const valueDisplay = document.getElementById(`${settingId}_value`);
                if (valueDisplay) {
                    valueDisplay.textContent = value;
                }
            }
        } else if (type === 'color') {
            value = input.value;
            // Update the text display
            const textInput = document.getElementById(`${settingId}_text`);
            if (textInput) {
                textInput.value = value;
            }
        } else {
            value = input.value;
        }

        // Save to storage
        await settingsStorage.setSetting(settingId, value);

        // Update local cache immediately
        if (!this.currentSettings[settingId]) {
            this.currentSettings[settingId] = {};
        }
        if (isCheckboxType) {
            this.currentSettings[settingId].isTrue = value;
        } else {
            this.currentSettings[settingId].value = value;
        }

        // Update config module (for backward compatibility)
        if (isCheckboxType) {
            this.config.setSetting(settingId, value);
        } else {
            this.config.setSettingValue(settingId, value);
        }

        // Apply color settings immediately if this is a color setting
        if (type === 'color') {
            this.config.applyColorSettings();
        }

        // Update disabled state for dependent settings
        if (isCheckboxType) {
            this.applyDisabledByState();

            // When enhanceSim_autoDetect is toggled, manage gear input display
            if (settingId === 'enhanceSim_autoDetect') {
                if (value) {
                    this.populateEnhanceSimFromDetection();
                } else {
                    this.restoreEnhanceSimSavedValues();
                }
                this.updateEnhanceSimSummary();
            }
        }

        // Update enhancement sim summary if any enhance setting changed
        if (settingId.startsWith('enhanceSim_')) {
            this.updateEnhanceSimSummary();
        }
    }

    /**
     * Populate enhancement sim gear inputs with auto-detected values from character data.
     * Saves current values first so they can be restored when toggling off.
     */
    populateEnhanceSimFromDetection() {
        const detected = getDetectedGearSettings();
        if (!detected) return;

        // Save current input values before overwriting
        this._enhanceSimSavedValues = {};

        for (const [settingId, value] of Object.entries(detected)) {
            if (value && typeof value === 'object' && 'enabled' in value) {
                // Compound gear setting
                const enabledEl = document.getElementById(`${settingId}_enabled`);
                const tierEl = document.getElementById(`${settingId}_tier`);
                const levelEl = document.getElementById(`${settingId}_level`);

                // Save current state
                this._enhanceSimSavedValues[settingId] = {
                    enabled: enabledEl?.checked ?? true,
                    tier: tierEl?.value || '',
                    level: levelEl?.value || '0',
                };

                // Apply detected values
                if (enabledEl) enabledEl.checked = value.enabled;
                if (tierEl && value.tier) tierEl.value = value.tier;
                if (levelEl) levelEl.value = value.level;
            } else {
                // Simple setting (checkbox or value)
                const el = document.getElementById(settingId);
                if (!el) continue;

                if (typeof value === 'boolean') {
                    this._enhanceSimSavedValues[settingId] = el.checked;
                    el.checked = value;
                } else {
                    this._enhanceSimSavedValues[settingId] = el.value;
                    el.value = value;
                }
            }
        }
    }

    /**
     * Restore previously saved enhancement sim values when auto-detect is toggled off.
     */
    restoreEnhanceSimSavedValues() {
        if (!this._enhanceSimSavedValues) return;

        for (const [settingId, saved] of Object.entries(this._enhanceSimSavedValues)) {
            if (saved && typeof saved === 'object' && 'enabled' in saved) {
                // Compound gear setting
                const enabledEl = document.getElementById(`${settingId}_enabled`);
                const tierEl = document.getElementById(`${settingId}_tier`);
                const levelEl = document.getElementById(`${settingId}_level`);

                if (enabledEl) enabledEl.checked = saved.enabled;
                if (tierEl) tierEl.value = saved.tier;
                if (levelEl) levelEl.value = saved.level;
            } else if (typeof saved === 'boolean') {
                const el = document.getElementById(settingId);
                if (el) el.checked = saved;
            } else {
                const el = document.getElementById(settingId);
                if (el) el.value = saved;
            }
        }

        this._enhanceSimSavedValues = null;
    }

    /**
     * Build HTML for the enhancement sim computed stats summary.
     * @returns {string} HTML string
     */
    buildEnhanceSimSummaryHTML() {
        try {
            const params = getEnhancingParams();
            const fmt = (v) => (typeof v === 'number' ? localizeDecimal(v.toFixed(2).replace(/\.?0+$/, '')) : v);
            return `
                <span style="color:#6b9fff; font-weight:bold;">${t('settings.enhanceSimStatsHeader')}</span><br>
                ${t('settings.enhanceSimEffectiveLevel')} <span style="color:#e0e0e0;">${fmt(params.enhancingLevel)}</span> &nbsp;|&nbsp;
                ${t('settings.enhanceSimToolSuccess')} <span style="color:#e0e0e0;">${fmt(params.toolBonus)}%</span> &nbsp;|&nbsp;
                ${t('settings.enhanceSimSpeed')} <span style="color:#e0e0e0;">${fmt(params.speedBonus)}%</span><br>
                ${t('settings.enhanceSimDrinkConc')} <span style="color:#e0e0e0;">${fmt((params.guzzlingBonus - 1) * 100)}%</span> &nbsp;|&nbsp;
                ${t('settings.enhanceSimRareFind')} <span style="color:#e0e0e0;">${fmt(params.rareFindBonus)}%</span> &nbsp;|&nbsp;
                ${t('settings.enhanceSimExperience')} <span style="color:#e0e0e0;">${fmt(params.experienceBonus)}%</span>
            `;
        } catch {
            return `<span style="color:#666;">${t('settings.enhanceSimStatsUnavailable')}</span>`;
        }
    }

    /**
     * Update the enhancement sim stats summary in place.
     */
    updateEnhanceSimSummary() {
        const el = document.getElementById('enhanceSim-stats-summary');
        if (el) {
            el.innerHTML = this.buildEnhanceSimSummaryHTML();
        }
    }

    /**
     * Handle sync settings to all characters
     */
    async handleSync() {
        const knownCharacters = await this.config.getKnownCharacters();
        const currentId = String(dataManager.getCurrentCharacterId() || '');
        const others = knownCharacters.filter((c) => c.id !== currentId);

        if (others.length === 0) {
            alert(t('settings.onlyOneCharacterAlert'));
            return;
        }

        // Build a small modal with checkboxes for each character
        const overlay = document.createElement('div');
        overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;`;

        const dialog = document.createElement('div');
        dialog.style.cssText = `background:#1a1a2e;border:1px solid rgba(74,158,255,0.5);border-radius:10px;padding:20px;min-width:280px;font-family:'Segoe UI',sans-serif;color:#e0e0e0;`;

        const title = document.createElement('div');
        title.style.cssText = `font-size:14px;font-weight:700;color:#4a9eff;margin-bottom:12px;`;
        title.textContent = t('settings.copySettingsToTitle');
        dialog.appendChild(title);

        const checkboxes = others.map((char) => {
            const row = document.createElement('label');
            row.style.cssText = `display:flex;align-items:center;gap:8px;padding:6px 0;cursor:pointer;`;
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = true;
            cb.value = char.id;
            const nameSpan = document.createElement('span');
            nameSpan.textContent =
                char.name !== char.id ? char.name : t('settings.characterFallbackName', { id: char.id });
            // The end of the ID tells apart characters that share a name
            const idSpan = document.createElement('span');
            idSpan.style.cssText = 'color:#777;font-size:11px;';
            idSpan.textContent = `…${char.id.slice(-4)}`;
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.textContent = '×';
            removeBtn.title = t('settings.removeCharacterTooltip');
            removeBtn.style.cssText =
                'margin-left:auto;background:transparent;border:none;color:#888;font-size:16px;line-height:1;cursor:pointer;padding:0 4px;';
            removeBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (
                    !confirm(
                        t('settings.removeCharacterConfirm', { name: nameSpan.textContent, suffix: idSpan.textContent })
                    )
                ) {
                    return;
                }
                if (await this.config.removeKnownCharacter(char.id)) row.remove();
            });
            row.appendChild(cb);
            row.appendChild(nameSpan);
            row.appendChild(idSpan);
            row.appendChild(removeBtn);
            dialog.appendChild(row);
            return cb;
        });

        const btnRow = document.createElement('div');
        btnRow.style.cssText = `display:flex;gap:8px;margin-top:16px;justify-content:flex-end;`;

        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = t('settings.cancelButton');
        cancelBtn.style.cssText = `padding:6px 14px;border:1px solid #555;background:transparent;color:#aaa;border-radius:4px;cursor:pointer;`;

        const copyBtn = document.createElement('button');
        copyBtn.textContent = t('settings.copySettingsConfirmButton');
        copyBtn.style.cssText = `padding:6px 14px;background:#4a9eff;border:none;color:#fff;border-radius:4px;cursor:pointer;font-weight:600;`;

        btnRow.appendChild(cancelBtn);
        btnRow.appendChild(copyBtn);
        dialog.appendChild(btnRow);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        const close = () => overlay.remove();
        cancelBtn.addEventListener('click', close);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });

        copyBtn.addEventListener('click', async () => {
            const selected = checkboxes.filter((cb) => cb.isConnected && cb.checked).map((cb) => cb.value);
            if (selected.length === 0) {
                close();
                return;
            }
            close();
            const result = await this.config.syncSettingsToAllCharacters(selected);
            if (result.success) {
                alert(t('settings.syncSuccessAlert', { count: result.count }));
            } else {
                alert(t('settings.syncFailureAlert', { error: result.error || t('settings.unknownErrorFallback') }));
            }
        });
    }

    /**
     * Handle fetch latest prices
     * @param {HTMLElement} button - Button element for state updates
     */
    async handleFetchPrices(button) {
        // Disable button and show loading state
        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = t('settings.fetchingStatus');

        try {
            // Clear cache and fetch fresh data
            const result = await marketAPI.clearCacheAndRefetch();

            if (result) {
                // Success - clear listing price display cache to force re-render
                document.querySelectorAll('.mwi-listing-prices-set').forEach((table) => {
                    table.classList.remove('mwi-listing-prices-set');
                });

                // Show success state
                button.textContent = t('settings.updatedStatus');
                button.style.backgroundColor = '#00ff00';
                button.style.color = '#000';

                // Reset button after 2 seconds
                const resetSuccessTimeout = setTimeout(() => {
                    button.textContent = originalText;
                    button.style.backgroundColor = '';
                    button.style.color = '';
                    button.disabled = false;
                }, 2000);
                this.timerRegistry.registerTimeout(resetSuccessTimeout);
            } else {
                // Failed - show error state
                button.textContent = t('settings.failedStatus');
                button.style.backgroundColor = '#ff0000';

                // Reset button after 3 seconds
                const resetFailureTimeout = setTimeout(() => {
                    button.textContent = originalText;
                    button.style.backgroundColor = '';
                    button.disabled = false;
                }, 3000);
                this.timerRegistry.registerTimeout(resetFailureTimeout);
            }
        } catch (error) {
            console.error('[SettingsUI] Fetch prices failed:', error);

            // Show error state
            button.textContent = t('settings.errorStatus');
            button.style.backgroundColor = '#ff0000';

            // Reset button after 3 seconds
            const resetErrorTimeout = setTimeout(() => {
                button.textContent = originalText;
                button.style.backgroundColor = '';
                button.disabled = false;
            }, 3000);
            this.timerRegistry.registerTimeout(resetErrorTimeout);
        }
    }

    /**
     * Handle reset to defaults
     */
    async handleReset() {
        if (!confirm(t('settings.resetConfirm'))) {
            return;
        }

        await settingsStorage.resetToDefaults();
        await this.config.resetToDefaults();

        alert(t('settings.resetDoneAlert'));
        window.location.reload();
    }

    /**
     * Handle export settings
     */
    async handleExport() {
        const json = await settingsStorage.exportSettings();

        // Create download
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `toolasha-settings-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    /**
     * Handle import settings
     */
    async handleImport() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';

        input.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            try {
                const text = await file.text();
                const result = await settingsStorage.importSettings(text);

                if (result) {
                    alert(t('settings.importSuccessAlert', { imported: result.imported, skipped: result.skipped }));
                    window.location.reload();
                } else {
                    alert(t('settings.importFailedFormatAlert'));
                }
            } catch (error) {
                console.error('[Toolasha Settings] Import error:', error);
                alert(t('settings.importFailedAlert'));
            }
        });

        input.click();
    }

    /**
     * Returns the per-character storage key for the All Off snapshot.
     * @returns {Promise<string>}
     */
    async _getAllOffSnapshotKey() {
        const cid = dataManager.getCurrentCharacterId?.();
        return cid ? `toolasha_allOffSnapshot_${cid}` : 'toolasha_allOffSnapshot';
    }

    /**
     * Handle All Off — snapshots all checkbox values then sets them all to false.
     * @param {HTMLElement} restoreBtn
     */
    async handleAllOff(restoreBtn) {
        const snapshot = {};
        for (const group of Object.values(settingsGroups)) {
            for (const [id, def] of Object.entries(group.settings)) {
                const type = def.type || 'checkbox';
                if (type !== 'checkbox' && type !== 'checkboxWithButton') continue;
                if (id === 'ironCow_enabled') continue;
                const entry = this.config.settingsMap[id];
                if (!entry) continue;
                snapshot[id] = entry.isTrue ?? false;
            }
        }
        const key = await this._getAllOffSnapshotKey();
        await storage.setJSON(key, snapshot, 'settings', true);

        for (const id of Object.keys(snapshot)) {
            this.config.setSetting(id, false);
            if (this.currentSettings[id]) {
                this.currentSettings[id].isTrue = false;
            }
        }

        this._syncAllCheckboxInputs();
        this.applyDisabledByState();
        restoreBtn.style.display = '';
    }

    /**
     * Handle Restore — restores checkbox values from the All Off snapshot.
     * @param {HTMLElement} restoreBtn
     */
    async handleRestore(restoreBtn) {
        const key = await this._getAllOffSnapshotKey();
        const snapshot = await storage.getJSON(key, 'settings', null);
        if (!snapshot) return;

        for (const [id, value] of Object.entries(snapshot)) {
            const entry = this.config.settingsMap[id];
            if (!entry) continue;
            this.config.setSetting(id, value);
            if (this.currentSettings[id]) {
                this.currentSettings[id].isTrue = value;
            }
        }
        await storage.delete(key, 'settings');

        this._syncAllCheckboxInputs();
        this.applyDisabledByState();
        restoreBtn.style.display = 'none';
    }

    /**
     * Syncs all checkbox DOM inputs to match their current config values.
     * Used after bulk changes (All Off / Restore).
     */
    _syncAllCheckboxInputs() {
        for (const group of Object.values(settingsGroups)) {
            for (const [id, def] of Object.entries(group.settings)) {
                const type = def.type || 'checkbox';
                if (type !== 'checkbox' && type !== 'checkboxWithButton') continue;
                const entry = this.config.settingsMap[id];
                if (!entry) continue;
                const input = document.querySelector(
                    `.toolasha-setting[data-setting-id="${id}"] input[type="checkbox"]`
                );
                if (input) input.checked = entry.isTrue ?? false;
            }
        }
    }

    /**
     * Open variable-helper popup for freeform text settings with templateVariables.
     * @param {string} settingId - Setting ID
     */
    openTextVariablesHelper(settingId) {
        const setting = this.findSettingDef(settingId);
        if (!setting?.templateVariables?.length) return;

        const textInput = document.getElementById(settingId);
        if (!textInput) return;

        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed;
            top: 0; left: 0;
            width: 100%; height: 100%;
            background: rgba(0,0,0,0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        const modal = document.createElement('div');
        modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 500px;
            width: 90%;
            color: #e0e0e0;
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 16px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
        header.innerHTML = `
            <h3 style="margin:0; color:#e0e0e0;">${t('settings.editTemplateButton')}</h3>
            <button style="background:none; border:none; color:#e0e0e0; font-size:32px; cursor:pointer; padding:0; line-height:1;">×</button>
        `;
        header.querySelector('button').onclick = () => overlay.remove();

        const textareaLabel = document.createElement('p');
        textareaLabel.style.cssText = 'margin: 0 0 8px; font-size:13px; color:#9ca3af;';
        textareaLabel.textContent = t('settings.messageTextLabel');

        const textarea = document.createElement('textarea');
        textarea.value = textInput.value;
        textarea.style.cssText = `
            width: 100%;
            box-sizing: border-box;
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            color: #e0e0e0;
            font-size: 13px;
            padding: 8px;
            resize: vertical;
            min-height: 80px;
            margin-bottom: 16px;
            font-family: monospace;
        `;

        const varsLabel = document.createElement('p');
        varsLabel.style.cssText = 'margin: 0 0 8px; font-size:13px; color:#9ca3af;';
        varsLabel.textContent = t('settings.clickVariableHint');

        const chipsRow = document.createElement('div');
        chipsRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px;';

        for (const v of setting.templateVariables) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.style.cssText = `
                background: #2a4a7c;
                border: 1px solid #3a5a8c;
                border-radius: 4px;
                color: #e0e0e0;
                padding: 4px 10px;
                cursor: pointer;
                font-size: 13px;
            `;
            chip.title = resolveTemplateVariableDescription(setting, v);
            chip.textContent = resolveTemplateVariableLabel(setting, v);
            chip.onclick = () => {
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const val = textarea.value;
                textarea.value = val.slice(0, start) + v.key + val.slice(end);
                textarea.selectionStart = textarea.selectionEnd = start + v.key.length;
                textarea.focus();
            };
            chipsRow.appendChild(chip);
        }

        const footer = document.createElement('div');
        footer.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = t('settings.cancelButton');
        cancelBtn.style.cssText = `
            background: #3a3a3a; border: 1px solid #5a5a5a;
            border-radius: 4px; color: #e0e0e0;
            padding: 8px 16px; cursor: pointer; font-size: 13px;
        `;
        cancelBtn.onclick = () => overlay.remove();

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = t('settings.saveButton');
        saveBtn.style.cssText = `
            background: #4a7c59; border: 1px solid #5a8c69;
            border-radius: 4px; color: #e0e0e0;
            padding: 8px 16px; cursor: pointer; font-size: 13px;
        `;
        saveBtn.onclick = () => {
            textInput.value = textarea.value;
            textInput.dispatchEvent(new Event('change', { bubbles: true }));
            overlay.remove();
        };

        footer.appendChild(cancelBtn);
        footer.appendChild(saveBtn);
        modal.appendChild(header);
        modal.appendChild(textareaLabel);
        modal.appendChild(textarea);
        modal.appendChild(varsLabel);
        modal.appendChild(chipsRow);
        modal.appendChild(footer);
        overlay.appendChild(modal);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });
        document.body.appendChild(overlay);
        textarea.focus();
    }

    /**
     * Open template editor modal
     * @param {string} settingId - Setting ID
     */
    openTemplateEditor(settingId) {
        const setting = this.findSettingDef(settingId);
        if (!setting || !setting.templateVariables) {
            return;
        }

        const input = document.getElementById(settingId);
        let currentValue = resolveSettingDefault(setting);

        // Hidden input holds a JSON string of items. Try the single-encoded
        // shape first; fall back to one unwrap for pages rendered before the
        // storage-shape fix (double-encoded string).
        if (input && input.value) {
            try {
                const items = resolveTemplateItems(input.value) ?? resolveTemplateItems(JSON.parse(input.value));
                if (items) {
                    currentValue = items;
                }
            } catch (e) {
                console.error('[Settings] Failed to parse template value:', e);
            }
        }

        // Ensure currentValue is an array
        if (!Array.isArray(currentValue)) {
            currentValue = resolveSettingDefault(setting) || [];
        }

        // Deep clone to avoid mutating original
        const templateItems = JSON.parse(JSON.stringify(currentValue));

        // Create overlay
        const overlay = document.createElement('div');
        overlay.className = 'toolasha-template-editor-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        // Create modal
        const modal = document.createElement('div');
        modal.className = 'toolasha-template-editor-modal';
        modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 700px;
            width: 90%;
            max-height: 90%;
            overflow-y: auto;
            color: #e0e0e0;
        `;

        // Header
        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
        header.innerHTML = `
            <h3 style="margin: 0; color: #e0e0e0;">${t('settings.editTemplateButton')}</h3>
            <button class="toolasha-template-close-btn" style="
                background: none;
                border: none;
                color: #e0e0e0;
                font-size: 32px;
                cursor: pointer;
                padding: 0;
                line-height: 1;
            ">×</button>
        `;

        // Template list section
        const listSection = document.createElement('div');
        listSection.style.cssText = 'margin-bottom: 20px;';
        listSection.innerHTML = `<h4 style="margin: 0 0 10px 0; color: #e0e0e0;">${t('settings.templateItemsHeader')}</h4>`;

        const listContainer = document.createElement('div');
        listContainer.className = 'toolasha-template-list';
        listContainer.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 10px;
            min-height: 200px;
            max-height: 300px;
            overflow-y: auto;
        `;

        const renderList = () => {
            listContainer.innerHTML = '';
            templateItems.forEach((item, index) => {
                const itemEl = this.createTemplateListItem(item, index, templateItems, renderList, setting);
                listContainer.appendChild(itemEl);
            });
        };

        renderList();
        listSection.appendChild(listContainer);

        // Available variables section
        const variablesSection = document.createElement('div');
        variablesSection.style.cssText = 'margin-bottom: 20px;';
        variablesSection.innerHTML = `<h4 style="margin: 0 0 10px 0; color: #e0e0e0;">${t('settings.addVariableHeader')}</h4>`;

        const variablesContainer = document.createElement('div');
        variablesContainer.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        `;

        for (const variable of setting.templateVariables) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.textContent = '+ ' + resolveTemplateVariableLabel(setting, variable);
            chip.title = resolveTemplateVariableDescription(setting, variable);
            chip.style.cssText = `
                background: #2a2a2a;
                border: 1px solid #4a4a4a;
                border-radius: 4px;
                padding: 6px 12px;
                color: #e0e0e0;
                cursor: pointer;
                font-size: 13px;
                transition: all 0.2s;
            `;
            chip.onmouseover = () => {
                chip.style.background = '#3a3a3a';
                chip.style.borderColor = '#5a5a5a';
            };
            chip.onmouseout = () => {
                chip.style.background = '#2a2a2a';
                chip.style.borderColor = '#4a4a4a';
            };
            chip.onclick = () => {
                templateItems.push({
                    type: 'variable',
                    key: variable.key,
                    label: variable.label,
                });
                renderList();
            };
            variablesContainer.appendChild(chip);
        }

        // Add text button
        const addTextBtn = document.createElement('button');
        addTextBtn.type = 'button';
        addTextBtn.textContent = t('settings.addTextButton');
        addTextBtn.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 6px 12px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 13px;
            transition: all 0.2s;
        `;
        addTextBtn.onmouseover = () => {
            addTextBtn.style.background = '#3a3a3a';
            addTextBtn.style.borderColor = '#5a5a5a';
        };
        addTextBtn.onmouseout = () => {
            addTextBtn.style.background = '#2a2a2a';
            addTextBtn.style.borderColor = '#4a4a4a';
        };
        addTextBtn.onclick = () => {
            const text = prompt(t('settings.enterTextPrompt'));
            if (text !== null && text !== '') {
                templateItems.push({
                    type: 'text',
                    value: text,
                });
                renderList();
            }
        };

        variablesContainer.appendChild(addTextBtn);
        variablesSection.appendChild(variablesContainer);

        // Buttons
        const buttonsSection = document.createElement('div');
        buttonsSection.style.cssText = `
            display: flex;
            gap: 10px;
            justify-content: space-between;
            margin-top: 20px;
        `;

        // Restore to Default button (left side)
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.textContent = t('settings.restoreDefaultButton');
        restoreBtn.style.cssText = `
            background: #6b5b3a;
            border: 1px solid #8b7b5a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        restoreBtn.onclick = () => {
            if (confirm(t('settings.resetTemplateConfirm'))) {
                // Reset to default
                templateItems.length = 0;
                const defaultTemplate = resolveSettingDefault(setting) || [];
                templateItems.push(...JSON.parse(JSON.stringify(defaultTemplate)));
                renderList();
            }
        };

        // Right side buttons container
        const rightButtons = document.createElement('div');
        rightButtons.style.cssText = 'display: flex; gap: 10px;';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = t('settings.cancelButton');
        cancelBtn.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        cancelBtn.onclick = () => overlay.remove();

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = t('settings.saveButton');
        saveBtn.style.cssText = `
            background: #4a7c59;
            border: 1px solid #5a8c69;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        saveBtn.onclick = () => {
            const input = document.getElementById(settingId);
            if (input) {
                input.value = JSON.stringify(templateItems);
                // Trigger change event
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
            overlay.remove();
        };

        rightButtons.appendChild(cancelBtn);
        rightButtons.appendChild(saveBtn);

        buttonsSection.appendChild(restoreBtn);
        buttonsSection.appendChild(rightButtons);

        // Assemble modal
        modal.appendChild(header);
        modal.appendChild(listSection);
        modal.appendChild(variablesSection);
        modal.appendChild(buttonsSection);
        overlay.appendChild(modal);

        // Close button handler
        header.querySelector('.toolasha-template-close-btn').onclick = () => overlay.remove();

        // Close on overlay click
        overlay.onclick = (e) => {
            if (e.target === overlay) {
                overlay.remove();
            }
        };

        // Add to page
        document.body.appendChild(overlay);
    }

    /**
     * Open custom price overrides editor modal
     */
    async openCustomPriceOverridesEditor() {
        const overrides = await getCustomPriceOverridesAsync();
        const gameData = dataManager.getInitClientData();
        const itemDetailMap = gameData?.itemDetailMap || {};

        // Build item list for search
        const allItems = Object.entries(itemDetailMap).map(([hrid, detail]) => {
            const enName = detail.name || hrid.replace('/items/', '');
            return { hrid, name: getItemName(hrid, enName), enName };
        });

        // Get sprite URL for item icons
        const spriteEl = document.querySelector('use[href*="items_sprite"]');
        const itemsSpriteUrl = spriteEl ? spriteEl.getAttribute('href').split('#')[0] : null;

        const createItemIcon = (itemHrid, size = 20) => {
            if (!itemsSpriteUrl) return null;
            const iconName = itemHrid.split('/').pop();
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', String(size));
            svg.setAttribute('height', String(size));
            svg.style.flexShrink = '0';
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', `${itemsSpriteUrl}#${iconName}`);
            svg.appendChild(use);
            return svg;
        };

        // Working copy of overrides
        const workingOverrides = JSON.parse(JSON.stringify(overrides));

        // Create overlay
        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        // Create modal
        const modal = document.createElement('div');
        modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 700px;
            width: 90%;
            max-height: 90%;
            overflow-y: auto;
            color: #e0e0e0;
        `;

        // Header
        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
        header.innerHTML = `
            <h3 style="margin: 0; color: #e0e0e0;">${t('settings.customPriceOverridesTitle')}</h3>
            <button class="toolasha-cpo-close-btn" style="
                background: none;
                border: none;
                color: #e0e0e0;
                font-size: 32px;
                cursor: pointer;
                padding: 0;
                line-height: 1;
            ">&times;</button>
        `;

        // Help text
        const helpText = document.createElement('div');
        helpText.style.cssText = `
            color: #888;
            font-size: 12px;
            margin-bottom: 16px;
            line-height: 1.4;
        `;
        helpText.textContent = t('settings.customPriceOverridesHelp');

        // Search section
        const searchSection = document.createElement('div');
        searchSection.style.cssText = `
            display: flex;
            gap: 8px;
            margin-bottom: 16px;
            align-items: flex-end;
            position: relative;
        `;

        // Search input wrapper (for dropdown positioning)
        const searchWrapper = document.createElement('div');
        searchWrapper.style.cssText = 'flex: 1; position: relative;';

        const searchLabel = document.createElement('div');
        searchLabel.style.cssText = 'font-size: 11px; color: #888; margin-bottom: 4px;';
        searchLabel.textContent = t('settings.itemLabel');

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = t('settings.itemSearchPlaceholder');
        searchInput.style.cssText = `
            width: 100%;
            padding: 6px 10px;
            background: #2a2a2a;
            color: #e0e0e0;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            font-size: 13px;
            box-sizing: border-box;
        `;

        const dropdown = document.createElement('div');
        dropdown.style.cssText = `
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 0 0 4px 4px;
            max-height: 200px;
            overflow-y: auto;
            z-index: 10;
            display: none;
        `;

        searchWrapper.appendChild(searchLabel);
        searchWrapper.appendChild(searchInput);
        searchWrapper.appendChild(dropdown);

        // Enhancement level input
        const enhWrapper = document.createElement('div');
        const enhLabel = document.createElement('div');
        enhLabel.style.cssText = 'font-size: 11px; color: #888; margin-bottom: 4px;';
        enhLabel.textContent = t('settings.enhLabel');

        const enhInput = document.createElement('input');
        enhInput.type = 'number';
        enhInput.min = '0';
        enhInput.max = '20';
        enhInput.value = '0';
        enhInput.style.cssText = `
            width: 50px;
            padding: 6px 6px;
            background: #2a2a2a;
            color: #e0e0e0;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            font-size: 13px;
            text-align: center;
        `;

        enhWrapper.appendChild(enhLabel);
        enhWrapper.appendChild(enhInput);

        // Add button
        const addBtnWrapper = document.createElement('div');
        addBtnWrapper.style.cssText = 'padding-top: 15px;';

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.textContent = '+';
        addBtn.style.cssText = `
            background: #4a7c59;
            border: 1px solid #5a8c69;
            border-radius: 4px;
            padding: 6px 12px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 16px;
            font-weight: bold;
        `;

        addBtnWrapper.appendChild(addBtn);

        searchSection.appendChild(searchWrapper);
        searchSection.appendChild(enhWrapper);
        searchSection.appendChild(addBtnWrapper);

        // Selected item tracker (object to avoid no-loop-func lint warning)
        const selection = { itemHrid: null };

        // Search functionality
        searchInput.addEventListener('input', () => {
            const query = searchInput.value.toLowerCase().trim();
            if (query.length < 2) {
                dropdown.style.display = 'none';
                return;
            }

            const matches = allItems
                .filter((item) => item.name.toLowerCase().includes(query) || item.enName.toLowerCase().includes(query))
                .slice(0, 15);

            if (matches.length === 0) {
                dropdown.style.display = 'none';
                return;
            }

            dropdown.innerHTML = '';
            dropdown.style.display = 'block';

            for (const match of matches) {
                const option = document.createElement('div');
                option.style.cssText = `
                    padding: 6px 10px;
                    cursor: pointer;
                    font-size: 13px;
                    border-bottom: 1px solid #333;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                `;
                const optIcon = createItemIcon(match.hrid, 16);
                if (optIcon) option.appendChild(optIcon);
                const optName = document.createElement('span');
                optName.textContent = match.name;
                option.appendChild(optName);
                option.dataset.hrid = match.hrid;
                option.addEventListener('mouseover', () => {
                    option.style.background = '#3a3a3a';
                });
                option.addEventListener('mouseout', () => {
                    option.style.background = 'transparent';
                });
                option.addEventListener('click', (e) => {
                    const clickedOption = e.currentTarget;
                    searchInput.value = clickedOption.querySelector('span').textContent;
                    selection.itemHrid = clickedOption.dataset.hrid;
                    dropdown.style.display = 'none';
                });
                dropdown.appendChild(option);
            }
        });

        // Hide dropdown when clicking outside
        modal.addEventListener('click', (e) => {
            if (!searchWrapper.contains(e.target)) {
                dropdown.style.display = 'none';
            }
        });

        // Override table
        const tableContainer = document.createElement('div');
        tableContainer.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            min-height: 60px;
            max-height: 350px;
            overflow-y: auto;
        `;

        const renderTable = () => {
            tableContainer.innerHTML = '';

            const entries = Object.entries(workingOverrides);
            if (entries.length === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = 'padding: 20px; text-align: center; color: #666; font-size: 13px;';
                empty.textContent = t('settings.noOverridesMessage');
                tableContainer.appendChild(empty);
                return;
            }

            // Table header
            const headerRow = document.createElement('div');
            headerRow.style.cssText = `
                display: flex;
                align-items: center;
                padding: 8px 10px;
                border-bottom: 1px solid #4a4a4a;
                font-size: 11px;
                color: #888;
                font-weight: 600;
                gap: 8px;
            `;
            headerRow.innerHTML = `
                <div style="flex: 1;">${t('settings.itemLabel')}</div>
                <div style="width: 80px; text-align: center;">${t('settings.buyPriceLabel')}</div>
                <div style="width: 80px; text-align: center;">${t('settings.sellPriceLabel')}</div>
                <div style="width: 28px;"></div>
            `;
            tableContainer.appendChild(headerRow);

            for (const [key, override] of entries) {
                const [itemHrid, enhLevel] = key.split(':');
                const enhNum = parseInt(enhLevel) || 0;
                const itemDetail = itemDetailMap[itemHrid];
                const itemName = getItemName(itemHrid, itemDetail?.name || itemHrid.replace('/items/', ''));
                const enhSuffix = enhNum > 0 ? ` +${enhNum}` : '';

                const row = document.createElement('div');
                row.style.cssText = `
                    display: flex;
                    align-items: center;
                    padding: 6px 10px;
                    border-bottom: 1px solid #333;
                    font-size: 13px;
                    gap: 8px;
                `;

                // Item name with icon
                const nameDiv = document.createElement('div');
                nameDiv.style.cssText =
                    'flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 6px;';
                const icon = createItemIcon(itemHrid);
                if (icon) nameDiv.appendChild(icon);
                const nameSpan = document.createElement('span');
                nameSpan.textContent = itemName + enhSuffix;
                nameDiv.appendChild(nameSpan);

                // Buy price input
                const buyInput = document.createElement('input');
                buyInput.type = 'number';
                buyInput.min = '0';
                buyInput.placeholder = '--';
                buyInput.value = override.buy ?? '';
                buyInput.style.cssText = `
                    width: 80px;
                    padding: 4px 6px;
                    background: #1a1a1a;
                    color: #e0e0e0;
                    border: 1px solid #4a4a4a;
                    border-radius: 3px;
                    font-size: 13px;
                    text-align: right;
                `;
                buyInput.addEventListener('change', () => {
                    const val = buyInput.value.trim();
                    if (val === '') {
                        delete workingOverrides[key].buy;
                    } else {
                        workingOverrides[key].buy = Number(val);
                    }
                    // If both empty, remove the entry
                    if (!workingOverrides[key].buy && !workingOverrides[key].sell) {
                        delete workingOverrides[key];
                        renderTable();
                    }
                });

                // Sell price input
                const sellInput = document.createElement('input');
                sellInput.type = 'number';
                sellInput.min = '0';
                sellInput.placeholder = '--';
                sellInput.value = override.sell ?? '';
                sellInput.style.cssText = `
                    width: 80px;
                    padding: 4px 6px;
                    background: #1a1a1a;
                    color: #e0e0e0;
                    border: 1px solid #4a4a4a;
                    border-radius: 3px;
                    font-size: 13px;
                    text-align: right;
                `;
                sellInput.addEventListener('change', () => {
                    const val = sellInput.value.trim();
                    if (val === '') {
                        delete workingOverrides[key].sell;
                    } else {
                        workingOverrides[key].sell = Number(val);
                    }
                    if (!workingOverrides[key].buy && !workingOverrides[key].sell) {
                        delete workingOverrides[key];
                        renderTable();
                    }
                });

                // Remove button
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.textContent = '\u00d7';
                removeBtn.style.cssText = `
                    background: none;
                    border: none;
                    color: #888;
                    font-size: 18px;
                    cursor: pointer;
                    padding: 0 4px;
                    line-height: 1;
                `;
                removeBtn.addEventListener('mouseover', () => {
                    removeBtn.style.color = '#ff6b6b';
                });
                removeBtn.addEventListener('mouseout', () => {
                    removeBtn.style.color = '#888';
                });
                removeBtn.addEventListener('click', () => {
                    delete workingOverrides[key];
                    renderTable();
                });

                row.appendChild(nameDiv);
                row.appendChild(buyInput);
                row.appendChild(sellInput);
                row.appendChild(removeBtn);
                tableContainer.appendChild(row);
            }
        };

        renderTable();

        // Add button handler
        addBtn.addEventListener('click', () => {
            if (!selection.itemHrid) {
                // Try exact match from search text
                const searchText = searchInput.value.toLowerCase().trim();
                const exactMatch = allItems.find(
                    (item) => item.name.toLowerCase() === searchText || item.enName.toLowerCase() === searchText
                );
                if (exactMatch) {
                    selection.itemHrid = exactMatch.hrid;
                } else {
                    return;
                }
            }

            const enhLevel = parseInt(enhInput.value) || 0;
            const key = `${selection.itemHrid}:${enhLevel}`;

            if (!workingOverrides[key]) {
                workingOverrides[key] = {};
            }

            // Reset search
            searchInput.value = '';
            enhInput.value = '0';
            selection.itemHrid = null;
            dropdown.style.display = 'none';

            renderTable();
        });

        // Buttons section
        const buttonsSection = document.createElement('div');
        buttonsSection.style.cssText = `
            display: flex;
            gap: 10px;
            justify-content: space-between;
            margin-top: 20px;
        `;

        const clearAllBtn = document.createElement('button');
        clearAllBtn.type = 'button';
        clearAllBtn.textContent = t('settings.clearAllButton');
        clearAllBtn.style.cssText = `
            background: #6b3a3a;
            border: 1px solid #8b5a5a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        clearAllBtn.addEventListener('click', () => {
            if (Object.keys(workingOverrides).length === 0) return;
            if (!confirm(t('settings.clearAllOverridesConfirm'))) return;
            for (const key of Object.keys(workingOverrides)) {
                delete workingOverrides[key];
            }
            renderTable();
        });

        const rightButtons = document.createElement('div');
        rightButtons.style.cssText = 'display: flex; gap: 10px;';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = t('settings.cancelButton');
        cancelBtn.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        cancelBtn.addEventListener('click', () => overlay.remove());

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = t('settings.saveButton');
        saveBtn.style.cssText = `
            background: #4a7c59;
            border: 1px solid #5a8c69;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
        saveBtn.addEventListener('click', async () => {
            // Determine what to add, update, and remove
            const currentOverrides = getCustomPriceOverrides();

            // Remove overrides that are no longer in working copy
            for (const key of Object.keys(currentOverrides)) {
                if (!workingOverrides[key]) {
                    const [itemHrid, enhLevel] = key.split(':');
                    await removeCustomPriceOverride(itemHrid, parseInt(enhLevel) || 0);
                }
            }

            // Add/update overrides
            for (const [key, override] of Object.entries(workingOverrides)) {
                const [itemHrid, enhLevel] = key.split(':');
                await setCustomPriceOverride(
                    itemHrid,
                    parseInt(enhLevel) || 0,
                    override.buy ?? null,
                    override.sell ?? null
                );
            }

            // Update the button text
            const btn = document.querySelector('.toolasha-custom-price-edit-btn');
            if (btn) {
                const count = Object.keys(workingOverrides).length;
                btn.textContent = t('settings.manageOverridesButton', { count });
            }

            overlay.remove();
        });

        rightButtons.appendChild(cancelBtn);
        rightButtons.appendChild(saveBtn);

        buttonsSection.appendChild(clearAllBtn);
        buttonsSection.appendChild(rightButtons);

        // Assemble modal
        modal.appendChild(header);
        modal.appendChild(helpText);
        modal.appendChild(searchSection);
        modal.appendChild(tableContainer);
        modal.appendChild(buttonsSection);
        overlay.appendChild(modal);

        // Close handlers
        header.querySelector('.toolasha-cpo-close-btn').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.remove();
            }
        });

        document.body.appendChild(overlay);
    }

    /**
     * @param {Object} item - Template item
     * @param {number} index - Item index
     * @param {Array} items - All items
     * @param {Function} renderList - Callback to re-render list
     * @param {Object} settingDef - Setting definition for variable label resolution
     * @returns {HTMLElement} List item element
     */
    createTemplateListItem(item, index, items, renderList, settingDef) {
        const itemEl = document.createElement('div');
        itemEl.draggable = true;
        itemEl.dataset.index = index;
        itemEl.style.cssText = `
            background: #1a1a1a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 8px;
            margin-bottom: 6px;
            display: flex;
            align-items: center;
            gap: 8px;
            cursor: move;
            transition: all 0.2s;
        `;

        // Drag handle
        const dragHandle = document.createElement('span');
        dragHandle.textContent = '⋮⋮';
        dragHandle.style.cssText = `
            color: #666;
            font-size: 16px;
            cursor: move;
        `;

        // Content
        const content = document.createElement('div');
        content.style.cssText = 'flex: 1; color: #e0e0e0; font-size: 13px;';

        if (item.type === 'variable') {
            const displayLabel = resolveTemplateVariableLabel(settingDef, item);
            content.innerHTML = `<strong style="color: #4a9eff;">${displayLabel}</strong> <span style="color: #666; font-family: monospace;">${item.key}</span>`;
        } else {
            // Editable text
            const textInput = document.createElement('input');
            textInput.type = 'text';
            textInput.value = item.value;
            textInput.style.cssText = `
                background: #2a2a2a;
                border: 1px solid #4a4a4a;
                border-radius: 3px;
                padding: 4px 8px;
                color: #e0e0e0;
                font-size: 13px;
                width: 100%;
            `;
            textInput.onchange = () => {
                items[index].value = textInput.value;
            };
            content.appendChild(textInput);
        }

        // Delete button
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.textContent = '×';
        deleteBtn.title = t('settings.removeTooltip');
        deleteBtn.style.cssText = `
            background: #8b0000;
            border: 1px solid #a00000;
            border-radius: 3px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 18px;
            line-height: 1;
            padding: 4px 8px;
            transition: all 0.2s;
        `;
        deleteBtn.onmouseover = () => {
            deleteBtn.style.background = '#a00000';
        };
        deleteBtn.onmouseout = () => {
            deleteBtn.style.background = '#8b0000';
        };
        deleteBtn.onclick = () => {
            items.splice(index, 1);
            renderList();
        };

        // Drag events
        itemEl.ondragstart = (e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', index);
            itemEl.style.opacity = '0.5';
        };

        itemEl.ondragend = () => {
            itemEl.style.opacity = '1';
        };

        itemEl.ondragover = (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            itemEl.style.borderColor = '#4a9eff';
        };

        itemEl.ondragleave = () => {
            itemEl.style.borderColor = '#4a4a4a';
        };

        itemEl.ondrop = (e) => {
            e.preventDefault();
            itemEl.style.borderColor = '#4a4a4a';

            const dragIndex = parseInt(e.dataTransfer.getData('text/plain'));
            const dropIndex = index;

            if (dragIndex !== dropIndex) {
                // Remove from old position
                const [movedItem] = items.splice(dragIndex, 1);
                // Insert at new position
                items.splice(dropIndex, 0, movedItem);
                renderList();
            }
        };

        itemEl.appendChild(dragHandle);
        itemEl.appendChild(content);
        itemEl.appendChild(deleteBtn);

        return itemEl;
    }

    /**
     * Add Iron Cow mode toggle banner above settings groups.
     * @param {HTMLElement} container - The card/panel container
     */
    addIronCowToggle(container) {
        const enabled = ironCowMode.isEnabled();

        const wrapper = document.createElement('div');
        wrapper.id = 'toolasha-iron-cow-toggle';
        wrapper.style.cssText = `
            display: flex;
            align-items: flex-start;
            gap: 12px;
            margin: 0 0 12px 0;
            padding: 10px 14px;
            border-radius: 6px;
            border: 1px solid ${enabled ? '#7c5c20' : '#3a3a3a'};
            background: ${enabled ? '#2a1e0a' : '#1e1e1e'};
            cursor: default;
        `;

        const emoji = document.createElement('span');
        emoji.textContent = '🐄';
        emoji.style.cssText = 'font-size: 22px; line-height: 1; flex-shrink: 0; margin-top: 2px;';

        const textBlock = document.createElement('div');
        textBlock.style.cssText = 'flex: 1; min-width: 0;';

        const title = document.createElement('div');
        title.style.cssText = `font-weight: 700; font-size: 14px; color: ${enabled ? '#d4900a' : '#c0c0c0'};`;
        title.textContent = t('settings.ironCowTitle');

        const desc = document.createElement('div');
        desc.style.cssText = 'font-size: 12px; color: #888; margin-top: 2px;';
        desc.innerHTML = enabled ? t('settings.ironCowDescActive') : t('settings.ironCowDescInactive');

        textBlock.appendChild(title);
        textBlock.appendChild(desc);

        // Toggle switch
        const label = document.createElement('label');
        label.style.cssText =
            'display: flex; align-items: center; gap: 0; cursor: pointer; flex-shrink: 0; margin-top: 2px;';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = enabled;
        checkbox.style.cssText = 'width: 36px; height: 20px; cursor: pointer;';

        checkbox.addEventListener('change', async (e) => {
            e.stopPropagation();
            const enabling = e.target.checked;
            config.setSetting('ironCow_enabled', enabling);
            if (enabling) {
                await ironCowMode.enable();
            } else {
                await ironCowMode.disable();
            }
            this._refreshIronCowToggleAppearance(wrapper, enabling);
            this._syncIronCowSettingInputs();
            this.applyDisabledByState();
        });

        label.appendChild(checkbox);

        wrapper.appendChild(emoji);
        wrapper.appendChild(textBlock);
        wrapper.appendChild(label);

        container.appendChild(wrapper);
    }

    /**
     * Update the Iron Cow toggle banner appearance without re-creating it.
     * @param {HTMLElement} wrapper - The banner wrapper element
     * @param {boolean} enabled - Whether Iron Cow is now active
     */
    _refreshIronCowToggleAppearance(wrapper, enabled) {
        wrapper.style.border = `1px solid ${enabled ? '#7c5c20' : '#3a3a3a'}`;
        wrapper.style.background = enabled ? '#2a1e0a' : '#1e1e1e';

        const title = wrapper.querySelector('div > div:first-child');
        if (title) title.style.color = enabled ? '#d4900a' : '#c0c0c0';

        const desc = wrapper.querySelector('div > div:last-child');
        if (desc) {
            desc.innerHTML = enabled ? t('settings.ironCowDescActive') : t('settings.ironCowDescInactive');
        }
    }

    /**
     * Sync all Iron Cow-locked setting DOM inputs to match their current config values.
     * Called after enabling or disabling Iron Cow so the UI reflects forced values.
     */
    _syncIronCowSettingInputs() {
        for (const id of IRON_COW_SETTINGS) {
            const entry = config.settingsMap[id];
            if (!entry) continue;
            const input = document.getElementById(id);
            if (!input) continue;
            if (entry.type === 'checkbox') {
                input.checked = entry.isTrue ?? false;
            } else {
                input.value = entry.value ?? '';
            }
        }
    }

    /**
     * Find setting definition by ID
     * @param {string} settingId - Setting ID
     * @returns {Object|null} Setting definition
     */
    findSettingDef(settingId) {
        for (const group of Object.values(settingsGroups)) {
            if (group.settings[settingId]) {
                return group.settings[settingId];
            }
        }
        return null;
    }

    /**
     * Cleanup for full shutdown (not character switching)
     * Unregisters event listeners and removes all DOM elements
     */
    cleanup() {
        // Clean up DOM elements first
        this.cleanupDOM();

        if (this.characterSwitchHandler) {
            dataManager.off('character_initialized', this.characterSwitchHandler);
            this.characterSwitchHandler = null;
        }

        this.timerRegistry.clearAll();
    }
}

const settingsUI = new SettingsUI();

export default settingsUI;
