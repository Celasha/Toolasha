/**
 * Profit Display Functions
 *
 * Handles displaying profit calculations in action panels for:
 * - Gathering actions (Foraging, Woodcutting, Milking)
 * - Production actions (Brewing, Cooking, Crafting, Tailoring, Cheesesmithing)
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import { calculateGatheringProfit } from './gathering-profit.js';
import { calculateProductionProfit } from './production-profit.js';
import { formatWithSeparator, formatPercentage, formatLargeNumber, formatFixed } from '../../utils/formatters.js';
import { createCollapsibleSection } from '../../utils/ui-components.js';
import { compactActionPanelSection } from './production-tools-layout.js';
import { findActionInput, attachInputListeners } from '../../utils/action-panel-helper.js';
import {
    calculateProfitPerAction,
    calculateProductionActionTotalsFromBase,
    calculateGatheringActionTotalsFromBase,
} from '../../utils/profit-helpers.js';
import { MARKET_TAX } from '../../utils/profit-constants.js';
import { getItemName } from '../../utils/game-i18n.js';
import loadoutState from '../../core/loadout-state.js';
import scrollSimulator from '../combat/scroll-simulator.js';
import { scrollSpriteHtml } from './scroll-sprite.js';

const getMissingPriceIndicator = (isMissing) => (isMissing ? ' ⚠' : '');

/**
 * Build the Market Tax line/section text, branching on excludeSellTax so "producing for personal
 * use" reads as a deliberate state rather than a missing-price/zero-value glitch.
 * @param {boolean} excludeSellTax
 * @param {boolean} missing
 * @param {number} amount
 * @param {string} suffix - e.g. t('profitDisplay.hrSuffix') or actionSuffix
 * @param {boolean} [estimated=false]
 * @returns {{line: string, section: string}}
 */
export function formatMarketTaxText(excludeSellTax, missing, amount, suffix, estimated = false) {
    if (excludeSellTax) {
        return {
            line: t('profitDisplay.marketTaxExcludedLine'),
            section: t('profitDisplay.marketTaxExcludedSectionTitle'),
        };
    }
    const label = missing ? '-- ⚠' : `${formatLargeNumber(amount)}${suffix}${estimated ? ' ⚠' : ''}`;
    return marketTaxText(label);
}

function marketTaxText(label) {
    return {
        line: t('profitDisplay.marketTaxLine', { pct: MARKET_TAX * 100, label }),
        section: t('profitDisplay.marketTaxSectionTitle', { label, pct: MARKET_TAX * 100 }),
    };
}

/**
 * Build the "sell tax excluded" warning line shown under Net Profit when the toggle is active, so
 * it's visible even to someone who opens the detail panel without noticing the toggle's state.
 * @returns {HTMLElement}
 */
function buildSellTaxExcludedWarning() {
    const warning = document.createElement('div');
    warning.style.cssText = `
        color: ${config.COLOR_WARNING};
        font-size: 0.85em;
        margin-bottom: 8px;
    `;
    warning.textContent = t('profitDisplay.sellTaxExcludedWarning');
    return warning;
}

function getAutomaticLoadoutLabel(actionTypeHrid) {
    if (!actionTypeHrid || !config.getSetting('loadoutSnapshot')) return t('profitDisplay.equippedLabel');
    const selection = loadoutState.findSnapshotSelectionForActionType(actionTypeHrid);
    if (selection.status === 'usable') {
        return t('profitDisplay.loadoutLabelDefault', {
            name: selection.snapshot.name,
            isDefault: selection.snapshot.isDefault,
        });
    }
    if (selection.status === 'unavailable') {
        return t('profitDisplay.loadoutUnavailable', {
            name: selection.snapshot.name || t('profitDisplay.genericLoadoutName'),
        });
    }
    return t('profitDisplay.equippedLabel');
}
export const formatMissingLabel = (isMissing, value) => (isMissing ? '-- ⚠' : value);

export const getBonusDropPerHourTotals = (drop, efficiencyMultiplier = 1) => ({
    dropsPerHour: drop.dropsPerHour * efficiencyMultiplier,
    revenuePerHour: drop.revenuePerHour * efficiencyMultiplier,
});

export const getBonusDropTotalsForActions = (drop, actionsCount, actionsPerHour) => {
    const dropsPerAction = drop.dropsPerAction ?? drop.dropsPerHour / actionsPerHour;
    const revenuePerAction = drop.revenuePerAction ?? drop.revenuePerHour / actionsPerHour;

    return {
        totalDrops: dropsPerAction * actionsCount,
        totalRevenue: revenuePerAction * actionsCount,
    };
};
const formatRareFindBonusSummary = (bonusRevenue) => {
    const rareFindBonus = bonusRevenue?.rareFindBonus || 0;
    return t('profitDisplay.rareFindBonusSummary', { value: formatFixed(rareFindBonus, 2) });
};

function appendDetailLine(parent, text) {
    const line = document.createElement('div');
    line.style.marginLeft = '8px';
    line.textContent = text;
    parent.appendChild(line);
}

function appendDetailSection(parent, title, content) {
    parent.appendChild(createCollapsibleSection('', title, null, content, false, 1));
}

function revenueSection(revenueLabel) {
    const revenueDiv = document.createElement('div');
    revenueDiv.innerHTML = `<div style="font-weight: 500; color: ${config.COLOR_TOOLTIP_PROFIT}; margin-bottom: 4px;">${t('profitDisplay.revenueHeader', { label: revenueLabel })}</div>`;
    return revenueDiv;
}

function costsSection(costsLabel) {
    const costsDiv = document.createElement('div');
    costsDiv.innerHTML = `<div style="font-weight: 500; color: ${config.COLOR_TOOLTIP_LOSS}; margin-top: 12px; margin-bottom: 4px;">${t('profitDisplay.costsHeader', { label: costsLabel })}</div>`;
    return costsDiv;
}

function unitSuffix(unit) {
    if (unit === 'action') return t('profitDisplay.actionSuffix');
    if (unit === 'hour') return t('profitDisplay.hrSuffix');
    return '';
}

function formatRevenue(value, unit) {
    const amount = unit === 'action' ? formatPerAction(value) : formatLargeNumber(Math.round(value));
    return amount + unitSuffix(unit);
}

function subtotalLabel(value, unit, missing) {
    // Hourly headings retain the unit even when prices are unavailable.
    if (missing) return '-- ⚠' + (unit === 'hour' ? unitSuffix(unit) : '');
    return formatRevenue(value, unit);
}

