/**
 * XP/hr Tracker
 * Shows live XP/hr rates on skill bars and time-to-level-up in skill tooltips
 */

import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import { formatKMB } from '../../utils/formatters.js';
import { getBarSkillHrid, removeXPLabel, updateXPLabel } from './xp-label.js';
import { getSkillHridFromIconHref } from '../../utils/game-lookups.js';
import { pushXP, WINDOW_10M, WINDOW_1H, WINDOW_1D, WINDOW_1W } from '../leaderboard/xp-history.js';

const STORE_NAME = 'xpHistory';

const COMBAT_SKILL_IDS = new Set(['stamina', 'intelligence', 'attack', 'melee', 'defense', 'ranged', 'magic']);
const SKILL_HRID_TO_ID = Object.fromEntries(
    [
        'total_level',
        'milking',
        'foraging',
        'woodcutting',
        'cheesesmithing',
        'crafting',
        'tailoring',
        'cooking',
        'brewing',
        'alchemy',
        'enhancing',
        ...COMBAT_SKILL_IDS,
    ].map((id) => [`/skills/${id}`, id])
);

/** Only the endpoints of the ten-minute window are used by the sidebar and tooltip. */
function recentRate(history) {
    if (history.length < 2) return 0;
    const cutoff = Date.now() - WINDOW_10M;
    const last = history[history.length - 1];
    if (last.t < cutoff) return 0;
    let first = last;
    for (let i = history.length - 2; i >= 0 && history[i].t >= cutoff; i--) {
        first = history[i];
    }
    const elapsed = last.t - first.t;
    return elapsed > 0 ? ((last.xp - first.xp) / elapsed) * WINDOW_1H : 0;
}

/**
 * Format a time-to-level duration in ms to a human-readable string.
 * @param {number} ms
 * @returns {string}
 */
function formatTimeLeft(ms) {
    const m1 = 60 * 1000;

    const w = Math.floor(ms / WINDOW_1W);
    const d = Math.floor((ms % WINDOW_1W) / WINDOW_1D);
    const h = Math.floor((ms % WINDOW_1D) / WINDOW_1H);
    const m = Math.ceil((ms % WINDOW_1H) / m1);

    const parts = [];

    if (w >= 1) parts.push(t('xpTracker.timeWeeks', { n: w }));
    if (d >= 1) parts.push(t('xpTracker.timeDays', { n: d }));
    if (ms < WINDOW_1W && h >= 1) parts.push(t('xpTracker.timeHours', { n: h }));
    if (ms < 6 * WINDOW_1H && m >= 1) parts.push(t('xpTracker.timeMinutes', { n: m }));

    if (parts.length === 0) return t('xpTracker.lessThanOneMinute');
    return parts.join(t('xpTracker.timePartSeparator'));
}

class XPTracker {
    constructor() {
        this.initialized = false;
        this.characterId = null;
        this.xpHistory = {}; // skillId → [{t, xp}]
        this.combatSession = {}; // skillId → { startExp, startTime, lastExp }
        this.unregisterObservers = [];
        this.lifecycle = 0;
        this.historyRequest = 0;
        this.loadingHistory = false;
    }

    async initialize() {
        if (this.initialized) return;
        if (!config.getSetting('xpTracker') && !config.getSetting('xpTracker_timeTillLevel')) return;

        const lifecycle = ++this.lifecycle;
        this.initialized = true;

        const characterInitHandler = async (data) => {
            if (lifecycle === this.lifecycle) await this._onCharacterInit(data);
        };

        const actionCompletedHandler = (data) => {
            if (lifecycle === this.lifecycle) this._onActionCompleted(data);
        };

        dataManager.on('character_initialized', characterInitHandler);
        dataManager.on('action_completed', actionCompletedHandler);

        const actionsUpdatedHandler = (data) => {
            if (!Array.isArray(data.endCharacterActions)) return;
            const combatDone = data.endCharacterActions.some(
                (a) => a?.actionHrid?.startsWith('/actions/combat/') && a.isDone === true
            );
            if (combatDone) this._resetCombatSession();
        };

        const cancelActionHandler = () => {
            this._resetCombatSession();
        };

        webSocketHook.on('actions_updated', actionsUpdatedHandler);
        webSocketHook.on('cancel_character_action', cancelActionHandler);

        this.unregisterObservers.push(() => {
            dataManager.off('character_initialized', characterInitHandler);
            dataManager.off('action_completed', actionCompletedHandler);
            webSocketHook.off('actions_updated', actionsUpdatedHandler);
            webSocketHook.off('cancel_character_action', cancelActionHandler);
        });

        // If character data is already loaded, initialize immediately
        if (dataManager.characterData) {
            await this._onCharacterInit(dataManager.characterData);
        }

        // Watch for skill tooltip appearing
        if (lifecycle === this.lifecycle) this._watchSkillTooltip();
    }

