/**
 * Openable Analytics UI
 * Character-scoped Analytics popup: Session/Lifetime toggle, single-open accordion of containers,
 * per-container Actual/Expected/Luck + Loot table, and a collapsed Manage Data section for
 * historical imports and destructive resets. One mounted shell is reused for all interactions -
 * content is rebuilt in place rather than tearing down and recreating the whole popup.
 */

import config from '../../../core/config.js';
import { t } from '../../../core/i18n.js';
import dataManager from '../../../core/data-manager.js';
import domObserver from '../../../core/dom-observer.js';
import { formatLargeNumber, formatFixed } from '../../../utils/formatters.js';
import { getItemName } from '../../../utils/game-i18n.js';
import openableAnalyticsDataCollector from './openable-analytics-data-collector.js';
import openableAnalyticsModalInjector, { formatLuckPercent, luckColor } from './openable-analytics-modal-injector.js';
import { detectImportSource, parseEdibleExport, parseCombatSuiteExport } from './openable-analytics-import-parsers.js';
import { calculateOpeningCost, calculateEntryKeyCost } from './openable-analytics-cost.js';
import { calculateCharacterLuck } from './openable-analytics-character.js';

const INVENTORY_FILTER_CONTAINER_CLASS = 'Inventory_itemFilterContainer';
const INVENTORY_BUTTON_CLASS = 'toolasha-openable-analytics-inventory-button';
const NETWORTH_ICON_ROW_CLASS = 'mwi-networth-icon-row';
const NETWORTH_BUTTON_CLASS = 'toolasha-openable-analytics-networth-button';

const IMPORT_SOURCE_LABELS = {
    'import:edible': 'Edible Tools',
    'import:mwi-combat-suite': 'MWI Combat Suite',
};

function containerLabel(containerHrid) {
    const details = dataManager.getItemDetails(containerHrid);
    return getItemName(containerHrid, details?.name || containerHrid);
}

function containerSortIndex(containerHrid) {
    return dataManager.getItemDetails(containerHrid)?.sortIndex ?? 9999;
}

function itemLabel(itemHrid) {
    const details = dataManager.getItemDetails(itemHrid);
    return getItemName(itemHrid, details?.name || itemHrid);
}

/** Signed large-number formatting for Luck: explicit `+` on positive, native `-` on negative, neutral on exactly zero. */
function formatSignedLargeNumber(value) {
    const rounded = Math.round(value);
    const sign = rounded > 0 ? '+' : '';
    return sign + formatLargeNumber(rounded);
}

function readEdibleLocalStorage() {
    try {
        return localStorage.getItem('Edible_Tools');
    } catch {
        return null;
    }
}

/**
 * Sort Loot rows: positive known value descending, then known-zero rows, then unavailable-value
 * rows, then alphabetically by display name as a tie-breaker. Uses property existence (not
 * truthiness) so a legitimate resolved value of 0 is never treated the same as "unavailable".
 */
function sortLootEntries(entries, itemValueTotals) {
    const rank = (itemHrid) => {
        if (!(itemHrid in itemValueTotals)) return 2;
        return itemValueTotals[itemHrid] > 0 ? 0 : 1;
    };
    return [...entries].sort(([hridA], [hridB]) => {
        const rankA = rank(hridA);
        const rankB = rank(hridB);
        if (rankA !== rankB) return rankA - rankB;
        if (rankA === 0) return itemValueTotals[hridB] - itemValueTotals[hridA];
        return itemLabel(hridA).localeCompare(itemLabel(hridB));
    });
}

class OpenableAnalyticsUI {
    constructor() {
        this.isInitialized = false;
        this.popupOverlay = null;
        this.popupBody = null;
        this.scope = 'lifetime';
        this.expandedContainer = null;
        this.manageDataOpen = false;
        this.pendingImport = null;
        this.mutationInFlight = false;
        this.deleteContainerError = null;
        this.deleteAllError = null;
        this.unregisterInventoryButtonObserver = null;
        this.unregisterNetworthButtonObserver = null;
        this.unsubscribeStateChange = null;
        this.itemsSpriteUrl = null;
    }

    initialize() {
        if (this.isInitialized) return;
        this.isInitialized = true;

        openableAnalyticsModalInjector.initialize({
            onViewAnalytics: (containerHrid) => this.showPopup({ containerHrid }),
        });

        // Persistent entry point: the "View Analytics" link inside the Opened Loot footer only
        // exists right after opening something. This button in the Inventory panel's always-
        // rendered search bar row lets it be opened at any time. Catch up on any matching
        // container that already exists before this feature initialized (OA-RUNTIME-1), in
        // addition to watching for future mounts. It's superseded by injectNetworthButton()
        // below whenever the Net Worth icon row is available, and only stays as the visible
        // entry point when that row doesn't exist (Inventory Summary Panel disabled).
        this.unregisterInventoryButtonObserver = domObserver.onClass(
            'openableAnalyticsInventoryButton',
            INVENTORY_FILTER_CONTAINER_CLASS,
            (node) => this.injectInventoryButton(node)
        );
        document
            .querySelectorAll(`[class*="${INVENTORY_FILTER_CONTAINER_CLASS}"]`)
            .forEach((node) => this.injectInventoryButton(node));

        // Preferred entry point: grouped with the Net Worth panel's other icon buttons. Its
        // row is rebuilt (innerHTML) on every networth update, so this fires again each time
        // and re-inserts the button.
        this.unregisterNetworthButtonObserver = domObserver.onClass(
            'openableAnalyticsNetworthButton',
            NETWORTH_ICON_ROW_CLASS,
            (node) => this.injectNetworthButton(node)
        );
        document.querySelectorAll(`.${NETWORTH_ICON_ROW_CLASS}`).forEach((node) => this.injectNetworthButton(node));

        this.unsubscribeStateChange = openableAnalyticsDataCollector.onStateChange(() => this.refreshIfMounted());
    }

