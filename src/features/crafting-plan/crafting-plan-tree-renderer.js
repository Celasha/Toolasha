/**
 * Crafting Plan Tree Renderer
 * Pure helpers + DOM builder for a computed Best Crafting Plan's shopping list and craft
 * steps. Shared by the action-panel BCP display and any other surface that wants the same
 * materials/craft-steps breakdown for a plan tree (e.g. Combat Stats' dungeon key drill-down).
 */

import dataManager from '../../core/data-manager.js';
import { t } from '../../core/i18n.js';
import { formatKMB, formatWithSeparator, timeReadable } from '../../utils/formatters.js';
import { calculateActionStats } from '../../utils/action-calculator.js';
import { calculateEfficiencyMultiplier } from '../../utils/efficiency.js';
import { calculateExpPerHour } from '../../utils/experience-calculator.js';
import { getItemName } from '../../utils/game-i18n.js';

/**
 * Collect all leaf "buy" items from the plan tree into a flat shopping list.
 * Aggregates quantities for the same item across branches.
 * @param {Object} node - CraftingPlanNode
 * @param {Map} buyItems - Map of itemHrid → { itemName, quantity, unitCost, totalCost }
 */
export function collectBuyItems(node, buyItems) {
    if (node.strategy === 'buy') {
        const existing = buyItems.get(node.itemHrid);
        if (existing) {
            existing.quantity += node.quantity;
            existing.totalCost += node.totalCost;
            existing.isOutlier = existing.isOutlier || node.isOutlier;
        } else {
            buyItems.set(node.itemHrid, {
                itemHrid: node.itemHrid,
                itemName: node.itemName,
                quantity: node.quantity,
                unitCost: node.unitCost,
                totalCost: node.totalCost,
                isOutlier: node.isOutlier || false,
            });
        }
        return;
    }

    for (const child of node.children) {
        collectBuyItems(child, buyItems);
    }
}

/**
 * Collect all "craft" steps from the plan tree.
 * @param {Object} node - CraftingPlanNode
 * @param {Array} craftSteps - Array to collect craft steps into
 */
export function collectCraftSteps(node, craftSteps) {
    // Depth-first: collect children first so deepest crafts appear first
    for (const child of node.children) {
        collectCraftSteps(child, craftSteps);
    }

    if (node.strategy === 'craft' && node.actionHrid) {
        craftSteps.push({
            itemHrid: node.itemHrid,
            itemName: node.itemName,
            quantity: Math.ceil(node.quantity),
            actionsNeeded: node.actionsNeeded,
            actionHrid: node.actionHrid,
        });
    }
}

/**
 * Create a styled row with left label and right value.
 * @param {string} leftText
 * @param {string} rightText
 * @param {Object} [options]
 * @returns {HTMLElement}
 */
export function createRow(leftText, rightText, options = {}) {
    const row = document.createElement('div');
    row.style.cssText = `
        display: flex;
        justify-content: space-between;
        gap: 8px;
        padding: 2px 0;
    `;
    if (options.title) row.title = options.title;

    const left = document.createElement('span');
    left.style.cssText = 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
    left.textContent = leftText;
    if (options.leftColor) left.style.color = options.leftColor;

    const right = document.createElement('span');
    right.style.cssText = 'flex-shrink: 0; white-space: nowrap;';
    right.textContent = rightText;
    if (options.rightColor) right.style.color = options.rightColor;

    row.appendChild(left);
    row.appendChild(right);
    return row;
}

/**
 * Calculate timing and XP metrics for every craft step in the plan.
 * The returned total is the same value rendered as `Total craft time` in the
 * expanded plan and reused in the collapsed summary.
 * @param {Array} craftSteps
 * @returns {{ steps: Array, totalCraftSeconds: number, totalXP: number }}
 */
