/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../../core/i18n.js', () => ({
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    default: { getLocale: () => 'en' },
}));
vi.mock('../../../core/config.js', () => ({
    default: { getSettingValue: (_key, fallback) => fallback },
}));

const { buildChartPoints, summarizeSeries, WishlistChart } = await import('./wishlist-chart.js');

const HOUR = 60 * 60 * 1000;

describe('buildChartPoints', () => {
    const now = 100 * HOUR;

    test('turns each recorded point into an x/y point and flags estimated prices', () => {
        const points = buildChartPoints(
            [
                [now - 2 * HOUR, 100, 0],
                [now - HOUR, 120, 1],
            ],
            { now }
        );

        expect(points).toEqual([
            { x: now - 2 * HOUR, y: 100, estimated: false },
            { x: now - HOUR, y: 120, estimated: true },
        ]);
    });

    test('limits to the range', () => {
        const series = [
            [now - 50 * HOUR, 1, 0],
            [now - 5 * HOUR, 2, 0],
            [now - HOUR, 3, 0],
        ];

        const points = buildChartPoints(series, { rangeMs: 24 * HOUR, now });

        expect(points.map((p) => p.y)).toEqual([2, 3]);
    });

    test('keeps every point across a gap, so the line stays joined', () => {
        const series = [
            [now - 10 * HOUR, 100, 0],
            [now - 9 * HOUR, 110, 0],
            [now - 2 * HOUR, 120, 0],
        ];

        expect(buildChartPoints(series, { now }).map((p) => p.y)).toEqual([100, 110, 120]);
    });

    test('an empty series gives no points', () => {
        expect(buildChartPoints([], { now })).toEqual([]);
    });
});

describe('summarizeSeries', () => {
    test('reports first, last, lowest, highest and the change since the first point', () => {
        const summary = summarizeSeries([
            [1, 200, 0],
            [2, 150, 0],
            [3, 300, 1],
            [4, 250, 0],
        ]);

        expect(summary).toEqual({
            first: 200,
            last: 250,
            lowest: 150,
            highest: 300,
            change: 50,
            changePercent: 25,
        });
    });

    test('is null for an empty series', () => {
        expect(summarizeSeries([])).toBeNull();
    });
});

