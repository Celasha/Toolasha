/**
 * Networth History Chart
 * Pop-out modal with Chart.js line chart showing networth over time.
 * Supports time range selection, gap handling, and tooltip breakdown.
 */

import networthHistory, { GAP_THRESHOLD_MS, buildDetailItems, closestSnapshot } from './networth-history.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import { t } from '../../core/i18n.js';
import { networthFormatter, formatDateTime, formatFixed } from '../../utils/formatters.js';
import { getItemName, getHouseRoomName, getAbilityName } from '../../utils/game-i18n.js';

const RANGE_MS = {
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000,
    all: Infinity,
};

const RANGE_KEYS = {
    '24h': 'networthHistoryChart.range24hLabel',
    '7d': 'networthHistoryChart.range7dLabel',
    '30d': 'networthHistoryChart.range30dLabel',
    all: 'networthHistoryChart.rangeAllLabel',
    custom: 'networthHistoryChart.rangeCustomLabel',
};

function exclusionsDiffer(points) {
    return points.some((p) => p.nonExcluded != null && p.nonExcluded !== p.total);
}

function clearPresetButtons(row) {
    for (const btn of row.querySelectorAll('.mwi-nw-range-btn')) {
        btn.style.background = '#2a2a2a';
        btn.style.color = '#999';
    }
}

function signedAmount(amount) {
    return {
        color: amount >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS,
        sign: amount >= 0 ? '+' : '',
        value: networthFormatter(Math.round(amount)),
    };
}

const CATEGORIES = [
    { key: 'gold', color: '#eab308' },
    { key: 'inventory', color: '#3b82f6' },
    { key: 'equipment', color: '#ef4444' },
    { key: 'listings', color: '#8b5cf6' },
    { key: 'house', color: '#f97316' },
    { key: 'abilities', color: '#06b6d4' },
];

/**
 * Translated display label for a networth category key ('gold', 'inventory', ...).
 * @param {string} key - Category key
 * @returns {string}
 */
function getCategoryLabel(key) {
    return t(`networthHistoryChart.category${key.charAt(0).toUpperCase()}${key.slice(1)}`);
}

class NetworthHistoryChart {
    constructor() {
        this.chartInstance = null;
        this._generation = 0;
        this._breakdownOutsideHandler = null;
        this.escHandler = null;
        this.networthFeature = null;
        this.activeRange = '7d';
        this.connectGaps = false;
        this.showBars = false;
        this.movingAvgWindow = 0; // Moving average window in data points (0 = off)
        this.categoryVisibility = {
            showTotal: true,
            showNonExcluded: true,
            gold: false,
            inventory: false,
            equipment: false,
            listings: false,
            house: false,
            abilities: false,
        };
        this.currentRange = '7d';
        this.currentCustomFrom = null;
        this.currentCustomTo = null;
        this._deletePopup = null;
        this._deletePopupOutsideHandler = null;
        this._deletePopupOutsideTimer = null;
        this._outsideClickTimer = null;
    }

    /**
     * Load persisted chart toggle preferences
     */
    async _loadChartPrefs(generation) {
        const prefs = await storage.get('networthChartPrefs', 'networthHistory', {});
        if (generation !== this._generation) return;
        if (prefs.connectGaps !== undefined) this.connectGaps = prefs.connectGaps;
        if (prefs.showBars !== undefined) this.showBars = prefs.showBars;
        if (prefs.movingAvgWindow !== undefined) this.movingAvgWindow = prefs.movingAvgWindow;
        if (prefs.categoryVisibility !== undefined)
            this.categoryVisibility = { ...this.categoryVisibility, ...prefs.categoryVisibility };
        if (prefs.activeRange !== undefined) this.activeRange = prefs.activeRange;
    }

    /**
     * Translated display label for a preset/custom time range key.
     * @param {string} range - '24h', '7d', '30d', 'all', or 'custom'
     * @returns {string}
     */
    _rangeLabel(range) {
        return t(RANGE_KEYS[range] || RANGE_KEYS['24h']);
    }

    /**
     * Returns true if at least one line (Total or any category) is visible
     */
    _hasAnyVisible() {
        if (this.categoryVisibility.showTotal) return true;
        if (this.categoryVisibility.showNonExcluded) return true;
        return CATEGORIES.some((c) => this.categoryVisibility[c.key]);
    }

    /**
     * Save chart toggle preferences
     */
    _saveChartPrefs() {
        storage.set(
            'networthChartPrefs',
            {
                connectGaps: this.connectGaps,
                showBars: this.showBars,
                movingAvgWindow: this.movingAvgWindow,
                categoryVisibility: this.categoryVisibility,
                activeRange: this.activeRange,
            },
            'networthHistory'
        );
    }

    /**
     * Set reference to networth feature for live data access
     * @param {Object} feature - NetworthFeature instance
     */
    setNetworthFeature(feature) {
        this.networthFeature = feature;
    }

