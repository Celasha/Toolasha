import { t } from '../../core/i18n.js';
import { fNum, rankBadge, addColumn, makeColumnSortable } from '../../utils/table-columns.js';
import { translateGameName } from '../../utils/game-i18n.js';

/**
 * Append the enabled rate columns to a members or leaderboard table.
 * @param {HTMLTableElement} tableEl
 * @param {string} cssPrefix
 * @param {Array<{lastXPH:number,lastDayXPH:number}>} stats - In displayed row order
 * @param {number} insertAfter
 * @param {{last?:boolean, daily?:boolean, skipFirst?:boolean, firstRepeats?:number}} [options] - firstRepeats:
 *   index of the row that the first row repeats (-1 for none); the pair takes one place in the ranking
 * @returns {number} Number of columns requested
 */
export function addXPColumns(
    tableEl,
    cssPrefix,
    stats,
    insertAfter,
    { last = true, daily = true, skipFirst = false, firstRepeats = -1 } = {}
) {
    let offset = 0;
    const addRate = (key, name) => {
        const data = stats.map((row) => row[key]);
        const order = data
            .map((_, index) => index)
            .filter((index) => index > 0 || firstRepeats < 0)
            .sort((a, b) => data[b] - data[a]);
        const ranks = [];
        order.forEach((index, rank) => {
            ranks[index] = rank + 1;
        });
        if (firstRepeats > 0) ranks[0] = ranks[firstRepeats];
        addColumn(tableEl, cssPrefix, {
            name,
            insertAfter: insertAfter + offset,
            data,
            format: (v, index) => (!v || v <= 0 ? '' : `${fNum(v)} ${rankBadge(ranks[index])}`),
            makeSortable: true,
            sortId: key,
            skipFirst,
        });
        offset++;
    };
    if (last) addRate('lastXPH', t('guildXpDisplay.lastXph'));
    if (daily) addRate('lastDayXPH', t('guildXpDisplay.lastDayXph'));
    return offset;
}

/**
 * Add XP rates and native rank sorting to a guild or player leaderboard.
 * @param {HTMLTableElement} tableEl
 * @param {string} cssPrefix
 * @param {function(string): {lastXPH:number,lastDayXPH:number}} getStats
 */
export function renderXPLeaderboard(tableEl, cssPrefix, getStats) {
    const containerEl = tableEl.closest('[class*="LeaderboardPanel_content"]');
    if (containerEl) containerEl.style.maxWidth = '1000px';

    const tbodyEl = tableEl.querySelector('tbody');
    if (!tbodyEl) return;

    const rows = Array.from(tbodyEl.children);
    const theadTr = tableEl.querySelector('thead tr');
    if (!theadTr) return;

    const names = rows.map((row) => row.children[1]?.textContent?.trim());
    const stats = names.map((name) => (name ? getStats(name) : { lastXPH: 0, lastDayXPH: 0 }));
    addXPColumns(tableEl, cssPrefix, stats, theadTr.children.length - 1, {
        skipFirst: true,
        firstRepeats: names[0] ? names.indexOf(names[0], 1) : -1,
    });
    // The header label is localized by the game (zh: 排名), so match both languages.
    const rankLabel = translateGameName('leaderboardPanel', 'rank', 'Rank');
    const rankHeader = Array.from(theadTr.children).find(
        (el) => el.textContent.trim() === 'Rank' || el.textContent.trim() === rankLabel
    );
    if (rankHeader && !rankHeader.querySelector('.mwi-col-sort-icon')) {
        makeColumnSortable(rankHeader, {
            sortId: 'rank',
            skipFirst: true,
            valueGetter: (trEl) => {
                const text = trEl.children[0]?.textContent?.replace(/[^\d]/g, '');
                return text ? parseInt(text, 10) : 0;
            },
        });
    }
}
