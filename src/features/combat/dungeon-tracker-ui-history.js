/**
 * Dungeon Tracker UI Run History Display
 * Handles grouping, filtering, and rendering of run history
 */

import { t } from '../../core/i18n.js';
import dungeonTrackerStorage from './dungeon-tracker-storage.js';
import { createDateTimeFormatter } from '../../utils/formatters.js';

// Limit paint invalidation to small blocks without deferring layout to scroll.
const RUN_BATCH_SIZE = 25;
// Above this size even parsing the hidden rows can cause a long task on expansion.
const EAGER_ROW_LIMIT = 500;

class DungeonTrackerUIHistory {
    constructor(state, formatTimeFunc) {
        this.state = state;
        this.formatTime = formatTimeFunc;
        this.observers = new Set();
    }

    /**
     * Group runs by team
     * @param {Array} runs - Array of runs
     * @returns {Array} Grouped runs with stats
     */
    groupByTeam(runs) {
        const groups = {};

        for (const run of runs) {
            const key = run.teamKey || 'Solo';
            if (!groups[key]) {
                groups[key] = {
                    key: key,
                    label: key === 'Solo' ? t('dungeonTrackerUi.soloRunsLabel') : key,
                    runs: [],
                };
            }
            groups[key].runs.push(run);
        }

        // Convert to array and calculate stats
        return Object.values(groups).map((group) => ({
            ...group,
            stats: this.calculateStatsForRuns(group.runs),
        }));
    }

    /**
     * Group runs by dungeon
     * @param {Array} runs - Array of runs
     * @returns {Array} Grouped runs with stats
     */
    groupByDungeon(runs) {
        const groups = {};

        for (const run of runs) {
            const key = run.dungeonName || t('dungeonTrackerUi.unknownDungeonFallback');
            if (!groups[key]) {
                groups[key] = {
                    key: key,
                    label: key,
                    runs: [],
                };
            }
            groups[key].runs.push(run);
        }

        // Convert to array and calculate stats
        return Object.values(groups).map((group) => ({
            ...group,
            stats: this.calculateStatsForRuns(group.runs),
        }));
    }

    /**
     * Calculate stats for a set of runs. Failed/canceled attempts cost real time but aren't
     * clears, so the clear-only stats (avg/fastest/slowest) stay unaffected by them. A cancel is
     * a voluntary withdrawal, not a failure, so failCount/totalAttempts exclude it entirely while
     * avgTimePerAttempt still folds in its time cost.
     * @param {Array} allAttempts - Array of runs (successes + fails/cancels)
     * @returns {Object} Stats object
     */
    calculateStatsForRuns(allAttempts) {
        // A run's duration is untrustworthy only when it's both unvalidated (wall-clock) AND
        // flagged for a sleep/background hibernation gap during tracking - exclude it entirely
        // rather than let it skew avg/fastest/slowest.
        const reliableAttempts = (allAttempts || []).filter((r) => !r.hibernationDetected || r.validated);
        const runs = reliableAttempts.filter((r) => !r.result || r.result === 'success');
        const failedOrCanceledAttempts = reliableAttempts.filter((r) => r.result === 'fail' || r.result === 'cancel');
        const failedAttempts = reliableAttempts.filter((r) => r.result === 'fail');

        if (runs.length === 0) {
            return {
                totalRuns: 0,
                avgTime: 0,
                fastestTime: 0,
                slowestTime: 0,
                avgTimePerAttempt: 0,
                failCount: failedAttempts.length,
                totalAttempts: failedAttempts.length,
            };
        }

        let total = 0;
        let fastestTime = Infinity;
        let slowestTime = -Infinity;
        for (const { duration } of runs) {
            total += duration;
            fastestTime = Math.min(fastestTime, duration);
            slowestTime = Math.max(slowestTime, duration);
        }
        const failedOrCanceledTotal = failedOrCanceledAttempts.reduce((sum, r) => sum + (r.duration || 0), 0);

        return {
            totalRuns: runs.length,
            avgTime: Math.floor(total / runs.length),
            fastestTime,
            slowestTime,
            avgTimePerAttempt: Math.floor((total + failedOrCanceledTotal) / runs.length),
            failCount: failedAttempts.length,
            totalAttempts: runs.length + failedAttempts.length,
        };
    }

