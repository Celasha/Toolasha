/**
 * Openable Analytics Modal Injector
 * Injects a compact Actual/Expected/Luck footer + per-item value labels into the native "Opened
 * Loot" modal. Idempotent by design: injected content is located by its own marker class and
 * replaced in place, so it self-corrects regardless of whether the modal remounts for a new
 * opening or is updated in place while already displayed.
 */

import domObserver from '../../../core/dom-observer.js';
import { aggregateLuck } from './openable-analytics-luck.js';
import { formatMoney, formatSignedMoney, formatLuckPercent, luckColor } from './openable-analytics-formatters.js';
import { t } from '../../../core/i18n.js';
import openableAnalyticsDataCollector from './openable-analytics-data-collector.js';
import { formatKMB3Digits, formatWithSeparator } from '../../../utils/formatters.js';
import { getItemName } from '../../../utils/game-i18n.js';

const MODAL_CONTENT_CLASS = 'Inventory_modalContent';
const LINE_CLASS = 'toolasha-openable-analytics-line';
const GAINED_ITEMS_CLASS = 'Inventory_gainedItems';
const ITEM_CONTAINER_CLASS = 'Item_itemContainer';
const ITEM_VALUE_LABEL_CLASS = 'toolasha-openable-analytics-item-value';
const COIN_HRID = '/items/coin';

/** Compact tiny per-item annotation, e.g. `≈54K`, `≈1.10M`, `≈0` - always compact regardless of the user's number-format setting. */
function formatTinyItemValue(value) {
    return '≈' + formatKMB3Digits(Math.round(value));
}

/**
 * Tooltip explaining a derived (non-market) per-item value, e.g. an untradable cape priced from
 * the shop tokens it costs. Returns '' for ordinary market values.
 * @param {{value: number, count: number, valueSource?: Object}} item - Breakdown entry
 * @returns {string}
 */
function buildValueSourceTooltip(item) {
    const info = item.valueSource;
    if (!info || !(item.count > 0)) return '';
    const unit = item.value / item.count;

    if (info.source === 'otherSide') {
        return t(info.side === 'ask' ? 'openableAnalytics.valueSourceAtAsk' : 'openableAnalytics.valueSourceAtBid');
    }

    if (info.source === 'shopRedemption' && info.tokenCost > 0) {
        const perToken = (unit * (info.outputCount || 1)) / info.tokenCost;
        return t('openableAnalytics.valueSourceShop', {
            cost: formatWithSeparator(info.tokenCost),
            currency: getItemName(info.currencyHrid, info.currencyHrid),
            perToken: formatWithSeparator(Math.round(perToken)),
            unit: formatKMB3Digits(Math.round(unit)),
        });
    }

    return t('openableAnalytics.valueSourceCurrency', { perToken: formatWithSeparator(Math.round(unit)) });
}

function rewardItems(container, record) {
    if (!record?.gainedItems?.length) return [];
    const gainedItemsContainer = container.querySelector(`[class*="${GAINED_ITEMS_CLASS}"]`);
    const itemContainers = gainedItemsContainer
        ? gainedItemsContainer.querySelectorAll(`[class*="${ITEM_CONTAINER_CLASS}"]`)
        : [];
    return itemContainers;
}

/**
 * Never trust a generic `Inventory_modalContent` match alone. Only treat a mounted container as
 * the current monetary reward result when the DOM structurally proves it: it must contain a
 * real, non-empty gained-items section, and the given record must itself be a monetary opening
 * (at least one gained item). This also naturally excludes buff-only openables, which never
 * render a gained-items section at all.
 * @param {HTMLElement} container - Candidate `Inventory_modalContent` root
 * @param {Object|null} record - Latest normalized opening record
 * @returns {boolean}
 */
function isMonetaryRewardModal(container, record) {
    return rewardItems(container, record).length > 0;
}

/**
 * Build the inner HTML for the injected footer from the latest opening record + its lifetime
 * aggregate. The container/opened-count wording is intentionally omitted - the native result
 * already communicates what was opened and how many.
 * @param {Object} record - Latest normalized opening record
 * @param {Object} lifetimeAggregate - Lifetime aggregate for this container
 * @returns {string}
 */
