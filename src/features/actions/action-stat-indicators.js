import { t } from '../../core/i18n.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { getActionName } from '../../utils/game-i18n.js';
import { formatKMB, formatFixed } from '../../utils/formatters.js';

// Markers are appended as their own text node to preserve the nested sell-tax warning.
function updateMarker(span, marker, enabled) {
    if (!span) return false;
    const hasMarker = span.textContent.endsWith(marker);
    if (hasMarker === enabled) return false;
    if (enabled) {
        span.append(marker);
    } else {
        const last = span.lastChild;
        if (last.textContent === marker) last.remove();
        else last.textContent = last.textContent.slice(0, -marker.length);
    }
    return true;
}

/**
 * Update the existing stats on a gathering or production tile. Only visible text
 * changes require fitting the font again. A tooltip change alone doesn't.
 * @returns {boolean} Whether any visible text changed.
 */
export function updateActionStatIndicators(
    data,
    { bestProfit, bestProfitExp, bestProfitName, isBestProfit, isBestExp, isBestOverall }
) {
    const display = data.displayElement;
    const profitChanged = updateMarker(display.querySelector('[data-stat="profit"]'), ' 💰', isBestProfit);
    const expChanged = updateMarker(display.querySelector('[data-stat="exp"]'), ' 🧠', isBestExp);
    const overall = display.querySelector('[data-stat="overall"]');
    if (!overall) return profitChanged || expChanged;

    const effXp = data.effectiveXpPerHour;
    const label = t('maxProduceable.effXpPerHourLine', { value: formatKMB(effXp ?? data.expPerHour) });
    const text = label + (isBestOverall ? ' 🏆' : '');
    const overallChanged = overall.textContent !== text;
    if (overallChanged) overall.textContent = text;

    let title = '';
    if (data.profitPerHour < 0 && bestProfit > 0 && effXp != null) {
        const loss = Math.abs(data.profitPerHour);
        const ratio = loss / bestProfit;
        title = t('maxProduceable.goldNeutralTooltip', {
            expPerHour: formatKMB(data.expPerHour),
            loss: formatKMB(loss),
            bestProfitName,
            bestProfit: formatKMB(bestProfit),
            bestProfitExp: formatKMB(bestProfitExp || 0),
            ratio: formatFixed(ratio, 2),
            ratioPlus1: formatFixed(1 + ratio, 2),
            effXp: formatKMB(effXp),
        });
    }
    if (overall.title !== title) overall.title = title;
    return profitChanged || expChanged || overallChanged;
}

/** Ranking and layout common to gathering and production action tiles. */
export class ActionStatDisplay {
    constructor({ production }) {
        this.production = production;
        this.actionElements = new Map();
        this.resizeObserver = null;
        this.pendingFits = new WeakSet();
        this.waitingForWidth = new WeakSet();
    }

    /** Apply the shared stats style after settings have loaded. */
    styleDisplay(display) {
        display.style.cssText = `
                position: absolute;
                top: 100%;
                left: 0;
                right: 0;
                font-size: 11px;
                padding: 4px 8px;
                text-align: center;
                background: rgba(0, 0, 0, 0.7);
                border-top: 1px solid var(--border-color, ${config.COLOR_BORDER});
                z-index: 10;
                line-height: 1.3;
                overflow: hidden;
            `;
    }

    /** Keep fitted lines intact across updates with unchanged markup. */
    renderStatLines(actionPanel, data, html) {
        // Rewriting innerHTML inserts new elements every time, which wakes every DOM observer handler.
        // When the rendered lines are unchanged keep the existing elements (and their emoji/font fit).
        if (data.lastHtml === html && (!html || data.displayElement.firstElementChild)) {
            // A detached tile can miss its initial animation frame and return unchanged.
            if (
                html &&
                this.waitingForWidth.has(data.displayElement) &&
                data.displayElement.style.visibility === 'hidden'
            ) {
                this.fitLineFontSizes(actionPanel, data.displayElement);
            }
            return;
        }
        data.lastHtml = html;
        data.displayElement.innerHTML = html;
        if (!html) {
            data.displayElement.style.display = 'none';
            this.syncStatsLayout(actionPanel, data.displayElement);
            return;
        }
        data.displayElement.style.display = 'block';
        data.displayElement.style.visibility = 'hidden';
        this.fitLineFontSizes(actionPanel, data.displayElement);
    }

