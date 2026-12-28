/**
 * Skill Experience Percentage Display
 * Shows XP progress percentage in the left sidebar skill list
 */

import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import { formatPercentage } from '../../utils/formatters.js';

class SkillExperiencePercentage {
    constructor() {
        this.isActive = false;
        this.unregisterHandlers = [];
        this.processedBars = new WeakSet();
        this.isInitialized = false;
        this.progressBarObserver = null;
    }

    /**
     * Setup setting change listener (always active, even when feature is disabled)
     */
    setupSettingListener() {
        // Listen for main toggle changes
        config.onSettingChange('skillExperiencePercentage', (enabled) => {
            if (enabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });

        config.onSettingChange('color_accent', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });
    }

    /**
     * Initialize the display system
     */
    initialize() {
        if (!config.isFeatureEnabled('skillExperiencePercentage')) {
            return;
        }

        if (this.isInitialized) {
            return;
        }

        this.isActive = true;
        // A MutationObserver keeps weak references to its targets. No map of bars or
        // per-bar callback closures should keep old sidebar trees alive after a remount.
        this.progressBarObserver = new MutationObserver((records) => {
            const changed = new Set();
            for (const { target } of records) {
                if (target.isConnected) changed.add(target);
            }
            for (const bar of changed) this.updateSkillPercentage(bar);
        });
        this.registerObservers();

        // Setup observers for any existing progress bars
        const existingProgressBars = document.querySelectorAll('[class*="NavigationBar_currentExperience"]');
        existingProgressBars.forEach((progressBar) => {
            this.setupProgressBarObserver(progressBar);
        });

        this.isInitialized = true;
    }

    /**
     * Register DOM observers
     */
    registerObservers() {
        // Watch for progress bars appearing
        const unregister = domObserver.onClass(
            'SkillExpPercentage',
            'NavigationBar_currentExperience',
            (progressBar) => {
                this.setupProgressBarObserver(progressBar);
            }
        );
        this.unregisterHandlers.push(unregister);
    }

    /**
     * Setup MutationObserver for a progress bar to watch for style changes
     * @param {HTMLElement} progressBar - The progress bar element
     */
    setupProgressBarObserver(progressBar) {
        if (!this.progressBarObserver) return;
        // A detached sidebar can receive style updates before React puts it back.
        this.updateSkillPercentage(progressBar);
        if (this.processedBars.has(progressBar)) return;
        this.processedBars.add(progressBar);
        this.progressBarObserver.observe(progressBar, { attributes: true, attributeFilter: ['style'] });
    }

    /**
     * Update a single skill's percentage display
     * @param {Element} progressBar - The progress bar element
     */
    updateSkillPercentage(progressBar) {
        // Get the skill container (contentContainer)
        const skillContainer = progressBar.parentNode?.parentNode;
        if (!skillContainer) return;

        // Constrain contentContainer width so the SVG icon keeps its space
        // The nav is block layout; without this, our injected span makes
        // contentContainer wider, squeezing the icon (e.g. Cheesesmithing)
        if (!skillContainer.style.maxWidth) {
            skillContainer.style.maxWidth = 'calc(100% - 30px)';
        }

        // Get the level display container (first child of skill container)
        const levelContainer = skillContainer.children[0];
        if (!levelContainer) return;

        // Find the NavigationBar_level span to set its width
        const levelSpan = skillContainer.querySelector('[class*="NavigationBar_level"]');
        if (levelSpan) {
            levelSpan.style.width = 'auto';
        }

        // Extract percentage from progress bar width
        const widthStyle = progressBar.style.width;
        if (!widthStyle) return;

        const percentage = parseFloat(widthStyle.replace('%', ''));
        if (isNaN(percentage)) return;

        // Format with 1 decimal place (convert from percentage to decimal first)
        const formattedPercentage = formatPercentage(percentage / 100, 1);

        // Check if we already have a percentage span
        let percentageSpan = levelContainer.querySelector('.mwi-exp-percentage');

        if (percentageSpan) {
            // Update existing span
            if (percentageSpan.textContent !== formattedPercentage) {
                percentageSpan.textContent = formattedPercentage;
            }
        } else {
            // Create new span
            percentageSpan = document.createElement('span');
            percentageSpan.className = 'mwi-exp-percentage';
            percentageSpan.textContent = formattedPercentage;
            percentageSpan.style.fontSize = '0.875rem';
            percentageSpan.style.color = config.SCRIPT_COLOR_MAIN;

            // Insert percentage before children[1] (same as original)
            levelContainer.insertBefore(percentageSpan, levelContainer.children[1]);
        }
    }

    /**
     * Refresh colors (called when settings change)
     */
    refresh() {
        // Update all existing percentage spans with new color
        const percentageSpans = document.querySelectorAll('.mwi-exp-percentage');
        percentageSpans.forEach((span) => {
            span.style.color = config.COLOR_ACCENT;
        });
    }

    /**
     * Disable the feature
     */
    disable() {
        this.progressBarObserver?.disconnect();
        this.progressBarObserver = null;
        this.processedBars = new WeakSet();

        // Remove all percentage spans
        document.querySelectorAll('.mwi-exp-percentage').forEach((span) => span.remove());

        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];

        this.isActive = false;
        this.isInitialized = false;
    }
}

const skillExperiencePercentage = new SkillExperiencePercentage();

skillExperiencePercentage.setupSettingListener();

export default skillExperiencePercentage;