function buildFooterContent(record, lifetimeAggregate) {
    const actualPartial = !record.actualValueComplete;
    const actualText = `${formatMoney(record.actualValue)}${
        actualPartial
            ? ` <span title="${t('openableAnalytics.gainedItemPartialTooltip')}">${t('openableAnalytics.partialLabel')}</span>`
            : ''
    }`;
    const expectedText = record.expectedValueAvailable ? formatMoney(record.expectedValue) : '—';
    const luckAvailable = record.luckValue !== null && record.luckValue !== undefined;
    const luckTooltipText = t('openableAnalytics.luckTooltip');
    const luckTitle = luckAvailable
        ? luckTooltipText
        : t('openableAnalytics.luckUnavailableTooltip', { luckTooltip: luckTooltipText });
    const luckText = luckAvailable
        ? `<span style="color:${luckColor(record.luckValue)}">${formatSignedMoney(record.luckValue)}${formatLuckPercent(record.luckPercent)}</span>`
        : '—';

    const currentLine = `${t('openableAnalytics.actualLabel')} ${actualText} · ${t('openableAnalytics.expectedLabel')} ${expectedText} · <span title="${luckTitle}">${t('openableAnalytics.luckShortLabel')}</span> ${luckText}`;

    // Suppress a Lifetime row that would just repeat this exact first event: semantically, this
    // container's Lifetime consists of nothing but this one live event and no imported data.
    const isOnlyEverEvent = lifetimeAggregate.eventsCount === 1 && !lifetimeAggregate.hasImportedData;
    const {
        luckEligible: lifetimeLuckAvailable,
        luckValue: lifetimeLuckValue,
        luckPercent: lifetimeLuckPercent,
    } = aggregateLuck(lifetimeAggregate);

    const viewLink = `<span class="toolasha-openable-analytics-view-link" style="cursor:pointer;text-decoration:underline">${t('openableAnalytics.viewAnalyticsLink')}</span>`;
    const lifetimeLine = isOnlyEverEvent
        ? viewLink
        : `${t('openableAnalytics.lifetimeScopeLabel')} ×${lifetimeAggregate.containersOpened}${
              lifetimeLuckAvailable
                  ? ` · ${t('openableAnalytics.luckShortLabel')} <span style="color:${luckColor(lifetimeLuckValue)}">${formatSignedMoney(lifetimeLuckValue)}${formatLuckPercent(lifetimeLuckPercent)}</span>`
                  : ''
          } · ${viewLink}`;

    return `<div>${currentLine}</div><div style="opacity:0.75">${lifetimeLine}</div>`;
}

class OpenableAnalyticsModalInjector {
    constructor() {
        this.isInitialized = false;
        this.unregisterObserver = null;
        this.unregisterItemObserver = null;
        this.unsubscribeCollector = null;
        this.viewAnalyticsHandler = null;
    }

    initialize({ onViewAnalytics } = {}) {
        if (this.isInitialized) return;
        this.isInitialized = true;
        this.viewAnalyticsHandler = onViewAnalytics || null;

        this.unregisterObserver = domObserver.onClass('openableAnalyticsModal', MODAL_CONTENT_CLASS, (node) =>
            this.tryInject(node)
        );

        // Per-item labels need to react to the item icons themselves, not just the modal
        // container: if the native modal stays mounted and updates in place for a new opening
        // (rather than remounting), the modal-level observer above never fires again, but React
        // still has to insert fresh Item_itemContainer nodes for the new gained items - this
        // catches that update with the DOM already in its post-render state.
        this.unregisterItemObserver = domObserver.onClass(
            'openableAnalyticsModalItems',
            ITEM_CONTAINER_CLASS,
            (node) => {
                const container = node.closest(`[class*="${MODAL_CONTENT_CLASS}"]`);
                if (!container) return;
                this.reconcileModal(container);
            }
        );

        // Data-driven fallback: covers the footer (and opportunistically the per-item labels)
        // as soon as new data arrives, ahead of any DOM mutation.
        this.unsubscribeCollector = openableAnalyticsDataCollector.onUpdate(() => this.refreshMountedModal());
    }

    tryInject(container) {
        if (!container?.classList) return;
        const className = typeof container.className === 'string' ? container.className : '';
        if (!className.includes(MODAL_CONTENT_CLASS)) return;

        this.reconcileModal(container);
    }

