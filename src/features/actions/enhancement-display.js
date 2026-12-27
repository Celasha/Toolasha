/**
 * Enhancement Display
 *
 * Displays enhancement calculations in the enhancement action panel.
 * Shows expected attempts, time, and protection items needed.
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import { getEnhancingParams } from '../../utils/enhancement-config.js';
import { calculateEnhancement, BASE_SUCCESS_RATES } from '../../utils/enhancement-calculator.js';
import { MIN_ACTION_TIME_SECONDS } from '../../utils/profit-constants.js';
import { timeReadable, formatLargeNumber, formatFixed } from '../../utils/formatters.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import { removeInlineXpRate, renderInlineXpRate } from './inline-xp-rate.js';
import { getItemName, translateGameName } from '../../utils/game-i18n.js';
import { getNumberLocale } from '../../utils/number-parser.js';

/**
 * Labels of the enhancing panel's "Target Level" input label. The game localizes label
 * text (zh: 目标等级), so match both English and the translated label.
 * @returns {Set<string>}
 */
function getTargetLevelLabels() {
    return new Set(['Target Level', translateGameName('skillActionDetail', 'targetLevel', 'Target Level')]);
}

/**
 * Labels of the enhancing panel's "Protect From Level" input label (zh: 保护起始等级).
 * @returns {Set<string>}
 */
function getProtectFromLevelLabels() {
    return new Set([
        'Protect From Level',
        translateGameName('skillActionDetail', 'protectFromLevel', 'Protect From Level'),
    ]);
}

/**
 * Labels of the enhancing panel's "Current Action" tab (zh: 当前行动).
 * @returns {Set<string>}
 */
function getCurrentActionTabLabels() {
    return new Set(['Current Action', translateGameName('enhancingPanel', 'currentActionTab', 'Current Action')]);
}

/**
 * Format a number with thousands separator and 2 decimal places
 * @param {number} num - Number to format
 * @returns {string} Formatted number (e.g., "1,234.56")
 */
function formatAttempts(num) {
    return new Intl.NumberFormat(getNumberLocale(), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(num);
}

/**
 * Read the currently selected enhancement target directly from the native UI.
 * @param {HTMLElement} panel
 * @returns {number|null}
 */
export function getEnhancementTargetLevelFromUI(panel) {
    const directInput = panel?.querySelector('[class*="enhancingMaxLevelInputContainer"] input');
    const targetLevelLabels = getTargetLevelLabels();
    const input =
        directInput ||
        Array.from(panel?.querySelectorAll('*') || [])
            .find((element) => element.children.length === 0 && targetLevelLabels.has(element.textContent.trim()))
            ?.parentElement?.querySelector('input[type="number"], input[type="text"]');

    const targetLevel = Number.parseInt(input?.value || '', 10);
    return Number.isFinite(targetLevel) ? Math.max(1, Math.min(20, targetLevel)) : null;
}

/**
 * Read the enhancement level of the item selected in the native primary-item slot.
 * @param {HTMLElement} panel
 * @returns {number}
 */
export function getSelectedEnhancementLevelFromUI(panel) {
    const primaryContainer = panel?.querySelector('[class*="primaryItemSelectorContainer"]');
    const itemName = primaryContainer?.querySelector('[class*="Item_name"]')?.textContent?.trim() || '';
    const match = itemName.match(/\+(\d+)$/);
    return match ? Math.max(0, Math.min(19, Number.parseInt(match[1], 10))) : 0;
}

/**
 * Calculate expected Enhancing XP across the Markov visit counts for a target path.
 * Shared by the inline current-selection rate and the detailed per-target table.
 * @param {Object} calculation
 * @param {number} targetLevel
 * @param {number} wisdomDecimal
 * @param {number} itemLevel
 * @returns {number}
 */
export function calculateExpectedEnhancementXp(calculation, targetLevel, wisdomDecimal, itemLevel) {
    if (!calculation?.visitCounts || !Array.isArray(calculation.successRates)) return 0;

    let totalXP = 0;
    // Rebuilding after a failed attempt can visit levels below the item's
    // starting enhancement. Those attempts still grant XP and must be included.
    for (let level = 0; level < targetLevel; level++) {
        const visits = Number(calculation.visitCounts[level]) || 0;
        const successRate = (Number(calculation.successRates[level]?.actualRate) || 0) / 100;
        const enhancementMultiplier = level === 0 ? 1 : level + 1;
        // MWI client: 1.4 × Wisdom × (enhancementLevel + 1) × (10 + itemLevel).
        // Keep the raw decimal value; the native Experience row also displays one decimal.
        const successXP = 1.4 * (1 + wisdomDecimal) * enhancementMultiplier * (10 + itemLevel);
        const failureXP = successXP * 0.1;
        totalXP += visits * (successRate * successXP + (1 - successRate) * failureXP);
    }
    return totalXP;
}

/**
 * Calculate the expected XP/hour for the exact target and protection settings
 * currently selected in the Enhancing panel.
 * @param {HTMLElement} panel
 * @param {Object} params
 * @param {Object} itemDetails
 * @param {number} perActionTime
 * @returns {number}
 */
export function calculateSelectedEnhancementXpPerHour(panel, params, itemDetails, perActionTime) {
    const targetLevel = getEnhancementTargetLevelFromUI(panel);
    const startLevel = getSelectedEnhancementLevelFromUI(panel);
    if (!targetLevel || targetLevel <= startLevel || !Number.isFinite(perActionTime) || perActionTime <= 0) {
        return 0;
    }

    const protectFromLevel = getProtectFromLevelFromUI(panel);
    const effectiveProtectFrom = protectFromLevel >= 2 && protectFromLevel < targetLevel ? protectFromLevel : 0;
    const itemLevel = itemDetails.itemLevel || 1;
    const enhancementXpItemLevel = Number(itemDetails.itemLevel) || 0;
    const wisdomDecimal = (params.experienceBonus || 0) / 100;

    const calculation = calculateEnhancement({
        enhancingLevel: params.enhancingLevel,
        houseLevel: params.houseLevel,
        toolBonus: params.toolBonus,
        speedBonus: params.speedBonus,
        itemLevel,
        targetLevel,
        startLevel,
        protectFrom: effectiveProtectFrom,
        blessedTea: params.teas.blessed,
        guzzlingBonus: params.guzzlingBonus,
    });

    const totalTime = perActionTime * calculation.attempts;
    if (!calculation.visitCounts || totalTime <= 0) return 0;

    const totalXP = calculateExpectedEnhancementXp(calculation, targetLevel, wisdomDecimal, enhancementXpItemLevel);
    return totalXP > 0 ? (totalXP / totalTime) * 3600 : 0;
}

/**
 * Get protection item HRID from the Protection slot in the UI
 * @param {HTMLElement} panel - Enhancement action panel element
 * @returns {string|null} Protection item HRID or null if none equipped
 */
export function getProtectionItemFromUI(panel) {
    try {
        // Find the protection item container using the specific class
        const protectionContainer = panel.querySelector('[class*="protectionItemInputContainer"]');

        if (!protectionContainer) {
            return null;
        }

        // Look for SVG sprites with items_sprite pattern
        // Protection items are rendered as: <use href="/static/media/items_sprite.{hash}.svg#item_name"></use>
        const useElements = protectionContainer.querySelectorAll('use[href*="items_sprite"]');

        if (useElements.length === 0) {
            // No protection item equipped
            return null;
        }

        // Extract item HRID from the sprite reference
        const useElement = useElements[0];
        const href = useElement.getAttribute('href');

        // Extract item name after the # (fragment identifier)
        // Format: /static/media/items_sprite.{hash}.svg#mirror_of_protection
        const match = href.match(/#(.+)$/);

        if (match) {
            const itemName = match[1];
            const hrid = `/items/${itemName}`;
            return hrid;
        }

        return null;
    } catch (error) {
        console.error('[Toolasha] Error detecting protection item:', error);
        return null;
    }
}

/**
 * Calculate and display enhancement statistics in the panel
 * @param {HTMLElement} panel - Enhancement action panel element
 * @param {string} itemHrid - Item HRID (e.g., "/items/cheese_sword")
 */
export async function displayEnhancementStats(panel, itemHrid) {
    try {
        if (!config.getSetting('enhanceSim')) {
            // Remove existing calculator if present
            const existing = panel.querySelector('#mwi-enhancement-stats');
            if (existing) {
                existing.remove();
            }
            removeInlineXpRate(panel, 'enhancing');
            return;
        }

        // Get game data
        const gameData = dataManager.getInitClientData();

        // Get item details directly (itemHrid is passed from panel observer)
        const itemDetails = gameData?.itemDetailMap?.[itemHrid];
        if (!itemDetails) {
            panel.querySelector('#mwi-enhancement-stats')?.remove();
            removeInlineXpRate(panel, 'enhancing');
            return;
        }

        // Get auto-detected enhancing parameters
        const params = getEnhancingParams();

        // Read Protect From Level from UI
        const protectFromLevel = getProtectFromLevelFromUI(panel);

        // Minimum protection level is 2 (dropping from +2 to +1)
        // Protection at +1 is meaningless (would drop to +0 anyway)
        const effectiveProtectFrom = protectFromLevel < 2 ? 0 : protectFromLevel;

        // Detect protection item once (avoid repeated DOM queries)
        const protectionItemHrid = getProtectionItemFromUI(panel);

        // Build speed breakdown from params (respects manual override)
        const itemLevel = dataManager.getInitClientData()?.itemDetailMap?.[itemHrid]?.itemLevel || 0;
        const levelAdvantage = params.enhancingLevel > itemLevel ? (params.enhancingLevel - itemLevel) / 100 : 0;
        const autoDetect = config.getSettingValue('enhanceSim_autoDetect', false);
        const personalSpeed = autoDetect
            ? dataManager.getPersonalBuffFlatBoost('/action_types/enhancing', '/buff_types/action_speed')
            : 0;
        const speedBreakdown = {
            equipment: (params.equipmentSpeedBonus || 0) / 100,
            house: (params.houseSpeedBonus || 0) / 100,
            community: (params.communitySpeedBonus || 0) / 100,
            consumable: (params.teaSpeedBonus || 0) / 100,
            personal: personalSpeed,
            levelAdvantage,
            total:
                (params.equipmentSpeedBonus || 0) / 100 +
                (params.houseSpeedBonus || 0) / 100 +
                (params.communitySpeedBonus || 0) / 100 +
                (params.teaSpeedBonus || 0) / 100 +
                personalSpeed +
                levelAdvantage,
        };
        const actionDetails = dataManager.getActionDetails('/actions/enhancing/enhance');
        const baseTime = actionDetails?.baseTimeCost ? actionDetails.baseTimeCost / 1e9 : 12;
        const perActionTime = Math.max(MIN_ACTION_TIME_SECONDS, baseTime / (1 + speedBreakdown.total));

        // Format and inject display
        const html = formatEnhancementDisplay(
            panel,
            params,
            perActionTime,
            baseTime,
            itemDetails,
            effectiveProtectFrom,
            itemDetails.enhancementCosts || [],
            protectionItemHrid,
            speedBreakdown
        );
        injectDisplay(panel, html);

        renderInlineXpRate(panel, calculateSelectedEnhancementXpPerHour(panel, params, itemDetails, perActionTime), {
            approximate: true,
            owner: 'enhancing',
        });

        // Attach mode toggle button handler
        const modeToggleBtn = panel.querySelector('#mwi-enhance-mode-toggle');
        if (modeToggleBtn) {
            modeToggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                config.toggleSetting('enhanceSim_autoDetect');
                displayEnhancementStats(panel, itemHrid);
            });
        }
    } catch (error) {
        panel?.querySelector?.('#mwi-enhancement-stats')?.remove();
        removeInlineXpRate(panel, 'enhancing');
        console.error('[Toolasha] ❌ Error displaying enhancement stats:', error);
        console.error('[Toolasha] Error stack:', error.stack);
    }
}

