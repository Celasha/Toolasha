/**
 * Loot Log Statistics Module
 * Adds total value, average time, and daily output statistics to loot logs
 * Port of Edible Tools loot tracker feature, integrated into Toolasha architecture
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import dataManager from '../../core/data-manager.js';
import { getItemPrices } from '../../utils/market-data.js';
import { formatLargeNumber, numberFormatter, formatDateTime, formatFixed } from '../../utils/formatters.js';
import { parseItemCount } from '../../utils/number-parser.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import lootLogHistory from './loot-log-history.js';
import {
    mergeCurrentAndHistoricalEntries,
    aggregatePivotRows,
    buildEntryIdentityKey,
    EXCLUDED_XP_SKILL_HRID,
} from './loot-log-analytics.js';
import {
    getItemName,
    getActionName,
    getActionCategoryName,
    getSkillName,
    translateGameName,
} from '../../utils/game-i18n.js';

class LootLogStats {
    constructor() {
        this.unregisterHandlers = [];
        this.initialized = false;
        this.timerRegistry = createTimerRegistry();
        // Maps a rendered row to the `actionCount|endTime` signature it was last injected with,
        // not just a seen/unseen flag - a row for an action that's still in progress (e.g. an
        // ongoing "Explore Labyrinth (100)" aggregate) keeps growing in place via React updates
        // without ever being removed/re-added to the DOM, so a one-shot flag would freeze its
        // Total Value/XP/Daily Output at whatever tiny partial total existed when the row first
        // mounted.
        this.processedLogs = new WeakMap();
        this.currentLootLogData = null;
        this.itemsSpriteUrl = null;
        this.actionsSpriteUrl = null;
        this.skillsSpriteUrl = null;
        this.historyEnabled = false;
        this.historicalBatchSize = 20;
        this.historicalRendered = 0;
        this.analyticsOverlay = null;
        this.analyticsEscapeHandler = null;
        this.analyticsSort = { key: 'totalTimeMs', desc: true };
        this.analyticsFilter = '';
        this.splitLabyrinthRuns = false;
        this.analyticsEntries = [];
        this.analyticsHistoricalCount = 0;
    }

    /**
     * Initialize loot log statistics feature
     */
    async initialize() {
        if (this.initialized) return;

        const enabled = config.getSetting('lootLogStats');
        if (!enabled) return;

        this.historyEnabled = config.getSetting('lootLogHistory');

        // Listen for loot_log_updated messages from WebSocket
        const wsHandler = (data) => this.handleLootLogUpdate(data);
        webSocketHook.on('loot_log_updated', wsHandler);
        this.unregisterHandlers.push(() => {
            webSocketHook.off('loot_log_updated', wsHandler);
        });

        // Watch for loot log elements in DOM
        const unregisterObserver = domObserver.onClass('LootLogStats', 'LootLogPanel_actionLoot__32gl_', (element) => {
            const allElements = document.querySelectorAll('.LootLogPanel_actionLoot__32gl_');
            const index = Array.prototype.indexOf.call(allElements, element);
            this.processLootLogElement(element, index, allElements.length);
        });
        this.unregisterHandlers.push(unregisterObserver);

        // Watch for the panel header to inject the Analytics (pivot table) button next to Refresh
        const unregisterAnalyticsButton = domObserver.onClass(
            'LootLogAnalyticsButton',
            'LootLogPanel_lootLogPanel__2013X',
            (element) => this.injectAnalyticsButton(element)
        );
        this.unregisterHandlers.push(unregisterAnalyticsButton);

        // Watch for loot log container to inject historical entries
        if (this.historyEnabled) {
            const unregisterHistoryObserver = domObserver.onClass(
                'LootLogHistory',
                'LootLogPanel_actionLoots__3oTid',
                () => this.renderHistoricalEntries()
            );
            this.unregisterHandlers.push(unregisterHistoryObserver);

            // One-time self-heal: collapse any entries stored before the identity-key dedup fix
            // (keyed on the unstable characterActionId) that split a single continuous action,
            // like an interrupted/resumed labyrinth run, into several incomplete duplicates.
            lootLogHistory.dedupeStoredEntries().catch((error) => {
                console.error('[LootLogStats] Failed to dedupe stored history:', error);
            });
        }

        this.initialized = true;
    }

    /**
     * Handle loot_log_updated WebSocket message
     * @param {Object} data - WebSocket message data
     */
    handleLootLogUpdate(data) {
        if (!data || !Array.isArray(data.lootLog)) return;

        // Store loot log data for matching with DOM elements
        this.currentLootLogData = data.lootLog;

        // Persist to history if enabled
        if (this.historyEnabled) {
            lootLogHistory.mergeAndSave(data.lootLog);
        }

        // Process existing loot log elements after short delay
        const timeout = setTimeout(() => {
            const lootLogElements = document.querySelectorAll('.LootLogPanel_actionLoot__32gl_');
            lootLogElements.forEach((element, index) =>
                this.processLootLogElement(element, index, lootLogElements.length)
            );

            if (this.historyEnabled) {
                this.renderHistoricalEntries();
            }
        }, 200);

        this.timerRegistry.registerTimeout(timeout);
    }

    /**
     * Process a single loot log DOM element
     * @param {HTMLElement} lootElem - Loot log element
     * @param {number} index - Position of this element among all currently rendered loot log rows
     *   (0 = topmost/newest), matching the native panel's render order
     * @param {number} totalCount - Total number of loot log rows currently rendered
     */
    processLootLogElement(lootElem, index, totalCount) {
        if (index == null || index < 0) return;

        // Extract divs
        const divs = lootElem.querySelectorAll('div');
        if (divs.length < 3) return;

        const secondDiv = divs[1]; // Timestamps
        const thirdDiv = divs[2]; // Duration

        // Extract log data
        const logData = this.extractLogData(index, totalCount);
        // Don't mark as processed until matching data is actually found - the WS payload for
        // a live entry can lag behind its DOM node appearing, and this node won't be re-added
        // to the DOM later for us to retry on.
        if (!logData) return;

        // Re-inject only when this row's underlying action has actually grown since the last
        // pass (actionCount/endTime both advance as an in-progress aggregate gains more runs) -
        // skips redundant rebuilds for genuinely finished rows, which would otherwise collapse
        // the user's expanded Total Value breakdown on every unrelated loot_log_updated event.
        const signature = `${logData.actionCount}|${logData.endTime}`;
        if (this.processedLogs.get(lootElem) === signature) return;
        this.processedLogs.set(lootElem, signature);

        // Skip enhancement actions
        if (logData.actionHrid === '/actions/enhancing/enhance') return;

        // Calculate and inject total value
        this.injectTotalValue(secondDiv, logData);

        // Calculate and inject average time and daily output
        this.injectTimeAndDailyOutput(thirdDiv, logData);

        // Reformat the game's own per-skill XP and per-item drop count numbers to match the
        // user's number-format setting (they otherwise always render as raw unabbreviated ints)
        this.rewriteNativeLootNumbers(lootElem);
    }

    /**
     * Reformat the native per-skill XP figures and per-item drop counts within one loot log row
     * using the user's number-format setting. These are the game's own React-rendered text nodes,
     * not Toolasha's - unlike the Total Value/Daily Output lines above, there's no formatter call
     * to redirect, so each target text node is rewritten directly instead.
     * @param {HTMLElement} lootElem
     */
    rewriteNativeLootNumbers(lootElem) {
        lootElem
            .querySelectorAll('.LootLogPanel_skillExperience__f-MrV')
            .forEach((el) => this.rewriteNativeNumberText(el));
        lootElem.querySelectorAll('.Item_count__1HVvv').forEach((el) => this.rewriteNativeNumberText(el));
    }

    /**
     * Rewrite a native element's raw-number text node in place using formatLargeNumber. Re-reads
     * whatever is currently in the text node every call (React may have replaced it with a bigger
     * raw/natively-abbreviated figure since the last pass, e.g. for a still-growing action), so
     * this is safe to call repeatedly on the same element.
     * @param {HTMLElement} el - Element whose only text-node child is the raw number
     */
    rewriteNativeNumberText(el) {
        if (!el) return;
        const textNode = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE);
        if (!textNode) return;

        // The game's own text may already be abbreviated (e.g. "5688K"), not just a plain
        // comma-separated number - parseItemCount handles both so a K-only native figure still
        // gets promoted to M/B here instead of silently failing to parse and being left as-is.
        const parsed = parseItemCount(textNode.nodeValue.trim(), NaN);
        if (!Number.isFinite(parsed)) return;

        textNode.nodeValue = formatLargeNumber(parsed, 1);
    }

    /**
     * Resolve the loot log entry matching a rendered DOM row by position.
     *
     * The native panel renders one row per `lootLog` array entry, newest first (i.e. the
     * reverse of array order), with no filtering - so a row's position among its siblings maps
     * directly to an array index. This avoids reverse-parsing the displayed, locale-formatted
     * date string (which previously only recognized a handful of hardcoded locale formats and
     * silently failed to match for any other locale/browser).
     *
     * @param {number} index - Row position (0 = topmost/newest)
     * @param {number} totalCount - Total rendered rows at the time `index` was computed
     * @returns {Object|null} Log data object or null if extraction fails
     */
    extractLogData(index, totalCount) {
        if (!this.currentLootLogData || !Array.isArray(this.currentLootLogData)) {
            return null;
        }

        // Only trust the position mapping when the rendered row count matches the current data
        // length - if they differ, the DOM is mid-update, so skip and retry on the next pass.
        if (totalCount !== this.currentLootLogData.length) {
            return null;
        }

        const arrayIndex = this.currentLootLogData.length - 1 - index;
        return this.currentLootLogData[arrayIndex] || null;
    }

    /**
     * Calculate total value of drops
     * @param {Object} drops - Drops object { [itemHrid]: count, ... }
     * @returns {Object} { askTotal, bidTotal, hasOutlierPrice }
     */
    calculateTotalValue(drops) {
        let askTotal = 0;
        let bidTotal = 0;
        let hasOutlierPrice = false;

        if (!drops) return { askTotal, bidTotal, hasOutlierPrice };

        for (const [hrid, count] of Object.entries(drops)) {
            // Strip enhancement level from HRID
            const baseHrid = hrid.replace(/::\d+$/, '');

            // Coins are base currency — not in marketplace, face value is 1
            if (baseHrid === '/items/coin') {
                askTotal += count;
                bidTotal += count;
                continue;
            }

            // Check for openable containers (caches, chests) — use expected value
            const itemDetails = dataManager.getItemDetails(baseHrid);
            if (itemDetails?.isOpenable && expectedValueCalculator.isInitialized) {
                const evData = expectedValueCalculator.calculateExpectedValue(baseHrid);
                if (evData && evData.expectedValue > 0) {
                    askTotal += evData.expectedValue * count;
                    bidTotal += evData.expectedValue * count;
                    continue;
                }
            }

            // Get market prices
            const prices = getItemPrices(baseHrid, 0);
            if (!prices) continue;

            const ask = prices.ask || 0;
            const bid = prices.bid || 0;
            if (prices.askOutlier || prices.bidOutlier) hasOutlierPrice = true;

            askTotal += ask * count;
            bidTotal += bid * count;
        }

        return { askTotal, bidTotal, hasOutlierPrice };
    }

    /**
     * Calculate average time per action
     * @param {string} startTime - ISO start time
     * @param {string} endTime - ISO end time
     * @param {number} actionCount - Number of actions
     * @returns {number} Average time in seconds, or 0 if invalid
     */
    calculateAverageTime(startTime, endTime, actionCount) {
        if (!startTime || !endTime || !actionCount || actionCount === 0) {
            return 0;
        }

        const duration = (new Date(endTime) - new Date(startTime)) / 1000;
        if (duration <= 0) return 0;

        return duration / actionCount;
    }

    /**
     * Calculate daily output value
     * @param {number} totalValue - Total value
     * @param {number} durationSeconds - Duration in seconds
     * @returns {number} Daily output value, or 0 if invalid
     */
    calculateDailyOutput(totalValue, durationSeconds) {
        if (!totalValue || !durationSeconds || durationSeconds === 0) {
            return 0;
        }

        return (totalValue * 86400) / durationSeconds;
    }

    /**
     * Format duration for display
     * @param {number} seconds - Duration in seconds
     * @returns {string} Formatted duration string
     */
    formatDuration(seconds) {
        if (seconds === 0 || !seconds) return '—';
        if (seconds < 60) return t('lootLogStats.durationSubSecond', { seconds: formatFixed(seconds, 2) });

        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.round(seconds % 60);

        let str = '';
        if (h > 0) str += t('lootLogStats.durationHoursUnit', { value: h });
        if (m > 0 || h > 0) str += t('lootLogStats.durationMinutesUnit', { value: m });
        str += t('lootLogStats.durationSecondsUnit', { value: s });

        return str;
    }

    /**
     * Inject expandable total value into second div
     * @param {HTMLElement} secondDiv - Second div element
     * @param {Object} logData - Log data object
     */
    injectTotalValue(secondDiv, logData) {
        // Remove existing value element
        const oldValue = secondDiv.querySelector('.mwi-loot-log-value');
        if (oldValue) oldValue.remove();

        if (!logData || !logData.drops) return;

        // Calculate total value
        const { askTotal, bidTotal, hasOutlierPrice } = this.calculateTotalValue(logData.drops);
        const totalXp = this.calculateTotalXp(logData.xpGains);

        // Create wrapper div
        const wrapper = document.createElement('div');
        wrapper.className = 'mwi-loot-log-value';
        wrapper.style.cssText = 'float: right; margin-left: 8px; text-align: right;';

        // Create header (clickable total value line)
        const header = document.createElement('span');
        header.style.cssText = `color: ${config.COLOR_GOLD}; font-weight: bold;`;

        if (askTotal === 0 && bidTotal === 0) {
            header.textContent = t('lootLogStats.totalValueEmpty');
            wrapper.appendChild(header);
            this.appendTotalXpLine(wrapper, totalXp);
            secondDiv.appendChild(wrapper);
            return;
        }

        header.textContent =
            t('lootLogStats.totalValueHeader', {
                ask: formatLargeNumber(askTotal, 1),
                bid: formatLargeNumber(bidTotal, 1),
            }) + (hasOutlierPrice ? ' ⚠' : '');
        if (hasOutlierPrice) {
            header.title = t('marketData.outlierPriceWarningTooltip');
        }
        header.style.cursor = 'pointer';
        wrapper.appendChild(header);

        // Create details container (hidden by default)
        const details = this.buildItemBreakdown(logData.drops);
        details.style.display = 'none';
        wrapper.appendChild(details);

        // Toggle on click
        header.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = details.style.display !== 'none';
            details.style.display = isOpen ? 'none' : 'block';
            const text = header.textContent;
            header.textContent = isOpen ? text.replace('▼', '▶') : text.replace('▶', '▼');
        });

        this.appendTotalXpLine(wrapper, totalXp);
        secondDiv.appendChild(wrapper);
    }

    /**
     * Sum an entry's per-skill XP gains, excluding the total_level meta-skill (matching the
     * Analytics pivot table's convention).
     * @param {Object|undefined} xpGains - { [skillHrid]: amount, ... }
     * @returns {number}
     */
    calculateTotalXp(xpGains) {
        if (!xpGains) return 0;
        let total = 0;
        for (const [skillHrid, amount] of Object.entries(xpGains)) {
            if (skillHrid === EXCLUDED_XP_SKILL_HRID) continue;
            total += amount;
        }
        return total;
    }

    /**
     * Append a "Total XP: N" line below the Total Value header, if this entry earned any.
     * @param {HTMLElement} wrapper - The .mwi-loot-log-value wrapper
     * @param {number} totalXp
     */
    appendTotalXpLine(wrapper, totalXp) {
        if (!totalXp) return;
        const xpLine = document.createElement('div');
        xpLine.style.cssText = `color: ${config.COLOR_INFO}; font-weight: bold;`;
        xpLine.textContent = t('lootLogStats.totalXpLine', { xp: formatLargeNumber(totalXp, 1) });
        wrapper.appendChild(xpLine);
    }

    /**
     * Build item breakdown table for the expandable details
     * @param {Object} drops - Drops object { [itemHrid]: count, ... }
     * @returns {HTMLElement} Details container element
     */
    buildItemBreakdown(drops) {
        const container = document.createElement('div');
        container.style.cssText = `
            clear: both;
            margin-top: 4px;
            padding: 4px 0;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
            font-weight: normal;
            font-size: 0.9em;
        `;

        // Build item rows with calculated values
        const items = [];
        for (const [hrid, count] of Object.entries(drops)) {
            const baseHrid = hrid.replace(/::\d+$/, '');

            let name;
            let askPerItem = 0;
            let bidPerItem = 0;
            let isOutlier = false;

            if (baseHrid === '/items/coin') {
                name = t('lootLogStats.coinsLabel');
                askPerItem = 1;
                bidPerItem = 1;
            } else {
                const itemDetails = dataManager.getItemDetails(baseHrid);
                name = getItemName(baseHrid, itemDetails?.name || baseHrid.split('/').pop().replace(/_/g, ' '));

                // Check for openable containers — use expected value
                if (itemDetails?.isOpenable && expectedValueCalculator.isInitialized) {
                    const evData = expectedValueCalculator.calculateExpectedValue(baseHrid);
                    if (evData && evData.expectedValue > 0) {
                        askPerItem = evData.expectedValue;
                        bidPerItem = evData.expectedValue;
                    }
                }

                // Fall back to market prices
                if (askPerItem === 0 && bidPerItem === 0) {
                    const prices = getItemPrices(baseHrid, 0);
                    if (prices) {
                        askPerItem = prices.ask || 0;
                        bidPerItem = prices.bid || 0;
                        isOutlier = prices.askOutlier || prices.bidOutlier;
                    }
                }
            }

            items.push({
                hrid: baseHrid,
                name,
                count,
                askPerItem,
                bidPerItem,
                askTotal: askPerItem * count,
                bidTotal: bidPerItem * count,
                isOutlier,
            });
        }

        // Sort by ask total descending
        items.sort((a, b) => b.askTotal - a.askTotal);

        // Build rows
        for (const item of items) {
            const row = document.createElement('div');
            row.style.cssText = `
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 2px 0;
                white-space: nowrap;
            `;

            // Item icon
            const icon = this.createItemIcon(item.hrid, 16);
            if (icon) {
                row.appendChild(icon);
            }

            // Item name
            const nameSpan = document.createElement('span');
            nameSpan.textContent = getItemName(item.hrid, item.name);
            nameSpan.style.cssText = `
                color: #fff;
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                flex-shrink: 1;
            `;
            row.appendChild(nameSpan);

            // Quantity
            const qtySpan = document.createElement('span');
            qtySpan.textContent = `×${formatLargeNumber(item.count, 1)}`;
            qtySpan.style.cssText = `color: #aaa; flex-shrink: 0;`;
            row.appendChild(qtySpan);

            // Spacer
            const spacer = document.createElement('span');
            spacer.style.cssText = 'flex: 1;';
            row.appendChild(spacer);

            // Stack total ask/bid
            const totalSpan = document.createElement('span');
            totalSpan.style.cssText = `color: ${config.COLOR_GOLD}; flex-shrink: 0; text-align: right;`;

            if (item.askTotal > 0 || item.bidTotal > 0) {
                totalSpan.textContent =
                    `${formatLargeNumber(item.askTotal, 1)}/${formatLargeNumber(item.bidTotal, 1)}` +
                    (item.isOutlier ? ' ⚠' : '');
                if (item.isOutlier) {
                    totalSpan.title = t('marketData.outlierPriceWarningTooltip');
                }
            } else {
                totalSpan.textContent = '—';
            }
            row.appendChild(totalSpan);

            container.appendChild(row);
        }

        return container;
    }

    /**
     * Create an SVG item icon element
     * @param {string} itemHrid - Item HRID
     * @param {number} size - Icon size in pixels
     * @returns {SVGElement|null} SVG element or null if sprite URL unavailable
     */
    createItemIcon(itemHrid, size) {
        const spriteUrl = this.getItemsSpriteUrl();
        if (!spriteUrl) return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.style.flexShrink = '0';

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        const iconName = itemHrid.split('/').pop();
        use.setAttribute('href', `${spriteUrl}#${iconName}`);
        svg.appendChild(use);

        return svg;
    }

    /**
     * Get the items sprite URL (cached after first lookup)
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

    /**
     * Inject average time and daily output into third div
     * @param {HTMLElement} thirdDiv - Third div element
     * @param {Object} logData - Log data object
     */
    injectTimeAndDailyOutput(thirdDiv, logData) {
        // Remove existing spans
        const oldAvgTime = thirdDiv.querySelector('.mwi-loot-log-avgtime');
        if (oldAvgTime) oldAvgTime.remove();
        const oldDayValue = thirdDiv.querySelector('.mwi-loot-log-day-value');
        if (oldDayValue) oldDayValue.remove();

        if (!logData) return;

        // Calculate duration
        let duration = 0;
        if (logData.startTime && logData.endTime) {
            duration = (new Date(logData.endTime) - new Date(logData.startTime)) / 1000;
        }

        // Calculate average time
        const avgTime = this.calculateAverageTime(logData.startTime, logData.endTime, logData.actionCount);

        // Create average time span
        const avgTimeSpan = document.createElement('span');
        avgTimeSpan.className = 'mwi-loot-log-avgtime';
        avgTimeSpan.textContent = `⏱${this.formatDuration(avgTime)}`;
        avgTimeSpan.style.marginRight = '16px';
        avgTimeSpan.style.marginLeft = '2ch';
        avgTimeSpan.style.color = config.COLOR_INFO;
        avgTimeSpan.style.fontWeight = 'bold';
        thirdDiv.appendChild(avgTimeSpan);

        // Calculate total value for daily output
        const { askTotal, bidTotal, hasOutlierPrice } = this.calculateTotalValue(logData.drops);
        const dayValueAsk = this.calculateDailyOutput(askTotal, duration);
        const dayValueBid = this.calculateDailyOutput(bidTotal, duration);

        // Create daily output span
        const dayValueSpan = document.createElement('span');
        dayValueSpan.className = 'mwi-loot-log-day-value';

        if (dayValueAsk === 0 && dayValueBid === 0) {
            dayValueSpan.textContent = t('lootLogStats.dailyOutputEmpty');
        } else {
            dayValueSpan.textContent =
                t('lootLogStats.dailyOutputValue', {
                    ask: formatLargeNumber(dayValueAsk, 1),
                    bid: formatLargeNumber(dayValueBid, 1),
                }) + (hasOutlierPrice ? ' ⚠' : '');
            if (hasOutlierPrice) {
                dayValueSpan.title = t('marketData.outlierPriceWarningTooltip');
            }
        }

        dayValueSpan.style.float = 'right';
        dayValueSpan.style.color = config.COLOR_GOLD;
        dayValueSpan.style.fontWeight = 'bold';
        dayValueSpan.style.marginLeft = '8px';
        thirdDiv.appendChild(dayValueSpan);
    }

    /**
     * Render historical entries below native loot log entries
     */
    async renderHistoricalEntries() {
        const container = document.querySelector('.LootLogPanel_actionLoots__3oTid');
        if (!container) return;

        // Remove existing historical section
        const existing = container.querySelector('.mwi-loot-log-history');
        if (existing) existing.remove();

        if (!this.currentLootLogData) return;

        // Build set of current entry identity keys (not characterActionId - see
        // buildEntryIdentityKey for why that field is unreliable across an interrupted/resumed
        // action like a labyrinth run)
        const currentKeys = new Set(this.currentLootLogData.map((e) => buildEntryIdentityKey(e)));

        // Get historical entries not in current set
        const historicalEntries = await lootLogHistory.getHistoricalEntries(currentKeys);
        if (historicalEntries.length === 0) return;

        // Create separator
        const separator = document.createElement('div');
        separator.style.cssText = `
            text-align: center;
            padding: 8px 0;
            margin-top: 8px;
            border-top: 1px solid rgba(96, 165, 250, 0.3);
            color: rgba(96, 165, 250, 0.7);
            font-size: 0.85em;
        `;
        separator.textContent = t('lootLogStats.historicalEntriesSeparator', { count: historicalEntries.length });

        // Create wrapper
        const wrapper = document.createElement('div');
        wrapper.className = 'mwi-loot-log-history';
        wrapper.appendChild(separator);

        // Render first batch
        this.historicalRendered = 0;
        const batch = historicalEntries.slice(0, this.historicalBatchSize);
        for (const entry of batch) {
            const el = this.renderHistoricalEntry(entry);
            if (el) wrapper.appendChild(el);
        }
        this.historicalRendered = batch.length;

        // "Show more" button if needed
        if (historicalEntries.length > this.historicalBatchSize) {
            const showMoreBtn = document.createElement('button');
            showMoreBtn.className = 'mwi-loot-log-history-more';
            showMoreBtn.textContent = t('lootLogStats.showMoreButton', {
                remaining: historicalEntries.length - this.historicalRendered,
            });
            showMoreBtn.style.cssText = `
                display: block;
                width: 100%;
                margin-top: 8px;
                padding: 6px;
                background: rgba(96, 165, 250, 0.1);
                border: 1px solid rgba(96, 165, 250, 0.3);
                border-radius: 4px;
                color: rgba(96, 165, 250, 0.8);
                cursor: pointer;
                font-size: 0.85em;
            `;
            showMoreBtn.addEventListener('click', () => {
                const nextBatch = historicalEntries.slice(
                    this.historicalRendered,
                    this.historicalRendered + this.historicalBatchSize
                );
                for (const entry of nextBatch) {
                    const el = this.renderHistoricalEntry(entry);
                    if (el) wrapper.insertBefore(el, showMoreBtn);
                }
                this.historicalRendered += nextBatch.length;
                const remaining = historicalEntries.length - this.historicalRendered;
                if (remaining <= 0) {
                    showMoreBtn.remove();
                } else {
                    showMoreBtn.textContent = t('lootLogStats.showMoreButton', { remaining });
                }
            });
            wrapper.appendChild(showMoreBtn);
        }

        container.appendChild(wrapper);
    }

    /**
     * Render a single historical loot log entry matching native styling
     * @param {Object} entry - Historical log entry from storage
     * @returns {HTMLElement|null}
     */
    renderHistoricalEntry(entry) {
        if (!entry) return null;

        // Skip enhancing entries
        if (entry.actionHrid === '/actions/enhancing/enhance') return null;

        const entryEl = document.createElement('div');
        entryEl.className = 'mwi-loot-log-history-entry';
        entryEl.style.cssText = `
            border-left: 3px solid rgba(96, 165, 250, 0.3);
            opacity: 0.9;
            padding: 8px 8px 8px 12px;
            margin-top: 8px;
            position: relative;
            background: rgba(28, 33, 40, 0.8);
            border-radius: 8px;
        `;

        // Delete button (red X)
        const deleteBtn = document.createElement('span');
        deleteBtn.textContent = '✕';
        deleteBtn.style.cssText = `
            position: absolute;
            top: 4px;
            right: 8px;
            color: rgba(239, 68, 68, 0.6);
            cursor: pointer;
            font-size: 14px;
            line-height: 1;
            padding: 2px 4px;
            border-radius: 3px;
        `;
        deleteBtn.addEventListener('mouseenter', () => {
            deleteBtn.style.color = 'rgba(239, 68, 68, 1)';
            deleteBtn.style.background = 'rgba(239, 68, 68, 0.1)';
        });
        deleteBtn.addEventListener('mouseleave', () => {
            deleteBtn.style.color = 'rgba(239, 68, 68, 0.6)';
            deleteBtn.style.background = 'none';
        });
        deleteBtn.addEventListener('click', async () => {
            await this.deleteHistoricalEntry(entry);
            entryEl.remove();
            // Update separator count
            const wrapper = document.querySelector('.mwi-loot-log-history');
            if (wrapper) {
                const sep = wrapper.querySelector('div');
                const remaining = wrapper.querySelectorAll('.mwi-loot-log-history-entry').length;
                if (remaining === 0) {
                    wrapper.remove();
                } else if (sep) {
                    sep.textContent = t('lootLogStats.historicalEntriesSeparator', { count: remaining });
                }
            }
        });
        entryEl.appendChild(deleteBtn);

        // Header row: action icon + "Category - Action Name (count)"
        const headerDiv = document.createElement('div');
        headerDiv.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 2px;';

        const actionIcon = this.createActionIcon(entry.actionHrid, 20);
        if (actionIcon) headerDiv.appendChild(actionIcon);

        const actionLabel = document.createElement('span');
        actionLabel.style.cssText = 'font-weight: bold; color: #fff;';
        const category = this.getActionCategory(entry.actionHrid);
        const name = this.getActionName(entry.actionHrid);
        const countStr = entry.actionCount
            ? t('lootLogStats.countSuffixParen', { count: numberFormatter(entry.actionCount) })
            : '';
        actionLabel.textContent = t('lootLogStats.categoryDashName', { category, name, suffix: countStr });
        headerDiv.appendChild(actionLabel);

        entryEl.appendChild(headerDiv);

        // Start Time row + total value
        const timeDiv = document.createElement('div');
        timeDiv.style.cssText = 'margin-bottom: 2px;';

        const startDate = new Date(entry.startTime);
        timeDiv.textContent = t('lootLogStats.startTimeLine', { time: formatDateTime(startDate) });
        entryEl.appendChild(timeDiv);

        this.injectTotalValue(timeDiv, entry);

        // Duration row + avg time + daily output
        const durationDiv = document.createElement('div');
        durationDiv.style.cssText = 'margin-bottom: 6px;';

        if (entry.startTime && entry.endTime) {
            const durationSec = (new Date(entry.endTime) - new Date(entry.startTime)) / 1000;
            durationDiv.textContent = t('lootLogStats.durationLine', { duration: this.formatDuration(durationSec) });
        }
        entryEl.appendChild(durationDiv);

        this.injectTimeAndDailyOutput(durationDiv, entry);

        // Drops grid - large icons with counts below (matching native style)
        if (entry.drops && Object.keys(entry.drops).length > 0) {
            const dropsDiv = document.createElement('div');
            dropsDiv.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px;';

            for (const [hrid, count] of Object.entries(entry.drops)) {
                const baseHrid = hrid.replace(/::\d+$/, '');
                const dropEl = document.createElement('div');
                dropEl.style.cssText = `
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    width: 60px;
                `;

                const icon = this.createItemIcon(baseHrid, 48);
                if (icon) {
                    icon.style.cssText = `
                        width: 48px;
                        height: 48px;
                        background: rgba(255, 255, 255, 0.03);
                        border-radius: 4px;
                        padding: 4px;
                    `;
                    dropEl.appendChild(icon);
                }

                const countEl = document.createElement('span');
                countEl.style.cssText = 'font-size: 0.8em; color: #ccc; margin-top: 2px;';
                countEl.textContent = formatLargeNumber(count, 1);
                dropEl.appendChild(countEl);

                dropsDiv.appendChild(dropEl);
            }

            entryEl.appendChild(dropsDiv);
        }

        return entryEl;
    }

    /**
     * Delete a single historical entry by identity (see buildEntryIdentityKey).
     * @param {Object} entry - The entry to delete, as rendered (from storage)
     */
    async deleteHistoricalEntry(entry) {
        const key = lootLogHistory._getKey();
        if (!key) return;
        const targetKey = buildEntryIdentityKey(entry);
        const entries = await lootLogHistory._load();
        const filtered = entries.filter((e) => buildEntryIdentityKey(e) !== targetKey);
        await lootLogHistory._save(filtered);
    }

    /**
     * Get action category display name from HRID.
     * Resolution order: game actionCategoryNames dictionary (via the action
     * detail's category HRID), then the game skillNames dictionary
     * (/skills/<category segment>), then the capitalized English HRID segment.
     * @param {string} actionHrid
     * @returns {string|null}
     */
    getActionCategory(actionHrid) {
        if (!actionHrid) return null;
        const parts = actionHrid.split('/');
        // Format: /actions/category/name
        if (parts.length < 3) return null;
        const categorySeg = parts[2];
        const fallback = categorySeg.charAt(0).toUpperCase() + categorySeg.slice(1);

        // Layer 1: authoritative category HRID from game data (e.g. /action_categories/labyrinth/labyrinth)
        const details = dataManager.getActionDetails(actionHrid);
        if (details?.category) {
            const translated = getActionCategoryName(details.category, '');
            if (translated) return translated;
        }

        // Layer 2: skill dictionary keyed by the category segment
        const skillTranslated = getSkillName(`/skills/${categorySeg}`, '');
        if (skillTranslated) return skillTranslated;

        // Layer 3: previous behavior - capitalized English segment
        return fallback;
    }

    /**
     * Create an SVG action icon element
     * @param {string} actionHrid - Action HRID
     * @param {number} size - Icon size in pixels
     * @returns {SVGElement|null}
     */
    createActionIcon(actionHrid, size) {
        const spriteUrl = this.getActionsSpriteUrl();
        if (!spriteUrl) return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.style.flexShrink = '0';

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        const iconName = actionHrid.split('/').pop();
        use.setAttribute('href', `${spriteUrl}#${iconName}`);
        svg.appendChild(use);

        return svg;
    }

    /**
     * Get the actions sprite URL (cached after first lookup)
     * @returns {string|null}
     */
    getActionsSpriteUrl() {
        if (!this.actionsSpriteUrl) {
            const el = document.querySelector('use[href*="actions_sprite"]');
            if (el) {
                const href = el.getAttribute('href');
                this.actionsSpriteUrl = href ? href.split('#')[0] : null;
            }
        }
        return this.actionsSpriteUrl;
    }

    /**
     * Get action display name from HRID
     * @param {string} actionHrid - Action HRID
     * @returns {string}
     */
    getActionName(actionHrid) {
        if (!actionHrid) return t('lootLogStats.unknownActionFallback');
        const details = dataManager.getActionDetails(actionHrid);
        return getActionName(actionHrid, details?.name || actionHrid.split('/').pop().replace(/_/g, ' '));
    }

    /**
     * Inject the 📊 Analytics (pivot table) button next to the native "Refresh" button.
     * @param {HTMLElement} panelEl - .LootLogPanel_lootLogPanel__2013X element
     */
    injectAnalyticsButton(panelEl) {
        if (panelEl.querySelector('.mwi-loot-log-analytics-btn')) return;

        // The native button label is localized by the game (zh: 刷新), so match both languages.
        const refreshLabel = translateGameName('lootLogPanel', 'refresh', 'Refresh');
        const refreshBtn = Array.from(panelEl.querySelectorAll('button')).find(
            (b) => b.textContent.trim() === 'Refresh' || b.textContent.trim() === refreshLabel
        );
        if (!refreshBtn) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mwi-loot-log-analytics-btn';
        btn.textContent = '📊';
        btn.title = t('lootLogStats.analyticsButtonTooltip');
        btn.style.cssText = `
            margin-left: 8px;
            background: none;
            border: 1px solid rgba(255, 255, 255, 0.2);
            border-radius: 4px;
            cursor: pointer;
            font-size: 1em;
            padding: 2px 8px;
            line-height: 1.4;
        `;
        btn.addEventListener('click', () => this.openAnalyticsPanel());
        refreshBtn.insertAdjacentElement('afterend', btn);
    }

    /**
     * Build the pivot table from current-session + stored history and show it in an overlay.
     */
    async openAnalyticsPanel() {
        this.closeAnalyticsPanel();

        const historicalEntries = this.historyEnabled ? await lootLogHistory._load() : [];
        this.analyticsEntries = mergeCurrentAndHistoricalEntries(this.currentLootLogData || [], historicalEntries);
        this.analyticsHistoricalCount = historicalEntries.length;
        this.showAnalyticsOverlay();
    }

    /**
     * Aggregate the stored analytics entries (honouring the Labyrinth split toggle) and
     * (re)build the overlay, replacing any overlay already shown.
     */
    showAnalyticsOverlay() {
        if (this.analyticsOverlay) {
            this.analyticsOverlay.remove();
            this.analyticsOverlay = null;
        }
        if (this.analyticsEscapeHandler) {
            document.removeEventListener('keydown', this.analyticsEscapeHandler);
            this.analyticsEscapeHandler = null;
        }

        const rows = aggregatePivotRows(this.analyticsEntries || [], { splitLabyrinthRuns: this.splitLabyrinthRuns });
        const enriched = rows.map((row) => this.enrichAnalyticsRow(row));

        this.analyticsOverlay = this.buildAnalyticsOverlay(
            enriched,
            this.analyticsHistoricalCount || 0,
            this.historyEnabled
        );
        document.body.appendChild(this.analyticsOverlay);
    }

    /**
     * Remove the Analytics overlay and its Escape-key listener, if open.
     */
    closeAnalyticsPanel() {
        if (this.analyticsOverlay) {
            this.analyticsOverlay.remove();
            this.analyticsOverlay = null;
        }
        if (this.analyticsEscapeHandler) {
            document.removeEventListener('keydown', this.analyticsEscapeHandler);
            this.analyticsEscapeHandler = null;
        }
    }

    /**
     * Derive display/value/rate fields for one pivot row (pure computation over raw sums).
     * @param {Object} row - Raw aggregated row from aggregatePivotRows()
     * @returns {Object}
     */
    enrichAnalyticsRow(row) {
        const name = this.getActionName(row.actionHrid);
        const category = this.getActionCategory(row.actionHrid);
        const tierLabel = row.difficultyTier ? t('lootLogStats.tierSuffixParen', { tier: row.difficultyTier }) : '';
        const runLabel = row.runStartTime
            ? t('lootLogStats.runSuffix', { time: formatDateTime(new Date(row.runStartTime)) })
            : '';
        const { askTotal, bidTotal, hasOutlierPrice } = this.calculateTotalValue(row.drops);
        const hours = row.totalTimeMs / 3_600_000;
        const goldPerHourAsk = hours > 0 ? askTotal / hours : 0;
        const goldPerHourBid = hours > 0 ? bidTotal / hours : 0;

        const xpEntries = Object.entries(row.xpGains)
            .sort(([a], [b]) => this.getSkillSortIndex(a) - this.getSkillSortIndex(b))
            .map(([skillHrid, amount]) => ({
                skillHrid,
                amount,
                perHour: hours > 0 ? amount / hours : 0,
            }));
        const totalXp = xpEntries.reduce((sum, xp) => sum + xp.amount, 0);

        return {
            row,
            displayName: t('lootLogStats.categoryDashName', { category, name, suffix: tierLabel + runLabel }),
            askTotal,
            bidTotal,
            hasOutlierPrice,
            hours,
            goldPerHourAsk,
            goldPerHourBid,
            xpEntries,
            totalXp,
            totalXpPerHour: hours > 0 ? totalXp / hours : 0,
        };
    }

    /**
     * Build the overlay + panel shell (header/subtitle/search/table/footer) for the Analytics view.
     * @param {Array<Object>} enriched - Rows from enrichAnalyticsRow()
     * @param {number} historicalCount - Number of entries currently in storage
     * @param {boolean} historyEnabled
     * @returns {HTMLElement} overlay element (not yet attached to the document)
     */
    buildAnalyticsOverlay(enriched, historicalCount, historyEnabled) {
        const overlay = document.createElement('div');
        overlay.className = 'mwi-loot-log-analytics-overlay';
        overlay.style.cssText = `
            position: fixed; inset: 0; z-index: 20000;
            background: rgba(0, 0, 0, 0.6);
            display: flex; align-items: center; justify-content: center;
        `;
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) this.closeAnalyticsPanel();
        });

        const panel = document.createElement('div');
        panel.style.cssText = `
            background: #1c2128;
            border: 1px solid rgba(255, 255, 255, 0.15);
            border-radius: 8px;
            width: min(920px, 92vw);
            max-height: 85vh;
            display: flex;
            flex-direction: column;
            padding: 16px;
            box-sizing: border-box;
        `;

        const header = document.createElement('div');
        header.style.cssText =
            'display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;';
        const title = document.createElement('h2');
        title.textContent = t('lootLogStats.analyticsPanelTitle');
        title.style.cssText = 'margin: 0; font-size: 1.1em; color: #fff;';
        const closeBtn = document.createElement('span');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'cursor: pointer; color: rgba(255,255,255,0.6); font-size: 16px; padding: 2px 6px;';
        closeBtn.addEventListener('click', () => this.closeAnalyticsPanel());
        header.append(title, closeBtn);
        panel.appendChild(header);

        const subtitle = document.createElement('div');
        subtitle.style.cssText = 'color: rgba(255,255,255,0.6); font-size: 0.85em; margin-bottom: 8px;';
        subtitle.textContent = historyEnabled
            ? t('lootLogStats.subtitleWithHistory', {
                  actionCount: enriched.length,
                  sessions: numberFormatter(historicalCount),
              })
            : t('lootLogStats.subtitleSessionOnly', { actionCount: enriched.length });
        panel.appendChild(subtitle);

        const search = document.createElement('input');
        search.type = 'text';
        search.placeholder = t('lootLogStats.filterByActionPlaceholder');
        search.style.cssText = `
            margin-bottom: 8px; padding: 6px 8px; border-radius: 4px;
            border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.05);
            color: #fff; font-size: 0.9em;
        `;
        search.value = this.analyticsFilter;

        const splitLabel = document.createElement('label');
        splitLabel.style.cssText =
            'display: flex; align-items: center; gap: 4px; color: rgba(255,255,255,0.8); ' +
            'font-size: 0.85em; white-space: nowrap; cursor: pointer;';
        const splitCheckbox = document.createElement('input');
        splitCheckbox.type = 'checkbox';
        splitCheckbox.className = 'mwi-loot-log-split-labyrinth';
        splitCheckbox.checked = this.splitLabyrinthRuns;
        splitCheckbox.addEventListener('change', () => {
            this.splitLabyrinthRuns = splitCheckbox.checked;
            this.showAnalyticsOverlay();
        });
        splitLabel.append(splitCheckbox, document.createTextNode(t('lootLogStats.splitLabyrinthRuns')));

        const controls = document.createElement('div');
        controls.style.cssText = 'display: flex; align-items: center; gap: 12px; margin-bottom: 8px;';
        search.style.flex = '1';
        search.style.marginBottom = '0';
        controls.append(search, splitLabel);
        panel.appendChild(controls);

        const tableWrapper = document.createElement('div');
        tableWrapper.style.cssText = 'overflow-y: auto; flex: 1;';
        const table = document.createElement('table');
        table.style.cssText = 'width: 100%; border-collapse: collapse; font-size: 0.85em;';
        const thead = document.createElement('thead');
        const tbody = document.createElement('tbody');
        table.append(thead, tbody);
        tableWrapper.appendChild(table);
        panel.appendChild(tableWrapper);

        const columns = [
            { key: 'displayName', label: t('lootLogStats.colAction') },
            { key: 'actionCount', label: t('lootLogStats.colActions') },
            { key: 'totalTimeMs', label: t('lootLogStats.colTotalTime') },
            { key: 'xp', label: t('lootLogStats.colXp') },
            { key: 'value', label: t('lootLogStats.colValueAskBid') },
            { key: 'goldPerHour', label: t('lootLogStats.colGoldPerHour') },
        ];

        const headRow = document.createElement('tr');
        const labelFor = (col) =>
            this.analyticsSort.key === col.key ? `${col.label} ${this.analyticsSort.desc ? '▼' : '▲'}` : col.label;

        for (const col of columns) {
            const th = document.createElement('th');
            th.textContent = labelFor(col);
            th.style.cssText = `
                text-align: left; padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.15);
                color: rgba(255,255,255,0.8); cursor: pointer; white-space: nowrap;
            `;
            th.addEventListener('click', () => {
                if (this.analyticsSort.key === col.key) {
                    this.analyticsSort.desc = !this.analyticsSort.desc;
                } else {
                    this.analyticsSort = { key: col.key, desc: true };
                }
                Array.from(headRow.children).forEach((cell, i) => {
                    cell.textContent = labelFor(columns[i]);
                });
                this.renderAnalyticsRows(tbody, enriched);
            });
            headRow.appendChild(th);
        }
        thead.appendChild(headRow);

        search.addEventListener('input', () => {
            this.analyticsFilter = search.value;
            this.renderAnalyticsRows(tbody, enriched);
        });

        this.renderAnalyticsRows(tbody, enriched);
        panel.appendChild(this.buildAnalyticsFooter(enriched));

        overlay.appendChild(panel);

        this.analyticsEscapeHandler = (e) => {
            if (e.key === 'Escape') this.closeAnalyticsPanel();
        };
        document.addEventListener('keydown', this.analyticsEscapeHandler);

        return overlay;
    }

    /**
     * Sort + filter the enriched pivot rows and (re)render them into tbody.
     * @param {HTMLElement} tbody
     * @param {Array<Object>} enriched
     */
    renderAnalyticsRows(tbody, enriched) {
        tbody.innerHTML = '';

        const filterText = this.analyticsFilter.trim().toLowerCase();
        const visible = filterText
            ? enriched.filter((e) => e.displayName.toLowerCase().includes(filterText))
            : enriched.slice();

        const { key, desc } = this.analyticsSort;
        const sortValue = (e) => {
            switch (key) {
                case 'displayName':
                    return e.displayName.toLowerCase();
                case 'actionCount':
                    return e.row.actionCount;
                case 'totalTimeMs':
                    return e.row.totalTimeMs;
                case 'value':
                    return e.askTotal;
                case 'goldPerHour':
                    return e.goldPerHourAsk;
                default:
                    return 0;
            }
        };
        visible.sort((a, b) => {
            const av = sortValue(a);
            const bv = sortValue(b);
            if (av < bv) return desc ? 1 : -1;
            if (av > bv) return desc ? -1 : 1;
            return 0;
        });

        if (visible.length === 0) {
            const emptyRow = document.createElement('tr');
            const emptyCell = document.createElement('td');
            emptyCell.colSpan = 6;
            emptyCell.textContent = t('lootLogStats.noActionsMatch');
            emptyCell.style.cssText = 'padding: 16px; text-align: center; color: rgba(255,255,255,0.5);';
            emptyRow.appendChild(emptyCell);
            tbody.appendChild(emptyRow);
            return;
        }

        for (const entry of visible) {
            tbody.appendChild(this.buildAnalyticsRowElement(entry));
        }
    }

    /**
     * Build one pivot row's <tr> plus its click-to-expand item/date-range detail <tr>.
     * @param {Object} entry - From enrichAnalyticsRow()
     * @returns {DocumentFragment}
     */
    buildAnalyticsRowElement(entry) {
        const { row } = entry;
        const fragment = document.createDocumentFragment();

        const tr = document.createElement('tr');
        tr.style.cssText = 'border-bottom: 1px solid rgba(255,255,255,0.06); cursor: pointer;';

        const actionCell = document.createElement('td');
        actionCell.style.cssText = 'padding: 6px 8px; vertical-align: top;';
        const actionWrap = document.createElement('div');
        actionWrap.style.cssText = 'display: flex; align-items: center; gap: 6px;';
        const icon = this.createActionIcon(row.actionHrid, 18);
        if (icon) actionWrap.appendChild(icon);
        const nameSpan = document.createElement('span');
        nameSpan.textContent = entry.displayName;
        nameSpan.style.color = '#fff';
        actionWrap.appendChild(nameSpan);
        actionCell.appendChild(actionWrap);
        if (!row.runStartTime) {
            const sessionsSub = document.createElement('div');
            sessionsSub.textContent = t('lootLogStats.sessionsCountLabel', {
                count: numberFormatter(row.entryCount),
                rawCount: row.entryCount,
            });
            sessionsSub.style.cssText = 'color: rgba(255,255,255,0.45); font-size: 0.85em; margin-top: 2px;';
            actionCell.appendChild(sessionsSub);
        }
        tr.appendChild(actionCell);

        tr.appendChild(this.buildAnalyticsCell(numberFormatter(row.actionCount)));
        tr.appendChild(this.buildAnalyticsCell(this.formatDuration(row.totalTimeMs / 1000)));

        const xpCell = document.createElement('td');
        xpCell.style.cssText = 'padding: 6px 8px; vertical-align: top;';
        if (entry.xpEntries.length === 0) {
            xpCell.textContent = '—';
            xpCell.style.color = 'rgba(255,255,255,0.4)';
        } else {
            for (const xp of entry.xpEntries) {
                const chip = document.createElement('div');
                chip.style.cssText = 'display: flex; align-items: center; gap: 4px; white-space: nowrap;';
                const skillIcon = this.createSkillIcon(xp.skillHrid, 14);
                if (skillIcon) chip.appendChild(skillIcon);
                const xpText = document.createElement('span');
                xpText.style.color = config.COLOR_INFO;
                xpText.textContent = formatLargeNumber(xp.amount, 1);
                const perHourText = document.createElement('span');
                perHourText.style.cssText = 'color: rgba(255,255,255,0.45); font-size: 0.85em;';
                perHourText.textContent = t('lootLogStats.perHourParen', { value: formatLargeNumber(xp.perHour, 1) });
                chip.append(xpText, perHourText);
                xpCell.appendChild(chip);
            }

            // Combat/Labyrinth actions grant several skills' XP per run - a single-skill row's
            // total would just repeat the one chip above it, so only show the sum when it adds
            // information beyond what's already listed.
            if (entry.xpEntries.length > 1) {
                const totalChip = document.createElement('div');
                totalChip.className = 'mwi-loot-log-xp-total';
                totalChip.style.cssText =
                    'display: flex; align-items: center; gap: 4px; white-space: nowrap; ' +
                    'margin-top: 3px; padding-top: 3px; border-top: 1px solid rgba(255,255,255,0.12);';
                const totalLabel = document.createElement('span');
                totalLabel.style.cssText = 'color: rgba(255,255,255,0.6); font-size: 0.85em;';
                totalLabel.textContent = t('lootLogStats.totalColon');
                const totalXpText = document.createElement('span');
                totalXpText.style.cssText = `color: ${config.COLOR_INFO}; font-weight: 600;`;
                totalXpText.textContent = formatLargeNumber(entry.totalXp, 1);
                const totalPerHourText = document.createElement('span');
                totalPerHourText.style.cssText = 'color: rgba(255,255,255,0.45); font-size: 0.85em;';
                totalPerHourText.textContent = t('lootLogStats.perHourParen', {
                    value: formatLargeNumber(entry.totalXpPerHour, 1),
                });
                totalChip.append(totalLabel, totalXpText, totalPerHourText);
                xpCell.appendChild(totalChip);
            }
        }
        tr.appendChild(xpCell);

        const valueCell = this.buildAnalyticsCell(
            entry.askTotal === 0 && entry.bidTotal === 0
                ? '—'
                : `${formatLargeNumber(entry.askTotal, 1)}/${formatLargeNumber(entry.bidTotal, 1)}` +
                      (entry.hasOutlierPrice ? ' ⚠' : '')
        );
        valueCell.style.color = config.COLOR_GOLD;
        if (entry.hasOutlierPrice) {
            valueCell.title = t('marketData.outlierPriceWarningTooltip');
        }
        tr.appendChild(valueCell);

        const goldPerHourCell = this.buildAnalyticsCell(
            entry.goldPerHourAsk === 0 && entry.goldPerHourBid === 0
                ? '—'
                : `${formatLargeNumber(entry.goldPerHourAsk, 1)}/${formatLargeNumber(entry.goldPerHourBid, 1)}` +
                      (entry.hasOutlierPrice ? ' ⚠' : '')
        );
        goldPerHourCell.style.color = config.COLOR_GOLD;
        if (entry.hasOutlierPrice) {
            goldPerHourCell.title = t('marketData.outlierPriceWarningTooltip');
        }
        tr.appendChild(goldPerHourCell);

        const detailRow = document.createElement('tr');
        const detailCell = document.createElement('td');
        detailCell.colSpan = 6;
        detailCell.style.cssText = 'padding: 4px 8px 10px 28px; background: rgba(255,255,255,0.02);';

        if (row.earliestStartMs != null && row.latestEndMs != null) {
            const rangeDiv = document.createElement('div');
            rangeDiv.style.cssText = 'color: rgba(255,255,255,0.5); font-size: 0.85em; margin-bottom: 4px;';
            rangeDiv.textContent = `${formatDateTime(new Date(row.earliestStartMs))} → ${formatDateTime(
                new Date(row.latestEndMs)
            )}`;
            detailCell.appendChild(rangeDiv);
        }
        detailCell.appendChild(this.buildItemBreakdown(row.drops));
        detailRow.appendChild(detailCell);
        detailRow.style.display = 'none';

        tr.addEventListener('click', () => {
            detailRow.style.display = detailRow.style.display === 'none' ? 'table-row' : 'none';
        });

        fragment.append(tr, detailRow);
        return fragment;
    }

    /**
     * @param {string} text
     * @returns {HTMLElement}
     */
    buildAnalyticsCell(text) {
        const cell = document.createElement('td');
        cell.textContent = text;
        cell.style.cssText = 'padding: 6px 8px; vertical-align: top; color: #ddd; white-space: nowrap;';
        return cell;
    }

    /**
     * Grand-total footer row across every aggregated action (ignores the active search filter).
     * @param {Array<Object>} enriched
     * @returns {HTMLElement}
     */
    buildAnalyticsFooter(enriched) {
        const footer = document.createElement('div');
        footer.style.cssText = `
            display: flex; justify-content: space-between; gap: 16px;
            margin-top: 8px; padding-top: 8px;
            border-top: 1px solid rgba(255,255,255,0.15);
            color: rgba(255,255,255,0.7); font-size: 0.85em;
        `;

        const totalTimeMs = enriched.reduce((sum, e) => sum + e.row.totalTimeMs, 0);
        const totalActions = enriched.reduce((sum, e) => sum + e.row.actionCount, 0);
        const totalAsk = enriched.reduce((sum, e) => sum + e.askTotal, 0);
        const totalBid = enriched.reduce((sum, e) => sum + e.bidTotal, 0);
        const hasOutlierPrice = enriched.some((e) => e.hasOutlierPrice);

        const left = document.createElement('span');
        left.textContent = t('lootLogStats.footerTotalActions', {
            actions: numberFormatter(totalActions),
            duration: this.formatDuration(totalTimeMs / 1000),
        });

        const right = document.createElement('span');
        right.style.color = config.COLOR_GOLD;
        right.textContent =
            t('lootLogStats.footerTotalValue', {
                ask: formatLargeNumber(totalAsk, 1),
                bid: formatLargeNumber(totalBid, 1),
            }) + (hasOutlierPrice ? ' ⚠' : '');
        if (hasOutlierPrice) {
            right.title = t('marketData.outlierPriceWarningTooltip');
        }

        footer.append(left, right);
        return footer;
    }

    /**
     * Get the skills sprite URL (cached after first lookup)
     * @returns {string|null}
     */
    getSkillsSpriteUrl() {
        if (!this.skillsSpriteUrl) {
            const el = document.querySelector('use[href*="skills_sprite"]');
            if (el) {
                const href = el.getAttribute('href');
                this.skillsSpriteUrl = href ? href.split('#')[0] : null;
            }
        }
        return this.skillsSpriteUrl;
    }

    /**
     * Create an SVG skill icon element
     * @param {string} skillHrid - Skill HRID
     * @param {number} size - Icon size in pixels
     * @returns {SVGElement|null}
     */
    createSkillIcon(skillHrid, size) {
        const spriteUrl = this.getSkillsSpriteUrl();
        if (!spriteUrl) return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.style.flexShrink = '0';

        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = this.getSkillName(skillHrid);
        svg.appendChild(title);

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        const iconName = skillHrid.split('/').pop();
        use.setAttribute('href', `${spriteUrl}#${iconName}`);
        svg.appendChild(use);

        return svg;
    }

    /**
     * Get skill display name from HRID
     * @param {string} skillHrid - Skill HRID
     * @returns {string}
     */
    getSkillName(skillHrid) {
        const details = dataManager.getInitClientData()?.skillDetailMap?.[skillHrid];
        return getSkillName(skillHrid, details?.name || skillHrid.split('/').pop().replace(/_/g, ' '));
    }

    /**
     * Get the game's own skill display sortIndex, for ordering XP chips consistently
     * @param {string} skillHrid - Skill HRID
     * @returns {number}
     */
    getSkillSortIndex(skillHrid) {
        const details = dataManager.getInitClientData()?.skillDetailMap?.[skillHrid];
        return details?.sortIndex ?? 999;
    }

    /**
     * Cleanup when disabling feature
     */
    cleanup() {
        // Remove all injected spans
        const valueSpans = document.querySelectorAll('.mwi-loot-log-value');
        valueSpans.forEach((span) => span.remove());

        const avgTimeSpans = document.querySelectorAll('.mwi-loot-log-avgtime');
        avgTimeSpans.forEach((span) => span.remove());

        const dayValueSpans = document.querySelectorAll('.mwi-loot-log-day-value');
        dayValueSpans.forEach((span) => span.remove());

        // Remove historical entries section
        const historySection = document.querySelectorAll('.mwi-loot-log-history');
        historySection.forEach((el) => el.remove());

        // Remove Analytics button and close the pivot table overlay if open
        this.closeAnalyticsPanel();
        const analyticsButtons = document.querySelectorAll('.mwi-loot-log-analytics-btn');
        analyticsButtons.forEach((btn) => btn.remove());

        // Unregister all handlers
        this.unregisterHandlers.forEach((fn) => fn());
        this.unregisterHandlers = [];

        // Clear timers
        this.timerRegistry.clearAll();

        // Reset state
        this.processedLogs = new WeakSet();
        this.currentLootLogData = null;
        this.itemsSpriteUrl = null;
        this.actionsSpriteUrl = null;
        this.skillsSpriteUrl = null;
        this.historicalRendered = 0;
        this.initialized = false;
    }
}

// Export as feature module
export default {
    name: 'Loot Log Statistics',
    initialize: async () => {
        const lootLogStats = new LootLogStats();
        await lootLogStats.initialize();
        return lootLogStats;
    },
    cleanup: (instance) => {
        if (instance) {
            instance.cleanup();
        }
    },
};
