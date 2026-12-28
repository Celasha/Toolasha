/**
 * Task Token Threshold
 * Flags visible tasks whose Task Token reward crosses a configurable cutoff (below or above)
 * with the same red-outline/badge reminder used by the manual Task Auto-Reroll list — but
 * computed automatically per task instance instead of a hand-curated HRID list, since token
 * reward varies per task instance rather than per action/monster.
 *
 * Never clicks or rerolls anything automatically — purely a visual classification aid.
 * Per-character configuration stored in IndexedDB.
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import storage from '../../core/storage.js';
import assetManifest from '../../utils/asset-manifest.js';
import taskProfitDisplay from './task-profit-display.js';
import { processTaskCards, watchTaskCards } from './task-card-pass.js';
import { getCharacterScopedKey, addTaskConfigButton, attachTaskBackdrop } from './task-card-controls.js';
import { repaintTaskCard, setTokenRule } from './task-card-visual-state.js';

const THRESHOLD_STORAGE_KEY_PREFIX = 'taskTokenThreshold_value';
const DIRECTION_STORAGE_KEY_PREFIX = 'taskTokenThreshold_direction';
class TaskTokenThreshold {
    constructor() {
        this.isInitialized = false;
        this.threshold = null;
        this.direction = 'below';
        this.unregisterHandlers = [];
        this.itemSpriteUrl = null;
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('taskTokenThreshold')) return;

        this.isInitialized = true;

        // Pre-fetch the items sprite URL so the config button's Task Token icon is ready by
        // the time the panel renders, rather than relying on an emoji glyph that some embedded
        // browsers (e.g. Steam's client) may not have a font for.
        const spriteUrls = await assetManifest.fetchManifest();
        this.itemSpriteUrl = spriteUrls.items || null;

        this.threshold = await storage.get(getCharacterScopedKey(THRESHOLD_STORAGE_KEY_PREFIX), 'settings', null);

        const savedDirection = await storage.get(
            getCharacterScopedKey(DIRECTION_STORAGE_KEY_PREFIX),
            'settings',
            'below'
        );
        this.direction = savedDirection === 'above' ? 'above' : 'below';

        this.unregisterHandlers.push(watchTaskCards('TaskTokenThreshold', this));

        const unregisterPanel = domObserver.onClass('TaskTokenThreshold-Panel', 'TasksPanel_taskSlotCount', (panel) => {
            this._injectConfigButton(panel);
        });
        this.unregisterHandlers.push(unregisterPanel);

        this._processAllCards();
    }

    /**
     * Process all visible task cards.
     * @private
     */
    _processAllCards() {
        processTaskCards(this);
    }

    /**
     * Inject a config button into the task panel header.
     * @param {HTMLElement} panel - The TasksPanel_taskSlotCount element
     * @private
     */
    _injectConfigButton(panel) {
        const btn = addTaskConfigButton(
            panel,
            'mwi-task-token-threshold-btn',
            t('taskTokenThreshold.configureButtonTitle'),
            () => this.openConfigPopup()
        );
        if (!btn) return;
        btn.style.display = 'inline-flex';
        btn.style.alignItems = 'center';

        if (this.itemSpriteUrl) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '16');
            svg.setAttribute('height', '16');
            svg.setAttribute('viewBox', '0 0 1024 1024');
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            const href = `${this.itemSpriteUrl}#task_token`;
            use.setAttribute('href', href);
            use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
            svg.appendChild(use);
            btn.appendChild(svg);
        } else {
            btn.textContent = '\u{1FA99}';
        }
    }

    qualifiesNow(card) {
        if (this.threshold === null) return false;
        const data = taskProfitDisplay.parseTaskData(card);
        return Boolean(data && this._matchesThreshold(data.taskTokenReward));
    }

    _matchesThreshold(reward) {
        return this.direction === 'above' ? reward > this.threshold : reward < this.threshold;
    }

    /**
     * Process a single task card — classify it against the configured token threshold.
     * @param {HTMLElement} taskCard
     * @private
     */
    _processTaskCard(taskCard, pass) {
        if (this.threshold === null) {
            taskCard.dataset.mwiTokenFlag = '';
            repaintTaskCard(taskCard);
            return;
        }

        const data = taskProfitDisplay.parseTaskData(taskCard, pass);
        if (!data) return;

        const qualifies = this._matchesThreshold(data.taskTokenReward);

        // Write this feature's own signal; repaintTaskCard resolves the final border/badge
        // considering Task Reroll Protection and Task Auto-Reroll Reminder too — qualifying here
        // always wins the red border/badge, even over manual protection's green border.
        if (qualifies) setTokenRule(taskCard, this);
        taskCard.dataset.mwiTokenFlag = qualifies ? '1' : '';
        taskCard.dataset.mwiTokenFlagText =
            this.direction === 'above' ? t('taskTokenThreshold.highTokensFlag') : t('taskTokenThreshold.lowTokensFlag');
        repaintTaskCard(taskCard);
    }

    /**
     * Set and persist the token threshold and direction, then re-process all visible cards.
     * @param {number|null} value
     * @param {'below'|'above'} [direction]
     */
    async setThreshold(value, direction = this.direction) {
        this.threshold = value;
        this.direction = direction === 'above' ? 'above' : 'below';
        await storage.set(getCharacterScopedKey(THRESHOLD_STORAGE_KEY_PREFIX), value, 'settings', true);
        await storage.set(getCharacterScopedKey(DIRECTION_STORAGE_KEY_PREFIX), this.direction, 'settings', true);
        this._processAllCards();
    }

    /**
     * Open the configuration popup for setting the token threshold.
     */
    openConfigPopup() {
        if (this.closeConfigPopup) {
            this.closeConfigPopup();
            return;
        }

        const popup = document.createElement('div');
        popup.id = 'mwi-task-token-threshold-popup';
        popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(239, 68, 68, 0.5);
            border-radius: 10px;
            width: 320px;
            font-family: 'Segoe UI', sans-serif;
            color: #e0e0e0;
            font-size: 13px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(239, 68, 68, 0.3);
        `;
        header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#ef4444;">${t('taskTokenThreshold.popupTitle')}</span>
            <button id="mwi-task-token-threshold-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">×</button>
        `;

        const body = document.createElement('div');
        body.style.cssText = 'padding: 12px 14px; display:flex; flex-direction:column; gap:10px;';
        body.innerHTML = `
            <div style="color:#aaa;">${t('taskTokenThreshold.description')}</div>
            <div style="display:flex; align-items:center; gap:8px;">
                <select id="mwi-token-threshold-direction" style="
                    padding: 4px 6px;
                    background: rgba(255,255,255,0.08);
                    border: 1px solid rgba(255,255,255,0.2);
                    border-radius: 4px;
                    color: #e0e0e0;
                    font-size: 13px;
                    font-family: inherit;
                    cursor: pointer;
                ">
                    <option value="below">${t('taskTokenThreshold.belowOption')}</option>
                    <option value="above">${t('taskTokenThreshold.aboveOption')}</option>
                </select>
                <input id="mwi-token-threshold-input" type="number" min="0" step="1" placeholder="${t('taskTokenThreshold.thresholdPlaceholder')}" style="
                    width: 70px;
                    padding: 4px 6px;
                    background: rgba(255,255,255,0.08);
                    border: 1px solid rgba(255,255,255,0.2);
                    border-radius: 4px;
                    color: #e0e0e0;
                    font-size: 13px;
                    font-family: inherit;
                    outline: none;
                ">
                <span>${t('taskTokenThreshold.tokensLabel')}</span>
            </div>
            <div style="display:flex; gap:8px;">
                <button id="mwi-token-threshold-save" style="
                    flex:1; padding:6px 10px; background:rgba(239,68,68,0.25);
                    border:1px solid rgba(239,68,68,0.5); border-radius:6px;
                    color:#e0e0e0; cursor:pointer; font-size:13px;">${t('settings.saveButton')}</button>
                <button id="mwi-token-threshold-clear" style="
                    flex:1; padding:6px 10px; background:rgba(255,255,255,0.06);
                    border:1px solid rgba(255,255,255,0.15); border-radius:6px;
                    color:#aaa; cursor:pointer; font-size:13px;">${t('taskTokenThreshold.disableButton')}</button>
            </div>
        `;

        popup.appendChild(header);
        popup.appendChild(body);
        document.body.appendChild(popup);

        const directionSelect = popup.querySelector('#mwi-token-threshold-direction');
        directionSelect.value = this.direction;

        const input = popup.querySelector('#mwi-token-threshold-input');
        if (this.threshold !== null) input.value = String(this.threshold);
        input.focus();

        const closePopup = attachTaskBackdrop(popup, '#mwi-task-token-threshold-close', () => {
            if (this.closeConfigPopup === closePopup) this.closeConfigPopup = null;
        });
        this.closeConfigPopup = closePopup;

        popup.querySelector('#mwi-token-threshold-save').addEventListener('click', async () => {
            const value = parseInt(input.value, 10);
            if (value >= 0) {
                await this.setThreshold(value, directionSelect.value);
            }
            closePopup();
        });

        popup.querySelector('#mwi-token-threshold-clear').addEventListener('click', async () => {
            await this.setThreshold(null, directionSelect.value);
            closePopup();
        });
    }

    disable() {
        this.closeConfigPopup?.();
        document.querySelectorAll('.mwi-task-token-threshold-btn').forEach((btn) => btn.remove());
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];

        const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
        for (const card of cards) {
            card.dataset.mwiTokenFlag = '';
            repaintTaskCard(card);
        }

        this.isInitialized = false;
    }
}

const taskTokenThreshold = new TaskTokenThreshold();

export default {
    name: 'Task Token Threshold',
    initialize: async () => {
        await taskTokenThreshold.initialize();
    },
    cleanup: () => {
        taskTokenThreshold.disable();
    },
    disable: () => {
        taskTokenThreshold.disable();
    },
};
export { TaskTokenThreshold };
