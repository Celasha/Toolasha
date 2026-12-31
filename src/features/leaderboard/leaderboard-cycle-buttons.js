/**
 * Leaderboard Cycle Buttons
 * Two buttons beside the leaderboard type tabs that step through the skilling and the combat boards.
 * One click presses one of the game's own skill tabs, so it loads one board. Never step on a timer.
 */

import domObserver from '../../core/dom-observer.js';
import dataManager from '../../core/data-manager.js';
import webSocketHook from '../../core/websocket.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';

const CSS_CLASS = 'mwi-leaderboard-cycle';
const GROUPS = ['skilling', 'combat'];

/**
 * The tab positions of the skilling and combat boards. The game draws one tab for each player
 * category, in sortIndex order; Total Level counts as skilling.
 * @param {number} tabCount - Tabs on screen
 * @returns {{skilling: number[], combat: number[]}|null} null when the tabs are not the player boards
 */
function getGroups(tabCount) {
    const { leaderboardCategoryDetailMap, skillDetailMap } = dataManager.getInitClientData() || {};
    if (!leaderboardCategoryDetailMap || !skillDetailMap) return null;

    const categories = Object.values(leaderboardCategoryDetailMap)
        .filter((category) => !category.isGuild)
        .sort((a, b) => a.sortIndex - b.sortIndex);
    if (categories.length !== tabCount) return null;

    const groups = { skilling: [], combat: [] };
    categories.forEach((category, index) => {
        const skill = skillDetailMap[category.skillHrid];
        if (skill) groups[skill.isCombat ? 'combat' : 'skilling'].push(index);
    });
    return groups;
}

class LeaderboardCycleButtons {
    constructor() {
        this.initialized = false;
        this.unregisterHandlers = [];
    }

    initialize() {
        if (this.initialized) return;
        if (!config.getSetting('leaderboardCycleButtons', true)) return;
        this.initialized = true;

        this.unregisterHandlers.push(
            domObserver.onClass('LeaderboardCycleButtons', 'LeaderboardPanel_leaderboardPanel', () => this._update())
        );

        // Every tab change asks for its board. The message is seen before the game draws it.
        let timer = null;
        const onLeaderboard = () => {
            clearTimeout(timer);
            timer = setTimeout(() => this._update(), 0);
        };
        webSocketHook.on('leaderboard_updated', onLeaderboard);
        this.unregisterHandlers.push(() => {
            clearTimeout(timer);
            webSocketHook.off('leaderboard_updated', onLeaderboard);
        });
        this._update();
    }

    /**
     * @returns {{typeList: Element, tabs: Element[], selected: number, groups: Object|null}|null}
     */
    _read() {
        const panel = document.querySelector('[class*="LeaderboardPanel_leaderboardPanel"]');
        const [typeList, categoryList] = panel?.querySelectorAll('[role="tablist"]') || [];
        if (!categoryList) return null;
        const tabs = Array.from(categoryList.querySelectorAll('[role="tab"]'));
        const selected = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
        return { typeList, tabs, selected, groups: getGroups(tabs.length) };
    }

    _next(boards, selected) {
        return boards[(boards.indexOf(selected) + 1) % boards.length];
    }

    _step(group) {
        const view = this._read();
        const boards = view?.groups?.[group];
        if (!boards?.length) return;
        view.tabs[this._next(boards, view.selected)].click();
        this._update();
    }

    _update() {
        const view = this._read();
        if (!view) return;

        for (const group of GROUPS) {
            let button = view.typeList.querySelector(`.${CSS_CLASS}[data-group="${group}"]`);
            const boards = view.groups?.[group];
            if (!boards?.length) {
                button?.remove(); // The guild boards have no skills
                continue;
            }
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.className = `Button_button__1Fe9z Button_small__3fqC7 ${CSS_CLASS}`;
                button.dataset.group = group;
                button.style.cssText = 'align-self: center; flex-shrink: 0; margin-left: 8px;';
                button.addEventListener('click', () => this._step(group));
                view.typeList.appendChild(button);
            }
            const position = boards.indexOf(view.selected) + 1;
            const count = position ? `${position}/${boards.length}` : boards.length;
            const label = `${t(`leaderboardCycle.${group}`)} ${count} ›`;
            const title = t('leaderboardCycle.next', {
                name: view.tabs[this._next(boards, view.selected)].textContent.trim(),
            });
            if (button.textContent !== label) button.textContent = label;
            if (button.title !== title) button.title = title;
        }
    }

    disable() {
        for (const unregister of this.unregisterHandlers) unregister();
        this.unregisterHandlers = [];
        document.querySelectorAll(`.${CSS_CLASS}`).forEach((el) => el.remove());
        this.initialized = false;
    }
}

const leaderboardCycleButtons = new LeaderboardCycleButtons();

export default {
    name: 'Leaderboard Cycle Buttons',
    initialize: () => leaderboardCycleButtons.initialize(),
    cleanup: () => leaderboardCycleButtons.disable(),
};