export function calculateCraftingPlanMetrics(craftSteps) {
    const gameData = dataManager.getInitClientData();
    const skills = dataManager.getSkills();
    const equipment = dataManager.getEquipment();
    let totalCraftSeconds = 0;
    let totalXP = 0;
    const rates = new Map();

    const steps = craftSteps.map((step) => {
        let totalSeconds = 0;
        let expPerHour = 0;

        if (step.actionHrid) {
            // The same craft can occur in several branches. Share rates, retaining
            // each step's independently rounded action count and original sum order.
            if (!rates.has(step.actionHrid)) {
                const action = gameData?.actionDetailMap?.[step.actionHrid];
                const stats =
                    action &&
                    calculateActionStats(action, {
                        skills,
                        equipment,
                        itemDetailMap: gameData.itemDetailMap,
                    });
                rates.set(step.actionHrid, {
                    actionTime: stats?.actionTime,
                    efficiencyMultiplier: stats && calculateEfficiencyMultiplier(stats.totalEfficiency),
                    expData: calculateExpPerHour(step.actionHrid),
                });
            }
            const { actionTime, efficiencyMultiplier, expData } = rates.get(step.actionHrid);
            const calculatedSeconds = (actionTime * step.actionsNeeded) / efficiencyMultiplier;
            if (Number.isFinite(calculatedSeconds) && calculatedSeconds > 0) {
                totalSeconds = calculatedSeconds;
                totalCraftSeconds += calculatedSeconds;
            }

            if (expData?.expPerHour > 0 && expData.actionsPerHour > 0) {
                const xpPerAction = expData.expPerHour / expData.actionsPerHour;
                totalXP += xpPerAction * step.actionsNeeded;
                expPerHour = expData.expPerHour;
            }
        }

        return { ...step, totalSeconds, expPerHour };
    });

    return { steps, totalCraftSeconds, totalXP };
}

/**
 * Format a total plan duration without leading zero-hour padding.
 * @param {number} totalCraftSeconds
 * @returns {string|null}
 */
export function formatTotalCraftTime(totalCraftSeconds) {
    if (!Number.isFinite(totalCraftSeconds) || totalCraftSeconds <= 0) return null;
    return timeReadable(totalCraftSeconds).replace(/^0h 0?/, '');
}

/**
 * Format the collapsed Best Crafting Plan summary.
 * Cost is per item (`ea` = each); time is the total for every craft step.
 * @param {Object} plan
 * @param {number} totalCraftSeconds
 * @returns {string}
 */
export function formatCraftingPlanSummary(plan, totalCraftSeconds = 0) {
    const cost = plan.unitCost === Infinity ? '?' : `${formatKMB(Math.round(plan.unitCost))}/ea`;
    const totalTime = formatTotalCraftTime(totalCraftSeconds);
    const totalText =
        plan.quantity > 1 && plan.unitCost !== Infinity
            ? ` (×${formatKMB(plan.quantity)}: ${formatKMB(Math.round(plan.totalCost))})`
            : '';
    return totalTime ? `${cost}${totalText} · ${totalTime}` : `${cost}${totalText}`;
}

/**
 * Collect the steps and calculate metrics once for a plan.
 * @param {Object} plan
 * @returns {Object} Step metrics and total time and XP
 */
export function getCraftMetrics(plan) {
    const craftSteps = [];
    collectCraftSteps(plan, craftSteps);
    return plan.strategy === 'craft' && craftSteps.length
        ? calculateCraftingPlanMetrics(craftSteps)
        : { steps: [], totalCraftSeconds: 0, totalXP: 0 };
}

/** @returns {HTMLElement} A divider between plan sections. */
export function createPlanDivider() {
    const divider = document.createElement('div');
    divider.style.cssText = 'border-top: 1px solid var(--border-color, #333); margin: 6px 0;';
    return divider;
}

/** @param {HTMLElement} row - Total row in any plan section. */
export function styleTotalRow(row) {
    row.style.borderTop = '1px solid var(--border-color, #333)';
    row.style.marginTop = '4px';
    row.style.paddingTop = '4px';
}
/**
 * Write a shopping list row. With an inventory status it reads "have/needed": green when enough
 * is owned, red when some still has to be bought, grey when none is needed because owned
 * intermediates already cover it.
 * @param {HTMLElement} row - Row from createRow
 * @param {Object} item - Aggregated buy item
 * @param {{have: number, missing: number}|null} status
 */