    /**
     * Handle init_character_data — record starting XP snapshot.
     */
    async _onCharacterInit(data) {
        const charId = data?.character?.id;
        if (!charId) return;

        const request = ++this.historyRequest;
        this.characterId = charId;
        this.combatSession = {};

        // Keep actions arriving during the read isolated from the previous character.
        const pending = {};
        this.xpHistory = pending;
        this.loadingHistory = true;
        const t = data.currentTimestamp ? +new Date(data.currentTimestamp) : Date.now();
        // DataManager mutates its skill objects as actions finish during the read.
        const characterSkills = (data.characterSkills || []).map(({ skillHrid, experience }) => ({
            skillHrid,
            experience,
        }));
        const stored = await storage.get(`xpHistory_${charId}`, STORE_NAME, {});
        if (request !== this.historyRequest) return;
        this.xpHistory = stored;
        this.loadingHistory = false;

        characterSkills.forEach((skill) => this._recordSkill(skill, t));

        for (const [skillId, points] of Object.entries(pending)) {
            const history = (this.xpHistory[skillId] ??= []);
            for (const point of points) pushXP(history, point);
        }

        this._saveAndRefresh();
    }

    _recordSkill({ skillHrid, experience }, t) {
        const skillId = SKILL_HRID_TO_ID[skillHrid];
        if (!skillId) return;
        const history = (this.xpHistory[skillId] ||= []);
        pushXP(history, { t, xp: experience });
        return skillId;
    }

    _saveAndRefresh() {
        storage.set(`xpHistory_${this.characterId}`, this.xpHistory, STORE_NAME);
        this._updateNavBars();
    }

    /**
     * Handle action_completed — record updated XP for each changed skill.
     */
    _onActionCompleted(data) {
        if (!this.characterId) return;

        const skills = data.endCharacterSkills || [];
        if (skills.length === 0) return;

        const t = skills[0].updatedAt ? +new Date(skills[0].updatedAt) : Date.now();

        skills.forEach((skillEntry) => {
            const skillId = this._recordSkill(skillEntry, t);

            if (COMBAT_SKILL_IDS.has(skillId)) {
                if (!this.combatSession[skillId]) {
                    this.combatSession[skillId] = {
                        startExp: skillEntry.experience,
                        startTime: t,
                        lastExp: skillEntry.experience,
                    };
                } else {
                    this.combatSession[skillId].lastExp = skillEntry.experience;
                }
            }
        });

        if (!this.loadingHistory) this._saveAndRefresh();
    }

    /**
     * Reset all combat session tracking (combat ended or cancelled).
     */
    _resetCombatSession() {
        this.combatSession = {};
    }

    /**
     * Calculate XP/hr for a combat skill from its current session.
     * @param {string} skillId
     * @returns {number} XP per hour, or 0 if no active session
     */
    _calcSessionRate(skillId) {
        const session = this.combatSession[skillId];
        if (!session || session.lastExp === session.startExp) return 0;
        const elapsed = Date.now() - session.startTime;
        if (elapsed <= 0) return 0;
        return ((session.lastExp - session.startExp) / elapsed) * WINDOW_1H;
    }

    /**
     * Inject or refresh XP/hr spans on all visible nav bar skill entries.
     */
    _updateNavBars() {
        if (!config.getSetting('xpTracker')) return;

        const bars = document.querySelectorAll('[class*="NavigationBar_currentExperience"]');
        for (const bar of bars) {
            const skillId = SKILL_HRID_TO_ID[getBarSkillHrid(bar)];
            const history = this.xpHistory[skillId];
            if (!history) continue;
            const rate = COMBAT_SKILL_IDS.has(skillId) ? this._calcSessionRate(skillId) : recentRate(history);
            updateXPLabel(bar, 'mwi-xp-rate', rate > 0 ? `${formatKMB(rate)} xp/h` : '', config.COLOR_XP_RATE);
        }
    }

