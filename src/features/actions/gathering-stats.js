/**
 * Gathering Stats Display Module
 *
 * Shows profit/hr and exp/hr on gathering action tiles
 * (foraging, woodcutting, milking)
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import loadoutState from '../../core/loadout-state.js';
import { t } from '../../core/i18n.js';
import actionPanelSort from './action-panel-sort.js';
import actionFilter from './action-filter.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import { formatKMB, formatFixed } from '../../utils/formatters.js';
import { calculateExpPerHour } from '../../utils/experience-calculator.js';
import { getActionHridFromName, getActionHridFromIconHref } from '../../utils/game-lookups.js';
import { getActionName } from '../../utils/game-i18n.js';

class GatheringStats {
    constructor() {
        this.actionElements = new Map(); // actionPanel → {actionHrid, displayElement}
        this.unregisterObserver = null;
        this.itemsUpdatedHandler = null;
        this.actionCompletedHandler = null;
        this.consumablesUpdatedHandler = null; // Handler for tea/drink changes
        this.buffsUpdatedHandler = null; // Handler for the native live-buff family (TLA-028)
        this.characterSwitchingHandler = null; // Handler for character switch cleanup
        this.pricingModeHandler = null; // Handler for pricing mode changes
        this.excludeSellTaxHandler = null; // Handler for the sell-tax exclusion toggle
        this.showProfitPerHourHandler = null;
        this.showExpPerHourHandler = null;
        this.loadoutStateHandler = null;
        this.loadoutSnapshotSettingHandler = null;
        this.isInitialized = false;
        this.itemsUpdatedDebounceTimer = null; // Debounce timer for items_updated events
        this.consumablesUpdatedDebounceTimer = null; // Debounce timer for consumables_updated events
        this.indicatorUpdateDebounceTimer = null; // Debounce timer for indicator rendering
        this.DEBOUNCE_DELAY = 300; // 300ms debounce for event handlers
        this.resizeObserver = null;
    }

    /**
     * Initialize the gathering stats display
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        if (
            !config.getSetting('actionPanel_showProfitPerHour_gathering') &&
            !config.getSetting('actionPanel_showExpPerHour_gathering')
        ) {
            return;
        }

        this.isInitialized = true;

        // Initialize shared sort manager
        await actionPanelSort.initialize();

        this.setupObserver();

        // Store handler references for cleanup with debouncing
        this.itemsUpdatedHandler = () => {
            clearTimeout(this.itemsUpdatedDebounceTimer);
            this.itemsUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };
        this.consumablesUpdatedHandler = () => {
            clearTimeout(this.consumablesUpdatedDebounceTimer);
            this.consumablesUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };

        // House/achievement/MooPass/community/consumable/equipment/personal/guild buff changes
        // (TLA-028) don't fire items_updated/consumables_updated - route through the same
        // debounce so an achievement tier unlock etc. refreshes profit/hr and exp/hr too.
        this.buffsUpdatedHandler = () => {
            clearTimeout(this.itemsUpdatedDebounceTimer);
            this.itemsUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };

        this.characterSwitchingHandler = () => {
            this.clearAllReferences();
        };

        // Event-driven updates (no polling needed)
        dataManager.on('items_updated', this.itemsUpdatedHandler);
        dataManager.on('consumables_updated', this.consumablesUpdatedHandler);
        dataManager.on('buffs_updated', this.buffsUpdatedHandler);
        dataManager.on('character_switching', this.characterSwitchingHandler);

        this.loadoutStateHandler = () => {
            clearTimeout(this.itemsUpdatedDebounceTimer);
            this.itemsUpdatedDebounceTimer = setTimeout(() => {
                this.updateAllStats();
            }, this.DEBOUNCE_DELAY);
        };
        loadoutState.onUpdate(this.loadoutStateHandler);

        this.pricingModeHandler = () => {
            this.updateAllStats();
        };
        config.onSettingChange('profitCalc_pricingMode', this.pricingModeHandler);
        this.excludeSellTaxHandler = () => {
            this.updateAllStats();
        };
        config.onSettingChange('profitCalc_excludeSellTax', this.excludeSellTaxHandler);
        this.showProfitPerHourHandler = () => this.updateAllStats();
        this.showExpPerHourHandler = () => this.updateAllStats();
        config.onSettingChange('actionPanel_showProfitPerHour_gathering', this.showProfitPerHourHandler);
        config.onSettingChange('actionPanel_showExpPerHour_gathering', this.showExpPerHourHandler);
        this.loadoutSnapshotSettingHandler = () => this.updateAllStats();
        config.onSettingChange('loadoutSnapshot', this.loadoutSnapshotSettingHandler);
    }

    /**
     * Setup DOM observer to watch for action panels
     */
    setupObserver() {
        // Watch for skill action panels (in skill screen, not detail modal)
        this.unregisterObserver = domObserver.onClass('GatheringStats', 'SkillAction_skillAction', (actionPanel) => {
            this.injectGatheringStats(actionPanel);
        });

        // Check for existing action panels that may already be open
        const existingPanels = document.querySelectorAll('[class*="SkillAction_skillAction"]');
        existingPanels.forEach((panel) => {
            this.injectGatheringStats(panel);
        });
    }

    /**
     * Inject gathering stats display into an action panel
     * @param {HTMLElement} actionPanel - The action panel element
     */
    injectGatheringStats(actionPanel) {
        // Extract action HRID from panel
        const actionHrid = this.getActionHridFromPanel(actionPanel);

        if (!actionHrid) {
            return;
        }

        const actionDetails = dataManager.getActionDetails(actionHrid);

        // Only show for gathering actions (no inputItems)
        const gatheringTypes = ['/action_types/foraging', '/action_types/woodcutting', '/action_types/milking'];
        if (!actionDetails || !gatheringTypes.includes(actionDetails.type)) {
            return;
        }

        // Check if already injected
        const existingDisplay = actionPanel.querySelector('.mwi-gathering-stats');
        if (existingDisplay) {
            // If the panel is already registered in our Map, it's being re-added by a
            // sort reorder (DocumentFragment move) — not genuine navigation. Skip
            // updateStats and triggerSort to avoid the sort→observer→triggerSort loop.
            if (this.actionElements.has(actionPanel)) {
                return;
            }

            // Re-register existing display (DOM elements may be reused across navigation).
            // Use skipRender so we don't wipe innerHTML (which would erase the emoji
            // set by addBestActionIndicators and cause a visible blink).
            this.actionElements.set(actionPanel, {
                actionHrid: actionHrid,
                displayElement: existingDisplay,
            });
            this.updateStats(actionPanel, { skipRender: true }).then(() => {
                this.scheduleIndicatorUpdate();
            });
            // Register with shared sort manager
            actionPanelSort.registerPanel(actionPanel, actionHrid);
            if (existingDisplay) {
                this.scheduleStatsLayoutSync(actionPanel, existingDisplay);
                this.getResizeObserver().observe(existingDisplay);
            }
            // Trigger sort
            actionPanelSort.triggerSort();
            return;
        }

        // Create display element
        const display = document.createElement('div');
        display.className = 'mwi-gathering-stats';
        display.style.cssText = `
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            font-size: 11px;
            padding: 4px 8px;
            text-align: center;
            background: rgba(0, 0, 0, 0.7);
            border-top: 1px solid var(--border-color, ${config.COLOR_BORDER});
            z-index: 10;
            line-height: 1.3;
            overflow: hidden;
        `;

        // Make sure the action panel has relative positioning and extra bottom margin
        if (actionPanel.style.position !== 'relative' && actionPanel.style.position !== 'absolute') {
            actionPanel.style.position = 'relative';
        }
        actionPanel.style.alignSelf = 'flex-start';
        actionPanel.style.overflow = 'visible';

        // Append directly to action panel with absolute positioning
        actionPanel.appendChild(display);

        this.scheduleStatsLayoutSync(actionPanel, display);
        this.getResizeObserver().observe(display);

        // Store reference
        this.actionElements.set(actionPanel, {
            actionHrid: actionHrid,
            displayElement: display,
        });

        // Register with shared sort manager
        actionPanelSort.registerPanel(actionPanel, actionHrid);

        this.updateStats(actionPanel).then(() => {
            this.scheduleIndicatorUpdate();
        });

        // Trigger sort
        actionPanelSort.triggerSort();
    }

    /**
     * Extract action HRID from action panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @returns {string|null} Action HRID or null
     */
    getActionHridFromPanel(actionPanel) {
        // Resolve via the tile's icon sprite href first - locale-independent, unlike the
        // translated action name text used as a fallback below.
        const useEl = actionPanel.querySelector('svg use');
        const hridFromIcon = getActionHridFromIconHref(useEl?.getAttribute('href'));
        if (hridFromIcon) {
            return hridFromIcon;
        }

        // Try to find action name from panel
        const nameElement = actionPanel.querySelector('div[class*="SkillAction_name"]');

        if (!nameElement) {
            return null;
        }

        const actionName = Array.from(nameElement.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent)
            .join('')
            .trim();

        return getActionHridFromName(actionName);
    }

    /**
     * Update stats display for a single action panel
     * @param {HTMLElement} actionPanel - The action panel element
     * @param {Object} [options] - Optional flags
     * @param {boolean} [options.skipRender=false] - Skip DOM rendering
     */
    async updateStats(actionPanel, options = {}) {
        const data = this.actionElements.get(actionPanel);

        if (!data) {
            return;
        }

        const { skipRender = false } = options;

        // Calculate profit/hr
        const profitData = await calculateGatheringProfit(data.actionHrid);
        const profitPerHour = profitData?.profitPerHour || null;
        const hasMissingPrices = profitData?.hasMissingPrices || false;
        const excludeSellTax = profitData?.excludeSellTax || false;

        // Calculate exp/hr using shared utility
        const expData = calculateExpPerHour(data.actionHrid);
        const expPerHour = expData?.expPerHour || null;

        // Store profit value for sorting and update shared sort manager
        data.profitPerHour = profitPerHour;
        data.excludeSellTax = excludeSellTax;
        data.expPerHour = expPerHour;
        data.hasMissingPrices = hasMissingPrices;
        actionPanelSort.updateProfit(actionPanel, profitPerHour);
        actionPanelSort.updateExpPerHour(actionPanel, expPerHour);

        // Check if we should hide actions with negative profit (unless pinned)
        const hideNegativeProfit = config.getSetting('actionPanel_hideNegativeProfit');
        const isPinned = actionPanelSort.isPinned(data.actionHrid);
        const isFilterHidden = actionFilter.isFilterHidden(actionPanel);

        if (hideNegativeProfit && profitPerHour !== null && profitPerHour < 0 && !isPinned) {
            // Hide the entire action panel
            actionPanel.style.display = 'none';
            return;
        } else if (isFilterHidden) {
            // Hide the panel if filter doesn't match
            actionPanel.style.display = 'none';
            return;
        } else {
            // Show the action panel (in case it was previously hidden)
            actionPanel.style.display = '';
        }

        if (skipRender) {
            return;
        }

        this.renderIndicators(actionPanel, data);
    }

    /**
     * Update all stats
     */
    async updateAllStats() {
        // Clean up stale references and update valid ones
        const updatePromises = [];
        for (const actionPanel of [...this.actionElements.keys()]) {
            if (document.body.contains(actionPanel)) {
                // skipRender: bulk updates go through addBestActionIndicators
                // which updates spans in-place — avoids double render + flash.
                updatePromises.push(this.updateStats(actionPanel, { skipRender: true }));
            } else {
                // Panel no longer in DOM - remove injected elements BEFORE deleting from Map
                const data = this.actionElements.get(actionPanel);
                if (data && data.displayElement) {
                    data.displayElement.innerHTML = ''; // Clear innerHTML to break references
                    data.displayElement.remove();
                    data.displayElement = null; // Null out reference for GC
                }
                this.actionElements.delete(actionPanel);
                actionPanelSort.unregisterPanel(actionPanel);
            }
        }

        // Wait for all updates to complete
        await Promise.all(updatePromises);

        // Re-render the stat text on each panel (skipRender only updated data, not DOM)
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (document.body.contains(actionPanel) && data.displayElement) {
                this.renderIndicators(actionPanel, data);
            }
        }

        // Find best actions and add indicators
        this.scheduleIndicatorUpdate();

        // Trigger sort via shared manager
        actionPanelSort.triggerSort();

        this.syncAllStatsLayouts();
    }

    /**
     * Debounce indicator rendering to batch panel updates
     */
    scheduleIndicatorUpdate() {
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.indicatorUpdateDebounceTimer = setTimeout(() => {
            this.addBestActionIndicators();
        }, this.DEBOUNCE_DELAY);
    }

    /**
     * Find best actions and add visual indicators
     */
    addBestActionIndicators() {
        let bestProfit = null;
        let bestProfitExp = null;
        let bestProfitHrid = null;
        let bestExp = null;
        let bestOverall = null;
        let bestProfitPanels = [];
        let bestExpPanels = [];
        let bestOverallPanels = [];

        // First pass: find the best values
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            const { profitPerHour, expPerHour, hasMissingPrices } = data;

            // Skip actions with missing prices for profit comparison
            if (!hasMissingPrices && profitPerHour !== null) {
                if (bestProfit === null || profitPerHour > bestProfit) {
                    bestProfit = profitPerHour;
                    bestProfitExp = expPerHour;
                    bestProfitHrid = data.actionHrid;
                    bestProfitPanels = [actionPanel];
                } else if (profitPerHour === bestProfit) {
                    bestProfitPanels.push(actionPanel);
                }
            }

            // Find best exp/hr
            if (expPerHour !== null && expPerHour > 0) {
                if (bestExp === null || expPerHour > bestExp) {
                    bestExp = expPerHour;
                    bestExpPanels = [actionPanel];
                } else if (expPerHour === bestExp) {
                    bestExpPanels.push(actionPanel);
                }
            }
        }

        // Second pass: compute gold-neutral effective XP/hr and find best overall
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            const { profitPerHour, expPerHour, hasMissingPrices } = data;
            if (hasMissingPrices || profitPerHour === null || expPerHour === null || expPerHour <= 0) {
                continue;
            }

            let effectiveXp;
            if (profitPerHour >= 0) {
                effectiveXp = expPerHour;
            } else if (bestProfit > 0) {
                const loss = Math.abs(profitPerHour);
                const recoveryRatio = loss / bestProfit;
                effectiveXp = (expPerHour + recoveryRatio * (bestProfitExp || 0)) / (1 + recoveryRatio);
            } else {
                continue;
            }

            data.effectiveXpPerHour = effectiveXp;

            if (bestOverall === null || effectiveXp > bestOverall) {
                bestOverall = effectiveXp;
                bestOverallPanels = [actionPanel];
            } else if (effectiveXp === bestOverall) {
                bestOverallPanels.push(actionPanel);
            }
        }

        // Third pass: update emoji indicators and effective XP display in-place.
        // Avoids rewriting innerHTML (which would cause a flash + re-size).
        const EMOJIS = [' 💰', ' 🧠', ' 🏆'];
        const stripEmoji = (text) => {
            let t = text;
            for (const e of EMOJIS) t = t.replace(e, '');
            return t;
        };

        const bestProfitName = bestProfitHrid
            ? getActionName(bestProfitHrid, dataManager.getActionDetails(bestProfitHrid)?.name || bestProfitHrid)
            : null;

        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            const isBestProfit = bestProfitPanels.includes(actionPanel);
            const isBestExp = bestExpPanels.includes(actionPanel);
            const isBestOverall = bestOverallPanels.includes(actionPanel);

            const profitSpan = data.displayElement.querySelector('[data-stat="profit"]');
            if (profitSpan) {
                profitSpan.textContent = stripEmoji(profitSpan.textContent) + (isBestProfit ? ' 💰' : '');
            }

            const expSpan = data.displayElement.querySelector('[data-stat="exp"]');
            if (expSpan) {
                expSpan.textContent = stripEmoji(expSpan.textContent) + (isBestExp ? ' 🧠' : '');
            }

            const overallSpan = data.displayElement.querySelector('[data-stat="overall"]');
            if (overallSpan) {
                const effXp = data.effectiveXpPerHour;
                // Reuses maxProduceable's key: this text is identical to the one built for
                // production action panels in max-produceable.js.
                const label =
                    effXp != null
                        ? t('maxProduceable.effXpPerHourLine', { value: formatKMB(effXp) })
                        : stripEmoji(overallSpan.textContent);
                overallSpan.textContent = label + (isBestOverall ? ' 🏆' : '');

                if (data.profitPerHour < 0 && bestProfit > 0 && effXp != null) {
                    const loss = Math.abs(data.profitPerHour);
                    const ratio = loss / bestProfit;
                    // Reuses maxProduceable's key: this tooltip is identical to the one built for
                    // production action panels in max-produceable.js.
                    overallSpan.title = t('maxProduceable.goldNeutralTooltip', {
                        expPerHour: formatKMB(data.expPerHour),
                        loss: formatKMB(loss),
                        bestProfitName,
                        bestProfit: formatKMB(bestProfit),
                        bestProfitExp: formatKMB(bestProfitExp || 0),
                        ratio: formatFixed(ratio, 2),
                        ratioPlus1: formatFixed(1 + ratio, 2),
                        effXp: formatKMB(effXp),
                    });
                } else {
                    overallSpan.title = '';
                }
            }

            // Re-fit font sizes now that emoji may have changed span widths.
            this.fitLineFontSizes(actionPanel, data.displayElement);
        }
    }

    /**
     * Render stat lines into the display element and size them to fit.
     * @param {HTMLElement} actionPanel - Action panel container
     * @param {Object} data - Stored action data
     */
    renderIndicators(actionPanel, data) {
        const { profitPerHour, expPerHour, excludeSellTax } = data;
        const showProfit = config.getSetting('actionPanel_showProfitPerHour_gathering');
        const showExp = config.getSetting('actionPanel_showExpPerHour_gathering');
        let html = '';

        if (showProfit && profitPerHour !== null) {
            const profitColor = profitPerHour >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS;
            const profitSign = profitPerHour >= 0 ? '' : '-';
            const sellTaxNote = excludeSellTax
                ? ` <span style="color: ${config.COLOR_WARNING};" title="${t('maxProduceable.sellTaxExcludedTooltip')}">⚠</span>`
                : '';
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            // Reuses maxProduceable's key (no estimatedNote for gathering actions).
            html += `<span data-stat="profit" style="color: ${profitColor};">${t('maxProduceable.profitPerHourLine', { sign: profitSign, value: formatKMB(Math.abs(profitPerHour)), note: '' })}${sellTaxNote}</span></div>`;
        }

        if (showExp && expPerHour !== null && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="exp" style="color: #fff;">${t('maxProduceable.expPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        if (showProfit && showExp && profitPerHour !== null && expPerHour !== null && expPerHour > 0) {
            html += `<div class="mwi-action-stat-line" style="white-space: nowrap;">`;
            html += `<span data-stat="overall" style="color: #fff;">${t('maxProduceable.effXpPerHourLine', { value: formatKMB(expPerHour) })}</span></div>`;
        }

        data.displayElement.innerHTML = html;
        if (!html) {
            data.displayElement.style.display = 'none';
            this.syncStatsLayout(actionPanel, data.displayElement);
            return;
        }
        data.displayElement.style.display = 'block';
        data.displayElement.style.visibility = 'hidden';
        this.fitLineFontSizes(actionPanel, data.displayElement);
    }

    /**
     * Fit each stat line to the action panel width
     * @param {HTMLElement} actionPanel - Action panel container
     * @param {HTMLElement} displayElement - Stats container
     */
    fitLineFontSizes(actionPanel, displayElement, retries = 4) {
        requestAnimationFrame(() => {
            const panelWidth = actionPanel.getBoundingClientRect().width;
            const fallbackWidth = displayElement.getBoundingClientRect().width;
            const rawWidth = panelWidth || fallbackWidth;
            const availableWidth = Math.max(0, rawWidth - 16);
            if (!availableWidth) {
                if (retries > 0) {
                    setTimeout(() => this.fitLineFontSizes(actionPanel, displayElement, retries - 1), 60);
                } else {
                    // Out of retries — reveal anyway so it's never permanently hidden.
                    displayElement.style.visibility = '';
                }
                return;
            }

            const baseFontSize = 11;
            const minFontSize = 5;
            const lines = displayElement.querySelectorAll('.mwi-action-stat-line');

            lines.forEach((line) => {
                const textSpan = line.querySelector('span');
                if (!textSpan) {
                    return;
                }

                textSpan.style.setProperty('display', 'inline-block');
                textSpan.style.setProperty('transform-origin', 'left center');
                textSpan.style.setProperty('transform', 'scaleX(1)');

                let fontSize = baseFontSize;
                textSpan.style.setProperty('font-size', `${fontSize}px`, 'important');
                let textWidth = textSpan.getBoundingClientRect().width;
                let iterations = 0;

                while (textWidth > availableWidth && fontSize > minFontSize && iterations < 20) {
                    fontSize -= 1;
                    textSpan.style.setProperty('font-size', `${fontSize}px`, 'important');
                    textWidth = textSpan.getBoundingClientRect().width;
                    iterations += 1;
                }

                if (textWidth > availableWidth) {
                    const scaleX = Math.max(0.6, availableWidth / textWidth);
                    textSpan.style.setProperty('transform', `scaleX(${scaleX})`);
                }
            });

            // Reveal now that sizing is complete.
            displayElement.style.visibility = '';

            this.syncStatsLayout(actionPanel, displayElement);
            this.scheduleStatsLayoutSync(actionPanel, displayElement);
        });
    }

    getResizeObserver() {
        if (!this.resizeObserver) {
            this.resizeObserver = new ResizeObserver((entries) => {
                for (const entry of entries) {
                    const displayElement = entry.target;
                    const actionPanel = displayElement.parentElement;
                    if (actionPanel) {
                        this.syncStatsLayout(actionPanel, displayElement);
                        this.scheduleStatsLayoutSync(actionPanel, displayElement);
                    }
                }
            });
        }
        return this.resizeObserver;
    }

    syncStatsLayout(actionPanel, displayElement) {
        if (!actionPanel || !displayElement) return;
        if (!document.body.contains(actionPanel) || !document.body.contains(displayElement)) return;

        actionPanel.style.alignSelf = 'flex-start';
        actionPanel.style.overflow = 'visible';

        if (actionPanel.style.position !== 'relative' && actionPanel.style.position !== 'absolute') {
            actionPanel.style.position = 'relative';
        }

        if (displayElement.style.display === 'none') {
            actionPanel.style.marginBottom = '';
            return;
        }

        const height = Math.ceil(displayElement.getBoundingClientRect().height || displayElement.offsetHeight || 0);

        if (height > 0) {
            actionPanel.style.marginBottom = `${height}px`;
        }
    }

    scheduleStatsLayoutSync(actionPanel, displayElement) {
        requestAnimationFrame(() => {
            this.syncStatsLayout(actionPanel, displayElement);
            requestAnimationFrame(() => {
                this.syncStatsLayout(actionPanel, displayElement);
            });
        });
    }

    syncAllStatsLayouts() {
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) continue;
            this.scheduleStatsLayoutSync(actionPanel, data.displayElement);
        }
    }

    /**
     * Clear all DOM references to prevent memory leaks during character switch
     */
    clearAllReferences() {
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.indicatorUpdateDebounceTimer = null;

        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }

        // CRITICAL: Remove injected DOM elements BEFORE clearing Maps
        // This prevents detached SVG elements from accumulating
        // Note: .remove() is safe to call even if element is already detached
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (data.displayElement) {
                data.displayElement.innerHTML = ''; // Clear innerHTML to break event listener references
                data.displayElement.remove();
                data.displayElement = null; // Null out reference for GC
            }
            actionPanel.style.marginBottom = '';
            actionPanel.style.overflow = '';
        }

        // Clear all action element references (prevents detached DOM memory leak)
        this.actionElements.clear();

        // Clear shared sort manager's panel references
        actionPanelSort.clearAllPanels();
    }

    /**
     * Disable the gathering stats display
     */
    disable() {
        // Clear debounce timers
        clearTimeout(this.itemsUpdatedDebounceTimer);
        clearTimeout(this.actionCompletedDebounceTimer);
        clearTimeout(this.consumablesUpdatedDebounceTimer);
        clearTimeout(this.indicatorUpdateDebounceTimer);
        this.itemsUpdatedDebounceTimer = null;
        this.actionCompletedDebounceTimer = null;
        this.consumablesUpdatedDebounceTimer = null;
        this.indicatorUpdateDebounceTimer = null;

        if (this.itemsUpdatedHandler) {
            dataManager.off('items_updated', this.itemsUpdatedHandler);
            this.itemsUpdatedHandler = null;
        }

        if (this.consumablesUpdatedHandler) {
            dataManager.off('consumables_updated', this.consumablesUpdatedHandler);
            this.consumablesUpdatedHandler = null;
        }
        if (this.buffsUpdatedHandler) {
            dataManager.off('buffs_updated', this.buffsUpdatedHandler);
            this.buffsUpdatedHandler = null;
        }
        if (this.characterSwitchingHandler) {
            dataManager.off('character_switching', this.characterSwitchingHandler);
            this.characterSwitchingHandler = null;
        }

        if (this.loadoutStateHandler) {
            loadoutState.offUpdate(this.loadoutStateHandler);
            this.loadoutStateHandler = null;
        }

        if (this.pricingModeHandler) {
            config.offSettingChange('profitCalc_pricingMode', this.pricingModeHandler);
            this.pricingModeHandler = null;
        }

        if (this.excludeSellTaxHandler) {
            config.offSettingChange('profitCalc_excludeSellTax', this.excludeSellTaxHandler);
            this.excludeSellTaxHandler = null;
        }

        if (this.showProfitPerHourHandler) {
            config.offSettingChange('actionPanel_showProfitPerHour_gathering', this.showProfitPerHourHandler);
            this.showProfitPerHourHandler = null;
        }

        if (this.showExpPerHourHandler) {
            config.offSettingChange('actionPanel_showExpPerHour_gathering', this.showExpPerHourHandler);
            this.showExpPerHourHandler = null;
        }

        if (this.loadoutSnapshotSettingHandler) {
            config.offSettingChange('loadoutSnapshot', this.loadoutSnapshotSettingHandler);
            this.loadoutSnapshotSettingHandler = null;
        }

        // Clear all DOM references
        this.clearAllReferences();

        // Remove DOM observer
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        // Remove all injected elements
        document.querySelectorAll('.mwi-gathering-stats').forEach((el) => el.remove());
        this.actionElements.clear();

        this.isInitialized = false;
    }
}

const gatheringStats = new GatheringStats();

export default gatheringStats;
