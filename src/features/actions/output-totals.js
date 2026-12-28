/**
 * Output Totals Display Module
 *
 * Shows total expected outputs below per-action outputs when user enters
 * a quantity in the action input box.
 *
 * Example:
 * - Game shows: "Outputs: 1.3 - 3.9 Flax"
 * - User enters: 100 actions
 * - Module shows: "130.0 - 390.0" below the per-action output
 */

import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { findActionInput, attachInputListeners, performInitialUpdate } from '../../utils/action-panel-helper.js';
import { calculateExperienceMultiplier } from '../../utils/experience-parser.js';
import { getActionHridFromName, getActionHridFromFiber, getItemHridFromIconHref } from '../../utils/game-lookups.js';
import { normalizeGameNumbers } from '../../utils/number-parser.js';

const RESOURCE_CATEGORY_HRID = '/item_categories/resource';

/**
 * True if any item icon within container resolves to an essence item. Essence display names
 * are localized, but item HRIDs are not, so this detects essences by HRID via each drop's icon
 * sprite href rather than matching translated text — locale-independent by construction.
 * @param {HTMLElement} container - Drop table container element
 * @returns {boolean}
 */
export function containerHasEssenceItem(container) {
    if (!container) return false;

    const icons = container.querySelectorAll('use');
    for (const icon of icons) {
        const href = icon.getAttribute('href') || icon.getAttribute('xlink:href');
        const hrid = getItemHridFromIconHref(href);
        if (!hrid || !hrid.includes('essence')) continue;

        const details = dataManager.getItemDetails(hrid);
        if (details?.categoryHrid === RESOURCE_CATEGORY_HRID) return true;
    }

    return false;
}

/**
 * Item HRID of a drop row, read from its item icon.
 * @param {Element} row - A drop row
 * @returns {string|null}
 */
function getRowItemHrid(row) {
    const icon = row?.querySelector?.('use');
    const href = icon?.getAttribute('href') || icon?.getAttribute('xlink:href');
    return getItemHridFromIconHref(href);
}

/**
 * True if every item in a drop table container is one of the action's rare drops. Catches rare
 * tables whose first chance is 5% or more (the level-100 actions), which the percentage check misses.
 * @param {HTMLElement} container - Drop table container
 * @param {Set<string>} rareHrids - Item HRIDs of the action's rare drop table
 * @returns {boolean}
 */
function containerIsRareTable(container, rareHrids) {
    if (!container || rareHrids.size === 0) return false;
    const hrids = Array.from(container.children).map(getRowItemHrid).filter(Boolean);
    return hrids.length > 0 && hrids.every((hrid) => rareHrids.has(hrid));
}

const formatTotal = (value) =>
    value.toLocaleString(undefined, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
    });

function cloneTotal(element) {
    const clone = element.cloneNode(true);
    clone.classList.add('mwi-output-total');
    clone.style.cssText = `
            color: ${config.COLOR_TEXT_SECONDARY};
            font-weight: 600;
            margin-top: 2px;
        `;
    return clone;
}

class OutputTotals {
    constructor() {
        this.observedInputs = new Map(); // input element → cleanup function
        this.unregisterObserver = null;
        this.isInitialized = false;
    }

    /**
     * Initialize the output totals display
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('actionPanel_outputTotals')) {
            return;
        }

        this.isInitialized = true;
        this.setupObserver();
    }

    /**
     * Setup DOM observer to watch for action detail panels
     */
    setupObserver() {
        // Watch for action detail panels appearing
        // The game shows action details when you click an action
        this.unregisterObserver = domObserver.onClass(
            'OutputTotals',
            'SkillActionDetail_skillActionDetail',
            (detailPanel) => {
                this.attachToActionPanel(detailPanel);
            }
        );
    }

    /**
     * Attach input listener to an action panel
     * @param {HTMLElement} detailPanel - The action detail panel element
     */
    attachToActionPanel(detailPanel) {
        this.pruneDisconnectedInputs();

        const inputBox = findActionInput(detailPanel);
        if (!inputBox) {
            return;
        }

        if (this.observedInputs.has(inputBox)) {
            return;
        }

        const cleanup = attachInputListeners(detailPanel, inputBox, () => {
            this.updateOutputTotals(detailPanel, inputBox);
        });

        this.observedInputs.set(inputBox, cleanup);

        performInitialUpdate(inputBox, () => {
            this.updateOutputTotals(detailPanel, inputBox);
        });
    }

    /**
     * Release listeners and panel closures for inputs whose panels were unmounted.
     */
    pruneDisconnectedInputs() {
        for (const [inputBox, cleanup] of this.observedInputs) {
            if (inputBox.isConnected) continue;
            cleanup();
            this.observedInputs.delete(inputBox);
        }
    }

    /**
     * Extract alchemy success rate from the detail panel DOM.
     * @param {HTMLElement} detailPanel - The action detail panel
     * @returns {number} Success rate as decimal (0-1), or 1 if not an alchemy action
     */
    getSuccessRate(detailPanel) {
        const el = detailPanel.querySelector(
            '[class*="SkillActionDetail_successRate"] [class*="SkillActionDetail_value"]'
        );
        if (!el) return 1;
        const match = normalizeGameNumbers(el.textContent.trim()).match(/([\d,.]+)%/);
        if (!match) return 1;
        return parseFloat(match[1]) / 100;
    }