function appendTax(costsDiv, profitData, flags, amount, unit) {
    const { excludeSellTax } = profitData;
    const { revenueMissing, revenueEstimated } = flags;
    const suffix = unitSuffix(unit);
    const tax =
        unit === 'action' && !excludeSellTax && !revenueMissing
            ? marketTaxText(formatPerAction(amount) + suffix + getMissingPriceIndicator(revenueEstimated))
            : formatMarketTaxText(excludeSellTax, revenueMissing, amount, suffix, revenueEstimated);
    const content = document.createElement('div');
    appendDetailLine(content, tax.line);
    appendDetailSection(costsDiv, tax.section, content);
}

function appendNetProfit(topLevelContent, profitData, { netMissing }, profit, value) {
    const profitColor = netMissing ? config.SCRIPT_COLOR_ALERT : profit >= 0 ? '#4ade80' : config.COLOR_LOSS;
    const netProfitLine = document.createElement('div');
    netProfitLine.style.cssText = `
        font-weight: 500;
        color: ${profitColor};
        margin-bottom: 8px;
    `;
    netProfitLine.textContent = t('profitDisplay.netProfitLine', { value: formatMissingLabel(netMissing, value) });
    topLevelContent.appendChild(netProfitLine);
    if (profitData.excludeSellTax) {
        topLevelContent.appendChild(buildSellTaxExcludedWarning());
    }
}

function hourlyProfitLabel(profit, profitPerDay, estimated = false) {
    const warning = getMissingPriceIndicator(estimated);
    return t('profitDisplay.perHourPerDay', {
        perHour: formatRevenue(profit, 'hour') + warning,
        perDay: formatLargeNumber(profitPerDay) + t('profitDisplay.daySuffix') + warning,
    });
}

function appendHourlyBreakdown(topLevelContent, detailsContent, profitData, actionType) {
    const pricingMode = profitData.pricingMode || 'hybrid';
    const modeLabel = config.getPricingModeLabel(pricingMode);

    const modeDiv = document.createElement('div');
    modeDiv.style.cssText = `
        margin-bottom: 8px;
        color: #888;
        font-size: 0.85em;
    `;
    const loadoutLabel = getAutomaticLoadoutLabel(actionType);
    modeDiv.textContent = t('profitDisplay.pricingModeLine', { mode: modeLabel, loadout: loadoutLabel });
    topLevelContent.appendChild(modeDiv);

    const detailedBreakdownSection = createCollapsibleSection(
        '📊',
        t('profitDisplay.perHourBreakdownTitle'),
        null,
        detailsContent,
        false,
        0
    );

    topLevelContent.appendChild(detailedBreakdownSection);
}

function buildQuantityBreakdown(detailsContent, profitData, flags, actionsCount, totalProfit, revenue, costs) {
    const topLevelContent = document.createElement('div');
    appendNetProfit(
        topLevelContent,
        profitData,
        flags,
        totalProfit,
        formatLargeNumber(totalProfit) + getMissingPriceIndicator(flags.netEstimated)
    );
    appendDetailSection(topLevelContent, t('profitDisplay.revenueCostsSummary', { revenue, costs }), detailsContent);
    const mainSection = createCollapsibleSection(
        '📋',
        t('profitDisplay.actionsCountBreakdownTitle', { count: formatWithSeparator(actionsCount) }),
        null,
        topLevelContent,
        false,
        0
    );
    mainSection.className = 'mwi-collapsible-section mwi-actions-breakdown';

    return mainSection;
}

function perActionSection(detailsContent, profitData, flags, profitPerAction, revenue, costs) {
    const topLevelContent = document.createElement('div');
    appendNetProfit(
        topLevelContent,
        profitData,
        flags,
        profitPerAction,
        formatRevenue(profitPerAction, 'action') + getMissingPriceIndicator(flags.netEstimated)
    );
    appendDetailSection(topLevelContent, t('profitDisplay.revenueCostsSummary', { revenue, costs }), detailsContent);
    return createCollapsibleSection('🔢', t('profitDisplay.perActionBreakdownTitle'), null, topLevelContent, false, 0);
}

function gatheringPriceFlags(profitData) {
    const baseMissing = profitData.baseOutputs?.some((output) => output.missingPrice || output.isOutlier) || false;
    const bonusMissing = profitData.bonusRevenue?.hasMissingPrices || false;
    const processingMissing =
        profitData.processingConversions?.some((conversion) => conversion.missingPrice || conversion.isOutlier) ||
        false;
    const primaryMissing = baseMissing || processingMissing;
    const revenueMissing = primaryMissing || bonusMissing;
    const drinkCostsMissing = profitData.drinkCosts?.some((drink) => drink.missingPrice) || false;
    const costsMissing = drinkCostsMissing || revenueMissing;
    const netMissing = profitData.hasMissingPrices || profitData.hasOutlierPrices;
    return { processingMissing, primaryMissing, revenueMissing, drinkCostsMissing, costsMissing, netMissing };
}

function productionPriceFlags(profitData) {
    const outputMissing = profitData.outputPriceMissing || false;
    const outputEstimated = profitData.outputPriceEstimated || false;
    const bonusMissing = profitData.bonusRevenue?.hasMissingPrices || false;
    const materialMissing =
        profitData.materialCosts?.some((material) => material.missingPrice || material.isOutlier) || false;
    const teaMissing = profitData.teaCosts?.some((tea) => tea.missingPrice || tea.isOutlier) || false;
    const revenueMissing = (outputMissing && !outputEstimated) || profitData.outputPriceOutlier || bonusMissing;
    const revenueEstimated = outputEstimated && !revenueMissing;
    const costsMissing = materialMissing || teaMissing || revenueMissing;
    const costsEstimated = revenueEstimated && !costsMissing;
    const netMissing = profitData.hasMissingPrices || profitData.hasOutlierPrices;
    const netEstimated = revenueEstimated && !netMissing;
    return {
        outputMissing,
        outputEstimated,
        materialMissing,
        drinkCostsMissing: teaMissing,
        revenueMissing,
        costsMissing,
        netMissing,
        revenueEstimated,
        costsEstimated,
        netEstimated,
    };
}