    /**
     * Open the chart modal
     */
    async openModal() {
        this.closeModal();
        const generation = this._generation;
        await this._loadChartPrefs(generation);
        if (generation !== this._generation) return;

        const modal = document.createElement('div');
        modal.id = 'mwi-nw-chart-modal';
        modal.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 90%;
            max-width: 1200px;
            height: 80%;
            max-height: 750px;
            background: #1a1a1a;
            border: 2px solid #555;
            border-radius: 8px;
            padding: 20px;
            z-index: 100000;
            display: flex;
            flex-direction: column;
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
        `;

        const title = document.createElement('h3');
        title.textContent = t('networthHistoryChart.modalTitle');
        title.style.cssText = 'color: #ccc; margin: 0; font-size: 18px;';

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '\u2715';
        closeBtn.style.cssText = `
            background: #a33;
            color: #fff;
            border: none;
            cursor: pointer;
            font-size: 20px;
            padding: 4px 12px;
            border-radius: 4px;
            font-weight: bold;
        `;
        closeBtn.addEventListener('click', () => this.closeModal());

        header.appendChild(title);
        header.appendChild(closeBtn);

        const rangeRow = document.createElement('div');
        rangeRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 12px;
        `;

        const ranges = Object.keys(RANGE_MS);
        for (const range of ranges) {
            const btn = document.createElement('button');
            btn.textContent = this._rangeLabel(range);
            btn.dataset.range = range;
            btn.className = 'mwi-nw-range-btn';
            btn.style.cssText = `
                background: ${range === this.activeRange ? '#444' : '#2a2a2a'};
                color: ${range === this.activeRange ? '#fff' : '#999'};
                border: 1px solid #555;
                cursor: pointer;
                padding: 4px 14px;
                border-radius: 4px;
                font-size: 13px;
            `;
            btn.addEventListener('click', () => {
                this._selectPresetRange(btn, rangeRow, range);
            });
            rangeRow.appendChild(btn);
        }

        const saveAndRender = () => {
            this._saveChartPrefs();
            this.renderChart(this.currentRange, this.currentCustomFrom, this.currentCustomTo);
        };

        for (const [field, label, className] of [
            ['connectGaps', 'networthHistoryChart.connectGapsButton', 'mwi-nw-gap-toggle'],
            ['showBars', 'networthHistoryChart.showBarsButton', 'mwi-nw-bar-toggle'],
        ]) {
            const button = document.createElement('button');
            button.textContent = t(label);
            button.className = className;
            const updateStyle = () => {
                button.style.cssText = `
                background: ${this[field] ? '#444' : '#2a2a2a'};
                color: ${this[field] ? '#fff' : '#999'};
                border: 1px solid #555;
                cursor: pointer;
                padding: 4px 14px;
                border-radius: 4px;
                font-size: 13px;
                margin-left: 4px;
            `;
            };
            updateStyle();
            button.addEventListener('click', () => {
                this[field] = !this[field];
                updateStyle();

                saveAndRender();
            });
            rangeRow.appendChild(button);
        }

        const maLabel = document.createElement('span');
        maLabel.textContent = t('networthHistoryChart.avgLabel');
        maLabel.style.cssText = 'color: #999; font-size: 12px; margin-left: 8px;';
        rangeRow.appendChild(maLabel);

        const maSelect = document.createElement('select');
        maSelect.className = 'mwi-nw-ma-select';
        maSelect.style.cssText = `
            background: #2a2a2a;
            color: #ccc;
            border: 1px solid #555;
            border-radius: 4px;
            padding: 3px 6px;
            font-size: 13px;
            cursor: pointer;
            color-scheme: dark;
        `;
        const maOptions = [
            { value: 0, label: t('networthHistoryChart.movingAvgOffOption') },
            { value: 3, label: t('networthHistoryChart.movingAvg3hOption') },
            { value: 6, label: t('networthHistoryChart.movingAvg6hOption') },
            { value: 12, label: t('networthHistoryChart.movingAvg12hOption') },
            { value: 24, label: t('networthHistoryChart.movingAvg24hOption') },
            { value: 48, label: t('networthHistoryChart.movingAvg48hOption') },
            { value: 168, label: t('networthHistoryChart.movingAvg7dOption') },
        ];
        const isCustomValue = this.movingAvgWindow > 0 && !maOptions.some((o) => o.value === this.movingAvgWindow);
        if (isCustomValue) {
            maOptions.push({
                value: this.movingAvgWindow,
                label: t('networthHistoryChart.movingAvgCustomHoursOption', { hours: this.movingAvgWindow }),
            });
        }
        maOptions.push({ value: -1, label: t('networthHistoryChart.movingAvgCustomOption') });
        for (const opt of maOptions) {
            const option = document.createElement('option');
            option.value = opt.value;
            option.textContent = opt.label;
            if (opt.value === this.movingAvgWindow) option.selected = true;
            maSelect.appendChild(option);
        }
        maSelect.addEventListener('change', () => {
            const val = parseInt(maSelect.value, 10);
            if (val === -1) {
                const input = prompt(t('networthHistoryChart.promptMovingAvgWindow'));
                const parsed = parseInt(input, 10);
                if (parsed > 0) {
                    this.movingAvgWindow = parsed;
                    const existing = maSelect.querySelector(`option[value="${parsed}"]`);
                    if (!existing) {
                        const customOpt = document.createElement('option');
                        customOpt.value = parsed;
                        customOpt.textContent = t('networthHistoryChart.movingAvgCustomHoursOption', {
                            hours: parsed,
                        });
                        maSelect.insertBefore(customOpt, maSelect.querySelector('option[value="-1"]'));
                    }
                    maSelect.value = parsed;
                } else {
                    maSelect.value = this.movingAvgWindow;
                    return;
                }
            } else {
                this.movingAvgWindow = val;
            }
            saveAndRender();
        });
        rangeRow.appendChild(maSelect);

        const spacer = document.createElement('div');
        spacer.style.flex = '1';
        rangeRow.appendChild(spacer);

        const dateInputStyle = `
            background: #2a2a2a;
            color: #ccc;
            border: 1px solid #555;
            border-radius: 4px;
            padding: 3px 8px;
            font-size: 12px;
            color-scheme: dark;
            cursor: pointer;
        `;

        for (const [field, label] of [
            ['from', 'networthHistoryChart.fromLabel'],
            ['to', 'networthHistoryChart.toLabel'],
        ]) {
            const caption = document.createElement('span');
            caption.textContent = t(label);
            caption.style.cssText = 'color:#999;font-size:12px;';
            rangeRow.appendChild(caption);
            const input = document.createElement('input');
            input.type = 'date';
            input.id = 'mwi-nw-date-' + field;
            input.style.cssText = dateInputStyle;
            input.addEventListener('change', () => this._onDateInputChange(rangeRow));
            rangeRow.appendChild(input);
        }

        const categoryRow = document.createElement('div');
        categoryRow.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-bottom: 10px;
        `;

        const addSeriesButton = (key, color, label, id) => {
            const btn = document.createElement('button');
            const updateStyle = () => {
                const active = this.categoryVisibility[key];
                btn.style.cssText = `
                    background: ${active ? color + '33' : '#2a2a2a'};
                    color: ${active ? '#fff' : '#999'};
                    border: 1px solid ${active ? color : '#555'};
                    cursor: pointer;
                    padding: 3px 8px;
                    border-radius: 4px;
                    font-size: 0.8em;
                    display: flex;
                    align-items: center;
                    gap: 5px;
                `;
            };
            const dot = document.createElement('span');
            dot.style.cssText = `
                display: inline-block;
                width: 8px;
                height: 8px;
                border-radius: 2px;
                background: ${color};
                flex-shrink: 0;
            `;
            btn.appendChild(dot);
            btn.appendChild(document.createTextNode(label));
            updateStyle();
            btn.addEventListener('click', () => {
                this.categoryVisibility[key] = !this.categoryVisibility[key];
                if (!this._hasAnyVisible()) {
                    if (key === 'showNonExcluded') this.categoryVisibility.showNonExcluded = true;
                    else {
                        this.categoryVisibility.showTotal = true;
                        if (key !== 'showTotal') updateTotalStyle();
                    }
                }
                updateStyle();
                saveAndRender();
            });
            if (id) btn.id = id;
            categoryRow.appendChild(btn);
            return updateStyle;
        };
        const updateTotalStyle = addSeriesButton(
            'showTotal',
            config.COLOR_ACCENT || '#22c55e',
            t('networthHistoryChart.totalChipLabel')
        );
        addSeriesButton(
            'showNonExcluded',
            '#a78bfa',
            t('networthHistoryChart.nonExcludedLabel'),
            'mwi-nw-nonexcl-chip'
        );
        for (const { key, color } of CATEGORIES) addSeriesButton(key, color, getCategoryLabel(key));

        const statsRow = document.createElement('div');
        statsRow.id = 'mwi-nw-chart-stats';
        statsRow.style.cssText = `
            display: flex;
            gap: 24px;
            margin-bottom: 12px;
            font-size: 13px;
            color: #ccc;
        `;

        const canvasContainer = document.createElement('div');
        canvasContainer.style.cssText = `
            flex: 1;
            position: relative;
            min-height: 0;
        `;

        const canvas = document.createElement('canvas');
        canvas.id = 'mwi-nw-chart-canvas';
        canvasContainer.appendChild(canvas);

        modal.appendChild(header);
        modal.appendChild(rangeRow);
        modal.appendChild(categoryRow);
        modal.appendChild(statsRow);
        modal.appendChild(canvasContainer);
        document.body.appendChild(modal);

        this.escHandler = (e) => {
            if (e.key === 'Escape') {
                this.closeModal();
            }
        };
        document.addEventListener('keydown', this.escHandler);

        // Click outside to close (but not if clicking in the delete popup)
        this.outsideClickHandler = (e) => {
            const breakdownPopout = document.getElementById('mwi-nw-24h-breakdown');
            if (
                !modal.contains(e.target) &&
                !this._deletePopup?.contains(e.target) &&
                !breakdownPopout?.contains(e.target)
            ) {
                this.closeModal();
            }
        };
        const queuedHandler = this.outsideClickHandler;
        this._outsideClickTimer = setTimeout(() => {
            this._outsideClickTimer = null;
            if (this.outsideClickHandler !== queuedHandler) return;
            document.addEventListener('mousedown', this.outsideClickHandler);
        }, 0);

        this.renderChart(this.activeRange);
    }

    /**
     * Select a preset range button, clear date inputs, and render
     * @param {HTMLElement} btn - Clicked button
     * @param {HTMLElement} rangeRow - Row container for deselecting siblings
     * @param {string} range - '24h', '7d', '30d', or 'all'
     */
    _selectPresetRange(btn, rangeRow, range) {
        // Highlight selected button, deselect others
        clearPresetButtons(rangeRow);
        btn.style.background = '#444';
        btn.style.color = '#fff';

        const fromInput = document.getElementById('mwi-nw-date-from');
        const toInput = document.getElementById('mwi-nw-date-to');
        if (fromInput) fromInput.value = '';
        if (toInput) toInput.value = '';

        this.activeRange = range;
        this._saveChartPrefs();
        this.renderChart(range);
    }

    /**
     * Handle date input change — deselect preset buttons and render custom range
     * @param {HTMLElement} rangeRow - Row container
     */
    _onDateInputChange(rangeRow) {
        const fromInput = document.getElementById('mwi-nw-date-from');
        const toInput = document.getElementById('mwi-nw-date-to');
        if (!fromInput || !toInput) return;

        if (!fromInput.value && !toInput.value) return;

        clearPresetButtons(rangeRow);

        // Parse dates (from = start of day, to = end of day)
        const fromMs = fromInput.value ? new Date(fromInput.value + 'T00:00:00').getTime() : 0;
        const toMs = toInput.value ? new Date(toInput.value + 'T23:59:59').getTime() : Date.now();

        this.activeRange = 'custom';
        this.renderChart('custom', fromMs, toMs);
    }

    _destroyChart() {
        this.chartInstance?.destroy();
        this.chartInstance = null;
    }
    /**
     * Render the chart for a given time range
     * @param {string} range - '24h', '7d', '30d', 'all', or 'custom'
     * @param {number} [customFrom] - Custom start timestamp (for 'custom' range)
     * @param {number} [customTo] - Custom end timestamp (for 'custom' range)
     */
    renderChart(range, customFrom, customTo) {
        // Store params for re-render on toggle
        this.currentRange = range;
        this.currentCustomFrom = customFrom;
        this.currentCustomTo = customTo;

        const canvas = document.getElementById('mwi-nw-chart-canvas');
        if (!canvas) return;

        this._destroyChart();

        const staleTooltip = document.getElementById('mwi-nw-chart-tooltip');
        if (staleTooltip) staleTooltip.remove();

        const history = networthHistory.getHistory();
        const now = Date.now();
        let filtered;
        if (range === 'custom') {
            const from = customFrom || 0;
            const to = customTo || now;
            filtered = history.filter((p) => p.t >= from && p.t <= to);
        } else {
            const cutoff = range === 'all' ? 0 : now - RANGE_MS[range];
            filtered = history.filter((p) => p.t >= cutoff);
        }

        const hasNonExcludedData = exclusionsDiffer(filtered);
        this.updateSummaryStats(filtered, hasNonExcludedData);
        if (!filtered.length) return;

        const chartData = [];
        for (const [index, point] of filtered.entries()) {
            const prior = filtered[index - 1];
            if (!this.connectGaps && prior && point.t - prior.t > GAP_THRESHOLD_MS) {
                chartData.push({ x: prior.t + 1, y: NaN });
            }
            chartData.push({ x: point.t, y: point.total, _raw: point });
        }

        // Determine if short range (use time-only x-axis labels)
        const rangeSpanMs = filtered[filtered.length - 1].t - filtered[0].t;
        const isShortRange = range === '24h' || (range === 'custom' && rangeSpanMs <= 48 * 60 * 60 * 1000);

        const ctx = canvas.getContext('2d');

        const datasets = [];
        const totalNetWorthLabel = t('networthHistoryChart.totalNetWorthDatasetLabel');
        const nonExcludedLabel = t('networthHistoryChart.nonExcludedLabel');

        const realPoints =
            this.showBars || this.movingAvgWindow > 0 ? chartData.filter((point) => !isNaN(point.y)) : null;

        // Bar overlay dataset (rendered first = behind line)
        if (this.showBars) {
            datasets.push({
                type: 'bar',
                label: t('networthHistoryChart.barsDatasetLabel'),
                data: realPoints,
                backgroundColor: 'rgba(34, 197, 94, 0.3)',
                borderColor: 'transparent',
                borderWidth: 0,
                barThickness: 6,
                minBarLength: 2,
                order: 2,
            });
        }

        const lineOptions = {
            type: 'line',
            borderWidth: 2,
            pointRadius: filtered.length > 200 ? 0 : 2,
            pointHoverRadius: 5,
            tension: 0.1,
            spanGaps: this.connectGaps,
            order: 1,
        };
        if (this.categoryVisibility.showTotal) {
            datasets.push({
                ...lineOptions,
                label: totalNetWorthLabel,
                data: chartData,
                borderColor: config.COLOR_ACCENT || '#22c55e',
                backgroundColor: 'rgba(34, 197, 94, 0.1)',
                fill: true,
            });
        }

        // Non-Excluded line dataset (only when exclusion data diverges from total)
        if (this.categoryVisibility.showNonExcluded && hasNonExcludedData) {
            const neData = chartData.map((p) => ({
                x: p.x,
                y: p._raw?.nonExcluded != null ? p._raw.nonExcluded : NaN,
            }));
            datasets.push({
                ...lineOptions,
                label: nonExcludedLabel,
                data: neData,
                borderColor: '#a78bfa',
                backgroundColor: 'transparent',
                fill: false,
            });
        }

        // Category line datasets (one per visible category)
        for (const cat of CATEGORIES) {
            if (!this.categoryVisibility[cat.key]) continue;

            const catData = chartData.map((p) => {
                if (!p._raw) return { x: p.x, y: NaN };
                let val = p._raw[cat.key];
                if (cat.key === 'inventory') val = (val || 0) - (p._raw.gold || 0);
                return { x: p.x, y: val };
            });
            datasets.push({
                type: 'line',
                label: getCategoryLabel(cat.key),
                data: catData,
                borderColor: cat.color,
                backgroundColor: 'transparent',
                borderWidth: 1.5,
                pointRadius: 0,
                pointHoverRadius: 0,
                tension: 0.1,
                fill: false,
                spanGaps: this.connectGaps,
                parsing: false,
            });
        }

        if (this.movingAvgWindow > 0) {
            const maData = [];
            const half = Math.floor(this.movingAvgWindow / 2);
            for (let i = 0; i < realPoints.length; i++) {
                const reach = Math.min(half, i, realPoints.length - 1 - i);
                let sum = 0;
                for (let j = i - reach; j <= i + reach; j++) {
                    sum += realPoints[j].y;
                }
                maData.push({ x: realPoints[i].x, y: sum / (2 * reach + 1) });
            }
            datasets.push({
                type: 'line',
                label: t('networthHistoryChart.movingAvgDatasetLabel', {
                    window:
                        this.movingAvgWindow >= 24 && this.movingAvgWindow % 24 === 0
                            ? `${this.movingAvgWindow / 24}d`
                            : `${this.movingAvgWindow}h`,
                }),
                data: maData,
                borderColor: '#f59e0b',
                backgroundColor: 'transparent',
                borderWidth: 2,
                borderDash: [6, 3],
                pointRadius: 0,
                pointHoverRadius: 4,
                tension: 0.2,
                fill: false,
                spanGaps: true,
                order: 0,
            });
        }

        const yAxisTitle =
            !this.categoryVisibility.showTotal && CATEGORIES.some((c) => this.categoryVisibility[c.key])
                ? t('networthHistoryChart.categoryValueAxisTitle')
                : t('networthHistoryChart.netWorthAxisTitle');

        this.chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                datasets,
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                parsing: false,
                onClick: (event, elements) => {
                    this._onChartClick(event, elements);
                },
                interaction: {
                    mode: 'nearest',
                    intersect: false,
                },
                plugins: {
                    legend: { display: false },
                    datalabels: { display: false },
                    tooltip: {
                        enabled: false,
                        external: (context) => this._renderCustomTooltip(context),
                        filter: (tooltipItem) => {
                            if (tooltipItem.dataset.type === 'bar') return false;
                            if (isNaN(tooltipItem.raw?.y)) return false;
                            if (tooltipItem.dataset.label === totalNetWorthLabel) return true;
                            if (tooltipItem.dataset.label === nonExcludedLabel) return true;
                            const cat = CATEGORIES.find((c) => getCategoryLabel(c.key) === tooltipItem.dataset.label);
                            return cat ? this.categoryVisibility[cat.key] : false;
                        },
                    },
                },
                scales: {
                    x: {
                        type: 'linear',
                        offset: false,
                        min: filtered[0].t,
                        max: filtered[filtered.length - 1].t,
                        ticks: {
                            color: '#999',
                            maxTicksLimit: 10,
                            callback: (value) => {
                                const d = new Date(value);
                                if (isShortRange) {
                                    return formatDateTime(d, { includeDate: false, includeSeconds: false });
                                }
                                return formatDateTime(d, { includeTime: false });
                            },
                        },
                        grid: { color: '#333' },
                    },
                    y: {
                        beginAtZero: false,
                        title: {
                            display: true,
                            text: yAxisTitle,
                            color: '#ccc',
                        },
                        ticks: {
                            color: '#999',
                            callback: (value) => networthFormatter(value),
                        },
                        grid: { color: '#333' },
                    },
                },
            },
        });
    }

    /**
     * Update the summary stats row
     * @param {Array} filtered - Filtered history data for the current range
     * @param {boolean} [hasNonExclStats] - Whether values differ after exclusions
     */
    updateSummaryStats(filtered, hasNonExclStats = exclusionsDiffer(filtered)) {
        const statsRow = document.getElementById('mwi-nw-chart-stats');
        if (!statsRow) return;

        if (filtered.length === 0) {
            statsRow.innerHTML = t('networthHistoryChart.noDataForRangeMessage');
            return;
        }

        const parts = [];
        const first = filtered[0];
        const last = filtered[filtered.length - 1];
        const hoursElapsed = (last.t - first.t) / 3_600_000;

        const rangeLabel = this._rangeLabel(this.currentRange);
        const is24hRange = this.currentRange === '24h';

        // Total stats — Current, range change, Rate
        if (this.categoryVisibility.showTotal) {
            const liveData = this.networthFeature?.currentData;
            const currentTotal = liveData
                ? Math.round(liveData.totalNetworth + (liveData.excluded?.total ?? 0))
                : last.total;

            const rangeChange = currentTotal - first.total;
            const rangePercent = first.total > 0 ? (rangeChange / first.total) * 100 : 0;

            const ratePerHour = hoursElapsed > 0 ? rangeChange / hoursElapsed : 0;

            parts.push(
                `<span>${t('networthHistoryChart.currentTotalLine', {
                    color: config.COLOR_ACCENT,
                    value: networthFormatter(Math.round(currentTotal)),
                })}</span>`
            );

            if (filtered.length >= 2) {
                const breakdownAttr = is24hRange
                    ? ` id="mwi-nw-24h-toggle" style="cursor: pointer;" title="${t('networthHistoryChart.clickForBreakdownTooltip')}"`
                    : '';
                const breakdownArrow = is24hRange ? ' <span style="font-size: 10px; color: #666;">▼</span>' : '';
                parts.push(
                    `<span${breakdownAttr}>${t('networthHistoryChart.lastRangeChangeLine', {
                        range: rangeLabel,
                        ...signedAmount(rangeChange),
                        percent: formatFixed(rangePercent, 1),
                        arrow: breakdownArrow,
                    })}</span>`
                );
            }

            if (hoursElapsed >= 1) {
                parts.push('<span>' + t('networthHistoryChart.rateLine', signedAmount(ratePerHour)) + '</span>');
            }
        }

        // Non-Excluded stats (when visible and data exists)
        if (this.categoryVisibility.showNonExcluded && hasNonExclStats) {
            const currentNE = this.networthFeature?.currentData?.totalNetworth ?? last.nonExcluded ?? last.total;
            const firstNE = first.nonExcluded ?? first.total;
            const neChange = currentNE - firstNE;

            let neStatHtml = t('networthHistoryChart.nonExclCurrentLine', {
                value: networthFormatter(Math.round(currentNE)),
            });

            if (filtered.length >= 2) {
                neStatHtml += t('networthHistoryChart.nonExclChangeSuffix', {
                    ...signedAmount(neChange),
                    range: rangeLabel,
                });
            }

            if (hoursElapsed >= 1) {
                neStatHtml += t('networthHistoryChart.rateSuffixSpan', signedAmount(neChange / hoursElapsed));
            }

            parts.push(`<span>${neStatHtml}</span>`);
        }

        // Per-category rate stats for each visible category line
        for (const cat of CATEGORIES) {
            if (!this.categoryVisibility[cat.key]) continue;
            let firstVal = first[cat.key] ?? 0;
            let lastVal = last[cat.key] ?? 0;
            if (cat.key === 'inventory') {
                firstVal -= first.gold ?? 0;
                lastVal -= last.gold ?? 0;
            }
            const catChange = lastVal - firstVal;

            let statHtml = t('networthHistoryChart.categoryLastRangeLine', {
                label: getCategoryLabel(cat.key),
                ...signedAmount(catChange),
                range: rangeLabel,
            });

            if (hoursElapsed >= 1) {
                statHtml += t('networthHistoryChart.rateSuffixSpan', signedAmount(catChange / hoursElapsed));
            }

            parts.push(`<span>${statHtml}</span>`);
        }

        if (parts.length === 0) {
            statsRow.innerHTML = t('networthHistoryChart.noDataForRangeMessage');
            return;
        }

        statsRow.innerHTML = parts.join('<span style="color: #555; margin: 0 2px;">·</span>');

        const toggle24h = document.getElementById('mwi-nw-24h-toggle');
        if (toggle24h) {
            toggle24h.addEventListener('click', () => this.toggle24hBreakdown());
        }
    }

    /**
     * Toggle the 24h item-level breakdown popout
     */
    toggle24hBreakdown() {
        const existing = document.getElementById('mwi-nw-24h-breakdown');
        if (existing) {
            this._dismissBreakdown();
            return;
        }

        const toggle = document.getElementById('mwi-nw-24h-toggle');
        if (!toggle) return;

        // Create popout positioned below the 24h stat
        const container = document.createElement('div');
        container.id = 'mwi-nw-24h-breakdown';
        container.style.cssText = `
            position: absolute;
            background: #222;
            border: 1px solid #444;
            border-radius: 6px;
            padding: 10px 14px;
            max-height: 300px;
            width: 360px;
            overflow-y: auto;
            font-size: 12px;
            color: #ccc;
            z-index: 100001;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
        `;

        const rect = toggle.getBoundingClientRect();
        container.style.top = `${rect.bottom + 4}px`;
        container.style.left = `${rect.left}px`;

        this.render24hBreakdown(container);
        document.body.appendChild(container);

        // The toggle opens on click, after the opening mousedown has already fired.
        this._breakdownOutsideHandler = (e) => {
            if (!container.contains(e.target) && !toggle.contains(e.target)) this._dismissBreakdown();
        };
        document.addEventListener('mousedown', this._breakdownOutsideHandler);
    }

    _dismissBreakdown() {
        document.getElementById('mwi-nw-24h-breakdown')?.remove();
        if (this._breakdownOutsideHandler) {
            document.removeEventListener('mousedown', this._breakdownOutsideHandler);
            this._breakdownOutsideHandler = null;
        }
    }

    /**
     * Render the 24h item-level breakdown into the given container.
     * Decomposes each item's change into activity impact (quantity changes)
     * and market movement (price changes on existing holdings).
     * @param {HTMLElement} container - Breakdown container element
     */
    render24hBreakdown(container) {
        const currentData = this.networthFeature?.currentData;
        if (!currentData) {
            container.innerHTML = t('networthHistoryChart.noLiveDataMessage');
            return;
        }

        const oneDayAgo = Date.now() - RANGE_MS['24h'];
        const oldSnapshot = networthHistory.getDetailSnapshot(oneDayAgo);
        if (!oldSnapshot) {
            container.innerHTML = t('networthHistoryChart.noDetailSnapshotMessage');
            return;
        }

        const currentItems = buildDetailItems(currentData, getCategoryLabel('gold'));
        const gameData = dataManager.getInitClientData();
        const itemLabel = (itemHrid, enhLevel) => {
            const details = gameData?.itemDetailMap?.[itemHrid];
            const name = getItemName(itemHrid, details?.name || itemHrid.replace('/items/', ''));
            return Number(enhLevel) > 0 ? name + ' +' + enhLevel : name;
        };

        // Decompose each item into activity, market, or other impact
        const activityItems = [];
        const marketItems = [];
        const otherItems = [];
        let activityTotal = 0;
        let marketTotal = 0;
        let otherTotal = 0;

        const oldKeys = Object.keys(oldSnapshot.items);
        const allKeys = new Set([...Object.keys(currentItems), ...oldKeys]);

        // Detect which namespaced categories the old snapshot tracks
        // If it has no keys for a prefix, that category was added after the snapshot was taken — skip it
        const oldHasHouse = oldKeys.some((k) => k.startsWith('house:'));
        const oldHasAbility = oldKeys.some((k) => k.startsWith('ability:'));
        const oldHasAbilityBook = oldKeys.some((k) => k.startsWith('abilitybook:'));
        const oldHasListing = oldKeys.some((k) => k.startsWith('listing:'));

        for (const key of allKeys) {
            // Skip categories the old snapshot doesn't track (pre-transition data)
            if (key.startsWith('listing:') && !oldHasListing) continue;
            if (key.startsWith('house:') && !oldHasHouse) continue;
            if (key.startsWith('ability:') && !oldHasAbility) continue;
            if (key.startsWith('abilitybook:') && !oldHasAbilityBook) continue;

            const curr = currentItems[key] || { count: 0, value: 0 };
            const old = oldSnapshot.items[key] || { count: 0, value: 0 };

            const countDiff = curr.count - old.count;
            const totalDiff = curr.value - old.value;

            if (totalDiff === 0 && countDiff === 0) continue;

            // Listings → Other section (straight value diff, no activity/market split)
            if (key.startsWith('listing:')) {
                let name = curr.name;
                if (!name) {
                    const [, , itemHrid, enhLevel] = key.split(':');
                    name = itemLabel(itemHrid, enhLevel);
                }
                const listingLabel = key.startsWith('listing:sell:')
                    ? t('networthHistoryChart.sellListingItemLabel', { name })
                    : t('networthHistoryChart.buyListingItemLabel', { name });
                otherTotal += totalDiff;
                otherItems.push({ name: listingLabel, value: totalDiff });
                continue;
            }

            let name = curr.name;
            if (!name) {
                if (key.startsWith('house:')) {
                    const houseRoomHrid = key.slice('house:'.length);
                    name = getHouseRoomName(
                        houseRoomHrid,
                        gameData?.houseRoomDetailMap?.[houseRoomHrid]?.name || houseRoomHrid
                    );
                } else if (key.startsWith('ability:')) {
                    const abilityHrid = key.slice('ability:'.length);
                    name = getAbilityName(abilityHrid, gameData?.abilityDetailMap?.[abilityHrid]?.name || abilityHrid);
                } else if (key.startsWith('abilitybook:')) {
                    const bookHrid = key.slice('abilitybook:'.length);
                    name = getItemName(
                        bookHrid,
                        gameData?.itemDetailMap?.[bookHrid]?.name || bookHrid.replace('/items/', '')
                    );
                } else {
                    name = itemLabel(...key.split(':'));
                }
            }

            // Fixed assets (house, ability, abilitybook) → Activity only (no market movement)
            if (key.startsWith('house:') || key.startsWith('ability:') || key.startsWith('abilitybook:')) {
                if (totalDiff !== 0) {
                    activityTotal += totalDiff;
                    activityItems.push({ name, key, countDiff, value: totalDiff });
                }
                continue;
            }

            const oldPrice = old.count > 0 ? old.value / old.count : 0;
            const currPrice = curr.count > 0 ? curr.value / curr.count : 0;

            // Activity = countDiff × oldPrice (new/removed items use current price)
            // Market = oldCount × (currPrice - oldPrice)
            let activity = 0;
            let market = 0;

            if (old.count === 0) {
                // Entirely new item — pure activity
                activity = curr.value;
            } else if (curr.count === 0) {
                // Entirely removed item — pure activity (negative)
                activity = -old.value;
            } else {
                activity = countDiff * oldPrice;
                market = old.count * (currPrice - oldPrice);
            }

            activity = Math.round(activity);
            market = Math.round(market);

            if (activity !== 0) {
                activityTotal += activity;
                activityItems.push({ name, key, countDiff, value: activity });
            }
            if (market !== 0) {
                marketTotal += market;
                marketItems.push({ name, count: old.count, value: market });
            }
        }

        if (activityItems.length === 0 && marketItems.length === 0 && otherItems.length === 0) {
            container.innerHTML = t('networthHistoryChart.noItemChangesMessage');
            return;
        }

        for (const items of [activityItems, marketItems, otherItems]) {
            items.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
        }

        let html = '';

        const addSection = (heading, total, items, countText) => {
            if (!items.length) return;
            const margin = items === activityItems ? '' : 'margin-top: 8px;';
            const divider = html ? 'padding-top: 6px; border-top: 1px solid #333;' : '';
            const summary = signedAmount(total);
            html += `<div style="font-weight: bold; ${margin} margin-bottom: 4px; display: flex; justify-content: space-between;${divider}">`;
            html += `<span>${t(heading)}</span><span style="color: ${summary.color};">${summary.sign}${summary.value}</span></div>`;
            for (const item of items) {
                const change = signedAmount(item.value);
                const count = countText?.(item);
                const suffix = count ? ` <span style="color: #888; font-size: 11px;">${count}</span>` : '';
                html += `<div style="display: flex; justify-content: space-between; padding: 1px 0 1px 12px;">`;
                html += `<span>${item.name}${suffix}</span>`;
                html += `<span style="color: ${change.color}; white-space: nowrap; margin-left: 12px;">${change.sign}${change.value}</span></div>`;
            }
        };
        addSection('networthHistoryChart.activityHeading', activityTotal, activityItems, (item) => {
            if (!item.countDiff || item.key === '/items/coin:0') return '';
            return (item.countDiff > 0 ? '+' : '') + item.countDiff;
        });

        addSection('networthHistoryChart.marketMovementHeading', marketTotal, marketItems, (item) => '×' + item.count);

        // Other section (listings)
        // Compute rounding residual from hourly snapshot total
        const history = networthHistory.getHistory();
        if (history.length >= 2) {
            const oldHourly = closestSnapshot(history, oneDayAgo);
            const currentTotal = Math.round(currentData.totalNetworth + (currentData.excluded?.total ?? 0));
            const last24hChange = currentTotal - oldHourly.total;
            const residual = last24hChange - activityTotal - marketTotal - otherTotal;
            if (Math.abs(residual) > 0) {
                otherTotal += residual;
                otherItems.push({ name: t('networthHistoryChart.roundingLabel'), value: residual });
            }
        }

        addSection('networthHistoryChart.otherHeading', otherTotal, otherItems);

        const ageHours = Math.round((Date.now() - oldSnapshot.t) / 3_600_000);
        html += t('networthHistoryChart.comparedToSnapshotLine', { hours: ageHours });

        container.innerHTML = html;
    }

    /**
     * Find previous valid _raw data by searching backward from currentIndex
     */
    _getPreviousRaw(dataset, currentIndex) {
        for (let i = currentIndex - 1; i >= 0; i--) {
            const point = dataset[i];
            if (!isNaN(point.y) && point._raw) return point._raw;
        }
        return null;
    }

    /**
     * Format a delta value with color
     */
    _formatDelta(current, previous) {
        if (previous == null || current == null) return '';
        const diff = current - previous;
        if (diff === 0) return '';
        const color = diff > 0 ? '#4ade80' : '#f87171';
        const sign = diff > 0 ? '+' : '';
        return `<span style="color:${color}; margin-left:6px;">${sign}${networthFormatter(diff)}</span>`;
    }

    /**
     * Render custom HTML tooltip with colored deltas
     */
    _renderCustomTooltip(context) {
        const { tooltip } = context;

        let tooltipEl = document.getElementById('mwi-nw-chart-tooltip');
        if (!tooltipEl) {
            tooltipEl = document.createElement('div');
            tooltipEl.id = 'mwi-nw-chart-tooltip';
            tooltipEl.style.cssText = `
                position: absolute;
                background: rgba(0, 0, 0, 0.92);
                border: 1px solid #555;
                border-radius: 4px;
                padding: 8px 12px;
                pointer-events: none;
                font-size: 12px;
                font-family: monospace;
                color: #ccc;
                white-space: nowrap;
                z-index: 10;
                transition: opacity 0.15s;
            `;
            const canvas = context.chart.canvas;
            canvas.parentElement.appendChild(tooltipEl);
        }

        if (tooltip.opacity === 0) {
            tooltipEl.style.opacity = '0';
            return;
        }

        const totalPoint = tooltip.dataPoints?.find(
            (dp) => dp.dataset.label === t('networthHistoryChart.totalNetWorthDatasetLabel')
        );
        const raw = totalPoint?.raw?._raw;
        if (!raw) {
            tooltipEl.style.opacity = '0';
            return;
        }

        const prevRaw = this._getPreviousRaw(totalPoint.dataset.data, totalPoint.dataIndex);

        const title = formatDateTime(new Date(totalPoint.raw.x), { includeSeconds: false });

        let html = `<div style="font-weight:bold; color:#fff; margin-bottom:4px;">${title}</div>`;

        const totalDelta = this._formatDelta(raw.total, prevRaw?.total);
        html += t('networthHistoryChart.totalTooltipLine', {
            value: networthFormatter(raw.total),
            delta: totalDelta,
        });

        const categories = [];
        categories.push({ label: getCategoryLabel('gold'), value: raw.gold || 0, prev: prevRaw?.gold });

        const inventoryExGold = (raw.inventory || 0) - (raw.gold || 0);
        const prevInventoryExGold = prevRaw ? (prevRaw.inventory || 0) - (prevRaw.gold || 0) : null;
        categories.push({ label: getCategoryLabel('inventory'), value: inventoryExGold, prev: prevInventoryExGold });

        categories.push({ label: getCategoryLabel('equipment'), value: raw.equipment || 0, prev: prevRaw?.equipment });
        categories.push({ label: getCategoryLabel('listings'), value: raw.listings || 0, prev: prevRaw?.listings });
        categories.push({ label: getCategoryLabel('house'), value: raw.house || 0, prev: prevRaw?.house });
        categories.push({ label: getCategoryLabel('abilities'), value: raw.abilities || 0, prev: prevRaw?.abilities });
        if (raw.nonExcluded != null && raw.nonExcluded !== raw.total) {
            const excluded = raw.total - raw.nonExcluded;
            const prevExcluded = prevRaw?.nonExcluded != null ? prevRaw.total - prevRaw.nonExcluded : null;
            categories.push({ label: t('networthHistoryChart.excludedLabel'), value: excluded, prev: prevExcluded });
        }

        for (const cat of categories) {
            const delta = this._formatDelta(cat.value, cat.prev);
            html += t('networthHistoryChart.categoryTooltipLine', {
                label: cat.label,
                value: networthFormatter(cat.value),
                delta,
            });
        }

        tooltipEl.innerHTML = html;
        tooltipEl.style.opacity = '1';

        const containerRect = context.chart.canvas.parentElement.getBoundingClientRect();
        const offsetX = tooltip.caretX;
        const offsetY = tooltip.caretY;

        // Keep tooltip within canvas bounds
        const tooltipWidth = tooltipEl.offsetWidth;
        const tooltipHeight = tooltipEl.offsetHeight;
        const containerWidth = containerRect.width;
        const containerHeight = containerRect.height;

        let left = offsetX + 12;
        let top = offsetY - tooltipHeight / 2;

        if (left + tooltipWidth > containerWidth) {
            left = offsetX - tooltipWidth - 12;
        }
        if (top < 0) top = 0;
        if (top + tooltipHeight > containerHeight) top = containerHeight - tooltipHeight;

        tooltipEl.style.left = `${left}px`;
        tooltipEl.style.top = `${top}px`;
    }

    /**
     * Handle a click on the chart — show delete popup for the nearest data point.
     * @param {Object} event - Chart.js event object
     * @param {Array} elements - Active elements at click position
     */
    _onChartClick(event, elements) {
        this._dismissDeletePopup();
        if (!elements || elements.length === 0) return;

        const raw = elements[0].element.$context?.raw;
        if (!raw || isNaN(raw.x)) return;

        // _raw is present on Total line points; category lines share the same timestamp
        const snapshot = raw._raw || networthHistory.getHistory().find((s) => s.t === raw.x);
        if (!snapshot) return;

        this._showDeletePopup(event.native, snapshot);
    }

    /**
     * Show a small popup near the click offering to delete the datapoint.
     * @param {MouseEvent} nativeEvent - Native DOM mouse event for positioning
     * @param {Object} snapshot - The snapshot object to potentially delete
     */
    _showDeletePopup(nativeEvent, snapshot) {
        const popup = document.createElement('div');
        popup.id = 'mwi-nw-delete-popup';

        const left = Math.min(nativeEvent.clientX + 12, window.innerWidth - 210);
        const top = nativeEvent.clientY - 10;

        popup.style.cssText = `
            position: fixed;
            z-index: 100002;
            background: #1e1e2e;
            border: 1px solid #555;
            border-radius: 6px;
            padding: 10px 12px;
            font-size: 12px;
            color: #ccc;
            box-shadow: 0 4px 16px rgba(0,0,0,0.6);
            left: ${left}px;
            top: ${top}px;
            min-width: 180px;
        `;

        const date = formatDateTime(new Date(snapshot.t), { includeSeconds: false });

        popup.innerHTML = `
            <div style="margin-bottom:4px;font-weight:500;color:#fff;">${date}</div>
            <div style="margin-bottom:10px;color:${config.COLOR_ACCENT};">${networthFormatter(snapshot.total)}</div>
            <button id="mwi-nw-delete-confirm" style="background:#ef4444;color:#fff;border:none;border-radius:4px;padding:3px 10px;cursor:pointer;font-size:11px;margin-right:6px;">${t('networthHistoryChart.deletePointButton')}</button>
            <button id="mwi-nw-delete-cancel" style="background:#2a2a2a;color:#999;border:1px solid #444;border-radius:4px;padding:3px 10px;cursor:pointer;font-size:11px;">${t('settings.cancelButton')}</button>
        `;

        document.body.appendChild(popup);
        this._deletePopup = popup;

        popup.querySelector('#mwi-nw-delete-confirm').addEventListener('click', async () => {
            await networthHistory.deleteSnapshot(snapshot.t);
            this._dismissDeletePopup();
            this.renderChart(this.currentRange, this.currentCustomFrom, this.currentCustomTo);
        });

        popup.querySelector('#mwi-nw-delete-cancel').addEventListener('click', () => {
            this._dismissDeletePopup();
        });

        // Dismiss on outside click (defer to avoid catching the current click)
        this._deletePopupOutsideTimer = setTimeout(() => {
            this._deletePopupOutsideTimer = null;
            if (!this._deletePopup) return;
            this._deletePopupOutsideHandler = (e) => {
                if (!popup.contains(e.target)) {
                    this._dismissDeletePopup();
                }
            };
            document.addEventListener('click', this._deletePopupOutsideHandler);
        }, 0);
    }

    /**
     * Remove the delete popup and clean up its outside-click listener.
     */
    _dismissDeletePopup() {
        if (this._deletePopup) {
            this._deletePopup.remove();
            this._deletePopup = null;
        }
        if (this._deletePopupOutsideTimer !== null) {
            clearTimeout(this._deletePopupOutsideTimer);
            this._deletePopupOutsideTimer = null;
        }
        if (this._deletePopupOutsideHandler) {
            document.removeEventListener('click', this._deletePopupOutsideHandler);
            this._deletePopupOutsideHandler = null;
        }
    }

    closeModal() {
        this._generation++;
        this._dismissDeletePopup();

        this._destroyChart();

        this._dismissBreakdown();

        const modal = document.getElementById('mwi-nw-chart-modal');
        if (modal) {
            modal.remove();
        }

        if (this.escHandler) {
            document.removeEventListener('keydown', this.escHandler);
            this.escHandler = null;
        }

        if (this.outsideClickHandler) {
            document.removeEventListener('mousedown', this.outsideClickHandler);
            this.outsideClickHandler = null;
        }

        if (this._outsideClickTimer !== null) {
            clearTimeout(this._outsideClickTimer);
            this._outsideClickTimer = null;
        }
    }
}

const networthHistoryChart = new NetworthHistoryChart();

export default networthHistoryChart;
