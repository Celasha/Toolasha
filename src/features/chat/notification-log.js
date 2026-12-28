/**
 * Notification Log
 * Adds a "Log" tab to the chat panel, logging `infoNotification.*` WebSocket messages
 * (item trades, level-ups, guild events, house construction, purchases, etc.) so they aren't
 * missed once the game's own toast disappears.
 *
 * Tab injection clones a real chat tab button/panel (inheriting the game's own MUI classes
 * instead of a hand-maintained stylesheet that would drift from them) and toggles visibility
 * via one CSS class on the chat panel root - never touching the game's own React tab-selection
 * state, which fights React's own re-render of that state on every render. Any click on a real
 * game tab hands control straight back. This is the same technique the "MWI Community Guild
 * Chat" userscript uses for its own injected tab, adapted to Toolasha's domObserver/storage APIs.
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import storage from '../../core/storage.js';
import webSocketHook from '../../core/websocket.js';
import i18n, { t } from '../../core/i18n.js';
import { addStyles, removeStyles } from '../../utils/dom.js';
import { translateGameName } from '../../utils/game-i18n.js';
import { formatDateTime } from '../../utils/formatters.js';
import { GAME } from '../../utils/selectors.js';
import {
    formatNotificationMessage,
    getNotificationCategory,
    getAllNotificationCategories,
} from '../../utils/notification-formatter.js';

const ENTRIES_KEY_PREFIX = 'notificationLog_entries';
const FILTERS_KEY_PREFIX = 'notificationLog_filters';
const MENTION_CATEGORY = 'mentions';
const TAB_ID = 'mwi-notification-log-tab';
const PANEL_ID = 'mwi-notification-log-panel';
const ACTIVE_CLASS = 'mwi-notification-log-active';
const STYLE_ID = 'mwi-notification-log-css';
const DEFAULT_MAX_ENTRIES = 100;

const CSS = `
    #${PANEL_ID} { display: none; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} #${PANEL_ID} { display: flex; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} ${GAME.TAB_PANEL}:not(#${PANEL_ID}) { display: none !important; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} [class*="Chat_chatInputContainer"] { display: none !important; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} button[role="tab"].Mui-selected:not(#${TAB_ID}) { opacity: .5; }
    #${PANEL_ID} .mwi-notiflog-filters {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-filter { display: flex; align-items: center; gap: 3px; font-size: 11px; cursor: pointer; user-select: none; }
    #${PANEL_ID} .mwi-notiflog-filter input { margin: 0; cursor: pointer; }
    #${PANEL_ID} .mwi-notiflog-clear-all {
        margin-left: auto;
        background: none;
        border: 1px solid rgba(248, 113, 113, 0.4);
        color: #f87171;
        cursor: pointer;
        font-size: 11px;
        padding: 3px 8px;
        border-radius: 3px;
        line-height: 1;
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-clear-all:hover { background: rgba(248, 113, 113, 0.15); }
    #${PANEL_ID} .mwi-notiflog-list { flex: 1; overflow-y: auto; padding: 4px 8px; }
    #${PANEL_ID} .mwi-notiflog-row {
        display: flex;
        align-items: baseline;
        gap: 4px;
        padding: 3px 2px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        font-size: 12px;
    }
    #${PANEL_ID} .mwi-notiflog-row-text { flex: 1; }
    #${PANEL_ID} .mwi-notiflog-time { color: #8b949e; margin-right: 6px; }
    #${PANEL_ID} .mwi-notiflog-badge {
        flex-shrink: 0;
        font-size: 0.85em;
        padding: 1px 6px;
        border-radius: 3px;
        border: 1px solid currentColor;
        line-height: 1.4;
    }
    #${PANEL_ID} .mwi-notiflog-empty { color: #8b949e; font-style: italic; padding: 8px; }
    #${PANEL_ID} .mwi-notiflog-delete {
        background: none;
        border: none;
        color: #666;
        cursor: pointer;
        font-size: 12px;
        padding: 0 4px;
        border-radius: 3px;
        line-height: 1.4;
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-delete:hover { color: #f87171; background: rgba(248, 113, 113, 0.15); }
`;

function getCharacterScopedKey(prefix) {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${prefix}_${charId}`;
}

function formatTimestamp(ts) {
    return formatDateTime(new Date(ts));
}

// Age-based color ramp for the timestamp (see #774): today is most prominent, fading over the
// next two days, then settling to the existing muted default. Calendar-day difference (not raw
// ms/24h) so e.g. 11pm today vs. 1am tomorrow count as different days a few hours apart.
// Orange-to-muted hue ramp (requested follow-up) rather than gray steps - more distinguishable at
// a glance. The 3+ day floor stays the existing muted gray (not literal white) - white would read
// as MORE prominent than the orange "today" tone on this dark theme, inverting the intent.
const AGE_COLOR_TODAY = '#ffa657';
const AGE_COLOR_DAY_1 = '#ffc08a';
const AGE_COLOR_DAY_2 = '#ffe0bd';
const AGE_COLOR_DEFAULT = '#8b949e'; // 3+ days - matches the CSS base color for .mwi-notiflog-time
function ageColor(ts, now = Date.now()) {
    const startOfDay = (ms) => {
        const d = new Date(ms);
        d.setHours(0, 0, 0, 0);
        return d.getTime();
    };
    const ageDays = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
    if (ageDays <= 0) return AGE_COLOR_TODAY;
    if (ageDays === 1) return AGE_COLOR_DAY_1;
    if (ageDays === 2) return AGE_COLOR_DAY_2;
    return AGE_COLOR_DEFAULT;
}

/**
 * All filter categories the Log tab offers, including the "mentions" category which is Log-only
 * (mention-tracker.js's @mention detection, not an infoNotification.* WebSocket message, so it
 * lives outside notification-formatter.js's CATEGORIES).
 * @returns {string[]}
 */
