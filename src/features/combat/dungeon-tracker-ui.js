/**
 * Dungeon Tracker UI Core
 * Main orchestrator for dungeon tracker UI display
 * Coordinates state, chart, history, and interaction modules
 */

import dungeonTracker from './dungeon-tracker.js';
import dungeonTrackerStorage from './dungeon-tracker-storage.js';
import dungeonTrackerChatAnnotations from './dungeon-tracker-chat-annotations.js';
import dungeonTrackerUIState from './dungeon-tracker-ui-state.js';
import DungeonTrackerUIChart from './dungeon-tracker-ui-chart.js';
import DungeonTrackerUIHistory from './dungeon-tracker-ui-history.js';
import DungeonTrackerUIInteractions from './dungeon-tracker-ui-interactions.js';
import dataManager from '../../core/data-manager.js';
import config from '../../core/config.js';
import i18n, { t } from '../../core/i18n.js';
import { estimateKeyRunway, selectKeyClears } from './dungeon-key-runway.js';
import { timeReadableCompact } from '../../utils/formatters.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { registerFloatingPanel, unregisterFloatingPanel } from '../../utils/panel-z-index.js';
import { getActionName } from '../../utils/game-i18n.js';

class DungeonTrackerUI {
    constructor() {
        this.container = null;
        this.progress = null;
        this.updateInterval = null;
        this.isInitialized = false; // Guard against multiple initializations
        this.timerRegistry = createTimerRegistry();
        this.isChartDirty = true;
        this.chartRenderRequest = null;
        this.historyRefreshRequest = null;

        // Module references (initialized in initialize())
        this.state = dungeonTrackerUIState;
        this.chart = null;
        this.history = null;
        this.interactions = null;

        // Callback references for cleanup
        this.dungeonUpdateHandler = null;
    }

    /**
     * Initialize UI
     */
    async initialize() {
        // Prevent multiple initializations (memory leak protection)
        if (this.isInitialized) {
            console.warn('[Toolasha Dungeon Tracker UI] Already initialized, skipping duplicate initialization');
            return;
        }
        this.isInitialized = true;

        // Load saved state
        await this.state.load();

        this.chart = new DungeonTrackerUIChart(this.state);
        this.history = new DungeonTrackerUIHistory(this.state, this.formatTime.bind(this));
        this.interactions = new DungeonTrackerUIInteractions(this.state, this.chart, this.history);

        // Set up history delete callback
        this.history.onDelete(() => this.refreshHistoryAndChart());

        this.createUI();

        // Store callback reference for cleanup
        this.dungeonUpdateHandler = (currentRun, completedRun) => {
            // Failed and canceled runs may end without a completion event.
            if (completedRun || !currentRun) this.isChartDirty = true;

            if (completedRun) {
                // Dungeon completed - trigger chat annotation update regardless of UI setting
                const annotateTimeout = setTimeout(() => dungeonTrackerChatAnnotations.annotateAllMessages(), 200);
                this.timerRegistry.registerTimeout(annotateTimeout);
            }

            if (completedRun || !currentRun || !config.isFeatureEnabled('dungeonTrackerUI')) {
                this.hide();
                return;
            }

            this.show();
            this.update(currentRun);
        };

        // Register for dungeon tracker updates
        dungeonTracker.onUpdate(this.dungeonUpdateHandler);

        // Start update loop (updates current wave time every second)
        this.startUpdateLoop();
    }