/**
 * Generate costs by level table HTML for all 20 enhancement levels
 * @param {HTMLElement} panel - Enhancement action panel element
 * @param {Object} params - Enhancement parameters
 * @param {number} itemLevel - Item level being enhanced
 * @param {number} protectFromLevel - Protection level from UI
 * @param {Array} enhancementCosts - Array of {itemHrid, count} for materials
 * @param {string|null} protectionItemHrid - Protection item HRID (cached, avoid repeated DOM queries)
 * @returns {string} HTML string
 */
function generateCostsByLevelTable(
    panel,
    params,
    itemDetails,
    protectFromLevel,
    enhancementCosts,
    protectionItemHrid,
    perActionTime
) {
    const lines = [];
    const gameData = dataManager.getInitClientData();
    const itemLevel = itemDetails.itemLevel || 1;
    const enhancementXpItemLevel = Number(itemDetails.itemLevel) || 0;
    const wisdomDecimal = params.experienceBonus / 100;

    lines.push('<div style="margin-top: 12px; background: rgba(0,0,0,0.2); padding: 8px; border-radius: 4px;">');
    lines.push('<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">');
    lines.push(
        `<div style="color: #ffa500; font-weight: bold; font-size: 0.95em;">${t('enhancementDisplay.costsByLevelHeader')}</div>`
    );
    lines.push(
        `<button id="mwi-expand-costs-table-btn" style="background: rgba(0, 255, 234, 0.1); border: 1px solid #00ffe7; color: #00ffe7; cursor: pointer; font-size: 18px; font-weight: bold; padding: 4px 10px; border-radius: 4px; transition: all 0.15s ease;" title="${t('enhancementDisplay.viewFullTableTooltip')}">⤢</button>`
    );
    lines.push('</div>');

    // Calculate costs for each level
    const costData = [];
    for (let level = 1; level <= 20; level++) {
        // Protection only applies when target level reaches the protection threshold
        const effectiveProtect = protectFromLevel >= 2 && level >= protectFromLevel ? protectFromLevel : 0;

        const calc = calculateEnhancement({
            enhancingLevel: params.enhancingLevel,
            houseLevel: params.houseLevel,
            toolBonus: params.toolBonus,
            speedBonus: params.speedBonus,
            itemLevel: itemLevel,
            targetLevel: level,
            protectFrom: effectiveProtect,
            blessedTea: params.teas.blessed,
            guzzlingBonus: params.guzzlingBonus,
        });

        // Calculate material cost breakdown
        let materialCost = 0;
        const materialBreakdown = {};

        if (enhancementCosts && enhancementCosts.length > 0) {
            enhancementCosts.forEach((cost) => {
                const itemDetail = gameData.itemDetailMap[cost.itemHrid];
                let itemPrice = 0;
                let itemIsOutlier = false;

                if (cost.itemHrid === '/items/coin') {
                    itemPrice = 1;
                } else {
                    const priceInfo = getItemPriceOutlierInfo(cost.itemHrid, { mode: 'ask' });
                    if (priceInfo.value) {
                        itemPrice = priceInfo.value;
                        itemIsOutlier = priceInfo.isOutlier;
                    } else {
                        itemPrice = itemDetail?.sellPrice || 0;
                    }
                }

                const quantity = cost.count * calc.attempts; // Use exact decimal attempts
                const itemCost = quantity * itemPrice;
                materialCost += itemCost;

                // Store breakdown by item name with quantity and unit price
                const itemName = getItemName(cost.itemHrid, itemDetail?.name || cost.itemHrid);
                materialBreakdown[itemName] = {
                    cost: itemCost,
                    quantity: quantity,
                    unitPrice: itemPrice,
                    isOutlier: itemIsOutlier,
                };
            });
        }

        // Add protection item cost (but NOT for Philosopher's Mirror - it uses different mechanics)
        let protectionCost = 0;
        if (calc.protectionCount > 0 && protectionItemHrid && protectionItemHrid !== '/items/philosophers_mirror') {
            const protectionItemDetail = gameData.itemDetailMap[protectionItemHrid];
            let protectionPrice = 0;
            let protectionIsOutlier = false;

            const protectionPriceInfo = getItemPriceOutlierInfo(protectionItemHrid, { mode: 'ask' });
            if (protectionPriceInfo.value) {
                protectionPrice = protectionPriceInfo.value;
                protectionIsOutlier = protectionPriceInfo.isOutlier;
            } else {
                protectionPrice = protectionItemDetail?.sellPrice || 0;
            }

            protectionCost = calc.protectionCount * protectionPrice;
            const protectionName = getItemName(protectionItemHrid, protectionItemDetail?.name || protectionItemHrid);
            materialBreakdown[protectionName] = {
                cost: protectionCost,
                quantity: calc.protectionCount,
                unitPrice: protectionPrice,
                isOutlier: protectionIsOutlier,
            };
        }

        const totalCost = materialCost + protectionCost;
        const hasOutlierPrices = Object.values(materialBreakdown).some((m) => m.isOutlier);

        // Override time with buff-map-based per-action time (authoritative source)
        const totalTime = perActionTime * calc.attempts;

        // Calculate XP/hr for this target level through the same shared expected-XP path
        // used by the compact current-selection display.
        const totalXP = calculateExpectedEnhancementXp(calc, level, wisdomDecimal, enhancementXpItemLevel);
        const xpPerHour = totalTime > 0 ? Math.round((totalXP / totalTime) * 3600) : 0;

        costData.push({
            level,
            attempts: calc.attempts, // Use exact decimal attempts
            protection: calc.protectionCount,
            time: totalTime,
            xpPerHour,
            cost: totalCost,
            isOutlier: hasOutlierPrices,
            breakdown: materialBreakdown,
        });
    }

    // Calculate Philosopher's Mirror costs (if mirror is equipped)
    const isPhilosopherMirror = protectionItemHrid === '/items/philosophers_mirror';
    let mirrorStartLevel = null;
    let totalSavings = 0;

    if (isPhilosopherMirror) {
        const mirrorPriceInfo = getItemPriceOutlierInfo('/items/philosophers_mirror', { mode: 'ask' });
        const mirrorPrice = mirrorPriceInfo.value || 0;
        const mirrorPriceIsOutlier = mirrorPriceInfo.value ? mirrorPriceInfo.isOutlier : false;

        // Calculate mirror cost for each level (starts at +3)
        for (let level = 3; level <= 20; level++) {
            const traditionalCost = costData[level - 1].cost;
            const mirrorCost = costData[level - 3].cost + costData[level - 2].cost + mirrorPrice;

            costData[level - 1].mirrorCost = mirrorCost;
            costData[level - 1].isMirrorCheaper = mirrorCost < traditionalCost;
            costData[level - 1].mirrorIsOutlier =
                mirrorPriceIsOutlier || costData[level - 3].isOutlier || costData[level - 2].isOutlier;

            // Find first level where mirror becomes cheaper
            if (mirrorStartLevel === null && mirrorCost < traditionalCost) {
                mirrorStartLevel = level;
            }
        }

        // Calculate total savings if mirror is used optimally
        if (mirrorStartLevel !== null) {
            const traditionalFinalCost = costData[19].cost; // +20 traditional cost
            const mirrorFinalCost = costData[19].mirrorCost; // +20 mirror cost
            totalSavings = traditionalFinalCost - mirrorFinalCost;
        }
    }

    // Add Philosopher's Mirror summary banner (if applicable)
    if (isPhilosopherMirror && mirrorStartLevel !== null) {
        lines.push(
            '<div style="background: linear-gradient(90deg, rgba(255, 215, 0, 0.15), rgba(255, 215, 0, 0.05)); border: 1px solid #FFD700; border-radius: 4px; padding: 8px; margin-bottom: 8px;">'
        );
        lines.push(
            `<div style="color: #FFD700; font-weight: bold; font-size: 0.95em;">${t('enhancementDisplay.mirrorStrategyHeader')}</div>`
        );
        lines.push(
            `<div style="color: #fff; font-size: 0.85em; margin-top: 4px;">${t('enhancementDisplay.mirrorStrategyStartLevel', { level: mirrorStartLevel })}</div>`
        );
        lines.push(
            `<div style="color: #88ff88; font-size: 0.85em;">${t('enhancementDisplay.mirrorStrategyTotalSavings', { savings: formatLargeNumber(Math.round(totalSavings)) })}</div>`
        );
        lines.push(
            `<div style="color: #aaa; font-size: 0.75em; margin-top: 4px; font-style: italic;">${t('enhancementDisplay.mirrorStrategyHighlightNote')}</div>`
        );
        lines.push('</div>');
    }

    // Create scrollable table
    lines.push('<div id="mwi-enhancement-table-scroll" style="max-height: 300px; overflow-y: auto;">');
    lines.push('<table style="width: 100%; border-collapse: collapse; font-size: 0.85em;">');

    // Get all unique material names
    const allMaterials = new Set();
    costData.forEach((data) => {
        Object.keys(data.breakdown).forEach((mat) => allMaterials.add(mat));
    });
    const materialNames = Array.from(allMaterials);

    // Header row
    lines.push(
        '<tr style="color: #888; border-bottom: 1px solid #444; position: sticky; top: 0; background: rgba(0,0,0,0.9);">'
    );
    lines.push('<th style="text-align: left; padding: 4px;">' + t('labSim.colLevel') + '</th>');
    lines.push('<th style="text-align: right; padding: 4px;">' + t('alchemyHistoryViewer.colAttempts') + '</th>');
    lines.push('<th style="text-align: right; padding: 4px;">' + t('enhancementUi.protectionFallbackName') + '</th>');

    // Add material columns
    materialNames.forEach((matName) => {
        lines.push(`<th style="text-align: right; padding: 4px;">${matName}</th>`);
    });

    lines.push('<th style="text-align: right; padding: 4px;">' + t('enhancementDisplay.colTime') + '</th>');
    lines.push('<th style="text-align: right; padding: 4px;">' + t('pinnedActionsPage.columnExpPerHour') + '</th>');
    lines.push('<th style="text-align: right; padding: 4px;">' + t('budgetCalculator.colTotalCost') + '</th>');

    // Add Mirror Cost column if Philosopher's Mirror is equipped
    if (isPhilosopherMirror) {
        lines.push(
            `<th style="text-align: right; padding: 4px; color: #FFD700;">${t('enhancementDisplay.colMirrorCost')}</th>`
        );
    }

    lines.push('</tr>');

    costData.forEach((data, index) => {
        const isLastRow = index === costData.length - 1;
        const borderStyle = isLastRow ? '' : 'border-bottom: 1px solid #333;';

        // Highlight row if mirror is cheaper
        let rowStyle = borderStyle;
        if (isPhilosopherMirror && data.isMirrorCheaper) {
            rowStyle += ' background: linear-gradient(90deg, rgba(255, 215, 0, 0.15), rgba(255, 215, 0, 0.05));';
        }

        lines.push(`<tr style="${rowStyle}">`);
        lines.push(`<td style="padding: 6px 4px; color: #fff; font-weight: bold;">+${data.level}</td>`);
        lines.push(
            `<td style="padding: 6px 4px; text-align: right; color: #ccc;">${formatAttempts(data.attempts)}</td>`
        );
        lines.push(
            `<td style="padding: 6px 4px; text-align: right; color: ${data.protection > 0 ? '#ffa500' : '#888'};">${data.protection > 0 ? formatAttempts(data.protection) : '-'}</td>`
        );

        // Add material breakdown columns
        materialNames.forEach((matName) => {
            const matData = data.breakdown[matName];
            if (matData && matData.cost > 0) {
                const cost = Math.round(matData.cost).toLocaleString();
                const unitPrice = Math.round(matData.unitPrice).toLocaleString();
                const qty =
                    matData.quantity % 1 === 0
                        ? Math.round(matData.quantity).toLocaleString()
                        : matData.quantity.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                          });
                // Format as: quantity × unit price → total cost
                lines.push(
                    `<td style="padding: 6px 4px; text-align: right; color: #ccc;">${qty} × ${unitPrice} → ${cost}${buildOutlierPriceWarningIcon(matData.isOutlier)}</td>`
                );
            } else {
                lines.push(`<td style="padding: 6px 4px; text-align: right; color: #888;">-</td>`);
            }
        });

        lines.push(`<td style="padding: 6px 4px; text-align: right; color: #ccc;">${timeReadable(data.time)}</td>`);
        lines.push(
            `<td style="padding: 6px 4px; text-align: right; color: ${config.COLOR_XP_RATE};">${data.xpPerHour > 0 ? formatLargeNumber(data.xpPerHour) : '-'}</td>`
        );
        lines.push(
            `<td style="padding: 6px 4px; text-align: right; color: #ffa500;">${formatLargeNumber(Math.round(data.cost))}${buildOutlierPriceWarningIcon(data.isOutlier)}</td>`
        );

        // Add Mirror Cost column if Philosopher's Mirror is equipped
        if (isPhilosopherMirror) {
            if (data.mirrorCost !== undefined) {
                const mirrorCostFormatted = Math.round(data.mirrorCost).toLocaleString();
                const isCheaper = data.isMirrorCheaper;
                const color = isCheaper ? '#FFD700' : '#888';
                const symbol = isCheaper ? '✨ ' : '';
                lines.push(
                    `<td style="padding: 6px 4px; text-align: right; color: ${color}; font-weight: ${isCheaper ? 'bold' : 'normal'};">${symbol}${mirrorCostFormatted}${buildOutlierPriceWarningIcon(data.mirrorIsOutlier)}</td>`
                );
            } else {
                // Levels 1-2 cannot use mirrors
                lines.push(
                    `<td style="padding: 6px 4px; text-align: right; color: #666;">${t('combatSimUi.notAvailableLabel')}</td>`
                );
            }
        }

        lines.push('</tr>');
    });

    lines.push('</table>');
    lines.push('</div>'); // Close scrollable container
    lines.push('</div>'); // Close section

    return lines.join('');
}