function getAllLogCategories() {
    return [...getAllNotificationCategories(), MENTION_CATEGORY];
}

/**
 * Resolve the filter category for a log entry - a mention entry is always "mentions",
 * everything else is an infoNotification.* message resolved through the formatter.
 * @param {Object} entry
 * @returns {string}
 */
function getEntryCategory(entry) {
    return entry.type === 'mention' ? MENTION_CATEGORY : getNotificationCategory(entry.message);
}

/**
 * Human-readable label for a filter category, keyed by the same category names
 * notification-formatter.js's CATEGORIES / getAllNotificationCategories() use, plus the
 * Log-only "mentions" category.
 * @param {string} category
 * @returns {string}
 */
function getCategoryLabel(category) {
    const CATEGORY_LABEL_KEYS = {
        trading: 'notificationLog.categoryTrading',
        guild: 'notificationLog.categoryGuild',
        party: 'notificationLog.categoryParty',
        progression: 'notificationLog.categoryProgression',
        house: 'notificationLog.categoryHouse',
        social: 'notificationLog.categorySocial',
        cosmetic: 'notificationLog.categoryCosmetic',
        loadout: 'notificationLog.categoryLoadout',
        purchases: 'notificationLog.categoryPurchases',
        community: 'notificationLog.categoryCommunity',
        referral: 'notificationLog.categoryReferral',
        labyrinth: 'notificationLog.categoryLabyrinth',
        other: 'notificationLog.categoryOther',
        [MENTION_CATEGORY]: 'notificationLog.categoryMentions',
    };
    const key = CATEGORY_LABEL_KEYS[category];
    return key ? t(key) : category;
}

/**
 * Badge color per filter category (follow-up to #774) - a small set of categories get a distinct
 * accent, everything else falls back to the same muted tone used for the "system" catch-all.
 * @param {string} category
 * @returns {string}
 */
function badgeColor(category) {
    const CATEGORY_BADGE_COLOR = {
        trading: '#e3b341',
        progression: '#3fb950',
        party: '#bc8cff',
        guild: '#a371f7',
        [MENTION_CATEGORY]: '#58a6ff',
    };
    return CATEGORY_BADGE_COLOR[category] || '#8b949e';
}

