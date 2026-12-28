/**
 * Required Materials Display
 * Shows total required materials and missing amounts for production actions
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import { numberFormatter } from '../../utils/formatters.js';
import { calculateMaterialRequirements, isArtisanTeaOutOfStock } from '../../utils/material-calculator.js';
import { refreshActionPanels } from '../../utils/action-panel-helper.js';
import { trackActionPanelInputs } from './action-panel-inputs.js';
import { getActionHridFromPanel } from '../../utils/action-panel-identity.js';

/**
 * Build the compact requirement status shown below a material.
 * Queue reservation is shown once beside Required because Missing already includes it.
 * @param {Object} material
 * @param {number} material.required
 * @param {number} material.missing
 * @param {number} [material.queued]
 * @returns {string}
 */
export function formatRequiredMaterialStatus(material) {
    const queuedSuffix =
        material.queued > 0 ? t('requiredMaterials.queuedSuffix', { count: numberFormatter(material.queued) }) : '';
    let text = t('requiredMaterials.requiredLine', { required: numberFormatter(material.required), queuedSuffix });
    if (material.missing > 0)
        text += t('requiredMaterials.missingSuffix', { count: numberFormatter(material.missing) });
    return text;
}

function createStatus(material, isIndeterminate, placeholderLabel) {
    const displaySpan = document.createElement('span');
    displaySpan.className = 'mwi-required-materials';
    displaySpan.style.cssText = `
                    display: block;
                    font-size: 0.85em;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    margin-top: 2px;
                `;

    if (isIndeterminate) {
        displaySpan.textContent = t('requiredMaterials.requiredLine', { required: placeholderLabel, queuedSuffix: '' });
    } else {
        displaySpan.textContent = formatRequiredMaterialStatus(material);
        displaySpan.style.color = material.missing > 0 ? config.COLOR_LOSS : config.COLOR_PROFIT;
    }
    return displaySpan;
}

class RequiredMaterials {
    constructor() {
        this.initialized = false;
        this.observers = [];
        this.inputs = trackActionPanelInputs((panel, value) => this.updateRequiredMaterials(panel, value));
        this.actionsUpdatedHandler = null;
    }

    initialize() {
        if (this.initialized) return;

        const unregister = domObserver.onClass(
            'RequiredMaterials-ActionPanel',
            'SkillActionDetail_skillActionDetail',
            () => this.processActionPanels()
        );
        this.observers.push(unregister);

        // Refresh the queue-aware Q'd/Missing text when the finite action queue changes
        // (add/remove), since the calculation reads dataManager.getCurrentActions() but nothing
        // else invalidates an already-rendered panel.
        this.actionsUpdatedHandler = () =>
            refreshActionPanels((panel, value) => this.updateRequiredMaterials(panel, value));
        dataManager.on('actions_updated', this.actionsUpdatedHandler);

        this.processActionPanels();

        this.initialized = true;
    }

    processActionPanels() {
        this.inputs.scan();
    }

    updateRequiredMaterials(panel, amount) {
        // Remove existing displays and artisan warning
        const existingDisplays = panel.querySelectorAll('.mwi-required-materials, .mwi-artisan-warning');
        existingDisplays.forEach((el) => el.remove());

        const numActions = parseInt(amount);
        const isIndeterminate = !(numActions > 0);
        const placeholderLabel = Number.isNaN(numActions) ? '∞' : '0';

        const actionHrid = this.getActionHridFromPanel(panel);
        if (!actionHrid) {
            return;
        }

        // Use shared material calculator with queue accounting (always enabled for Required Materials)
        // When indeterminate, pass 1 just to get the item list for rendering placeholders
        const materials = calculateMaterialRequirements(actionHrid, isIndeterminate ? 1 : numActions, true);
        if (!materials.length) {
            return;
        }

        const requiresDiv = panel.querySelector('[class*="SkillActionDetail_itemRequirements"]');
        if (!requiresDiv) {
            return;
        }

        if (isArtisanTeaOutOfStock(actionHrid)) {
            const warning = document.createElement('div');
            warning.className = 'mwi-artisan-warning';
            warning.style.cssText = 'color:#f0a830; font-size:11px; text-align:center; padding:3px 0 1px 0;';
            warning.textContent = t('requiredMaterials.artisanTeaOutOfStock');
            requiresDiv.insertAdjacentElement('afterend', warning);
        }

        let materialIndex = 0;
        const regularMaterials = materials.filter((m) => !m.isUpgradeItem);
        const upgradeMaterial = materials.find((m) => m.isUpgradeItem);

        if (upgradeMaterial) {
            this.processUpgradeItemWithData(panel, upgradeMaterial, isIndeterminate, placeholderLabel);
        }

        Array.from(requiresDiv.children).forEach((child) => {
            if (child.className && child.className.includes('inputCount')) {
                // Found an inputCount span - the next sibling is our target container
                const targetContainer = child.nextElementSibling;
                if (!targetContainer) return;

                if (materialIndex >= regularMaterials.length) return;
                const material = regularMaterials[materialIndex];

                targetContainer.appendChild(createStatus(material, isIndeterminate, placeholderLabel));

                materialIndex++;
            }
        });
    }

    /**
     * Process upgrade item display with material data
     * @param {HTMLElement} panel - Action panel element
     * @param {Object} material - Material object from calculateMaterialRequirements
     */
    processUpgradeItemWithData(panel, material, isIndeterminate, placeholderLabel) {
        try {
            const upgradeContainer = panel.querySelector('[class*="SkillActionDetail_upgradeItemSelectorInput"]');
            if (!upgradeContainer) {
                return;
            }

            upgradeContainer.after(createStatus(material, isIndeterminate, placeholderLabel));
        } catch (error) {
            console.error('[Required Materials] Error processing upgrade item:', error);
        }
    }

    /**
     * Get action HRID from panel
     * @param {HTMLElement} panel - Action panel element
     * @returns {string|null} Action HRID or null
     */
    getActionHridFromPanel(panel) {
        return getActionHridFromPanel(panel);
    }

    cleanup() {
        this.observers.forEach((unregister) => unregister());
        this.observers = [];
        this.inputs.clear();

        if (this.actionsUpdatedHandler) {
            dataManager.off('actions_updated', this.actionsUpdatedHandler);
            this.actionsUpdatedHandler = null;
        }

        document.querySelectorAll('.mwi-required-materials, .mwi-artisan-warning').forEach((el) => el.remove());

        this.initialized = false;
    }

    disable() {
        this.cleanup();
    }
}

const requiredMaterials = new RequiredMaterials();
export default requiredMaterials;