    /**
     * Create UI elements
     */
    createUI() {
        // Create container
        this.container = document.createElement('div');
        this.container.id = 'mwi-dungeon-tracker';
        this.container.style.display = 'none';

        // Apply saved position or default
        this.state.updatePosition(this.container);

        // Add HTML structure
        this.container.innerHTML = `
            <div id="mwi-dt-inner" style="overflow: hidden; border-radius: 6px;">
            <div id="mwi-dt-header" style="
                background: #2d3748;
                border-radius: 6px 6px 0 0;
                cursor: move;
                user-select: none;
            ">
                <!-- Header Line 1: Dungeon Name + Current Time + Wave -->
                <div style="
                    display: flex;
                    align-items: center;
                    padding: 6px 10px;
                ">
                    <div style="flex: 1; min-width: 0;">
                        <span id="mwi-dt-dungeon-name" style="font-weight: bold; font-size: 14px; color: #4a9eff; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${t('dungeonTrackerUi.loadingPlaceholder')}
                        </span>
                    </div>
                    <div style="flex: 0; padding: 0 10px; white-space: nowrap;">
                        <span id="mwi-dt-time-label" style="font-size: 12px; color: #aaa;" title="${t('dungeonTrackerUi.elapsedTooltip')}">${t('dungeonTrackerUi.elapsedLabel')}</span>
                        <span id="mwi-dt-current-time" style="font-size: 13px; color: #fff; font-weight: bold;">
                            00:00
                        </span>
                    </div>
                    <div style="flex: 1; min-width: 0; display: flex; gap: 8px; align-items: center; justify-content: flex-end; overflow: hidden;">
                        <span id="mwi-dt-wave-counter" style="font-size: 13px; color: #aaa; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${t('dungeonTrackerUi.waveCounter', { current: 1, max: 50 })}
                        </span>
                        <button id="mwi-dt-collapse-btn" style="
                            background: none;
                            border: none;
                            color: #aaa;
                            cursor: pointer;
                            font-size: 16px;
                            padding: 0 4px;
                            line-height: 1;
                            flex-shrink: 0;
                        " title="${t('dungeonTrackerUi.collapseExpandTooltip')}">▼</button>
                    </div>
                </div>

                <!-- Header Line 2: Stats (always visible) -->
                <div id="mwi-dt-header-stats" style="
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: center;
                    align-items: center;
                    padding: 4px 10px 6px 10px;
                    font-size: 12px;
                    color: #ccc;
                    gap: 12px;
                ">
                    <span>${t('dungeonTrackerUi.headerLastRunLabel')}<span id="mwi-dt-header-last" style="color: #fff; font-weight: bold;">--:--</span></span>
                    <span>| ${t('dungeonTrackerUi.headerAvgClearLabel')}<span id="mwi-dt-header-avg" style="color: #fff; font-weight: bold;">--:--</span></span>
                    <span>| ${t('dungeonTrackerUi.headerRunsLabel')}<span id="mwi-dt-header-runs" style="color: #fff; font-weight: bold;">0</span></span>
                    <span>| ${t('dungeonTrackerUi.headerKeysLabel')}<span id="mwi-dt-header-keys" style="color: #fff; font-weight: bold;">0</span><span id="mwi-dt-header-keys-runway" style="color: #aaa;"></span></span>
                </div>
            </div>

            <div id="mwi-dt-content" style="padding: 12px 20px; display: flex; flex-direction: column; gap: 12px;">
                <!-- Progress bar -->
                <div>
                    <div style="background: #333; border-radius: 4px; height: 20px; position: relative; overflow: hidden;">
                        <div id="mwi-dt-progress-bar" style="
                            background: linear-gradient(90deg, #4a9eff 0%, #6eb5ff 100%);
                            height: 100%;
                            transform: scaleX(0);
                            transform-origin: left;
                            transition: transform 0.3s ease;
                        "></div>
                        <div style="
                            position: absolute;
                            top: 0;
                            left: 0;
                            right: 0;
                            bottom: 0;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            font-size: 11px;
                            font-weight: bold;
                            text-shadow: 0 1px 2px rgba(0,0,0,0.8);
                        " id="mwi-dt-progress-text">0%</div>
                    </div>
                </div>

                <!-- Run-level stats (2x3 grid) -->
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 11px; color: #ccc; padding-top: 4px; border-top: 1px solid #444;">
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statAvgClear')}</div>
                        <div id="mwi-dt-avg-time" style="color: #fff; font-weight: bold;">--:--</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statLastRun')}</div>
                        <div id="mwi-dt-last-time" style="color: #fff; font-weight: bold;">--:--</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statFastestRun')}</div>
                        <div id="mwi-dt-fastest-time" style="color: #5fda5f; font-weight: bold;">--:--</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statSlowestRun')}</div>
                        <div id="mwi-dt-slowest-time" style="color: #ff6b6b; font-weight: bold;">--:--</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statAvgPerAttempt')}</div>
                        <div id="mwi-dt-avg-per-attempt" style="color: #fff; font-weight: bold;">--:--</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa; font-size: 10px;">${t('dungeonTrackerUi.statFailRate')}</div>
                        <div id="mwi-dt-fail-rate" style="color: #ffb84d; font-weight: bold;">--</div>
                    </div>
                </div>

                <!-- Keys section (collapsible placeholder) -->
                <div id="mwi-dt-keys-section" style="padding-top: 8px; border-top: 1px solid #444;">
                    <div id="mwi-dt-keys-header" style="
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        cursor: pointer;
                        padding: 4px 0;
                        font-size: 12px;
                        color: #ccc;
                    ">
                        <span>${t('dungeonTrackerUi.headerKeysLabel')}<span id="mwi-dt-character-name">${t(
                            'dungeonTrackerUi.loadingPlaceholder'
                        )}</span> (<span id="mwi-dt-self-keys">0</span>)</span>
                        <span id="mwi-dt-keys-toggle" style="font-size: 10px;">▼</span>
                    </div>
                    <div id="mwi-dt-keys-list" style="
                        display: none;
                        padding: 8px 0;
                        font-size: 11px;
                        color: #ccc;
                    ">
                        <!-- Keys will be populated dynamically -->
                    </div>
                </div>

                <!-- Run history section (unified with grouping/filtering) -->
                <div style="padding-top: 8px; border-top: 1px solid #444;">
                    <div id="mwi-dt-run-history-header" style="
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        cursor: pointer;
                        padding: 4px 0;
                        margin-bottom: 8px;
                    ">
                        <span style="font-size: 12px; font-weight: bold; color: #ccc;">${t(
                            'dungeonTrackerUi.runHistoryLabel'
                        )} <span id="mwi-dt-run-history-toggle" style="font-size: 10px;">▼</span></span>
                        <div style="display: flex; gap: 4px;">
                            <button id="mwi-dt-backfill-btn" style="
                                background: none;
                                border: 1px solid #4a9eff;
                                color: #4a9eff;
                                cursor: pointer;
                                font-size: 11px;
                                padding: 2px 8px;
                                border-radius: 3px;
                                font-weight: bold;
                            " title="${t('dungeonTrackerUi.backfillButtonTooltip')}">${t(
                                'dungeonTrackerUi.backfillButtonLabel'
                            )}</button>
                            <button id="mwi-dt-clear-all" style="
                                background: none;
                                border: 1px solid #ff6b6b;
                                color: #ff6b6b;
                                cursor: pointer;
                                font-size: 11px;
                                padding: 2px 8px;
                                border-radius: 3px;
                                font-weight: bold;
                            " title="${t('dungeonTrackerUi.clearButtonTooltip')}">${t(
                                'dungeonTrackerUi.clearButtonLabel'
                            )}</button>
                        </div>
                    </div>

                    <!-- Grouping and filtering controls -->
                    <div id="mwi-dt-controls" style="
                        display: none;
                        padding: 8px 0;
                        font-size: 11px;
                        color: #ccc;
                        border-bottom: 1px solid #444;
                        margin-bottom: 8px;
                    ">
                        <div style="margin-bottom: 6px;">
                            <label style="margin-right: 6px;">${t('dungeonTrackerUi.groupByLabel')}</label>
                            <select id="mwi-dt-group-by" style="
                                background: #333;
                                color: #fff;
                                border: 1px solid #555;
                                border-radius: 3px;
                                padding: 2px 4px;
                                font-size: 11px;
                            ">
                                <option value="team">${t('dungeonTrackerUi.groupByTeamOption')}</option>
                                <option value="dungeon">${t('dungeonTrackerUi.groupByDungeonOption')}</option>
                            </select>
                        </div>
                        <div style="display: flex; gap: 12px;">
                            <div>
                                <label style="margin-right: 6px;">${t('dungeonTrackerUi.filterDungeonLabel')}</label>
                                <select id="mwi-dt-filter-dungeon" style="
                                    background: #333;
                                    color: #fff;
                                    border: 1px solid #555;
                                    border-radius: 3px;
                                    padding: 2px 4px;
                                    font-size: 11px;
                                    min-width: 100px;
                                ">
                                    <option value="all">${t('dungeonTrackerUi.filterDungeonAllOption')}</option>
                                </select>
                            </div>
                            <div>
                                <label style="margin-right: 6px;">${t('dungeonTrackerUi.filterTeamLabel')}</label>
                                <select id="mwi-dt-filter-team" style="
                                    background: #333;
                                    color: #fff;
                                    border: 1px solid #555;
                                    border-radius: 3px;
                                    padding: 2px 4px;
                                    font-size: 11px;
                                    min-width: 100px;
                                ">
                                    <option value="all">${t('dungeonTrackerUi.filterTeamAllOption')}</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <style>
                        #mwi-dt-run-list .mwi-dt-block { contain: paint; }
                        #mwi-dt-run-list .mwi-dt-row {
                            padding: 4px 0;
                            border-bottom: 1px solid #333;
                            font-size: 10px;
                            color: #aaa;
                            line-height: 17px;
                            white-space: pre-wrap;
                            overflow-wrap: anywhere;
                            tab-size: 5em;
                        }
                        #mwi-dt-run-list .mwi-dt-duration { color: #fff; }
                        #mwi-dt-run-list .mwi-dt-fail { font-size: 9px; color: #ff6b6b; }
                        #mwi-dt-run-list .mwi-dt-cancel { font-size: 9px; color: #ffd700; }
                        #mwi-dt-run-list .mwi-dt-delete-run {
                            float: right;
                            margin-left: 6px;
                            appearance: none;
                            box-sizing: border-box;
                            width: 18px;
                            height: 17px;
                            padding: 0;
                            background: center no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Cpath d='M2 2L8 8M8 2L2 8' stroke='%23ff6b6b' stroke-width='1.5'/%3E%3C/svg%3E");
                            border: 1px solid #ff6b6b;
                            cursor: pointer;
                            border-radius: 2px;
                        }
                        @media (forced-colors: active) {
                            #mwi-dt-run-list .mwi-dt-delete-run { background: none; }
                            #mwi-dt-run-list .mwi-dt-delete-run::after { content: '✕'; }
                        }
                    </style>
                    <div id="mwi-dt-run-list" style="
                        display: none;
                        max-height: 200px;
                        overflow-y: auto;
                        font-size: 11px;
                        color: #ccc;
                    ">
                        <!-- Run list populated dynamically -->
                        <div style="color: #888; font-style: italic; text-align: center; padding: 8px;">${t(
                            'dungeonTrackerUi.noRunsYet'
                        )}</div>
                    </div>
                </div>

                <!-- Run Chart section (collapsible) -->
                <div style="padding-top: 8px; border-top: 1px solid #444;">
                    <div id="mwi-dt-chart-header" style="
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        cursor: pointer;
                        padding: 4px 0;
                        margin-bottom: 8px;
                    ">
                        <span style="font-size: 12px; font-weight: bold; color: #ccc;">${t(
                            'dungeonTrackerUi.runChartLabel'
                        )} <span id="mwi-dt-chart-toggle" style="font-size: 10px;">▼</span></span>
                        <button id="mwi-dt-chart-popout-btn" style="
                            background: none;
                            border: 1px solid #4a9eff;
                            color: #4a9eff;
                            cursor: pointer;
                            font-size: 11px;
                            padding: 2px 8px;
                            border-radius: 3px;
                            font-weight: bold;
                        " title="${t('dungeonTrackerUi.popoutButtonTooltip')}">${t(
                            'dungeonTrackerUi.popoutButtonLabel'
                        )}</button>
                    </div>
                    <div id="mwi-dt-chart-container" style="
                        display: block;
                        height: 300px;
                        position: relative;
                    ">
                        <canvas id="mwi-dt-chart-canvas"></canvas>
                    </div>
                </div>
            </div>
            </div>

            <div id="mwi-dt-resize-handle" style="
                position: absolute;
                bottom: 0;
                right: 0;
                width: 16px;
                height: 16px;
                cursor: ew-resize;
                z-index: 1;
                display: flex;
                align-items: flex-end;
                justify-content: flex-end;
                padding: 2px;
                box-sizing: border-box;
                border-radius: 0 0 6px 0;
            " title="${t('dungeonTrackerUi.resizeHandleTooltip')}">
                <svg width="10" height="10" viewBox="0 0 10 10" style="pointer-events: none; opacity: 0.6;">
                    <path d="M9 1 L1 9 M9 5 L5 9" stroke="#4a9eff" stroke-width="1.5" fill="none" stroke-linecap="round"/>
                </svg>
            </div>
        `;

        // These nodes stay mounted for the panel's lifetime. Looking them up on every tick
        // scans the same container as the potentially very long run history.
        this.progress = {
            dungeonName: this.container.querySelector('#mwi-dt-dungeon-name'),
            waveCounter: this.container.querySelector('#mwi-dt-wave-counter'),
            currentTime: this.container.querySelector('#mwi-dt-current-time'),
            timeLabel: this.container.querySelector('#mwi-dt-time-label'),
            progressBar: this.container.querySelector('#mwi-dt-progress-bar'),
            progressText: this.container.querySelector('#mwi-dt-progress-text'),
            characterName: this.container.querySelector('#mwi-dt-character-name'),
            headerKeys: this.container.querySelector('#mwi-dt-header-keys'),
            runway: this.container.querySelector('#mwi-dt-header-keys-runway'),
            selfKeys: this.container.querySelector('#mwi-dt-self-keys'),
            keysList: this.container.querySelector('#mwi-dt-keys-list'),
        };

        // Add to page
        document.body.appendChild(this.container);
        registerFloatingPanel(this.container);

        // Setup all interactions with callbacks
        this.interactions.setupAll(this.container, {
            onHistoryChange: () => this.refreshHistoryAndChart(),
            onChartExpand: () => this.updateChart(),
            onPanelExpand: () => this.renderPendingChart(),
        });

        // Apply initial states
        this.interactions.applyInitialStates();
    }