/**
 * Get Protect From Level from UI input
 * @param {HTMLElement} panel - Enhancing panel
 * @returns {number} Protect from level (0 = never, 1-20)
 */
export function getProtectFromLevelFromUI(panel) {
    // Find the "Protect From Level" input (zh: 保护起始等级)
    const protectFromLevelLabels = getProtectFromLevelLabels();
    const labels = Array.from(panel.querySelectorAll('*')).filter(
        (el) => protectFromLevelLabels.has(el.textContent.trim()) && el.children.length === 0
    );

    if (labels.length > 0) {
        const parent = labels[0].parentElement;
        const input = parent.querySelector('input[type="number"], input[type="text"]');
        if (input && input.value) {
            const value = parseInt(input.value, 10);
            return Math.max(0, Math.min(20, value)); // Clamp 0-20
        }
    }

    return 0; // Default to never protect
}

/**
 * Format enhancement display HTML
 * @param {HTMLElement} panel - Enhancement action panel element (for reading protection slot)
 * @param {Object} params - Auto-detected parameters
 * @param {number} perActionTime - Per-action time in seconds
 * @param {number} baseTime - Base action time in seconds (before speed bonuses)
 * @param {Object} itemDetails - Item being enhanced
 * @param {number} protectFromLevel - Protection level from UI
 * @param {Array} enhancementCosts - Array of {itemHrid, count} for materials
 * @param {string|null} protectionItemHrid - Protection item HRID (cached, avoid repeated DOM queries)
 * @returns {string} HTML string
 */