    /**
     * Find best actions and add visual indicators
     */
    addBestActionIndicators() {
        let bestProfit = null;
        let bestProfitExp = null;
        let bestProfitHrid = null;
        let bestExp = null;
        let bestOverall = null;
        let bestProfitPanels = [];
        let bestExpPanels = [];
        let bestOverallPanels = [];

        // First pass: find the best values
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            const { profitPerHour, expPerHour, hasMissingPrices, outputPriceEstimated } = data;
            const unreliablePrice = hasMissingPrices || (this.production && outputPriceEstimated);

            // Gathering can still highlight the least costly option when all actions lose money.
            if (!unreliablePrice && profitPerHour !== null && (!this.production || profitPerHour > 0)) {
                if (bestProfit === null || profitPerHour > bestProfit) {
                    bestProfit = profitPerHour;
                    bestProfitExp = expPerHour;
                    bestProfitHrid = data.actionHrid;
                    bestProfitPanels = [actionPanel];
                } else if (profitPerHour === bestProfit) {
                    bestProfitPanels.push(actionPanel);
                }
            }

            // Find best exp/hr
            if (expPerHour !== null && expPerHour > 0) {
                if (bestExp === null || expPerHour > bestExp) {
                    bestExp = expPerHour;
                    bestExpPanels = [actionPanel];
                } else if (expPerHour === bestExp) {
                    bestExpPanels.push(actionPanel);
                }
            }
        }

        // Second pass: compute gold-neutral effective XP/hr and find best overall
        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            // A previously profitable comparison may no longer be available after a price update.
            data.effectiveXpPerHour = null;
            const { profitPerHour, expPerHour, hasMissingPrices, outputPriceEstimated } = data;
            const unreliablePrice = hasMissingPrices || (this.production && outputPriceEstimated);
            if (unreliablePrice || profitPerHour === null || expPerHour === null || expPerHour <= 0) {
                continue;
            }

            let effectiveXp;
            if (profitPerHour >= 0) {
                effectiveXp = expPerHour;
            } else if (bestProfit > 0) {
                const loss = Math.abs(profitPerHour);
                const recoveryRatio = loss / bestProfit;
                effectiveXp = (expPerHour + recoveryRatio * (bestProfitExp || 0)) / (1 + recoveryRatio);
            } else {
                continue;
            }

            data.effectiveXpPerHour = effectiveXp;

