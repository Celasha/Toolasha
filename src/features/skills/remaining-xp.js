/**
 * Remaining XP Display
 * Shows remaining XP to next level on skill bars in the left navigation panel
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import { formatLargeNumber } from '../../utils/formatters.js';
import { getBarSkillHrid, removeXPLabel, updateXPLabel } from './xp-label.js';

class RemainingXP {
    constructor() {
        this.initialized = false;
        this.unregisterObservers = [];
        this.progressObserver = null;
    }

    /** Watch current and newly mounted bars, refreshing existing levels on character init. */
    initialize() {
        if (this.initialized) return;
        this.initialized = true;

        // A MutationObserver holds its observed targets weakly. Keeping a Map of bars and
        // callbacks here would retain each removed navigation subtree until feature disable.
        this.progressObserver = new MutationObserver((records) => {
            const bars = new Set(records.map((record) => record.target));
            for (const bar of bars) {
                if (bar.isConnected) this.updateSingleSkillBar(bar);
            }
        });
        this.unregisterObservers.push(
            domObserver.onClass('RemainingXP-NavSkillBar', 'NavigationBar_currentExperience', (bar) => {
                this.setupProgressBarObserver(bar);
            })
        );
        const owner = this.progressObserver;
        const refresh = () => {
            if (this.progressObserver !== owner) return;
            for (const bar of document.querySelectorAll('[class*="currentExperience"]')) {
                this.setupProgressBarObserver(bar);
            }
        };
        dataManager.on('character_initialized', refresh);
        this.unregisterObservers.push(() => dataManager.off('character_initialized', refresh));
        refresh();
    }

    /** Observe style changes once per bar, even across repeated character initialization. */
    setupProgressBarObserver(progressBar) {
        this.progressObserver.observe(progressBar, { attributes: true, attributeFilter: ['style'] });
        this.updateSingleSkillBar(progressBar);
    }

    /** Refresh remaining XP without disturbing an adjacent XP/hour label. */
    updateSingleSkillBar(progressBar) {
        try {
            const skillHrid = getBarSkillHrid(progressBar);
            const xp = skillHrid ? this.calculateRemainingXPFromProgressBar(progressBar, skillHrid) : null;
            const text = xp === null ? '' : t('remainingXp.xpLeftLabel', { value: formatLargeNumber(xp) });
            updateXPLabel(progressBar, 'mwi-xp-left', text, config.COLOR_REMAINING_XP);
        } catch {
            // Ignore transient incomplete game markup.
        }
    }

    /**
     * Calculate remaining XP from progress bar width (real-time, like XP percentage)
     * @param {HTMLElement} progressBar - The progress bar element
     * @param {string} skillHrid - The skill's HRID (e.g., "/skills/milking")
     * @returns {number|null} Remaining XP or null if unavailable
     */
    calculateRemainingXPFromProgressBar(progressBar, skillHrid) {
        // Get character skills data for level info
        const characterData = dataManager.characterData;
        if (!characterData || !characterData.characterSkills) {
            return null;
        }

        // Find the skill to get current level
        const skill = characterData.characterSkills.find((s) => s.skillHrid === skillHrid);
        if (!skill) {
            return null;
        }

        // Get level experience table
        const gameData = dataManager.getInitClientData();
        if (!gameData || !gameData.levelExperienceTable) return null;

        const currentLevel = skill.level;
        const nextLevel = currentLevel + 1;

        // Get XP required for current and next level
        const expForCurrentLevel = gameData.levelExperienceTable[currentLevel] || 0;
        const expForNextLevel = gameData.levelExperienceTable[nextLevel];
        if (expForNextLevel === undefined) return null; // Max level

        // Extract percentage from progress bar width (updated by game in real-time)
        const widthStyle = progressBar.style.width;
        if (!widthStyle) return null;

        const percentage = parseFloat(widthStyle.replace('%', ''));
        if (isNaN(percentage)) return null;

        // Calculate XP needed for this level
        const xpNeededForLevel = expForNextLevel - expForCurrentLevel;

        // Calculate current XP within this level based on progress bar
        const currentXPInLevel = (percentage / 100) * xpNeededForLevel;

        // Calculate remaining XP
        const remainingXP = xpNeededForLevel - currentXPInLevel;

        return Math.max(0, Math.ceil(remainingXP));
    }

    /**
     * Disable the remaining XP display
     */
    disable() {
        this.progressObserver?.disconnect();
        this.progressObserver = null;
        this.unregisterObservers.forEach((unregister) => unregister());
        this.unregisterObservers = [];
        document.querySelectorAll('.mwi-xp-left').forEach(removeXPLabel);

        this.initialized = false;
    }
}

const remainingXP = new RemainingXP();

export default remainingXP;