function appendGatheringOutputs(parent, data, flags, unit, actionsCount, processingRevenue) {
    const content = document.createElement('div');
    const suffix = unitSuffix(unit);
    const itemsUnit = unit === 'total' ? ' ' + t('profitDisplay.itemsUnit') : suffix;
    const count = (perHour, perAction) =>
        unit === 'hour' ? perHour : (perAction ?? perHour / data.actionsPerHour) * actionsCount;
    let baseRevenue = 0;
    for (const output of data.baseOutputs || []) {
        const amount = count(output.itemsPerHour, output.itemsPerAction);
        const revenue = count(output.revenuePerHour, output.revenuePerAction);
        baseRevenue += revenue;
        const decimals = unit === 'hour' && amount >= 1 ? 1 : 2;
        appendDetailLine(
            content,
            t('profitDisplay.baseOutputLine', {
                name: output.name,
                rate: formatFixed(amount, decimals) + itemsUnit,
                price: formatWithSeparator(output.priceEach),
                missingNote: getMissingPriceIndicator(output.missingPrice || output.isOutlier),
                revenue: formatRevenue(revenue, unit),
            })
        );
    }

    const hasProcessing = data.processingConversions?.length > 0;
    if (hasProcessing) {
        const processing = document.createElement('div');
        for (const conversion of data.processingConversions) {
            const consumed = count(conversion.rawConsumedPerHour, conversion.rawConsumedPerAction);
            const produced = count(conversion.conversionsPerHour, conversion.conversionsPerAction);
            const missingNote = getMissingPriceIndicator(conversion.missingPrice || conversion.isOutlier);
            appendDetailLine(
                processing,
                t('profitDisplay.processingConsumedLine', {
                    item: conversion.rawItem,
                    rate: formatFixed(consumed, 2) + itemsUnit,
                    price: formatWithSeparator(conversion.rawPriceEach),
                    missingNote,
                    revenue: formatRevenue(consumed * conversion.rawPriceEach, unit),
                })
            );
            appendDetailLine(
                processing,
                t('profitDisplay.processingProducedLine', {
                    item: conversion.processedItem,
                    rate: formatFixed(produced, 2) + itemsUnit,
                    price: formatWithSeparator(conversion.processedPriceEach),
                    missingNote,
                    revenue: formatRevenue(produced * conversion.processedPriceEach, unit),
                })
            );
        }
        const rounded = Math.round(processingRevenue);
        const sign = (unit === 'hour' ? rounded : processingRevenue) >= 0 ? '+' : '-';
        const amount =
            unit === 'action' ? formatPerAction(Math.abs(processingRevenue)) : formatLargeNumber(Math.abs(rounded));
        const net = formatMissingLabel(flags.processingMissing, sign + amount) + suffix;
        appendDetailSection(
            content,
            t('profitDisplay.processingSectionTitle', {
                pct: formatPercentage(data.processingBonus || 0, 1),
                net,
            }),
            processing
        );
    }
    appendDetailSection(
        parent,
        t('profitDisplay.primaryOutputsHeaderGathering', {
            label: subtotalLabel((baseRevenue || 0) + processingRevenue, unit, flags.primaryMissing),
            count: (data.baseOutputs?.length || 0) + (hasProcessing ? 1 : 0),
        }),
        content
    );
}

function appendProductionOutputs(parent, data, flags, unit, { baseItems, baseRevenue, gourmetItems, gourmetRevenue }) {
    const content = document.createElement('div');
    const suffix = unit === 'total' ? ' ' + t('profitDisplay.itemsUnit') : unitSuffix(unit);
    const common = {
        name: data.itemName,
        price: formatWithSeparator(Math.round(data.outputPrice)),
        missingNote: getMissingPriceIndicator(flags.outputMissing || flags.outputEstimated),
    };
    appendDetailLine(
        content,
        t('profitDisplay.baseOutputLine', {
            ...common,
            rate: formatFixed(baseItems, 2) + suffix,
            revenue: formatRevenue(baseRevenue, unit),
        })
    );
    const pct = formatPercentage(data.gourmetBonus, 1);
    if ((unit === 'hour' ? gourmetItems : data.gourmetBonus) > 0) {
        appendDetailLine(
            content,
            t('profitDisplay.gourmetOutputLinePlus', {
                ...common,
                pct,
                rate: formatFixed(gourmetItems, 2) + suffix,
                revenue: formatRevenue(gourmetRevenue, unit),
            })
        );
    }
    const primaryRevenue = baseRevenue + gourmetRevenue;
    // The hourly header hides missing quotes, including estimates.
    const label =
        unit === 'hour'
            ? subtotalLabel(primaryRevenue, unit, flags.outputMissing)
            : formatMissingLabel(
                  flags.outputMissing && !flags.outputEstimated,
                  formatRevenue(primaryRevenue, unit) + getMissingPriceIndicator(flags.outputEstimated)
              );
    const gourmetSuffix = data.gourmetBonus > 0 ? t('profitDisplay.gourmetSuffixParen', { pct }) : '';
    appendDetailSection(parent, t('profitDisplay.primaryOutputsHeaderProduction', { label, gourmetSuffix }), content);
}

function appendProsperity(parent, data, coins, unit) {
    if (!(coins > 0)) return;
    const content = document.createElement('div');
    const line = t('profitDisplay.prosperityCoinsLine', {
        pct: formatPercentage(data.prosperity, 1),
        revenue: formatRevenue(coins, unit),
    });
    appendDetailLine(content, line);
    parent.appendChild(content);
}

function productionDropTotals(drop, count, actionsPerHour) {
    const drops = drop.dropsPerAction ?? calculateProfitPerAction(drop.dropsPerHour, actionsPerHour);
    const revenue = drop.revenuePerAction ?? calculateProfitPerAction(drop.revenuePerHour, actionsPerHour);
    return { totalDrops: drops * count, totalRevenue: revenue * count };
}

function appendBonusDrops(parent, data, unit, actionsCount, totalsForCount) {
    const bonus = data.bonusRevenue;
    if (!bonus?.bonusDrops?.length) return;
    const suffix = unit === 'total' ? ' ' + t('profitDisplay.dropsUnit') : unitSuffix(unit);
    for (const type of ['essence', 'rare_find']) {
        const drops = bonus.bonusDrops.filter((drop) => drop.type === type);
        if (!drops.length) continue;
        const content = document.createElement('div');
        let revenue = 0;
        for (const drop of drops) {
            let amount;
            let value;
            if (unit === 'total') {
                const totals = totalsForCount(drop, actionsCount, data.actionsPerHour);
                amount = totals.totalDrops;
                value = totals.totalRevenue;
            } else {
                // Bonus drops are based on base actions/hour. Apply efficiency before converting units.
                const hourly = getBonusDropPerHourTotals(drop, data.efficiencyMultiplier || 1);
                const divisor = unit === 'action' ? data.actionsPerHour : 1;
                amount = hourly.dropsPerHour / divisor;
                value = hourly.revenuePerHour / divisor;
            }
            revenue += value;
            const decimals = unit === 'action' ? 4 : unit === 'hour' && amount >= 1 ? 1 : 2;
            appendDetailLine(
                content,
                t('profitDisplay.dropLine', {
                    itemName: drop.itemName,
                    rate: formatFixed(amount, decimals) + suffix,
                    pct: formatPercentage(drop.dropRate, drop.dropRate < 0.01 ? 3 : 2),
                    revenue: formatRevenue(value, unit),
                })
            );
        }
        const label = subtotalLabel(revenue, unit, bonus.hasMissingPrices);
        const count = drops.length;
        const title =
            type === 'essence'
                ? t('profitDisplay.essenceDropsHeader', {
                      label,
                      count,
                      pct: formatFixed(bonus.essenceFindBonus || 0, 2),
                  })
                : t('profitDisplay.rareFindsHeader', { label, count, summary: formatRareFindBonusSummary(bonus) });
        appendDetailSection(parent, title, content);
    }
}