    /**
     * Update UI with current run data
     * @param {Object} run - Current run state
     */
    async update(run) {
        this.updateProgress(run);
        await this.updateRunHistory(run, { skipUnchanged: true });
    }

    /**
     * Update live run fields without reading history.
     * @param {Object} run - Current run state
     */
    updateProgress(run) {
        if (!run || !this.isVisible()) return;

        const { dungeonName, waveCounter, currentTime, timeLabel, progressBar, progressText } = this.progress;
        const name =
            run.dungeonName && run.tier !== null
                ? t('dungeonTrackerUi.dungeonNameWithTier', {
                      name: getActionName(run.dungeonHrid, run.dungeonName),
                      tier: run.tier,
                  })
                : t('dungeonTrackerUi.dungeonLoading');
        if (dungeonName.textContent !== name) dungeonName.textContent = name;

        if (run.maxWaves) {
            const wave = t('dungeonTrackerUi.waveCounter', { current: run.currentWave, max: run.maxWaves });
            if (waveCounter.textContent !== wave) waveCounter.textContent = wave;
            const percent = Math.round((run.currentWave / run.maxWaves) * 100);
            if (progressText.textContent !== `${percent}%`) {
                progressBar.style.transform = `scaleX(${percent / 100})`;
                progressText.textContent = `${percent}%`;
            }
        }

        if (run.totalElapsed !== undefined) {
            const time = this.formatTime(run.totalElapsed);
            if (currentTime.textContent !== time) currentTime.textContent = time;
        }

        const hibernated = run.hibernationDetected ?? dungeonTracker.hibernationDetected;
        const label = hibernated ? t('dungeonTrackerUi.chatLabel') : t('dungeonTrackerUi.elapsedLabel');
        const title = hibernated ? t('dungeonTrackerUi.chatTooltip') : t('dungeonTrackerUi.elapsedTooltip');
        if (timeLabel.textContent !== label) timeLabel.textContent = label;
        if (timeLabel.title !== title) timeLabel.title = title;
    }

