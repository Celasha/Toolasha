/**
 * Leaderboard XP Display
 * Adds Last XP/h and Last day XP/h columns to the player Leaderboard panel.
 */

import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import config from '../../core/config.js';
import { leaderboardXPTracker } from './leaderboard-xp-tracker.js';
import { renderXPLeaderboard } from './xp-columns.js';

const CSS_PREFIX = 'mwi-leaderboard-xp';

class LeaderboardXPDisplay {
    constructor() {
        this.initialized = false;
        this.unregisterObservers = [];
    }

    initialize() {
        if (this.initialized) return;
        if (!config.getSetting('leaderboardXPDisplay', true)) return;

        // Only process leaderboard tables that are NOT inside the Guild panel
        const unregLeaderboard = domObserver.onClass(
            'LeaderboardXPDisplay-Leaderboard',
            'LeaderboardPanel_leaderboardTable',
            (el) => {
                if (!el.closest('[class*="GuildPanel"]')) this._renderLeaderboard(el);
            }
        );
        this.unregisterObservers.push(unregLeaderboard);

        // The message is seen before the game draws it, so wait for the new rows.
        let refreshTimer = null;
        this._boundRefreshLeaderboard = () => {
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(() => this._refreshLeaderboardIfVisible(), 0);
        };
        webSocketHook.on('leaderboard_updated', this._boundRefreshLeaderboard);
        this.unregisterObservers.push(() => {
            clearTimeout(refreshTimer);
            webSocketHook.off('leaderboard_updated', this._boundRefreshLeaderboard);
        });

        this.initialized = true;
    }

    _renderLeaderboard(tableEl) {
        if (tableEl.querySelector(`th.${CSS_PREFIX}`)) return;

        const category = leaderboardXPTracker.getLastLeaderboardCategory();
        if (!category) return;

        renderXPLeaderboard(tableEl, CSS_PREFIX, (name) => leaderboardXPTracker.getPlayerStats(name, category));
    }

    _refreshLeaderboardIfVisible() {
        const allTables = document.querySelectorAll('[class*="LeaderboardPanel_leaderboardTable"]');
        for (const tableEl of allTables) {
            if (!tableEl.closest('[class*="GuildPanel"]')) {
                tableEl.querySelectorAll(`th.${CSS_PREFIX}, td.${CSS_PREFIX}`).forEach((el) => el.remove());
                this._renderLeaderboard(tableEl);
            }
        }
    }

    disable() {
        for (const unregister of this.unregisterObservers) {
            unregister();
        }
        this.unregisterObservers = [];
        document.querySelectorAll(`.${CSS_PREFIX}`).forEach((el) => el.remove());
        this.initialized = false;
    }
}

const leaderboardXPDisplay = new LeaderboardXPDisplay();

export default {
    name: 'Leaderboard XP Display',
    initialize: () => leaderboardXPDisplay.initialize(),
    cleanup: () => leaderboardXPDisplay.disable(),
};
