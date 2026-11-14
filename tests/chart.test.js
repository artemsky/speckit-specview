// Charts are plain SVG strings: the same function draws them in the live viewer and in the static export.
import { describe, expect, it } from 'vitest';
import { CHART_TYPES, chartSvg, chartTable, niceTicks } from '../kit/src/render/chart.js';

const DATA = { labels: ['US1', 'US2', 'US3'], series: [{ name: 'Requirements', data: [8, 5, 3] }, { name: 'Tasks', data: [7, 4, 2] }] };
const count = (svg, tag) => (svg.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;

describe('niceTicks', () => {
    it('rounds the axis to a 1-2-5 grid that covers the data', () => {
        expect(niceTicks(0, 8)).toEqual({ lo: 0, hi: 8, ticks: [0, 2, 4, 6, 8] });
        expect(niceTicks(0, 93).ticks).toEqual([0, 20, 40, 60, 80, 100]);
        expect(niceTicks(-3, 7).ticks).toEqual([-4, -2, 0, 2, 4, 6, 8]);
    });

    it('survives a flat or fractional range', () => {
        expect(niceTicks(5, 5).ticks.length).toBeGreaterThan(1);
        expect(niceTicks(0, 0.4).ticks).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    });
});

describe('chartSvg', () => {
    it('draws every chart type without a broken number', () => {
        for (const type of CHART_TYPES) {
            const svg = chartSvg(DATA, type, { name: 'Coverage' });
            expect(svg, type).toMatch(/^<svg class="sv-chart-svg" viewBox="0 0 640 320" role="img" aria-label="Coverage"/);
            expect(svg, type).not.toMatch(/NaN|undefined|Infinity/);
        }
    });

    it('draws one bar per value and a legend for more than one series', () => {
        const svg = chartSvg(DATA, 'column');
        expect(count(svg, 'rect')).toBe(6 + 2); // bars + legend swatches
        expect(svg).toContain('>Requirements</text>');
        expect(svg).toContain('<title>US1 · Requirements: 8</title>');
        expect(count(chartSvg({ labels: ['a'], series: [{ name: 'one', data: [1] }] }, 'column'), 'rect')).toBe(1);
    });

    it('stacks bars on top of each other', () => {
        const heights = (svg) => [...svg.matchAll(/<rect class="sv-chart-fill" x="([\d.]+)" y="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
        const stacked = heights(chartSvg({ ...DATA, stacked: true }, 'column'));
        expect(stacked[0][0]).toBe(stacked[3][0]); // same column
        expect(stacked[3][1]).toBeLessThan(stacked[0][1]); // the second series sits above the first
    });

    it('labels a tick with the unit and thousands separators', () => {
        const svg = chartSvg({ labels: ['p50', 'p95'], series: [{ name: 'Latency', data: [1200, 2400] }], unit: 'ms' }, 'bar');
        expect(svg).toContain('>2,500</text>');
        expect(svg).toContain('<title>p95 · Latency: 2,400 ms</title>');
    });

    it('takes [x, y] points for a scatter chart', () => {
        const svg = chartSvg({ series: [{ name: 'Runs', data: [[1, 2], [3, 4], [5, 1]] }] }, 'scatter');
        expect(count(svg, 'circle')).toBe(3);
        expect(svg).toContain('<title>Runs: 3, 4</title>');
    });

    it('draws a pie from the first series with shares in the tooltips', () => {
        const svg = chartSvg({ labels: ['Done', 'To do'], series: [{ name: 'Tasks', data: [3, 9] }] }, 'pie');
        expect(count(svg, 'path')).toBe(2);
        expect(svg).toContain('<title>Done: 3 (25%)</title>');
        expect(svg).toContain('>12</text>');
        expect(count(chartSvg({ labels: ['All'], series: [{ name: 'x', data: [4] }] }, 'pie'), 'circle')).toBe(1);
    });

    it('skips gaps in a line and falls back to a column chart for an unknown type', () => {
        const svg = chartSvg({ labels: ['a', 'b', 'c'], series: [{ name: 's', data: [1, null, 3] }] }, 'line');
        expect(count(svg, 'circle')).toBe(2);
        expect(chartSvg(DATA, 'hologram')).toBe(chartSvg(DATA, 'column'));
    });

    it('escapes text that comes from the data', () => {
        const svg = chartSvg({ labels: ['<img src=x onerror=alert(1)>'], series: [{ name: '"><script>', data: [1] }] }, 'column', { name: '<b>' });
        expect(svg).not.toMatch(/<img|<script|<b>/);
        expect(svg).toContain('&lt;img');
    });

    it('explains what is wrong with data it cannot draw', () => {
        expect(() => chartSvg({}, 'column')).toThrow(/series/);
        expect(() => chartSvg({ series: [{ name: 'x' }] }, 'line')).toThrow(/series 1/);
        expect(() => chartSvg({ series: [{ name: 'x', data: [] }] }, 'line')).toThrow(/empty/);
        expect(() => chartSvg({ labels: ['a'], series: [{ name: 'x', data: [0] }] }, 'pie')).toThrow(/positive/);
    });
});

describe('chartTable', () => {
    it('gives the numbers behind the chart as a table', () => {
        expect(chartTable(DATA)).toBe('<div class="sv-table"><table><tr><th></th><th>Requirements</th><th>Tasks</th></tr>'
            + '<tr><th>US1</th><td>8</td><td>7</td></tr><tr><th>US2</th><td>5</td><td>4</td></tr><tr><th>US3</th><td>3</td><td>2</td></tr></table></div>');
    });
});