/**
 * Render a log entry's display text - a mention entry has no infoNotification.* template, so it
 * is formatted directly from the chat message evidence captured at the time it was mentioned.
 * @param {Object} entry
 * @returns {string}
 */
function formatEntryText(entry) {
    if (entry.type === 'mention') {
        const channelName =
            translateGameName('chatChannelTypeNames', entry.channel, entry.channelName || '') || entry.channel;
        return t('notificationLog.mentionedByLine', {
            sender: entry.sName,
            channel: channelName,
            text: entry.text,
        });
    }
    return formatNotificationMessage(entry.message, entry.variables);
}

class NotificationLog {
    constructor() {
        this.isInitialized = false;
        this.pendingMentions = null;
        this.entries = [];
        this.activeFilters = new Set(getAllLogCategories());
        this.wsHandler = null;
        this.unregisterObserver = null;
        this.tabButton = null;
        this.panel = null;
        this.listEl = null;
        this.tabActive = false;
        this.pinnedToBottom = true;
        this._ageRefreshInterval = null;
        this._ageDay = null;
        this._rowFormat = null;
        this._gameTabListeners = null;
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('notificationLog')) return;
        this.isInitialized = true;

        // A switch can disable and restart this singleton during either read. The pending
        // array doubles as the ownership token and keeps early mentions out of the old log.
        const pending = [];
        const entriesKey = getCharacterScopedKey(ENTRIES_KEY_PREFIX);
        const maxEntries = this._getMaxEntries();
        this.pendingMentions = pending;
        const [entries, savedFilters] = await Promise.all([
            storage.getJSON(entriesKey, 'settings', []),
            storage.getJSON(getCharacterScopedKey(FILTERS_KEY_PREFIX), 'settings', null),
        ]);
        // A switch revokes UI ownership, but already captured mentions still belong
        // in the original character's log. Never resolve their key after the await.
        const merged = pending.length ? pending.concat(entries).slice(0, maxEntries) : entries;
        if (pending.length) this._persistEntries(entriesKey, merged);
        if (this.pendingMentions !== pending) return;
        this.pendingMentions = null;
        this.entries = merged;
        this.activeFilters = new Set(Array.isArray(savedFilters) ? savedFilters : getAllLogCategories());

        addStyles(CSS, STYLE_ID);

        this.wsHandler = (data) => this._onInfoMessage(data);
        webSocketHook.on('info', this.wsHandler);

        this.unregisterObserver = domObserver.onClass('NotificationLog', 'Chat_tabsComponentContainer', (container) => {
            this._ensureTabInjected(container);
        });

