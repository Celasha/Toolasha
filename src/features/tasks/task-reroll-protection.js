/**
 * Task Reroll Protection
 * Prevents accidental rerolling of desirable tasks by highlighting protected tasks
 * and requiring a confirmation click before rerolling.
 *
 * Users configure which action/monster HRIDs to protect. When a task matches,
 * reroll choices are locked for three seconds before a confirmation click is allowed.
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import storage from '../../core/storage.js';
import { getRerollQuest, processTaskCards, watchTaskCards } from './task-card-pass.js';
import { getCharacterScopedKey, addTaskConfigButton, attachTaskBackdrop } from './task-card-controls.js';
import { isRerollRecommended, repaintTaskCard } from './task-card-visual-state.js';
import {
    TASK_SKILL_TYPES,
    getActionSkillType,
    countActionsBySkillType,
    getTaskTypeLabel,
    getRerollTargets,
} from './task-skill-groups.js';
import { normalizeGameNumbers } from '../../utils/number-parser.js';

const STORAGE_KEY_PREFIX = 'taskProtectedHrids';
const SKILL_STORAGE_KEY_PREFIX = 'taskProtectedSkillTypes';
const CAP_ENABLED_KEY = 'taskCapProtection';
const CAP_COIN_KEY = 'taskCapCoinThreshold';
const CAP_COWBELL_KEY = 'taskCapCowbellThreshold';
// storage.get's own defaultValue param defaults to null, so passing `undefined` to mean
// "no value" would be swallowed by its own default substitution before we could inspect it.
const NO_SCOPED_VALUE = Symbol('no-scoped-cap-protection-value');

class TaskRerollProtection {
    constructor() {
        this.isInitialized = false;
        this.protectedHrids = new Set();
        this.protectedSkillTypes = new Set();
        this.capProtectionEnabled = false;
        this.coinThreshold = 320000;
        this.cowbellThreshold = 32;
        this.unregisterHandlers = [];
        this.confirmTimers = new WeakMap(); // taskCard → timeout ID
    }

    /**
     * Load cap protection settings for the current character. On a character's first load
     * since per-character scoping was introduced, no scoped key exists yet — migrate the
     * one-time legacy global value instead of silently resetting to defaults, then persist
     * it under the scoped key so this only runs once per character.
     * @private
     */
    async _loadCapProtection(owner = this.owner) {
        const characterId = dataManager.getCurrentCharacterId();
        const current = () => this.owner === owner && characterId === dataManager.getCurrentCharacterId();
        const scopedEnabled = await storage.get(getCharacterScopedKey(CAP_ENABLED_KEY), 'settings', NO_SCOPED_VALUE);
        if (!current()) return;
        const migrate = scopedEnabled === NO_SCOPED_VALUE;
        const [enabled, coin, cowbell] = await Promise.all([
            migrate ? storage.get(CAP_ENABLED_KEY, 'settings', false) : scopedEnabled,
            storage.get(migrate ? CAP_COIN_KEY : getCharacterScopedKey(CAP_COIN_KEY), 'settings', 320000),
            storage.get(migrate ? CAP_COWBELL_KEY : getCharacterScopedKey(CAP_COWBELL_KEY), 'settings', 32),
        ]);
        if (!current()) return;
        this.capProtectionEnabled = enabled;
        this.coinThreshold = coin;
        this.cowbellThreshold = cowbell;
        if (migrate) await this._saveCapProtection(true);
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('taskRerollProtection')) return;

        this.isInitialized = true;
        const owner = { characterId: dataManager.getCurrentCharacterId() };
        this.owner = owner;
        const [saved, savedSkills] = await Promise.all([
            storage.getJSON(getCharacterScopedKey(STORAGE_KEY_PREFIX), 'settings', []),
            storage.getJSON(getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX), 'settings', []),
            this._loadCapProtection(owner),
        ]);
        if (this.owner !== owner || owner.characterId !== dataManager.getCurrentCharacterId()) return;
        this.protectedHrids = new Set(saved);
        this.protectedSkillTypes = new Set(savedSkills);

        this.unregisterHandlers.push(watchTaskCards('TaskRerollProtection', this));

        const unregisterPanel = domObserver.onClass(
            'TaskRerollProtection-Panel',
            'TasksPanel_taskSlotCount',
            (panel) => {
                this._injectConfigButton(panel);
            }
        );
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
     * Inject a shield config button into the task panel header.
     * @param {HTMLElement} panel - The TasksPanel_taskSlotCount element
     * @private
     */
    _injectConfigButton(panel) {
        const btn = addTaskConfigButton(
            panel,
            'mwi-task-protection-btn',
            t('taskRerollProtection.configureTooltip'),
            () => this.openConfigPopup()
        );
        if (btn) btn.textContent = '🛡️';
    }

    /**
     * Returns true if the given quest is protected — either its exact HRID was individually
     * added, or its action's skill type has a "select all <Skill>" rule active. The skill check
     * is resolved live against current game data every call, so an action added to a skill by a
     * future game update is automatically covered without needing to revisit the popup.
     * @param {Object|null} quest
     * @returns {boolean}
     * @private
     */
    _isQuestProtected(quest) {
        const hrid = quest?.actionHrid || quest?.monsterHrid || '';
        if (hrid && this.protectedHrids.has(hrid)) return true;
        if (!quest?.actionHrid || this.protectedSkillTypes.size === 0) return false;
        const skillType = getActionSkillType(quest.actionHrid, dataManager.getInitClientData());
        return skillType !== null && this.protectedSkillTypes.has(skillType);
    }

    /**
     * Update protection status and ensure the document click handler is active.
     * @param {HTMLElement} taskCard
     * @private
     */
    _processTaskCard(taskCard, pass) {
        const quest = this._getQuestFromCard(taskCard, pass);
        const isProtected = this._isQuestProtected(quest);

        const isAtCap = this.capProtectionEnabled && this._questIsAtCap(quest);

        // Write this feature's own signal; repaintTaskCard resolves the final border/badge
        // considering Task Auto-Reroll and Task Token Threshold too, so a reroll-worthy signal
        // from either of those always wins the red border/badge over this green/orange one,
        // regardless of which feature's DOM hook happens to fire last.
        taskCard.dataset.mwiProtected =
            isProtected && !config.getSetting('taskRerollProtection_hideHighlight') ? '1' : '';
        taskCard.dataset.mwiAtCap = isAtCap ? '1' : '';
        repaintTaskCard(taskCard);

        this._wireRerollInterception();
    }

    /**
     * Returns true if the quest's reroll cost meets or exceeds the configured threshold.
     * Coin progression: 10K → 20K → 40K → 80K → 160K → 320K (hard cap)
     * Cowbell progression: 1 → 2 → 4 → 8 → 16 → 32 (hard cap)
     * @param {Object|null} quest
     * @returns {boolean}
     * @private
     */
    _questIsAtCap(quest) {
        if (!quest) return false;
        const coinCost = Math.min(10000 * Math.pow(2, quest.coinRerollCount), 320000);
        const cowbellCost = Math.min(Math.pow(2, quest.cowbellRerollCount), 32);
        return coinCost >= this.coinThreshold || cowbellCost >= this.cowbellThreshold;
    }

    /**
     * Extract quest data from a task card via React fiber traversal.
     * Tries multiple anchor elements to find the quest in the fiber tree.
     * @param {HTMLElement} taskCard
     * @returns {Object|null} Quest object with actionHrid/monsterHrid
     * @private
     */
    _getQuestFromCard(taskCard, pass) {
        return getRerollQuest(taskCard, pass);
    }

    /**
     * Capture reroll choices before React delegates the click at the root.
     * @private
     */
    _wireRerollInterception() {
        if (this._documentInterceptorAttached) return;
        this._documentInterceptorAttached = true;
        const onClick = (e) => {
            if (!config.getSetting('taskRerollProtection')) return;

            const btn = e.target.closest('button');
            if (!btn) return;

            if (btn.classList.contains('Button_success__6d6kU')) return;
            if (btn.classList.contains('Button_buy__3s24l')) return;

            // Only intercept actual reroll actions (Pay / Free Reroll), not the initial "Reroll" expand button.
            // The game renders all three reroll choices (pay cowbells, pay coins, MooPass free reroll)
            // inside RandomTask_rerollOptionsContainer — use that locale-independent container first;
            // keep the English text checks as fallback (and for simpler DOM in tests).
            const btnText = btn.textContent?.trim() || '';
            const isRerollOption = !!btn.closest('[class*="RandomTask_rerollOptionsContainer"]');
            const isPayButton = btnText.startsWith('Pay');
            const isFreeReroll = btnText.toLowerCase().includes('free');
            if (!isRerollOption && !isPayButton && !isFreeReroll) return;

            const card = btn.closest('[class*="RandomTask_randomTask"]');
            if (!card) return;

            // Check if this task is protected — but a reroll-worthy signal (manual
            // auto-reroll list match, or token threshold qualifying) already overrides
            // the visual protection border, so it must also bypass the click lockdown;
            // otherwise a task shown in red would still block the very reroll it's
            // recommending. The cost-based cap lockdown below is unaffected.
            const quest = this._getQuestFromCard(card);
            const isRerollWorthy = isRerollRecommended(card, quest);
            const isPerTaskProtected = this._isQuestProtected(quest) && !isRerollWorthy;

            const isCapProtected = this.capProtectionEnabled && this._isRerollAtCap(btnText);

            if (!isPerTaskProtected && !isCapProtected) return;

            const warningMsg = isPerTaskProtected
                ? t('taskRerollProtection.protectedTaskWarning')
                : t('taskRerollProtection.rerollAtCapWarning');

            // Phase 2: confirmation window is open — allow the reroll through
            if (card.dataset.mwiRerollConfirmed === '1') {
                card.dataset.mwiRerollConfirmed = '';
                this._clearWarning(card);
                return;
            }

            // Always block during any protection state (lockdown or waiting for confirm)
            e.preventDefault();
            e.stopImmediatePropagation();

            // Phase 1: lockdown active — absorb click silently
            if (card.dataset.mwiRerollLocked === '1') return;

            // Initial click — start 3s lockdown
            card.dataset.mwiRerollLocked = '1';
            this._showWarning(card, warningMsg);

            const existingTimer = this.confirmTimers.get(card);
            if (existingTimer) clearTimeout(existingTimer);

            // After 3s lockdown → open confirmation window
            const lockdownTimer = setTimeout(() => {
                card.dataset.mwiRerollLocked = '';
                card.dataset.mwiRerollConfirmed = '1';
                this._showWarning(card, t('taskRerollProtection.confirmRerollMessage'));

                // Auto-clear confirmation after another 3s
                const confirmTimer = setTimeout(() => {
                    card.dataset.mwiRerollConfirmed = '';
                    this._clearWarning(card);
                }, 3000);
                this.confirmTimers.set(card, confirmTimer);
            }, 3000);
            this.confirmTimers.set(card, lockdownTimer);
        };
        document.addEventListener('click', onClick, true);
        this.unregisterHandlers.push(() => {
            document.removeEventListener('click', onClick, true);
            this._documentInterceptorAttached = false;
        });
    }

    /**
     * Show warning overlay on a task card.
     * @param {HTMLElement} taskCard
     * @param {string} message - Localized warning
     * @private
     */
    _showWarning(taskCard, message) {
        this._clearWarning(taskCard);

        const warning = document.createElement('div');
        warning.className = 'mwi-reroll-warning';
        warning.style.cssText = `
            position: absolute;
            bottom: 4px;
            left: 0;
            right: 0;
            text-align: center;
            font-size: 11px;
            font-weight: 700;
            color: #ff6b6b;
            background: rgba(0, 0, 0, 0.85);
            padding: 3px 8px;
            border-radius: 4px;
            z-index: 10;
            pointer-events: none;
            animation: mwi-blink 0.5s ease-in-out 2;
        `;
        warning.textContent = message;

        // Ensure task card has relative positioning for absolute child
        const currentPos = getComputedStyle(taskCard).position;
        if (currentPos === 'static') {
            taskCard.style.position = 'relative';
        }

        taskCard.appendChild(warning);
    }

    /**
     * Clear warning overlay from a task card.
     * @param {HTMLElement} taskCard
     * @private
     */
    _clearWarning(taskCard) {
        const existing = taskCard.querySelector('.mwi-reroll-warning');
        if (existing) existing.remove();
    }

    /**
     * Add an HRID to the protected list.
     * @param {string} hrid - Action or monster HRID
     */
    async addProtected(hrid) {
        this.protectedHrids.add(hrid);
        await this._save();
        this._processAllCards();
    }

    /**
     * Remove an HRID from the protected list.
     * @param {string} hrid - Action or monster HRID
     */
    async removeProtected(hrid) {
        this.protectedHrids.delete(hrid);
        await this._save();
        this._processAllCards();
    }

    /**
     * Toggle an HRID in the protected list.
     * @param {string} hrid
     * @returns {boolean} New state (true = protected)
     */
    async toggleProtected(hrid) {
        if (this.protectedHrids.has(hrid)) {
            this.protectedHrids.delete(hrid);
        } else {
            this.protectedHrids.add(hrid);
        }
        await this._save();
        this._processAllCards();
        return this.protectedHrids.has(hrid);
    }

    /**
     * Get all protected HRIDs.
     * @returns {Set<string>}
     */
    getProtectedHrids() {
        return this.protectedHrids;
    }

    /**
     * Toggle a skill type's "select all" protection rule.
     * @param {string} skillType - Skill type key (e.g. '/action_types/brewing')
     * @returns {boolean} New state (true = protected)
     */
    async toggleSkillType(skillType) {
        if (this.protectedSkillTypes.has(skillType)) {
            this.protectedSkillTypes.delete(skillType);
        } else {
            this.protectedSkillTypes.add(skillType);
        }
        await this._saveSkillTypes();
        this._processAllCards();
        return this.protectedSkillTypes.has(skillType);
    }

    /**
     * Check if a task card is protected.
     * @param {HTMLElement} taskCard
     * @returns {boolean}
     */
    isTaskProtected(taskCard, pass) {
        const quest = this._getQuestFromCard(taskCard, pass);
        return this._isQuestProtected(quest);
    }

    /**
     * Save protected list to storage.
     * @private
     */
    async _save() {
        await storage.setJSON(
            getCharacterScopedKey(STORAGE_KEY_PREFIX),
            Array.from(this.protectedHrids),
            'settings',
            true
        );
    }

    /**
     * Save protected skill-type list to storage.
     * @private
     */
    async _saveSkillTypes() {
        await storage.setJSON(
            getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX),
            Array.from(this.protectedSkillTypes),
            'settings',
            true
        );
    }

    /**
     * Returns true if the reroll button text represents a cost meeting the configured threshold.
     * Coin costs are always >= 10000 (formatted with K); cowbell costs are <= 32.
     * @param {string} btnText
     * @returns {boolean}
     * @private
     */
    _isRerollAtCap(btnText) {
        const match = normalizeGameNumbers(btnText).match(/([\d.]+)(K?)/);
        if (!match) return false;
        const raw = parseFloat(match[1]);
        const cost = match[2] === 'K' ? raw * 1000 : raw;
        if (cost >= 1000) return cost >= this.coinThreshold;
        return cost >= this.cowbellThreshold;
    }

    /**
     * Persist cap protection toggle and thresholds.
     * @private
     */
    async _saveCapProtection(immediate = false) {
        // Capture all three keys and values for the same character before awaiting storage.
        await Promise.all([
            storage.set(getCharacterScopedKey(CAP_ENABLED_KEY), this.capProtectionEnabled, 'settings', immediate),
            storage.set(getCharacterScopedKey(CAP_COIN_KEY), this.coinThreshold, 'settings', immediate),
            storage.set(getCharacterScopedKey(CAP_COWBELL_KEY), this.cowbellThreshold, 'settings', immediate),
        ]);
    }

    /**
     * Open the configuration popup for managing protected tasks.
     */
    openConfigPopup() {
        if (this.closeConfigPopup) {
            this.closeConfigPopup();
            return;
        }

        const gameData = dataManager.getInitClientData();
        if (!gameData) return;

        const { items, zoneMonsters } = getRerollTargets(gameData);

        const popup = document.createElement('div');
        popup.id = 'mwi-task-protection-popup';
        popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(74, 158, 255, 0.5);
            border-radius: 10px;
            width: 400px;
            max-height: 500px;
            display: flex;
            flex-direction: column;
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
            border-bottom: 1px solid rgba(74, 158, 255, 0.3);
            flex-shrink: 0;
        `;
        header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#4a9eff;">${t('taskRerollProtection.popupTitle')}</span>
            <button id="mwi-task-protection-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">×</button>
        `;

        const searchDiv = document.createElement('div');
        searchDiv.style.cssText = 'padding: 8px 14px; flex-shrink: 0;';
        const searchInput = document.createElement('input');
        searchInput.type = 'search';
        searchInput.placeholder = t('taskRerollProtection.searchPlaceholder');
        searchInput.style.cssText = `
            width: 100%;
            padding: 6px 10px;
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 6px;
            color: #e0e0e0;
            font-size: 13px;
            font-family: inherit;
            outline: none;
        `;
        searchDiv.appendChild(searchInput);

        // Skill bulk-select bar — "select all <Skill>" toggles, live against current game data
        const skillCounts = countActionsBySkillType(gameData);
        const skillBar = document.createElement('div');
        skillBar.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; padding:0 14px 8px; flex-shrink:0;';
        const renderSkillBar = () => {
            skillBar.innerHTML = Object.entries(TASK_SKILL_TYPES)
                .map(([skillType, label]) => {
                    const active = this.protectedSkillTypes.has(skillType);
                    const count = skillCounts[skillType] || 0;
                    return `<span data-skill="${skillType}" style="
                        cursor:pointer; user-select:none; font-size:11px; padding:3px 8px; border-radius:12px;
                        background:${active ? 'rgba(76,175,80,0.25)' : 'rgba(255,255,255,0.06)'};
                        border:1px solid ${active ? '#4caf50' : 'rgba(255,255,255,0.15)'};
                        color:${active ? '#e0e0e0' : '#aaa'};
                    ">${label} (${count})</span>`;
                })
                .join('');
            skillBar.querySelectorAll('[data-skill]').forEach((chip) => {
                chip.addEventListener('click', async () => {
                    await this.toggleSkillType(chip.dataset.skill);
                    renderSkillBar();
                    renderList(searchInput.value.trim());
                });
            });
        };
        renderSkillBar();

        const listContainer = document.createElement('div');
        listContainer.style.cssText = 'flex: 1; overflow-y: auto; padding: 4px 14px;';

        const renderList = (query) => {
            const lower = query.toLowerCase();
            const filtered = query
                ? items.filter((i) => i.name.toLowerCase().includes(lower))
                : items.filter((i) => {
                      if (i.isZone) {
                          // Show zone if any of its monsters are protected
                          return zoneMonsters[i.hrid]?.some((m) => this.protectedHrids.has(m));
                      }
                      if (this.protectedHrids.has(i.hrid)) return true;
                      const skillType = getActionSkillType(i.hrid, gameData);
                      return skillType !== null && this.protectedSkillTypes.has(skillType);
                  });

            let html = '';
            if (!query && filtered.length === 0) {
                html = `<div style="color:#666; text-align:center; padding:20px 0;">${t('taskRerollProtection.noProtectedTasksMessage')}</div>`;
            }

            for (const item of filtered.slice(0, 50)) {
                let checkmark, checkColor, nameColor, typeLabel;

                if (item.isZone) {
                    const monsters = zoneMonsters[item.hrid] || [];
                    const protectedCount = monsters.filter((m) => this.protectedHrids.has(m)).length;
                    const allProtected = protectedCount === monsters.length;
                    checkmark = allProtected ? '✓' : protectedCount > 0 ? '~' : '';
                    checkColor = protectedCount > 0 ? '#4a9eff' : '#444';
                    nameColor = protectedCount > 0 ? '#e0e0e0' : '#aaa';
                    typeLabel = t('taskRerollProtection.zoneTypeLabel', { count: monsters.length });
                } else {
                    const isProtected = this.protectedHrids.has(item.hrid);
                    const skillType = getActionSkillType(item.hrid, gameData);
                    const viaSkill = !isProtected && skillType !== null && this.protectedSkillTypes.has(skillType);
                    checkmark = isProtected ? '✓' : viaSkill ? '🔒' : '';
                    checkColor = isProtected || viaSkill ? '#4caf50' : '#444';
                    nameColor = isProtected || viaSkill ? '#e0e0e0' : '#aaa';
                    typeLabel = getTaskTypeLabel(item.type);
                }

                const borderColor = item.isZone ? '#2a2a4e' : '#1a1a2e';
                html += `<div data-hrid="${item.hrid}" ${item.isZone ? 'data-zone="1"' : ''} style="
                    display:flex; align-items:center; gap:8px; padding:5px 4px;
                    cursor:pointer; border-bottom:1px solid ${borderColor};
                    transition: background 0.1s;
                " onmouseover="this.style.background='rgba(255,255,255,0.04)'"
                   onmouseout="this.style.background=''">
                    <span style="width:18px; text-align:center; color:${checkColor}; font-weight:700;">${checkmark}</span>
                    <span style="flex:1; color:${nameColor};">${item.name}</span>
                    <span style="color:#666; font-size:11px;">${typeLabel}</span>
                </div>`;
            }

            if (filtered.length > 50) {
                html += `<div style="color:#666; text-align:center; padding:8px;">${t('taskRerollProtection.moreResultsRefineSearch', { count: filtered.length - 50 })}</div>`;
            }

            listContainer.innerHTML = html;

            listContainer.querySelectorAll('[data-hrid]').forEach((row) => {
                row.addEventListener('click', async () => {
                    if (row.dataset.zone === '1') {
                        const monsters = zoneMonsters[row.dataset.hrid] || [];
                        const allProtected = monsters.every((m) => this.protectedHrids.has(m));
                        for (const m of monsters) {
                            if (allProtected) {
                                this.protectedHrids.delete(m);
                            } else {
                                this.protectedHrids.add(m);
                            }
                        }
                        await this._save();
                        this._processAllCards();
                    } else {
                        await this.toggleProtected(row.dataset.hrid);
                    }
                    renderList(searchInput.value.trim());
                });
            });
        };

        let searchTimeout;
        searchInput.addEventListener('input', () => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => renderList(searchInput.value.trim()), 150);
        });

        popup.appendChild(header);
        popup.appendChild(searchDiv);
        popup.appendChild(skillBar);

        const capRow = document.createElement('div');
        capRow.style.cssText = `
            display: flex; align-items: center; gap: 8px;
            padding: 7px 14px;
            border-bottom: 1px solid rgba(74, 158, 255, 0.2);
            border-top: 1px solid rgba(74, 158, 255, 0.2);
            cursor: pointer;
            flex-shrink: 0;
        `;

        const COIN_OPTIONS = [10000, 20000, 40000, 80000, 160000, 320000];
        const COWBELL_OPTIONS = [1, 2, 4, 8, 16, 32];
        const selectCss = `
            background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.2);
            border-radius: 4px; color: #e0e0e0; font-size: 11px; padding: 2px 4px; cursor: pointer;
        `;

        const renderCapRow = () => {
            const on = this.capProtectionEnabled;
            if (on) {
                const coinOpts = COIN_OPTIONS.map(
                    (v) =>
                        `<option value="${v}" ${v === this.coinThreshold ? 'selected' : ''}>${v / 1000 + 'K'}💰</option>`
                ).join('');
                const cowbellOpts = COWBELL_OPTIONS.map(
                    (v) => `<option value="${v}" ${v === this.cowbellThreshold ? 'selected' : ''}>${v}🔔</option>`
                ).join('');
                capRow.innerHTML = `
                    <span style="width:18px; text-align:center; color:#f0a830; font-weight:700;">✓</span>
                    <span style="color:#e0e0e0;">${t('taskRerollProtection.blockRerollsAtLabel')}</span>
                    <select id="mwi-cap-coin" style="${selectCss}">${coinOpts}</select>
                    <select id="mwi-cap-cowbell" style="${selectCss}">${cowbellOpts}</select>
                `;
                for (const [id, field] of [
                    ['mwi-cap-coin', 'coinThreshold'],
                    ['mwi-cap-cowbell', 'cowbellThreshold'],
                ]) {
                    const select = capRow.querySelector('#' + id);
                    select.addEventListener('click', (e) => e.stopPropagation());
                    select.addEventListener('change', async (e) => {
                        this[field] = parseInt(e.target.value, 10);
                        this._processAllCards();
                        await this._saveCapProtection();
                    });
                }
            } else {
                capRow.innerHTML = `
                    <span style="width:18px; text-align:center; color:#444; font-weight:700;"></span>
                    <span style="flex:1; color:#aaa;">${t('taskRerollProtection.blockRerollsAtCapLabel')}</span>
                    <span style="color:#888; font-size:11px;">${t('taskRerollProtection.capDisplayDefault')}</span>
                `;
            }
        };
        renderCapRow();

        capRow.addEventListener('click', async () => {
            this.capProtectionEnabled = !this.capProtectionEnabled;
            renderCapRow();
            this._processAllCards();
            await this._saveCapProtection();
        });
        capRow.addEventListener('mouseover', () => {
            capRow.style.background = 'rgba(255,255,255,0.04)';
        });
        capRow.addEventListener('mouseout', () => {
            capRow.style.background = '';
        });

        popup.appendChild(capRow);
        popup.appendChild(listContainer);
        document.body.appendChild(popup);

        renderList('');
        searchInput.focus();

        this.closeConfigPopup = attachTaskBackdrop(popup, '#mwi-task-protection-close', () => {
            clearTimeout(searchTimeout);
            this.closeConfigPopup = null;
        });
    }

    disable() {
        this.closeConfigPopup?.();
        document.querySelectorAll('.mwi-task-protection-btn').forEach((btn) => btn.remove());
        this.owner = null;
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];

        const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
        for (const card of cards) {
            card.dataset.mwiProtected = '';
            card.dataset.mwiAtCap = '';
            repaintTaskCard(card);
            this._clearWarning(card);
        }

        this.isInitialized = false;
    }
}

const taskRerollProtection = new TaskRerollProtection();

export default {
    name: 'Task Reroll Protection',
    initialize: async () => {
        await taskRerollProtection.initialize();
    },
    cleanup: () => {
        taskRerollProtection.disable();
    },
    disable: () => {
        taskRerollProtection.disable();
    },
    openConfigPopup: () => {
        taskRerollProtection.openConfigPopup();
    },
    isTaskProtected: (taskCard, pass) => taskRerollProtection.isTaskProtected(taskCard, pass),
};
export { TaskRerollProtection };