    /**
     * Update the historical totals only when the runs or filters change.
     * @param {Array} allRuns - Saved history
     */
    updateStats(allRuns) {
        const { filterDungeon, filterTeam } = this.state;
        let totalRuns = 0;
        let failCount = 0;
        let total = 0;
        let failedOrCanceledTotal = 0;
        let fastestTime = Infinity;
        let slowestTime = -Infinity;
        let lastRunTime = 0;
        let latestTimestamp = -Infinity;
        for (const attempt of allRuns) {
            if (filterDungeon !== 'all' && attempt.dungeonName !== filterDungeon) continue;
            if (filterTeam !== 'all' && attempt.teamKey !== filterTeam) continue;
            if (attempt.hibernationDetected && !attempt.validated) continue;

            const duration = attempt.duration || attempt.totalTime || 0;
            if (!attempt.result || attempt.result === 'success') {
                totalRuns++;
                total += duration;
                fastestTime = Math.min(fastestTime, duration);
                slowestTime = Math.max(slowestTime, duration);
                const timestamp =
                    typeof attempt.timestamp === 'number' ? attempt.timestamp : Date.parse(attempt.timestamp);
                if (timestamp > latestTimestamp) {
                    latestTimestamp = timestamp;
                    lastRunTime = duration;
                }
            } else if (attempt.result === 'fail' || attempt.result === 'cancel') {
                // Cancels cost time but aren't failures.
                failedOrCanceledTotal += duration;
                if (attempt.result === 'fail') failCount++;
            }
        }
        const stats = {
            totalRuns,
            avgTime: totalRuns ? Math.floor(total / totalRuns) : 0,
            fastestTime: totalRuns ? fastestTime : 0,
            slowestTime: totalRuns ? slowestTime : 0,
            avgTimePerAttempt: totalRuns ? Math.floor((total + failedOrCanceledTotal) / totalRuns) : 0,
            failCount,
            failRate: failCount / (totalRuns + failCount || 1),
        };

        // Update header stats (always visible)
        const headerLast = this.container.querySelector('#mwi-dt-header-last');
        if (headerLast) {
            headerLast.textContent = lastRunTime > 0 ? this.formatTime(lastRunTime) : '--:--';
        }

        const headerAvg = this.container.querySelector('#mwi-dt-header-avg');
        if (headerAvg) {
            headerAvg.textContent = stats.avgTime > 0 ? this.formatTime(stats.avgTime) : '--:--';
        }

        const headerRuns = this.container.querySelector('#mwi-dt-header-runs');
        if (headerRuns) {
            headerRuns.textContent = stats.totalRuns.toString();
        }

        // Update run-level stats in content area (2x2 grid)
        const avgTime = this.container.querySelector('#mwi-dt-avg-time');
        if (avgTime) {
            avgTime.textContent = stats.avgTime > 0 ? this.formatTime(stats.avgTime) : '--:--';
        }

        const lastTime = this.container.querySelector('#mwi-dt-last-time');
        if (lastTime) {
            lastTime.textContent = lastRunTime > 0 ? this.formatTime(lastRunTime) : '--:--';
        }

        const fastestTimeElement = this.container.querySelector('#mwi-dt-fastest-time');
        if (fastestTimeElement) {
            fastestTimeElement.textContent = stats.fastestTime > 0 ? this.formatTime(stats.fastestTime) : '--:--';
        }

        const slowestTimeElement = this.container.querySelector('#mwi-dt-slowest-time');
        if (slowestTimeElement) {
            slowestTimeElement.textContent = stats.slowestTime > 0 ? this.formatTime(stats.slowestTime) : '--:--';
        }

        const avgPerAttempt = this.container.querySelector('#mwi-dt-avg-per-attempt');
        if (avgPerAttempt) {
            avgPerAttempt.textContent =
                stats.avgTimePerAttempt > 0 ? this.formatTime(stats.avgTimePerAttempt) : '--:--';
        }

        const failRate = this.container.querySelector('#mwi-dt-fail-rate');
        if (failRate) {
            failRate.textContent =
                stats.totalRuns + stats.failCount > 0 ? `${Math.round(stats.failRate * 100)}%` : '--';
        }
    }

