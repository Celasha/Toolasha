/**
 * Tea Recommendation UI
 * Adds XP and Gold buttons to skill pages that show optimal tea combinations
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import actionFilter from './action-filter.js';
import alchemyProfit from '../alchemy/alchemy-profit.js';
import {
    findOptimalTeas,
    getTeaBuffDescription,
    getRelevantTeas,
    normalizeSkillDisplayName,
} from '../../utils/tea-optimizer.js';
import { formatKMB, formatFixed } from '../../utils/formatters.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { getItemName, getActionName, translateGameName } from '../../utils/game-i18n.js';

/**
 * Check if a tab text corresponds to a real action category (i.e., a location tab).
 * Matches against actionCategoryDetailMap by both the English data name and the
 * game-localized name, so it works regardless of client language. Special tabs
 * (Enhance, Current Action, alchemy action tabs) won't match any category.
 * @param {string} text - Tab text from the game DOM
 * @returns {boolean}
 */
function isLocationCategoryName(text) {
    const gameData = dataManager.getInitClientData?.();
    const categoryMap = gameData?.actionCategoryDetailMap;
    if (!categoryMap) return true; // No data loaded yet — don't filter (preserve old behavior)
    for (const [categoryHrid, categoryDetail] of Object.entries(categoryMap)) {
        if (categoryDetail.name === text) return true;
        if (translateGameName('actionCategoryNames', categoryHrid, categoryDetail.name) === text) return true;
    }
    return false;
}

/**
 * Get the currently selected location tab name
 * @returns {string|null} Location name or null if no location tabs exist
 */
function getCurrentLocationTab() {
    // Only search within the current skill panel to avoid picking up tabs from other panels (e.g., Market)
    const skillPanel = document.querySelector('[class*="GatheringProductionSkillPanel_"]');
    if (!skillPanel) return null;

    // Look for location tabs within the skill panel only
    const tabButtons = skillPanel.querySelectorAll('button[role="tab"]');

    for (const button of tabButtons) {
        // Check if this tab is selected
        if (button.getAttribute('aria-selected') === 'true') {
            const text = button.textContent?.trim();
            // Only return tabs that match a gathering location category. Special tabs
            // (Enhance, Current Action, alchemy action tabs) won't match any category → null.
            if (text && isLocationCategoryName(text)) {
                return text;
            }
        }
    }

    return null;
}

/**
 * Build alchemy context for tea optimization when on the alchemy page.
 * Detects action type from DOM tabs or active action, extracts current item.
 * @returns {Promise<Object|null>} { actionType, itemHrid, enhancementLevel, itemName } or null
 */
async function getAlchemyContext() {
    // Determine action type from DOM tab first (reflects what the user is viewing)
    let actionType = null;

    const tabContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
    const selectedTab = tabContainer?.querySelector('[role="tab"][aria-selected="true"]');
    const tabText = selectedTab?.textContent?.trim() || '';

    if (tabText.includes(getActionName('/actions/alchemy/coinify', 'Coinify'))) actionType = 'coinify';
    else if (tabText.includes(getActionName('/actions/alchemy/transmute', 'Transmute'))) actionType = 'transmute';
    else if (tabText.includes(getActionName('/actions/alchemy/decompose', 'Decompose'))) actionType = 'decompose';

    if (!actionType) {
        // Fall back to active action in queue
        const actionHrid = alchemyProfit.getCurrentActionHrid();

        if (actionHrid) {
            if (actionHrid === '/actions/alchemy/coinify') actionType = 'coinify';
            else if (actionHrid === '/actions/alchemy/transmute') actionType = 'transmute';
            else if (actionHrid === '/actions/alchemy/decompose') actionType = 'decompose';
        }
    }

    if (!actionType) return null;

    // Extract current item from requirements
    const requirements = await alchemyProfit.extractRequirements();
    if (!requirements || requirements.length === 0) return null;

    const itemHrid = requirements[0].itemHrid;
    if (!itemHrid) return null;

    const enhancementLevel = requirements[0].enhancementLevel || 0;
    const itemDetails = dataManager.getItemDetails(itemHrid);
    const itemName = getItemName(itemHrid, itemDetails?.name || itemHrid.split('/').pop().replace(/_/g, ' '));

    return { actionType, itemHrid, enhancementLevel, itemName };
}

// Reuse the already-translated alchemy action type labels from the Skilling Optimizer namespace
// rather than displaying the raw internal actionType keyword (e.g. "coinify").
const ALCHEMY_TYPE_LABEL_KEYS = {
    coinify: 'skillingOptimizer.alchemyTypeCoinify',
    decompose: 'skillingOptimizer.alchemyTypeDecompose',
    transmute: 'skillingOptimizer.alchemyTypeTransmute',
};

/**
 * Get a translated display label for an alchemy action type.
 * @param {string} actionType - 'coinify', 'decompose', or 'transmute'
 * @returns {string} Translated label, or the raw actionType if unrecognized
 */
function getAlchemyTypeLabel(actionType) {
    const key = ALCHEMY_TYPE_LABEL_KEYS[actionType];
    return key ? t(key) : actionType;
}

/**
 * Build the "<actionType>: <itemName>" label used to describe an alchemy context.
 * @param {Object} alchemyContext - { actionType, itemName }
 * @returns {string} Translated composite label
 */
function getAlchemyTargetLabel(alchemyContext) {
    return t('teaRecommendation.alchemyTargetLabel', {
        actionType: getAlchemyTypeLabel(alchemyContext.actionType),
        itemName: alchemyContext.itemName,
    });
}

