/**
 * Combat Statistics UI
 * Injects button and displays statistics popup
 */

import config from '../../core/config.js';
import storage from '../../core/storage.js';
import { t } from '../../core/i18n.js';
import { resolveTemplateItems } from '../../core/settings-schema.js';
import dataManager from '../../core/data-manager.js';
import marketAPI from '../../api/marketplace.js';
import combatStatsDataCollector from './combat-stats-data-collector.js';
import { calculateAllPlayerStats } from './combat-stats-calculator.js';
import { buildRunLootData } from './run-loot-luck.js';
import {
    formatWithSeparator,
    coinFormatter,
    formatKMB,
    formatPercentage,
    isAbbreviationEnabled,
    formatFixed,
    localizeDecimal,
} from '../../utils/formatters.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';
import { getKeyPricingModeSetting, KEY_PRICING_MODE_CHEAPEST } from '../../utils/dungeon-key-cost.js';
import { renderCraftingPlanBreakdown } from '../crafting-plan/crafting-plan-tree-renderer.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import { getItemName, getSkillName } from '../../utils/game-i18n.js';
import { getPricingMode } from '../../utils/market-data.js';
import { registerFloatingPanel, unregisterFloatingPanel, bringPanelToFront } from '../../utils/panel-z-index.js';
import { getNumberLocale } from '../../utils/number-parser.js';

const POSITION_STORAGE_KEY = 'combatStatsPopupPosition';
const POSITION_STORE_NAME = 'settings';
const HIDDEN_PLAYERS_STORAGE_KEY = 'combatStatsHiddenPlayers';
const COLLAPSED_DROPS_STORAGE_KEY = 'combatStatsCollapsedDrops';
const LIVE_REFRESH_MS = 1000;

const YEAR_SECONDS = 365 * 86400;

/**
 * `priceKey` selects which of an ask/bid-only stats field (income, dailyIncome, dailyProfit,
 * keyCosts) to display. It follows the profit pricing mode (sell side, since income is what the
 * player sells); the key pricing mode only prices keys. Key-cost math already resolves its own
 * 'cheapest' to a concrete number in `calculateKeyCosts()` and stores the identical value under
 * both `.ask`/`.bid`, so indexing keyCosts by this key is always safe.
 * @returns {'ask'|'bid'}
 */
function resolveDisplayPriceKey() {
    return getPricingMode('profit', 'sell') === 'bid' ? 'bid' : 'ask';
}

/**
 * Small circled "?" that explains a row on hover, matching the hint used in the task zone estimates.
 * @param {string} text - Explanation shown as the tooltip
 * @returns {HTMLSpanElement}
 */
export function createHelpHint(text) {
    const hint = document.createElement('span');
    hint.className = 'mwi-combat-stats-help';
    hint.textContent = '?';
    hint.title = text;
    hint.style.cssText =
        'display: inline-flex; align-items: center; justify-content: center; width: 12px; height: 12px; margin-left: 6px; border: 1px solid currentColor; border-radius: 50%; font-size: 9px; line-height: 1; cursor: help; opacity: 0.8;';
    return hint;
}

/**
 * Format a consumable's remaining runway for display. Capped at >1y - beyond that the estimate
 * is both unreadable and, given how thin the underlying sample usually is, not meaningfully more
 * precise than "a long time". Use `formatRunwayExact` for the uncapped value in a tooltip.
 * @param {number} seconds - Seconds until inventory reaches zero (Infinity if rate is 0/unknown)
 * @returns {string} Formatted runway string
 */
export function formatRunway(seconds) {
    if (!Number.isFinite(seconds)) {
        return t('combatStatsUi.runwayNoUsage');
    }
    if (seconds <= 0) {
        return t('combatStatsUi.runwayOutNow');
    }
    if (seconds >= YEAR_SECONDS) {
        return t('combatStatsUi.runwayOverOneYear');
    }
    if (seconds < 3600) {
        return t('combatStatsUi.runwayMinutes', { minutes: Math.ceil(seconds / 60) });
    }
    if (seconds < 86400) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        return m > 0
            ? t('combatStatsUi.runwayHoursMinutes', { hours: h, minutes: m })
            : t('combatStatsUi.runwayHours', { hours: h });
    }
    const d = Math.floor(seconds / 86400);
    // 3+ digit day counts push "XXXd Yh" onto two lines in the narrow Combat Consumables tiles -
    // drop the hours once days alone is already the meaningful precision.
    if (d >= 100) {
        return t('combatStatsUi.runwayDays', { days: d });
    }
    const h = Math.floor((seconds % 86400) / 3600);
    return h > 0
        ? t('combatStatsUi.runwayDaysHours', { days: d, hours: h })
        : t('combatStatsUi.runwayDays', { days: d });
}

/**
 * Uncapped exact runway string, for use as a tooltip alongside the capped `formatRunway` text.
 * @param {number} seconds - Seconds until inventory reaches zero (Infinity if rate is 0/unknown)
 * @returns {string} Formatted runway string, never capped at >1y
 */
export function formatRunwayExact(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
        return formatRunway(seconds);
    }
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    if (d === 0) {
        return formatRunway(seconds);
    }
    return h > 0
        ? t('combatStatsUi.runwayDaysHours', { days: d, hours: h })
        : t('combatStatsUi.runwayDays', { days: d });
}

/**
 * Format an item quantity with adaptive decimal precision so a small non-zero expected/actual
 * count (common for rare drops over a short sample) never silently rounds down to a misleading
 * "0". Larger quantities fall back to the existing K/M/B or separator formatting.
 * @param {number} num - Quantity to format
 * @param {Function} formatNum - The card's existing whole-number formatter (K/M/B or separator)
 * @returns {string} Formatted quantity string
 */
export function formatQuantity(num, formatNum) {
    if (!Number.isFinite(num)) {
        return '0';
    }
    // Whole numbers (e.g. an already-rounded consumedPerDay) print as plain integers regardless
    // of magnitude - only genuinely fractional quantities get adaptive decimal precision.
    if (Math.abs(num - Math.round(num)) < 1e-6) {
        return formatNum(Math.round(num));
    }
    const abs = Math.abs(num);
    if (abs < 0.01) {
        return num > 0 ? '<0.01' : '>-0.01';
    }
    if (abs < 1) {
        return formatFixed(num, 2);
    }
    if (abs < 10) {
        return formatFixed(num, 1);
    }
    return formatNum(num);
}

/**
 * Color a runway value by urgency: red when already out, amber when below the configured warning
 * threshold, muted gray otherwise (multi-day estimates should stay subtle, not alarming).
 * @param {number} seconds - Seconds until inventory reaches zero (Infinity if rate is 0/unknown)
 * @returns {string} CSS color
 */
export function getRunwayColor(seconds) {
    if (!Number.isFinite(seconds)) {
        return '#888';
    }
    if (seconds <= 0) {
        return '#ff6b6b';
    }
    const thresholdHours = config.getSettingValue('combatStats_runwayWarningThreshold', 12);
    if (thresholdHours > 0 && seconds < thresholdHours * 3600) {
        return '#f0a830';
    }
    return '#888';
}

const LUCK_RATING_COLORS = {
    normal: '#9ca3af',
    lucky: '#51cf66',
    veryLucky: '#51cf66',
    unlucky: '#ff6b6b',
    veryUnlucky: '#ff6b6b',
};

/**
 * The modifiers the whole run was priced with, so a mid-run gear or buff change is visible.
 * @param {Object} modifiers - Run luck modifiers (multipliers, 1 = no bonus)
 * @returns {string}
 */
function formatLuckModifiers(modifiers) {
    const percent = (value) =>
        `${value >= 0 ? '+' : ''}${localizeDecimal((value * 100).toFixed(1).replace(/\.0$/, ''))}%`;
    return t('combatStatsUi.lootLuckModifiersValue', {
        dropRate: percent((modifiers.dropRateMultiplier || 1) - 1),
        rareFind: percent((modifiers.rareFindMultiplier || 1) - 1),
        dropQuantity: percent(modifiers.combatDropQuantity || 0),
    });
}

class CombatStatsUI {
    constructor() {
        this.isInitialized = false;
        this.observer = null;
        this.popup = null;
        this.cardsContainer = null;
        this.banner = null;
        this.refreshTimer = null;
        this.popupSnapshot = null;
        this.popupIsLive = false;
        this.dragCleanup = null;
        this.resizeCleanup = null;
        this.hiddenBar = null;
        this.lastPlayerStats = [];
        this.hiddenPlayers = null; // Set of player names, loaded on first open
        this.collapsedDrops = null; // Set of player names whose Drops section is collapsed
        this.savedPosition = undefined; // undefined = not loaded yet, null = never moved
        this.settingChangeHandler = null;
    }