    /**
     * A party or key update doesn't change any saved rows. Reuse the clear pace
     * until the dungeon, party or history changes, even when keys reach zero.
     * @param {Object} request - Current history snapshot and latest run
     */
    updateRunKeys(request) {
        const { run, allRuns } = request;
        const keyCountsMap = run.keyCountsMap || {};
        const characterName =
            dataManager.characterData?.character?.name ||
            Object.keys(keyCountsMap)[0] ||
            t('dungeonTrackerUi.characterNameFallback');
        const team = dungeonTrackerStorage.getTeamKey(Object.keys(keyCountsMap));
        const partyChanged = request.team !== team || request.characterName !== characterName;
        if (partyChanged || request.dungeonName !== run.dungeonName) {
            request.team = team;
            request.characterName = characterName;
            request.dungeonName = run.dungeonName;
            request.pace = estimateKeyRunway(selectKeyClears(allRuns, run.dungeonName, team), 1);
        }

        const { characterName: name, headerKeys, runway, selfKeys, keysList } = this.progress;
        const currentKeys = keyCountsMap[characterName] || 0;
        if (name.textContent !== characterName) name.textContent = characterName;
        const formatted = currentKeys.toLocaleString();
        if (headerKeys.textContent !== formatted) headerKeys.textContent = formatted;
        if (selfKeys.textContent !== String(currentKeys)) selfKeys.textContent = String(currentKeys);

        // Estimate only from the active dungeon and party, independent of the history filters.
        const { pace } = request;
        const estimate = pace && currentKeys > 0 ? ` (~${timeReadableCompact(pace.seconds * currentKeys)})` : '';
        if (runway.textContent !== estimate) {
            runway.textContent = estimate;
        }
        const title = estimate ? t('dungeonTrackerUi.keysRunwayTooltip', { count: pace.sampleSize }) : '';
        if (runway.title !== title) runway.title = title;

        if (!partyChanged) {
            for (const [player, element] of request.keyRows) {
                const count = keyCountsMap[player].toLocaleString();
                if (element.textContent !== count) element.textContent = count;
            }
            return;
        }

        request.keyRows = new Map();
        keysList.replaceChildren();
        // Get all players sorted (current character first, then alphabetically)
        const playerNames = Object.keys(keyCountsMap).sort((a, b) => {
            if (a === characterName) return -1;
            if (b === characterName) return 1;
            return a.localeCompare(b);
        });

        if (playerNames.length === 0) {
            keysList.innerHTML = `<div style="color: #888; font-style: italic; text-align: center; padding: 8px;">${t(
                'dungeonTrackerUi.noKeyDataYet'
            )}</div>`;
            return;
        }

        // Build player list HTML
        playerNames.forEach((playerName) => {
            const keyCount = keyCountsMap[playerName];
            const isCurrentPlayer = playerName === characterName;

            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.alignItems = 'center';
            row.style.padding = '4px 8px';
            row.style.borderBottom = '1px solid #333';

            const nameSpan = document.createElement('span');
            nameSpan.textContent = playerName;
            nameSpan.style.color = isCurrentPlayer ? '#4a9eff' : '#ccc';
            nameSpan.style.fontWeight = isCurrentPlayer ? 'bold' : 'normal';

            const keyCountSpan = document.createElement('span');
            keyCountSpan.textContent = keyCount.toLocaleString();
            keyCountSpan.style.color = '#fff';
            keyCountSpan.style.fontWeight = 'bold';

            request.keyRows.set(playerName, keyCountSpan);
            row.appendChild(nameSpan);
            row.appendChild(keyCountSpan);
            keysList.appendChild(row);
        });
    }

