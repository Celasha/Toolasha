/**
 * Consumption Tooltips Feature
 * Adds a line to an item's tooltip saying how long it lasts under what the character is doing now:
 * queued/running materials, slotted drinks, and combat food while fighting.
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import domObserver from '../../core/dom-observer.js';
import dom from '../../utils/dom.js';
import { numberFormatter, timeReadableCompact } from '../../utils/formatters.js';
import { getActionTypeName } from '../../utils/game-i18n.js';
import { getItemHridFromName } from '../../utils/game-lookups.js';
import { getItemConsumption, getKeyUse } from './item-consumption.js';

const REGEX_ENHANCEMENT_LEVEL = /\s*\+(\d+)$/;

/**
 * Build the tooltip lines for one item's consumption.
 * @param {{queue: Object|null, drinks: Array, combat: Object|null}} consumption
 * @returns {string[]} Plain-text lines
 */
export function buildConsumptionLines(consumption) {
    const lines = [];
    const { queue, drinks, combat } = consumption;

    if (queue) {
        const approx = queue.approximate ? '~' : '';
        if (queue.kind === 'depletes') {
            lines.push(
                queue.seconds > 0
                    ? t('tooltipConsumption.queueRunsOutLine', { approx, time: timeReadableCompact(queue.seconds) })
                    : t('tooltipConsumption.queueRunsOutNowLine')
            );
        } else if (queue.left === null) {
            lines.push(t('tooltipConsumption.queueUsesLine', { approx, used: numberFormatter(Math.ceil(queue.used)) }));
        } else {
            lines.push(
                t('tooltipConsumption.queueAfterLine', {
                    approx,
                    used: numberFormatter(Math.ceil(queue.used)),
                    left: numberFormatter(Math.floor(queue.left)),
                })
            );
        }
    }

    for (const drink of drinks) {
        lines.push(
            t('tooltipConsumption.drinkLine', {
                skill: getActionTypeName(drink.actionTypeHrid, drink.actionTypeHrid),
                time: timeReadableCompact(drink.seconds),
                stock: numberFormatter(drink.stock),
            })
        );
    }

    if (combat) {
        lines.push(t('tooltipConsumption.combatLine', { time: timeReadableCompact(combat.seconds) }));
    }

    return lines;
}

/**
 * Tooltip line for a dungeon entry key.
 * @param {{seconds: number, sampleSize: number}} keyUse
 * @returns {string}
 */
export function buildKeyLine(keyUse) {
    return t('tooltipConsumption.keysLine', {
        time: timeReadableCompact(keyUse.seconds),
        count: keyUse.sampleSize,
    });
}

/**
 * TooltipConsumption class handles injecting consumption lines into item tooltips
 */
class TooltipConsumption {
    constructor() {
        this.unregisterObserver = null;
        this.isInitialized = false;
    }

    /**
     * Setup setting change listener (always active, even when feature is disabled)
     */
    setupSettingListener() {
        config.onSettingChange('itemTooltip_consumption', (enabled) => {
            if (enabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });
    }

    initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('itemTooltip_consumption')) return;

        this.isInitialized = true;
        this.unregisterObserver = domObserver.onClass('TooltipConsumption', 'MuiTooltip-popper', (tooltipElement) => {
            this.handleTooltip(tooltipElement);
        });
    }

    /**
     * Handle a tooltip element
     * @param {Element} tooltipElement - The tooltip popper element
     */
    async handleTooltip(tooltipElement) {
        if (tooltipElement.dataset.consumptionProcessed) return;
        tooltipElement.dataset.consumptionProcessed = 'true';

        try {
            const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
            if (!nameElement) return;

            const itemName = nameElement.textContent.trim();
            const enhancement = itemName.match(REGEX_ENHANCEMENT_LEVEL);
            const itemHrid = getItemHridFromName(enhancement ? itemName.slice(0, enhancement.index) : itemName);
            if (!itemHrid) return;

            const level = Number(enhancement?.[1] || 0);
            const consumption = getItemConsumption(itemHrid, level);
            if (consumption) this.addLines(tooltipElement, buildConsumptionLines(consumption));

            // Keys need the saved run history, so their line follows once it has been read
            const keyUse = level === 0 ? await getKeyUse(itemHrid) : null;
            if (keyUse && tooltipElement.isConnected) this.addLines(tooltipElement, [buildKeyLine(keyUse)]);
        } catch (error) {
            console.error('[TooltipConsumption] Failed to add consumption lines:', error);
        }
    }

    /**
     * Add lines to the tooltip's IN USE block, creating the block on first use.
     * @param {Element} tooltipElement - Tooltip element
     * @param {string[]} lines - Lines to show
     */
    addLines(tooltipElement, lines) {
        const tooltipText = tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');
        if (!tooltipText || lines.length === 0) return;

        let body = tooltipText.querySelector('.consumption-injected > div');
        if (!body) {
            const container = dom.createStyledDiv(
                { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
                '',
                'consumption-injected'
            );

            body = document.createElement('div');
            body.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;';

            const header = document.createElement('div');
            header.style.cssText = 'font-weight: bold; margin-bottom: 4px;';
            header.textContent = t('tooltipConsumption.headerLabel');
            body.appendChild(header);

            container.appendChild(body);
            tooltipText.appendChild(container);
        }

        for (const text of lines) {
            const line = document.createElement('div');
            line.textContent = text;
            body.appendChild(line);
        }

        dom.fixTooltipOverflow(tooltipElement);
    }

    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }
        document.querySelectorAll('.consumption-injected').forEach((el) => el.remove());
        this.isInitialized = false;
    }
}

const tooltipConsumption = new TooltipConsumption();
tooltipConsumption.setupSettingListener();

export default tooltipConsumption;