    /**
     * Initialize the UI
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;

        // Setup setting listener
        this.settingChangeHandler = (enabled) => {
            if (enabled) {
                this.injectButton();
            } else {
                this.removeButton();
            }
        };
        config.onSettingChange('combatStats', this.settingChangeHandler);

        // Start observing for Combat panel
        this.startObserver();
    }

    /**
     * Start MutationObserver to watch for Combat panel
     */
    startObserver() {
        this.observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                for (const addedNode of mutation.addedNodes) {
                    if (addedNode.nodeType !== Node.ELEMENT_NODE) continue;

                    // Check for Combat Panel appearing
                    if (addedNode.classList?.contains('MainPanel_subPanelContainer__1i-H9')) {
                        const combatPanel = addedNode.querySelector('[class*="CombatPanel_combatPanel"]');
                        if (combatPanel) {
                            this.injectButton();
                        }
                    }

                    // Check for initial page load
                    if (addedNode.classList?.contains('GamePage_contentPanel__Zx4FH')) {
                        const combatPanel = addedNode.querySelector('[class*="CombatPanel_combatPanel"]');
                        if (combatPanel) {
                            this.injectButton();
                        }
                    }
                }
            }
        });

        this.observer.observe(document.body, { childList: true, subtree: true });

        // Try to inject button immediately if Combat panel is already visible
        setTimeout(() => this.injectButton(), 1000);
    }

    /**
     * Inject Statistics button into Combat panel tabs
     */
    injectButton() {
        // Check if feature is enabled
        if (!config.getSetting('combatStats')) {
            return;
        }

        // Find the tabs container
        const tabsContainer = document.querySelector(
            'div.GamePage_mainPanel__2njyb > div > div:nth-child(1) > div > div > div > div[class*="TabsComponent_tabsContainer"] > div > div > div'
        );

        if (!tabsContainer) {
            return;
        }

        // Verify we're in a Combat panel, not Marketplace or other panels
        const combatPanel = tabsContainer.closest('[class*="CombatPanel_combatPanel"]');
        if (!combatPanel) {
            return;
        }

        // Check if button already exists
        if (tabsContainer.querySelector('.toolasha-combat-stats-btn')) {
            return;
        }

        // Create button
        const button = document.createElement('div');
        button.className =
            'MuiButtonBase-root MuiTab-root MuiTab-textColorPrimary css-1q2h7u5 toolasha-combat-stats-btn';
        button.textContent = t('combatStatsUi.statisticsButtonLabel');
        button.style.cursor = 'pointer';

        button.onclick = () => this.showPopup();

        // Insert button at the end
        const lastTab = tabsContainer.children[tabsContainer.children.length - 1];
        tabsContainer.insertBefore(button, lastTab.nextSibling);
    }

    /**
     * Remove Statistics button from Combat panel tabs
     */
    removeButton() {
        const button = document.querySelector('.toolasha-combat-stats-btn');
        if (button) {
            button.remove();
        }
    }

    /**
     * Share statistics to chat (triggered by Ctrl+Click on player card)
     * @param {Object} stats - Player statistics
     */
    shareStatsToChat(stats) {
        // Get chat message format from config (use getSettingValue for template type)
        const messageTemplate = config.getSettingValue('combatStatsChatMessage');
        const priceKey = resolveDisplayPriceKey();

        // Normalize the stored template (JSON string of items; legacy raw array)
        const templateItems = resolveTemplateItems(messageTemplate);

        // Convert array format to string if needed
        let message = '';
        if (templateItems) {
            // Format numbers
            const useKMB = isAbbreviationEnabled();
            const formatNum = (num) => (useKMB ? coinFormatter(Math.round(num)) : formatWithSeparator(Math.round(num)));

            // Build message from array
            message = templateItems
                .map((item) => {
                    if (item.type === 'variable') {
                        // Replace variable with actual value
                        switch (item.key) {
                            case '{income}':
                                return formatNum(stats.income[priceKey]);
                            case '{dailyIncome}':
                                return formatNum(stats.dailyIncome[priceKey]);
                            case '{dailyConsumableCosts}':
                                return formatNum(stats.dailyConsumableCosts);
                            case '{dailyProfit}':
                                return formatNum(stats.dailyProfit[priceKey]);
                            case '{exp}':
                                return formatNum(stats.expPerHour);
                            case '{deathCount}':
                                return stats.deathCount.toString();
                            case '{encountersPerHour}':
                                return formatNum(stats.encountersPerHour);
                            case '{duration}':
                                return stats.durationFormatted || t('combatStatsUi.durationFallback');
                            default:
                                return item.key;
                        }
                    } else {
                        // Plain text
                        return item.value;
                    }
                })
                .join('');
        } else {
            // Plain-text fallback (template absent or not items-shaped) — legacy replace chain
            const useKMB = isAbbreviationEnabled();
            const formatNum = (num) => (useKMB ? coinFormatter(Math.round(num)) : formatWithSeparator(Math.round(num)));

            message = (messageTemplate || t('combatStatsUi.defaultChatMessageTemplate'))
                .replace('{income}', formatNum(stats.income[priceKey]))
                .replace('{dailyIncome}', formatNum(stats.dailyIncome[priceKey]))
                .replace('{dailyProfit}', formatNum(stats.dailyProfit[priceKey]))
                .replace('{dailyConsumableCosts}', formatNum(stats.dailyConsumableCosts))
                .replace('{exp}', formatNum(stats.expPerHour))
                .replace('{deathCount}', stats.deathCount.toString());
        }

        // Insert into chat
        this.insertToChat(message);
    }

    /**
     * Insert text into chat input
     * @param {string} text - Text to insert
     */
    insertToChat(text) {
        const chatSelector =
            '#root > div > div > div.GamePage_gamePanel__3uNKN > div.GamePage_contentPanel__Zx4FH > div.GamePage_middlePanel__uDts7 > div.GamePage_chatPanel__mVaVt > div > div.Chat_chatInputContainer__2euR8 > form > input';
        const chatInput = document.querySelector(chatSelector);

        if (!chatInput) {
            console.error('[Combat Stats] Chat input not found');
            return;
        }

        // Use native value setter for React compatibility
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        const start = chatInput.selectionStart || 0;
        const end = chatInput.selectionEnd || 0;

        // Insert text at cursor position
        const newValue = chatInput.value.substring(0, start) + text + chatInput.value.substring(end);
        nativeInputValueSetter.call(chatInput, newValue);

        // Dispatch input event for React
        const event = new Event('input', {
            bubbles: true,
            cancelable: true,
        });
        chatInput.dispatchEvent(event);

        // Set cursor position after inserted text
        chatInput.selectionStart = chatInput.selectionEnd = start + text.length;
        chatInput.focus();
    }

    /**
     * Show statistics popup
     */
    async showPopup() {
        // Ensure market data is loaded
        if (!marketAPI.isLoaded()) {
            const marketData = await marketAPI.fetch();
            if (!marketData) {
                console.error('[Combat Stats] Market data not available');
                alert(t('combatStatsUi.marketDataUnavailableAlert'));
                return;
            }
        }

        // Get latest combat data (live = from a new_battle WS message this page session)
        let combatData = combatStatsDataCollector.getLatestData();
        const isLive = !!combatData;

        if (!combatData) {
            // Try to load from storage (may be from a previous combat session)
            combatData = await combatStatsDataCollector.loadLatestData();
        }

        if (!combatData || !combatData.players || combatData.players.length === 0) {
            alert(t('combatStatsUi.noCombatDataAlert'));
            return;
        }

        if (this.savedPosition === undefined) {
            this.savedPosition = await storage.get(POSITION_STORAGE_KEY, POSITION_STORE_NAME, null);
        }
        if (!this.hiddenPlayers) {
            const hidden = await storage.get(HIDDEN_PLAYERS_STORAGE_KEY, POSITION_STORE_NAME, []);
            this.hiddenPlayers = new Set(Array.isArray(hidden) ? hidden : []);
        }
        if (!this.collapsedDrops) {
            const collapsed = await storage.get(COLLAPSED_DROPS_STORAGE_KEY, POSITION_STORE_NAME, []);
            this.collapsedDrops = new Set(Array.isArray(collapsed) ? collapsed : []);
        }

        // Create and show popup
        this.createPopup(
            this.computePlayerStats(combatData, isLive),
            combatStatsDataCollector.isConnectionInterrupted()
        );
        this.popupSnapshot = combatData;
        this.popupIsLive = isLive;
        this.startLiveRefresh();
    }

    /**
     * Calculate per-player statistics for a combat snapshot.
     * @param {Object} combatData - Snapshot from the data collector
     * @param {boolean} isLive - Whether the snapshot came from a new_battle message this page session
     * @returns {Array} Player statistics
     */
    computePlayerStats(combatData, isLive) {
        // Calculate duration:
        // - Live data: recalculate from combatStartTime (real-time, always correct)
        // - Stored fallback: use snapshot durationSeconds (avoids inflated duration when
        //   stored combatStartTime is from a previous combat session)
        let durationSeconds = null;
        if (isLive && combatData.combatStartTime) {
            const combatStartTime = new Date(combatData.combatStartTime).getTime() / 1000;
            const currentTime = Date.now() / 1000;
            durationSeconds = currentTime - combatStartTime;
        } else if (combatData.durationSeconds) {
            durationSeconds = combatData.durationSeconds;
        }

        // Calculate statistics
        const runLuckSnapshot = combatStatsDataCollector.getRunLuckSnapshot();
        const expectedLootData = runLuckSnapshot
            ? buildRunLootData(
                  runLuckSnapshot,
                  dataManager.getInitClientData(),
                  dataManager.getActionDetails(runLuckSnapshot.zoneHrid)?.combatZoneInfo?.fightInfo
              )
            : null;
        return calculateAllPlayerStats(combatData, durationSeconds, expectedLootData);
    }

    /**
     * Recalculate and redraw the open popup every second, so it stays live while combat runs.
     */
    startLiveRefresh() {
        this.stopLiveRefresh();
        this.refreshTimer = setInterval(() => this.refreshPopup(), LIVE_REFRESH_MS);
    }

    stopLiveRefresh() {
        if (this.refreshTimer) {
            clearInterval(this.refreshTimer);
            this.refreshTimer = null;
        }
    }

    /**
     * Redraw the player cards in place with fresh numbers. Skipped while the user has a row
     * expanded or a chest tooltip open, so a redraw never collapses what they are reading.
     */
    refreshPopup() {
        if (!this.popup || !this.cardsContainer || document.hidden) return;
        if (this.chestTooltip) return;
        if (this.cardsContainer.querySelector('.toolasha-combat-stats-breakdown')) return;

        const combatData = combatStatsDataCollector.getLatestData();
        if (!combatData?.players?.length) return;

        try {
            // A snapshot opened from storage stays non-live until a new battle replaces it
            const isLive = this.popupIsLive || combatData !== this.popupSnapshot;
            this.renderCards(this.computePlayerStats(combatData, isLive));

            if (this.banner) {
                this.banner.style.display = combatStatsDataCollector.isConnectionInterrupted() ? '' : 'none';
            }
        } catch (error) {
            console.error('[Combat Stats] Live refresh failed:', error);
        }
    }

    /**
     * Draw a card for every player that is not hidden, and list the hidden ones so they can be
     * shown again. Keeps each drop list's scroll position across the redraw.
     * @param {Array} playerStats - Player statistics
     */
    renderCards(playerStats) {
        if (!this.cardsContainer) return;
        this.lastPlayerStats = playerStats;
        const hidden = this.hiddenPlayers || new Set();

        const dropScrolls = new Map();
        for (const el of this.cardsContainer.querySelectorAll('.toolasha-combat-stats-drops')) {
            dropScrolls.set(el.dataset.player, el.scrollTop);
        }

        this.cardsContainer.replaceChildren(
            ...playerStats
                .filter((stats) => !hidden.has(stats.name))
                .map((stats) => this.createPlayerCard(stats, config.COLOR_TEXT_PRIMARY))
        );

        for (const el of this.cardsContainer.querySelectorAll('.toolasha-combat-stats-drops')) {
            const scrollTop = dropScrolls.get(el.dataset.player);
            if (scrollTop) el.scrollTop = scrollTop;
        }

        this.renderHiddenBar(playerStats.filter((stats) => hidden.has(stats.name)).map((stats) => stats.name));
    }

    /**
     * @param {string[]} names - Hidden players in the current data
     */
    renderHiddenBar(names) {
        if (!this.hiddenBar) return;
        this.hiddenBar.replaceChildren();
        this.hiddenBar.style.display = names.length > 0 ? 'flex' : 'none';
        if (names.length === 0) return;

        const label = document.createElement('span');
        label.textContent = t('combatStatsUi.hiddenPlayersLabel');
        label.style.color = '#888';
        this.hiddenBar.appendChild(label);

        for (const name of names) {
            const chip = document.createElement('button');
            chip.textContent = `${name} 👁`;
            chip.title = t('combatStatsUi.showPlayerTooltip', { name });
            chip.style.cssText = `
                background: #2a2a2a;
                border: 1px solid #4a4a4a;
                color: ${config.COLOR_TEXT_PRIMARY};
                font-size: 12px;
                cursor: pointer;
                padding: 3px 8px;
                border-radius: 4px;
            `;
            chip.onclick = () => this.setPlayerHidden(name, false);
            this.hiddenBar.appendChild(chip);
        }
    }

    /**
     * Hide or show one player's card, remembered across sessions.
     * @param {string} name - Player name
     * @param {boolean} hidden - Whether to hide the card
     */
    setPlayerHidden(name, hidden) {
        if (!this.hiddenPlayers) this.hiddenPlayers = new Set();
        if (hidden) {
            this.hiddenPlayers.add(name);
        } else {
            this.hiddenPlayers.delete(name);
        }
        storage.set(HIDDEN_PLAYERS_STORAGE_KEY, [...this.hiddenPlayers], POSITION_STORE_NAME);
        this.renderCards(this.lastPlayerStats);
    }

    /**
     * Collapse or expand a player's Drops section and remember it across redraws and sessions.
     * @param {string} name - Player name
     * @param {boolean} collapsed - Whether the section is collapsed
     */
    setDropsCollapsed(name, collapsed) {
        if (!this.collapsedDrops) this.collapsedDrops = new Set();
        if (collapsed) {
            this.collapsedDrops.add(name);
        } else {
            this.collapsedDrops.delete(name);
        }
        storage.set(COLLAPSED_DROPS_STORAGE_KEY, [...this.collapsedDrops], POSITION_STORE_NAME);
    }

    /**
     * Remember the size after the user drags the popup's resize corner.
     * @param {HTMLElement} popup - Popup element
     */
    trackResize(popup) {
        let startWidth = 0;
        let startHeight = 0;

        const onMouseDown = () => {
            startWidth = popup.offsetWidth;
            startHeight = popup.offsetHeight;
            document.addEventListener('mouseup', onMouseUp);
        };

        const onMouseUp = () => {
            document.removeEventListener('mouseup', onMouseUp);
            const width = popup.offsetWidth;
            const height = popup.offsetHeight;
            // The browser's resize corner writes the new size into the inline style
            if (!popup.style.width || (width === startWidth && height === startHeight)) return;
            const rect = popup.getBoundingClientRect();
            this.savedPosition = { left: rect.left, top: rect.top, width, height };
            storage.set(POSITION_STORAGE_KEY, this.savedPosition, POSITION_STORE_NAME);
        };

        popup.addEventListener('mousedown', onMouseDown);
        this.resizeCleanup = () => {
            popup.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    /**
     * Keep a popup position inside the viewport so its title bar can always be grabbed again.
     * @param {HTMLElement} popup - Popup element
     * @param {number} left - Desired left
     * @param {number} top - Desired top
     * @returns {{left: number, top: number}} Clamped position
     */
    clampPosition(popup, left, top) {
        const rect = popup.getBoundingClientRect();
        const minVisible = 60;
        const clampedLeft = Math.min(Math.max(left, minVisible - rect.width), window.innerWidth - minVisible);
        const clampedTop = Math.min(Math.max(top, 0), window.innerHeight - 40);
        return { left: clampedLeft, top: clampedTop };
    }

    /**
     * Set the popup's top and let it shrink when it nears the bottom edge, as it already does on the right.
     * @param {HTMLElement} popup - Popup element
     * @param {number} top - Top in pixels
     */
    setPopupTop(popup, top) {
        popup.style.top = `${top}px`;
        popup.style.maxHeight = `min(90vh, ${Math.max(window.innerHeight - top, 0)}px)`;
    }

    /**
     * Place the popup at its saved position, or centered if it has never been moved.
     * @param {HTMLElement} popup - Popup element (already in the DOM)
     */
    applyInitialPosition(popup) {
        if (this.savedPosition?.width && this.savedPosition?.height) {
            popup.style.width = `${this.savedPosition.width}px`;
            popup.style.height = `${this.savedPosition.height}px`;
        }
        const rect = popup.getBoundingClientRect();
        const left = this.savedPosition ? this.savedPosition.left : (window.innerWidth - rect.width) / 2;
        const top = this.savedPosition ? this.savedPosition.top : (window.innerHeight - rect.height) / 2;
        const clamped = this.clampPosition(popup, left, top);
        popup.style.left = `${clamped.left}px`;
        this.setPopupTop(popup, clamped.top);
    }

    /**
     * Make the popup draggable by its header and remember where it was left.
     * @param {HTMLElement} popup - Popup element
     * @param {HTMLElement} handle - Drag handle (header)
     */
    makeDraggable(popup, handle) {
        let dragOffsetX = 0;
        let dragOffsetY = 0;

        const onMouseMove = (e) => {
            const clamped = this.clampPosition(popup, e.clientX - dragOffsetX, e.clientY - dragOffsetY);
            popup.style.left = `${clamped.left}px`;
            this.setPopupTop(popup, clamped.top);
        };

        const onMouseUp = () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            handle.style.cursor = 'grab';
            const rect = popup.getBoundingClientRect();
            this.savedPosition = { ...this.savedPosition, left: rect.left, top: rect.top };
            storage.set(POSITION_STORAGE_KEY, this.savedPosition, POSITION_STORE_NAME);
        };

        const onMouseDown = (e) => {
            if (e.button !== 0 || e.target.closest('button')) return;
            const rect = popup.getBoundingClientRect();
            dragOffsetX = e.clientX - rect.left;
            dragOffsetY = e.clientY - rect.top;
            handle.style.cursor = 'grabbing';
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            e.preventDefault();
        };

        handle.style.cursor = 'grab';
        handle.title = t('dragToMoveTooltip');
        handle.addEventListener('mousedown', onMouseDown);

        this.dragCleanup = () => {
            handle.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    /**
     * Create and display the statistics popup
     * @param {Array} playerStats - Array of player statistics
     * @param {boolean} [connectionInterrupted=false] - Whether a WS disconnect/reconnect happened
     *   during this session, meaning some events may have been missed
     */
    createPopup(playerStats, connectionInterrupted = false) {
        // Remove existing popup if any
        if (this.popup) {
            this.closePopup();
        }

        // Get text color from config
        const textColor = config.COLOR_TEXT_PRIMARY;

        // Create popup container - a floating, draggable window (no backdrop, so the game stays usable)
        const popup = document.createElement('div');
        popup.className = 'toolasha-combat-stats-popup';
        popup.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            z-index: ${config.Z_FLOATING_PANEL};
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 90vw;
            max-height: 90vh;
            min-width: 220px;
            min-height: 120px;
            box-sizing: border-box;
            overflow: auto;
            resize: both;
            color: ${textColor};
        `;

        // Create header
        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;

        const title = document.createElement('h2');
        title.textContent = t('combatStatsUi.popupTitle');
        title.style.cssText = `
            margin: 0;
            color: ${textColor};
            font-size: 24px;
        `;

        // Button container for reset and close
        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 15px;
        `;

        const resetButton = document.createElement('button');
        resetButton.textContent = t('combatStatsUi.resetConsumableTrackingButton');
        resetButton.style.cssText = `
            background: #4a4a4a;
            border: 1px solid #5a5a5a;
            color: ${textColor};
            font-size: 12px;
            cursor: pointer;
            padding: 6px 12px;
            border-radius: 4px;
        `;
        resetButton.onmouseover = () => {
            resetButton.style.background = '#5a5a5a';
        };
        resetButton.onmouseout = () => {
            resetButton.style.background = '#4a4a4a';
        };
        resetButton.onclick = async () => {
            if (confirm(t('combatStatsUi.resetConsumableTrackingConfirm'))) {
                await combatStatsDataCollector.resetConsumableTracking();

                // Clear stale consumable data from the in-memory snapshot so the
                // reopened popup reflects the reset immediately (before the next
                // new_battle WS message recalculates everything).
                const cached = combatStatsDataCollector.getLatestData();
                if (cached?.players) {
                    for (const player of cached.players) {
                        if (player.consumables) {
                            for (const c of player.consumables) {
                                c.actualConsumed = 0;
                                c.consumed = 0;
                                c.consumedPerDay = 0;
                                c.consumptionRate = 0;
                                c.elapsedSeconds = 0;
                            }
                        }
                    }
                }

                // Rebuild popup in-place with fresh data
                await this.showPopup();
            }
        };

        const closeButton = document.createElement('button');
        closeButton.textContent = '×';
        closeButton.style.cssText = `
            background: none;
            border: none;
            color: ${textColor};
            font-size: 32px;
            cursor: pointer;
            padding: 0;
            line-height: 1;
        `;
        closeButton.onclick = () => this.closePopup();

        buttonContainer.appendChild(resetButton);
        buttonContainer.appendChild(closeButton);

        header.appendChild(title);
        header.appendChild(buttonContainer);

        // Create player cards container
        const cardsContainer = document.createElement('div');
        cardsContainer.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 20px;
            justify-content: safe center;
        `;

        const hiddenBar = document.createElement('div');
        hiddenBar.style.cssText = `
            display: none;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            margin-bottom: 12px;
            font-size: 12px;
        `;

        // Assemble popup
        popup.appendChild(header);
        const banner = document.createElement('div');
        banner.textContent = t('combatStatsUi.connectionInterruptedBanner');
        banner.style.cssText = `
            background: #4a3a1a;
            border: 1px solid #8a6a2a;
            border-radius: 4px;
            padding: 8px 12px;
            margin-bottom: 16px;
            font-size: 13px;
            color: #ffcc66;
        `;
        if (!connectionInterrupted) {
            banner.style.display = 'none';
        }
        popup.appendChild(banner);
        popup.appendChild(hiddenBar);
        popup.appendChild(cardsContainer);

        // Add to page
        this.cardsContainer = cardsContainer;
        this.hiddenBar = hiddenBar;
        this.renderCards(playerStats);

        document.body.appendChild(popup);
        this.applyInitialPosition(popup);
        this.makeDraggable(popup, header);
        this.trackResize(popup);
        registerFloatingPanel(popup);
        bringPanelToFront(popup);
        popup.addEventListener('mousedown', () => bringPanelToFront(popup));

        this.popup = popup;
        this.banner = banner;
    }

    /**
     * Get the current items sprite URL from the DOM
     * Extracts the sprite URL with webpack hash from an existing item icon
     * @returns {string|null} Items sprite URL or null if not found
     */
    getItemsSpriteUrl() {
        // Find any existing item icon in the DOM
        const itemIcon = document.querySelector('use[href*="items_sprite"]');
        if (!itemIcon) {
            return null;
        }

        const href = itemIcon.getAttribute('href');
        // Extract just the sprite URL without the #symbol part
        // e.g., "/static/media/items_sprite.53ef17dc.svg#coin" → "/static/media/items_sprite.53ef17dc.svg"
        return href ? href.split('#')[0] : null;
    }

    /**
     * Clone a symbol from the document into a defs element
     * @param {string} symbolId - Symbol ID to clone
     * @param {SVGDefsElement} defsElement - Defs element to append to
     * @returns {boolean} True if successful
     */
    cloneSymbolToDefs(symbolId, defsElement) {
        // Check if already cloned
        if (defsElement.querySelector(`symbol[id="${symbolId}"]`)) {
            return true;
        }

        // Find symbol in document
        const symbol = document.querySelector(`symbol[id="${symbolId}"]`);
        if (!symbol) {
            return false;
        }

        // Clone and append
        const clonedSymbol = symbol.cloneNode(true);
        defsElement.appendChild(clonedSymbol);
        return true;
    }

    /**
     * Create a player statistics card
     * @param {Object} stats - Player statistics
     * @param {string} textColor - Text color
     * @returns {HTMLElement} Card element
     */
    createPlayerCard(stats, textColor) {
        const card = document.createElement('div');
        card.style.cssText = `
            background: #2a2a2a;
            border: 2px solid #4a4a4a;
            border-radius: 8px;
            padding: 15px;
            min-width: 300px;
            max-width: 400px;
            cursor: pointer;
        `;

        // Add Ctrl+Click handler to share to chat
        card.onclick = (e) => {
            if (e.ctrlKey || e.metaKey) {
                this.shareStatsToChat(stats);
                e.stopPropagation();
            }
        };

        // Player name
        const nameHeader = document.createElement('div');
        nameHeader.textContent = stats.name;
        nameHeader.style.cssText = `
            position: relative;
            font-size: 20px;
            font-weight: bold;
            margin-bottom: 15px;
            text-align: center;
            color: ${textColor};
            border-bottom: 1px solid #4a4a4a;
            padding-bottom: 8px;
        `;

        const hideButton = document.createElement('button');
        hideButton.textContent = '🙈';
        hideButton.title = t('combatStatsUi.hidePlayerTooltip');
        hideButton.style.cssText = `
            position: absolute;
            right: 0;
            top: 0;
            background: none;
            border: none;
            font-size: 14px;
            cursor: pointer;
            padding: 2px;
            opacity: 0.6;
        `;
        hideButton.onclick = (e) => {
            e.stopPropagation();
            this.setPlayerHidden(stats.name, true);
        };
        nameHeader.appendChild(hideButton);

        // Statistics rows
        // Use K/M/B formatting if enabled, otherwise use separators
        const useKMB = isAbbreviationEnabled();
        const formatNum = (num) => (useKMB ? coinFormatter(Math.round(num)) : formatWithSeparator(Math.round(num)));
        const formatNumDecimals = (num) =>
            useKMB
                ? coinFormatter(Math.round(num))
                : new Intl.NumberFormat(getNumberLocale(), {
                      minimumFractionDigits: 3,
                      maximumFractionDigits: 3,
                  }).format(num);

        const priceKey = resolveDisplayPriceKey();

        const statsRows = [
            {
                label: t('combatStatsUi.durationLabel'),
                value: stats.durationFormatted || t('combatStatsUi.durationFallback'),
            },
            {
                label: t('combatStatsUi.encountersPerHourLabel'),
                value: formatFixed(stats.encountersPerHour || 0, 2),
            },
            {
                label: t('combatStatsUi.incomeLabel'),
                value: formatNum(stats.income[priceKey]),
                isOutlier: stats.income.isOutlier,
                ...(stats.isDungeonRun && stats.incomeBreakdown?.length > 0
                    ? { expandable: true, incomeBreakdown: stats.incomeBreakdown }
                    : {}),
            },
            {
                label: t('combatStatsUi.dailyIncomeLabel'),
                value: t('combatStatsUi.perDaySuffix', { value: formatNum(stats.dailyIncome[priceKey]) }),
                isOutlier: stats.income.isOutlier,
            },
            {
                label: t('combatStatsUi.consumableCostsLabel'),
                value: formatNumDecimals(stats.consumableCosts),
                color: '#ff6b6b',
                expandable: true,
                breakdown: stats.consumableBreakdown,
                isOutlier: stats.consumableBreakdown.some((item) => item.isOutlier),
            },
            {
                label: t('combatStatsUi.dailyConsumableCostsLabel'),
                value: t('combatStatsUi.perDaySuffix', { value: formatNumDecimals(stats.dailyConsumableCosts) }),
                color: '#ff6b6b',
                expandable: true,
                breakdown: stats.consumableBreakdown,
                isDaily: true,
                isOutlier: stats.consumableBreakdown.some((item) => item.isOutlier),
            },
            {
                label: t('combatStatsUi.lowestRunwayLabel'),
                value: stats.firstToRunOut
                    ? `${getItemName(stats.firstToRunOut.itemHrid, stats.firstToRunOut.itemName)} · ${formatRunway(stats.firstToRunOut.timeToZeroSeconds)}`
                    : t('combatStatsUi.runwayNoUsage'),
                color: stats.firstToRunOut ? getRunwayColor(stats.firstToRunOut.timeToZeroSeconds) : undefined,
                title: stats.firstToRunOut ? formatRunwayExact(stats.firstToRunOut.timeToZeroSeconds) : undefined,
            },
            ...(stats.keyBreakdown && stats.keyBreakdown.length > 0
                ? [
                      {
                          label: t('combatStatsUi.keyCostsLabel'),
                          value: formatNum(stats.keyCosts[priceKey]),
                          color: '#ff6b6b',
                          expandable: true,
                          breakdown: stats.keyBreakdown,
                          hideTrackingNote: true,
                          showKeyPricingNote: true,
                          isOutlier: stats.keyBreakdown.some((item) => item.isOutlier),
                      },
                      {
                          label: t('combatStatsUi.dailyKeyCostsLabel'),
                          value: t('combatStatsUi.perDaySuffix', { value: formatNum(stats.dailyKeyCosts) }),
                          color: '#ff6b6b',
                          expandable: true,
                          breakdown: stats.keyBreakdown,
                          isDaily: true,
                          hideTrackingNote: true,
                          showKeyPricingNote: true,
                          isOutlier: stats.keyBreakdown.some((item) => item.isOutlier),
                      },
                  ]
                : []),
            ...(stats.dailyMarketTax[priceKey] > 0
                ? [
                      {
                          label: t('combatStatsUi.dailyMarketTaxLabel'),
                          value: t('combatStatsUi.perDaySuffix', { value: formatNum(stats.dailyMarketTax[priceKey]) }),
                          color: '#ff6b6b',
                      },
                  ]
                : []),
            {
                label: t('combatStatsUi.dailyProfitLabel'),
                value: t('combatStatsUi.perDaySuffix', { value: formatNum(stats.dailyProfit[priceKey]) }),
                color: stats.dailyProfit[priceKey] >= 0 ? '#51cf66' : '#ff6b6b',
                isOutlier:
                    stats.income.isOutlier ||
                    stats.consumableBreakdown.some((item) => item.isOutlier) ||
                    (stats.keyBreakdown || []).some((item) => item.isOutlier),
            },
            ...(stats.actualVsExpected && config.getSettingValue('combatStats_showLootLuck', true)
                ? (() => {
                      const sampleHeading = t('combatStatsUi.lootLuckSampleHeading', {
                          count: formatNum(stats.actualVsExpected.sampleSize),
                          elapsed: formatRunway(stats.actualVsExpected.elapsedSeconds),
                      });
                      return [
                          {
                              label: t('combatStatsUi.actualRateLabel'),
                              value: t('combatStatsUi.perDaySuffix', {
                                  value: formatNum(stats.actualVsExpected.actualRevenuePerDay),
                              }),
                              group: 'actualVsExpected',
                              groupLabel: sampleHeading,
                          },
                          {
                              label: t('combatStatsUi.expectedRateLabel'),
                              value: t('combatStatsUi.perDaySuffix', {
                                  value: formatNum(stats.actualVsExpected.expectedRevenuePerDay),
                              }),
                              group: 'actualVsExpected',
                          },
                          {
                              label: t('combatStatsUi.lootLuckLabel'),
                              value: `${formatNum(stats.actualVsExpected.rngDeltaValue)} (${stats.actualVsExpected.rngDeltaPercent >= 0 ? '+' : ''}${formatFixed(stats.actualVsExpected.rngDeltaPercent, 1)}%)${stats.actualVsExpected.isPartial ? ' *' : ''}`,
                              color: stats.actualVsExpected.rngDeltaValue >= 0 ? '#51cf66' : '#ff6b6b',
                              expandable: true,
                              itemDeltas: stats.actualVsExpected.itemDeltas,
                              unvaluedItemHrids: stats.actualVsExpected.unvaluedItemHrids,
                              group: 'actualVsExpected',
                          },
                          ...(stats.actualVsExpected.luckRating
                              ? [
                                    {
                                        label: t('combatStatsUi.lootLuckRatingLabel'),
                                        value: t('combatStatsUi.lootLuckRatingValue', {
                                            z: `${stats.actualVsExpected.luckZScore >= 0 ? '+' : ''}${formatFixed(stats.actualVsExpected.luckZScore, 1)}`,
                                            rating: t(
                                                `combatStatsUi.lootLuckRating_${stats.actualVsExpected.luckRating}`
                                            ),
                                        }),
                                        color: LUCK_RATING_COLORS[stats.actualVsExpected.luckRating],
                                        help: t('combatStatsUi.lootLuckRatingHelp'),
                                        group: 'actualVsExpected',
                                    },
                                ]
                              : []),
                          ...(stats.actualVsExpected.modifiers
                              ? [
                                    {
                                        label: t('combatStatsUi.lootLuckModifiersLabel'),
                                        value: formatLuckModifiers(stats.actualVsExpected.modifiers),
                                        group: 'actualVsExpected',
                                    },
                                ]
                              : []),
                          {
                              label: t('combatStatsUi.expectedProfitPerDayLabel'),
                              value: t('combatStatsUi.perDaySuffix', {
                                  value: formatNum(stats.actualVsExpected.expectedProfitPerDay),
                              }),
                              color: stats.actualVsExpected.expectedProfitPerDay >= 0 ? '#51cf66' : '#ff6b6b',
                              group: 'actualVsExpected',
                          },
                      ];
                  })()
                : []),
            { label: t('combatStatsUi.totalExpLabel'), value: formatNum(stats.totalExp) },
            {
                label: t('combatStatsUi.expPerHourLabel'),
                value: t('combatStatsUi.perHourSuffix', { value: formatNum(stats.expPerHour) }),
                ...(stats.expBreakdown?.length > 0 ? { expandable: true, expBreakdown: stats.expBreakdown } : {}),
            },
            { label: t('combatStatsUi.deathCountLabel'), value: `${stats.deathCount}` },
            {
                label: t('combatStatsUi.deathsPerHrLabel'),
                value: t('combatStatsUi.perHourSuffix', { value: formatFixed(stats.deathsPerHour, 2) }),
            },
        ];

        const statsContainer = document.createElement('div');
        statsContainer.style.cssText = 'margin-bottom: 15px;';

        let currentGroupKey = null;
        let groupWrapper = null;

        for (const row of statsRows) {
            if (row.group !== currentGroupKey) {
                currentGroupKey = row.group;
                if (row.group) {
                    groupWrapper = document.createElement('div');
                    groupWrapper.style.cssText = `
                        margin: 8px 0;
                        padding: 8px 10px;
                        border: 1px solid #4a4a4a;
                        border-radius: 6px;
                        background: rgba(255, 255, 255, 0.03);
                    `;
                    const groupHeading = document.createElement('div');
                    groupHeading.textContent = row.groupLabel || t('combatStatsUi.recentSampleLabel');
                    groupHeading.style.cssText = `
                        font-size: 11px;
                        color: #888;
                        margin-bottom: 6px;
                        font-style: italic;
                    `;
                    groupWrapper.appendChild(groupHeading);
                    statsContainer.appendChild(groupWrapper);
                } else {
                    groupWrapper = null;
                }
            }
            const targetContainer = groupWrapper || statsContainer;

            const rowDiv = document.createElement('div');
            rowDiv.style.cssText = `
                display: flex;
                justify-content: space-between;
                gap: 8px;
                margin-bottom: 5px;
                font-size: 14px;
            `;

            const label = document.createElement('span');
            label.textContent = row.label;
            label.style.color = textColor;
            if (row.help) {
                label.appendChild(createHelpHint(row.help));
            }

            const value = document.createElement('span');
            value.textContent = row.value + (row.isOutlier ? ' ⚠' : '');
            value.style.color = row.color || textColor;
            if (row.isOutlier) {
                value.title = row.title
                    ? `${row.title} ${t('marketData.outlierPriceWarningTooltip')}`
                    : t('marketData.outlierPriceWarningTooltip');
            } else if (row.title) {
                value.title = row.title;
            }

            // Add expandable indicator if applicable
            if (row.expandable) {
                rowDiv.style.cursor = 'pointer';
                rowDiv.style.userSelect = 'none';
                label.textContent = '▶ ' + row.label;

                let isExpanded = false;
                let breakdownDiv = null;

                rowDiv.onclick = () => {
                    isExpanded = !isExpanded;
                    label.textContent = (isExpanded ? '▼ ' : '▶ ') + row.label;

                    if (isExpanded) {
                        // Create breakdown
                        breakdownDiv = document.createElement('div');
                        breakdownDiv.className = 'toolasha-combat-stats-breakdown';
                        // Like the Drops list, an open breakdown fills its card and never widens it
                        breakdownDiv.style.cssText = `
                            box-sizing: border-box;
                            width: 0;
                            min-width: calc(100% - 20px);
                            margin-left: 20px;
                            margin-top: 5px;
                            margin-bottom: 10px;
                            padding: 10px;
                            background: #1a1a1a;
                            border-left: 2px solid #4a4a4a;
                            font-size: 13px;
                        `;

                        if (row.itemDeltas) {
                            const header = document.createElement('div');
                            header.style.cssText = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr 1fr;
                                gap: 10px;
                                font-weight: bold;
                                margin-bottom: 5px;
                                padding-bottom: 5px;
                                border-bottom: 1px solid #4a4a4a;
                                color: ${textColor};
                            `;
                            header.innerHTML = `
                                <span>${t('settings.itemLabel')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.actualPerDayColumn')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.expectedPerDayColumn')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.valueDeltaColumn')}</span>
                            `;
                            breakdownDiv.appendChild(header);

                            if (row.itemDeltas.length === 0) {
                                const emptyNote = document.createElement('div');
                                emptyNote.style.color = '#888';
                                emptyNote.textContent = t('combatStatsUi.noValuedItemsYetMessage');
                                breakdownDiv.appendChild(emptyNote);
                            }

                            for (const item of row.itemDeltas) {
                                const itemRow = document.createElement('div');
                                itemRow.style.cssText = `
                                    display: grid;
                                    grid-template-columns: 2fr 1fr 1fr 1fr;
                                    gap: 10px;
                                    margin-bottom: 3px;
                                    color: ${textColor};
                                `;
                                const deltaColor = item.valueDelta >= 0 ? '#51cf66' : '#ff6b6b';
                                itemRow.innerHTML = `
                                    <span>${getItemName(item.itemHrid, item.itemName)}</span>
                                    <span style="text-align: right;">${formatQuantity(item.actualCount, formatNum)}</span>
                                    <span style="text-align: right;">${formatQuantity(item.expectedCount, formatNum)}</span>
                                    <span style="text-align: right; color: ${deltaColor};">${formatNum(item.valueDelta)}</span>
                                `;
                                breakdownDiv.appendChild(itemRow);
                            }

                            if (row.unvaluedItemHrids && row.unvaluedItemHrids.length > 0) {
                                const partialNote = document.createElement('div');
                                partialNote.style.cssText = `
                                    margin-top: 8px;
                                    padding-top: 8px;
                                    border-top: 1px solid #3a3a3a;
                                    font-size: 11px;
                                    color: #f0a830;
                                `;
                                partialNote.textContent = t('combatStatsUi.partialCouldNotValueNote', {
                                    count: row.unvaluedItemHrids.length,
                                });
                                breakdownDiv.appendChild(partialNote);
                            }
                        } else if (row.expBreakdown) {
                            const gridStyle = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr;
                                gap: 10px;
                                color: ${textColor};
                            `;
                            const expHeader = document.createElement('div');
                            expHeader.style.cssText = `${gridStyle}
                                font-weight: bold;
                                margin-bottom: 5px;
                                padding-bottom: 5px;
                                border-bottom: 1px solid #4a4a4a;
                            `;
                            expHeader.innerHTML = `
                                <span>${t('combatStatsUi.skillColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.expColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.expPerHourColumnHeader')}</span>
                            `;
                            breakdownDiv.appendChild(expHeader);

                            for (const skill of row.expBreakdown) {
                                const fallbackName = skill.skillHrid.split('/').pop().replace(/_/g, ' ');
                                const skillName = getSkillName(
                                    skill.skillHrid,
                                    dataManager.getInitClientData()?.skillDetailMap?.[skill.skillHrid]?.name ||
                                        fallbackName
                                );
                                const skillRow = document.createElement('div');
                                skillRow.style.cssText = `${gridStyle} margin-bottom: 3px;`;
                                const nameSpan = document.createElement('span');
                                nameSpan.textContent = skillName;
                                const expSpan = document.createElement('span');
                                expSpan.style.textAlign = 'right';
                                expSpan.textContent = formatNum(skill.exp);
                                const rateSpan = document.createElement('span');
                                rateSpan.style.textAlign = 'right';
                                rateSpan.textContent = formatNum(skill.expPerHour);
                                skillRow.append(nameSpan, expSpan, rateSpan);
                                breakdownDiv.appendChild(skillRow);
                            }
                        } else if (row.incomeBreakdown) {
                            // Pricing mode label
                            const pricingMode = config.getSettingValue('profitCalc_pricingMode') || 'hybrid';
                            const pricingNote = document.createElement('div');
                            pricingNote.style.cssText = `
                                margin-bottom: 8px;
                                font-size: 12px;
                                color: #aaa;
                            `;
                            pricingNote.textContent = t('combatStatsUi.pricingNoteLabel', {
                                label: config.getPricingModeLabel(pricingMode),
                            });
                            breakdownDiv.appendChild(pricingNote);

                            // Column header
                            const incomeHeader = document.createElement('div');
                            incomeHeader.style.cssText = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr 1fr;
                                gap: 10px;
                                font-weight: bold;
                                margin-bottom: 5px;
                                padding-bottom: 5px;
                                border-bottom: 1px solid #4a4a4a;
                                color: ${textColor};
                            `;
                            incomeHeader.innerHTML = `
                                <span>${t('combatStatsUi.chestColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.receivedColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.evEachColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.totalEvColumnHeader')}</span>
                            `;
                            breakdownDiv.appendChild(incomeHeader);

                            // One row per chest type
                            for (const chest of row.incomeBreakdown) {
                                const chestRow = document.createElement('div');
                                chestRow.style.cssText = `
                                    display: grid;
                                    grid-template-columns: 2fr 1fr 1fr 1fr;
                                    gap: 10px;
                                    margin-bottom: 3px;
                                    color: ${textColor};
                                    cursor: pointer;
                                    user-select: none;
                                `;
                                let chestExpanded = false;
                                let chestBreakdownDiv = null;

                                const nameCell = document.createElement('span');
                                nameCell.textContent = `▶ ${getItemName(chest.itemHrid, chest.itemName)}`;
                                const countCell = document.createElement('span');
                                countCell.style.textAlign = 'right';
                                countCell.textContent = formatNum(chest.count);
                                const evCell = document.createElement('span');
                                evCell.style.textAlign = 'right';
                                evCell.textContent = formatNum(chest.evPerChest);
                                const totalCell = document.createElement('span');
                                totalCell.style.textAlign = 'right';
                                totalCell.textContent = formatNum(chest.totalValue);

                                chestRow.appendChild(nameCell);
                                chestRow.appendChild(countCell);
                                chestRow.appendChild(evCell);
                                chestRow.appendChild(totalCell);

                                chestRow.onclick = (e) => {
                                    e.stopPropagation();
                                    chestExpanded = !chestExpanded;
                                    nameCell.textContent = `${chestExpanded ? '▼' : '▶'} ${getItemName(chest.itemHrid, chest.itemName)}`;
                                    if (chestExpanded) {
                                        chestBreakdownDiv = document.createElement('div');
                                        chestBreakdownDiv.style.cssText = `
                                            margin-left: 20px;
                                            margin-top: 4px;
                                            margin-bottom: 8px;
                                            padding: 8px;
                                            background: #111;
                                            border-left: 2px solid #4a4a4a;
                                            font-size: 12px;
                                            color: ${textColor};
                                        `;
                                        const subHeader = document.createElement('div');
                                        subHeader.style.cssText = `
                                            display: grid;
                                            grid-template-columns: 2fr 1fr 1fr 1fr 1fr;
                                            gap: 8px;
                                            font-weight: bold;
                                            margin-bottom: 4px;
                                            padding-bottom: 4px;
                                            border-bottom: 1px solid #3a3a3a;
                                        `;
                                        subHeader.innerHTML = `
                                            <span>${t('settings.itemLabel')}</span>
                                            <span style="text-align: right;">${t('guildCreditValue.columnRate')}</span>
                                            <span style="text-align: right;">${t('combatStatsUi.avgQtyColumnHeader')}</span>
                                            <span style="text-align: right;">@</span>
                                            <span style="text-align: right;">${t('combatStatsUi.evColumnHeader')}</span>
                                        `;
                                        chestBreakdownDiv.appendChild(subHeader);
                                        for (const drop of chest.drops) {
                                            const dropRow = document.createElement('div');
                                            dropRow.style.cssText = `
                                                display: grid;
                                                grid-template-columns: 2fr 1fr 1fr 1fr 1fr;
                                                gap: 8px;
                                                margin-bottom: 2px;
                                            `;
                                            dropRow.innerHTML = `
                                                <span>${getItemName(drop.itemHrid, drop.itemName)}</span>
                                                <span style="text-align: right;">${formatPercentage(drop.dropRate, 1)}</span>
                                                <span style="text-align: right;">${formatFixed(drop.avgCount, 2)}</span>
                                                <span style="text-align: right;">${drop.hasPriceData ? formatNum(drop.priceEach) : '—'}</span>
                                                <span style="text-align: right;">${drop.hasPriceData ? formatNum(drop.expectedValue) : '—'}</span>
                                            `;
                                            chestBreakdownDiv.appendChild(dropRow);
                                        }
                                        const evTotalRow = document.createElement('div');
                                        evTotalRow.style.cssText = `
                                            margin-top: 4px;
                                            padding-top: 4px;
                                            border-top: 1px solid #3a3a3a;
                                            font-weight: bold;
                                            display: grid;
                                            grid-template-columns: 2fr 1fr 1fr 1fr 1fr;
                                            gap: 8px;
                                        `;
                                        evTotalRow.innerHTML = `
                                            <span>${t('guildCreditValue.totalRowLabel')}</span>
                                            <span></span>
                                            <span></span>
                                            <span></span>
                                            <span style="text-align: right;">${formatNum(chest.evPerChest)}</span>
                                        `;
                                        chestBreakdownDiv.appendChild(evTotalRow);
                                        chestRow.after(chestBreakdownDiv);
                                    } else if (chestBreakdownDiv) {
                                        chestBreakdownDiv.remove();
                                        chestBreakdownDiv = null;
                                    }
                                };

                                breakdownDiv.appendChild(chestRow);
                            }

                            // Grand total
                            const incomeTotalRow = document.createElement('div');
                            incomeTotalRow.style.cssText = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr 1fr;
                                gap: 10px;
                                margin-top: 5px;
                                padding-top: 5px;
                                border-top: 1px solid #4a4a4a;
                                font-weight: bold;
                                color: ${textColor};
                            `;
                            incomeTotalRow.innerHTML = `
                                <span>${t('guildCreditValue.totalRowLabel')}</span>
                                <span></span>
                                <span></span>
                                <span style="text-align: right;">${row.value}</span>
                            `;
                            breakdownDiv.appendChild(incomeTotalRow);
                        } else if (row.breakdown && row.breakdown.length > 0) {
                            // Add key pricing note if applicable
                            if (row.showKeyPricingNote) {
                                const keyPricing = getKeyPricingModeSetting();
                                const keyPricingNote = document.createElement('div');
                                keyPricingNote.style.cssText = `
                                    font-size: 11px;
                                    color: #aaa;
                                    margin-bottom: 6px;
                                `;
                                const keyPricingLabel =
                                    keyPricing === 'bid'
                                        ? t('combatStatsUi.keyPricingLabelBid')
                                        : keyPricing === KEY_PRICING_MODE_CHEAPEST
                                          ? t('combatStatsUi.keyPricingLabelCheapest')
                                          : t('combatStatsUi.keyPricingLabelAsk');
                                keyPricingNote.textContent = t('combatStatsUi.pricingNoteLabel', {
                                    label: keyPricingLabel,
                                });
                                breakdownDiv.appendChild(keyPricingNote);
                            }

                            // Add header
                            const header = document.createElement('div');
                            header.style.cssText = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr 1fr;
                                gap: 10px;
                                font-weight: bold;
                                margin-bottom: 5px;
                                padding-bottom: 5px;
                                border-bottom: 1px solid #4a4a4a;
                                color: ${textColor};
                            `;
                            header.innerHTML = `
                                <span>${t('settings.itemLabel')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.consumedColumnHeader')}</span>
                                <span style="text-align: right;">${t('combatStatsUi.priceColumnHeader')}</span>
                                <span style="text-align: right;">${t('labSim.colCost')}</span>
                            `;
                            breakdownDiv.appendChild(header);

                            // Add each item
                            for (const item of row.breakdown) {
                                const itemRow = document.createElement('div');
                                itemRow.style.cssText = `
                                    display: grid;
                                    grid-template-columns: 2fr 1fr 1fr 1fr;
                                    gap: 10px;
                                    margin-bottom: 3px;
                                    color: ${textColor};
                                `;

                                // For daily: use MCS-style consumedPerDay directly
                                // For total: show actual quantities and costs for this session
                                const displayQty = row.isDaily ? item.consumedPerDay : item.count;

                                const displayPrice = item.pricePerItem; // Price stays the same

                                const displayCost = row.isDaily
                                    ? item.consumedPerDay * item.pricePerItem
                                    : item.totalCost;

                                itemRow.innerHTML = `
                                    <span>${getItemName(item.itemHrid, item.itemName)}</span>
                                    <span style="text-align: right;">${formatQuantity(displayQty, formatNum)}</span>
                                    <span style="text-align: right;">${formatNum(displayPrice)}${buildOutlierPriceWarningIcon(item.isOutlier)}</span>
                                    <span style="text-align: right; color: #ff6b6b;">${formatNum(displayCost)}</span>
                                `;
                                breakdownDiv.appendChild(itemRow);

                                // Cheapest key pricing (row.showKeyPricingNote): when crafting the
                                // key beats buying it, show the same materials/craft-steps
                                // breakdown Best Crafting Plan itself renders in the action panel.
                                if (row.showKeyPricingNote && item.craftPlan) {
                                    const craftBreakdown = renderCraftingPlanBreakdown(item.craftPlan);
                                    craftBreakdown.style.cssText = `
                                        margin: 2px 0 6px 16px;
                                        padding: 6px 8px;
                                        border-left: 2px solid #4a4a4a;
                                        font-size: 12px;
                                        color: ${textColor};
                                    `;
                                    breakdownDiv.appendChild(craftBreakdown);
                                }

                                if (!row.isDaily && item.timeToZeroSeconds !== undefined) {
                                    const remainingRow = document.createElement('div');
                                    remainingRow.style.cssText = `
                                        font-size: 11px;
                                        color: ${getRunwayColor(item.timeToZeroSeconds)};
                                        margin-top: -2px;
                                        margin-bottom: 3px;
                                    `;
                                    remainingRow.textContent = t('combatStatsUi.remainingLabel', {
                                        runway: formatRunway(item.timeToZeroSeconds),
                                    });
                                    remainingRow.title = formatRunwayExact(item.timeToZeroSeconds);
                                    breakdownDiv.appendChild(remainingRow);
                                }
                            }

                            // Add total row
                            const totalRow = document.createElement('div');
                            totalRow.style.cssText = `
                                display: grid;
                                grid-template-columns: 2fr 1fr 1fr 1fr;
                                gap: 10px;
                                margin-top: 5px;
                                padding-top: 5px;
                                border-top: 1px solid #4a4a4a;
                                font-weight: bold;
                                color: ${textColor};
                            `;
                            totalRow.innerHTML = `
                                <span>${t('guildCreditValue.totalRowLabel')}</span>
                                <span></span>
                                <span></span>
                                <span style="text-align: right; color: #ff6b6b;">${row.value}</span>
                            `;
                            breakdownDiv.appendChild(totalRow);

                            // Add tracking info note (consumables only)
                            if (row.breakdown.length > 0 && !row.hideTrackingNote) {
                                const trackingNote = document.createElement('div');
                                trackingNote.style.cssText = `
                                    margin-top: 8px;
                                    padding-top: 8px;
                                    border-top: 1px solid #3a3a3a;
                                    font-size: 11px;
                                    color: #888;
                                    font-style: italic;
                                `;

                                // Format tracking duration
                                const formatTrackingDuration = (seconds) => {
                                    if (seconds < 60) return t('combatStatsUi.trackingSeconds', { seconds });
                                    if (seconds < 3600) {
                                        return t('combatStatsUi.trackingMinutes', {
                                            minutes: Math.floor(seconds / 60),
                                        });
                                    }
                                    if (seconds < 86400) {
                                        const h = Math.floor(seconds / 3600);
                                        const m = Math.floor((seconds % 3600) / 60);
                                        return m > 0
                                            ? t('combatStatsUi.trackingHoursMinutes', { hours: h, minutes: m })
                                            : t('combatStatsUi.trackingHours', { hours: h });
                                    }
                                    // Days
                                    const d = Math.floor(seconds / 86400);
                                    const h = Math.floor((seconds % 86400) / 3600);
                                    if (d >= 30) {
                                        const months = Math.floor(d / 30);
                                        const days = d % 30;
                                        return days > 0
                                            ? t('combatStatsUi.trackingMonthsDays', { months, days })
                                            : t('combatStatsUi.trackingMonths', { months });
                                    }
                                    return h > 0
                                        ? t('combatStatsUi.trackingDaysHours', { days: d, hours: h })
                                        : t('combatStatsUi.trackingDays', { days: d });
                                };

                                // Display tracking info with MCS-style calculation note
                                const firstItem = row.breakdown[0];
                                const trackingDuration = Math.floor(firstItem.elapsedSeconds || 0);
                                const hasActualData = firstItem.actualConsumed > 0;

                                if (!hasActualData) {
                                    trackingNote.textContent = t('combatStatsUi.noConsumptionYetNote', {
                                        duration: formatTrackingDuration(trackingDuration),
                                    });
                                } else {
                                    trackingNote.textContent = t('combatStatsUi.blendNote', {
                                        duration: formatTrackingDuration(trackingDuration),
                                    });
                                }

                                breakdownDiv.appendChild(trackingNote);
                            }
                        } else if (breakdownDiv) {
                            breakdownDiv.textContent = t('combatStatsUi.noConsumablesUsedMessage');
                            breakdownDiv.style.color = '#888';
                        }

                        rowDiv.after(breakdownDiv);
                    } else if (breakdownDiv) {
                        // Collapse - remove breakdown
                        breakdownDiv.remove();
                        breakdownDiv = null;
                    }
                };
            }

            rowDiv.appendChild(label);
            rowDiv.appendChild(value);
            targetContainer.appendChild(rowDiv);
        }

        // Drop list
        if (stats.lootList && stats.lootList.length > 0) {
            const dropHeader = document.createElement('div');
            const dropsCollapsed = this.collapsedDrops?.has(stats.name) ?? false;
            dropHeader.textContent = `${dropsCollapsed ? '▶' : '▼'} ${t('combatStatsUi.dropsHeading')}`;
            dropHeader.style.cssText = `
                cursor: pointer;
                user-select: none;
                font-weight: bold;
                margin-top: 10px;
                margin-bottom: 5px;
                color: ${textColor};
                border-top: 1px solid #4a4a4a;
                padding-top: 8px;
            `;

            const dropList = document.createElement('div');
            dropList.className = 'toolasha-combat-stats-drops';
            dropList.dataset.player = stats.name;
            // width: 0 with min-width: 100% keeps the list out of the card's own width: it fills whatever
            // the rows above make the card, and long item names wrap. Without it an open Drops list
            // widened every card to its maximum and five players no longer fitted on one row.
            dropList.style.cssText = `
                font-size: 13px;
                max-height: 200px;
                overflow-y: auto;
                padding-right: 5px;
                box-sizing: border-box;
                width: 0;
                min-width: 100%;
            `;
            if (dropsCollapsed) dropList.style.display = 'none';

            dropHeader.addEventListener('click', () => {
                const collapse = dropList.style.display !== 'none';
                dropList.style.display = collapse ? 'none' : '';
                dropHeader.textContent = `${collapse ? '▶' : '▼'} ${t('combatStatsUi.dropsHeading')}`;
                this.setDropsCollapsed(stats.name, collapse);
            });

            // Get current items sprite URL from DOM (to handle webpack hash changes)
            const itemsSpriteUrl = this.getItemsSpriteUrl();

            // Value columns use the same price side as the Income row
            const dropGridColumns = 'minmax(0, 1fr) 64px 64px';
            const dropColumnsHeader = document.createElement('div');
            dropColumnsHeader.style.cssText = `
                display: grid;
                grid-template-columns: ${dropGridColumns};
                gap: 6px;
                position: sticky;
                top: 0;
                background: #2a2a2a;
                font-size: 11px;
                color: #aaa;
                padding-bottom: 3px;
                margin-bottom: 3px;
                border-bottom: 1px solid #3a3a3a;
            `;
            dropColumnsHeader.innerHTML = `
                <span></span>
                <span style="text-align: right;">${t('combatStatsUi.valueEachColumnHeader')}</span>
                <span style="text-align: right;">${t('combatStatsUi.totalValueColumnHeader')}</span>
            `;
            dropList.appendChild(dropColumnsHeader);

            // Show ALL items with icons
            for (const item of stats.lootList) {
                const itemDiv = document.createElement('div');
                itemDiv.style.cssText = `
                    margin-bottom: 3px;
                    display: grid;
                    grid-template-columns: ${dropGridColumns};
                    gap: 6px;
                    align-items: center;
                `;
                const nameCell = document.createElement('div');
                nameCell.style.cssText = `
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    min-width: 0;
                `;
                itemDiv.appendChild(nameCell);

                // Create item icon
                if (item.itemHrid && itemsSpriteUrl) {
                    const iconSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                    iconSvg.setAttribute('width', '16');
                    iconSvg.setAttribute('height', '16');
                    iconSvg.style.flexShrink = '0';

                    // Determine icon name based on HRID type
                    let iconName;
                    if (item.itemHrid.startsWith('/items/')) {
                        // Regular items: /items/cheese → cheese
                        iconName = item.itemHrid.split('/').pop();
                    } else if (item.itemHrid.startsWith('/ability_books/')) {
                        // Ability books: /ability_books/fireball → ability_book
                        iconName = 'ability_book';
                    } else if (item.itemHrid === '/consumables/coin') {
                        // Coins: /consumables/coin → coin
                        iconName = 'coin';
                    } else {
                        // Other types: extract last part of HRID
                        iconName = item.itemHrid.split('/').pop();
                    }

                    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                    use.setAttribute('href', `${itemsSpriteUrl}#${iconName}`);
                    iconSvg.appendChild(use);

                    nameCell.appendChild(iconSvg);
                }

                // Create text content with KMB formatting
                const textSpan = document.createElement('span');
                const rarityColor = this.getRarityColor(item.rarity);
                textSpan.innerHTML = `<span style="color: ${textColor};">${formatNum(item.count)}</span> <span style="color: ${rarityColor};">× ${getItemName(item.itemHrid, item.itemName)}</span>`;
                nameCell.appendChild(textSpan);

                const each = item.valueEach ? item.valueEach[priceKey] : null;
                const eachCell = document.createElement('span');
                eachCell.style.cssText = `text-align: right; color: ${textColor};`;
                eachCell.textContent = each !== null && each !== undefined ? formatNum(each) : '—';
                const totalCell = document.createElement('span');
                totalCell.style.cssText = `text-align: right; color: ${textColor};`;
                totalCell.textContent = each !== null && each !== undefined ? formatNum(each * item.count) : '—';
                itemDiv.append(eachCell, totalCell);

                // Attach EV tooltip for openable containers (chests, crates, etc.)
                if (
                    expectedValueCalculator.isInitialized &&
                    expectedValueCalculator.getCachedValue(item.itemHrid) !== null
                ) {
                    itemDiv.style.cursor = 'help';
                    itemDiv.addEventListener('mouseenter', () => this.showChestTooltip(itemDiv, item.itemHrid));
                    itemDiv.addEventListener('mouseleave', () => this.hideChestTooltip());
                }

                dropList.appendChild(itemDiv);
            }

            statsContainer.appendChild(dropHeader);
            statsContainer.appendChild(dropList);
        }

        // Assemble card
        card.appendChild(nameHeader);
        card.appendChild(statsContainer);

        return card;
    }

    /**
     * Get color for item rarity
     * @param {number} rarity - Item rarity
     * @returns {string} Color hex code
     */
    getRarityColor(rarity) {
        switch (rarity) {
            case 6:
                return '#64dbff'; // Mythic
            case 5:
                return '#ff8888'; // Legendary
            case 4:
                return '#ffa844'; // Epic
            case 3:
                return '#e586ff'; // Rare
            case 2:
                return '#a9d5ff'; // Uncommon
            case 1:
                return '#b9f1be'; // Common
            default:
                return '#b4b4b4'; // Normal
        }
    }

    /**
     * Build HTML for chest tooltip matching the inventory EV tooltip format
     * @param {string} itemHrid - Item HRID
     * @returns {string} HTML string
     */
    buildChestTooltipHTML(itemHrid) {
        const evData = expectedValueCalculator.isInitialized
            ? expectedValueCalculator.calculateExpectedValue(itemHrid)
            : null;
        if (!evData) return null;

        const formatPrice = (val) => formatKMB(Math.round(val));
        const showDropsSetting = config.getSettingValue('expectedValue_showDrops', 'All');

        let html = `<div style="font-weight:bold;margin-bottom:4px;">${t('combatStatsUi.expectedValueHeading')}</div>`;
        html += `<div style="font-size:0.9em;margin-left:8px;">`;
        html += `<div style="color:${config.COLOR_TOOLTIP_PROFIT};font-weight:bold;">${t('combatStatsUi.expectedReturnLabel', { value: formatPrice(evData.expectedValue) })}</div>`;
        html += `</div>`;

        if (showDropsSetting !== 'None' && evData.drops.length > 0) {
            html += `<div style="border-top:1px solid rgba(255,255,255,0.2);margin:8px 0;"></div>`;

            let dropsToShow = evData.drops;
            let headerLabel = t('combatStatsUi.allDropsLabel');
            if (showDropsSetting === 'Top 5') {
                dropsToShow = evData.drops.slice(0, 5);
                headerLabel = t('combatStatsUi.top5DropsLabel');
            } else if (showDropsSetting === 'Top 10') {
                dropsToShow = evData.drops.slice(0, 10);
                headerLabel = t('combatStatsUi.top10DropsLabel');
            }

            html += `<div style="font-weight:bold;margin-bottom:4px;">${t('combatStatsUi.dropsHeaderWithTotal', { headerLabel, total: evData.drops.length })}</div>`;
            html += `<div style="font-size:0.9em;margin-left:8px;">`;

            for (const drop of dropsToShow) {
                if (!drop.hasPriceData) {
                    html += `<div style="color:${config.COLOR_TEXT_SECONDARY};">${t('combatStatsUi.dropLineNoPrice', {
                        itemName: drop.itemName,
                        dropRate: formatPercentage(drop.dropRate, 2),
                        avgCount: formatFixed(drop.avgCount, 2),
                    })}</div>`;
                } else {
                    const dropRatePercent = formatPercentage(drop.dropRate, 2);
                    html += `<div>${t('combatStatsUi.dropLineWithValue', {
                        itemName: drop.itemName,
                        dropRate: dropRatePercent,
                        avgCount: formatFixed(drop.avgCount, 2),
                        value: formatPrice(drop.expectedValue),
                    })}</div>`;
                }
            }

            html += `</div>`;
            html += `<div style="border-top:1px solid rgba(255,255,255,0.2);margin:4px 0;"></div>`;
            html += `<div style="font-size:0.9em;margin-left:8px;font-weight:bold;">${t(
                'combatStatsUi.totalFromDropsLabel',
                {
                    count: evData.drops.length,
                    value: formatPrice(evData.expectedValue),
                }
            )}</div>`;
        }

        return html;
    }

    /**
     * Show chest EV tooltip near a drop list item
     * @param {HTMLElement} itemDiv - The hovered item element
     * @param {string} itemHrid - Item HRID
     */
    showChestTooltip(itemDiv, itemHrid) {
        this.hideChestTooltip();

        const html = this.buildChestTooltipHTML(itemHrid);
        if (!html) return;

        const tooltip = document.createElement('div');
        tooltip.className = 'toolasha-chest-ev-tooltip';
        tooltip.style.cssText = `
            position: fixed;
            background: #1a1a1a;
            border: 1px solid #4a4a4a;
            border-radius: 6px;
            padding: 10px 12px;
            font-size: 13px;
            color: ${config.COLOR_TEXT_PRIMARY};
            max-width: 320px;
            overflow-y: auto;
            z-index: 20000;
            pointer-events: none;
            line-height: 1.4;
            visibility: hidden;
        `;
        tooltip.innerHTML = html;
        document.body.appendChild(tooltip);

        // Measure after paint so offsetHeight is accurate
        const rect = itemDiv.getBoundingClientRect();
        const tipW = tooltip.offsetWidth || 320;
        const tipH = tooltip.offsetHeight;

        const spaceAbove = rect.top - 8;
        const spaceBelow = window.innerHeight - rect.bottom - 8;

        let top;
        if (spaceAbove >= tipH || spaceAbove >= spaceBelow) {
            // Show above — cap height to available space
            const maxH = Math.min(tipH, spaceAbove);
            tooltip.style.maxHeight = `${maxH}px`;
            top = rect.top - maxH - 6;
        } else {
            // Show below — cap height to available space
            const maxH = Math.min(tipH, spaceBelow);
            tooltip.style.maxHeight = `${maxH}px`;
            top = rect.bottom + 6;
        }

        let left = rect.left;
        if (left + tipW > window.innerWidth - 8) left = window.innerWidth - tipW - 8;
        if (left < 8) left = 8;

        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
        tooltip.style.visibility = 'visible';

        this.chestTooltip = tooltip;
    }

    /**
     * Hide and remove the chest EV tooltip
     */
    hideChestTooltip() {
        if (this.chestTooltip) {
            this.chestTooltip.remove();
            this.chestTooltip = null;
        }
    }

    /**
     * Close the popup
     */
    closePopup() {
        this.stopLiveRefresh();
        this.hideChestTooltip();
        if (this.dragCleanup) {
            this.dragCleanup();
            this.dragCleanup = null;
        }
        if (this.resizeCleanup) {
            this.resizeCleanup();
            this.resizeCleanup = null;
        }
        if (this.popup) {
            unregisterFloatingPanel(this.popup);
            this.popup.remove();
            this.popup = null;
        }
        this.cardsContainer = null;
        this.hiddenBar = null;
        this.banner = null;
    }

    /**
     * Cleanup
     */
    cleanup() {
        if (this.settingChangeHandler) {
            config.offSettingChange('combatStats', this.settingChangeHandler);
            this.settingChangeHandler = null;
        }

        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        this.closePopup();

        // Remove injected buttons
        const buttons = document.querySelectorAll('.toolasha-combat-stats-btn');
        for (const button of buttons) {
            button.remove();
        }

        this.isInitialized = false;
    }
}

const combatStatsUI = new CombatStatsUI();

export default combatStatsUI;