    /**
     * Refresh historical stats and the run list from one storage read.
     * @param {Object} [run] - Current run state, if already available
     * @param {Object} [options]
     * @param {boolean} [options.skipUnchanged] - Reuse pending or rendered history on a wave update
     */
    async updateRunHistory(run = dungeonTracker.getCurrentRun(), { skipUnchanged = false } = {}) {
        if (!this.isVisible()) return;

        // The list and stats depend on saved data, filters and formatting. Live
        // party data can change while a read is pending or a player is scrolling.
        const signature = JSON.stringify([
            dungeonTrackerStorage.getRunsKey(),
            dungeonTrackerStorage.historyRevision,
            Boolean(run),
            this.state.filterDungeon,
            this.state.filterTeam,
            this.state.groupBy,
            i18n.getLocale(),
            config.getSettingValue('market_listingDateFormat'),
            config.getSettingValue('market_listingTimeFormat'),
        ]);
        const keys = JSON.stringify([dataManager.characterData?.character?.name, run?.dungeonName, run?.keyCountsMap]);
        const current = this.historyRefreshRequest;
        if (skipUnchanged && signature === current?.signature) {
            if (run && keys !== current.keys) {
                current.run = run;
                current.keys = keys;
                if (current.allRuns) this.updateRunKeys(current);
            }
            return;
        }

        const request = { signature, keys, run };
        this.historyRefreshRequest = request;
        try {
            const allRuns = await dungeonTrackerStorage.getAllRuns();
            if (this.historyRefreshRequest !== request || !this.isVisible()) return;
            this.history.update(this.container, allRuns);
            request.allRuns = allRuns;
            if (request.run) {
                this.updateStats(allRuns);
                this.updateRunKeys(request);
            }
        } catch (error) {
            if (this.historyRefreshRequest === request) this.historyRefreshRequest = null;
            console.error('[Dungeon Tracker UI] History refresh failed:', error);
        }
    }

