/**
 * Leaderboard XP Tracker
 * Records player and guild XP over time from leaderboard WebSocket messages.
 * Stores history in IndexedDB for XP/hr rate calculations on the Leaderboard panel.
 *
 * Data sources:
 * - leaderboard_updated — XP for the players and guilds on the boards that show experience
 */

import webSocketHook from '../../core/websocket.js';
import storage from '../../core/storage.js';
import config from '../../core/config.js';
import { guildXPTracker } from '../guild/guild-xp-tracker.js';
import { calcXPH, WINDOW_1H, WINDOW_1D, WINDOW_1W } from './xp-history.js';

const STORE_NAME = 'leaderboardHistory';
// The game rebuilds its leaderboards every 20 minutes and counts the rebuilds in leaderboardRevision.
const REFRESH_MS = 20 * 60 * 1000;
const EXPERIENCE_COLUMN = 'leaderboardPanel.experience';
const GUILD_CATEGORY = 'guild'; // The guild board that shows experience; the game labels it "Level"
// Each kind of board keeps its own refresh clock, so one can never reset the other's.
const PLAYER_CLOCK = 'refreshClock';
const GUILD_CLOCK = 'guildRefreshClock';

/**
 * Average XP/hr over the window that ends at the newest point. When no point sits on the window's
 * start, the XP there is read off the line between the points on either side of it.
 * @param {Array<{t: number, xp: number}>} arr
 * @param {number} windowMs
 * @returns {number}
 */
function calcWindowRate(arr, windowMs) {
    const last = arr[arr.length - 1];
    if (Date.now() - last.t > windowMs) return 0;

    const start = last.t - windowMs;
    const first = arr.findIndex((point) => point.t >= start);
    if (first === 0 || arr[first].t === start) return calcXPH(arr[first], last);

    const before = arr[first - 1];
    const after = arr[first];
    const xp = before.xp + ((after.xp - before.xp) * (start - before.t)) / (after.t - before.t);
    return calcXPH({ t: start, xp }, last);
}

/**
 * XP/hr of the latest gain. A gain after a standstill is measured from where the standstill began:
 * offline progress is granted in one go at login, so the time before it belongs to it.
 * @param {Array<{t: number, xp: number}>} arr
 * @returns {number}
 */
function calcLastRate(arr) {
    let cur = arr.length - 1;
    while (cur > 0 && arr[cur - 1].xp === arr[cur].xp) cur--;
    if (cur === 0) return 0;
    let prev = cur - 1;
    while (prev > 0 && arr[prev - 1].xp === arr[prev].xp) prev--;
    return calcXPH(arr[prev], arr[cur]);
}

function calcStats(arr) {
    if (!arr || arr.length < 2) return { lastXPH: 0, lastHourXPH: 0, lastDayXPH: 0 };
    return {
        lastXPH: calcLastRate(arr),
        lastHourXPH: calcWindowRate(arr, WINDOW_1H),
        lastDayXPH: calcWindowRate(arr, WINDOW_1D),
    };
}

/**
 * Add one leaderboard refresh to a history. A standstill is kept as its first and last point.
 * @param {Array<{t: number, xp: number}>} arr - Mutated in place
 * @param {{t: number, xp: number}} point
 * @param {boolean} recordStandstill
 * @returns {boolean} Whether the history changed
 */
function addPoint(arr, { t, xp }, recordStandstill) {
    const last = arr[arr.length - 1];
    if (last && xp < last.xp) return false; // XP should never decrease
    if (last && xp === last.xp) {
        if (!recordStandstill || t <= last.t) return false;
        if (arr[arr.length - 2]?.xp === xp) last.t = t;
        else arr.push({ t, xp });
    } else {
        // Different XP means a later refresh, so at least one refresh apart.
        arr.push({ t: last && recordStandstill ? Math.max(t, last.t + REFRESH_MS) : t, xp });
    }

    const expired = arr.findIndex((point) => t - point.t <= WINDOW_1W);
    if (expired > 0) arr.splice(0, expired);
    return true;
}

class LeaderboardXPTracker {
    constructor() {
        this.initialized = false;
        this.pendingLoad = null;
        this.playerXPHistory = {}; // `${category}_${playerName}` → [{t, xp}]
        this.clocks = {}; // clock key → {revision, t}: the time given to one leaderboard refresh
        this.lastLeaderboardCategory = null;
        this.unregisterHandlers = [];
    }