    /**
     * Update run history display with grouping and filtering
     * @param {HTMLElement} container - Main container element
     * @param {Array} allRuns - Saved history
     */
    update(container, allRuns) {
        this.cleanup();
        const runList = container.querySelector('#mwi-dt-run-list');
        if (!runList) return;

        try {
            if (allRuns.length === 0) {
                runList.innerHTML = `<div style="color: #888; font-style: italic; text-align: center; padding: 8px;">${t('dungeonTrackerUi.noRunsYet')}</div>`;
                this.updateFilterDropdowns(container, [], []);
                return;
            }

            // Apply filters
            let filteredRuns = allRuns;
            if (this.state.filterDungeon !== 'all') {
                filteredRuns = filteredRuns.filter((r) => r.dungeonName === this.state.filterDungeon);
            }
            if (this.state.filterTeam !== 'all') {
                filteredRuns = filteredRuns.filter((r) => r.teamKey === this.state.filterTeam);
            }

            if (filteredRuns.length === 0) {
                runList.innerHTML = `<div style="color: #888; font-style: italic; text-align: center; padding: 8px;">${t('dungeonTrackerUi.noRunsMatchFilters')}</div>`;
                return;
            }

            // Group runs
            const groups =
                this.state.groupBy === 'team' ? this.groupByTeam(filteredRuns) : this.groupByDungeon(filteredRuns);

            // Render grouped runs
            this.renderGroupedRuns(runList, groups);

            const dungeons = [...new Set(allRuns.map((r) => r.dungeonName).filter(Boolean))].sort();
            const teams = [...new Set(allRuns.map((r) => r.teamKey).filter(Boolean))].sort();
            this.updateFilterDropdowns(container, dungeons, teams);
        } catch (error) {
            console.error('[Dungeon Tracker UI History] Update error:', error);
            runList.innerHTML = `<div style="color: #ff6b6b; text-align: center; padding: 8px;">${t('dungeonTrackerUi.errorLoadingRunHistory')}</div>`;
        }
    }

    /**
     * Update filter dropdown options
     * @param {HTMLElement} container - Main container element
     * @param {Array} dungeons - List of dungeon names
     * @param {Array} teams - List of team keys
     */
    updateFilterDropdowns(container, dungeons, teams) {
        // Update dungeon filter
        const dungeonFilter = container.querySelector('#mwi-dt-filter-dungeon');
        if (dungeonFilter) {
            const currentValue = this.state.filterDungeon;
            dungeonFilter.innerHTML =
                `<option value="all">${t('dungeonTrackerUi.filterDungeonAllOption')}</option>` +
                dungeons.map((dungeon) => `<option value="${dungeon}">${dungeon}</option>`).join('');
            // Restore selection if still valid
            if (dungeons.includes(currentValue)) {
                dungeonFilter.value = currentValue;
            } else {
                this.state.filterDungeon = 'all';
            }
        }

        // Update team filter
        const teamFilter = container.querySelector('#mwi-dt-filter-team');
        if (teamFilter) {
            const currentValue = this.state.filterTeam;
            teamFilter.innerHTML =
                `<option value="all">${t('dungeonTrackerUi.filterTeamAllOption')}</option>` +
                teams.map((team) => `<option value="${team}">${team}</option>`).join('');
            // Restore selection if still valid
            if (teams.includes(currentValue)) {
                teamFilter.value = currentValue;
            } else {
                this.state.filterTeam = 'all';
            }
        }
    }

    /**
     * Render grouped runs
     * @param {HTMLElement} runList - Run list container
     * @param {Array} groups - Grouped runs with stats
     */
    renderGroupedRuns(runList, groups) {
        let html = '';

        for (const group of groups) {
            const avgTime = this.formatTime(group.stats.avgTime);
            const bestTime = this.formatTime(group.stats.fastestTime);
            const worstTime = this.formatTime(group.stats.slowestTime);
            const avgPerAttempt = this.formatTime(group.stats.avgTimePerAttempt);

            // Check if this group is expanded
            const isExpanded = this.state.expandedGroups.has(group.label);
            const displayStyle = isExpanded ? 'block' : 'none';
            const toggleIcon = isExpanded ? '▲' : '▼';

            html += `
                <div class="mwi-dt-group" style="
                    margin-bottom: 8px;
                    border: 1px solid #444;
                    border-radius: 4px;
                    padding: 8px;
                ">
                    <div style="
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 6px;
                        cursor: pointer;
                    " class="mwi-dt-group-header" data-group-label="${group.label}">
                        <div style="flex: 1;">
                            <div style="font-weight: bold; color: #4a9eff; margin-bottom: 2px;">
                                ${group.label}
                            </div>
                            <div style="font-size: 10px; color: #aaa;">
                                ${t('dungeonTrackerUi.groupStatsSummary', {
                                    totalRuns: group.stats.totalRuns,
                                    avgTime,
                                    avgPerAttempt,
                                    bestTime,
                                    worstTime,
                                    failCount: group.stats.failCount,
                                })}
                            </div>
                        </div>
                        <span class="mwi-dt-group-toggle" style="color: #aaa; font-size: 10px;">${toggleIcon}</span>
                    </div>
                    <div class="mwi-dt-group-runs" style="
                        display: ${displayStyle};
                        border-top: 1px solid #444;
                        padding-top: 6px;
                        margin-top: 4px;
                    "></div>
                </div>
            `;
        }

        runList.innerHTML = html;

        runList.querySelectorAll('.mwi-dt-group-header').forEach((header, index) => {
            const groupLabel = header.dataset.groupLabel;
            const runsDiv = header.nextElementSibling;
            const runs = groups[index].runs;
            if (runsDiv.style.display !== 'none') this.mountGroup(runList, runsDiv, runs);

            header.addEventListener('click', () => {
                const toggle = header.querySelector('.mwi-dt-group-toggle');
                if (runsDiv.style.display === 'none') {
                    if (!runsDiv.childElementCount) this.mountGroup(runList, runsDiv, runs);
                    runsDiv.style.display = 'block';
                    toggle.textContent = '▲';
                    this.state.expandedGroups.add(groupLabel);
                } else {
                    runsDiv.style.display = 'none';
                    toggle.textContent = '▼';
                    this.state.expandedGroups.delete(groupLabel);
                }
            });

            // One listener covers all rows, including a group opened after the last refresh.
            runsDiv.addEventListener('click', async (event) => {
                const button = event.target.closest('.mwi-dt-delete-run');
                if (!button) return;
                await dungeonTrackerStorage.deleteRunByTimestamp(
                    button.closest('[data-run-timestamp]').dataset.runTimestamp
                );
                this.onDeleteCallback?.();
            });
        });
    }