const profitListeners = new WeakMap();

function removePreviousProfit(panel, id) {
    profitListeners.get(panel)?.();
    profitListeners.delete(panel);
    const existingProfit = panel.querySelector('#' + id);
    const openSectionTitles = new Set();
    if (existingProfit) {
        existingProfit.querySelectorAll('.mwi-section-header').forEach((header) => {
            const content = header.parentElement.querySelector('.mwi-section-content');
            if (content?.style.display === 'block') {
                const label = header.querySelector('span:last-child');
                if (label) openSectionTitles.add(label.textContent.trim());
            }
        });
        existingProfit.remove();
    }
    return openSectionTitles;
}

function insertProfitSection(panel, profitSection, dropTableSelector, openSectionTitles) {
    let insertionPoint = panel.querySelector('.mwi-collapsible-section');
    if (insertionPoint) {
        // Insert after last collapsible section
        while (
            insertionPoint.nextElementSibling &&
            insertionPoint.nextElementSibling.className === 'mwi-collapsible-section'
        ) {
            insertionPoint = insertionPoint.nextElementSibling;
        }
        insertionPoint.insertAdjacentElement('afterend', profitSection);
    } else {
        // Fallback: insert after drop table
        const dropTableElement = panel.querySelector(dropTableSelector);
        if (dropTableElement) {
            dropTableElement.parentNode.insertBefore(profitSection, dropTableElement.nextSibling);
        } else {
            panel.appendChild(profitSection);
        }
    }

    // Restore any sections the user had previously opened
    if (openSectionTitles.size > 0) {
        profitSection.querySelectorAll('.mwi-section-header').forEach((header) => {
            const label = header.querySelector('span:last-child');
            const title = label?.textContent.trim();
            if (label && openSectionTitles.has(title)) {
                header.click();
            }
        });
    }
}

function gatheringTotals(profitData, actionsCount) {
    return calculateGatheringActionTotalsFromBase({
        actionsCount,
        actionsPerHour: profitData.actionsPerHour,
        baseOutputs: profitData.baseOutputs,
        bonusDrops: profitData.bonusRevenue?.bonusDrops || [],
        processingRevenueBonusPerAction: profitData.processingRevenueBonusPerAction,
        drinkCostPerHour: profitData.drinkCostPerHour,
        efficiencyMultiplier: profitData.efficiencyMultiplier || 1,
        excludeSellTax: profitData.excludeSellTax,
    });
}

function productionTotals(profitData, actionsCount) {
    return calculateProductionActionTotalsFromBase({
        actionsCount,
        actionsPerHour: profitData.actionsPerHour,
        outputAmount: profitData.outputAmount || 1,
        outputPrice: profitData.outputPrice,
        gourmetBonus: profitData.gourmetBonus || 0,
        prosperityCoinsPerAction: profitData.prosperityCoinsPerAction || 0,
        bonusDrops: profitData.bonusRevenue?.bonusDrops || [],
        materialCosts: profitData.materialCosts,
        totalTeaCostPerHour: profitData.totalTeaCostPerHour,
        efficiencyMultiplier: profitData.efficiencyMultiplier || 1,
        excludeSellTax: profitData.excludeSellTax,
    });
}

function mountProfitSection(
    panel,
    topLevelContent,
    profitData,
    flags,
    { actionHrid, actionType, id, dropTableSelector, openSectionTitles, getTotals, buildBreakdown }
) {
    const base = formatMissingLabel(
        flags.netMissing,
        hourlyProfitLabel(Math.round(profitData.profitPerHour), Math.round(profitData.profitPerDay))
    );
    const summary = formatMissingLabel(flags.netMissing, t('profitDisplay.totalProfitSummary', { base, value: '0' }));
    const profitSection = compactActionPanelSection(
        createCollapsibleSection('💰', t('profitDisplay.profitabilityTitle'), summary, topLevelContent, false, 0)
    );
    profitSection.id = id;
    profitSection.setAttribute('data-mwi-profit-display', 'true');
    profitSection.dataset.mwiActionHrid = actionHrid;
    profitSection.dataset.mwiActionType = actionType;

    const inputField = findActionInput(panel);
    if (inputField) {
        const summaryDiv = profitSection.querySelector('.mwi-section-header + div');
        const refresh = (count) => {
            topLevelContent.querySelector('.mwi-actions-breakdown')?.remove();
            const totals = count > 0 ? getTotals(profitData, count) : null;
            if (totals) topLevelContent.appendChild(buildBreakdown(profitData, count, flags, totals));
            if (!summaryDiv) return;
            let value = '0';
            if (flags.netMissing) value = '-- ⚠';
            else if (inputField.value === '∞') value = '∞';
            else if (totals) value = formatLargeNumber(Math.round(totals.totalProfit));
            summaryDiv.textContent = t('profitDisplay.totalProfitSummary', { base, value });
        };
        refresh(parseInt(inputField.value) || 0);
        profitListeners.set(
            panel,
            attachInputListeners(panel, inputField, (count) => {
                if (panel.contains(profitSection)) refresh(count);
            })
        );
    }
    insertProfitSection(panel, profitSection, dropTableSelector, openSectionTitles);
}