class TeaRecommendation {
    constructor() {
        this.initialized = false;
        this.unregisterHandlers = [];
        this.timerRegistry = createTimerRegistry();
        this.currentPopup = null;
        this.buttonContainer = null;
        this.closeHandlerCleanup = null;
        this.dragCleanup = null;
        this.pinnedTeas = new Set();
        this.bannedTeas = new Set();
    }

    /**
     * Initialize tea recommendation feature
     */
    async initialize() {
        if (this.initialized) return;

        this.initialized = true;

        // Wait for action filter to initialize (it tracks the title element)
        await actionFilter.initialize();

        // Observe for skill panel labels (includes "Consumables" label)
        const unregisterLabelObserver = domObserver.onClass(
            'TeaRecommendation-Label',
            'GatheringProductionSkillPanel_label',
            (labelElement) => {
                this.checkAndInjectButtons(labelElement);
            }
        );

        // Observe for alchemy panel labels (different class from other skills)
        const unregisterAlchemyLabelObserver = domObserver.onClass(
            'TeaRecommendation-AlchemyLabel',
            'AlchemyPanel_label',
            (labelElement) => {
                this.checkAndInjectButtons(labelElement);
            }
        );

        this.unregisterHandlers.push(unregisterLabelObserver);
        this.unregisterHandlers.push(unregisterAlchemyLabelObserver);

        // Check if consumables label already exists (both skill panel and alchemy panel variants)
        const existingLabels = document.querySelectorAll(
            '[class*="GatheringProductionSkillPanel_label"], [class*="AlchemyPanel_label"]'
        );
        existingLabels.forEach((label) => {
            this.checkAndInjectButtons(label);
        });
    }

    /**
     * Check if label is "Consumables" and inject buttons
     * @param {HTMLElement} labelElement - The label element
     */
    checkAndInjectButtons(labelElement) {
        // Only inject on "Consumables" label (game-localized: zh "消耗品"). This label is
        // rendered under two different real i18n keys depending on which panel it's in.
        const text = labelElement.textContent.trim();
        const gatheringLabel = translateGameName('gatheringProductionSkillPanel', 'consumables', 'Consumables');
        const alchemyLabel = translateGameName('alchemyPanel', 'consumables', 'Consumables');
        if (text !== 'Consumables' && text !== gatheringLabel && text !== alchemyLabel) {
            return;
        }

        // Check if buttons already exist
        if (labelElement.querySelector('.mwi-tea-recommendation-buttons')) {
            return;
        }

        // Create button container
        const buttonContainer = document.createElement('div');
        buttonContainer.className = 'mwi-tea-recommendation-buttons';
        buttonContainer.style.cssText = `
            display: inline-flex;
            gap: 6px;
            margin-left: 12px;
            vertical-align: middle;
        `;

        // Create XP button
        const xpButton = this.createButton(t('teaRecommendation.xpButtonLabel'), 'xp', config.COLOR_INFO);
        // Create Gold button
        const goldButton = this.createButton(t('teaRecommendation.goldButtonLabel'), 'gold', config.COLOR_PROFIT);
        // Create Both button
        const bothButton = this.createButton(t('teaRecommendation.bothButtonLabel'), 'both', config.COLOR_ACCENT);

        buttonContainer.appendChild(xpButton);
        buttonContainer.appendChild(goldButton);
        buttonContainer.appendChild(bothButton);

        // Make label a flex container and append buttons
        labelElement.style.display = 'inline-flex';
        labelElement.style.alignItems = 'center';
        labelElement.style.gap = '8px';
        labelElement.appendChild(buttonContainer);

        this.buttonContainer = buttonContainer;
    }