    /**
     * Keep the full scrollbar range from the first render. Reserve a block for
     * each batch so jumping to the oldest run never depends on scrolling past
     * earlier rows. Small histories keep native find-in-page across the group.
     */
    mountGroup(runList, container, runs) {
        const lazy = runs.length > EAGER_ROW_LIMIT && typeof IntersectionObserver === 'function';
        // Insert one subtree. The shared page observer sees one addition even
        // when a user opens hundreds of rows at once.
        const formatDate = createDateTimeFormatter();
        let html = '<div>';
        for (let start = 0; start < runs.length; start += RUN_BATCH_SIZE) {
            const end = Math.min(start + RUN_BATCH_SIZE, runs.length);
            if (lazy && start > 0) {
                // 17px line, 4px padding above and below, 1px divider.
                const height = (end - start) * 26;
                html += `<div class="mwi-dt-block" data-start="${start}" style="height: ${height}px"></div>`;
            } else {
                html += `<div class="mwi-dt-block">${this.renderRunList(runs, start, end, formatDate)}</div>`;
            }
        }
        container.innerHTML = html + '</div>';
        if (!lazy) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (!this.observers.has(observer)) return;
                for (const { target, isIntersecting } of entries) {
                    if (!isIntersecting || !target.hasAttribute('data-start')) continue;
                    observer.unobserve(target);
                    const start = Number(target.dataset.start);
                    target.removeAttribute('data-start');
                    target.style.height = '';
                    target.innerHTML = this.renderRunList(runs, start, Math.min(start + RUN_BATCH_SIZE, runs.length));
                }
            },
            { root: runList, rootMargin: '200px 0px' }
        );
        this.observers.add(observer);
        for (const block of container.querySelectorAll('[data-start]')) observer.observe(block);
    }

    cleanup() {
        for (const observer of this.observers) observer.disconnect();
        this.observers.clear();
    }

    /**
     * Render individual run list
     * @param {Array} runs - Array of runs
     * @param {number} start - First index
     * @param {number} end - Exclusive end
     * @param {Function} [formatDate] Shared formatter for blocks mounted together
     * @returns {string} HTML for run list
     */
    renderRunList(runs, start, end, formatDate = createDateTimeFormatter()) {
        const deleteTitle = t('dungeonTrackerUi.deleteRunButtonTitle');
        // The fixed-size button floats before the text so even wrapped names can
        // flow around it, without a separate formatting context for every row.
        const button = `<button type="button" class="mwi-dt-delete-run" title="${deleteTitle}" aria-label="${deleteTitle}"></button>`;
        let html = '';
        for (let index = start; index < end; index++) {
            const run = runs[index];
            const dateTime = formatDate(new Date(run.timestamp));
            const dungeonLabel = run.dungeonName || t('dungeonTrackerUi.unknownDungeonFallback');
            let badge = '';
            if (run.result === 'fail') {
                badge = `<b class="mwi-dt-fail">${t('dungeonTrackerUi.resultFailedBadge')}</b> `;
            } else if (run.result === 'cancel') {
                badge = `<b class="mwi-dt-cancel">${t('dungeonTrackerUi.resultCanceledBadge')}</b> `;
            }
            const duration = this.formatTime(run.duration);
            const time = badge ? badge + duration : `<span class="mwi-dt-duration">${duration}</span>`;
            // Native tab stops separate the fields without a flex layout per row.
            html +=
                `<div class="mwi-dt-row" data-run-timestamp="${run.timestamp}">${button}#${runs.length - index}\t` +
                `${time} (${dateTime})\t${dungeonLabel}</div>`;
        }
        return html;
    }

    /**
     * Set callback for when a run is deleted
     * @param {Function} callback - Callback function
     */
    onDelete(callback) {
        this.onDeleteCallback = callback;
    }
}

export default DungeonTrackerUIHistory;