    createButton(className) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = '🎁';
        button.title = t('openableAnalytics.title');
        button.setAttribute('aria-label', t('openableAnalytics.title'));
        button.onclick = () => this.showPopup();
        return button;
    }

    injectInventoryButton(container) {
        // Fail closed against a stale/captured observer callback firing after cleanup() has
        // already torn down this feature's lifecycle.
        if (!this.isInitialized) return;
        if (container.querySelector(`.${INVENTORY_BUTTON_CLASS}`)) return;
        // The Net Worth icon row is the preferred home for this button; only fall back to the
        // filter row when that row doesn't exist (Inventory Summary Panel disabled).
        if (document.querySelector(`.${NETWORTH_ICON_ROW_CLASS}`)) return;

        const button = this.createButton(INVENTORY_BUTTON_CLASS);
        button.style.cssText =
            'cursor:pointer; margin-left:8px; font-size:16px; display:inline-flex; align-items:center; background:none; border:none; padding:2px;';

        container.appendChild(button);
    }

    injectNetworthButton(container) {
        if (!this.isInitialized) return;
        if (container.querySelector(`.${NETWORTH_BUTTON_CLASS}`)) return;

        // Now that the preferred row exists, the filter-row fallback button is redundant.
        document.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`).forEach((button) => button.remove());

        const button = this.createButton(NETWORTH_BUTTON_CLASS);
        button.style.cssText =
            'cursor:pointer; font-size:14px; opacity:0.7; padding:2px 4px; border-radius:3px; line-height:1; background:none; border:none; display:inline-flex; align-items:center;';

        const toggle = container.querySelector('#mwi-networth-toggle');
        if (toggle?.nextSibling) {
            container.insertBefore(button, toggle.nextSibling);
        } else {
            container.appendChild(button);
        }
    }

    /**
     * @param {Object} [options]
     * @param {string} [options.containerHrid] - When provided (View Analytics from a footer),
     *      opens Lifetime with this container expanded and scrolled into view. Without it
     *      (persistent Inventory entry point), opens Lifetime with all rows collapsed.
     */
    showPopup({ containerHrid } = {}) {
        this.scope = 'lifetime';
        this.expandedContainer =
            containerHrid && openableAnalyticsDataCollector.getKnownContainers().includes(containerHrid)
                ? containerHrid
                : null;
        this.manageDataOpen = false;
        this.pendingImport = null;

        if (!this.popupOverlay) {
            this.buildShell();
        }
        this.renderBody();

        if (this.expandedContainer) {
            const row = [...this.popupBody.querySelectorAll('[data-container-hrid]')].find(
                (el) => el.dataset.containerHrid === this.expandedContainer
            );
            row?.scrollIntoView?.({ block: 'nearest' });
        }
    }

    closePopup() {
        if (this.popupOverlay) {
            this.popupOverlay.remove();
            this.popupOverlay = null;
            this.popupBody = null;
        }
    }

    /** Refresh in-place content only while the popup is currently mounted; never opens/recreates it. */
    refreshIfMounted() {
        if (!this.popupOverlay) return;
        const scrollTop = this.popupBody.scrollTop;
        this.renderBody();
        this.popupBody.scrollTop = scrollTop;
    }

    buildShell() {
        const textColor = config.COLOR_TEXT_PRIMARY;

        const overlay = document.createElement('div');
        overlay.className = 'toolasha-openable-analytics-overlay';
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0, 0, 0, 0.7); z-index: 10000;
            display: flex; align-items: center; justify-content: center;
        `;

        const popup = document.createElement('div');
        popup.className = 'toolasha-openable-analytics-popup';
        popup.style.cssText = `
            background: #1a1a1a; border: 2px solid #3a3a3a; border-radius: 8px;
            color: ${textColor}; width: min(560px, 92vw); max-height: 85vh;
            display: flex; flex-direction: column; box-sizing: border-box; min-width: 0;
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            display: flex; justify-content: space-between; align-items: center;
            padding: 16px 20px; border-bottom: 2px solid #3a3a3a; flex-shrink: 0;
        `;

        const titleWrap = document.createElement('div');
        const title = document.createElement('h2');
        title.textContent = t('openableAnalytics.title');
        title.style.cssText = `margin: 0; color: ${textColor}; font-size: 20px;`;
        const characterName = document.createElement('div');
        characterName.style.cssText = 'font-size:12px; opacity:0.7; margin-top:2px;';
        characterName.textContent = dataManager.getCurrentCharacterName() || '';
        titleWrap.appendChild(title);
        titleWrap.appendChild(characterName);

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = '×';
        closeButton.setAttribute('aria-label', t('openableAnalytics.closeAriaLabel'));
        closeButton.style.cssText = `background: none; border: none; color: ${textColor}; font-size: 28px; cursor: pointer; padding: 0; line-height: 1;`;
        closeButton.onclick = () => this.closePopup();

        header.appendChild(titleWrap);
        header.appendChild(closeButton);
        popup.appendChild(header);

        const body = document.createElement('div');
        body.className = 'toolasha-openable-analytics-body';
        body.style.cssText = 'padding: 16px 20px; overflow-y: auto; min-width: 0;';
        popup.appendChild(body);

        overlay.appendChild(popup);
        document.body.appendChild(overlay);

        overlay.onclick = (e) => {
            if (e.target === overlay) this.closePopup();
        };

        this.popupOverlay = overlay;
        this.popupBody = body;
    }

    getContainersForScope() {
        return this.scope === 'session'
            ? openableAnalyticsDataCollector.getSessionContainers()
            : openableAnalyticsDataCollector.getKnownContainers();
    }

    getAggregate(containerHrid) {
        return this.scope === 'session'
            ? openableAnalyticsDataCollector.getSessionAggregate(containerHrid)
            : openableAnalyticsDataCollector.getLifetimeAggregate(containerHrid);
    }

    setScope(scope) {
        if (scope === this.scope) return;
        this.scope = scope;
        const stillExists = this.getContainersForScope().includes(this.expandedContainer);
        if (!stillExists) this.expandedContainer = null;
        this.renderBody();
    }

    toggleContainer(containerHrid) {
        this.expandedContainer = this.expandedContainer === containerHrid ? null : containerHrid;
        this.renderBody();
    }

    renderBody() {
        if (!this.popupBody) return;
        this.popupBody.innerHTML = '';

        this.popupBody.appendChild(this.buildScopeToggle());

        const containers = this.getContainersForScope();
        if (!this.getContainersForScope().includes(this.expandedContainer)) {
            this.expandedContainer = null;
        }

        if (containers.length === 0) {
            this.popupBody.appendChild(this.buildEmptyState());
        } else {
            const characterSummary = this.buildCharacterSummary(containers);
            if (characterSummary) this.popupBody.appendChild(characterSummary);
            this.popupBody.appendChild(this.buildAccordion(containers));
        }

        this.popupBody.appendChild(this.buildManageData());
    }

    buildScopeToggle() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'display:flex; gap:6px; margin-bottom:14px;';

        for (const scope of ['session', 'lifetime']) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent =
                scope === 'session'
                    ? t('openableAnalytics.sessionScopeLabel')
                    : t('openableAnalytics.lifetimeScopeLabel');
            const active = scope === this.scope;
            button.style.cssText = `
                flex:1; padding:6px 10px; border-radius:4px; cursor:pointer; font-size:13px;
                border:1px solid ${active ? config.COLOR_ACCENT : '#4a4a4a'};
                background:${active ? config.COLOR_ACCENT : '#2a2a2a'};
                color:${active ? '#0a0a0a' : '#fff'};
            `;
            button.onclick = () => this.setScope(scope);
            wrapper.appendChild(button);
        }

        return wrapper;
    }

    buildEmptyState() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'opacity:0.75; padding:12px 0; font-size:13px; line-height:1.5;';

        if (this.scope === 'session') {
            wrapper.textContent = t('openableAnalytics.emptyStateSession');
            return wrapper;
        }

        wrapper.innerHTML = t('openableAnalytics.emptyStateLifetime');
        const importLink = document.createElement('span');
        importLink.textContent = t('openableAnalytics.importHistoryLabel');
        importLink.style.cssText = 'cursor:pointer; text-decoration:underline;';
        importLink.onclick = () => {
            this.manageDataOpen = true;
            this.renderBody();
            this.popupBody.querySelector('.toolasha-openable-analytics-manage-data')?.scrollIntoView();
        };
        wrapper.appendChild(importLink);
        return wrapper;
    }

    /**
     * Character-wide Actual / Expected / Luck across every container in the current scope. A single
     * container would only repeat its own row, so the summary needs at least two.
     * @param {Array<string>} containers
     * @returns {HTMLElement|null}
     */
    buildCharacterSummary(containers) {
        if (containers.length < 2) return null;

        const character = calculateCharacterLuck(
            containers.map((containerHrid) => ({ containerHrid, aggregate: this.getAggregate(containerHrid) }))
        );
        if (character.includedCount === 0) return null;

        const wrapper = document.createElement('div');
        wrapper.className = 'toolasha-openable-analytics-character';
        wrapper.style.cssText = 'border:1px solid #3a3a3a; border-radius:6px; padding:8px 10px; margin-bottom:14px;';

        const column = (label, valueText, color) => {
            const col = document.createElement('div');
            col.style.textAlign = 'right';
            const header = document.createElement('div');
            header.style.cssText = 'opacity:0.7; font-size:11px;';
            header.textContent = label;
            const value = document.createElement('div');
            value.textContent = valueText;
            if (color) value.style.color = color;
            col.appendChild(header);
            col.appendChild(value);
            return col;
        };

        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:center; gap:12px; font-size:13px;';

        const title = document.createElement('div');
        title.style.cssText = 'flex:1; min-width:0; font-weight:600;';
        title.textContent = `${t('openableAnalytics.characterSummaryTitle')} ×${formatLargeNumber(character.openings)}`;
        row.appendChild(title);
        row.appendChild(column(t('openableAnalytics.actualLabel'), formatLargeNumber(character.actualTotal)));
        row.appendChild(column(t('openableAnalytics.expectedLabel'), formatLargeNumber(character.expectedTotal)));

        const luckText =
            formatSignedLargeNumber(character.luckValue) +
            (character.luckPercent !== null ? formatLuckPercent(character.luckPercent) : '');
        const luckCol = column(t('openableAnalytics.luckLabel'), luckText, luckColor(character.luckValue));
        luckCol.firstChild.title = t('openableAnalytics.luckTooltip');
        row.appendChild(luckCol);
        wrapper.appendChild(row);

        if (character.sigma !== null) {
            const sigmaSign = character.sigma > 0 ? '+' : '';
            const sigma = document.createElement('div');
            sigma.style.cssText = 'font-size:11px; opacity:0.8; margin-top:4px; text-align:right;';
            sigma.title = t('openableAnalytics.characterSigmaTooltip');
            sigma.textContent = t('openableAnalytics.characterSigmaLine', {
                sigma: `${sigmaSign}${formatFixed(character.sigma, 2)}`,
                range: formatLargeNumber(character.stdDev),
            });
            wrapper.appendChild(sigma);
        }

        if (character.excludedCount > 0) {
            const note = document.createElement('div');
            note.style.cssText = 'font-size:11px; opacity:0.7; margin-top:4px; text-align:right;';
            note.textContent = t('openableAnalytics.characterExcludedNote', { count: character.excludedCount });
            wrapper.appendChild(note);
        }

        return wrapper;
    }

    buildAccordion(containers) {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'margin-bottom:16px;';

        // Stable game-native order (item sortIndex) - never reordered by Luck/value/count/recent activity.
        const sorted = [...containers].sort((a, b) => containerSortIndex(a) - containerSortIndex(b));

        for (const containerHrid of sorted) {
            wrapper.appendChild(this.buildAccordionRow(containerHrid));
        }

        return wrapper;
    }

    buildAccordionRow(containerHrid) {
        const aggregate = this.getAggregate(containerHrid);
        const isOpen = this.expandedContainer === containerHrid;

        const details = document.createElement('details');
        details.dataset.containerHrid = containerHrid;
        details.open = isOpen;
        details.style.cssText = 'border-bottom:1px solid #2a2a2a; padding:6px 0;';

        const summary = document.createElement('summary');
        summary.style.cssText =
            'cursor:pointer; display:flex; align-items:center; gap:8px; list-style:none; font-size:13px;';
        summary.onclick = (e) => {
            e.preventDefault();
            this.toggleContainer(containerHrid);
        };

        const name = document.createElement('span');
        name.style.cssText =
            'flex:1; min-width:0; display:flex; align-items:center; gap:5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;';
        const icon = this.createItemIcon(containerHrid, 16);
        if (icon) name.appendChild(icon);
        const nameText = document.createElement('span');
        nameText.textContent = containerLabel(containerHrid);
        nameText.style.cssText = 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0;';
        name.appendChild(nameText);

        const count = document.createElement('span');
        count.textContent = `×${aggregate.containersOpened}`;
        count.style.cssText = 'flex-shrink:0; opacity:0.8;';

        if (aggregate.hasImportedData) {
            const infoMark = document.createElement('span');
            infoMark.textContent = 'ⓘ';
            infoMark.title = t('openableAnalytics.includesImportedDataTooltip');
            infoMark.style.cssText = `flex-shrink:0; color:${config.COLOR_INFO};`;
            count.appendChild(document.createTextNode(' '));
            count.appendChild(infoMark);
        }

        const luckEligible =
            (aggregate.valuationRecordCount || 0) > 0 &&
            aggregate.luckEligibleRecordCount === aggregate.valuationRecordCount;
        const luckValue = luckEligible ? aggregate.actualValueTotal - aggregate.expectedValueTotal : null;
        const luckPercent =
            luckEligible && aggregate.expectedValueTotal > 0 ? (luckValue / aggregate.expectedValueTotal) * 100 : null;

        const luck = document.createElement('span');
        luck.style.cssText = 'flex-shrink:0; min-width:56px; text-align:right;';
        if (!luckEligible) {
            luck.textContent = '—';
        } else if (luckPercent !== null) {
            luck.textContent = formatLuckPercent(luckPercent)
                .trim()
                .replace(/^\(|\)$/g, '');
            luck.style.color = luckColor(luckValue);
        } else {
            // Complete Expected of exactly zero: percent is meaningless, but the absolute Luck
            // value is still valid - show that instead of making the row look unavailable.
            luck.textContent = formatSignedLargeNumber(luckValue);
            luck.style.color = luckColor(luckValue);
        }

        summary.appendChild(name);
        summary.appendChild(count);
        summary.appendChild(luck);
        details.appendChild(summary);

        if (isOpen) {
            details.appendChild(this.buildExpandedDetails(containerHrid, aggregate));
        }

        return details;
    }

    buildExpandedDetails(containerHrid, aggregate) {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'padding:10px 4px 4px 4px;';

        const luckEligible =
            (aggregate.valuationRecordCount || 0) > 0 &&
            aggregate.luckEligibleRecordCount === aggregate.valuationRecordCount;
        const luckValue = luckEligible ? aggregate.actualValueTotal - aggregate.expectedValueTotal : null;
        const luckPercent =
            luckEligible && aggregate.expectedValueTotal > 0 ? (luckValue / aggregate.expectedValueTotal) * 100 : null;

        const actualComplete = (aggregate.actualValuePartialEvents || 0) === 0;
        const openingCost = calculateOpeningCost(containerHrid, aggregate.containersOpened);
        const profitEligible = actualComplete && openingCost.complete;
        const profitValue = profitEligible ? aggregate.actualValueTotal - openingCost.cost : null;
        const entryKeyCost = calculateEntryKeyCost(containerHrid, aggregate.containersOpened);
        const netProfitEligible = !!entryKeyCost && profitEligible && entryKeyCost.complete;
        const netProfitValue = netProfitEligible ? profitValue - entryKeyCost.cost : null;

        const summaryRow = document.createElement('div');
        summaryRow.style.cssText = 'display:flex; justify-content:space-between; margin-bottom:10px; font-size:13px;';

        const actualCol = document.createElement('div');
        actualCol.innerHTML = `<div style="opacity:0.7; font-size:11px;">${t('openableAnalytics.actualLabel')}</div>${formatLargeNumber(aggregate.actualValueTotal)}${aggregate.actualValuePartialEvents > 0 ? ` <span title="${t('openableAnalytics.partialTooltip')}">${t('openableAnalytics.partialLabel')}</span>` : ''}`;

        const expectedCol = document.createElement('div');
        const expectedHasAny = aggregate.expectedValueAvailableEvents > 0;
        expectedCol.innerHTML = `<div style="opacity:0.7; font-size:11px;">${t('openableAnalytics.expectedLabel')}</div>${expectedHasAny ? formatLargeNumber(aggregate.expectedValueTotal) : '—'}`;

        const profitCol = document.createElement('div');
        profitCol.style.textAlign = 'right';
        const profitHeader = document.createElement('div');
        profitHeader.style.cssText = 'opacity:0.7; font-size:11px;';
        profitHeader.textContent = t('openableAnalytics.profitLabel');
        const profitValueEl = document.createElement('div');
        if (!profitEligible) {
            profitValueEl.textContent = '—';
        } else {
            profitValueEl.textContent = formatSignedLargeNumber(profitValue);
            profitValueEl.style.color = luckColor(profitValue);
        }
        profitCol.appendChild(profitHeader);
        profitCol.appendChild(profitValueEl);

        const luckCol = document.createElement('div');
        luckCol.style.textAlign = 'right';
        const luckHeader = document.createElement('div');
        luckHeader.style.cssText = 'opacity:0.7; font-size:11px;';
        const luckInfo = document.createElement('span');
        luckInfo.textContent = t('openableAnalytics.luckLabel');
        luckInfo.title = t('openableAnalytics.luckTooltip');
        luckHeader.appendChild(luckInfo);
        const luckValueEl = document.createElement('div');
        if (!luckEligible) {
            luckValueEl.textContent = '—';
        } else {
            luckValueEl.textContent =
                formatSignedLargeNumber(luckValue) + (luckPercent !== null ? formatLuckPercent(luckPercent) : '');
            luckValueEl.style.color = luckColor(luckValue);
        }
        luckCol.appendChild(luckHeader);
        luckCol.appendChild(luckValueEl);

        summaryRow.appendChild(actualCol);
        summaryRow.appendChild(expectedCol);
        summaryRow.appendChild(profitCol);
        summaryRow.appendChild(luckCol);
        wrapper.appendChild(summaryRow);

        if (entryKeyCost) {
            const entryKeyRow = document.createElement('div');
            entryKeyRow.style.cssText =
                'display:flex; justify-content:space-between; margin-bottom:10px; font-size:13px;';

            const entryKeyCol = document.createElement('div');
            const entryKeyHeader = document.createElement('div');
            entryKeyHeader.style.cssText = 'opacity:0.7; font-size:11px;';
            entryKeyHeader.textContent = t('openableAnalytics.entryKeyCostLabel');
            entryKeyHeader.title = t('openableAnalytics.entryKeyCostTooltip');
            const entryKeyValueEl = document.createElement('div');
            entryKeyValueEl.textContent = entryKeyCost.complete ? formatLargeNumber(entryKeyCost.cost) : '—';
            entryKeyCol.appendChild(entryKeyHeader);
            entryKeyCol.appendChild(entryKeyValueEl);

            const netProfitCol = document.createElement('div');
            netProfitCol.style.textAlign = 'right';
            const netProfitHeader = document.createElement('div');
            netProfitHeader.style.cssText = 'opacity:0.7; font-size:11px;';
            netProfitHeader.textContent = t('openableAnalytics.netProfitLabel');
            const netProfitValueEl = document.createElement('div');
            if (!netProfitEligible) {
                netProfitValueEl.textContent = '—';
            } else {
                netProfitValueEl.textContent = formatSignedLargeNumber(netProfitValue);
                netProfitValueEl.style.color = luckColor(netProfitValue);
            }
            netProfitCol.appendChild(netProfitHeader);
            netProfitCol.appendChild(netProfitValueEl);

            entryKeyRow.appendChild(entryKeyCol);
            entryKeyRow.appendChild(netProfitCol);
            wrapper.appendChild(entryKeyRow);
        }

        if (aggregate.hasImportedData) {
            const note = document.createElement('div');
            note.style.cssText = 'font-size:11px; opacity:0.7; margin-bottom:10px; line-height:1.35;';
            note.textContent = t('openableAnalytics.importedDataNote');
            wrapper.appendChild(note);
        }

        wrapper.appendChild(this.buildLootTable(aggregate));

        if (this.expandedContainer) {
            const deleteRow = document.createElement('div');
            deleteRow.style.cssText = 'margin-top:10px;';
            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.textContent = t('openableAnalytics.deleteContainerButton', {
                containerName: containerLabel(containerHrid),
            });
            deleteButton.disabled = this.mutationInFlight;
            deleteButton.style.cssText = this.destructiveButtonStyle();
            deleteButton.onclick = () => this.handleDeleteContainer(containerHrid);
            deleteRow.appendChild(deleteButton);

            if (this.deleteContainerError?.containerHrid === containerHrid) {
                const error = document.createElement('div');
                error.style.cssText = `margin-top:6px; font-size:12px; color:${config.COLOR_WARNING};`;
                error.textContent = this.deleteContainerError.message;
                deleteRow.appendChild(error);
            }

            wrapper.appendChild(deleteRow);
        }

        return wrapper;
    }

    buildLootTable(aggregate) {
        const wrapper = document.createElement('div');

        const heading = document.createElement('div');
        heading.textContent = t('openableAnalytics.lootHeading');
        heading.style.cssText = 'font-weight:600; margin-bottom:6px; font-size:13px;';
        wrapper.appendChild(heading);

        const entries = Object.entries(aggregate.itemTotals || {});
        if (entries.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = t('openableAnalytics.noItemsMessage');
            empty.style.cssText = 'opacity:0.75; font-size:12px;';
            wrapper.appendChild(empty);
            return wrapper;
        }

        const itemValueTotals = aggregate.itemValueTotals || {};
        const sorted = sortLootEntries(entries, itemValueTotals);

        const table = document.createElement('table');
        table.style.cssText = 'width:100%; border-collapse:collapse; font-size:12px;';

        const headerRow = document.createElement('tr');
        headerRow.style.cssText = 'opacity:0.7; text-align:left;';
        headerRow.innerHTML = `<th style="font-weight:400; padding:2px 0;">${t('openableAnalytics.itemColumnHeader')}</th><th style="font-weight:400; text-align:right; padding:2px 0;">${t('openableAnalytics.qtyColumnHeader')}</th><th style="font-weight:400; text-align:right; padding:2px 0;">${t('openableAnalytics.valueColumnHeader')} <span title="${t('openableAnalytics.valueColumnTooltip')}">ⓘ</span></th>`;
        table.appendChild(headerRow);

        for (const [itemHrid, count] of sorted) {
            const row = document.createElement('tr');
            const hasValue = itemHrid in itemValueTotals;
            const valueText = hasValue ? formatLargeNumber(itemValueTotals[itemHrid]) : '—';

            const itemCell = document.createElement('td');
            itemCell.style.cssText =
                'padding:2px 0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:0;';
            const itemCellInner = document.createElement('div');
            itemCellInner.style.cssText = 'display:flex; align-items:center; gap:5px; min-width:0;';
            const icon = this.createItemIcon(itemHrid, 16);
            if (icon) itemCellInner.appendChild(icon);
            const nameSpan = document.createElement('span');
            nameSpan.textContent = itemLabel(itemHrid);
            nameSpan.style.cssText = 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0;';
            itemCellInner.appendChild(nameSpan);
            itemCell.appendChild(itemCellInner);

            const qtyCell = document.createElement('td');
            qtyCell.style.cssText = 'text-align:right; padding:2px 0;';
            qtyCell.textContent = formatLargeNumber(count);

            const valueCell = document.createElement('td');
            valueCell.style.cssText = 'text-align:right; padding:2px 0;';
            valueCell.textContent = valueText;

            row.appendChild(itemCell);
            row.appendChild(qtyCell);
            row.appendChild(valueCell);
            table.appendChild(row);
        }

        wrapper.appendChild(table);
        return wrapper;
    }

    /**
     * Create an SVG item icon element, matching Toolasha's existing sprite-icon convention.
     * @param {string} itemHrid - Item HRID
     * @param {number} size - Icon size in pixels
     * @returns {SVGElement|null} SVG element or null if the items sprite URL isn't available yet
     */
    createItemIcon(itemHrid, size) {
        const spriteUrl = this.getItemsSpriteUrl();
        if (!spriteUrl) return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.style.flexShrink = '0';

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        const iconName = itemHrid === '/items/coin' ? 'coin' : itemHrid.split('/').pop();
        use.setAttribute('href', `${spriteUrl}#${iconName}`);
        svg.appendChild(use);

        return svg;
    }

    /**
     * Get the items sprite URL (cached after first lookup).
     * @returns {string|null} Sprite URL or null
     */
    getItemsSpriteUrl() {
        if (!this.itemsSpriteUrl) {
            const el = document.querySelector('use[href*="items_sprite"]');
            if (el) {
                const href = el.getAttribute('href');
                this.itemsSpriteUrl = href ? href.split('#')[0] : null;
            }
        }
        return this.itemsSpriteUrl;
    }

    destructiveButtonStyle() {
        return 'background:#4a2a2a; border:1px solid #5a3a3a; color:#fff; font-size:12px; cursor:pointer; padding:6px 12px; border-radius:4px;';
    }

    buildManageData() {
        const details = document.createElement('details');
        details.className = 'toolasha-openable-analytics-manage-data';
        details.open = this.manageDataOpen;
        details.style.cssText = 'margin-top:8px; border-top:1px solid #3a3a3a; padding-top:10px;';

        const summary = document.createElement('summary');
        summary.textContent = t('openableAnalytics.manageDataHeading');
        summary.style.cssText = 'cursor:pointer; font-weight:600; font-size:13px; list-style:none;';
        summary.onclick = (e) => {
            e.preventDefault();
            this.manageDataOpen = !this.manageDataOpen;
            this.renderBody();
        };
        details.appendChild(summary);

        if (this.manageDataOpen) {
            const content = document.createElement('div');
            content.style.cssText = 'padding-top:10px;';
            content.appendChild(this.buildImportSourceList());
            content.appendChild(this.buildImportControls());
            content.appendChild(this.buildDeleteAllControl());
            details.appendChild(content);
        }

        return details;
    }

    buildImportSourceList() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'margin-bottom:12px;';

        const heading = document.createElement('div');
        heading.textContent = t('openableAnalytics.historicalImportsHeading');
        heading.style.cssText = 'font-weight:600; font-size:12px; margin-bottom:6px;';
        wrapper.appendChild(heading);

        const sources = openableAnalyticsDataCollector.getImportSourceKeys();
        if (sources.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = t('openableAnalytics.noImportedSourcesMessage');
            empty.style.cssText = 'opacity:0.7; font-size:12px;';
            wrapper.appendChild(empty);
            return wrapper;
        }

        for (const source of sources) {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:4px 0;';

            const label = document.createElement('span');
            label.textContent = IMPORT_SOURCE_LABELS[source] || source;
            label.style.cssText = 'font-size:12px;';

            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.textContent = t('openableAnalytics.removeImportButton');
            removeButton.disabled = this.mutationInFlight;
            removeButton.style.cssText =
                'background:#3a3a3a; border:1px solid #4a4a4a; color:#fff; font-size:11px; cursor:pointer; padding:4px 8px; border-radius:4px;';
            removeButton.onclick = () => this.handleRemoveImport(source);

            row.appendChild(label);
            row.appendChild(removeButton);
            wrapper.appendChild(row);
        }

        return wrapper;
    }

    buildImportControls() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'margin-bottom:12px; padding-top:10px; border-top:1px solid #2a2a2a;';

        const heading = document.createElement('div');
        heading.textContent = t('openableAnalytics.importHistoryLabel');
        heading.style.cssText = 'font-weight:600; font-size:12px; margin-bottom:6px;';
        wrapper.appendChild(heading);

        if (this.pendingImport?.needsPlayerSelection) {
            wrapper.appendChild(this.buildEdiblePlayerPicker());
            return wrapper;
        }

        if (this.pendingImport?.preflight) {
            wrapper.appendChild(this.buildImportPreflight());
            return wrapper;
        }

        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;';

        if (readEdibleLocalStorage() !== null) {
            const edibleButton = document.createElement('button');
            edibleButton.type = 'button';
            edibleButton.textContent = t('openableAnalytics.importFromEdibleButton');
            edibleButton.style.cssText = this.controlButtonStyle();
            edibleButton.onclick = () => this.beginImport(readEdibleLocalStorage(), 'edible');
            controls.appendChild(edibleButton);
        }

        const fileButtonWrap = document.createElement('div');
        fileButtonWrap.style.cssText = 'position:relative; overflow:hidden; display:inline-block;';
        const fileButton = document.createElement('button');
        fileButton.type = 'button';
        fileButton.textContent = t('openableAnalytics.chooseJsonFileButton');
        fileButton.style.cssText = this.controlButtonStyle();
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json,application/json,text/plain';
        fileInput.style.cssText = 'position:absolute; inset:0; opacity:0; cursor:pointer; width:100%; height:100%;';
        fileInput.onchange = () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => this.beginImport(String(reader.result || ''));
            reader.onerror = () => {
                this.pendingImport = { errorMessage: t('openableAnalytics.fileReadErrorMessage') };
                this.renderBody();
            };
            reader.readAsText(file);
        };
        fileButtonWrap.appendChild(fileButton);
        fileButtonWrap.appendChild(fileInput);
        controls.appendChild(fileButtonWrap);

        const pasteLink = document.createElement('span');
        pasteLink.textContent = t('openableAnalytics.pasteJsonInsteadLabel');
        pasteLink.style.cssText = 'cursor:pointer; text-decoration:underline; font-size:12px; align-self:center;';
        pasteLink.onclick = () => {
            this.showPasteArea = true;
            this.renderBody();
        };
        wrapper.appendChild(controls);

        if (this.showPasteArea) {
            const textarea = document.createElement('textarea');
            textarea.placeholder = t('openableAnalytics.pasteJsonPlaceholder');
            textarea.style.cssText =
                'width:100%; height:70px; background:#2a2a2a; color:#fff; border:1px solid #4a4a4a; border-radius:4px; padding:6px; font-size:12px; box-sizing:border-box; resize:vertical; margin-bottom:6px;';
            wrapper.appendChild(textarea);

            const submitButton = document.createElement('button');
            submitButton.type = 'button';
            submitButton.textContent = t('openableAnalytics.previewImportButton');
            submitButton.style.cssText = this.controlButtonStyle();
            submitButton.onclick = () => this.beginImport(textarea.value);
            wrapper.appendChild(submitButton);
        } else {
            wrapper.appendChild(pasteLink);
        }

        if (this.pendingImport?.errorMessage) {
            const error = document.createElement('div');
            error.style.cssText = `margin-top:8px; font-size:12px; color:${config.COLOR_WARNING};`;
            error.textContent = this.pendingImport.errorMessage;
            wrapper.appendChild(error);
        }

        if (this.pendingImport?.statusMessage) {
            const status = document.createElement('div');
            status.style.cssText = 'margin-top:8px; font-size:12px; opacity:0.9;';
            status.textContent = this.pendingImport.statusMessage;
            wrapper.appendChild(status);
        }

        return wrapper;
    }

    controlButtonStyle() {
        return 'background:#3a3a3a; border:1px solid #4a4a4a; color:#fff; font-size:12px; cursor:pointer; padding:6px 10px; border-radius:4px;';
    }

    /** Parse pasted/uploaded/one-click text, auto-detecting the source unless explicitly known (Edible one-click). */
    beginImport(rawText, knownSource) {
        if (!rawText?.trim()) {
            this.pendingImport = { errorMessage: t('openableAnalytics.noDataToImportMessage') };
            this.renderBody();
            return;
        }

        let source = knownSource;
        if (!source) {
            const detected = detectImportSource(rawText);
            if (!detected.source) {
                this.pendingImport = { errorMessage: detected.error };
                this.renderBody();
                return;
            }
            source = detected.source;
        }

        const result = source === 'edible' ? parseEdibleExport(rawText) : parseCombatSuiteExport(rawText);
        this.applyParseResult(source, rawText, result);
    }

    applyParseResult(source, rawText, result) {
        if (result.needsPlayerSelection) {
            this.pendingImport = { needsPlayerSelection: true, players: result.players, rawText, source };
            this.renderBody();
            return;
        }

        if (result.status === 'invalid') {
            this.pendingImport = { errorMessage: result.message };
            this.renderBody();
            return;
        }

        if (result.status === 'empty') {
            this.pendingImport = { statusMessage: result.message };
            this.renderBody();
            return;
        }

        const prefixedSource = `import:${source}`;
        const alreadyExists = openableAnalyticsDataCollector.getImportSourceKeys().includes(prefixedSource);
        const overlaps = this.detectOverlap(prefixedSource, result.containers);

        this.pendingImport = {
            source,
            prefixedSource,
            containers: result.containers,
            warnings: result.warnings,
            alreadyExists,
            overlaps,
            ownerMismatch: result.ownerMismatch,
            ownerName: result.ownerName,
            preflight: true,
        };
        this.renderBody();
    }

    detectOverlap(prefixedSource, containers) {
        const otherImportedHrids = new Set();
        for (const source of openableAnalyticsDataCollector.getImportSourceKeys()) {
            if (source === prefixedSource) continue;
            for (const hrid of openableAnalyticsDataCollector.getImportedContainerHrids(source)) {
                otherImportedHrids.add(hrid);
            }
        }

        return containers.some(({ containerHrid }) => {
            const hasLive = openableAnalyticsDataCollector.getLiveLifetimeAggregate(containerHrid).eventsCount > 0;
            return hasLive || otherImportedHrids.has(containerHrid);
        });
    }

    buildEdiblePlayerPicker() {
        const wrapper = document.createElement('div');

        const label = document.createElement('div');
        label.textContent = t('openableAnalytics.ediblePlayerPickerLabel');
        label.style.cssText = 'font-size:12px; margin-bottom:6px;';
        wrapper.appendChild(label);

        const select = document.createElement('select');
        select.style.cssText =
            'background:#2a2a2a; color:#fff; border:1px solid #4a4a4a; padding:4px 8px; border-radius:4px; margin-right:8px;';
        for (const player of this.pendingImport.players) {
            const option = document.createElement('option');
            option.value = player.id;
            option.textContent = player.name;
            select.appendChild(option);
        }
        wrapper.appendChild(select);

        const confirmButton = document.createElement('button');
        confirmButton.type = 'button';
        confirmButton.textContent = t('openableAnalytics.continueButton');
        confirmButton.style.cssText = this.controlButtonStyle();
        confirmButton.onclick = () => {
            const result = parseEdibleExport(this.pendingImport.rawText, { playerId: select.value });
            this.applyParseResult('edible', this.pendingImport.rawText, result);
        };

        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.textContent = t('settings.cancelButton');
        cancelButton.style.cssText = this.controlButtonStyle() + 'margin-left:6px;';
        cancelButton.onclick = () => {
            this.pendingImport = null;
            this.renderBody();
        };

        wrapper.appendChild(confirmButton);
        wrapper.appendChild(cancelButton);
        return wrapper;
    }

    buildImportPreflight() {
        const { source, containers, warnings, alreadyExists, overlaps, ownerMismatch, ownerName } = this.pendingImport;
        const wrapper = document.createElement('div');

        const summary = document.createElement('div');
        const totalOpenings = containers.reduce((sum, c) => sum + c.containerCount, 0);
        summary.style.cssText = 'font-size:12px; margin-bottom:6px;';
        summary.textContent = t('openableAnalytics.importPreflightSummary', {
            sourceLabel: IMPORT_SOURCE_LABELS[`import:${source}`],
            openings: formatLargeNumber(totalOpenings),
            containerCount: containers.length,
        });
        wrapper.appendChild(summary);

        if (ownerMismatch === true) {
            const warn = document.createElement('div');
            warn.style.cssText = `font-size:12px; color:${config.COLOR_WARNING}; margin-bottom:6px;`;
            warn.textContent = t('openableAnalytics.ownerMismatchWarning', { ownerName });
            wrapper.appendChild(warn);
        } else if (ownerMismatch === null) {
            const warn = document.createElement('div');
            warn.style.cssText = `font-size:12px; color:${config.COLOR_WARNING}; margin-bottom:6px;`;
            warn.textContent = t('openableAnalytics.ownerUnknownWarning');
            wrapper.appendChild(warn);
        }

        if (overlaps) {
            const warn = document.createElement('div');
            warn.style.cssText = `font-size:12px; color:${config.COLOR_INFO}; margin-bottom:6px;`;
            warn.textContent = t('openableAnalytics.overlapWarning');
            wrapper.appendChild(warn);
        }

        if (warnings?.length > 0) {
            const warn = document.createElement('div');
            warn.style.cssText = 'font-size:11px; opacity:0.75; margin-bottom:6px;';
            warn.textContent = warnings.join(' ');
            wrapper.appendChild(warn);
        }

        const confirmButton = document.createElement('button');
        confirmButton.type = 'button';
        confirmButton.textContent = this.mutationInFlight
            ? t('openableAnalytics.importingButtonLabel')
            : alreadyExists
              ? t('openableAnalytics.replaceImportButtonLabel')
              : t('openableAnalytics.importButtonLabel');
        confirmButton.disabled = this.mutationInFlight;
        confirmButton.style.cssText = this.controlButtonStyle();
        confirmButton.onclick = () => this.handleConfirmImport();

        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.textContent = t('settings.cancelButton');
        cancelButton.disabled = this.mutationInFlight;
        cancelButton.style.cssText = this.controlButtonStyle() + 'margin-left:6px;';
        cancelButton.onclick = () => {
            this.pendingImport = null;
            this.renderBody();
        };

        wrapper.appendChild(confirmButton);
        wrapper.appendChild(cancelButton);
        return wrapper;
    }

    async handleConfirmImport() {
        const { prefixedSource, containers, alreadyExists } = this.pendingImport;
        this.mutationInFlight = true;
        this.renderBody();

        const { persisted } = await openableAnalyticsDataCollector.importContainers(prefixedSource, containers);

        // The popup may have been closed while this awaited - never resurrect/recreate it.
        this.mutationInFlight = false;
        if (!this.popupOverlay) return;

        const totalOpenings = containers.reduce((sum, c) => sum + c.containerCount, 0);
        this.pendingImport = persisted
            ? {
                  statusMessage: t('openableAnalytics.importCompleteStatus', {
                      replaced: alreadyExists,
                      sourceLabel: IMPORT_SOURCE_LABELS[prefixedSource],
                      openings: formatLargeNumber(totalOpenings),
                      containerCount: containers.length,
                  }),
              }
            : { errorMessage: t('openableAnalytics.saveImportErrorMessage') };
        this.showPasteArea = false;
        this.renderBody();
    }

    async handleRemoveImport(source) {
        this.mutationInFlight = true;
        this.renderBody();

        const persisted = await openableAnalyticsDataCollector.removeImport(source);

        this.mutationInFlight = false;
        if (!this.popupOverlay) return;

        if (!persisted) {
            this.pendingImport = { errorMessage: t('openableAnalytics.removeImportErrorMessage') };
        } else {
            this.pendingImport = {
                statusMessage: t('openableAnalytics.importRemovedStatus', {
                    sourceLabel: IMPORT_SOURCE_LABELS[source],
                }),
            };
        }
        this.renderBody();
    }

    async handleDeleteContainer(containerHrid) {
        if (!confirm(t('openableAnalytics.deleteContainerConfirm', { containerName: containerLabel(containerHrid) }))) {
            return;
        }

        this.mutationInFlight = true;
        this.deleteContainerError = null;
        this.renderBody();

        const persisted = await openableAnalyticsDataCollector.resetContainer(containerHrid);

        this.mutationInFlight = false;
        if (!this.popupOverlay) return;
        this.deleteContainerError = persisted
            ? null
            : { containerHrid, message: t('openableAnalytics.deletionSaveErrorMessage') };
        this.renderBody();
    }

    buildDeleteAllControl() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'padding-top:10px; border-top:1px solid #2a2a2a;';

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = t('openableAnalytics.deleteAllButton');
        button.disabled = this.mutationInFlight;
        button.style.cssText = this.destructiveButtonStyle();
        button.onclick = () => this.handleDeleteAll();

        wrapper.appendChild(button);

        if (this.deleteAllError) {
            const error = document.createElement('div');
            error.style.cssText = `margin-top:6px; font-size:12px; color:${config.COLOR_WARNING};`;
            error.textContent = this.deleteAllError;
            wrapper.appendChild(error);
        }

        return wrapper;
    }

    async handleDeleteAll() {
        const characterName = dataManager.getCurrentCharacterName() || t('openableAnalytics.thisCharacterFallback');
        if (!confirm(t('openableAnalytics.deleteAllConfirm', { characterName }))) {
            return;
        }

        this.mutationInFlight = true;
        this.deleteAllError = null;
        this.renderBody();

        const persisted = await openableAnalyticsDataCollector.resetAll();

        this.mutationInFlight = false;
        if (!this.popupOverlay) return;
        this.deleteAllError = persisted ? null : t('openableAnalytics.deletionSaveErrorMessage');
        // Delete All does not silently close the popup - show the resulting empty state in place.
        this.renderBody();
    }

    cleanup() {
        this.closePopup();
        openableAnalyticsModalInjector.cleanup();
        document.querySelectorAll(`.${INVENTORY_BUTTON_CLASS}`).forEach((button) => button.remove());
        document.querySelectorAll(`.${NETWORTH_BUTTON_CLASS}`).forEach((button) => button.remove());
        if (this.unregisterInventoryButtonObserver) {
            this.unregisterInventoryButtonObserver();
            this.unregisterInventoryButtonObserver = null;
        }
        if (this.unregisterNetworthButtonObserver) {
            this.unregisterNetworthButtonObserver();
            this.unregisterNetworthButtonObserver = null;
        }
        if (this.unsubscribeStateChange) {
            this.unsubscribeStateChange();
            this.unsubscribeStateChange = null;
        }
        this.isInitialized = false;
        this.showPasteArea = false;
        this.deleteContainerError = null;
        this.deleteAllError = null;
        this.itemsSpriteUrl = null;
    }
}

const openableAnalyticsUI = new OpenableAnalyticsUI();

export default openableAnalyticsUI;
export { INVENTORY_FILTER_CONTAINER_CLASS, INVENTORY_BUTTON_CLASS, NETWORTH_ICON_ROW_CLASS, NETWORTH_BUTTON_CLASS };