function paintShoppingRow(row, item, status) {
    const qty = Math.ceil(item.quantity);
    const outlierSuffix = item.isOutlier ? ' ⚠' : '';
    const name = getItemName(item.itemHrid, item.itemName);
    const titles = item.isOutlier ? [t('marketData.outlierPriceWarningTooltip')] : [];

    const amount = status
        ? `${formatWithSeparator(status.have)}/${formatWithSeparator(qty)}`
        : `x${formatWithSeparator(qty)}`;
    let color = '';
    if (status) {
        if (status.have >= qty) {
            color = '#4ade80';
        } else if (status.missing > 0) {
            color = '#f87171';
        } else {
            color = 'var(--text-color-secondary, #888)';
            titles.push(t('craftingPlanTreeRenderer.coveredByOwnedTooltip'));
        }
    }

    const label = `${name} ${amount}${outlierSuffix}`;
    if (row.firstChild.textContent !== label) row.firstChild.textContent = label;
    row.firstChild.style.color = color;
    const title = titles.join('\n');
    if (row.title !== title) row.title = title;
}

/**
 * Join repeated crafts of the same item (one per branch) into a single step, kept at the first
 * position, which stays after everything it is made from.
 * @param {Array<Object>} steps
 * @returns {Array<Object>}
 */
function mergeCraftSteps(steps) {
    const merged = new Map();
    for (const step of steps) {
        const existing = merged.get(step.actionHrid);
        if (existing) {
            existing.quantity += step.quantity;
            existing.totalSeconds += step.totalSeconds;
        } else {
            merged.set(step.actionHrid, { ...step });
        }
    }
    return [...merged.values()];
}

/**
 * Write the crafting step rows. With inventory progress each row says how many are left or that it
 * is done, and the first unfinished one is marked as next.
 * @param {Array<{row: HTMLElement, step: Object}>} stepRows
 * @param {Function|null} getCraftRemaining - itemHrid → quantity still to craft
 */
function paintCraftSteps(stepRows, getCraftRemaining) {
    let nextMarked = false;
    stepRows.forEach(({ row, step }, index) => {
        const remaining = getCraftRemaining ? getCraftRemaining(step.itemHrid) : null;
        const done = remaining === 0;
        const isNext = remaining > 0 && !nextMarked;
        if (isNext) nextMarked = true;

        const marker = done ? '✓ ' : isNext ? '▶ ' : '';
        const name = getItemName(step.itemHrid, step.itemName);
        const label = `${marker}${index + 1}. ${name}`;
        if (row.firstChild.textContent !== label) row.firstChild.textContent = label;

        let amount;
        if (done) amount = t('craftingPlanTreeRenderer.stepDoneLabel');
        else {
            const seconds =
                remaining === null ? step.totalSeconds : (step.totalSeconds * remaining) / (step.quantity || 1);
            const details = [];
            if (seconds > 0) details.push(timeReadable(seconds));
            if (step.expPerHour > 0) details.push(`${formatKMB(step.expPerHour)} xp/hr`);
            const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
            const count = formatWithSeparator(remaining ?? step.quantity);
            amount =
                (remaining === null ? 'x' + count : t('craftingPlanTreeRenderer.stepRemainingLabel', { count })) +
                suffix;
        }
        if (row.lastChild.textContent !== amount) row.lastChild.textContent = amount;

        row.style.color = done ? 'var(--text-color-secondary, #888)' : isNext ? '#fbbf24' : '';
    });
}

/**
 * Render the Shopping List (materials to buy) and Crafting Steps sections for a computed plan.
 * Read-only breakdown — no marketplace/Buy-workflow wiring. Callers that need a "Buy Missing
 * Materials" button (the action-panel BCP display) append their own after the shopping list via
 * `onShoppingListRendered`, so this module stays free of session/marketplace concerns.
 * @param {Object} plan - CraftingPlanNode (root)
 * @param {Object} [options]
 * @param {Object} [options.craftMetrics] - Precomputed { steps, totalCraftSeconds, totalXP }. When
 *   omitted, it's derived from the plan via collectCraftSteps + calculateCraftingPlanMetrics.
 * @param {() => ({getStatus: Function, getCraftRemaining: Function}|null)} [options.getInventoryProgress]
 *   When given, shopping list rows show owned against needed quantities and crafting steps show
 *   what is left. The returned container then has `refreshInventory()` to re-read both.
 * @param {(shoppingListContainer: HTMLElement, buyItems: Array) => void} [options.onShoppingListRendered]
 *   Called with the shopping list's container (already holding the header/rows/total) and the
 *   sorted buy-items array, so a caller can append its own controls (e.g. a Buy button).
 * @returns {HTMLElement} A container with the Shopping List and Crafting Steps sections (either
 *   may be omitted if there's nothing to show for that part of the plan).
 */