function formatEnhancementDisplay(
    panel,
    params,
    perActionTime,
    baseTime,
    itemDetails,
    protectFromLevel,
    enhancementCosts,
    protectionItemHrid,
    speedBreakdown
) {
    const lines = [];

    // Header
    lines.push(
        '<div style="margin-top: 15px; padding: 12px; background: rgba(0,0,0,0.3); border-radius: 4px; font-size: 0.9em;">'
    );
    const isAutoDetect = config.getSettingValue('enhanceSim_autoDetect', false);
    lines.push(
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px;">' +
            `<button id="mwi-enhance-mode-toggle" style="font-size: 0.7em; padding: 2px 7px; border-radius: 3px; border: 1px solid #888; background: rgba(0,0,0,0.3); color: #ccc; cursor: pointer;" title="${t('enhancementDisplay.modeToggleTooltip')}">${isAutoDetect ? t('enhancementDisplay.autoDetectModeLabel') : t('enhancementDisplay.manualModeLabel')}</button>` +
            `<span style="color: #ffa500; font-weight: bold; font-size: 1.1em;">${t('enhancementDisplay.calculatorTitle')}</span>` +
            '</div>'
    );

    // Item info
    lines.push(
        `<div style="color: #ddd; margin-bottom: 12px; font-weight: bold;">${getItemName(itemDetails.hrid, itemDetails.name)} <span style="color: #888;">${t('enhancementDisplay.itemLevelSuffix', { itemLevel: itemDetails.itemLevel })}</span></div>`
    );

    // Current stats section
    lines.push('<div style="background: rgba(0,0,0,0.2); padding: 8px; border-radius: 4px; margin-bottom: 12px;">');
    lines.push(
        `<div style="color: #ffa500; font-weight: bold; margin-bottom: 6px; font-size: 0.95em;">${t('enhancementDisplay.yourStatsHeader')}</div>`
    );

    // Two column layout for stats
    lines.push('<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.85em;">');

    // Left column
    lines.push('<div>');
    lines.push(
        `<div style="color: #ccc;"><span style="color: #888;">${t('skillingOptimizer.levelLabel')}</span> ${Math.round(params.enhancingLevel - params.detectedTeaBonus)}${params.detectedTeaBonus > 0 ? ` <span style="color: #88ff88;">${t('enhancementDisplay.teaBonusSuffix', { value: formatFixed(params.detectedTeaBonus, 1) })}</span>` : ''}</div>`
    );
    lines.push(
        `<div style="color: #ccc;"><span style="color: #888;">${t('enhancementDisplay.houseLabel')}</span> ${t('enhancementDisplay.observatoryLevelValue', { level: params.houseLevel })}</div>`
    );

    const slotName = (slot) => getItemName(slot.itemHrid, slot.name);

    // Display each equipment slot
    if (params.toolSlot) {
        lines.push(
            `<div style="color: #ccc;"><span style="color: #888;">${t('enhancementDisplay.toolLabel')}</span> ${slotName(params.toolSlot)}${params.toolSlot.enhancementLevel > 0 ? ` +${params.toolSlot.enhancementLevel}` : ''}</div>`
        );
    }
    if (params.bodySlot) {
        lines.push(
            `<div style="color: #ccc;"><span style="color: #888;">${t('enhancementDisplay.bodyLabel')}</span> ${slotName(params.bodySlot)}${params.bodySlot.enhancementLevel > 0 ? ` +${params.bodySlot.enhancementLevel}` : ''}</div>`
        );
    }
    if (params.legsSlot) {
        lines.push(
            `<div style="color: #ccc;"><span style="color: #888;">${t('enhancementDisplay.legsLabel')}</span> ${slotName(params.legsSlot)}${params.legsSlot.enhancementLevel > 0 ? ` +${params.legsSlot.enhancementLevel}` : ''}</div>`
        );
    }
    if (params.handsSlot) {
        lines.push(
            `<div style="color: #ccc;"><span style="color: #888;">${t('enhancementDisplay.handsLabel')}</span> ${slotName(params.handsSlot)}${params.handsSlot.enhancementLevel > 0 ? ` +${params.handsSlot.enhancementLevel}` : ''}</div>`
        );
    }
    lines.push('</div>');

    // Right column
    lines.push('<div>');

    // Calculate total success (includes level advantage if applicable)
    let totalSuccess = params.toolBonus;
    let successLevelAdvantage = 0;
    if (params.enhancingLevel > itemDetails.itemLevel) {
        // For DISPLAY breakdown: show level advantage WITHOUT house (house shown separately)
        // Calculator correctly uses (enhancing + house - item), but we split for display
        successLevelAdvantage = (params.enhancingLevel - itemDetails.itemLevel) * 0.05;
        totalSuccess += successLevelAdvantage;
    }

    if (totalSuccess > 0) {
        lines.push(
            `<div class="mwi-enh-toggle" data-target="mwi-enh-success" style="color: #88ff88; cursor: pointer;"><span style="color: #888;">${t('enhancementDisplay.successLabel')}</span> +${formatFixed(totalSuccess, 2)}% <span class="mwi-enh-arrow" style="color: #666; font-size: 0.8em;">▸</span></div>`
        );
        lines.push('<div id="mwi-enh-success" style="display: none;">');

        // Show base rate and final rate for current enhancement level
        let currentLevel = null;

        // Try to get level from the action queue first
        const currentActions = dataManager.getCurrentActions();
        const enhancingAction = currentActions.find((a) => a.actionHrid === '/actions/enhancing/enhance');
        if (enhancingAction?.primaryItemHash) {
            const parts = enhancingAction.primaryItemHash.split('::');
            const lastPart = parts[parts.length - 1];
            if (lastPart && !lastPart.startsWith('/')) {
                const parsed = parseInt(lastPart, 10);
                if (!isNaN(parsed)) currentLevel = parsed;
            }
        }

        // Fallback: read from the enhancing input item name in the DOM (e.g., "Dairyhand's Top +5")
        if (currentLevel === null) {
            const inputItems = panel.querySelectorAll('.SkillActionDetail_item__2vEAz .Item_name__2C42x');
            if (inputItems.length > 0) {
                const inputName = inputItems[0].textContent.trim();
                const levelMatch = inputName.match(/\+(\d+)$/);
                currentLevel = levelMatch ? parseInt(levelMatch[1], 10) : 0;
            }
        }

        if (currentLevel !== null && currentLevel >= 0 && currentLevel < BASE_SUCCESS_RATES.length) {
            const baseRate = BASE_SUCCESS_RATES[currentLevel];
            const successMultiplier = 1 + totalSuccess / 100;
            const finalRate = Math.min(100, baseRate * successMultiplier);
            lines.push(
                `<div style="color: #88ff88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">+${currentLevel} → +${currentLevel + 1}:</span> ${baseRate}% → ${formatFixed(finalRate, 2)}%</div>`
            );
        }

        // Show breakdown: equipment + house + level advantage
        const equipmentSuccess = params.equipmentSuccessBonus || 0;
        const houseSuccess = params.houseSuccessBonus || 0;

        if (equipmentSuccess > 0) {
            lines.push(
                `<div style="color: #88ff88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.equipmentLabel')}</span> +${formatFixed(equipmentSuccess, 2)}%</div>`
            );
            const successSlots = (params.slotBreakdown || []).filter((s) => s.success > 0);
            for (const slot of successSlots) {
                const label =
                    slot.enhancementLevel > 0 ? `${slotName(slot)} +${slot.enhancementLevel}` : slotName(slot);
                lines.push(
                    `<div style="color: #88ff88; font-size: 0.75em; padding-left: 20px;"><span style="color: #555;">└</span> ${label}: +${formatFixed(slot.success, 2)}%</div>`
                );
            }
        }
        if (houseSuccess > 0) {
            lines.push(
                `<div style="color: #88ff88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.houseObservatoryLabel')}</span> +${formatFixed(houseSuccess, 2)}%</div>`
            );
        }
        const achievementSuccess = params.achievementSuccessBonus || 0;
        if (achievementSuccess > 0) {
            lines.push(
                `<div style="color: #88ff88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.achievementLabel')}</span> +${formatFixed(achievementSuccess, 2)}%</div>`
            );
        }
        if (successLevelAdvantage > 0) {
            lines.push(
                `<div style="color: #88ff88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.levelAdvantageLabel')}</span> +${formatFixed(successLevelAdvantage, 2)}%</div>`
            );
        }
        lines.push('</div>');
    }

    // Speed display from game's buff maps (authoritative source)
    const totalSpeed = speedBreakdown.total * 100; // Convert decimal to percentage

    if (totalSpeed > 0) {
        lines.push(
            `<div class="mwi-enh-toggle" data-target="mwi-enh-speed" style="color: #88ccff; cursor: pointer;"><span style="color: #888;">${t('settings.enhanceSimSpeed')}</span> +${formatFixed(totalSpeed, 1)}% <span class="mwi-enh-arrow" style="color: #666; font-size: 0.8em;">▸</span></div>`
        );
        lines.push('<div id="mwi-enh-speed" style="display: none;">');

        // Show breakdown from buff maps (each value is decimal, convert to %)
        if (speedBreakdown.equipment > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.equipmentLabel')}</span> +${formatFixed(speedBreakdown.equipment * 100, 1)}%</div>`
            );
            const speedSlots = (params.slotBreakdown || []).filter((s) => s.speed > 0);
            for (const slot of speedSlots) {
                const label =
                    slot.enhancementLevel > 0 ? `${slotName(slot)} +${slot.enhancementLevel}` : slotName(slot);
                lines.push(
                    `<div style="color: #aaddff; font-size: 0.75em; padding-left: 20px;"><span style="color: #555;">└</span> ${label}: +${formatFixed(slot.speed, 1)}%</div>`
                );
            }
        }
        if (speedBreakdown.house > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.houseObservatoryLabel')}</span> +${formatFixed(speedBreakdown.house * 100, 1)}%</div>`
            );
        }
        if (speedBreakdown.community > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.communityLabel')}</span> +${formatFixed(speedBreakdown.community * 100, 1)}%</div>`
            );
        }
        if (speedBreakdown.consumable > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.teaLabel')}</span> +${formatFixed(speedBreakdown.consumable * 100, 1)}%</div>`
            );
        }
        if (speedBreakdown.personal > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.labyrinthLabel')}</span> +${formatFixed(speedBreakdown.personal * 100, 1)}%</div>`
            );
        }
        if (speedBreakdown.levelAdvantage > 0) {
            lines.push(
                `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.levelAdvantageLabel')}</span> +${formatFixed(speedBreakdown.levelAdvantage * 100, 1)}%</div>`
            );
        }
        lines.push('</div>');
    } else {
        lines.push(
            `<div style="color: #88ccff;"><span style="color: #888;">${t('settings.enhanceSimSpeed')}</span> +0.0%</div>`
        );
    }

    // Base → effective action time
    lines.push(
        `<div style="color: #aaddff; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.baseLabel')}</span> ${formatFixed(baseTime, 2)}s → ${formatFixed(perActionTime, 2)}s</div>`
    );

    if (params.teas.blessed) {
        const blessedBonus = 1.1;
        lines.push(
            `<div class="mwi-enh-toggle" data-target="mwi-enh-blessed" style="color: #ffdd88; cursor: pointer;"><span style="color: #888;">${t('enhancementDisplay.blessedLabel')}</span> +${formatFixed(blessedBonus, 1)}% <span class="mwi-enh-arrow" style="color: #666; font-size: 0.8em;">▸</span></div>`
        );
        lines.push('<div id="mwi-enh-blessed" style="display: none;">');
        lines.push(
            `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.blessedTeaLabel')}</span> ${t('enhancementDisplay.blessedTeaChanceLine', { percent: blessedBonus })}</div>`
        );
        lines.push('</div>');
    }
    if (params.rareFindBonus > 0) {
        lines.push(
            `<div class="mwi-enh-toggle" data-target="mwi-enh-rarefind" style="color: #ffaa55; cursor: pointer;"><span style="color: #888;">${t('settings.enhanceSimRareFind')}</span> +${formatFixed(params.rareFindBonus, 1)}% <span class="mwi-enh-arrow" style="color: #666; font-size: 0.8em;">▸</span></div>`
        );
        lines.push('<div id="mwi-enh-rarefind" style="display: none;">');

        // Show breakdown
        const achievementRareFind = params.achievementRareFindBonus || 0;
        const equipmentRareFind = Math.max(
            0,
            params.rareFindBonus - (params.houseRareFindBonus || 0) - achievementRareFind
        );
        if (equipmentRareFind > 0) {
            lines.push(
                `<div style="color: #ffaa55; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.equipmentLabel')}</span> +${formatFixed(equipmentRareFind, 1)}%</div>`
            );
            const rfSlots = (params.slotBreakdown || []).filter((s) => s.rareFind > 0);
            for (const slot of rfSlots) {
                const label =
                    slot.enhancementLevel > 0 ? `${slotName(slot)} +${slot.enhancementLevel}` : slotName(slot);
                lines.push(
                    `<div style="color: #ffaa55; font-size: 0.75em; padding-left: 20px;"><span style="color: #555;">└</span> ${label}: +${formatFixed(slot.rareFind, 1)}%</div>`
                );
            }
        }
        if (params.houseRareFindBonus > 0) {
            lines.push(
                `<div style="color: #ffaa55; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.houseRoomsLabel')}</span> +${formatFixed(params.houseRareFindBonus, 1)}%</div>`
            );
        }
        if (achievementRareFind > 0) {
            lines.push(
                `<div style="color: #ffaa55; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.achievementLabel')}</span> +${formatFixed(achievementRareFind, 1)}%</div>`
            );
        }
        lines.push('</div>');
    }
    if (params.experienceBonus > 0) {
        lines.push(
            `<div class="mwi-enh-toggle" data-target="mwi-enh-experience" style="color: #ffdd88; cursor: pointer;"><span style="color: #888;">${t('settings.enhanceSimExperience')}</span> +${formatFixed(params.experienceBonus, 1)}% <span class="mwi-enh-arrow" style="color: #666; font-size: 0.8em;">▸</span></div>`
        );
        lines.push('<div id="mwi-enh-experience" style="display: none;">');

        // Show breakdown: equipment + house wisdom + tea wisdom + community wisdom + achievement wisdom
        const teaWisdom = params.teaWisdomBonus || 0;
        const houseWisdom = params.houseWisdomBonus || 0;
        const communityWisdom = params.communityWisdomBonus || 0;
        const achievementWisdom = params.achievementWisdomBonus || 0;
        const equipmentExperience =
            params.equipmentExperience ??
            Math.max(0, params.experienceBonus - houseWisdom - teaWisdom - communityWisdom - achievementWisdom);

        if (equipmentExperience > 0) {
            lines.push(
                `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.equipmentLabel')}</span> +${formatFixed(equipmentExperience, 1)}%</div>`
            );
            const expSlots = (params.slotBreakdown || []).filter((s) => s.experience > 0);
            for (const slot of expSlots) {
                const label =
                    slot.enhancementLevel > 0 ? `${slotName(slot)} +${slot.enhancementLevel}` : slotName(slot);
                lines.push(
                    `<div style="color: #ffdd88; font-size: 0.75em; padding-left: 20px;"><span style="color: #555;">└</span> ${label}: +${formatFixed(slot.experience, 1)}%</div>`
                );
            }
        }
        if (houseWisdom > 0) {
            lines.push(
                `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.houseRoomsWisdomLabel')}</span> +${formatFixed(houseWisdom, 1)}%</div>`
            );
        }
        if (communityWisdom > 0) {
            const wisdomLevel = params.communityWisdomLevel || 0;
            lines.push(
                `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.communityWisdomLabel', { level: wisdomLevel })}</span> +${formatFixed(communityWisdom, 1)}%</div>`
            );
        }
        if (teaWisdom > 0) {
            lines.push(
                `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.wisdomTeaLabel')}</span> +${formatFixed(teaWisdom, 1)}%</div>`
            );
        }
        if (achievementWisdom > 0) {
            lines.push(
                `<div style="color: #ffdd88; font-size: 0.8em; padding-left: 10px;"><span style="color: #666;">${t('enhancementDisplay.achievementLabel')}</span> +${formatFixed(achievementWisdom, 1)}%</div>`
            );
        }
        lines.push('</div>');
    }
    lines.push('</div>');

    lines.push('</div>'); // Close grid
    lines.push('</div>'); // Close stats section

    // Costs by level table for all 20 levels
    const costsByLevelHTML = generateCostsByLevelTable(
        panel,
        params,
        itemDetails,
        protectFromLevel,
        enhancementCosts,
        protectionItemHrid,
        perActionTime
    );
    lines.push(costsByLevelHTML);

    // Materials cost section (if enhancement costs exist) - just show per-attempt materials
    if (enhancementCosts && enhancementCosts.length > 0) {
        lines.push('<div style="margin-top: 12px; background: rgba(0,0,0,0.2); padding: 8px; border-radius: 4px;">');
        lines.push(
            `<div style="color: #ffa500; font-weight: bold; margin-bottom: 6px; font-size: 0.95em;">${t('enhancementDisplay.materialsPerAttemptHeader')}</div>`
        );

        // Get game data for item names
        const gameData = dataManager.getInitClientData();

        // Materials per attempt with pricing
        enhancementCosts.forEach((cost) => {
            const itemDetail = gameData.itemDetailMap[cost.itemHrid];
            const itemName = itemDetail ? getItemName(cost.itemHrid, itemDetail.name) : cost.itemHrid;

            // Get price
            let itemPrice = 0;
            let itemIsOutlier = false;
            if (cost.itemHrid === '/items/coin') {
                itemPrice = 1;
            } else {
                const priceInfo = getItemPriceOutlierInfo(cost.itemHrid, { mode: 'ask' });
                if (priceInfo.value) {
                    itemPrice = priceInfo.value;
                    itemIsOutlier = priceInfo.isOutlier;
                } else {
                    itemPrice = itemDetail?.sellPrice || 0;
                }
            }

            const totalCost = cost.count * itemPrice;
            const formattedCount = Number.isInteger(cost.count)
                ? cost.count.toLocaleString()
                : cost.count.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            lines.push(
                `<div style="font-size: 0.85em; color: #ccc;">${formattedCount}× ${itemName} <span style="color: #888;">(@${itemPrice.toLocaleString()} → ${totalCost.toLocaleString()})</span>${buildOutlierPriceWarningIcon(itemIsOutlier)}</div>`
            );
        });

        // Show protection item cost if protection is active (level 2+) AND item is equipped
        if (protectFromLevel >= 2) {
            if (protectionItemHrid) {
                const protectionItemDetail = gameData.itemDetailMap[protectionItemHrid];
                const protectionItemName = getItemName(
                    protectionItemHrid,
                    protectionItemDetail?.name || protectionItemHrid
                );

                // Get protection item price
                let protectionPrice = 0;
                let protectionIsOutlier = false;
                const protectionPriceInfo = getItemPriceOutlierInfo(protectionItemHrid, { mode: 'ask' });
                if (protectionPriceInfo.value) {
                    protectionPrice = protectionPriceInfo.value;
                    protectionIsOutlier = protectionPriceInfo.isOutlier;
                } else {
                    protectionPrice = protectionItemDetail?.sellPrice || 0;
                }

                lines.push(
                    `<div style="font-size: 0.85em; color: #ffa500; margin-top: 4px;">1× ${protectionItemName} <span style="color: #888;">${t('enhancementDisplay.ifUsedSuffix')} (@${protectionPrice.toLocaleString()})</span>${buildOutlierPriceWarningIcon(protectionIsOutlier)}</div>`
                );
            }
        }

        lines.push('</div>');
    }

    // Footer notes
    lines.push('<div style="margin-top: 8px; color: #666; font-size: 0.75em; line-height: 1.3;">');

    // Only show protection note if actually using protection
    if (protectFromLevel >= 2) {
        lines.push(t('enhancementDisplay.protectionActiveNote', { level: protectFromLevel }));
    } else {
        lines.push(t('enhancementDisplay.noProtectionNote'));
    }

    lines.push(t('enhancementDisplay.statisticalAveragesNote'));

    lines.push(
        t('enhancementDisplay.actionTimeNote', {
            time: formatFixed(perActionTime, 2),
            percent: formatFixed(speedBreakdown.total * 100, 1),
        })
    );
    lines.push('</div>');

    lines.push('</div>'); // Close targets section
    lines.push('</div>'); // Close main container

    return lines.join('');
}