    /**
     * Update output totals based on input value
     * @param {HTMLElement} detailPanel - The action detail panel
     * @param {HTMLInputElement} inputBox - The action count input
     */
    updateOutputTotals(detailPanel, inputBox) {
        const amount = parseFloat(inputBox.value);

        // Remove existing totals (cloned outputs and XP)
        detailPanel.querySelectorAll('.mwi-output-total').forEach((el) => el.remove());

        // Determine display state: real number, ∞, or 0
        const isIndeterminate = isNaN(amount) || amount <= 0;
        // '∞' parses to NaN; explicit '0' parses to 0 — show matching placeholder
        const placeholderLabel = isNaN(amount) ? '∞' : '0.0';

        // Get alchemy success rate (1.0 for non-alchemy actions)
        const successRate = this.getSuccessRate(detailPanel);

        let dropTable = detailPanel.querySelector('[class*="SkillActionDetail_dropTable"]');
        if (!dropTable) return;

        const outputItems = detailPanel.querySelector('[class*="SkillActionDetail_outputItems"]');
        if (outputItems) dropTable = outputItems;

        // Process main outputs (affected by success rate)
        this.processDropContainer(dropTable, amount, isIndeterminate, placeholderLabel, successRate);

        // Process Essences and Rares - find all dropTable containers
        // Note: essences and rares are NOT affected by success rate (drop on every action)
        const allDropTables = detailPanel.querySelectorAll('[class*="SkillActionDetail_dropTable"]');
        const actionHrid = this.getActionHridFromPanel(detailPanel);
        const actionDetails = actionHrid ? dataManager.getActionDetails(actionHrid) : null;
        const rareDropTable = actionDetails?.rareDropTable || [];
        const rareHrids = new Set(rareDropTable.map((drop) => drop.itemHrid));
        const rareContainers = [];

        allDropTables.forEach((container) => {
            if (container === dropTable) return;

            // Check for essences (locale-independent, by item HRID)
            if (containerHasEssenceItem(container)) {
                this.processDropContainer(container, amount, isIndeterminate, placeholderLabel);
                return;
            }

            // Check for rares (< 5% drop rate, not essences), or a table holding only the action's rare drops
            let isRare = containerIsRareTable(container, rareHrids);
            if (!isRare && container.innerText.includes('%')) {
                const percentageMatch = normalizeGameNumbers(container.innerText).match(/([\d.]+)%/);
                isRare = Boolean(percentageMatch && parseFloat(percentageMatch[1]) < 5);
            }
            if (isRare) {
                this.processDropContainer(container, amount, isIndeterminate, placeholderLabel);
                rareContainers.push(container);
            }
        });

        if (!isIndeterminate) {
            this.addRareToOutputTotals(dropTable, rareContainers);
        }

        this.processXpElement(detailPanel, amount, isIndeterminate, placeholderLabel, actionDetails ?? null);
    }

    /**
     * When an item is both a main output and a rare drop (Eternal Milk from Eternal Holy Cow), add the
     * rare total to the output's total: "567.6 + 221.2 (788.8)".
     * @param {HTMLElement} outputContainer - Main output container
     * @param {HTMLElement[]} rareContainers - Rare drop containers
     */
    addRareToOutputTotals(outputContainer, rareContainers) {
        const rareTotals = new Map();
        for (const container of rareContainers) {
            for (const clone of container.querySelectorAll('.mwi-output-total')) {
                const hrid = clone.dataset.itemHrid;
                if (!hrid) continue;
                rareTotals.set(hrid, (rareTotals.get(hrid) || 0) + Number(clone.dataset.total));
            }
        }
        if (rareTotals.size === 0 || !outputContainer) return;

        for (const clone of outputContainer.querySelectorAll('.mwi-output-total')) {
            const rareTotal = rareTotals.get(clone.dataset.itemHrid);
            if (!rareTotal) continue;
            const outputTotal = Number(clone.dataset.total);
            clone.innerText = `${clone.innerText} + ${formatTotal(rareTotal)} (${formatTotal(outputTotal + rareTotal)})`;
        }
    }

    /**
     * Process drop container (matches MWIT-E implementation)
     * @param {HTMLElement} container - The drop table container
     * @param {number} amount - Number of actions
     * @param {boolean} isIndeterminate - Whether the amount is indeterminate
     * @param {string} placeholderLabel - Placeholder text for indeterminate
     * @param {number} [successRate=1] - Success rate multiplier for main outputs
     */
    processDropContainer(container, amount, isIndeterminate, placeholderLabel, successRate = 1) {
        if (!container) return;

        const children = Array.from(container.children);

        children.forEach((child) => {
            // Skip if this child already has a total next to it
            if (child.nextSibling?.classList?.contains('mwi-output-total')) {
                return;
            }

            const drops =
                child.children.length > 1 ? child.querySelectorAll('[class*="SkillActionDetail_drop"]') : null;
            for (const drop of drops?.length ? drops : [child]) {
                if (drop !== child && drop.nextSibling?.classList?.contains('mwi-output-total')) continue;
                const clone = this.processChildElement(drop, amount, isIndeterminate, placeholderLabel, successRate);
                if (clone) drop.after(clone);
            }
        });
    }