function appendModifiers(detailsContent, profitData, actionType, gathering) {
    const details = gathering ? profitData.details : profitData;
    const modifierSummaryParts = [];
    const modifierSubSections = [];

    const makeModifierSection = (title, total, rows) => {
        const content = document.createElement('div');
        for (const row of rows) {
            const line = document.createElement('div');
            line.innerHTML = row;
            content.appendChild(line);
        }
        return createCollapsibleSection(
            null,
            t('profitDisplay.modifierSectionTitle', { title, total }),
            null,
            content,
            false,
            1
        );
    };

    function addRow(rows, amount, label, buff) {
        if (!(amount > 0)) return;
        const icon = buff && dataManager.isBuffBeingSimulated(actionType, buff) ? scrollSpriteHtml(buff) : '';
        rows.push(t('profitDisplay.modifierRow', { icon, value: formatFixed(amount, 2), label }));
    }
    function equipmentRow(item) {
        const enh = item.enhancementLevel > 0 ? ` +${item.enhancementLevel}` : '';
        return `+${formatFixed(item.value, 2)}% ${getItemName(item.itemHrid, item.name)}${enh}`;
    }
    const effRows = [];
    if (details.levelEfficiency > 0) {
        const value = gathering ? formatFixed(details.levelEfficiency, 2) : details.levelEfficiency;
        effRows.push(
            t('profitDisplay.modifierRow', { icon: '', value, label: t('profitDisplay.levelAdvantageLabel') })
        );
    }
    addRow(effRows, details.houseEfficiency, t('profitDisplay.houseRoomLabel'));
    addRow(effRows, details.teaEfficiency, t('profitDisplay.teaLabel'));
    if (details.equipmentEfficiencyItems?.length) {
        for (const item of details.equipmentEfficiencyItems) effRows.push(equipmentRow(item));
    } else addRow(effRows, details.equipmentEfficiency, t('profitDisplay.equipmentLabel'));
    addRow(effRows, details.communityEfficiency, t('profitDisplay.communityBuffLabel'));
    addRow(effRows, details.achievementEfficiency, t('profitDisplay.achievementLabel'));
    addRow(effRows, details.personalEfficiency, t('profitDisplay.scrollOfEfficiencyLabel'), '/buff_types/efficiency');
    if (effRows.length > 0) {
        const value = formatFixed(profitData.totalEfficiency, 2);
        modifierSummaryParts.push(t('profitDisplay.modifierSummaryEff', { value }));
        modifierSubSections.push(makeModifierSection(t('profitDisplay.efficiencyLabel'), value + '%', effRows));
    }
    if (gathering && profitData.gatheringQuantity > 0) {
        const rows = [];
        addRow(rows, details.communityBuffQuantity * 100, t('profitDisplay.communityBuffLabel'));
        addRow(rows, details.gatheringTeaBonus * 100, t('profitDisplay.teaLabel'));
        addRow(rows, details.achievementGathering * 100, t('profitDisplay.achievementLabel'));
        addRow(
            rows,
            details.personalGathering * 100,
            t('profitDisplay.scrollOfGatheringLabel'),
            '/buff_types/gathering'
        );
        const value = formatFixed(profitData.gatheringQuantity * 100, 2);
        modifierSummaryParts.push(t('profitDisplay.modifierSummaryGather', { value }));
        modifierSubSections.push(makeModifierSection(t('profitDisplay.gatheringQuantityLabel'), value + '%', rows));
    }
    const rareFindBonus = profitData.bonusRevenue?.rareFindBonus || 0;
    if (rareFindBonus > 0) {
        const rare = profitData.bonusRevenue.rareFindBreakdown || {};
        const rows = (rare.equipmentItems || []).map(equipmentRow);
        addRow(rows, rare.house, t('profitDisplay.houseRoomsPluralLabel'));
        addRow(rows, rare.achievement, t('profitDisplay.achievementLabel'));
        addRow(rows, rare.personal, t('profitDisplay.scrollOfRareFindLabel'), '/buff_types/rare_find');
        if (gathering) addRow(rows, rare.guild, t('profitDisplay.guildShrineLabel'));
        const value = formatFixed(rareFindBonus, 2);
        modifierSummaryParts.push(t('profitDisplay.modifierSummaryRare', { value }));
        modifierSubSections.push(makeModifierSection(t('profitDisplay.rareFindLabel'), value + '%', rows));
    }
    function addBonus(title, summary, text) {
        const content = document.createElement('div');
        content.textContent = text;
        modifierSummaryParts.push(summary);
        modifierSubSections.push(createCollapsibleSection(null, title, null, content, false, 1));
    }
    if (!gathering && profitData.artisanBonus > 0) {
        const value = formatPercentage(profitData.artisanBonus, 1);
        addBonus(
            t('profitDisplay.artisanSectionTitle', { value }),
            t('profitDisplay.modifierSummaryArtisan', { value }),
            t('profitDisplay.artisanReductionSentence', { value })
        );
    }
    if (!gathering && profitData.gourmetBonus > 0) {
        const value = formatPercentage(profitData.gourmetBonus, 1);
        addBonus(
            t('profitDisplay.gourmetSectionTitle', { value }),
            t('profitDisplay.modifierSummaryGourmet', { value }),
            t('profitDisplay.gourmetBonusSentence', { value })
        );
    }
    if (modifierSubSections.length > 0) {
        const modifierContent = document.createElement('div');
        for (const sub of modifierSubSections) {
            modifierContent.appendChild(sub);
        }
        const modifiersSection = createCollapsibleSection(
            '⚙️',
            t('profitDisplay.modifiersHeader'),
            modifierSummaryParts.join(' | '),
            modifierContent,
            false,
            0
        );
        detailsContent.appendChild(modifiersSection);
    }
}

function appendDrinkCosts(parent, drinks, unit, scale, total, missing) {
    const content = document.createElement('div');
    const suffix = unit === 'total' ? ' ' + t('profitDisplay.drinksUnit') : unitSuffix(unit);
    for (const drink of drinks || []) {
        const values = {
            name: drink.itemName ?? getItemName(drink.hrid, drink.name),
            rate: formatFixed(scale(drink.drinksPerHour), 2) + suffix,
            price: formatWithSeparator(drink.priceEach ?? Math.round(drink.pricePerDrink)),
            missingNote: getMissingPriceIndicator(drink.missingPrice || drink.isOutlier),
            revenue: formatRevenue(scale(drink.totalCost ?? drink.costPerHour), unit),
        };
        appendDetailLine(
            content,
            unit === 'action'
                ? t('profitDisplay.drinkCostLineEach', values)
                : t('profitDisplay.drinkCostLineNoEach', values)
        );
    }
    appendDetailSection(
        parent,
        t('profitDisplay.drinkCostsHeader', {
            label: subtotalLabel(total, unit, missing),
            count: drinks?.length || 0,
        }),
        content
    );
}