            if (bestOverall === null || effectiveXp > bestOverall) {
                bestOverall = effectiveXp;
                bestOverallPanels = [actionPanel];
            } else if (effectiveXp === bestOverall) {
                bestOverallPanels.push(actionPanel);
            }
        }

        // Only update text and refit lines on tiles whose indicators changed.
        const bestProfitName = bestProfitHrid
            ? getActionName(bestProfitHrid, dataManager.getActionDetails(bestProfitHrid)?.name || bestProfitHrid)
            : null;

        for (const [actionPanel, data] of this.actionElements.entries()) {
            if (!document.body.contains(actionPanel) || !data.displayElement) {
                continue;
            }

            const changed = updateActionStatIndicators(data, {
                bestProfit,
                bestProfitExp,
                bestProfitName,
                isBestProfit: bestProfitPanels.includes(actionPanel),
                isBestExp: bestExpPanels.includes(actionPanel),
                isBestOverall: bestOverallPanels.includes(actionPanel),
            });
            if (changed) this.fitLineFontSizes(actionPanel, data.displayElement);
        }
    }

    /**
     * Fit each stat line to the action panel width
     * @param {HTMLElement} actionPanel - Action panel container
     * @param {HTMLElement} displayElement - Stats container
     */
    fitLineFontSizes(actionPanel, displayElement, retries = 4) {
        // A render and the best-action pass can request the same fit before a single paint.
        if (this.pendingFits.has(displayElement)) return;
        this.pendingFits.add(displayElement);
        requestAnimationFrame(() => {
            this.pendingFits.delete(displayElement);
            if (!displayElement.isConnected) {
                this.waitingForWidth.add(displayElement);
                return;
            }
            if (displayElement.style.display === 'none') return;
            const rawWidth = actionPanel.getBoundingClientRect().width || displayElement.getBoundingClientRect().width;
            const availableWidth = Math.max(0, rawWidth - 16);
            if (!availableWidth) {
                this.waitingForWidth.add(displayElement);
                if (retries > 0) {
                    setTimeout(() => this.fitLineFontSizes(actionPanel, displayElement, retries - 1), 60);
                } else {
                    // Out of retries — reveal anyway so it's never permanently hidden.
                    displayElement.style.visibility = '';
                }
                return;
            }

            this.waitingForWidth.delete(displayElement);
            const baseFontSize = 11;
            const minFontSize = 5;
            const lines = displayElement.querySelectorAll('.mwi-action-stat-line');

            lines.forEach((line) => {
                const textSpan = line.querySelector('span');
                if (!textSpan) {
                    return;
                }

                textSpan.style.setProperty('display', 'inline-block');
                textSpan.style.setProperty('transform-origin', 'left center');
                textSpan.style.setProperty('transform', 'scaleX(1)');

                let fontSize = baseFontSize;
                textSpan.style.setProperty('font-size', `${fontSize}px`, 'important');
                let textWidth = textSpan.getBoundingClientRect().width;

                while (textWidth > availableWidth && fontSize > minFontSize) {
                    fontSize -= 1;
                    textSpan.style.setProperty('font-size', `${fontSize}px`, 'important');
                    textWidth = textSpan.getBoundingClientRect().width;
                }

                if (textWidth > availableWidth) {
                    const scaleX = Math.max(0.6, availableWidth / textWidth);
                    textSpan.style.setProperty('transform', `scaleX(${scaleX})`);
                }
            });

            // Reveal now that sizing is complete.
            displayElement.style.visibility = '';

            this.syncStatsLayout(actionPanel, displayElement);
            this.scheduleStatsLayoutSync(actionPanel, displayElement);
        });
    }

    /** @returns {ResizeObserver} The observer for this feature's tiles. */
    getResizeObserver() {
        if (!this.resizeObserver) {
            // A resize can require a new font fit even while every label stays unchanged.
            const widths = new WeakMap();
            this.resizeObserver = new ResizeObserver((entries) => {
                for (const entry of entries) {
                    const displayElement = entry.target;
                    const actionPanel = displayElement.parentElement;
                    if (actionPanel) {
                        const width = entry.contentRect.width;
                        // An initially hidden tile may deliver its first resize only once shown.
                        const changed = widths.has(displayElement) && widths.get(displayElement) !== width;
                        if (width && (changed || this.waitingForWidth.has(displayElement))) {
                            this.fitLineFontSizes(actionPanel, displayElement);
                        }
                        widths.set(displayElement, width);
                        this.syncStatsLayout(actionPanel, displayElement);
                        this.scheduleStatsLayoutSync(actionPanel, displayElement);
                    }
                }
            });
        }
        return this.resizeObserver;
    }

    /** Reserve room below a connected tile for its visible stats. */
    syncStatsLayout(actionPanel, displayElement) {
        if (!actionPanel || !displayElement) return;
        if (!document.body.contains(actionPanel) || !document.body.contains(displayElement)) return;

        actionPanel.style.alignSelf = 'flex-start';
        actionPanel.style.overflow = 'visible';

        if (actionPanel.style.position !== 'relative' && actionPanel.style.position !== 'absolute') {
            actionPanel.style.position = 'relative';
        }

        if (displayElement.style.display === 'none') {
            actionPanel.style.marginBottom = '';
            return;
        }

        const height = Math.ceil(displayElement.getBoundingClientRect().height || displayElement.offsetHeight || 0);

        if (height > 0) {
            actionPanel.style.marginBottom = `${height}px`;
        }
    }

    /** Recheck margins as the game settles the tile layout across frames. */
    scheduleStatsLayoutSync(actionPanel, displayElement) {
        requestAnimationFrame(() => {
            this.syncStatsLayout(actionPanel, displayElement);
            requestAnimationFrame(() => {
                this.syncStatsLayout(actionPanel, displayElement);
            });
        });
    }
}