    async initialize() {
        if (this.initialized) return;
        if (this.pendingLoad) return this.pendingLoad;
        if (!config.getSetting('leaderboardXPTracker', true)) return;

        // Load history BEFORE registering WS listener to avoid race condition where
        // leaderboard_updated arrives before storage resolves, causing history to be overwritten.
        const load = Promise.all([
            storage.get('playerXP', STORE_NAME, {}),
            storage.get(PLAYER_CLOCK, STORE_NAME, null),
            storage.get(GUILD_CLOCK, STORE_NAME, null),
        ]);
        this.pendingLoad = load;
        try {
            const [history, playerClock, guildClock] = await load;
            if (this.pendingLoad !== load) return;
            this.playerXPHistory = history;
            this.clocks = { [PLAYER_CLOCK]: playerClock, [GUILD_CLOCK]: guildClock };
        } finally {
            if (this.pendingLoad === load) this.pendingLoad = null;
        }

        const handler = (data) => this._onLeaderboardUpdated(data);
        webSocketHook.on('leaderboard_updated', handler);
        this.unregisterHandlers.push(() => webSocketHook.off('leaderboard_updated', handler));
        this.initialized = true;
    }

    /**
     * The time a leaderboard refresh stands for. The board can be up to 20 minutes old when it is
     * opened, so the time it was opened says little about when its XP was read; refreshes counted
     * from one fixed point are exactly 20 minutes apart. The count starts over with the server.
     * @param {number} revision - leaderboardRevision of the message
     * @param {string} clockKey
     * @returns {number}
     */
    _refreshTime(revision, clockKey) {
        const now = Date.now();
        const clock = this.clocks[clockKey];
        if (clock) {
            const t = clock.t + (revision - clock.revision) * REFRESH_MS;
            if (t <= now && now - t < 2.25 * REFRESH_MS) return t;
        }
        const fresh = { revision, t: now - REFRESH_MS };
        this.clocks[clockKey] = fresh;
        storage.set(clockKey, fresh, STORE_NAME);
        return fresh.t;
    }

    /**
     * The start of a guild's history: what the guild tracker recorded from this board before its
     * refreshes were counted. The own guild's points are live and can be ahead of the board.
     * @param {string} name
     * @param {{t: number, xp: number}} point - The first point of the new history
     * @returns {Array<{t: number, xp: number}>}
     */
    _earlierGuildHistory(name, { t, xp }) {
        const history = guildXPTracker.getAllGuildHistories()[name] || [];
        return history.filter((point) => point.t <= t - REFRESH_MS && point.xp <= xp).map((point) => ({ ...point }));
    }

    /**
     * Handle leaderboard_updated — record XP for the boards that show experience.
     * @param {Object} data - leaderboard_updated message
     */
    _onLeaderboardUpdated(data) {
        const { leaderboardCategory: category, leaderboardRevision: revision } = data;
        const columns = data.leaderboard?.columnNames;
        const isGuildXP = category === GUILD_CATEGORY;
        const isXP = isGuildXP || (data.leaderboardType !== 'guild' && (!columns || columns[1] === EXPERIENCE_COLUMN));
        this.lastLeaderboardCategory = isXP ? category : null;
        if (!isXP) return;

        // The own row comes separately, and is the only one there is outside the top 100.
        const rows = [...(data.leaderboard?.rows || []), data.personalRow].filter(Boolean);
        if (rows.length === 0) return;

        // Without a refresh count, unchanged XP may just be the same refresh seen again.
        const hasRevision = revision > 0;
        const t = hasRevision ? this._refreshTime(revision, isGuildXP ? GUILD_CLOCK : PLAYER_CLOCK) : Date.now();
        let changed = false;

        for (const row of rows) {
            const name = row.name;
            const xp = row.value2;
            if (!name || xp === undefined) continue;

            const key = `${category}_${name}`;
            const point = { t, xp };
            if (!this.playerXPHistory[key]) {
                this.playerXPHistory[key] = isGuildXP ? this._earlierGuildHistory(name, point) : [];
            }
            if (addPoint(this.playerXPHistory[key], point, hasRevision)) changed = true;
        }

        if (changed) {
            storage.set('playerXP', this.playerXPHistory, STORE_NAME);
        }
    }

    // ─── Public API ──────────────────────────────────────────────────────────

    /**
     * Get XP/hr stats for a player or guild on the leaderboard.
     * @param {string} playerName - Or the guild's name, with category 'guild'
     * @param {string} category - Leaderboard category (e.g. 'foraging', 'enhancing')
     * @returns {{lastXPH: number, lastHourXPH: number, lastDayXPH: number}}
     */
    getPlayerStats(playerName, category) {
        const key = `${category}_${playerName}`;
        return calcStats(this.playerXPHistory[key]);
    }

    /**
     * Get the category of the leaderboard on screen.
     * @returns {string|null} null when the board does not show experience
     */
    getLastLeaderboardCategory() {
        return this.lastLeaderboardCategory;
    }

    disable() {
        this.pendingLoad = null;
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];
        this.playerXPHistory = {};
        this.clocks = {};
        this.lastLeaderboardCategory = null;
        this.initialized = false;
    }
}

const leaderboardXPTracker = new LeaderboardXPTracker();

export default {
    name: 'Leaderboard XP Tracker',
    initialize: () => leaderboardXPTracker.initialize(),
    cleanup: () => leaderboardXPTracker.disable(),
};

export { leaderboardXPTracker };