        const existing = document.querySelector('[class*="Chat_tabsComponentContainer"]');
        if (existing) this._ensureTabInjected(existing);
    }

    disable() {
        if (this.wsHandler) {
            webSocketHook.off('info', this.wsHandler);
            this.wsHandler = null;
        }
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }
        this._removeTab();
        removeStyles(STYLE_ID);
        this._stopAgeRefresh();
        this._gameTabListeners?.abort();
        this._gameTabListeners = null;
        this.pendingMentions = null;
        this.entries = [];
        this.pinnedToBottom = true;
        this.isInitialized = false;
    }

    _getMaxEntries() {
        const raw = parseInt(config.getSettingValue('notificationLog_maxEntries'), 10);
        return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_ENTRIES;
    }

    /**
     * Handle a captured `type: "info"` WebSocket message.
     * @param {Object} data
     */
    _onInfoMessage(data) {
        const message = data?.message;
        if (!message) return;

        this._addEntry({
            timestamp: Date.now(),
            message,
            variables: Array.isArray(data.variables) ? data.variables : [],
        });
    }

    /**
     * Log an @mention detected by mention-tracker.js. Kept as its own method (rather than
     * subscribing to chat_message_received directly) so mention detection stays single-sourced in
     * mention-tracker.js - this only mirrors what it already found, never re-derives it.
     * @param {Object} mention
     * @param {string} mention.channel - Channel HRID
     * @param {string} mention.channelName - Human-readable channel name
     * @param {string} mention.sName - Sender's character name
     * @param {string} mention.text - Full message text
     * @param {number} mention.timestamp - Epoch ms
     */
    logMention({ channel, channelName, sName, text, timestamp }) {
        if (!this.isInitialized) return;

        const entry = { timestamp, type: 'mention', channel, channelName, sName, text };
        if (this.pendingMentions) {
            this.pendingMentions.unshift(entry);
            const maxEntries = this._getMaxEntries();
            if (this.pendingMentions.length > maxEntries) this.pendingMentions.length = maxEntries;
            return;
        }
        this._addEntry(entry);
    }

    /**
     * Add an entry (info notification or mention) to the in-memory log, trim to the configured
     * cap, render immediately, and persist in the background.
     * @param {Object} entry
     */
    _addEntry(entry) {
        this.entries.unshift(entry);

        const maxEntries = this._getMaxEntries();
        const evicted = this.entries.length > maxEntries ? this.entries.splice(maxEntries) : [];
        this._renderList(entry, evicted);

        // storage.setJSON's returned promise only resolves once the debounced write actually
        // flushes (3s by default) - awaiting it here would delay the render above by that long,
        // even though rendering only ever depends on the in-memory `this.entries` array.
        this._persistEntries();
    }

    /* ------------------------------------------------------------ tab injection */

    _ensureTabInjected(container) {
        const root = container.closest('[class*="GamePage_chatPanel"]');
        if (!root) return;

        if (!document.getElementById(TAB_ID)) {
            const flexContainer = container.querySelector(GAME.TABS_FLEX_CONTAINER) || container;
            const existingTabs = Array.from(flexContainer.querySelectorAll('button[role="tab"]'));
            if (existingTabs.length === 0) return;

            this.tabButton = this._createTabButton(existingTabs[0]);
            flexContainer.appendChild(this.tabButton);
            this._bindGameTabs(flexContainer);
        }

        if (!document.getElementById(PANEL_ID)) {
            const panelsContainer =
                root.querySelector(GAME.TAB_PANELS_CONTAINER) || root.querySelector(GAME.TAB_PANEL)?.parentElement;
            if (!panelsContainer) return;

            const template = panelsContainer.querySelector(GAME.TAB_PANEL);
            this.panel = this._createPanel(template);
            panelsContainer.appendChild(this.panel);
            this._renderList();
        }
    }

    _createTabButton(template) {
        // Cloning a real tab inherits the game's exact MUI classes/sizing, which no
        // hand-written class list keeps up with across game updates.
        const button = template.cloneNode(true);
        button.querySelectorAll('span, div').forEach((node) => {
            if (node.querySelector('span, div')) return;
            node.textContent = '';
        });
        const badge = button.querySelector('[class*="MuiBadge-badge"]');
        if (badge) badge.remove();
        const target = button.querySelector('[class*="MuiTab-wrapper"], span, div') || button;
        target.textContent = t('notificationLog.tabLabel');

        button.id = TAB_ID;
        button.style.minWidth = '0';
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', 'false');
        button.setAttribute('tabindex', '-1');
        button.classList.remove('Mui-selected');
        button.title = t('notificationLog.tabTooltip');
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            this._activateTab();
        });
        return button;
    }

    _createPanel(template) {
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        if (template?.className) panel.className = template.className;
        panel.setAttribute('role', 'tabpanel');

        const filtersEl = this._createFilters();
        this.listEl = document.createElement('div');
        this.listEl.className = 'mwi-notiflog-list';

        panel.appendChild(filtersEl);
        panel.appendChild(this.listEl);
        return panel;
    }

    _createFilters() {
        const filtersEl = document.createElement('div');
        filtersEl.className = 'mwi-notiflog-filters';

        for (const category of getAllLogCategories()) {
            const label = document.createElement('label');
            label.className = 'mwi-notiflog-filter';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = this.activeFilters.has(category);
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    this.activeFilters.add(category);
                } else {
                    this.activeFilters.delete(category);
                }
                storage.setJSON(getCharacterScopedKey(FILTERS_KEY_PREFIX), [...this.activeFilters], 'settings');
                this._renderList();
            });

            const text = document.createElement('span');
            text.textContent = getCategoryLabel(category);

            label.appendChild(checkbox);
            label.appendChild(text);
            filtersEl.appendChild(label);
        }

        const clearAllBtn = document.createElement('button');
        clearAllBtn.className = 'mwi-notiflog-clear-all';
        clearAllBtn.textContent = t('settings.clearAllButton');
        clearAllBtn.title = t('notificationLog.clearAllTooltip');
        clearAllBtn.addEventListener('click', () => this._clearAll());
        filtersEl.appendChild(clearAllBtn);

        return filtersEl;
    }

    /**
     * Remove a single entry after the user clicks its X button.
     * @param {Object} entry
     */
    _removeEntry(entry) {
        const index = this.entries.indexOf(entry);
        if (index === -1) return;
        this.entries.splice(index, 1);
        this._persistEntries();
        this._renderList();
    }

    /**
     * Delete every logged notification, after a confirmation prompt.
     */
    _clearAll() {
        if (this.entries.length === 0) return;
        const confirmed = confirm(t('notificationLog.clearAllConfirm', { count: this.entries.length }));
        if (!confirmed) return;

        this.entries = [];
        this._persistEntries();
        this._renderList();
    }

    _persistEntries(key = getCharacterScopedKey(ENTRIES_KEY_PREFIX), entries = this.entries) {
        storage.setJSON(key, entries, 'settings').catch((error) => {
            console.error('[NotificationLog] Failed to persist entries:', error);
        });
    }

    _bindGameTabs(flexContainer) {
        this._gameTabListeners?.abort();
        this._gameTabListeners = new AbortController();
        const { signal } = this._gameTabListeners;
        flexContainer.querySelectorAll('button[role="tab"]').forEach((button) => {
            if (button.id !== TAB_ID) button.addEventListener('click', () => this._deactivateTab(), { signal });
        });
    }

    _activateTab() {
        this.tabActive = true;
        const root = document.querySelector('[class*="GamePage_chatPanel"]');
        if (root) root.classList.add(ACTIVE_CLASS);
        if (this.tabButton) {
            this.tabButton.classList.add('Mui-selected');
            this.tabButton.setAttribute('aria-selected', 'true');
            this.tabButton.setAttribute('tabindex', '0');
        }

        // Entries added while this tab was hidden couldn't be measured for scroll position (see
        // _renderList), so re-sync now that the panel has a real layout box.
        if (this.listEl && this.pinnedToBottom) {
            this.listEl.scrollTop = this.listEl.scrollHeight;
        }

        this._refreshTimestampColors();
        this._startAgeRefresh();
    }

    /**
     * Start the periodic timestamp-color refresh (see #774) while the tab is visible - advances
     * the age-based color ramp as time passes without requiring a new entry to trigger a render.
     */
    _startAgeRefresh() {
        if (this._ageRefreshInterval) return;
        this._ageRefreshInterval = setInterval(() => this._refreshTimestampColors(), 60000);
    }

    _stopAgeRefresh() {
        if (!this._ageRefreshInterval) return;
        clearInterval(this._ageRefreshInterval);
        this._ageRefreshInterval = null;
    }

    _refreshTimestampColors() {
        if (!this.listEl) return;
        const now = Date.now();
        const day = new Date(now).toDateString();
        if (day === this._ageDay) return;
        this._ageDay = day;
        this.listEl.querySelectorAll('.mwi-notiflog-time').forEach((span) => {
            span.style.color = ageColor(Number(span.dataset.ts), now);
        });
    }

    _deactivateTab() {
        if (!this.tabActive) return;
        this.tabActive = false;
        this._stopAgeRefresh();
        const root = document.querySelector('[class*="GamePage_chatPanel"]');
        if (root) root.classList.remove(ACTIVE_CLASS);
        if (this.tabButton) {
            this.tabButton.classList.remove('Mui-selected');
            this.tabButton.setAttribute('aria-selected', 'false');
            this.tabButton.setAttribute('tabindex', '-1');
        }
    }

    _removeTab() {
        this._deactivateTab();
        document.getElementById(TAB_ID)?.remove();
        document.getElementById(PANEL_ID)?.remove();
        this.tabButton = null;
        this.panel = null;
        this.listEl = null;
    }

    /* ------------------------------------------------------------------ rendering */

    _renderList(added = null, evicted = []) {
        if (!this.listEl) return;

        // Keep the DOM current even while hidden, without rebuilding every historical row for
        // each incoming notification. Explicit filter/delete requests and format changes rebuild.
        let language;
        try {
            // Toolasha normalizes both Chinese variants, but the game translates names separately.
            language = window.localStorage.getItem('i18nextLng') || i18n.getLocale();
        } catch {
            language = i18n.getLocale();
        }
        const format = [
            language,
            config.getSettingValue('market_listingDateFormat', 'MM-DD'),
            config.getSettingValue('market_listingTimeFormat', '24hour'),
        ].join('|');
        const incremental = added && format === this._rowFormat;
        const category = added && getEntryCategory(added);
        const showAdded = added && this.activeFilters.has(category);
        const removeCount = evicted.filter((entry) => this.activeFilters.has(getEntryCategory(entry))).length;
        if (incremental && !showAdded && !removeCount) return;

        // Hidden panels report zero dimensions. Preserve the last real scroll state until activation.
        if (this.tabActive) {
            this.pinnedToBottom = this.listEl.scrollHeight - this.listEl.scrollTop - this.listEl.clientHeight < 4;
        }

        if (incremental) {
            this._refreshTimestampColors();
            // Stored newest-first, rendered oldest-first. Evicted visible rows are always a prefix.
            for (let i = 0; i < removeCount; i++) this.listEl.firstElementChild?.remove();
            if (showAdded) {
                const first = this.listEl.firstElementChild;
                if (first?.classList.contains('mwi-notiflog-empty')) first.remove();
                this.listEl.appendChild(this._createRow(added, category));
            }
        } else {
            const fragment = document.createDocumentFragment();
            for (let i = this.entries.length - 1; i >= 0; i--) {
                const entry = this.entries[i];
                const entryCategory = getEntryCategory(entry);
                if (this.activeFilters.has(entryCategory)) fragment.appendChild(this._createRow(entry, entryCategory));
            }
            this.listEl.replaceChildren(fragment);
            this._rowFormat = format;
            this._ageDay = new Date().toDateString();
        }

        if (!this.listEl.firstElementChild) {
            const empty = document.createElement('div');
            empty.className = 'mwi-notiflog-empty';
            empty.textContent = t('notificationLog.noEntriesMatchFilters');
            this.listEl.appendChild(empty);
        }

        if (this.tabActive && this.pinnedToBottom) this.listEl.scrollTop = this.listEl.scrollHeight;
    }

    _createRow(entry, category) {
        const row = document.createElement('div');
        row.className = 'mwi-notiflog-row';

        const time = document.createElement('span');
        time.className = 'mwi-notiflog-time';
        time.textContent = formatTimestamp(entry.timestamp);
        time.dataset.ts = String(entry.timestamp);
        time.style.color = ageColor(entry.timestamp);

        const badge = document.createElement('span');
        badge.className = 'mwi-notiflog-badge';
        badge.textContent = getCategoryLabel(category);
        badge.style.color = badgeColor(category);

        const text = document.createElement('span');
        text.className = 'mwi-notiflog-row-text';
        text.textContent = formatEntryText(entry);

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'mwi-notiflog-delete';
        deleteBtn.textContent = '✕';
        deleteBtn.title = t('notificationLog.deleteEntryTooltip');
        deleteBtn.addEventListener('click', () => this._removeEntry(entry));

        row.appendChild(time);
        row.appendChild(badge);
        row.appendChild(text);
        row.appendChild(deleteBtn);
        return row;
    }
}

const notificationLog = new NotificationLog();
export default notificationLog;
export { NotificationLog };
