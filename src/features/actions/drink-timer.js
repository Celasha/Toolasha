/**
 * Drink Timer
 * Displays remaining drink time per slot inside each non-combat skill panel's
 * consumables section. Warns when any drink falls below the configured threshold
 * and highlights if the queued actions will outlast available drink supply.
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import { calculateDrinkRemainingSeconds, calculateQueueTimeSeconds } from '../../utils/drink-calculator.js';
import { getItemName } from '../../utils/game-i18n.js';

const SECONDS_PER_HOUR = 3600;
const SLOT_CLASS = 'ActionTypeConsumableSlots_actionTypeConsumableSlots';
const SLOT_SELECTOR = `[class*="${SLOT_CLASS}"]`;
const PANEL_CLASSES = [
    'GatheringProductionSkillPanel_consumablesContainer',
    'AlchemyPanel_consumablesContainer',
    'EnhancingPanel_consumablesContainer',
];
const PANEL_SELECTOR = PANEL_CLASSES.map((name) => `[class*="${name}"]`).join(', ');

class DrinkTimer {
    constructor() {
        this.initialized = false;
        this.observers = [];
        this.panels = new Set();
        this.pendingSlots = new Set();
        this.renderedTimers = new WeakMap();
    }

    /**
     * Setup setting change listener (always active, even when feature is disabled)
     */
    setupSettingListener() {
        config.onSettingChange('drinkTimer', (enabled) => {
            if (enabled) {
                this.initialize();
            } else {
                this.cleanup();
            }
        });
    }

    initialize() {
        if (this.initialized) return;
        if (!config.getSetting('drinkTimer')) return;

        // The slots may arrive after the wrapper, or before React assigns the wrapper's
        // class. Keep unresolved slots as local anchors for the next inventory update.
        const trackPanel = (element) => {
            if (!element.isConnected) return;
            this._pruneDetached();
            if (element.matches(SLOT_SELECTOR)) {
                const panel = element.closest(PANEL_SELECTOR);
                if (!panel) {
                    this.pendingSlots.add(element);
                    return;
                }
                this.panels.add(panel);
                this._updatePanel(panel);
            } else {
                this.panels.add(element);
                this._updatePanel(element);
            }
        };
        this.observers.push(domObserver.onClass('DrinkTimer', [...PANEL_CLASSES, SLOT_CLASS], trackPanel));
        this.observers.push(
            domObserver.onReady('DrinkTimer', () => {
                document.querySelectorAll(PANEL_SELECTOR).forEach(trackPanel);
                document.querySelectorAll(SLOT_SELECTOR).forEach((slot) => {
                    if (!slot.closest(PANEL_SELECTOR)) this.pendingSlots.add(slot);
                });
            })
        );

        const onUpdate = () => this._updateAllPanels();
        dataManager.on('consumables_updated', onUpdate);
        dataManager.on('items_updated', onUpdate);
        this.observers.push(() => {
            dataManager.off('consumables_updated', onUpdate);
            dataManager.off('items_updated', onUpdate);
        });

        this.initialized = true;
    }

    _pruneDetached() {
        for (const panel of this.panels) if (!panel.isConnected) this.panels.delete(panel);
        for (const slot of this.pendingSlots) if (!slot.isConnected) this.pendingSlots.delete(slot);
    }

    _updateAllPanels() {
        this._pruneDetached();
        for (const slot of this.pendingSlots) {
            const panel = slot.closest(PANEL_SELECTOR);
            if (panel) {
                this.panels.add(panel);
                this.pendingSlots.delete(slot);
            }
        }
        for (const panel of this.panels) {
            if (panel.matches(PANEL_SELECTOR)) this._updatePanel(panel);
        }
    }

    _updatePanel(consumablesContainer) {
        const previous = consumablesContainer.querySelector('.mwi-drink-timer');
        const slotsEl = consumablesContainer.querySelector(SLOT_SELECTOR);
        const actionTypeHrid = slotsEl && this._getActionTypeHrid(slotsEl);
        const drinks =
            actionTypeHrid && actionTypeHrid !== '/action_types/combat'
                ? calculateDrinkRemainingSeconds(actionTypeHrid)
                : [];
        if (!drinks.length) {
            previous?.remove();
            return;
        }

        const thresholdSeconds = config.getSettingValue('drinkTimer_warningThreshold', 24) * SECONDS_PER_HOUR;
        const queueSeconds = calculateQueueTimeSeconds(actionTypeHrid);

        // Per-drink time row
        const drinkParts = drinks.map(({ itemHrid, name, totalSeconds }) => {
            const color =
                totalSeconds < SECONDS_PER_HOUR ? '#ef4444' : totalSeconds < thresholdSeconds ? '#f0a830' : '#9ca3af';
            const low = totalSeconds < thresholdSeconds;
            const prefix = low ? '⚠ ' : '';
            const titleAttr = low ? ` title="${t('warningHover.lowDrinkSupply')}"` : '';
            return `<span style="color:${color};"${titleAttr}>${prefix}${getItemName(itemHrid, name)}: ${this._formatTime(totalSeconds)}</span>`;
        });
        const drinkHtml = drinkParts.join('<span style="color:#4b5563;"> · </span>');
        let warning = '';

        // Queue warning row
        if (queueSeconds > 0) {
            const minDrinkSeconds = Math.min(...drinks.map((d) => d.totalSeconds));
            const shortfall = queueSeconds - minDrinkSeconds;
            if (shortfall > 0) {
                const shortDrink = drinks.find((d) => d.totalSeconds === minDrinkSeconds);
                warning = t('drinkTimer.queueOutlastsWarning', {
                    queueTime: this._formatTime(queueSeconds),
                    drinkName: getItemName(shortDrink.itemHrid, shortDrink.name),
                    shortfallTime: this._formatTime(shortfall),
                });
            }
        }

        // Counts change much more often than the displayed minutes or days.
        const last = this.renderedTimers.get(previous);
        if (previous === slotsEl.nextElementSibling && last?.drinkHtml === drinkHtml && last.warning === warning)
            return;
        previous?.remove();
        const wrapper = document.createElement('div');
        wrapper.className = 'mwi-drink-timer';
        wrapper.style.cssText = 'padding: 3px 8px 4px; font-size: 11px; line-height: 1.5;';
        const drinkRow = document.createElement('div');
        drinkRow.innerHTML = drinkHtml;
        wrapper.appendChild(drinkRow);
        if (warning) {
            const queueRow = document.createElement('div');
            queueRow.style.color = '#f0a830';
            queueRow.textContent = warning;
            wrapper.appendChild(queueRow);
        }
        this.renderedTimers.set(wrapper, { drinkHtml, warning });
        slotsEl.insertAdjacentElement('afterend', wrapper);
    }

    /**
     * Get actionTypeHrid from the ActionTypeConsumableSlots element via fiber.
     * The prop lives one level up in the return fiber.
     */
    _getActionTypeHrid(slotsEl) {
        const root = document.getElementById('root');
        const rootFiber = root?._reactRootContainer?.current || root?._reactRootContainer?._internalRoot?.current;
        if (!rootFiber) return null;

        function walk(f, target) {
            if (!f) return null;
            if (f.stateNode === target) return f;
            return walk(f.child, target) || walk(f.sibling, target);
        }

        const fiber = walk(rootFiber, slotsEl);
        return fiber?.return?.memoizedProps?.actionTypeHrid ?? null;
    }

    _formatTime(seconds) {
        if (seconds <= 0) return '0m';
        const h = Math.floor(seconds / SECONDS_PER_HOUR);
        const m = Math.floor((seconds % SECONDS_PER_HOUR) / 60);
        if (h >= 48) return `${Math.round(seconds / 86400)}d`;
        if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
        return `${m}m`;
    }

    cleanup() {
        this.observers.forEach((fn) => fn());
        this.observers = [];
        this.panels.clear();
        this.pendingSlots.clear();
        document.querySelectorAll('.mwi-drink-timer').forEach((el) => el.remove());
        this.initialized = false;
    }
}

const drinkTimer = new DrinkTimer();
drinkTimer.setupSettingListener();

export default {
    name: 'Drink Timer',
    initialize: () => drinkTimer.initialize(),
    cleanup: () => drinkTimer.cleanup(),
};