    /**
     * Refresh stats, history, and the chart after the data or filters change.
     */
    async refreshHistoryAndChart() {
        const container = this.container;
        await this.updateRunHistory();
        if (container === this.container) await this.updateChart();
    }

    /**
     * Invalidate the chart and update it if visible.
     */
    updateChart() {
        this.isChartDirty = true;
        return this.renderPendingChart();
    }

    isVisible() {
        return this.container && this.container.style.display !== 'none';
    }

    canRenderChart() {
        return this.isVisible() && !this.state.isCollapsed && this.state.isChartExpanded;
    }

    /**
     * Render only when the panel and chart are both open, including after the async storage read.
     */
    async renderPendingChart() {
        if (!this.isChartDirty || !this.canRenderChart()) return;

        const request = {};
        this.chartRenderRequest = request;
        this.isChartDirty = false;
        try {
            await this.chart.render(this.container, () => this.chartRenderRequest === request && this.canRenderChart());
        } catch (error) {
            if (this.chartRenderRequest === request) this.isChartDirty = true;
            console.error('[Dungeon Tracker UI] Chart render failed:', error);
        } finally {
            if (this.chartRenderRequest === request) {
                this.chartRenderRequest = null;
                if (!this.canRenderChart()) this.isChartDirty = true;
            }
        }
    }