/**
 * Find the "Current Action" tab button (cached on panel for performance)
 * @param {HTMLElement} panel - Enhancement panel element
 * @returns {HTMLButtonElement|null} Current Action tab button or null
 */
function findCurrentActionTab(panel) {
    // Check if we already cached it
    if (panel._cachedCurrentActionTab) {
        return panel._cachedCurrentActionTab;
    }

    // Walk up the DOM to find tab buttons (only once per panel)
    let current = panel;
    let depth = 0;
    const maxDepth = 5;

    while (current && depth < maxDepth) {
        const buttons = Array.from(current.querySelectorAll('button[role="tab"]'));
        const currentActionTabLabels = getCurrentActionTabLabels();
        const currentActionTab = buttons.find((btn) => currentActionTabLabels.has(btn.textContent.trim()));

        if (currentActionTab) {
            // Cache it on the panel for future lookups
            panel._cachedCurrentActionTab = currentActionTab;
            return currentActionTab;
        }

        current = current.parentElement;
        depth++;
    }

    return null;
}

/**
 * Inject enhancement display into panel
 * @param {HTMLElement} panel - Action panel element
 * @param {string} html - HTML to inject
 */
function injectDisplay(panel, html) {
    // CRITICAL: Final safety check - verify we're on Enhance tab before injecting
    // This prevents the calculator from appearing on Current Action tab due to race conditions
    const currentActionTab = findCurrentActionTab(panel);
    if (currentActionTab) {
        // Check if Current Action tab is active
        if (
            currentActionTab.getAttribute('aria-selected') === 'true' ||
            currentActionTab.classList.contains('Mui-selected') ||
            currentActionTab.getAttribute('tabindex') === '0'
        ) {
            // Current Action tab is active, don't inject calculator
            return;
        }
    }

    // Save scroll position and expand state before removing existing display
    let savedScrollTop = 0;
    const expandedSections = new Set();
    const existing = panel.querySelector('#mwi-enhancement-stats');
    if (existing) {
        const scrollContainer = existing.querySelector('#mwi-enhancement-table-scroll');
        if (scrollContainer) {
            savedScrollTop = scrollContainer.scrollTop;
        }
        existing.querySelectorAll('.mwi-enh-toggle').forEach((toggle) => {
            const target = existing.querySelector(`#${toggle.dataset.target}`);
            if (target && target.style.display !== 'none') {
                expandedSections.add(toggle.dataset.target);
            }
        });
        existing.remove();
    }

    // Create container
    const container = document.createElement('div');
    container.id = 'mwi-enhancement-stats';
    container.innerHTML = html;

    // For enhancing panels: append to the end of the panel
    // For regular action panels: insert after drop table or exp gain
    const dropTable = panel.querySelector('div.SkillActionDetail_dropTable__3ViVp');
    const expGain = panel.querySelector('div.SkillActionDetail_expGain__F5xHu');

    if (dropTable || expGain) {
        // Regular action panel - insert after drop table or exp gain
        const insertAfter = dropTable || expGain;
        insertAfter.parentNode.insertBefore(container, insertAfter.nextSibling);
    } else {
        // Enhancing panel - append to end
        panel.appendChild(container);
    }

    // Restore scroll position after DOM insertion
    if (savedScrollTop > 0) {
        const newScrollContainer = container.querySelector('#mwi-enhancement-table-scroll');
        if (newScrollContainer) {
            // Use requestAnimationFrame to ensure DOM is fully updated
            requestAnimationFrame(() => {
                newScrollContainer.scrollTop = savedScrollTop;
            });
        }
    }

    // Attach click-to-expand handlers for stat breakdowns
    container.querySelectorAll('.mwi-enh-toggle').forEach((toggle) => {
        toggle.addEventListener('click', () => {
            const target = container.querySelector(`#${toggle.dataset.target}`);
            if (!target) return;
            const arrow = toggle.querySelector('.mwi-enh-arrow');
            const isHidden = target.style.display === 'none';
            target.style.display = isHidden ? '' : 'none';
            if (arrow) arrow.textContent = isHidden ? '▾' : '▸';
        });
        // Restore previously expanded sections
        if (expandedSections.has(toggle.dataset.target)) {
            const target = container.querySelector(`#${toggle.dataset.target}`);
            if (target) {
                target.style.display = '';
                const arrow = toggle.querySelector('.mwi-enh-arrow');
                if (arrow) arrow.textContent = '▾';
            }
        }
    });

    // Attach event listener to expand costs table button
    const expandBtn = container.querySelector('#mwi-expand-costs-table-btn');
    if (expandBtn) {
        expandBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            showCostsTableModal(container);
        });
        expandBtn.addEventListener('mouseenter', () => {
            expandBtn.style.background = 'rgba(255, 0, 212, 0.2)';
            expandBtn.style.borderColor = '#ff00d4';
            expandBtn.style.color = '#ff00d4';
        });
        expandBtn.addEventListener('mouseleave', () => {
            expandBtn.style.background = 'rgba(0, 255, 234, 0.1)';
            expandBtn.style.borderColor = '#00ffe7';
            expandBtn.style.color = '#00ffe7';
        });
    }
}