function appendMaterialCosts(parent, data, unit, scale, total, missing) {
    const content = document.createElement('div');
    const suffix = unit === 'total' ? ' ' + t('profitDisplay.itemsUnit') : unitSuffix(unit);
    for (const material of data.materialCosts || []) {
        let artisanNote = '';
        if (data.artisanBonus > 0 && material.baseAmount && material.amount !== material.baseAmount) {
            artisanNote = t('profitDisplay.artisanReductionNote', {
                baseAmount: formatFixed(scale(material.baseAmount), 2),
                pct: formatPercentage(data.artisanBonus, 1),
            });
        }
        appendDetailLine(
            content,
            t('profitDisplay.materialCostLine', {
                name: material.itemName,
                rate: formatFixed(scale(material.amount || 0), 2) + suffix,
                artisanNote,
                price: formatWithSeparator(Math.round(material.askPrice)),
                missingNote: getMissingPriceIndicator(material.missingPrice || material.isOutlier),
                customNote: material.customPrice ? ' *' : '',
                revenue: formatRevenue(scale(material.totalCost), unit),
            })
        );
    }
    appendDetailSection(
        parent,
        t('profitDisplay.materialCostsHeader', {
            label: subtotalLabel(total, unit, missing),
            count: data.materialCosts?.length || 0,
        }),
        content
    );
}

/**
 * Display gathering profit calculation in panel
 * @param {HTMLElement} panel - Action panel element
 * @param {string} actionHrid - Action HRID
 * @param {string} dropTableSelector - CSS selector for drop table element
 */
export async function displayGatheringProfit(panel, actionHrid, dropTableSelector) {
    if (!config.getSetting('actionPanel_showProfitDetail')) {
        return;
    }

    // Arm scroll simulation before calculations
    const gatheringActionType = dataManager.getActionDetails(actionHrid)?.type;
    dataManager.setScrollSimulation(
        gatheringActionType,
        scrollSimulator.getScrollSetForActionType(gatheringActionType)
    );

    const profitData = await calculateGatheringProfit(actionHrid);
    if (!profitData) {
        dataManager.clearScrollSimulation(gatheringActionType);
        console.error('❌ Gathering profit calculation failed for:', actionHrid);
        return;
    }

    const openSectionTitles = removePreviousProfit(panel, 'mwi-foraging-profit');
    const profit = Math.round(profitData.profitPerHour);
    const profitPerDay = Math.round(profitData.profitPerDay);
    const flags = gatheringPriceFlags(profitData);
    const { revenueMissing, costsMissing } = flags;
    const revenue = Math.round(profitData.revenuePerHour);
    const marketTax = Math.round(profitData.marketTax);
    const costs = Math.round(profitData.drinkCostPerHour + marketTax);

    const detailsContent = document.createElement('div');

    const revenueLabel = formatMissingLabel(
        revenueMissing,
        `${formatLargeNumber(revenue)}${t('profitDisplay.hrSuffix')}`
    );
    const revenueDiv = revenueSection(revenueLabel);

    appendGatheringOutputs(revenueDiv, profitData, flags, 'hour', 1, profitData.processingRevenueBonus || 0);
    appendBonusDrops(revenueDiv, profitData, 'hour');

    const costsLabel = formatMissingLabel(costsMissing, `${formatLargeNumber(costs)}${t('profitDisplay.hrSuffix')}`);
    const costsDiv = costsSection(costsLabel);

    appendDrinkCosts(
        costsDiv,
        profitData.drinkCosts,
        'hour',
        (value) => value,
        profitData.drinkCostPerHour,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, marketTax, 'hour');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);
    appendModifiers(detailsContent, profitData, gatheringActionType, true);

    const topLevelContent = document.createElement('div');
    topLevelContent.innerHTML = `
        <div style="margin-bottom: 4px;">${t('profitDisplay.actionsEfficiencyLine', {
            actions: `${formatFixed(profitData.actionsPerHour, 2)}${t('profitDisplay.hrSuffix')}`,
            efficiency: formatFixed(profitData.totalEfficiency, 2),
        })}</div>
    `;

    appendNetProfit(
        topLevelContent,
        profitData,
        flags,
        profit,
        hourlyProfitLabel(profit, profitPerDay, flags.netEstimated)
    );
    appendHourlyBreakdown(topLevelContent, detailsContent, profitData, gatheringActionType);

    topLevelContent.appendChild(buildGatheringPerActionBreakdown(profitData, flags));
    mountProfitSection(panel, topLevelContent, profitData, flags, {
        actionHrid,
        actionType: 'gathering',
        id: 'mwi-foraging-profit',
        dropTableSelector,
        openSectionTitles,
        getTotals: gatheringTotals,
        buildBreakdown: buildGatheringActionsBreakdown,
    });
    dataManager.clearScrollSimulation(gatheringActionType);
}

/**
 * Display production profit calculation in panel
 * @param {HTMLElement} panel - Action panel element
 * @param {string} actionHrid - Action HRID
 * @param {string} dropTableSelector - CSS selector for drop table element
 */
