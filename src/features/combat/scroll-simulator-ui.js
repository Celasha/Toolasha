/**
 * Scroll Simulator UI
 * - Injects "Scroll Simulation" button into the LoadoutsPanel nav buttons row
 *   (between "View All Loadouts" and "Delete Loadout")
 * - Opens a popup for selecting which scrolls to simulate for the loadout
 * - Also exposes openDefaultsPopup() for the settings panel button
 */

import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import { registerFloatingPanel, unregisterFloatingPanel, bringPanelToFront } from '../../utils/panel-z-index.js';
import scrollSimulator from './scroll-simulator.js';
import loadoutState from '../../core/loadout-state.js';
import { SCROLL_BUFF_ITEMS, getScrollBuffLabel } from '../../utils/scroll-buff-values.js';
import { getShownLoadoutName } from './loadout-panel-name.js';
import { findItemsSpriteUrl } from '../../utils/dom.js';
import { movePopup } from '../../utils/panel-drag.js';

const BUTTON_ID = 'toolasha-scroll-sim-btn';
const POPUP_ID = 'toolasha-scroll-sim-popup';

const SCROLL_BUFF_ORDER = Object.keys(SCROLL_BUFF_ITEMS);
let spriteUrl = null;

function createScrollIcon(buffTypeHrid) {
    if (!spriteUrl) return null;
    const itemSuffix = SCROLL_BUFF_ITEMS[buffTypeHrid];
    if (!itemSuffix) return null;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.style.cssText = 'flex-shrink:0; vertical-align:middle;';

    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `${spriteUrl}#${itemSuffix}`);
    svg.appendChild(use);
    return svg;
}

class ScrollSimPopup {
    constructor() {
        this.container = null;
        this.loadoutName = null; // null = global defaults
        this.isDragging = false;
        this.dragOffset = { x: 0, y: 0 };
        this.dragMoveHandler = null;
        this.dragUpHandler = null;
        this.clickOutsideHandler = null;
    }

    /**
     * Open or re-open the popup for the given loadout (null = global defaults).
     * @param {string|null} loadoutName
     */
    open(loadoutName) {
        this.loadoutName = loadoutName;

        if (this.container) {
            bringPanelToFront(this.container);
            this._refreshBody();
            return;
        }

        this._build();
    }

