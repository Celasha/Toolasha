/**
 * Task Auto-Reroll Reminder
 * Highlights tasks that the user wants to reroll with a red/orange indicator.
 * Inverse of task reroll protection — instead of preventing rerolls,
 * it reminds the user to reroll unwanted tasks.
 *
 * Per-character configuration stored in IndexedDB.
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import storage from '../../core/storage.js';
import { t } from '../../core/i18n.js';
import { getRerollQuest, processTaskCards, watchTaskCards } from './task-card-pass.js';
import { getCharacterScopedKey, addTaskConfigButton, attachTaskBackdrop } from './task-card-controls.js';
import { repaintTaskCard, setAutoRerollRule } from './task-card-visual-state.js';
import {
    TASK_SKILL_TYPES,
    getActionSkillType,
    countActionsBySkillType,
    getTaskTypeLabel,
    getRerollTargets,
} from './task-skill-groups.js';

const STORAGE_KEY_PREFIX = 'taskAutoRerollHrids';
const SKILL_STORAGE_KEY_PREFIX = 'taskAutoRerollSkillTypes';

class TaskAutoReroll {
    constructor() {
        this.isInitialized = false;
        this.autoRerollHrids = new Set();
        this.autoRerollSkillTypes = new Set();
        this.unregisterHandlers = [];
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('taskAutoReroll')) return;

        this.isInitialized = true;

        const saved = await storage.getJSON(getCharacterScopedKey(STORAGE_KEY_PREFIX), 'settings', []);
        this.autoRerollHrids = new Set(saved);

        const savedSkills = await storage.getJSON(getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX), 'settings', []);
        this.autoRerollSkillTypes = new Set(savedSkills);

        this.unregisterHandlers.push(watchTaskCards('TaskAutoReroll', this));

        const unregisterPanel = domObserver.onClass('TaskAutoReroll-Panel', 'TasksPanel_taskSlotCount', (panel) => {
            this._injectConfigButton(panel);
        });
        this.unregisterHandlers.push(unregisterPanel);
    }

    _processAllCards() {
        processTaskCards(this);
    }

    _injectConfigButton(panel) {
        const btn = addTaskConfigButton(panel, 'mwi-task-autoreroll-btn', t('taskAutoReroll.configTooltip'), () =>
            this.openConfigPopup()
        );
        if (btn) btn.textContent = '🎯';
    }

    /**
     * Returns true if the given quest should be flagged for reroll — either its exact HRID was
     * individually added, or its action's skill type has a "select all <Skill>" rule active.
     * Resolved live against current game data so an action added by a future game update is
     * automatically covered.
     * @param {Object|null} quest
     * @returns {boolean}
     * @private
     */
    _isQuestFlagged(quest) {
        const hrid = quest?.actionHrid || quest?.monsterHrid || '';
        if (hrid && this.autoRerollHrids.has(hrid)) return true;
        if (!quest?.actionHrid || this.autoRerollSkillTypes.size === 0) return false;
        const skillType = getActionSkillType(quest.actionHrid, dataManager.getInitClientData());
        return skillType !== null && this.autoRerollSkillTypes.has(skillType);
    }

    _processTaskCard(taskCard, pass) {
        const quest = this._getQuestFromCard(taskCard, pass);
        const shouldReroll = this._isQuestFlagged(quest);

        // Write this feature's own signal; repaintTaskCard resolves the final border/badge
        // considering Task Reroll Protection and Task Token Threshold too — a manual reroll-list
        // match always wins the red border/badge, even over manual protection's green border.
        if (shouldReroll) setAutoRerollRule(taskCard, this);
        taskCard.dataset.mwiAutoReroll = shouldReroll ? '1' : '';
        repaintTaskCard(taskCard);
    }

    _getQuestFromCard(taskCard, pass) {
        return getRerollQuest(taskCard, pass);
    }

    async toggleHrid(hrid) {
        if (this.autoRerollHrids.has(hrid)) {
            this.autoRerollHrids.delete(hrid);
        } else {
            this.autoRerollHrids.add(hrid);
        }
        await this._save();
        this._processAllCards();
        return this.autoRerollHrids.has(hrid);
    }

    async toggleSkillType(skillType) {
        if (this.autoRerollSkillTypes.has(skillType)) {
            this.autoRerollSkillTypes.delete(skillType);
        } else {
            this.autoRerollSkillTypes.add(skillType);
        }
        await this._saveSkillTypes();
        this._processAllCards();
        return this.autoRerollSkillTypes.has(skillType);
    }

    async _save() {
        await storage.setJSON(
            getCharacterScopedKey(STORAGE_KEY_PREFIX),
            Array.from(this.autoRerollHrids),
            'settings',
            true
        );
    }

    async _saveSkillTypes() {
        await storage.setJSON(
            getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX),
            Array.from(this.autoRerollSkillTypes),
            'settings',
            true
        );
    }

    openConfigPopup() {
        if (this.closeConfigPopup) {
            this.closeConfigPopup();
            return;
        }

        const gameData = dataManager.getInitClientData();
        if (!gameData) return;

        const { items, zoneMonsters } = getRerollTargets(gameData);

        const popup = document.createElement('div');
        popup.id = 'mwi-task-autoreroll-popup';
        popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(239, 68, 68, 0.5);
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
            border-bottom: 1px solid rgba(239, 68, 68, 0.3);
            flex-shrink: 0;
        `;
        header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#ef4444;">${t('taskAutoReroll.autoRerollListTitle')}</span>
            <button id="mwi-task-autoreroll-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">\u00d7</button>
        `;

        const searchDiv = document.createElement('div');
        searchDiv.style.cssText = 'padding: 8px 14px; flex-shrink: 0;';
        const searchInput = document.createElement('input');
        searchInput.type = 'search';
        searchInput.placeholder = t('taskAutoReroll.searchPlaceholder');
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
                    const active = this.autoRerollSkillTypes.has(skillType);
                    const count = skillCounts[skillType] || 0;
                    return `<span data-skill="${skillType}" style="
                        cursor:pointer; user-select:none; font-size:11px; padding:3px 8px; border-radius:12px;
                        background:${active ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.06)'};
                        border:1px solid ${active ? '#ef4444' : 'rgba(255,255,255,0.15)'};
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
                          return zoneMonsters[i.hrid]?.some((m) => this.autoRerollHrids.has(m));
                      }
                      if (this.autoRerollHrids.has(i.hrid)) return true;
                      const skillType = getActionSkillType(i.hrid, gameData);
                      return skillType !== null && this.autoRerollSkillTypes.has(skillType);
                  });

            let html = '';
            if (!query && filtered.length === 0) {
                html = `<div style="color:#666; text-align:center; padding:20px 0;">${t('taskAutoReroll.noAutoRerollTasksMessage')}</div>`;
            }

            for (const item of filtered.slice(0, 50)) {
                let checkmark, checkColor, nameColor, typeLabel;

                if (item.isZone) {
                    const monsters = zoneMonsters[item.hrid] || [];
                    const markedCount = monsters.filter((m) => this.autoRerollHrids.has(m)).length;
                    const allMarked = markedCount === monsters.length;
                    checkmark = allMarked ? '\u2713' : markedCount > 0 ? '~' : '';
                    checkColor = markedCount > 0 ? '#ef4444' : '#444';
                    nameColor = markedCount > 0 ? '#e0e0e0' : '#aaa';
                    typeLabel = t('taskAutoReroll.zoneTypeLabel', { count: monsters.length });
                } else {
                    const isMarked = this.autoRerollHrids.has(item.hrid);
                    const skillType = getActionSkillType(item.hrid, gameData);
                    const viaSkill = !isMarked && skillType !== null && this.autoRerollSkillTypes.has(skillType);
                    checkmark = isMarked ? '\u2713' : viaSkill ? '\u{1F512}' : '';
                    checkColor = isMarked || viaSkill ? '#ef4444' : '#444';
                    nameColor = isMarked || viaSkill ? '#e0e0e0' : '#aaa';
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
                html += `<div style="color:#666; text-align:center; padding:8px;">${t('taskAutoReroll.moreResultsRefineSearch', { count: filtered.length - 50 })}</div>`;
            }

            listContainer.innerHTML = html;

            listContainer.querySelectorAll('[data-hrid]').forEach((row) => {
                row.addEventListener('click', async () => {
                    if (row.dataset.zone === '1') {
                        const monsters = zoneMonsters[row.dataset.hrid] || [];
                        const allMarked = monsters.every((m) => this.autoRerollHrids.has(m));
                        for (const m of monsters) {
                            if (allMarked) {
                                this.autoRerollHrids.delete(m);
                            } else {
                                this.autoRerollHrids.add(m);
                            }
                        }
                        await this._save();
                        this._processAllCards();
                    } else {
                        await this.toggleHrid(row.dataset.hrid);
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
        popup.appendChild(listContainer);
        document.body.appendChild(popup);

        renderList('');
        searchInput.focus();

        this.closeConfigPopup = attachTaskBackdrop(popup, '#mwi-task-autoreroll-close', () => {
            clearTimeout(searchTimeout);
            this.closeConfigPopup = null;
        });
    }

    disable() {
        this.closeConfigPopup?.();
        document.querySelectorAll('.mwi-task-autoreroll-btn').forEach((btn) => btn.remove());
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];

        const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
        for (const card of cards) {
            card.dataset.mwiAutoReroll = '';
            repaintTaskCard(card);
        }

        this.isInitialized = false;
    }
}

const taskAutoReroll = new TaskAutoReroll();

export default {
    name: 'Task Auto-Reroll Reminder',
    initialize: async () => {
        await taskAutoReroll.initialize();
    },
    cleanup: () => {
        taskAutoReroll.disable();
    },
    disable: () => {
        taskAutoReroll.disable();
    },
};
export { TaskAutoReroll };