export function renderCraftingPlanBreakdown(plan, options = {}) {
    const craftMetrics = options.craftMetrics || getCraftMetrics(plan);

    const container = document.createElement('div');
    const progress = options.getInventoryProgress?.() ?? null;
    const shoppingRows = [];
    const stepRows = [];

    const buyItems = new Map();
    collectBuyItems(plan, buyItems);

    if (buyItems.size > 0) {
        const shoppingListContainer = document.createElement('div');

        const shoppingHeader = document.createElement('div');
        shoppingHeader.style.cssText = `
            font-weight: 500;
            color: var(--text-color-primary, #fff);
            margin-bottom: 4px;
        `;
        shoppingHeader.textContent = t('craftingPlanTreeRenderer.shoppingListHeader');
        shoppingListContainer.appendChild(shoppingHeader);

        const sortedItems = [...buyItems.values()].sort((a, b) => b.totalCost - a.totalCost);

        for (const item of sortedItems) {
            const cost = formatKMB(Math.round(item.totalCost));
            const unit = formatWithSeparator(Math.round(item.unitCost));
            const row = createRow('', `${cost} (${unit}/ea)`);
            paintShoppingRow(row, item, progress?.getStatus(item.itemHrid) ?? null);
            shoppingRows.push({ row, item });
            shoppingListContainer.appendChild(row);
        }

        const totalBuyCost = sortedItems.reduce((sum, item) => sum + item.totalCost, 0);
        const totalRow = createRow(
            t('craftingPlanTreeRenderer.totalMaterialCostLabel'),
            formatWithSeparator(Math.round(totalBuyCost)),
            {
                leftColor: 'var(--text-color-primary, #fff)',
            }
        );
        styleTotalRow(totalRow);
        shoppingListContainer.appendChild(totalRow);

        if (options.onShoppingListRendered) {
            options.onShoppingListRendered(shoppingListContainer, sortedItems);
        }

        container.appendChild(shoppingListContainer);
    }

    if (craftMetrics.steps.length > 0) {
        if (buyItems.size > 0) {
            container.appendChild(createPlanDivider());
        }

        const stepsHeader = document.createElement('div');
        stepsHeader.style.cssText = `
            font-weight: 500;
            color: var(--text-color-primary, #fff);
            margin-bottom: 4px;
        `;
        stepsHeader.textContent = t('craftingPlanTreeRenderer.craftingStepsHeader');
        container.appendChild(stepsHeader);

        const steps = progress ? mergeCraftSteps(craftMetrics.steps) : craftMetrics.steps;
        for (const step of steps) {
            const row = createRow('', '');
            stepRows.push({ row, step });
            container.appendChild(row);
        }
        paintCraftSteps(stepRows, progress?.getCraftRemaining ?? null);

        if (craftMetrics.totalCraftSeconds > 0) {
            const totalTimeRow = createRow(
                t('craftingPlanTreeRenderer.totalCraftTimeLabel'),
                timeReadable(craftMetrics.totalCraftSeconds),
                {
                    leftColor: 'var(--text-color-primary, #fff)',
                }
            );
            styleTotalRow(totalTimeRow);
            container.appendChild(totalTimeRow);
        }

        if (craftMetrics.totalXP > 0) {
            container.appendChild(
                createRow(t('craftingPlanTreeRenderer.totalXpLabel'), formatKMB(Math.round(craftMetrics.totalXP)), {
                    leftColor: 'var(--text-color-primary, #fff)',
                })
            );
        }
    }

    if (options.getInventoryProgress) {
        container.refreshInventory = () => {
            const latest = options.getInventoryProgress();
            if (!latest) return;
            for (const { row, item } of shoppingRows) paintShoppingRow(row, item, latest.getStatus(item.itemHrid));
            paintCraftSteps(stepRows, latest.getCraftRemaining);
        };
    }

    return container;
}