    /**
     * Process a single child element and return clone with calculated total
     * @param {HTMLElement} child - The child element to process
     * @param {number} amount - Number of actions
     * @param {boolean} isIndeterminate - Whether the amount is indeterminate
     * @param {string} placeholderLabel - Placeholder text for indeterminate
     * @param {number} [successRate=1] - Success rate multiplier
     * @returns {HTMLElement|null} Clone element or null
     */
    processChildElement(child, amount, isIndeterminate, placeholderLabel, successRate = 1) {
        // Look for output element (first child with numbers or ranges)
        const hasRange = child.children[0]?.innerText?.includes('-');
        const hasNumbers = child.children[0]?.innerText?.match(/[\d.]+/);

        const outputElement = hasRange || hasNumbers ? child.children[0] : null;

        if (!outputElement) return null;

        // Extract drop rate from the child's text
        const dropRateText = normalizeGameNumbers(child.innerText);
        const rateMatch = dropRateText.match(/~?([\d.]+)%/);
        const dropRate = rateMatch ? parseFloat(rateMatch[1]) / 100 : 1; // Default to 100%

        const clone = cloneTotal(outputElement);
        const itemHrid = getRowItemHrid(child);
        if (itemHrid) clone.dataset.itemHrid = itemHrid;

        if (isIndeterminate) {
            clone.innerText = placeholderLabel;
            return clone;
        }

        const output = normalizeGameNumbers(outputElement.innerText).split('-');

        if (output.length > 1) {
            // Range output (e.g., "1.3 - 4")
            const minOutput = parseFloat(output[0].trim());
            const maxOutput = parseFloat(output[1].trim());
            const min = minOutput * amount * dropRate * successRate;
            const max = maxOutput * amount * dropRate * successRate;
            const average = ((minOutput + maxOutput) / 2) * amount * dropRate * successRate;
            clone.innerText = `${formatTotal(min)} - ${formatTotal(max)} (${formatTotal(average)})`;
            clone.dataset.total = String(average);
        } else {
            const value = parseFloat(output[0].trim());
            const total = value * amount * dropRate * successRate;
            clone.innerText = formatTotal(total);
            clone.dataset.total = String(total);
        }

        return clone;
    }

    /**
     * Extract action HRID from detail panel
     * @param {HTMLElement} detailPanel - The action detail panel element
     * @returns {string|null} Action HRID or null
     */
    getActionHridFromPanel(detailPanel) {
        // The detail modal renders no hrid-keyed icon of its own, unlike the tile list -
        // resolve via the component's own React props first, falling back to the name text.
        const hridFromFiber = getActionHridFromFiber(detailPanel);
        if (hridFromFiber) {
            return hridFromFiber;
        }

        const nameElement = detailPanel.querySelector('[class*="SkillActionDetail_name"]');

        if (!nameElement) {
            return null;
        }

        const actionName = nameElement.textContent.trim();

        return getActionHridFromName(actionName);
    }

    /**
     * Process XP element and display total XP
     * @param {HTMLElement} detailPanel - The action detail panel
     * @param {number} amount - Number of actions
     * @param {boolean} isIndeterminate
     * @param {string} placeholderLabel
     * @param {Object|null} [actionDetails] Previously resolved action details, if available.
     */
    processXpElement(detailPanel, amount, isIndeterminate, placeholderLabel, actionDetails) {
        const xpElement = detailPanel.querySelector('[class*="SkillActionDetail_expGain"]');
        if (!xpElement) {
            return;
        }

        if (actionDetails === undefined) {
            const actionHrid = this.getActionHridFromPanel(detailPanel);
            actionDetails = actionHrid ? dataManager.getActionDetails(actionHrid) : null;
        }
        if (!actionDetails?.experienceGain) return;

        const clone = cloneTotal(xpElement);

        if (isIndeterminate) {
            clone.childNodes[0].textContent = placeholderLabel;
        } else {
            // Calculate experience multiplier (Wisdom + Charm Experience)
            const skillHrid = actionDetails.experienceGain.skillHrid;
            const xpData = calculateExperienceMultiplier(skillHrid, actionDetails.type);

            const baseXP = actionDetails.experienceGain.value;
            const modifiedXP = baseXP * xpData.totalMultiplier;
            const totalXP = modifiedXP * amount;

            clone.childNodes[0].textContent = formatTotal(totalXP);
        }

        xpElement.parentNode.insertBefore(clone, xpElement.nextSibling);
    }

    /**
     * Disable the output totals display
     */
    disable() {
        for (const cleanup of this.observedInputs.values()) {
            cleanup();
        }
        this.observedInputs.clear();

        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        document.querySelectorAll('.mwi-output-total').forEach((el) => el.remove());

        this.isInitialized = false;
    }
}

const outputTotals = new OutputTotals();

export { OutputTotals };
export default outputTotals;