    _build() {
        this.container = document.createElement('div');
        this.container.id = POPUP_ID;
        this.container.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: ${config.Z_FLOATING_PANEL};
            width: 320px;
            display: flex;
            flex-direction: column;
            background: rgba(10, 10, 20, 0.96);
            border: 2px solid ${config.COLOR_ACCENT};
            border-radius: 8px;
            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8);
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #fff;
            user-select: none;
            overflow: hidden;
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
            cursor: grab;
            background: rgba(255,255,255,0.04);
            flex-shrink: 0;
        `;

        const title = document.createElement('span');
        title.style.cssText = `font-size: 0.9rem; font-weight: 600; color: ${config.COLOR_ACCENT};`;
        const contextLabel = this.loadoutName || 'Defaults';
        title.textContent = t('scrollSimulatorUi.headingWithDash', { contextLabel });

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '×';
        closeBtn.style.cssText = `
            background: none; border: none; color: #aaa;
            font-size: 1.2rem; line-height: 1; cursor: pointer; padding: 0 2px;
        `;
        closeBtn.addEventListener('mouseenter', () => (closeBtn.style.color = '#fff'));
        closeBtn.addEventListener('mouseleave', () => (closeBtn.style.color = '#aaa'));
        closeBtn.addEventListener('click', () => this.close());

        header.appendChild(title);
        header.appendChild(closeBtn);

        const body = document.createElement('div');
        body.id = 'toolasha-scroll-sim-body';
        body.style.cssText = `flex: 1; overflow-y: auto; padding: 12px 14px;`;

        this.container.appendChild(header);
        this.container.appendChild(body);
        document.body.appendChild(this.container);
        registerFloatingPanel(this.container);

        this._renderBody(body);
        this._setupDragging(header);
        this._setupClickOutside();
    }

    _refreshBody() {
        const body = this.container?.querySelector('#toolasha-scroll-sim-body');
        if (!body) return;
        body.innerHTML = '';
        this._renderBody(body);
    }

    _renderBody(body) {
        const currentScrolls = scrollSimulator.getScrollsForLoadout(this.loadoutName);

        const note = document.createElement('div');
        note.style.cssText = `
            font-size: 0.72rem;
            color: rgba(255,255,255,0.45);
            margin-bottom: 12px;
            font-style: italic;
            line-height: 1.4;
        `;
        note.textContent = this.loadoutName
            ? t('scrollSimulatorUi.noteForLoadout')
            : t('scrollSimulatorUi.noteForDefaults');
        body.appendChild(note);

        spriteUrl ||= findItemsSpriteUrl();
        for (const buffTypeHrid of SCROLL_BUFF_ORDER) {
            const row = document.createElement('label');
            row.style.cssText = `
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 6px 0;
                cursor: pointer;
                border-bottom: 1px solid rgba(255,255,255,0.06);
            `;
            row.addEventListener('mouseenter', () => (row.style.background = 'rgba(255,255,255,0.04)'));
            row.addEventListener('mouseleave', () => (row.style.background = ''));

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = currentScrolls.has(buffTypeHrid);
            checkbox.value = buffTypeHrid;
            checkbox.style.cssText = 'width:16px; height:16px; flex-shrink:0; cursor:pointer;';
            checkbox.addEventListener('change', () => this._onToggle());

            const icon = createScrollIcon(buffTypeHrid);

            const label = document.createElement('span');
            label.style.cssText = `font-size: 0.82rem; color: rgba(255,255,255,0.85);`;
            label.textContent = getScrollBuffLabel(buffTypeHrid);

            row.appendChild(checkbox);
            if (icon) row.appendChild(icon);
            row.appendChild(label);
            body.appendChild(row);
        }
    }

    async _onToggle() {
        const body = this.container?.querySelector('#toolasha-scroll-sim-body');
        if (!body) return;
        const selected = Array.from(body.querySelectorAll('input[type="checkbox"]:checked'), (cb) => cb.value);
        await scrollSimulator.saveScrollsForLoadout(this.loadoutName, selected);
    }

    _setupDragging(header) {
        header.addEventListener('mousedown', (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
            bringPanelToFront(this.container);
            this.isDragging = true;
            const rect = this.container.getBoundingClientRect();
            this.container.style.transform = 'none';
            this.container.style.top = `${rect.top}px`;
            this.container.style.left = `${rect.left}px`;
            this.dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            header.style.cursor = 'grabbing';
            e.preventDefault();
        });

        this.dragMoveHandler = (e) => {
            if (!this.isDragging) return;
            movePopup(this.container, e, this.dragOffset);
        };

        this.dragUpHandler = () => {
            if (!this.isDragging) return;
            this.isDragging = false;
            header.style.cursor = 'grab';
        };

        document.addEventListener('mousemove', this.dragMoveHandler);
        document.addEventListener('mouseup', this.dragUpHandler);
    }

    _setupClickOutside() {
        this.clickOutsideHandler = (e) => {
            if (this.container && !this.container.contains(e.target)) {
                this.close();
            }
        };
        document.addEventListener('mousedown', this.clickOutsideHandler);
    }

    close() {
        if (this.dragMoveHandler) {
            document.removeEventListener('mousemove', this.dragMoveHandler);
            this.dragMoveHandler = null;
        }
        if (this.dragUpHandler) {
            document.removeEventListener('mouseup', this.dragUpHandler);
            this.dragUpHandler = null;
        }
        if (this.clickOutsideHandler) {
            document.removeEventListener('mousedown', this.clickOutsideHandler);
            this.clickOutsideHandler = null;
        }
        if (this.container) {
            unregisterFloatingPanel(this.container);
            this.container.remove();
            this.container = null;
        }
        this.isDragging = false;
    }
}

const popup = new ScrollSimPopup();
let unregisterObserver = null;
let settingChangeHandler = null;

function injectButton(navButtons) {
    if (document.getElementById(BUTTON_ID)) return;
    if (!config.getSetting('simulateScrollEffects')) return;

    const loadoutName = getShownLoadoutName(navButtons.parentElement);

    // Hide for combat loadouts — scroll buffs don't apply to combat
    const snapshot = loadoutState.getSnapshotByName(loadoutName);
    if (snapshot?.actionTypeHrid === '/action_types/combat') return;

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.textContent = t('scrollSimulatorUi.title');
    button.className = 'Button_button__1Fe9z';
    button.style.cssText = `white-space: nowrap;`;
    button.addEventListener('click', () => popup.open(loadoutName));

    // Insert before the Delete Loadout button (Button_warning class)
    const deleteBtn = navButtons.querySelector('[class*="Button_warning"]');
    navButtons.insertBefore(button, deleteBtn);
}

function enable() {
    if (!unregisterObserver) {
        unregisterObserver = domObserver.onClass('ScrollSimulatorUI', 'LoadoutsPanel_buttonsContainer', (node) => {
            const panel = node.closest('[class*="LoadoutsPanel_selectedLoadout"]') || node.parentElement;
            const navButtons = panel?.querySelector('[class*="LoadoutsPanel_navButtons"]');
            if (navButtons) injectButton(navButtons);
        });
    }

    // Handle an already-open loadout panel when the setting is enabled live.
    const navButtons = document.querySelector(
        '[class*="LoadoutsPanel_selectedLoadout"] [class*="LoadoutsPanel_navButtons"]'
    );
    if (navButtons) injectButton(navButtons);
}

function deactivate() {
    if (unregisterObserver) {
        unregisterObserver();
        unregisterObserver = null;
    }
    document.getElementById(BUTTON_ID)?.remove();
    popup.close();
}

function initialize() {
    if (!settingChangeHandler) {
        settingChangeHandler = (enabled) => {
            if (enabled) {
                enable();
            } else {
                deactivate();
            }
        };
        config.onSettingChange('simulateScrollEffects', settingChangeHandler);
    }

    if (config.getSetting('simulateScrollEffects')) {
        enable();
    }
}

/**
 * Open the defaults popup — called from the settings panel button.
 */
function openDefaultsPopup() {
    popup.open(null);
}

function disable() {
    deactivate();
    if (settingChangeHandler) {
        config.offSettingChange('simulateScrollEffects', settingChangeHandler);
        settingChangeHandler = null;
    }
}

export default {
    name: 'Scroll Simulator UI',
    initialize,
    openDefaultsPopup,
    disable,
};