    refreshMountedModal() {
        const container = document.querySelector(`[class*="${MODAL_CONTENT_CLASS}"]`);
        if (!container) return;

        this.reconcileModal(container);
    }

    /**
     * If ownership cannot be established (not a monetary reward modal), any previously injected
     * OA content is stripped instead of left stale - this also handles the native modal being
     * reused from a monetary opening into a buff-only result.
     * @param {HTMLElement} container - Candidate `Inventory_modalContent` root
     */
    reconcileModal(container) {
        if (!this.isInitialized) return;

        const record = openableAnalyticsDataCollector.getLatestRecord();

        const itemContainers = rewardItems(container, record);
        if (!itemContainers.length) {
            this.clearOwnedDom(container);
            return;
        }

        this.renderFooter(container, record);
        this.renderItemValueLabels(container, record, itemContainers);
    }

    renderFooter(container, record) {
        const lifetimeAggregate = openableAnalyticsDataCollector.getLifetimeAggregate(record.containerHrid);

        let line = container.querySelector(`.${LINE_CLASS}`);
        if (!line) {
            line = document.createElement('div');
            line.className = LINE_CLASS;
            line.style.cssText = 'font-size:12px;margin:6px 0;';
            // Place after all native reward content, immediately above the native Close button,
            // which the client always renders as the final child of modalContent.
            container.insertBefore(line, container.lastElementChild);
        }

        line.innerHTML = buildFooterContent(record, lifetimeAggregate);

        const viewLink = line.querySelector('.toolasha-openable-analytics-view-link');
        if (viewLink && this.viewAnalyticsHandler) {
            viewLink.onclick = () => this.viewAnalyticsHandler(record.containerHrid);
        }
    }

    /**
     * Labels assume native icon order matches the breakdown. Different counts suppress
     * labels, but equal-length reordering is not detectable from position alone.
     * @param {HTMLElement} container - The modal's `Inventory_modalContent` root
     * @param {Object} record - Latest normalized opening record
     * @param {NodeList} itemContainers - Item icon nodes inside the gained-items section
     */
    renderItemValueLabels(container, record, itemContainers) {
        container.querySelectorAll(`.${ITEM_VALUE_LABEL_CLASS}`).forEach((label) => label.remove());

        const breakdown = record.actualValueBreakdown || [];
        if (itemContainers.length !== breakdown.length) return;

        itemContainers.forEach((itemEl, index) => {
            const item = breakdown[index];
            if (item.itemHrid === COIN_HRID) return; // native quantity already equals face value
            if (!item.resolved) return; // no fabricated/placeholder label for an unpriced item

            const label = document.createElement('div');
            label.className = ITEM_VALUE_LABEL_CLASS;
            label.style.cssText = 'font-size:10px; text-align:center; opacity:0.85;';
            label.textContent = formatTinyItemValue(item.value);
            const sourceTooltip = buildValueSourceTooltip(item);
            if (sourceTooltip) {
                label.title = sourceTooltip;
                label.style.cursor = 'help';
            }
            itemEl.appendChild(label);
        });
    }

    /**
     * Remove owned labels and footer, preserving native content.
     * @param {ParentNode} container
     */
    clearOwnedDom(container) {
        container.querySelectorAll(`.${LINE_CLASS}, .${ITEM_VALUE_LABEL_CLASS}`).forEach((el) => el.remove());
    }

    cleanup() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }
        if (this.unregisterItemObserver) {
            this.unregisterItemObserver();
            this.unregisterItemObserver = null;
        }
        if (this.unsubscribeCollector) {
            this.unsubscribeCollector();
            this.unsubscribeCollector = null;
        }
        this.viewAnalyticsHandler = null;
        this.isInitialized = false;

        // Remove any OA-owned DOM left in the document (e.g. a modal still open when the
        // feature/character is toggled off), and guarantee a stale/queued observer callback
        // cannot reinject after this point since isInitialized is now false.
        this.clearOwnedDom(document);
    }
}

const openableAnalyticsModalInjector = new OpenableAnalyticsModalInjector();

export default openableAnalyticsModalInjector;
export { isMonetaryRewardModal, MODAL_CONTENT_CLASS, LINE_CLASS, ITEM_CONTAINER_CLASS, ITEM_VALUE_LABEL_CLASS };