    /**
     * Create an optimization button
     * @param {string} label - Button label
     * @param {string} goal - 'xp' or 'gold'
     * @param {string} color - Button color
     * @returns {HTMLElement} Button element
     */
    createButton(label, goal, color) {
        const button = document.createElement('button');
        button.className = `mwi-tea-recommend-${goal}`;
        button.textContent = label;
        button.style.cssText = `
            background: transparent;
            color: ${color};
            border: 1px solid ${color};
            border-radius: 4px;
            padding: 2px 8px;
            font-size: 11px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s;
        `;

        button.addEventListener('mouseenter', () => {
            button.style.background = color;
            button.style.color = '#000';
        });

        button.addEventListener('mouseleave', () => {
            button.style.background = 'transparent';
            button.style.color = color;
        });

        button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.showRecommendation(goal, button);
        });

        return button;
    }

    /**
     * Show tea recommendation popup
     * @param {string} goal - 'xp', 'gold', or 'both'
     * @param {HTMLElement} anchorButton - Button that was clicked
     */
    async showRecommendation(goal, anchorButton) {
        // Close existing popup
        this.closePopup();

        // Detect if we're on the alchemy page by checking if the button is inside an alchemy panel
        const isAlchemy = !!anchorButton.closest('[class*="AlchemyPanel_"]');

        // Get current skill name — action filter doesn't track alchemy, so override when needed.
        // Reuses labSim's translated "Alchemy" skill-name label rather than a new key.
        // The optimizer works on lowercase English skill keys, so normalize the (possibly
        // game-localized, e.g. zh "伐木") display name; keep the raw name for display.
        const skillName = isAlchemy ? t('labSim.skillAlchemy') : actionFilter.getCurrentSkillName();
        const skillKey = normalizeSkillDisplayName(skillName);
        if (!skillKey) {
            this.showError(anchorButton, t('teaRecommendation.errorSkillNotDetected'));
            return;
        }

        // Get current location tab (if any)
        const locationTab = getCurrentLocationTab();

        // Build alchemy context if on alchemy page
        let alchemyContext = null;
        if (isAlchemy) {
            alchemyContext = await getAlchemyContext();
            if (!alchemyContext) {
                this.showError(anchorButton, t('teaRecommendation.errorNoAlchemyItemSelected'));
                return;
            }
        }

        // Handle 'both' mode - show dual results
        if (goal === 'both') {
            this.showBothRecommendation(anchorButton, skillName, locationTab, alchemyContext, skillKey);
            return;
        }

        // Calculate optimal teas (pass location name to filter by category)
        const result = findOptimalTeas(skillKey, goal, locationTab, null, null, alchemyContext);

        if (result.error) {
            this.showError(anchorButton, result.error);
            return;
        }

        // Create popup container
        const popup = document.createElement('div');
        popup.className = 'mwi-tea-recommendation-popup';
        popup.style.cssText = `
            position: absolute;
            z-index: 10000;
            background: #1a1a1a;
            border: 1px solid ${config.COLOR_BORDER};
            border-radius: 8px;
            padding: 16px;
            min-width: 280px;
            max-width: 350px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
            cursor: default;
        `;

        this.buildPopupContent(popup, result, goal, skillName, locationTab, null, alchemyContext, skillKey);

        // Position popup relative to button
        document.body.appendChild(popup);
        const buttonRect = anchorButton.getBoundingClientRect();
        const popupRect = popup.getBoundingClientRect();

        let top = buttonRect.bottom + 8;
        let left = buttonRect.left;

        if (left + popupRect.width > window.innerWidth - 16) {
            left = window.innerWidth - popupRect.width - 16;
        }
        if (top + popupRect.height > window.innerHeight - 16) {
            top = buttonRect.top - popupRect.height - 8;
        }

        popup.style.top = `${top}px`;
        popup.style.left = `${left}px`;

        this.currentPopup = popup;

        // Close on click outside
        const closeHandler = (e) => {
            if (!popup.contains(e.target) && e.target !== anchorButton && e.target.isConnected) {
                this.closePopup();
                document.removeEventListener('click', closeHandler);
            }
        };
        // Delay to prevent immediate close
        setTimeout(() => {
            document.addEventListener('click', closeHandler);
            this.closeHandlerCleanup = () => document.removeEventListener('click', closeHandler);
        }, 100);
    }

    /**
     * Build (or rebuild) popup inner content in place
     * Called on initial open and again when drilling into a specific action or returning to all-actions view.
     * @param {HTMLElement} popup - Popup container (preserved across re-renders)
     * @param {Object} result - findOptimalTeas result
     * @param {string} goal - 'xp' or 'gold'
     * @param {string} skillName - Current skill name
     * @param {string|null} locationTab - Current location tab
     * @param {string|null} drilldownAction - Action name when showing single-action view, null for all-actions
     * @param {Object|null} alchemyContext - Alchemy context for alchemy skills
     * @param {string|null} skillKey - Normalized lowercase English skill key for optimizer calls
     */
    buildPopupContent(
        popup,
        result,
        goal,
        skillName,
        locationTab,
        drilldownAction,
        alchemyContext = null,
        skillKey = null
    ) {
        popup.innerHTML = '';
        // `skillName` is the game-localized display name (kept for UI labels); optimizer calls
        // must use the normalized lowercase English key.
        const key = skillKey || skillName.toLowerCase();

        const goalLabel = goal === 'xp' ? t('teaRecommendation.xpButtonLabel') : t('teaRecommendation.goldButtonLabel');

        // Header (draggable)
        const header = document.createElement('div');
        header.style.cssText = `
            font-size: 14px;
            font-weight: 600;
            color: #fff;
            margin-bottom: 12px;
            padding-bottom: 8px;
            border-bottom: 1px solid ${config.COLOR_BORDER};
            cursor: grab;
            user-select: none;
        `;
        header.title = t('teaRecommendation.dragToMoveTooltip');
        if (drilldownAction) {
            header.textContent = t('teaRecommendation.headerTitle', {
                goalLabel,
                target: drilldownAction,
                dcPercent: 0,
            });
        } else if (alchemyContext) {
            const dcPercent = result.drinkConcentration ? formatFixed(result.drinkConcentration * 100, 2) : 0;
            header.textContent = t('teaRecommendation.headerTitle', {
                goalLabel,
                target: getAlchemyTargetLabel(alchemyContext),
                dcPercent,
            });
        } else {
            const displayName = locationTab || skillName;
            const dcPercent = result.drinkConcentration ? formatFixed(result.drinkConcentration * 100, 2) : 0;
            header.textContent = t('teaRecommendation.headerTitle', { goalLabel, target: displayName, dcPercent });
        }
        popup.appendChild(header);
        this.dragCleanup = this.makeDraggable(popup, header);

        // Optimal teas list (or "no valid combinations" warning when constraints eliminate all combos)
        if (!result.optimal) {
            const noResult = document.createElement('div');
            noResult.style.cssText = `
                color: ${config.COLOR_WARNING};
                font-size: 12px;
                margin-bottom: 12px;
                padding: 8px;
                background: rgba(0, 0, 0, 0.3);
                border-radius: 4px;
            `;
            noResult.textContent = t('teaRecommendation.noValidCombinationsMessage');
            popup.appendChild(noResult);
        } else {
            const teaList = document.createElement('div');
            teaList.style.cssText = 'margin-bottom: 12px;';

            for (const tea of result.optimal.teas) {
                const teaRow = document.createElement('div');
                teaRow.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 6px 0;
            `;

                const teaName = document.createElement('span');
                teaName.style.cssText = `
                color: #fff;
                font-weight: 500;
            `;
                teaName.textContent = getItemName(tea.hrid, tea.name);

                const teaBuffs = document.createElement('span');
                teaBuffs.style.cssText = `
                color: rgba(255, 255, 255, 0.6);
                font-size: 11px;
            `;
                // Pass drink concentration to get scaled values with DC bonus shown
                const buffText = getTeaBuffDescription(tea.hrid, result.drinkConcentration || 0);
                // Style the DC bonus portion in dimmer color
                teaBuffs.innerHTML = buffText.replace(
                    /\(([^)]+)\)/g,
                    '<span style="color: rgba(255, 255, 255, 0.4);">($1)</span>'
                );

                teaRow.appendChild(teaName);
                teaRow.appendChild(teaBuffs);
                teaList.appendChild(teaRow);
            }
            popup.appendChild(teaList);
        } // end if result.optimal

        // Stats
        const stats = document.createElement('div');
        stats.style.cssText = `
            font-size: 12px;
            color: rgba(255, 255, 255, 0.7);
            padding-top: 8px;
            border-top: 1px solid ${config.COLOR_BORDER};
        `;

        const avgValue = result.optimal ? formatKMB(result.optimal.avgScore) : '0';
        const avgValueOutlierIcon = result.optimal ? buildOutlierPriceWarningIcon(result.optimal.hasOutlierPrice) : '';
        const profitableCount = result.profitableActionsCount || result.actionsEvaluated;
        const excludedCount = result.excludedActions?.length || 0;

        stats.innerHTML = `
            <div style="margin-bottom: 4px;">
                <span style="color: ${goal === 'xp' ? config.COLOR_INFO : config.COLOR_PROFIT};">
                    ${t('teaRecommendation.avgRateLine', { goalLabel, value: avgValue })}${avgValueOutlierIcon}
                </span>
            </div>
            <div style="font-size: 11px;">
                ${t('teaRecommendation.levelBullet', { level: result.playerLevel })}
            </div>
        `;

        if (drilldownAction) {
            // Back link to all-actions view
            const backLink = document.createElement('span');
            backLink.style.cssText = `
                cursor: pointer;
                text-decoration: underline;
                color: rgba(255, 255, 255, 0.5);
            `;
            backLink.textContent = t('teaRecommendation.backToAllActionsLabel', { skillName });
            backLink.addEventListener('click', () => {
                const allResult = findOptimalTeas(key, goal, locationTab, null, null, alchemyContext);
                if (!allResult.error && allResult.optimal) {
                    this.buildPopupContent(popup, allResult, goal, skillName, locationTab, null, alchemyContext, key);
                }
            });
            stats.querySelector('div:last-child').appendChild(backLink);
        } else {
            // Expandable actions section
            let actionsText;
            if (alchemyContext) {
                // Single alchemy item — no "profitable of N" count needed
                actionsText = getAlchemyTargetLabel(alchemyContext);
            } else if (goal === 'gold') {
                actionsText = t('teaRecommendation.goldActionsSummary', {
                    profitableCount,
                    totalCount: result.actionsEvaluated,
                    excludedCount,
                });
            } else {
                actionsText = t('teaRecommendation.xpActionsSummary', {
                    totalCount: result.actionsEvaluated,
                    excludedCount,
                });
            }

            const actionsToggle = document.createElement('span');
            actionsToggle.style.cssText = `
                cursor: pointer;
                text-decoration: underline;
                color: rgba(255, 255, 255, 0.5);
            `;
            actionsToggle.textContent = actionsText;
            actionsToggle.title = t('teaRecommendation.clickToExpandTooltip');

            const actionsDetail = document.createElement('div');
            actionsDetail.style.cssText = `
                display: none;
                margin-top: 8px;
                padding: 8px;
                background: rgba(0, 0, 0, 0.3);
                border-radius: 4px;
                max-height: 150px;
                overflow-y: auto;
            `;

            // Sort actions by score descending; rows are clickable to drill down
            const sortedActions = [...(result.optimal?.actionScores || [])].sort((a, b) => b.score - a.score);
            for (const actionData of sortedActions) {
                const actionRow = document.createElement('div');
                actionRow.style.cssText = `
                    display: flex;
                    justify-content: space-between;
                    font-size: 11px;
                    padding: 2px 4px;
                    border-radius: 3px;
                    cursor: pointer;
                `;
                const actionName = document.createElement('span');
                actionName.textContent = actionData.action;
                actionName.style.color = 'rgba(255, 255, 255, 0.7)';

                const actionScore = document.createElement('span');
                actionScore.textContent = formatKMB(actionData.score);
                actionScore.style.color = actionData.score >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS;

                actionRow.appendChild(actionName);
                actionRow.appendChild(actionScore);
                actionsDetail.appendChild(actionRow);

                actionRow.addEventListener('mouseenter', () => {
                    actionRow.style.background = 'rgba(255, 255, 255, 0.05)';
                });
                actionRow.addEventListener('mouseleave', () => {
                    actionRow.style.background = '';
                });
                actionRow.addEventListener('click', () => {
                    const drillResult = findOptimalTeas(
                        key,
                        goal,
                        locationTab,
                        actionData.action,
                        null,
                        alchemyContext
                    );
                    if (!drillResult.error && drillResult.optimal) {
                        this.buildPopupContent(
                            popup,
                            drillResult,
                            goal,
                            skillName,
                            locationTab,
                            actionData.action,
                            alchemyContext,
                            key
                        );
                    }
                });
            }

            // Add excluded actions (greyed out with strikethrough)
            const excludedActions = result.excludedActions || [];
            if (excludedActions.length > 0) {
                if (sortedActions.length > 0) {
                    const separator = document.createElement('div');
                    separator.style.cssText = `
                        border-top: 1px solid rgba(255, 255, 255, 0.2);
                        margin: 6px 0;
                        font-size: 10px;
                        color: rgba(255, 255, 255, 0.4);
                        padding-top: 4px;
                    `;
                    separator.textContent = t('teaRecommendation.excludedActionsHeader', {
                        count: excludedActions.length,
                    });
                    actionsDetail.appendChild(separator);
                }

                for (const excluded of excludedActions) {
                    const actionRow = document.createElement('div');
                    actionRow.style.cssText = `
                        display: flex;
                        justify-content: space-between;
                        font-size: 11px;
                        padding: 2px 0;
                    `;
                    const actionName = document.createElement('span');
                    actionName.textContent = excluded.action;
                    actionName.style.cssText = `
                        color: rgba(255, 255, 255, 0.35);
                        text-decoration: line-through;
                    `;

                    const levelReq = document.createElement('span');
                    levelReq.textContent = t('teaRecommendation.levelRequirementLabel', {
                        level: excluded.requiredLevel,
                    });
                    levelReq.style.cssText = `
                        color: rgba(255, 255, 255, 0.35);
                        font-style: italic;
                    `;

                    actionRow.appendChild(actionName);
                    actionRow.appendChild(levelReq);
                    actionsDetail.appendChild(actionRow);
                }
            }

            actionsToggle.addEventListener('click', () => {
                const isHidden = actionsDetail.style.display === 'none';
                actionsDetail.style.display = isHidden ? 'block' : 'none';
                let expandedText;
                if (alchemyContext) {
                    expandedText = t('teaRecommendation.expandedAlchemyLabel', {
                        target: getAlchemyTargetLabel(alchemyContext),
                    });
                } else if (goal === 'gold') {
                    expandedText = t('teaRecommendation.expandedGoldLabel', { profitableCount, excludedCount });
                } else {
                    expandedText = t('teaRecommendation.expandedXpLabel', {
                        totalCount: result.actionsEvaluated,
                        excludedCount,
                    });
                }
                actionsToggle.textContent = isHidden ? expandedText : actionsText;
            });

            stats.querySelector('div:last-child').appendChild(actionsToggle);
            stats.appendChild(actionsDetail);
        }

        // Expandable tea cost breakdown
        const costData = result.teaCostPerHour;
        if (costData?.total > 0) {
            const costSection = document.createElement('div');
            costSection.style.cssText = 'margin-top: 6px; font-size: 11px;';

            const costToggle = document.createElement('span');
            costToggle.style.cssText = `
                cursor: pointer;
                text-decoration: underline;
                color: ${config.COLOR_GOLD};
            `;
            costToggle.textContent = t('teaRecommendation.teaCostLine', {
                cost: formatKMB(costData.total),
                arrow: '▶',
            });
            costToggle.title = t('teaRecommendation.clickToExpandTooltip');

            const costDetail = document.createElement('div');
            costDetail.style.cssText = `
                display: none;
                margin-top: 6px;
                padding: 8px;
                background: rgba(0, 0, 0, 0.3);
                border-radius: 4px;
            `;

            // Header row
            const headerRow = document.createElement('div');
            headerRow.style.cssText = `
                display: grid;
                grid-template-columns: 1fr auto auto auto;
                gap: 8px;
                font-size: 10px;
                color: rgba(255, 255, 255, 0.4);
                padding-bottom: 4px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.15);
                margin-bottom: 4px;
            `;
            [
                { text: t('teaRecommendation.costColTea'), align: 'left' },
                { text: t('teaRecommendation.costColUnitsPerHour'), align: 'right' },
                { text: t('teaRecommendation.costColUnitCost'), align: 'right' },
                { text: t('teaRecommendation.costColCostPerHour'), align: 'right' },
            ].forEach(({ text, align }) => {
                const cell = document.createElement('span');
                cell.textContent = text;
                cell.style.textAlign = align;
                headerRow.appendChild(cell);
            });
            costDetail.appendChild(headerRow);

            // Per-tea rows
            for (const tea of costData.breakdown) {
                const row = document.createElement('div');
                row.style.cssText = `
                    display: grid;
                    grid-template-columns: 1fr auto auto auto;
                    gap: 8px;
                    font-size: 11px;
                    padding: 2px 0;
                    color: rgba(255, 255, 255, 0.7);
                `;
                const cells = [
                    { text: getItemName(tea.hrid, tea.name), align: 'left' },
                    { text: formatFixed(tea.unitsPerHour, 1), align: 'right' },
                    { text: formatKMB(tea.unitPrice), align: 'right' },
                    { text: formatKMB(tea.costPerHour), align: 'right', color: config.COLOR_GOLD },
                ];
                for (const { text, align, color } of cells) {
                    const cell = document.createElement('span');
                    cell.textContent = text;
                    cell.style.textAlign = align;
                    if (color) cell.style.color = color;
                    row.appendChild(cell);
                }
                costDetail.appendChild(row);
            }

            // Total row
            const totalRow = document.createElement('div');
            totalRow.style.cssText = `
                display: grid;
                grid-template-columns: 1fr auto auto auto;
                gap: 8px;
                font-size: 11px;
                padding-top: 4px;
                margin-top: 4px;
                border-top: 1px solid rgba(255, 255, 255, 0.15);
                color: rgba(255, 255, 255, 0.5);
            `;
            [t('guildCreditValue.totalRowLabel'), '', '', formatKMB(costData.total)].forEach((text, i) => {
                const cell = document.createElement('span');
                cell.textContent = text;
                cell.style.textAlign = i === 0 ? 'left' : 'right';
                if (i === 3) cell.style.color = config.COLOR_GOLD;
                totalRow.appendChild(cell);
            });
            costDetail.appendChild(totalRow);

            costToggle.addEventListener('click', () => {
                const isHidden = costDetail.style.display === 'none';
                costDetail.style.display = isHidden ? 'block' : 'none';
                costToggle.textContent = t('teaRecommendation.teaCostLine', {
                    cost: formatKMB(costData.total),
                    arrow: isHidden ? '▼' : '▶',
                });
            });

            costSection.appendChild(costToggle);
            costSection.appendChild(costDetail);
            stats.appendChild(costSection);
        }

        popup.appendChild(stats);

        // Alternative combos section
        if (result.allResults && result.allResults.length > 1) {
            const altSection = document.createElement('div');
            altSection.style.cssText = `
                margin-top: 12px;
                padding-top: 8px;
                border-top: 1px solid ${config.COLOR_BORDER};
            `;

            const altHeader = document.createElement('div');
            altHeader.style.cssText = `
                font-size: 11px;
                color: rgba(255, 255, 255, 0.5);
                margin-bottom: 6px;
            `;
            altHeader.textContent = t('teaRecommendation.alternativesHeader');
            altSection.appendChild(altHeader);

            // Show top 3 alternatives (skip the optimal)
            for (let i = 1; i < Math.min(4, result.allResults.length); i++) {
                const alt = result.allResults[i];
                const altRow = document.createElement('div');
                altRow.style.cssText = `
                    font-size: 11px;
                    color: rgba(255, 255, 255, 0.6);
                    padding: 2px 0;
                `;
                const costSuffix =
                    alt.teaCostPerHour?.total > 0
                        ? t('teaRecommendation.alternativeCostSuffix', { cost: formatKMB(alt.teaCostPerHour.total) })
                        : '';
                altRow.textContent = t('teaRecommendation.alternativeComboLine', {
                    teas: alt.teas.join(', '),
                    rate: formatKMB(alt.avgScore),
                    costSuffix,
                });
                if (alt.hasOutlierPrice) {
                    altRow.innerHTML += buildOutlierPriceWarningIcon(true);
                }
                altSection.appendChild(altRow);
            }

            popup.appendChild(altSection);
        }

        // Tea Constraints panel
        const constraintSection = document.createElement('div');
        constraintSection.style.cssText = `
            margin-top: 12px;
            padding-top: 8px;
            border-top: 1px solid ${config.COLOR_BORDER};
        `;

        const constraintHeader = document.createElement('div');
        constraintHeader.style.cssText = `font-size: 11px; color: rgba(255,255,255,0.5); margin-bottom: 6px;`;
        constraintHeader.textContent = t('teaRecommendation.teaConstraintsHeader');
        constraintSection.appendChild(constraintHeader);

        const relevantTeas = getRelevantTeas(key, goal);
        const allConstraintTeas = [...relevantTeas.skillTeas, ...relevantTeas.generalTeas];
        const gameData = dataManager.getInitClientData();

        for (const hrid of allConstraintTeas) {
            const isPinned = this.pinnedTeas.has(hrid);
            const isBanned = this.bannedTeas.has(hrid);
            const teaDisplayName = getItemName(hrid, gameData?.itemDetailMap?.[hrid]?.name || hrid);

            const row = document.createElement('div');
            row.style.cssText = `
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 2px 0;
                font-size: 11px;
            `;

            const teaLabel = document.createElement('span');
            teaLabel.textContent = teaDisplayName;
            teaLabel.style.color = isPinned
                ? config.COLOR_GOLD
                : isBanned
                  ? 'rgba(255,255,255,0.25)'
                  : 'rgba(255,255,255,0.7)';
            if (isBanned) teaLabel.style.textDecoration = 'line-through';

            const btnContainer = document.createElement('div');
            btnContainer.style.cssText = 'display:flex; gap:4px;';

            // Pin button ⊕
            const pinBtn = document.createElement('button');
            pinBtn.textContent = '⊕';
            pinBtn.title = isPinned ? t('teaRecommendation.removePinTooltip') : t('teaRecommendation.pinTooltip');
            pinBtn.style.cssText = `
                background: transparent;
                border: 1px solid ${isPinned ? config.COLOR_GOLD : 'rgba(255,255,255,0.2)'};
                color: ${isPinned ? config.COLOR_GOLD : 'rgba(255,255,255,0.4)'};
                border-radius: 3px;
                padding: 1px 5px;
                font-size: 11px;
                cursor: pointer;
            `;
            pinBtn.addEventListener('click', () => {
                if (isPinned) {
                    this.pinnedTeas.delete(hrid);
                } else {
                    this.pinnedTeas.add(hrid);
                    this.bannedTeas.delete(hrid);
                }
                this._rerunWithConstraints(popup, goal, skillName, locationTab, drilldownAction, alchemyContext, key);
            });

            // Ban button ⊘
            const banBtn = document.createElement('button');
            banBtn.textContent = '⊘';
            banBtn.title = isBanned ? t('teaRecommendation.removeBanTooltip') : t('teaRecommendation.banTooltip');
            banBtn.style.cssText = `
                background: transparent;
                border: 1px solid ${isBanned ? config.COLOR_LOSS : 'rgba(255,255,255,0.2)'};
                color: ${isBanned ? config.COLOR_LOSS : 'rgba(255,255,255,0.4)'};
                border-radius: 3px;
                padding: 1px 5px;
                font-size: 11px;
                cursor: pointer;
            `;
            banBtn.addEventListener('click', () => {
                if (isBanned) {
                    this.bannedTeas.delete(hrid);
                } else {
                    this.bannedTeas.add(hrid);
                    this.pinnedTeas.delete(hrid);
                }
                this._rerunWithConstraints(popup, goal, skillName, locationTab, drilldownAction, alchemyContext, key);
            });

            btnContainer.appendChild(pinBtn);
            btnContainer.appendChild(banBtn);
            row.appendChild(teaLabel);
            row.appendChild(btnContainer);
            constraintSection.appendChild(row);
        }

        popup.appendChild(constraintSection);

        // Close button
        const closeBtn = document.createElement('button');
        closeBtn.style.cssText = `
            position: absolute;
            top: 8px;
            right: 8px;
            background: transparent;
            border: none;
            color: rgba(255, 255, 255, 0.5);
            font-size: 16px;
            cursor: pointer;
            padding: 4px;
            line-height: 1;
        `;
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.closePopup());
        popup.appendChild(closeBtn);
    }

    /**
     * Show both XP and Gold recommendations side by side
     * @param {HTMLElement} anchorButton - Button that was clicked
     * @param {string} skillName - Current skill name (game-localized, for display)
     * @param {string|null} locationTab - Current location tab
     * @param {Object|null} alchemyContext - Alchemy context for alchemy skills
     * @param {string|null} skillKey - Normalized lowercase English skill key for optimizer calls
     */
    showBothRecommendation(anchorButton, skillName, locationTab, alchemyContext = null, skillKey = null) {
        const key = skillKey || skillName.toLowerCase();
        const xpResult = findOptimalTeas(key, 'xp', locationTab, null, null, alchemyContext);
        const goldResult = findOptimalTeas(key, 'gold', locationTab, null, null, alchemyContext);

        if (xpResult.error && goldResult.error) {
            this.showError(anchorButton, xpResult.error);
            return;
        }

        // Create popup
        const popup = document.createElement('div');
        popup.className = 'mwi-tea-recommendation-popup';
        popup.style.cssText = `
            position: absolute;
            z-index: 10000;
            background: #1a1a1a;
            border: 1px solid ${config.COLOR_BORDER};
            border-radius: 8px;
            padding: 16px;
            min-width: 320px;
            max-width: 420px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
            cursor: default;
        `;

        // Header
        const displayName = alchemyContext ? getAlchemyTargetLabel(alchemyContext) : locationTab || skillName;
        const header = document.createElement('div');
        header.style.cssText = `
            font-size: 14px;
            font-weight: 600;
            color: #fff;
            margin-bottom: 12px;
            padding-bottom: 8px;
            border-bottom: 1px solid ${config.COLOR_BORDER};
            cursor: grab;
            user-select: none;
        `;
        header.textContent = t('teaRecommendation.optimalTeasForHeader', { target: displayName });
        header.title = t('teaRecommendation.dragToMoveTooltip');
        popup.appendChild(header);

        this.dragCleanup = this.makeDraggable(popup, header);

        // Two-column container
        const columns = document.createElement('div');
        columns.style.cssText = `
            display: flex;
            gap: 16px;
        `;

        // XP Column
        if (!xpResult.error && xpResult.optimal) {
            const xpCol = document.createElement('div');
            xpCol.style.cssText = 'flex: 1;';

            const xpHeader = document.createElement('div');
            xpHeader.style.cssText = `
                font-size: 12px;
                font-weight: 600;
                color: ${config.COLOR_INFO};
                margin-bottom: 8px;
            `;
            xpHeader.textContent = t('teaRecommendation.ratePerHourLabel', {
                goalLabel: t('teaRecommendation.xpButtonLabel'),
                value: formatKMB(xpResult.optimal.avgScore),
            });
            xpCol.appendChild(xpHeader);

            for (const tea of xpResult.optimal.teas) {
                const teaRow = document.createElement('div');
                teaRow.style.cssText = `
                    font-size: 11px;
                    color: rgba(255, 255, 255, 0.8);
                    padding: 2px 0;
                `;
                teaRow.textContent = getItemName(tea.hrid, tea.name);
                xpCol.appendChild(teaRow);
            }

            columns.appendChild(xpCol);
        }

        // Gold Column
        if (!goldResult.error && goldResult.optimal) {
            const goldCol = document.createElement('div');
            goldCol.style.cssText = 'flex: 1;';

            const goldHeader = document.createElement('div');
            goldHeader.style.cssText = `
                font-size: 12px;
                font-weight: 600;
                color: ${config.COLOR_PROFIT};
                margin-bottom: 8px;
            `;
            goldHeader.textContent =
                t('teaRecommendation.ratePerHourLabel', {
                    goalLabel: t('teaRecommendation.goldButtonLabel'),
                    value: formatKMB(goldResult.optimal.avgScore),
                }) + (goldResult.optimal.hasOutlierPrice ? ' ⚠' : '');
            if (goldResult.optimal.hasOutlierPrice) {
                goldHeader.title = t('marketData.outlierPriceWarningTooltip');
            }
            goldCol.appendChild(goldHeader);

            for (const tea of goldResult.optimal.teas) {
                const teaRow = document.createElement('div');
                teaRow.style.cssText = `
                    font-size: 11px;
                    color: rgba(255, 255, 255, 0.8);
                    padding: 2px 0;
                `;
                teaRow.textContent = getItemName(tea.hrid, tea.name);
                goldCol.appendChild(teaRow);
            }

            columns.appendChild(goldCol);
        }

        popup.appendChild(columns);

        // Close button
        const closeBtn = document.createElement('button');
        closeBtn.style.cssText = `
            position: absolute;
            top: 8px;
            right: 8px;
            background: transparent;
            border: none;
            color: rgba(255, 255, 255, 0.5);
            font-size: 16px;
            cursor: pointer;
            padding: 4px;
            line-height: 1;
        `;
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.closePopup());
        popup.appendChild(closeBtn);

        // Position popup
        document.body.appendChild(popup);
        const buttonRect = anchorButton.getBoundingClientRect();
        const popupRect = popup.getBoundingClientRect();

        let top = buttonRect.bottom + 8;
        let left = buttonRect.left;

        if (left + popupRect.width > window.innerWidth - 16) {
            left = window.innerWidth - popupRect.width - 16;
        }
        if (top + popupRect.height > window.innerHeight - 16) {
            top = buttonRect.top - popupRect.height - 8;
        }

        popup.style.top = `${top}px`;
        popup.style.left = `${left}px`;

        this.currentPopup = popup;

        // Close on click outside
        const closeHandler = (e) => {
            if (!popup.contains(e.target) && e.target !== anchorButton) {
                this.closePopup();
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => {
            document.addEventListener('click', closeHandler);
        }, 100);
    }

    /**
     * Show error message
     * @param {HTMLElement} anchorButton - Button that was clicked
     * @param {string} message - Error message
     */
    showError(anchorButton, message) {
        this.closePopup();

        const popup = document.createElement('div');
        popup.className = 'mwi-tea-recommendation-popup';
        popup.style.cssText = `
            position: absolute;
            z-index: 10000;
            background: #1a1a1a;
            border: 1px solid ${config.COLOR_WARNING};
            border-radius: 8px;
            padding: 12px 16px;
            max-width: 280px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
            color: ${config.COLOR_WARNING};
            font-size: 13px;
        `;
        popup.textContent = message;

        document.body.appendChild(popup);
        const buttonRect = anchorButton.getBoundingClientRect();
        popup.style.top = `${buttonRect.bottom + 8}px`;
        popup.style.left = `${buttonRect.left}px`;

        this.currentPopup = popup;

        // Auto-close after 3 seconds
        const timeout = setTimeout(() => this.closePopup(), 3000);
        this.timerRegistry.registerTimeout(timeout);
    }

    /**
     * Re-run optimizer with current pin/ban constraints and re-render popup
     * @param {HTMLElement} popup - Popup container
     * @param {string} goal - 'xp' or 'gold'
     * @param {string} skillName - Current skill name
     * @param {string|null} locationTab - Current location tab
     * @param {string|null} drilldownAction - Current drilldown action name, or null
     * @param {Object|null} alchemyContext - Alchemy context for alchemy skills
     */
    _rerunWithConstraints(
        popup,
        goal,
        skillName,
        locationTab,
        drilldownAction,
        alchemyContext = null,
        skillKey = null
    ) {
        const key = skillKey || skillName.toLowerCase();
        const constraints = { pinned: this.pinnedTeas, banned: this.bannedTeas };
        const result = findOptimalTeas(key, goal, locationTab, drilldownAction || null, constraints, alchemyContext);
        if (result.error) return;
        this.buildPopupContent(popup, result, goal, skillName, locationTab, drilldownAction, alchemyContext, key);
    }

    /**
     * Close the current popup
     */
    closePopup() {
        if (this.closeHandlerCleanup) {
            this.closeHandlerCleanup();
            this.closeHandlerCleanup = null;
        }
        if (this.dragCleanup) {
            this.dragCleanup();
            this.dragCleanup = null;
        }
        if (this.currentPopup) {
            this.currentPopup.remove();
            this.currentPopup = null;
        }
        this.pinnedTeas.clear();
        this.bannedTeas.clear();
    }

    /**
     * Make an element draggable via a handle
     * @param {HTMLElement} element - Element to make draggable
     * @param {HTMLElement} handle - Handle element for dragging
     */
    makeDraggable(element, handle) {
        let isDragging = false;
        let hasDragged = false;
        let startX, startY, initialX, initialY;

        handle.addEventListener('mousedown', (e) => {
            isDragging = true;
            hasDragged = false;
            startX = e.clientX;
            startY = e.clientY;
            initialX = element.offsetLeft;
            initialY = element.offsetTop;
            handle.style.cursor = 'grabbing';
            e.preventDefault();
        });

        const onMouseMove = (e) => {
            if (!isDragging) return;

            hasDragged = true;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            element.style.left = `${initialX + dx}px`;
            element.style.top = `${initialY + dy}px`;
        };

        const onMouseUp = () => {
            if (isDragging) {
                isDragging = false;
                handle.style.cursor = 'grab';
                // Suppress the click event that follows drag
                if (hasDragged) {
                    const suppressClick = (e) => {
                        e.stopPropagation();
                        document.removeEventListener('click', suppressClick, true);
                    };
                    document.addEventListener('click', suppressClick, true);
                }
            }
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        return () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    /**
     * Disable the feature
     */
    disable() {
        this.closePopup();
        this.timerRegistry.clearAll();

        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];

        // Remove injected elements
        document.querySelectorAll('.mwi-tea-recommendation-buttons').forEach((el) => el.remove());
        document.querySelectorAll('.mwi-tea-recommendation-popup').forEach((el) => el.remove());

        this.buttonContainer = null;
        this.initialized = false;
    }
}

const teaRecommendation = new TeaRecommendation();

export default teaRecommendation;