describe('WishlistChart modal', () => {
    let chart;
    let charts;

    beforeEach(() => {
        document.body.innerHTML = '';
        charts = [];
        vi.stubGlobal(
            'Chart',
            class {
                constructor(ctx, config) {
                    this.config = config;
                    this.destroy = vi.fn();
                    charts.push(this);
                }
            }
        );
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
        chart = new WishlistChart();
    });

    afterEach(() => {
        chart.close();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const now = Date.now();
    const series = [
        [now - 3 * HOUR, 1000, 0],
        [now - 2 * HOUR, 1200, 1],
        [now - HOUR, 900, 0],
    ];
    const modal = () => document.getElementById('mwi-wishlist-chart-modal');

    test('opens with the title, stats and a chart of the whole history', () => {
        chart.open({ title: 'Torch +3', series, currentPrice: 950 });

        expect(modal().querySelector('h3').textContent).toContain('"name":"Torch +3"');
        const stats = modal().querySelector('.mwi-wishlist-chart-stats').textContent;
        expect(stats).toContain('marketWishlist.trackingSince');
        expect(stats).toContain('"value":"950"'); // current
        expect(stats).toContain('"value":"900"'); // lowest
        expect(stats).toContain('"value":"1,200"'); // highest
        expect(stats).toContain('-100 (-10.0%)'); // change since the first point
        expect(charts).toHaveLength(1);
        expect(charts[0].config.data.datasets[0].data).toHaveLength(3);
    });

    test('colours estimated points differently and labels them in the tooltip', () => {
        chart.open({ title: 'Torch', series });
        const dataset = charts[0].config.data.datasets[0];

        expect(dataset.pointBackgroundColor({ raw: { estimated: false } })).not.toBe(
            dataset.pointBackgroundColor({ raw: { estimated: true } })
        );
        const label = charts[0].config.options.plugins.tooltip.callbacks.label;
        expect(label({ raw: { y: 1200, estimated: true } })).toContain('marketWishlist.estimatedPoint');
        expect(label({ raw: { y: 1200, estimated: false } })).toBe('1,200');
    });

    test('a range button redraws with only that range', () => {
        const old = [[now - 40 * 24 * HOUR, 500, 0], [now - 48 * HOUR, 600, 0], ...series];
        chart.open({ title: 'Torch', series: old });
        expect(charts[0].config.data.datasets[0].data).toHaveLength(5);

        modal().querySelector('[data-range="24h"]').click();

        expect(charts[0].destroy).toHaveBeenCalled();
        expect(charts[1].config.data.datasets[0].data).toHaveLength(3);
        modal().querySelector('[data-range="30d"]').click();
        expect(charts[2].config.data.datasets[0].data).toHaveLength(4);
    });

    test('draws only the segments that span a gap dashed', () => {
        chart.open({
            title: 'Torch',
            series: [
                [now - 20 * HOUR, 100, 0],
                [now - 19 * HOUR, 105, 0],
                [now - HOUR, 110, 0],
            ],
        });

        const { data, segment } = charts[0].config.data.datasets[0];
        expect(data).toHaveLength(3);
        expect(segment.borderDash({ p0DataIndex: 0, p1DataIndex: 1 })).toBeUndefined();
        expect(segment.borderDash({ p0DataIndex: 1, p1DataIndex: 2 })).toEqual([6, 6]);
        expect(modal().querySelector('.mwi-wishlist-connect-gaps')).toBeNull();
    });

    test('a gap of exactly the threshold is not dashed', () => {
        chart.open({
            title: 'Torch',
            series: [
                [now - 5 * HOUR, 100, 0],
                [now - 3 * HOUR, 110, 0],
                [now - HOUR + 1, 120, 0],
            ],
        });

        expect(
            charts[0].config.data.datasets[0].segment.borderDash({ p0DataIndex: 0, p1DataIndex: 1 })
        ).toBeUndefined();
        expect(charts[0].config.data.datasets[0].segment.borderDash({ p0DataIndex: 1, p1DataIndex: 2 })).toEqual([
            6, 6,
        ]);
    });

    test('with no recorded history it says so instead of drawing a chart', () => {
        chart.open({ title: 'Torch', series: [] });

        expect(charts).toHaveLength(0);
        expect(modal().querySelector('.mwi-wishlist-chart-message').textContent).toBe('marketWishlist.noHistoryYet');
    });

    test('with a single point it asks for more history', () => {
        chart.open({ title: 'Torch', series: [[now - HOUR, 1000, 0]] });

        expect(charts).toHaveLength(0);
        expect(modal().querySelector('.mwi-wishlist-chart-message').textContent).toBe(
            'marketWishlist.notEnoughHistory'
        );
    });

    test('says so when the chart library is missing', () => {
        vi.unstubAllGlobals();

        chart.open({ title: 'Torch', series });

        expect(modal().querySelector('.mwi-wishlist-chart-message').textContent).toBe(
            'marketWishlist.chartUnavailable'
        );
    });

    test('closes with the button, Escape, or a click outside, and destroys the chart', async () => {
        chart.open({ title: 'Torch', series });
        modal().querySelector('button').click();
        expect(modal()).toBeNull();
        expect(charts[0].destroy).toHaveBeenCalled();

        chart.open({ title: 'Torch', series });
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(modal()).toBeNull();

        chart.open({ title: 'Torch', series });
        await new Promise((resolve) => setTimeout(resolve, 0));
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(modal()).toBeNull();
        expect(charts[1].destroy).toHaveBeenCalledTimes(1);
        expect(charts[2].destroy).toHaveBeenCalledTimes(1);
    });

    test('opening again replaces the modal rather than stacking', () => {
        chart.open({ title: 'A', series });
        chart.open({ title: 'B', series });

        expect(charts[0].destroy).toHaveBeenCalledTimes(1);
        expect(modal().querySelector('h3').textContent).toContain('"name":"B"');
        expect(document.querySelectorAll('#mwi-wishlist-chart-modal')).toHaveLength(1);
    });
});