export async function displayProductionProfit(panel, actionHrid, dropTableSelector) {
    if (!config.getSetting('actionPanel_showProfitDetail')) {
        return;
    }

    // Arm scroll simulation before calculation
    const productionActionType = dataManager.getActionDetails(actionHrid)?.type;
    dataManager.setScrollSimulation(
        productionActionType,
        scrollSimulator.getScrollSetForActionType(productionActionType)
    );

    const profitData = await calculateProductionProfit(actionHrid);
    if (!profitData) {
        console.error('❌ Production profit calculation failed for:', actionHrid);
        return;
    }

    const requiredFields = [
        'profitPerHour',
        'profitPerDay',
        'itemsPerHour',
        'outputPrice',
        'marketTax',
        'gourmetBonusItems',
        'materialCostPerHour',
        'totalTeaCostPerHour',
        'actionsPerHour',
        'totalEfficiency',
        'levelEfficiency',
        'houseEfficiency',
        'teaEfficiency',
        'equipmentEfficiency',
        'artisanBonus',
        'gourmetBonus',
        'materialCosts',
        'teaCosts',
    ];

    const missingFields = requiredFields.filter((field) => profitData[field] === undefined);
    if (missingFields.length > 0) {
        console.error('❌ Production profit data missing required fields:', missingFields, 'for action:', actionHrid);
        return;
    }

    const openSectionTitles = removePreviousProfit(panel, 'mwi-production-profit');
    const profit = Math.round(profitData.profitPerHour);
    const profitPerDay = Math.round(profitData.profitPerDay);
    // Skip profit display entirely for untradable items (e.g. tailoring back slot items).
    // Action Speed & Time and Level Progress already cover these.
    const outputItemDetails = dataManager.getItemDetails(profitData.itemHrid);
    if (outputItemDetails && !outputItemDetails.isTradable) {
        return;
    }

    const flags = productionPriceFlags(profitData);
    const { revenueMissing, costsMissing, revenueEstimated, costsEstimated } = flags;
    const bonusRevenueTotal = profitData.bonusRevenue?.totalBonusRevenue || 0;
    const efficiencyMultiplier = profitData.efficiencyMultiplier || 1;
    const baseRevenue = profitData.itemsPerHour * profitData.outputPrice;
    const gourmetRevenue = profitData.gourmetBonusItems * profitData.outputPrice;
    const primaryRevenue = baseRevenue + gourmetRevenue;
    const prosperityCoins = profitData.prosperityCoinsPerHour || 0;
    const revenue = Math.round(primaryRevenue + bonusRevenueTotal * efficiencyMultiplier + prosperityCoins);
    const marketTax = Math.round(profitData.marketTax);
    const costs = Math.round(profitData.materialCostPerHour + profitData.totalTeaCostPerHour + marketTax);

    const detailsContent = document.createElement('div');

    const revenueLabel = revenueMissing
        ? '-- ⚠'
        : `${formatLargeNumber(revenue)}${t('profitDisplay.hrSuffix')}${revenueEstimated ? ' ⚠' : ''}`;
    const revenueDiv = revenueSection(revenueLabel);

    appendProductionOutputs(revenueDiv, profitData, flags, 'hour', {
        baseItems: profitData.itemsPerHour,
        baseRevenue,
        gourmetItems: profitData.gourmetBonusItems,
        gourmetRevenue,
    });

    appendBonusDrops(revenueDiv, profitData, 'hour');
    appendProsperity(revenueDiv, profitData, prosperityCoins, 'hour');

    const costsLabel = costsMissing
        ? '-- ⚠'
        : `${formatLargeNumber(costs)}${t('profitDisplay.hrSuffix')}${costsEstimated ? ' ⚠' : ''}`;
    const costsDiv = costsSection(costsLabel);

    appendMaterialCosts(
        costsDiv,
        profitData,
        'hour',
        (value) => value * profitData.actionsPerHour * efficiencyMultiplier,
        profitData.materialCostPerHour,
        flags.materialMissing
    );
    appendDrinkCosts(
        costsDiv,
        profitData.teaCosts,
        'hour',
        (value) => value,
        profitData.totalTeaCostPerHour,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, marketTax, 'hour');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);
    appendModifiers(detailsContent, profitData, productionActionType, false);

    const topLevelContent = document.createElement('div');
    const effectiveActionsPerHour = profitData.actionsPerHour * profitData.efficiencyMultiplier;
    topLevelContent.innerHTML = `
        <div style="margin-bottom: 4px;">${t('profitDisplay.actionsLine', {
            actions: `${formatFixed(effectiveActionsPerHour, 2)}${t('profitDisplay.hrSuffix')}`,
        })}</div>
    `;

    appendNetProfit(
        topLevelContent,
        profitData,
        flags,
        profit,
        hourlyProfitLabel(profit, profitPerDay, flags.netEstimated)
    );
    appendHourlyBreakdown(topLevelContent, detailsContent, profitData, productionActionType);

    topLevelContent.appendChild(buildProductionPerActionBreakdown(profitData, flags));
    mountProfitSection(panel, topLevelContent, profitData, flags, {
        actionHrid,
        actionType: 'production',
        id: 'mwi-production-profit',
        dropTableSelector,
        openSectionTitles,
        getTotals: productionTotals,
        buildBreakdown: buildProductionActionsBreakdown,
    });
    dataManager.clearScrollSimulation(productionActionType);
}

/**
 * Format a per-action value with appropriate decimal precision
 * @param {number} value - The per-action value
 * @returns {string} Formatted value
 */
function formatPerAction(value) {
    const abs = Math.abs(value);
    if (abs >= 1000) return formatLargeNumber(Math.round(value));
    if (abs === 0) return '0';
    return formatFixed(value, 2);
}

/**
 * Build "Per action breakdown" section for gathering actions
 * @param {Object} profitData - Profit calculation data
 * @param {Object} flags - Price warnings for this result
 * @returns {HTMLElement} Breakdown section element
 */
function buildGatheringPerActionBreakdown(profitData, flags) {
    const actionsPerHour = profitData.actionsPerHour;
    const { revenueMissing, costsMissing } = flags;

    const revenuePerHour = profitData.revenuePerHour;
    const revenuePerAction = revenuePerHour / actionsPerHour;
    const marketTaxPerAction = profitData.marketTax / actionsPerHour;
    const drinkCostPerAction = profitData.drinkCostPerHour / actionsPerHour;
    const costsPerAction = drinkCostPerAction + marketTaxPerAction;
    const profitPerAction = profitData.profitPerAction;

    const detailsContent = document.createElement('div');

    const revenueLabel = formatMissingLabel(
        revenueMissing,
        `${formatPerAction(revenuePerAction)}${t('profitDisplay.actionSuffix')}`
    );
    const revenueDiv = revenueSection(revenueLabel);

    appendGatheringOutputs(
        revenueDiv,
        profitData,
        flags,
        'action',
        1,
        (profitData.processingRevenueBonus || 0) / actionsPerHour
    );
    appendBonusDrops(revenueDiv, profitData, 'action');

    const costsLabel = formatMissingLabel(
        costsMissing,
        `${formatPerAction(costsPerAction)}${t('profitDisplay.actionSuffix')}`
    );
    const costsDiv = costsSection(costsLabel);

    appendDrinkCosts(
        costsDiv,
        profitData.drinkCosts,
        'action',
        (value) => value / actionsPerHour,
        drinkCostPerAction,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, marketTaxPerAction, 'action');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);

    return perActionSection(detailsContent, profitData, flags, profitPerAction, revenueLabel, costsLabel);
}

/**
 * Build "Per action breakdown" section for production actions
 * @param {Object} profitData - Profit calculation data
 * @param {Object} flags - Price warnings for this result
 * @returns {HTMLElement} Breakdown section element
 */