/**
 * Show costs table in expanded modal overlay
 * @param {HTMLElement} container - Enhancement stats container with the table
 */
function showCostsTableModal(container) {
    // Clone the table and its container
    const tableScroll = container.querySelector('#mwi-enhancement-table-scroll');
    if (!tableScroll) return;

    const table = tableScroll.querySelector('table');
    if (!table) return;

    // Create backdrop
    const backdrop = document.createElement('div');
    backdrop.id = 'mwi-costs-table-backdrop';
    Object.assign(backdrop.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100%',
        height: '100%',
        background: 'rgba(0, 0, 0, 0.85)',
        zIndex: '10002',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backdropFilter: 'blur(4px)',
    });

    // Create modal
    const modal = document.createElement('div');
    modal.id = 'mwi-costs-table-modal';
    Object.assign(modal.style, {
        background: 'rgba(5, 5, 15, 0.98)',
        border: '2px solid #00ffe7',
        borderRadius: '12px',
        padding: '20px',
        minWidth: '800px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        overflow: 'auto',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.8)',
    });

    // Clone and style the table
    const clonedTable = table.cloneNode(true);
    clonedTable.style.fontSize = '1em'; // Larger font

    // Update all cell padding for better readability
    const cells = clonedTable.querySelectorAll('th, td');
    cells.forEach((cell) => {
        cell.style.padding = '8px 12px';
    });

    modal.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; border-bottom: 1px solid rgba(0, 255, 234, 0.4); padding-bottom: 10px;">
            <h2 style="margin: 0; color: #00ffe7; font-size: 20px;">${t('enhancementDisplay.costsModalTitle')}</h2>
            <button id="mwi-close-costs-modal" style="
                background: none;
                border: none;
                color: #e0f7ff;
                cursor: pointer;
                font-size: 28px;
                padding: 0 8px;
                line-height: 1;
                transition: all 0.15s ease;
            " title="${t('combatScore.closeTooltip')}">×</button>
        </div>
        <div style="color: #9b9bff; font-size: 0.9em; margin-bottom: 15px;">
            ${t('enhancementDisplay.costsModalSubtitle')}
        </div>
    `;

    modal.appendChild(clonedTable);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    // Close button handler
    const closeBtn = modal.querySelector('#mwi-close-costs-modal');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            backdrop.remove();
        });
        closeBtn.addEventListener('mouseenter', () => {
            closeBtn.style.color = '#ff0055';
        });
        closeBtn.addEventListener('mouseleave', () => {
            closeBtn.style.color = '#e0f7ff';
        });
    }

    // Backdrop click to close
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
            backdrop.remove();
        }
    });

    // ESC key to close
    const escHandler = (e) => {
        if (e.key === 'Escape') {
            backdrop.remove();
            document.removeEventListener('keydown', escHandler);
        }
    };
    document.addEventListener('keydown', escHandler);

    // Remove ESC listener when backdrop is removed
    const observer = createMutationWatcher(
        document.body,
        () => {
            if (!document.body.contains(backdrop)) {
                document.removeEventListener('keydown', escHandler);
                observer();
            }
        },
        { childList: true }
    );
}