    /**
     * Watch for skill tooltip popup and inject time-to-level.
     */
    _watchSkillTooltip() {
        const lifecycle = this.lifecycle;
        const unregister = domObserver.onClass(
            'XPTracker-SkillTooltip',
            'NavigationBar_navigationSkillTooltip',
            (tooltipEl) => {
                this._addTimeTillLevelUp(tooltipEl);
                // Retry after a frame in case children weren't rendered yet
                if (tooltipEl.childElementCount < 4) {
                    requestAnimationFrame(() => {
                        if (lifecycle === this.lifecycle && tooltipEl.isConnected) this._addTimeTillLevelUp(tooltipEl);
                    });
                }
            }
        );
        this.unregisterObservers.push(unregister);
    }

    /**
     * Inject time-to-level into a skill tooltip element.
     * @param {HTMLElement} tooltipEl
     */
    _addTimeTillLevelUp(tooltipEl) {
        if (!config.getSetting('xpTracker_timeTillLevel')) {
            return;
        }

        // Tooltip structure: div[0]=name, div[1]=level, div[2]=total XP, div[3]="XP to next level: N"
        const divs = tooltipEl.querySelectorAll(':scope > div');
        if (divs.length < 4) {
            return;
        }

        // The tooltip itself carries no icon of its own, and it's portal-rendered (no real DOM
        // ancestor relationship to the nav bar), so closest() can't reach the triggering nav
        // item. Resolve it via the MUI-generated aria-describedby link on the trigger instead -
        // the nearest ancestor with an id is the popper root, and the element that describes
        // itself via that id is the actual nav bar item being hovered.
        const popperRoot = tooltipEl.closest('[id]');
        const navEl = popperRoot?.id ? document.querySelector(`[aria-describedby="${popperRoot.id}"]`) : null;
        const useEl = navEl?.querySelector('svg use');
        const skillHrid = getSkillHridFromIconHref(useEl?.getAttribute('href'));
        const skillId = skillHrid ? SKILL_HRID_TO_ID[skillHrid] : null;
        if (!skillId) {
            return;
        }

        const history = this.xpHistory[skillId];
        if (!history) {
            return;
        }

        const rate = COMBAT_SKILL_IDS.has(skillId) ? this._calcSessionRate(skillId) : recentRate(history);
        if (rate <= 0) {
            return;
        }

        // Parse "XP to next level: 12,345" — strip all non-digit characters to handle
        // locale-specific separators (commas, periods, spaces)
        const xpText = divs[3].textContent;
        const match = xpText.match(/[\d.,\s]+$/);
        if (!match) {
            return;
        }

        const xpTillLevel = parseInt(match[0].replace(/[^\d]/g, ''), 10);
        if (isNaN(xpTillLevel) || xpTillLevel <= 0) {
            return;
        }

        tooltipEl.querySelector('.mwi-xp-time-left')?.remove();

        const msLeft = (xpTillLevel / rate) * WINDOW_1H;
        const timeStr = formatTimeLeft(msLeft);

        const div = document.createElement('div');
        div.className = 'mwi-xp-time-left';
        div.style.cssText = `font-size: 12px; color: ${config.COLOR_HOURS_TO_LEVEL}; margin-top: 4px;`;
        div.innerHTML = `<span style="font-weight:700">${t('xpTracker.tillNextLevel', { time: timeStr })}</span>`;

        divs[3].insertAdjacentElement('afterend', div);
    }

    disable() {
        this.lifecycle++;
        this.historyRequest++;
        this.loadingHistory = false;
        this.characterId = null;
        this.xpHistory = {};
        this.combatSession = {};

        this.unregisterObservers.forEach((fn) => fn());
        this.unregisterObservers = [];

        document.querySelectorAll('.mwi-xp-rate').forEach(removeXPLabel);
        document.querySelectorAll('.mwi-xp-time-left').forEach((el) => el.remove());

        this.initialized = false;
    }
}

export { XPTracker };

const xpTracker = new XPTracker();

export default {
    name: 'XP/hr Tracker',
    initialize: () => xpTracker.initialize(),
    cleanup: () => xpTracker.disable(),
};