function buildProductionPerActionBreakdown(profitData, flags) {
    const actionsPerHour = profitData.actionsPerHour;
    const { revenueMissing, costsMissing, revenueEstimated, costsEstimated } = flags;
    const bonusRevenueTotal = profitData.bonusRevenue?.totalBonusRevenue || 0;
    // Per-action materials use base quantities without the efficiency multiplier.
    const baseItemsPerAction = profitData.outputAmount || 1;
    const baseRevenuePerAction = baseItemsPerAction * profitData.outputPrice;
    const gourmetItemsPerAction = baseItemsPerAction * (profitData.gourmetBonus || 0);
    const gourmetRevenuePerAction = gourmetItemsPerAction * profitData.outputPrice;
    const bonusRevenuePerAction = bonusRevenueTotal / actionsPerHour;
    const prosperityPerAction = profitData.prosperityCoinsPerAction || 0;
    const revenuePerAction =
        baseRevenuePerAction + gourmetRevenuePerAction + bonusRevenuePerAction + prosperityPerAction;
    const marketTaxPerAction = profitData.marketTax / actionsPerHour;
    const materialCostPerAction = profitData.totalMaterialCost; // per-action cost is fixed, unaffected by efficiency
    const teaCostPerAction = profitData.totalTeaCostPerHour / actionsPerHour;
    const costsPerAction = materialCostPerAction + teaCostPerAction + marketTaxPerAction;
    const profitPerAction = revenuePerAction - costsPerAction;

    const detailsContent = document.createElement('div');

    const revenueLabel = revenueMissing
        ? '-- ⚠'
        : `${formatPerAction(revenuePerAction)}${t('profitDisplay.actionSuffix')}${revenueEstimated ? ' ⚠' : ''}`;
    const revenueDiv = revenueSection(revenueLabel);

    appendProductionOutputs(revenueDiv, profitData, flags, 'action', {
        baseItems: baseItemsPerAction,
        baseRevenue: baseRevenuePerAction,
        gourmetItems: gourmetItemsPerAction,
        gourmetRevenue: gourmetRevenuePerAction,
    });

    appendBonusDrops(revenueDiv, profitData, 'action');
    appendProsperity(revenueDiv, profitData, prosperityPerAction, 'action');

    const costsLabel = costsMissing
        ? '-- ⚠'
        : `${formatPerAction(costsPerAction)}${t('profitDisplay.actionSuffix')}${costsEstimated ? ' ⚠' : ''}`;
    const costsDiv = costsSection(costsLabel);

    appendMaterialCosts(costsDiv, profitData, 'action', (value) => value, materialCostPerAction, flags.materialMissing);
    appendDrinkCosts(
        costsDiv,
        profitData.teaCosts,
        'action',
        (value) => value / actionsPerHour,
        teaCostPerAction,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, marketTaxPerAction, 'action');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);

    return perActionSection(detailsContent, profitData, flags, profitPerAction, revenueLabel, costsLabel);
}

/**
 * Build "X actions breakdown" section for gathering actions
 * @param {Object} profitData - Profit calculation data
 * @param {number} actionsCount - Number of actions from input field
 * @param {Object} flags - Price warnings for this result
 * @param {Object} totals - Totals for the entered count
 * @returns {HTMLElement} Breakdown section element
 */
function buildGatheringActionsBreakdown(profitData, actionsCount, flags, totals) {
    const { revenueMissing, costsMissing } = flags;
    const totalRevenue = Math.round(totals.totalRevenue);
    const totalMarketTax = Math.round(totals.totalMarketTax);
    const totalCosts = Math.round(totals.totalCosts);
    const totalProfit = Math.round(totals.totalProfit);

    const detailsContent = document.createElement('div');

    const revenueLabel = formatMissingLabel(revenueMissing, formatLargeNumber(totalRevenue));
    const revenueDiv = revenueSection(revenueLabel);

    appendGatheringOutputs(revenueDiv, profitData, flags, 'total', actionsCount, totals.totalProcessingRevenue);
    appendBonusDrops(revenueDiv, profitData, 'total', actionsCount, getBonusDropTotalsForActions);

    const costsLabel = costsMissing ? '-- ⚠' : formatLargeNumber(totalCosts);
    const costsDiv = costsSection(costsLabel);

    appendDrinkCosts(
        costsDiv,
        profitData.drinkCosts,
        'total',
        (value) => value * totals.hoursNeeded,
        totals.totalDrinkCost,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, totalMarketTax, 'total');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);

    return buildQuantityBreakdown(
        detailsContent,
        profitData,
        flags,
        actionsCount,
        totalProfit,
        revenueLabel,
        costsLabel
    );
}

/**
 * Build "X actions breakdown" section for production actions
 * @param {Object} profitData - Profit calculation data
 * @param {number} actionsCount - Number of actions from input field
 * @param {Object} flags - Price warnings for this result
 * @param {Object} totals - Totals for the entered count
 * @returns {HTMLElement} Breakdown section element
 */
function buildProductionActionsBreakdown(profitData, actionsCount, flags, totals) {
    const { revenueMissing, costsMissing, revenueEstimated, costsEstimated } = flags;
    const totalRevenue = Math.round(totals.totalRevenue);
    const totalMarketTax = Math.round(totals.totalMarketTax);
    const totalCosts = Math.round(totals.totalCosts);
    const totalProfit = Math.round(totals.totalProfit);

    const detailsContent = document.createElement('div');

    const revenueLabel = revenueMissing ? '-- ⚠' : `${formatLargeNumber(totalRevenue)}${revenueEstimated ? ' ⚠' : ''}`;
    const revenueDiv = revenueSection(revenueLabel);

    appendProductionOutputs(revenueDiv, profitData, flags, 'total', {
        baseItems: totals.totalBaseItems,
        baseRevenue: totals.totalBaseRevenue,
        gourmetItems: totals.totalGourmetItems,
        gourmetRevenue: totals.totalGourmetRevenue,
    });

    appendBonusDrops(revenueDiv, profitData, 'total', actionsCount, productionDropTotals);
    appendProsperity(revenueDiv, profitData, totals.totalProsperityCoins, 'total');

    const costsLabel = costsMissing ? '-- ⚠' : `${formatLargeNumber(totalCosts)}${costsEstimated ? ' ⚠' : ''}`;
    const costsDiv = costsSection(costsLabel);

    appendMaterialCosts(
        costsDiv,
        profitData,
        'total',
        (value) => value * actionsCount,
        totals.totalMaterialCost,
        flags.materialMissing
    );
    appendDrinkCosts(
        costsDiv,
        profitData.teaCosts,
        'total',
        (value) => value * totals.hoursNeeded,
        totals.totalTeaCost,
        flags.drinkCostsMissing
    );

    appendTax(costsDiv, profitData, flags, totalMarketTax, 'total');

    detailsContent.appendChild(revenueDiv);
    detailsContent.appendChild(costsDiv);

    return buildQuantityBreakdown(
        detailsContent,
        profitData,
        flags,
        actionsCount,
        totalProfit,
        revenueLabel,
        costsLabel
    );
}
