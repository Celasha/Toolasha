/**
 * Alchemy Profit Display Module
 * Displays profit calculator in alchemy action detail panel
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import dataManager from '../../core/data-manager.js';
import { t } from '../../core/i18n.js';
import alchemyProfit from './alchemy-profit.js';
import alchemyProfitCalculator from '../market/alchemy-profit-calculator.js';
import {
    formatWithSeparator,
    formatPercentage,
    formatLargeNumber,
    timeReadable,
    formatFixed,
} from '../../utils/formatters.js';
import { getItemName, getActionName } from '../../utils/game-i18n.js';
import { createCollapsibleSection } from '../../utils/ui-components.js';
import { calculateExperienceMultiplier } from '../../utils/experience-parser.js';
import { calculateActionsPerHour } from '../../utils/profit-helpers.js';
import { calculateMultiLevelProgress } from '../../utils/experience-calculator.js';
import { setReactInputValue } from '../../utils/react-input.js';
import { compactActionPanelSection } from '../actions/production-tools-layout.js';
import {
    getCatalystChoice,
    onCatalystWhatIfChange,
    publishCatalystWhatIfResult,
    setCatalystChoice,
} from './alchemy-catalyst-whatif.js';
import { removeInlineXpRate, renderInlineXpRate } from '../actions/inline-xp-rate.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';

const TYPE_CATALYST_HRIDS = {
    coinify: '/items/catalyst_of_coinification',
    decompose: '/items/catalyst_of_decomposition',
    transmute: '/items/catalyst_of_transmutation',
};
const PRIME_CATALYST_HRID = '/items/prime_catalyst';

export class AlchemyProfitDisplay {
    constructor() {
        this.isActive = false;
        this.unregisterObserver = null;
        this.contentObserver = null;
        this.tabObserver = null;
        this.displayElement = null;
        this.updateTimeout = null;
        this.lastFingerprint = null;
        this.isInitialized = false;
        this.observedComponent = null;
        this.contentChangeTimeout = null;
        this.unregisterReady = null;
        this.equipmentChangeHandler = null;
        this.sectionExpanded = new Map(); // Persistent expand/collapse state across rebuilds
        this.cachedInputField = null; // Cache input field since it gets removed when action starts
        this.unsubscribeRepeatInput = null;
        this._alchemyTargetLevel = null;
        this.inlineXpPerHour = 0;
        this.catalystWhatIfUnsubscribe = null;
        this.renderedCatalystChoice = 'equipped';
    }

    /**
     * Initialize the display system.
     * Not gated on `alchemy_profitDisplay` - that setting only controls the Profitability
     * section (see createDisplay). Inline XP/hr, Action Speed & Time and Level Progress are
     * non-market metrics owned by this module and must keep working regardless, including for
     * Iron Cow characters where `alchemy_profitDisplay` is force-disabled.
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;
        this.setupObserver();

        // Re-render when the player picks a different what-if catalyst
        this.catalystWhatIfUnsubscribe = onCatalystWhatIfChange(() => {
            if (!this.isActive || getCatalystChoice() === this.renderedCatalystChoice) return;
            this.lastFingerprint = null;
            this.checkAndUpdateDisplay();
        });

        // Listen for equipment changes (alchemy allows equipment changes while panel is open)
        this.equipmentChangeHandler = () => {
            // This event also fires for every inventory change outside Alchemy.
            if (!this.observedComponent?.isConnected) {
                if (this.observedComponent) this.disconnectPanel();
                return;
            }
            // Debounce to avoid excessive updates
            clearTimeout(this.equipmentChangeTimeout);
            this.equipmentChangeTimeout = setTimeout(() => {
                if (this.isActive) {
                    // Clear fingerprint to force update since equipment affects calculations
                    this.lastFingerprint = null;
                    this.checkAndUpdateDisplay();
                }
            }, 100);
        };
        dataManager.on('items_updated', this.equipmentChangeHandler);

        // Listen for tea/drink slot changes
        this.consumablesChangeHandler = () => {
            clearTimeout(this.consumablesChangeTimeout);
            this.consumablesChangeTimeout = setTimeout(() => {
                if (this.isActive) {
                    this.lastFingerprint = null;
                    this.checkAndUpdateDisplay();
                }
            }, 300);
        };
        dataManager.on('consumables_updated', this.consumablesChangeHandler);

        // House/achievement/MooPass/community/consumable/equipment/personal/guild buff changes
        // (TLA-028) don't fire items_updated/consumables_updated - success rate, efficiency,
        // rare/essence find and profit all depend on this state while the panel stays mounted.
        this.buffsChangeHandler = () => {
            clearTimeout(this.equipmentChangeTimeout);
            this.equipmentChangeTimeout = setTimeout(() => {
                if (this.isActive) {
                    this.lastFingerprint = null;
                    this.checkAndUpdateDisplay();
                }
            }, 100);
        };
        dataManager.on('buffs_updated', this.buffsChangeHandler);

        this.isActive = true;
    }

    /**
     * Setup DOM observer to watch for alchemy panel
     */
    setupObserver() {
        const mount = (component) => {
            if (!component?.isConnected) return;
            this.setupContentObserver(component);
            this.checkAndUpdateDisplay();
        };
        this.unregisterObserver = domObserver.onClass(
            'AlchemyProfitDisplay',
            'SkillActionDetail_alchemyComponent',
            mount
        );
        this.unregisterReady = domObserver.onReady('AlchemyProfitDisplay', () => {
            mount(document.querySelector('[class*="SkillActionDetail_alchemyComponent"]'));
        });
    }

    /** @private */
    disconnectPanel() {
        clearTimeout(this.contentChangeTimeout);
        clearTimeout(this.updateTimeout);
        this.contentChangeTimeout = null;
        this.updateTimeout = null;
        this.contentObserver?.disconnect();
        this.tabObserver?.disconnect();
        this.contentObserver = null;
        this.tabObserver = null;
        this.observedComponent = null;
        this.cachedInputField = null;
        if (this.displayElement && !this.displayElement.isConnected) this.removeDisplay();
    }

    /**
     * Setup observer for content changes within alchemy component
     * Watches for tab switches and item selection changes
     * @param {HTMLElement} alchemyComponent - The alchemy component container
     */
    setupContentObserver(alchemyComponent) {
        // The shared ready and mount callbacks may both report a single panel.
        // Keep the pending render that already recorded its fingerprint.
        if (this.observedComponent === alchemyComponent) return;
        this.disconnectPanel();
        this.observedComponent = alchemyComponent;

        const triggerUpdate = () => {
            clearTimeout(this.contentChangeTimeout);
            this.contentChangeTimeout = setTimeout(() => {
                this.contentChangeTimeout = null;
                if (alchemyComponent.isConnected) this.checkAndUpdateDisplay();
                else this.disconnectPanel();
            }, 50);
        };

        // Observer for tab switches - observe the tab container separately
        const tabContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
        if (tabContainer) {
            this.tabObserver = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    if (mutation.type === 'attributes' && mutation.attributeName === 'aria-selected') {
                        if (mutation.target.getAttribute('aria-selected') === 'true') {
                            triggerUpdate();
                            return;
                        }
                    }
                }
            });

            this.tabObserver.observe(tabContainer, {
                attributes: true,
                attributeFilter: ['aria-selected'],
                subtree: true,
            });
        }

        // Observer for content changes (item selection)
        this.contentObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                // Watch for childList changes (sections being added/removed)
                if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
                    // Trigger when mutation happens inside the catalyst container
                    // (React replaces ItemSelector nodes when catalyst is selected/cleared)
                    let el = mutation.target;
                    while (el && el !== alchemyComponent) {
                        if (typeof el.className === 'string' && el.className.includes('catalystItemInputContainer')) {
                            triggerUpdate();
                            break;
                        }
                        el = el.parentElement;
                    }

                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            const className = node.className || '';
                            if (
                                typeof className === 'string' &&
                                (className.includes('SkillActionDetail_itemRequirements') ||
                                    className.includes('SkillActionDetail_alchemyOutput') ||
                                    className.includes('SkillActionDetail_primaryItemSelectorContainer') ||
                                    className.includes('SkillActionDetail_expOnSuccess') ||
                                    className.includes('SkillActionDetail_instructions'))
                            ) {
                                triggerUpdate();
                                return;
                            }
                        }
                    }
                }

                // Watch for attribute changes (SVG href changes when item selected)
                if (mutation.type === 'attributes') {
                    const target = mutation.target;
                    if (
                        target.tagName === 'use' &&
                        (mutation.attributeName === 'href' || mutation.attributeName === 'xlink:href')
                    ) {
                        triggerUpdate();
                        return;
                    }
                }
            }
        });

        // Observe the alchemy component for content changes
        this.contentObserver.observe(alchemyComponent, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['href', 'xlink:href'],
        });
    }

    /**
     * Check DOM state and update display accordingly
     * Pattern from enhancement-ui.js
     */
    checkAndUpdateDisplay() {
        // Query current DOM state
        const alchemyComponent = document.querySelector('[class*="SkillActionDetail_alchemyComponent"]');
        if (!alchemyComponent) {
            if (this.displayElement) this.removeDisplay();
            return;
        }
        const instructionsEl = document.querySelector('[class*="SkillActionDetail_instructions"]');
        const infoContainer = document.querySelector('[class*="SkillActionDetail_info"]');

        // Determine if display should be shown
        // Show if: alchemy component exists AND instructions NOT present AND info container exists
        const shouldShow = alchemyComponent && !instructionsEl && infoContainer;

        if (shouldShow && (!this.displayElement || !this.displayElement.parentNode)) {
            // Should show but doesn't exist - create it
            this.handleAlchemyPanelUpdate(alchemyComponent);
        } else if (!shouldShow && this.displayElement?.parentNode) {
            // Shouldn't show but exists - remove it
            this.removeDisplay();
        } else if (shouldShow && this.displayElement?.parentNode) {
            // Should show and exists - check if state changed
            const fingerprint = alchemyProfit.getStateFingerprint();
            if (fingerprint !== this.lastFingerprint) {
                this.handleAlchemyPanelUpdate(alchemyComponent);
            } else if (this.inlineXpPerHour > 0) {
                // React can replace only the native Experience row while leaving
                // Toolasha's collapsible sections mounted. Reattach the cached
                // rate even when the underlying calculation fingerprint is unchanged.
                renderInlineXpRate(alchemyComponent, this.inlineXpPerHour, { owner: 'alchemy' });
            }
        }
    }

    /**
     * Handle alchemy panel update
     * @param {HTMLElement} alchemyComponent - Alchemy component container
     */
    handleAlchemyPanelUpdate(alchemyComponent) {
        // Get info container
        const infoContainer = alchemyComponent.querySelector('[class*="SkillActionDetail_info"]');
        if (!infoContainer) {
            this.removeDisplay();
            return;
        }

        // Check if state has changed
        const fingerprint = alchemyProfit.getStateFingerprint();
        if (fingerprint === this.lastFingerprint && this.displayElement?.parentNode) {
            return; // No change, display still valid
        }
        this.lastFingerprint = fingerprint;

        // Debounce updates
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
        }

        this.updateTimeout = setTimeout(() => {
            this.updateTimeout = null;
            if (infoContainer.isConnected) this.updateDisplay(infoContainer);
        }, 100);
    }

    /**
     * Update or create profit display
     * @param {HTMLElement} infoContainer - Info container to append display to
     */
    async updateDisplay(infoContainer) {
        try {
            // Get current action HRID to determine action type
            const actionHrid = alchemyProfit.getCurrentActionHrid();

            let profitData = null;

            // Check alchemy action type by examining the drops and requirements
            const drops = await alchemyProfit.extractDrops(actionHrid);
            const requirements = await alchemyProfit.extractRequirements();

            // Determine action type from DOM tab state (primary) or the true front/current
            // action HRID (fallback). Explicit Coinify/Decompose/Transmute tabs describe the
            // viewed scenario; the Current Action tab intentionally falls back to the live front.
            let isCoinify = false;
            let isTransmute = false;
            let isDecompose = false;

            const tabContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
            const selectedTab = tabContainer?.querySelector('[role="tab"][aria-selected="true"]');
            const tabText = selectedTab?.textContent?.trim() || '';

            if (tabText.includes(getActionName('/actions/alchemy/coinify', 'Coinify'))) {
                isCoinify = true;
            } else if (tabText.includes(getActionName('/actions/alchemy/transmute', 'Transmute'))) {
                isTransmute = true;
            } else if (tabText.includes(getActionName('/actions/alchemy/decompose', 'Decompose'))) {
                isDecompose = true;
            } else if (actionHrid) {
                isCoinify = actionHrid === '/actions/alchemy/coinify';
                isTransmute = actionHrid === '/actions/alchemy/transmute';
                isDecompose = actionHrid === '/actions/alchemy/decompose';
            } else {
                // Final fallback: use drop/item data heuristics
                isCoinify = drops.length > 0 && drops[0].itemHrid === '/items/coin';
                if (!isCoinify && requirements && requirements.length > 0) {
                    const reqItemHrid = requirements[0].itemHrid;
                    const reqItemDetails = dataManager.getItemDetails(reqItemHrid);
                    const hasDecompose =
                        Array.isArray(reqItemDetails?.alchemyDetail?.decomposeItems) &&
                        reqItemDetails.alchemyDetail.decomposeItems.length > 0;
                    const hasTransmute = !!reqItemDetails?.alchemyDetail?.transmuteDropTable;
                    if (hasDecompose && !hasTransmute) {
                        isDecompose = true;
                    } else if (hasTransmute) {
                        isTransmute = true;
                    } else if (hasDecompose) {
                        isDecompose = true;
                    }
                }
            }

            if (isCoinify) {
                // Use unified calculator for coinify
                if (requirements && requirements.length > 0) {
                    const itemHrid = requirements[0].itemHrid;
                    const enhancementLevel = requirements[0].enhancementLevel || 0;

                    // Call unified calculator
                    profitData = alchemyProfitCalculator.calculateCoinifyProfit(itemHrid, enhancementLevel, true);
                }
            } else if (isTransmute) {
                // Use unified calculator for transmute
                if (requirements && requirements.length > 0) {
                    const itemHrid = requirements[0].itemHrid;

                    // Call unified calculator
                    profitData = alchemyProfitCalculator.calculateTransmuteProfit(itemHrid, true);
                }
            } else if ((isDecompose || (!isCoinify && !isTransmute)) && requirements && requirements.length > 0) {
                // Use unified calculator for decompose
                const itemHrid = requirements[0].itemHrid;
                const enhancementLevel = requirements[0].enhancementLevel || 0;

                // Call unified calculator
                profitData = alchemyProfitCalculator.calculateDecomposeProfit(itemHrid, enhancementLevel, true);
            }

            // Determine action type string for XP calculation
            let actionType = null;
            if (isCoinify) actionType = 'coinify';
            else if (isDecompose) actionType = 'decompose';
            else if (isTransmute) actionType = 'transmute';

            // Get item HRID from requirements
            const itemHrid = requirements && requirements.length > 0 ? requirements[0].itemHrid : null;

            // profitData carries Profitability plus the non-market metrics together. When market
            // prices are unavailable (a missing price, or a marketless Iron Cow character),
            // calculateCoinifyProfit/DecomposeProfit/TransmuteProfit all return null even though
            // XP/hr, Action Speed & Time and Level Progress don't need any price data. Fall back
            // to the price-independent metrics scenario so those three keep rendering -
            // Profitability alone stays hidden in that case (see createDisplay).
            const hasProfitData = !!profitData;
            let metrics = profitData;
            if (!metrics && actionType && itemHrid) {
                metrics = alchemyProfitCalculator.calculateAlchemyActionMetrics(itemHrid, actionType);
            }

            if (!metrics) {
                this.removeDisplay();
                return;
            }

            // What-if: Profitability only is recomputed for the chosen catalyst; the other sections
            // keep describing the equipped setup so they still match the game's own panel.
            const catalystChoice = getCatalystChoice();
            this.renderedCatalystChoice = catalystChoice;
            let whatIf = null;
            if (catalystChoice !== 'equipped' && hasProfitData && actionType && itemHrid) {
                const enhancementLevel = requirements?.[0]?.enhancementLevel || 0;
                const whatIfData = this.calculateWhatIfProfit(actionType, itemHrid, enhancementLevel, catalystChoice);
                if (whatIfData) whatIf = { choice: catalystChoice, data: whatIfData };
            }
            publishCatalystWhatIfResult(
                whatIf
                    ? { catalystHrid: whatIf.data.catalystCost?.itemHrid ?? null, successRate: whatIf.data.successRate }
                    : null
            );

            // Always recreate display (complex collapsible structure makes refresh difficult)
            this.createDisplay(infoContainer, metrics, actionType, itemHrid, hasProfitData, whatIf);
        } catch (error) {
            console.error('[AlchemyProfitDisplay] Failed to update display:', error);
            this.removeDisplay();
        }
    }

    /**
     * Profit data for a forced catalyst choice (no, type-specific or prime catalyst)
     * @param {'coinify'|'decompose'|'transmute'} actionType
     * @param {string} itemHrid
     * @param {number} enhancementLevel
     * @param {'none'|'typeSpecific'|'prime'} catalystChoice
     * @returns {Object|null} Profit data, or null when it can't be computed
     */
    calculateWhatIfProfit(actionType, itemHrid, enhancementLevel, catalystChoice) {
        if (actionType === 'coinify') {
            return alchemyProfitCalculator.calculateCoinifyProfit(
                itemHrid,
                enhancementLevel,
                true,
                null,
                null,
                catalystChoice
            );
        }
        if (actionType === 'transmute') {
            return alchemyProfitCalculator.calculateTransmuteProfit(itemHrid, true, null, catalystChoice);
        }
        if (actionType === 'decompose') {
            return alchemyProfitCalculator.calculateDecomposeProfit(
                itemHrid,
                enhancementLevel,
                true,
                null,
                null,
                catalystChoice
            );
        }
        return null;
    }

    /**
     * Catalyst choice selector shown at the top of the Profitability section
     * @param {'coinify'|'decompose'|'transmute'|null} actionType
     * @param {'equipped'|'none'|'typeSpecific'|'prime'} choice - Current choice
     * @returns {HTMLElement} Picker row
     */
    buildCatalystPicker(actionType, choice) {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 6px;';

        const label = document.createElement('span');
        label.style.cssText = 'color: #888; font-size: 0.85em; margin-right: 2px;';
        label.textContent = t('alchemyProfitDisplay.catalystWhatIfLabel');
        row.appendChild(label);

        const itemLabel = (hrid) => getItemName(hrid, dataManager.getItemDetails(hrid)?.name || hrid);
        const options = [
            { value: 'equipped', text: t('alchemyProfitDisplay.catalystOptionEquipped') },
            { value: 'none', text: t('alchemyProfitDisplay.catalystOptionNone') },
        ];
        if (TYPE_CATALYST_HRIDS[actionType]) {
            options.push({ value: 'typeSpecific', text: itemLabel(TYPE_CATALYST_HRIDS[actionType]) });
        }
        options.push({ value: 'prime', text: itemLabel(PRIME_CATALYST_HRID) });

        for (const option of options) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.mwiCatalystChoice = option.value;
            button.textContent = option.text;
            const active = option.value === choice;
            button.style.cssText = `
                padding: 2px 8px;
                font-size: 0.85em;
                border-radius: 4px;
                cursor: pointer;
                color: #fff;
                border: 1px solid ${active ? 'rgba(91, 141, 239, 0.9)' : 'rgba(255, 255, 255, 0.2)'};
                background: ${active ? 'rgba(91, 141, 239, 0.35)' : 'transparent'};
            `;
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                setCatalystChoice(option.value);
            });
            row.appendChild(button);
        }
        return row;
    }

    /**
     * Create a collapsible section that persists its expanded state across display rebuilds.
     * Uses this.sectionExpanded as the source of truth so concurrent rebuilds always
     * create sections in the correct state without any save/restore timing issues.
     * @param {string} icon - Icon/emoji (or empty string)
     * @param {string} title - Section title
     * @param {string|null} summary - Collapsed summary text
     * @param {HTMLElement} content - Content element
     * @param {boolean} defaultOpen - Initial state if not yet tracked
     * @param {number} indent - Indentation level
     * @returns {HTMLElement} Section element
     */
    createTrackedCollapsible(icon, title, summary, content, defaultOpen = false, indent = 0) {
        // Strip dynamic values after ':' to get a stable persistence key across rebuilds.
        // "Normal Drops: 55.1K/hr (4 items)" → "Normal Drops"
        // "📊 Detailed Breakdown" → "📊 Detailed Breakdown" (no colon, unchanged)
        const key = (icon ? `${icon} ${title}` : title).replace(/:.+$/, '').trim();
        const isOpen = this.sectionExpanded.has(key) ? this.sectionExpanded.get(key) : defaultOpen;
        const section = createCollapsibleSection(icon, title, summary, content, isOpen, indent);

        // Track clicks so this.sectionExpanded stays current for future rebuilds.
        // createCollapsibleSection's own listener runs first (toggles display), then ours reads the result.
        const header = section.querySelector('.mwi-section-header');
        header.addEventListener('click', () => {
            const contentEl = section.querySelector('.mwi-section-content');
            this.sectionExpanded.set(key, contentEl.style.display === 'block');
        });

        return section;
    }

    /**
     * Create the Alchemy display: Profitability (market-valued, gated) plus the non-market
     * metrics (Action Speed & Time, Level Progress, inline XP/hr) that must render regardless.
     * @param {HTMLElement} container - Container to append to
     * @param {Object} metrics - Either full profit data (calculateCoinifyProfit/etc.) or the
     *   price-independent scenario from calculateAlchemyActionMetrics
     * @param {string} actionType - Alchemy action type ('coinify', 'decompose', or 'transmute')
     * @param {string} itemHrid - Item HRID being processed
     * @param {boolean} hasProfitData - Whether `metrics` is full market-valued profit data
     *   (required for Profitability) as opposed to the price-independent fallback scenario
     * @param {{choice: string, data: Object}|null} [whatIf] - Profit data for a what-if catalyst;
     *   replaces `metrics` for Profitability only
     */
    createDisplay(container, metrics, actionType, itemHrid, hasProfitData, whatIf = null) {
        // Remove any existing display
        this.removeDisplay();

        // Profitability is market-valued and stays hidden unless market data is actually
        // available AND both the Alchemy-specific and global profit-detail settings allow it.
        // Iron Cow force-disables both settings; missing market data (hasProfitData=false)
        // fails Profitability closed on its own regardless of the settings.
        const canShowProfitability =
            hasProfitData &&
            config.getSetting('alchemy_profitDisplay') &&
            config.getSetting('actionPanel_showProfitDetail');

        const profitSection = canShowProfitability
            ? this.buildProfitabilitySection(whatIf?.data ?? metrics, {
                  actionType,
                  choice: getCatalystChoice(),
                  whatIfActive: !!whatIf,
              })
            : null;
        if (profitSection) {
            container.appendChild(profitSection);
        }

        // Find the Repeat input field for dynamic updates
        const alchemyComponent = document.querySelector('[class*="SkillActionDetail_alchemyComponent"]');
        const inputContainer = alchemyComponent?.querySelector('[class*="maxActionCountInput"]');
        const inputField = inputContainer?.querySelector('input');

        // Cache the input field if available (it gets removed when action starts)
        if (inputField) {
            this.cachedInputField = inputField;
        }

        // Use cached input field if current one is not available
        const effectiveInputField = inputField || this.cachedInputField;

        // Create Action Speed & Time section - price-independent, gated only on its action-panel setting
        let speedTimeSection = null;
        if (
            config.getSetting('actionPanel_showSpeedTime') &&
            effectiveInputField &&
            metrics.actionTime &&
            metrics.efficiencyBreakdown
        ) {
            speedTimeSection = this.createActionSpeedTimeSection(metrics, effectiveInputField);
            if (speedTimeSection) {
                speedTimeSection.id = 'mwi-alchemy-speed-time';
                speedTimeSection.classList.add('mwi-alchemy-speed-time');
                speedTimeSection.setAttribute('data-mwi-profit-display', 'true');
                container.appendChild(speedTimeSection);
            }
        }

        // Create Level Progress section - price-independent, gated only on its action-panel setting
        let levelProgressSection = null;
        if (config.getSetting('actionPanel_showLevelProgress') && actionType && itemHrid) {
            levelProgressSection = this.createLevelProgressSection(actionType, itemHrid, metrics, effectiveInputField);
            if (levelProgressSection) {
                levelProgressSection.id = 'mwi-alchemy-level-progress';
                levelProgressSection.classList.add('mwi-alchemy-level-progress');
                levelProgressSection.setAttribute('data-mwi-profit-display', 'true');
                container.appendChild(levelProgressSection);
            }
        }

        const alchemyPanel = container.closest('[class*="SkillActionDetail_alchemyComponent"]') || container;
        this.inlineXpPerHour = this.calculateAlchemyXpPerHour(actionType, itemHrid, metrics);
        renderInlineXpRate(alchemyPanel, this.inlineXpPerHour, { owner: 'alchemy' });

        // Anchor for checkAndUpdateDisplay's "does anything currently exist" check - independent
        // of which specific sections rendered, since Profitability alone may be legitimately
        // absent while the non-market sections are present.
        this.displayElement = profitSection || speedTimeSection || levelProgressSection;

        // With every section hidden by settings there is nothing to mount; a hidden marker keeps
        // checkAndUpdateDisplay from treating the panel as unmounted and rebuilding on every check.
        if (!this.displayElement) {
            const marker = document.createElement('div');
            marker.id = 'mwi-alchemy-display-anchor';
            marker.style.display = 'none';
            marker.setAttribute('data-mwi-profit-display', 'true');
            container.appendChild(marker);
            this.displayElement = marker;
        }
    }

    /**
     * Build the market-valued Profitability section (revenue/costs/modifiers breakdown).
     * Does not append to the DOM - the caller decides whether/where to mount it.
     * @param {Object} profitData - Full profit data from calculateCoinifyProfit/DecomposeProfit/TransmuteProfit
     * @param {{actionType: string|null, choice: string, whatIfActive: boolean}|null} [catalystOptions] -
     *   Catalyst picker state; omitted when there is nothing to choose
     * @returns {HTMLElement|null} Profitability section element, or null if data is incomplete
     */
    buildProfitabilitySection(profitData, catalystOptions = null) {
        // Validate required data
        if (
            !profitData ||
            !profitData.dropRevenues ||
            !profitData.requirementCosts ||
            !profitData.catalystCost ||
            !profitData.consumableCosts
        ) {
            console.error('[AlchemyProfitDisplay] Missing required profit data fields:', profitData);
            return null;
        }

        // Extract summary values
        const profit = Math.round(profitData.profitPerHour);
        const profitPerDay = Math.round(profitData.profitPerDay);
        const revenue = Math.round(profitData.revenuePerHour);
        const costs = Math.round(
            profitData.materialCostPerHour + profitData.catalystCostPerHour + profitData.totalTeaCostPerHour
        );
        const summary =
            t('alchemyProfitDisplay.profitPerHourPerDaySummary', {
                profit: formatLargeNumber(profit),
                profitPerDay: formatLargeNumber(profitPerDay),
            }) +
            (profitData.hasOutlierPrices ? ' ⚠' : '') +
            (catalystOptions?.whatIfActive ? ` ⚠ ${t('alchemyProfitDisplay.catalystWhatIfSummaryTag')}` : '');

        const detailsContent = document.createElement('div');

        // Revenue Section
        const revenueDiv = document.createElement('div');
        const revenueOutlier = (profitData.dropRevenues || []).some((drop) => drop.isOutlier);
        revenueDiv.innerHTML = `<div style="font-weight: 500; color: var(--text-color-primary, #fff); margin-bottom: 4px;">${t('alchemyProfitDisplay.revenueHeader', { revenue: formatLargeNumber(revenue) })}${buildOutlierPriceWarningIcon(revenueOutlier)}</div>`;

        // Split drops into normal, essence, and rare
        const normalDrops = profitData.dropRevenues.filter((drop) => !drop.isEssence && !drop.isRare);
        const essenceDrops = profitData.dropRevenues.filter((drop) => drop.isEssence);
        const rareDrops = profitData.dropRevenues.filter((drop) => drop.isRare);

        // Normal Drops subsection
        if (normalDrops.length > 0) {
            const normalDropsContent = document.createElement('div');
            let normalDropsRevenue = 0;

            for (const drop of normalDrops) {
                const itemDetails = dataManager.getItemDetails(drop.itemHrid);
                const itemName = getItemName(drop.itemHrid, itemDetails?.name || drop.itemHrid);
                const decimals = 2; // Always use 2 decimals
                const dropRatePct = formatPercentage(drop.dropRate, drop.dropRate < 0.01 ? 3 : 2);

                const dropsDisplay =
                    drop.dropsPerHour >= 10000
                        ? formatLargeNumber(Math.round(drop.dropsPerHour))
                        : formatFixed(drop.dropsPerHour, decimals);

                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                if (drop.isSelfReturn) {
                    line.style.textDecoration = 'line-through';
                    line.style.opacity = '0.6';
                }
                line.textContent =
                    t('alchemyProfitDisplay.normalDropLine', {
                        itemName,
                        drops: dropsDisplay,
                        dropRate: dropRatePct,
                        successRate: formatPercentage(profitData.successRate, 1),
                        price: formatWithSeparator(Math.round(drop.price)),
                        revenue: formatLargeNumber(Math.round(drop.revenuePerHour)),
                    }) + (drop.isOutlier ? ' ⚠' : '');
                if (drop.isOutlier) {
                    line.title = t('marketData.outlierPriceWarningTooltip');
                }
                normalDropsContent.appendChild(line);

                normalDropsRevenue += drop.revenuePerHour;
            }

            const normalDropsSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.normalDropsSectionTitle', {
                    revenue: formatLargeNumber(Math.round(normalDropsRevenue)),
                    count: normalDrops.length,
                }),
                null,
                normalDropsContent,
                false,
                1
            );
            revenueDiv.appendChild(normalDropsSection);
        }

        // Essence Drops subsection
        if (essenceDrops.length > 0) {
            const essenceContent = document.createElement('div');
            let essenceRevenue = 0;

            for (const drop of essenceDrops) {
                const itemDetails = dataManager.getItemDetails(drop.itemHrid);
                const itemName = getItemName(drop.itemHrid, itemDetails?.name || drop.itemHrid);
                const decimals = 2; // Always use 2 decimals
                const dropRatePct = formatPercentage(drop.dropRate, drop.dropRate < 0.01 ? 3 : 2);

                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent =
                    t('alchemyProfitDisplay.dropLineNoSuccessImpact', {
                        itemName,
                        drops: formatFixed(drop.dropsPerHour, decimals),
                        dropRate: dropRatePct,
                        price: formatWithSeparator(Math.round(drop.price)),
                        revenue: formatLargeNumber(Math.round(drop.revenuePerHour)),
                    }) + (drop.isOutlier ? ' ⚠' : '');
                if (drop.isOutlier) {
                    line.title = t('marketData.outlierPriceWarningTooltip');
                }
                essenceContent.appendChild(line);

                essenceRevenue += drop.revenuePerHour;
            }

            const essenceSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.essenceDropsSectionTitle', {
                    revenue: formatLargeNumber(Math.round(essenceRevenue)),
                    count: essenceDrops.length,
                }),
                null,
                essenceContent,
                false,
                1
            );
            revenueDiv.appendChild(essenceSection);
        }

        // Rare Drops subsection
        if (rareDrops.length > 0) {
            const rareContent = document.createElement('div');
            let rareRevenue = 0;

            for (const drop of rareDrops) {
                const itemDetails = dataManager.getItemDetails(drop.itemHrid);
                const itemName = getItemName(drop.itemHrid, itemDetails?.name || drop.itemHrid);
                const decimals = drop.dropsPerHour < 1 ? 2 : 1;
                const baseDropRatePct = formatPercentage(drop.dropRate, drop.dropRate < 0.01 ? 3 : 2);
                const effectiveDropRatePct = formatPercentage(
                    drop.effectiveDropRate,
                    drop.effectiveDropRate < 0.01 ? 3 : 2
                );

                const line = document.createElement('div');
                line.style.marginLeft = '8px';

                // Show both base and effective drop rate (not affected by success rate)
                if (profitData.rareFindBreakdown && profitData.rareFindBreakdown.total > 0) {
                    const rareFindBonus = `${formatFixed(profitData.rareFindBreakdown.total, 2)}%`;
                    line.textContent = t('alchemyProfitDisplay.rareDropLineWithBonus', {
                        itemName,
                        drops: formatFixed(drop.dropsPerHour, decimals),
                        baseRate: baseDropRatePct,
                        bonus: rareFindBonus,
                        effectiveRate: effectiveDropRatePct,
                        price: formatWithSeparator(Math.round(drop.price)),
                        revenue: formatLargeNumber(Math.round(drop.revenuePerHour)),
                    });
                } else {
                    line.textContent = t('alchemyProfitDisplay.dropLineNoSuccessImpact', {
                        itemName,
                        drops: formatFixed(drop.dropsPerHour, decimals),
                        dropRate: baseDropRatePct,
                        price: formatWithSeparator(Math.round(drop.price)),
                        revenue: formatLargeNumber(Math.round(drop.revenuePerHour)),
                    });
                }
                if (drop.isOutlier) {
                    line.textContent += ' ⚠';
                    line.title = t('marketData.outlierPriceWarningTooltip');
                }

                rareContent.appendChild(line);

                rareRevenue += drop.revenuePerHour;
            }

            const rareSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.rareDropsSectionTitle', {
                    revenue: formatLargeNumber(Math.round(rareRevenue)),
                    count: rareDrops.length,
                }),
                null,
                rareContent,
                false,
                1
            );
            revenueDiv.appendChild(rareSection);
        }

        // Costs Section
        const costsDiv = document.createElement('div');
        const costsOutlier =
            (profitData.requirementCosts || []).some((r) => r.isOutlier) ||
            profitData.catalystCost?.isOutlier ||
            (profitData.consumableCosts || []).some((c) => c.isOutlier);
        costsDiv.innerHTML = `<div style="font-weight: 500; color: var(--text-color-primary, #fff); margin-top: 12px; margin-bottom: 4px;">${t('alchemyProfitDisplay.costsHeader', { costs: formatLargeNumber(costs) })}${buildOutlierPriceWarningIcon(costsOutlier)}</div>`;

        // Material Costs subsection (consumed on ALL attempts)
        if (profitData.requirementCosts && profitData.requirementCosts.length > 0) {
            const materialCostsContent = document.createElement('div');
            for (const material of profitData.requirementCosts) {
                const itemDetails = dataManager.getItemDetails(material.itemHrid);
                const itemName = getItemName(material.itemHrid, itemDetails?.name || material.itemHrid);
                const amountPerHour = material.count * profitData.actionsPerHour;

                const line = document.createElement('div');
                line.style.marginLeft = '8px';

                // Show enhancement level if > 0
                const enhText = material.enhancementLevel > 0 ? ` +${material.enhancementLevel}` : '';

                // Format amount per hour
                const formattedAmount =
                    amountPerHour >= 10000
                        ? formatLargeNumber(amountPerHour)
                        : formatWithSeparator(amountPerHour.toFixed(2));

                // Show decomposition value if enhanced
                if (material.enhancementLevel > 0 && material.decompositionValuePerHour > 0) {
                    const netCostPerHour = material.costPerHour - material.decompositionValuePerHour;
                    line.textContent = t('alchemyProfitDisplay.materialCostLineWithRecovery', {
                        itemName,
                        enh: enhText,
                        amount: formattedAmount,
                        price: formatWithSeparator(Math.round(material.price)),
                        cost: formatLargeNumber(Math.round(material.costPerHour)),
                        recovered: formatLargeNumber(Math.round(material.decompositionValuePerHour)),
                        net: formatLargeNumber(Math.round(netCostPerHour)),
                    });
                } else {
                    line.textContent = t('alchemyProfitDisplay.materialCostLine', {
                        itemName,
                        enh: enhText,
                        amount: formattedAmount,
                        price: formatWithSeparator(Math.round(material.price)),
                        cost: formatLargeNumber(Math.round(material.costPerHour)),
                    });
                }
                if (material.isOutlier) {
                    line.textContent += ' ⚠';
                    line.title = t('marketData.outlierPriceWarningTooltip');
                }

                materialCostsContent.appendChild(line);
            }

            const materialCostsSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.materialCostsSectionTitle', {
                    cost: formatLargeNumber(Math.round(profitData.materialCostPerHour)),
                    count: profitData.requirementCosts.length,
                }),
                null,
                materialCostsContent,
                false,
                1
            );
            costsDiv.appendChild(materialCostsSection);
        }

        // Catalyst Cost subsection (consumed only on success)
        if (profitData.catalystCost && profitData.catalystCost.itemHrid) {
            const catalystContent = document.createElement('div');
            const itemDetails = dataManager.getItemDetails(profitData.catalystCost.itemHrid);
            const itemName = getItemName(
                profitData.catalystCost.itemHrid,
                itemDetails?.name || profitData.catalystCost.itemHrid
            );

            // Calculate catalysts per hour (only consumed on success)
            const catalystsPerHour = profitData.actionsPerHour * profitData.successRate;

            // Format catalyst amount
            const formattedCatalystAmount =
                catalystsPerHour >= 10000
                    ? formatLargeNumber(catalystsPerHour)
                    : formatWithSeparator(catalystsPerHour.toFixed(2));

            const line = document.createElement('div');
            line.style.marginLeft = '8px';
            line.textContent = t('alchemyProfitDisplay.catalystCostLine', {
                itemName,
                amount: formattedCatalystAmount,
                successRate: formatPercentage(profitData.successRate, 2),
                price: formatWithSeparator(Math.round(profitData.catalystCost.price)),
                cost: formatLargeNumber(Math.round(profitData.catalystCost.costPerHour)),
            });
            if (profitData.catalystCost.isOutlier) {
                line.textContent += ' ⚠';
                line.title = t('marketData.outlierPriceWarningTooltip');
            }
            catalystContent.appendChild(line);

            const catalystSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.catalystCostSectionTitle', {
                    cost: formatLargeNumber(Math.round(profitData.catalystCost.costPerHour)),
                }),
                null,
                catalystContent,
                false,
                1
            );
            costsDiv.appendChild(catalystSection);
        }

        // Drink Costs subsection
        if (profitData.consumableCosts && profitData.consumableCosts.length > 0) {
            const drinkCostsContent = document.createElement('div');
            for (const drink of profitData.consumableCosts) {
                const itemDetails = dataManager.getItemDetails(drink.itemHrid);
                const itemName = getItemName(drink.itemHrid, itemDetails?.name || drink.itemHrid);

                // Format drinks per hour
                const formattedDrinkAmount =
                    drink.drinksPerHour >= 10000
                        ? formatLargeNumber(drink.drinksPerHour)
                        : formatWithSeparator(drink.drinksPerHour.toFixed(2));

                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.drinkCostLine', {
                    itemName,
                    amount: formattedDrinkAmount,
                    price: formatWithSeparator(Math.round(drink.price)),
                    cost: formatLargeNumber(Math.round(drink.costPerHour)),
                });
                if (drink.isOutlier) {
                    line.textContent += ' ⚠';
                    line.title = t('marketData.outlierPriceWarningTooltip');
                }
                drinkCostsContent.appendChild(line);
            }

            const drinkCount = profitData.consumableCosts.length;
            const drinkCostsSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.drinkCostsSectionTitle', {
                    cost: formatLargeNumber(Math.round(profitData.totalTeaCostPerHour)),
                    count: drinkCount,
                }),
                null,
                drinkCostsContent,
                false,
                1
            );
            costsDiv.appendChild(drinkCostsSection);
        }

        // Modifiers Section
        const modifiersDiv = document.createElement('div');
        modifiersDiv.style.cssText = `
            margin-top: 12px;
        `;

        // Main modifiers header
        const modifiersHeader = document.createElement('div');
        modifiersHeader.style.cssText = 'font-weight: 500; color: var(--text-color-primary, #fff); margin-bottom: 4px;';
        modifiersHeader.textContent = t('alchemyProfitDisplay.modifiersHeader');
        modifiersDiv.appendChild(modifiersHeader);

        // Success Rate breakdown
        if (profitData.successRateBreakdown) {
            const successBreakdown = profitData.successRateBreakdown;
            const successContent = document.createElement('div');

            // Base success rate (from player level vs recipe requirement)
            const line = document.createElement('div');
            line.style.marginLeft = '8px';
            line.textContent = t('alchemyProfitDisplay.baseSuccessRateLine', {
                value: formatPercentage(successBreakdown.base, 1),
            });
            successContent.appendChild(line);

            // Tea bonus (from Catalytic Tea)
            if (successBreakdown.tea > 0) {
                const teaLine = document.createElement('div');
                teaLine.style.marginLeft = '8px';
                teaLine.textContent = t('alchemyProfitDisplay.teaBonusMultiplicativeLine', {
                    value: formatPercentage(successBreakdown.tea, 1),
                });
                successContent.appendChild(teaLine);
            }

            const successSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.successRateSectionTitle', {
                    value: formatPercentage(profitData.successRate, 1),
                }),
                null,
                successContent,
                false,
                1
            );
            modifiersDiv.appendChild(successSection);
        } else {
            // Fallback if breakdown not available
            const successRateLine = document.createElement('div');
            successRateLine.style.marginLeft = '8px';
            successRateLine.textContent = t('alchemyProfitDisplay.successRateLine', {
                value: formatPercentage(profitData.successRate, 1),
            });
            modifiersDiv.appendChild(successRateLine);
        }

        // Efficiency breakdown
        if (profitData.efficiencyBreakdown) {
            const effBreakdown = profitData.efficiencyBreakdown;
            const effContent = document.createElement('div');

            if (effBreakdown.levelEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.levelBonusLine', {
                    value: `${formatFixed(effBreakdown.levelEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            if (effBreakdown.houseEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.houseBonusLine', {
                    value: `${formatFixed(effBreakdown.houseEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            if (effBreakdown.teaEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.teaBonusLine', {
                    value: `${formatFixed(effBreakdown.teaEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            if (effBreakdown.equipmentEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.equipmentBonusLine', {
                    value: `${formatFixed(effBreakdown.equipmentEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            if (effBreakdown.communityEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.communityBuffLine', {
                    value: `${formatFixed(effBreakdown.communityEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            if (effBreakdown.achievementEfficiency > 0) {
                const line = document.createElement('div');
                line.style.marginLeft = '8px';
                line.textContent = t('alchemyProfitDisplay.achievementBonusLine', {
                    value: `${formatFixed(effBreakdown.achievementEfficiency, 2)}%`,
                });
                effContent.appendChild(line);
            }

            const effSection = this.createTrackedCollapsible(
                '',
                t('alchemyProfitDisplay.efficiencySectionTitle', {
                    value: formatPercentage(profitData.efficiency, 1),
                }),
                null,
                effContent,
                false,
                1
            );
            modifiersDiv.appendChild(effSection);
        }

        // Action Speed breakdown
        if (profitData.actionSpeedBreakdown) {
            const speedBreakdown = profitData.actionSpeedBreakdown;
            const baseActionTime = 20; // Alchemy base time is 20 seconds
            const actionSpeed = baseActionTime / profitData.actionTime - 1;

            if (actionSpeed > 0) {
                const speedContent = document.createElement('div');

                if (speedBreakdown.equipment > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.equipmentBonusLine', {
                        value: formatPercentage(speedBreakdown.equipment, 1),
                    });
                    speedContent.appendChild(line);
                }

                if (speedBreakdown.tea > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.teaBonusLine', {
                        value: formatPercentage(speedBreakdown.tea, 1),
                    });
                    speedContent.appendChild(line);
                }

                const speedSection = this.createTrackedCollapsible(
                    '',
                    t('alchemyProfitDisplay.actionSpeedSectionTitle', {
                        value: formatPercentage(actionSpeed, 1),
                    }),
                    null,
                    speedContent,
                    false,
                    1
                );
                modifiersDiv.appendChild(speedSection);
            }
        }

        // Rare Find breakdown
        if (profitData.rareFindBreakdown) {
            const rareBreakdown = profitData.rareFindBreakdown;

            if (rareBreakdown.total > 0) {
                const rareContent = document.createElement('div');

                if (rareBreakdown.equipment > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.equipmentBonusLine', {
                        value: `${formatFixed(rareBreakdown.equipment, 2)}%`,
                    });
                    rareContent.appendChild(line);
                }

                if (rareBreakdown.house > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.houseBonusLine', {
                        value: `${formatFixed(rareBreakdown.house, 2)}%`,
                    });
                    rareContent.appendChild(line);
                }

                if (rareBreakdown.achievement > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.achievementBonusLine', {
                        value: `${formatFixed(rareBreakdown.achievement, 2)}%`,
                    });
                    rareContent.appendChild(line);
                }

                const rareSection = this.createTrackedCollapsible(
                    '',
                    t('alchemyProfitDisplay.rareFindSectionTitle', {
                        value: `${formatFixed(rareBreakdown.total, 2)}%`,
                    }),
                    null,
                    rareContent,
                    false,
                    1
                );
                modifiersDiv.appendChild(rareSection);
            }
        }

        // Essence Find breakdown
        if (profitData.essenceFindBreakdown) {
            const essenceBreakdown = profitData.essenceFindBreakdown;

            if (essenceBreakdown.total > 0) {
                const essenceContent = document.createElement('div');

                if (essenceBreakdown.equipment > 0) {
                    const line = document.createElement('div');
                    line.style.marginLeft = '8px';
                    line.textContent = t('alchemyProfitDisplay.equipmentBonusLine', {
                        value: `${formatFixed(essenceBreakdown.equipment, 2)}%`,
                    });
                    essenceContent.appendChild(line);
                }

                const essenceSection = this.createTrackedCollapsible(
                    '',
                    t('alchemyProfitDisplay.essenceFindSectionTitle', {
                        value: `${formatFixed(essenceBreakdown.total, 2)}%`,
                    }),
                    null,
                    essenceContent,
                    false,
                    1
                );
                modifiersDiv.appendChild(essenceSection);
            }
        }

        // Assemble Detailed Breakdown
        detailsContent.appendChild(revenueDiv);
        detailsContent.appendChild(costsDiv);
        detailsContent.appendChild(modifiersDiv);

        // Create "Detailed Breakdown" collapsible
        const topLevelContent = document.createElement('div');
        if (catalystOptions) {
            topLevelContent.appendChild(this.buildCatalystPicker(catalystOptions.actionType, catalystOptions.choice));
            if (catalystOptions.whatIfActive) {
                const warning = document.createElement('div');
                warning.style.cssText = 'color: #fbbf24; font-size: 0.85em; margin-bottom: 6px;';
                const catalystHrid = profitData.catalystCost?.itemHrid;
                warning.textContent = catalystHrid
                    ? t('alchemyProfitDisplay.catalystWhatIfWarning', {
                          catalyst: getItemName(
                              catalystHrid,
                              dataManager.getItemDetails(catalystHrid)?.name || catalystHrid
                          ),
                      })
                    : t('alchemyProfitDisplay.catalystWhatIfWarningNone');
                topLevelContent.appendChild(warning);
            }
        }
        const summaryLines = document.createElement('div');
        summaryLines.innerHTML = `
            <div style="margin-bottom: 4px;">${t('alchemyProfitDisplay.actionsSuccessRateLine', {
                actions: formatFixed(profitData.actionsPerHour, 2),
                rate: formatPercentage(profitData.successRate, 2),
            })}</div>
        `;
        topLevelContent.appendChild(summaryLines);

        // Add Net Profit line at top level (always visible when Profitability is expanded)
        const profitColor = profit >= 0 ? '#4ade80' : config.getSetting('color_loss') || '#f87171';
        const netProfitLine = document.createElement('div');
        netProfitLine.style.cssText = `
            font-weight: 500;
            color: ${profitColor};
            margin-bottom: 8px;
        `;
        netProfitLine.textContent =
            t('alchemyProfitDisplay.netProfitLine', {
                profit: formatLargeNumber(profit),
                profitPerDay: formatLargeNumber(profitPerDay),
            }) + (profitData.hasOutlierPrices ? ' ⚠' : '');
        if (profitData.hasOutlierPrices) {
            netProfitLine.title = t('marketData.outlierPriceWarningTooltip');
        }
        topLevelContent.appendChild(netProfitLine);

        // Add pricing mode label
        const pricingMode = profitData.pricingMode || 'hybrid';
        const modeLabel = config.getPricingModeLabel(pricingMode);

        const modeDiv = document.createElement('div');
        modeDiv.style.cssText = `
            margin-bottom: 8px;
            color: #888;
            font-size: 0.85em;
        `;
        modeDiv.textContent = t('alchemyProfitDisplay.pricingModeLine', { mode: modeLabel });
        topLevelContent.appendChild(modeDiv);

        const detailedBreakdownSection = this.createTrackedCollapsible(
            '📊',
            t('alchemyProfitDisplay.detailedBreakdownTitle'),
            null,
            detailsContent,
            false,
            0
        );

        topLevelContent.appendChild(detailedBreakdownSection);

        // Create main profit section
        const profitabilitySection = this.createTrackedCollapsible(
            '💰',
            t('alchemyProfitDisplay.profitabilityTitle'),
            summary,
            topLevelContent,
            false,
            0
        );
        const profitSection = compactActionPanelSection(profitabilitySection);
        profitSection.id = 'mwi-alchemy-profit';
        profitSection.classList.add('mwi-alchemy-profit');
        profitSection.setAttribute('data-mwi-profit-display', 'true');

        return profitSection;
    }

    /**
     * Calculate alchemy base XP based on action type and item level
     * @param {string} actionType - 'coinify', 'decompose', or 'transmute'
     * @param {number} itemLevel - Item level from itemDetailMap
     * @returns {number} Base XP before wisdom multiplier
     */
    getAlchemyBaseXP(actionType, itemLevel) {
        switch (actionType) {
            case 'coinify':
                return itemLevel + 10;
            case 'decompose':
                return itemLevel * 1.4 + 14;
            case 'transmute':
                return itemLevel * 1.6 + 16;
            default:
                return 0;
        }
    }

    /**
     * Calculate expected XP per action accounting for success rate and wisdom
     * @param {string} actionType - Alchemy action type
     * @param {string} itemHrid - Item HRID
     * @param {number} successRate - Success rate (0-1)
     * @returns {number} Expected XP per action
     */
    calculateAlchemyXPPerAction(actionType, itemHrid, successRate) {
        const gameData = dataManager.getInitClientData();
        if (!gameData || !itemHrid) return 0;

        const itemDetails = gameData.itemDetailMap?.[itemHrid];
        if (!itemDetails) return 0;

        const baseXP = this.getAlchemyBaseXP(actionType, itemDetails.itemLevel || 0);
        if (baseXP === 0) return 0;

        // Calculate wisdom multiplier
        const xpData = calculateExperienceMultiplier('/skills/alchemy', '/action_types/alchemy');
        const wisdomMultiplier = xpData.totalMultiplier;

        // Calculate expected XP with success/failure rates
        const successXP = baseXP * wisdomMultiplier;
        const failureXP = successXP * 0.1; // Failed actions give 10% XP

        // Expected value = (success rate × full XP) + (failure rate × 10% XP)
        return successRate * successXP + (1 - successRate) * failureXP;
    }

    /**
     * Calculate the exact same XP/hour value used by the Level Progress section.
     * Keeping one helper prevents the compact inline number from drifting from
     * the detailed breakdown.
     * @param {string} actionType
     * @param {string} itemHrid
     * @param {Object} profitData
     * @returns {number}
     */
    calculateAlchemyXpPerHour(actionType, itemHrid, profitData) {
        if (!actionType || !itemHrid || !profitData) return 0;

        const xpPerAction = this.calculateAlchemyXPPerAction(actionType, itemHrid, profitData.successRate);
        const actionTime = Number(profitData.actionTime);
        if (!Number.isFinite(xpPerAction) || xpPerAction <= 0 || !Number.isFinite(actionTime) || actionTime <= 0) {
            return 0;
        }

        const actionsPerHourBase = calculateActionsPerHour(actionTime);
        const efficiencyMultiplier = 1 + (Number(profitData.efficiency) || 0);
        return actionsPerHourBase * efficiencyMultiplier * xpPerAction;
    }

    /**
     * Create Action Speed & Time section
     * @param {Object} profitData - Profit data with action time and efficiency
     * @param {HTMLInputElement} inputField - Repeat input field
     * @returns {HTMLElement|null} Action Speed & Time section element
     */
    createActionSpeedTimeSection(profitData, inputField) {
        try {
            const actionTime = profitData.actionTime;
            const actionsPerHourBase = calculateActionsPerHour(actionTime); // Base without efficiency
            const efficiencyMultiplier = 1 + profitData.efficiency; // efficiency is already decimal (0.933 = 93.3%)
            const effectiveActionsPerHour = Math.round(actionsPerHourBase * efficiencyMultiplier);

            const content = document.createElement('div');
            content.style.cssText = `
                color: var(--text-color-secondary, ${config.COLOR_TEXT_SECONDARY});
                font-size: 0.9em;
                line-height: 1.6;
            `;

            const lines = [];

            // Base time and speed
            const baseTime = 20;
            lines.push(
                t('alchemyProfitDisplay.baseTimeLine', {
                    base: formatFixed(baseTime, 2),
                    time: formatFixed(actionTime, 2),
                })
            );

            // Always show actions/hr
            lines.push(
                t('alchemyProfitDisplay.actionsPerHourLine', { value: calculateActionsPerHour(actionTime).toFixed(0) })
            );

            // Speed breakdown (if any bonuses exist)
            if (profitData.actionSpeedBreakdown && profitData.actionSpeedBreakdown.total > 0) {
                const speedBonus = profitData.actionSpeedBreakdown.total;
                lines.push(t('alchemyProfitDisplay.speedBonusLine', { value: formatPercentage(speedBonus, 1) }));

                // Show detailed equipment breakdown if available
                const speedBreakdown = profitData.actionSpeedBreakdown;
                if (speedBreakdown.equipmentDetails && speedBreakdown.equipmentDetails.length > 0) {
                    for (const item of speedBreakdown.equipmentDetails) {
                        const enhText = item.enhancementLevel > 0 ? ` +${item.enhancementLevel}` : '';
                        lines.push(
                            t('alchemyProfitDisplay.speedDetailLine', {
                                name: getItemName(item.itemHrid, item.name),
                                enh: enhText,
                                value: formatPercentage(item.speedBonus, 1),
                            })
                        );
                    }
                } else if (speedBreakdown.equipment > 0) {
                    // Fallback to total if details not available
                    lines.push(
                        t('alchemyProfitDisplay.speedEquipmentFallbackLine', {
                            value: formatPercentage(speedBreakdown.equipment, 1),
                        })
                    );
                }

                // Show tea speed if available
                if (speedBreakdown.teaDetails && speedBreakdown.teaDetails.length > 0) {
                    for (const tea of speedBreakdown.teaDetails) {
                        lines.push(
                            t('alchemyProfitDisplay.speedDetailLine', {
                                name: getItemName(tea.itemHrid, tea.name),
                                enh: '',
                                value: formatPercentage(tea.speedBonus, 1),
                            })
                        );
                    }
                } else if (speedBreakdown.tea > 0) {
                    // Fallback to total if details not available
                    lines.push(
                        t('alchemyProfitDisplay.speedTeaFallbackLine', {
                            value: formatPercentage(speedBreakdown.tea, 1),
                        })
                    );
                }
            }

            // Efficiency breakdown
            lines.push('');
            lines.push(
                `<span style="font-weight: 500; color: var(--text-color-primary, ${config.COLOR_TEXT_PRIMARY});">${t(
                    'alchemyProfitDisplay.efficiencyOutputLine',
                    {
                        efficiency: formatFixed(profitData.efficiency * 100, 2),
                        multiplier: formatFixed(efficiencyMultiplier, 2),
                        actionsPerHour: effectiveActionsPerHour,
                    }
                )}</span>`
            );

            const effBreakdown = profitData.efficiencyBreakdown;
            if (effBreakdown.levelEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effLevelDetailLine', {
                        value: formatFixed(effBreakdown.levelEfficiency, 2),
                    })
                );
            }
            if (effBreakdown.houseEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effHouseDetailLine', {
                        value: formatFixed(effBreakdown.houseEfficiency, 2),
                    })
                );
            }
            if (effBreakdown.equipmentEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effEquipmentDetailLine', {
                        value: formatFixed(effBreakdown.equipmentEfficiency, 2),
                    })
                );
            }
            if (effBreakdown.teaEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effTeaDetailLine', { value: formatFixed(effBreakdown.teaEfficiency, 2) })
                );
            }
            if (effBreakdown.achievementEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effAchievementDetailLine', {
                        value: formatFixed(effBreakdown.achievementEfficiency, 2),
                    })
                );
            }
            if (effBreakdown.communityEfficiency > 0) {
                lines.push(
                    t('alchemyProfitDisplay.effCommunityDetailLine', {
                        value: formatFixed(effBreakdown.communityEfficiency, 2),
                    })
                );
            }

            // Total time (dynamic)
            const totalTimeLine = document.createElement('div');
            totalTimeLine.style.cssText = `
                color: var(--text-color-main, ${config.COLOR_INFO});
                font-weight: 500;
                margin-top: 4px;
            `;

            const updateTotalTime = () => {
                const inputValue = inputField.value;

                if (inputValue === '∞') {
                    totalTimeLine.textContent = t('alchemyProfitDisplay.totalTimeLine', { time: '∞' });
                    return;
                }

                const repeatCount = parseInt(inputValue) || 0;
                if (repeatCount > 0) {
                    const baseActionsNeeded = Math.ceil(repeatCount / efficiencyMultiplier);
                    const totalSeconds = baseActionsNeeded * actionTime;
                    totalTimeLine.textContent = t('alchemyProfitDisplay.totalTimeLine', {
                        time: timeReadable(totalSeconds),
                    });
                } else {
                    totalTimeLine.textContent = t('alchemyProfitDisplay.totalTimeLine', { time: '0s' });
                }
            };

            lines.push('');
            content.innerHTML = lines.join('<br>');
            content.appendChild(totalTimeLine);

            // Initial update
            updateTotalTime();

            // Watch for input changes
            this.unsubscribeRepeatInput?.();
            inputField.addEventListener('input', updateTotalTime);
            inputField.addEventListener('change', updateTotalTime);
            this.unsubscribeRepeatInput = () => {
                inputField.removeEventListener('input', updateTotalTime);
                inputField.removeEventListener('change', updateTotalTime);
            };

            // Create summary for collapsed view (dynamic based on input)
            const getSummary = () => {
                const inputValue = inputField.value;
                if (inputValue === '∞') {
                    return t('alchemyProfitDisplay.speedTimeSummary', {
                        actionsPerHour: effectiveActionsPerHour,
                        time: '∞',
                    });
                }
                const repeatCount = parseInt(inputValue) || 0;
                if (repeatCount > 0) {
                    const baseActionsNeeded = Math.ceil(repeatCount / efficiencyMultiplier);
                    const totalSeconds = baseActionsNeeded * actionTime;
                    return t('alchemyProfitDisplay.speedTimeSummary', {
                        actionsPerHour: effectiveActionsPerHour,
                        time: timeReadable(totalSeconds),
                    });
                }
                return t('alchemyProfitDisplay.speedTimeSummary', {
                    actionsPerHour: effectiveActionsPerHour,
                    time: '0s',
                });
            };

            const summary = getSummary();

            return this.createTrackedCollapsible(
                '⏱',
                t('alchemyProfitDisplay.actionSpeedTimeTitle'),
                summary,
                content,
                false
            );
        } catch (error) {
            console.error('[AlchemyProfitDisplay] Error creating action speed/time section:', error);
            return null;
        }
    }

    /**
     * Create Level Progress section
     * @param {string} actionType - Alchemy action type
     * @param {string} itemHrid - Item HRID being processed
     * @param {Object} profitData - Profit data
     * @param {HTMLInputElement} [repeatInput] - Repeat input to fill when the target level is edited
     * @returns {HTMLElement|null} Level Progress section element
     */
    createLevelProgressSection(actionType, itemHrid, profitData, repeatInput) {
        try {
            const gameData = dataManager.getInitClientData();
            if (!gameData) return null;

            const skills = dataManager.getSkills();
            if (!skills) return null;

            const alchemySkill = skills.find((s) => s.skillHrid === '/skills/alchemy');
            if (!alchemySkill) return null;

            const levelExperienceTable = gameData.levelExperienceTable;
            if (!levelExperienceTable) return null;

            const currentLevel = alchemySkill.level;
            const currentXP = alchemySkill.experience || 0;
            const nextLevel = currentLevel + 1;
            const xpForNextLevel = levelExperienceTable[nextLevel];

            if (!xpForNextLevel) {
                // Max level reached
                return null;
            }

            // Calculate XP per action
            const xpPerAction = this.calculateAlchemyXPPerAction(actionType, itemHrid, profitData.successRate);
            if (xpPerAction === 0) return null;

            // Calculate progress
            const xpForCurrentLevel = levelExperienceTable[currentLevel] || 0;
            const xpGainedThisLevel = currentXP - xpForCurrentLevel;
            const xpNeededThisLevel = xpForNextLevel - xpForCurrentLevel;
            const progressPercent = (xpGainedThisLevel / xpNeededThisLevel) * 100;
            const xpNeeded = xpForNextLevel - currentXP;

            // Calculate actions and time needed
            const actionsNeeded = Math.ceil(xpNeeded / xpPerAction);
            const actionTime = profitData.actionTime;
            const efficiencyMultiplier = 1 + profitData.efficiency; // efficiency is already decimal
            const baseActionsNeeded = Math.ceil(actionsNeeded / efficiencyMultiplier);
            const timeNeeded = baseActionsNeeded * actionTime;

            // Calculate rates
            const xpPerHour = this.calculateAlchemyXpPerHour(actionType, itemHrid, profitData);
            const xpPerDay = xpPerHour * 24;

            const content = document.createElement('div');
            content.style.cssText = `
                color: var(--text-color-secondary, ${config.COLOR_TEXT_SECONDARY});
                font-size: 0.9em;
                line-height: 1.6;
            `;

            const lines = [];

            // Current level and progress
            lines.push(
                t('alchemyProfitDisplay.currentLevelProgress', {
                    level: currentLevel,
                    percent: formatFixed(progressPercent, 2),
                    nextLevel,
                })
            );
            lines.push('');

            // Calculate XP breakdown
            const itemDetails = gameData.itemDetailMap?.[itemHrid];
            const itemLevel = itemDetails?.itemLevel || 0;
            const baseXP = this.getAlchemyBaseXP(actionType, itemLevel);
            const xpData = calculateExperienceMultiplier('/skills/alchemy', '/action_types/alchemy');
            const wisdomMultiplier = xpData.totalMultiplier;

            // Show base → modified XP with multiplier
            const modifiedXPSuccess = baseXP * wisdomMultiplier;
            lines.push(
                t('alchemyProfitDisplay.xpPerActionLine', {
                    base: formatWithSeparator(baseXP.toFixed(2)),
                    modified: formatWithSeparator(modifiedXPSuccess.toFixed(2)),
                    multiplier: formatFixed(wisdomMultiplier, 3),
                })
            );

            // Show success rate impact on XP
            if (profitData.successRate < 1) {
                lines.push(
                    t('alchemyProfitDisplay.expectedXpLine', {
                        xp: formatWithSeparator(xpPerAction.toFixed(2)),
                        rate: formatPercentage(profitData.successRate, 2),
                    })
                );
            }

            // XP breakdown (if any bonuses exist)
            if (xpData.totalWisdom > 0 || xpData.charmExperience > 0) {
                const totalXPBonus = (xpData.totalMultiplier - 1) * 100;
                lines.push(t('alchemyProfitDisplay.totalXpBonusLine', { value: formatFixed(totalXPBonus, 2) }));

                // Equipment skill-specific XP (e.g., alchemy-specific equipment)
                if (xpData.charmBreakdown && xpData.charmBreakdown.length > 0) {
                    for (const item of xpData.charmBreakdown) {
                        const enhText = item.enhancementLevel > 0 ? ` +${item.enhancementLevel}` : '';
                        lines.push(
                            t('alchemyProfitDisplay.xpItemBonusLine', {
                                name: getItemName(item.itemHrid, item.name),
                                enh: enhText,
                                value: formatFixed(item.value, 2),
                            })
                        );
                    }
                }

                // Equipment wisdom (e.g., Necklace Of Wisdom, Philosopher's Necklace)
                if (xpData.wisdomBreakdown && xpData.wisdomBreakdown.length > 0) {
                    for (const item of xpData.wisdomBreakdown) {
                        const enhText = item.enhancementLevel > 0 ? ` +${item.enhancementLevel}` : '';
                        lines.push(
                            t('alchemyProfitDisplay.xpItemBonusLine', {
                                name: getItemName(item.itemHrid, item.name),
                                enh: enhText,
                                value: formatFixed(item.value, 2),
                            })
                        );
                    }
                }

                // House rooms
                if (xpData.breakdown.houseWisdom > 0) {
                    lines.push(
                        t('alchemyProfitDisplay.xpHouseRoomsLine', {
                            value: formatFixed(xpData.breakdown.houseWisdom, 2),
                        })
                    );
                }

                // Community buff
                if (xpData.breakdown.communityWisdom > 0) {
                    lines.push(
                        t('alchemyProfitDisplay.xpCommunityBuffLine', {
                            value: formatFixed(xpData.breakdown.communityWisdom, 2),
                        })
                    );
                }

                // Tea/Coffee
                if (xpData.breakdown.consumableWisdom > 0) {
                    lines.push(
                        t('alchemyProfitDisplay.xpWisdomTeaLine', {
                            value: formatFixed(xpData.breakdown.consumableWisdom, 2),
                        })
                    );
                }

                // Achievement wisdom
                if (xpData.breakdown.achievementWisdom > 0) {
                    lines.push(
                        t('alchemyProfitDisplay.xpAchievementLine', {
                            value: formatFixed(xpData.breakdown.achievementWisdom, 2),
                        })
                    );
                }

                // MooPass wisdom
                if (xpData.breakdown.mooPassWisdom > 0) {
                    lines.push(
                        t('alchemyProfitDisplay.xpMooPassLine', {
                            value: formatFixed(xpData.breakdown.mooPassWisdom, 2),
                        })
                    );
                }
            }

            lines.push('');

            // To next level
            lines.push(
                `<span style="font-weight: 500; color: var(--text-color-primary, ${config.COLOR_TEXT_PRIMARY});">${t(
                    'alchemyProfitDisplay.toLevelHeader',
                    { level: nextLevel }
                )}</span>`
            );
            lines.push(t('alchemyProfitDisplay.actionsCountLine', { count: formatWithSeparator(actionsNeeded) }));
            lines.push(t('alchemyProfitDisplay.timeNeededLine', { time: timeReadable(timeNeeded) }));

            lines.push('');

            // Target level calculator
            const savedTarget = this._alchemyTargetLevel;
            const initialTargetLevel = savedTarget && savedTarget > currentLevel ? savedTarget : nextLevel;
            lines.push(
                `<span style="font-weight: 500; color: var(--text-color-primary, ${config.COLOR_TEXT_PRIMARY});">${t(
                    'alchemyProfitDisplay.targetLevelCalculatorHeader'
                )}</span>`
            );
            lines.push(`<div style="margin-top: 4px;">
                <span>${t('alchemyProfitDisplay.toLevelPrefix')} </span>
                <input
                    type="number"
                    id="mwi-alchemy-target-level-input"
                    value="${initialTargetLevel}"
                    min="${nextLevel}"
                    max="200"
                    style="
                        width: 50px;
                        padding: 2px 4px;
                        background: var(--background-secondary, #2a2a2a);
                        color: var(--text-color-primary, ${config.COLOR_TEXT_PRIMARY});
                        border: 1px solid var(--border-color, ${config.COLOR_BORDER});
                        border-radius: 3px;
                        font-size: 0.9em;
                    "
                >
                <span>:</span>
            </div>`);
            lines.push(`<div id="mwi-alchemy-target-level-result" style="margin-top: 4px; margin-left: 8px;">
                ${t('alchemyProfitDisplay.actionsTimeResult', {
                    actions: formatWithSeparator(actionsNeeded),
                    time: timeReadable(timeNeeded),
                })}
            </div>`);

            lines.push('');
            lines.push(
                t('alchemyProfitDisplay.xpPerHourPerDayLine', {
                    perHour: formatWithSeparator(Math.round(xpPerHour)),
                    perDay: formatWithSeparator(Math.round(xpPerDay)),
                })
            );

            content.innerHTML = lines.join('<br>');

            // Set up event listener for target level calculator
            const targetLevelInput = content.querySelector('#mwi-alchemy-target-level-input');
            const targetLevelResult = content.querySelector('#mwi-alchemy-target-level-result');
            const baseEfficiency = profitData.efficiency * 100; // efficiency is decimal, convert to %

            const updateTargetLevel = (fillRepeat = false) => {
                const targetLevelValue = parseInt(targetLevelInput.value);
                this._alchemyTargetLevel = targetLevelValue;
                if (targetLevelValue > currentLevel && targetLevelValue <= 200) {
                    const result = calculateMultiLevelProgress(
                        currentLevel,
                        currentXP,
                        targetLevelValue,
                        baseEfficiency,
                        actionTime,
                        xpPerAction,
                        levelExperienceTable
                    );
                    targetLevelResult.innerHTML = t('alchemyProfitDisplay.actionsTimeResult', {
                        actions: formatWithSeparator(result.actionsNeeded),
                        time: timeReadable(result.timeNeeded),
                    });
                    targetLevelResult.style.color = `var(--text-color-primary, ${config.COLOR_TEXT_PRIMARY})`;

                    // Only on user edits: a rebuild restoring a saved target must not overwrite a typed repeat count.
                    if (fillRepeat && repeatInput) {
                        setReactInputValue(repeatInput, result.actionsNeeded, { focus: true });
                    }
                } else {
                    targetLevelResult.textContent = t('alchemyProfitDisplay.invalidLevelMessage');
                    targetLevelResult.style.color = 'var(--color-error, #ff4444)';
                }
            };

            targetLevelInput.addEventListener('input', () => updateTargetLevel(true));
            targetLevelInput.addEventListener('change', () => updateTargetLevel(true));

            if (initialTargetLevel !== nextLevel) {
                updateTargetLevel();
            }

            // Create summary for collapsed view
            const summary = t('alchemyProfitDisplay.timeToLevelSummary', {
                time: timeReadable(timeNeeded),
                level: nextLevel,
            });

            return compactActionPanelSection(
                this.createTrackedCollapsible(
                    '📈',
                    t('alchemyProfitDisplay.levelProgressTitle'),
                    summary,
                    content,
                    false
                )
            );
        } catch (error) {
            console.error('[AlchemyProfitDisplay] Error creating level progress section:', error);
            return null;
        }
    }

    /**
     * Remove all owned display sections (Profitability, Action Speed & Time, Level Progress)
     * and the inline XP/hr rate. Removes each by its own id/data attribute rather than only via
     * `this.displayElement`, since that anchor may point at any one of the three sections
     * depending on which rendered (Profitability alone is legitimately absent).
     */
    removeDisplay() {
        this.unsubscribeRepeatInput?.();
        this.unsubscribeRepeatInput = null;
        removeInlineXpRate(document, 'alchemy');
        this.inlineXpPerHour = 0;

        // Remove Profitability section
        const profitSection = document.getElementById('mwi-alchemy-profit');
        if (profitSection && profitSection.parentNode) {
            profitSection.remove();
        }
        this.displayElement = null;

        // Remove Action Speed & Time section
        const speedTimeSection = document.getElementById('mwi-alchemy-speed-time');
        if (speedTimeSection && speedTimeSection.parentNode) {
            speedTimeSection.remove();
        }

        // Remove Level Progress section
        const levelProgressSection = document.getElementById('mwi-alchemy-level-progress');
        if (levelProgressSection && levelProgressSection.parentNode) {
            levelProgressSection.remove();
        }

        document.getElementById('mwi-alchemy-display-anchor')?.remove();

        // Don't clear lastFingerprint here - we need to track state across recreations
    }

    /**
     * Disable the display
     */
    disable() {
        if (this.catalystWhatIfUnsubscribe) {
            this.catalystWhatIfUnsubscribe();
            this.catalystWhatIfUnsubscribe = null;
        }

        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }

        if (this.equipmentChangeTimeout) {
            clearTimeout(this.equipmentChangeTimeout);
            this.equipmentChangeTimeout = null;
        }

        if (this.equipmentChangeHandler) {
            dataManager.off('items_updated', this.equipmentChangeHandler);
            this.equipmentChangeHandler = null;
        }

        if (this.consumablesChangeTimeout) {
            clearTimeout(this.consumablesChangeTimeout);
            this.consumablesChangeTimeout = null;
        }

        if (this.consumablesChangeHandler) {
            dataManager.off('consumables_updated', this.consumablesChangeHandler);
            this.consumablesChangeHandler = null;
        }

        if (this.buffsChangeHandler) {
            dataManager.off('buffs_updated', this.buffsChangeHandler);
            this.buffsChangeHandler = null;
        }

        this.disconnectPanel();
        this.unregisterReady?.();
        this.unregisterReady = null;

        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        this.removeDisplay();
        this.lastFingerprint = null; // Clear fingerprint on disable
        this.isActive = false;
        this.isInitialized = false;
    }
}

const alchemyProfitDisplay = new AlchemyProfitDisplay();

export default alchemyProfitDisplay;