    /**
     * Show the UI and render a pending chart once it can be seen.
     */
    show() {
        if (this.container) {
            if (this.container.style.display !== 'block') this.container.style.display = 'block';
            this.renderPendingChart();
        }
    }

    /**
     * Hide the UI
     */
    hide() {
        this.historyRefreshRequest = null;
        if (this.container) {
            this.container.style.display = 'none';
        }
    }

    /**
     * Start the update loop (updates current wave time every second)
     */
    startUpdateLoop() {
        // Clear existing interval
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }

        // Update every second
        this.updateInterval = setInterval(() => {
            if (this.isVisible()) this.updateProgress(dungeonTracker.getCurrentRun());
        }, 1000);

        this.timerRegistry.registerInterval(this.updateInterval);
    }

    /**
     * Cleanup for character switching
     */
    cleanup() {
        // Immediately hide UI to prevent visual artifacts during character switch
        this.hide();

        if (this.dungeonUpdateHandler) {
            dungeonTracker.offUpdate(this.dungeonUpdateHandler);
            this.dungeonUpdateHandler = null;
        }

        // Clear update interval
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }

        this.timerRegistry.clearAll();
        this.historyRefreshRequest = null;
        this.chartRenderRequest = null;
        this.isChartDirty = true;
        this.chart?.cleanup();
        this.history?.cleanup();

        // Force remove ALL dungeon tracker containers (handles duplicates from memory leak)
        const allContainers = document.querySelectorAll('#mwi-dungeon-tracker');
        if (allContainers.length > 1) {
            console.warn(
                `[Toolasha Dungeon Tracker UI] Found ${allContainers.length} UI containers, removing all (memory leak detected)`
            );
        }
        allContainers.forEach((container) => container.remove());

        if (this.container) {
            unregisterFloatingPanel(this.container);
        }

        if (this.interactions && this.interactions.cleanup) {
            this.interactions.cleanup();
        }

        // Clear instance reference
        this.container = null;
        this.progress = null;

        // Clean up module references
        if (this.chart) {
            this.chart = null;
        }
        if (this.history) {
            this.history = null;
        }
        if (this.interactions) {
            this.interactions = null;
        }

        // Reset initialization flag
        this.isInitialized = false;
    }

    /**
     * Format time in milliseconds to MM:SS
     * @param {number} ms - Time in milliseconds
     * @returns {string} Formatted time
     */
    formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
}

const dungeonTrackerUI = new DungeonTrackerUI();

export default dungeonTrackerUI;
