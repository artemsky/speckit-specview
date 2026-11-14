// Charts as plain SVG strings: no library, no canvas, no script in the output. The same function draws a chart
// in the live viewer (the <sv-chart> element) and in the static export. Colours come from CSS classes
// (`sv-c0`…`sv-c5` set `--c`), so a chart follows the theme without being drawn again.
//
// data: { labels: ['Jan', …], series: [{ name: 'Invites', data: [3, 5, …] }, …], unit?: 'ms', stacked?: true }
// scatter also takes points: series[].data = [[x, y], …].
export const CHART_TYPES = ['column', 'bar', 'line', 'spline', 'area', 'scatter', 'pie'];

const W = 640;
const H = 320;
const COLORS = 6;
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const r1 = (v) => Math.round(v * 10) / 10;
const clip = (text, max) => (String(text).length > max ? `${String(text).slice(0, max - 1)}…` : String(text));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const color = (k) => `sv-c${k % COLORS}`;

// Round axis bounds and ticks on a 1-2-5 grid.
export function niceTicks(min, max, count = 5) {
    if (!(max > min)) max = min + 1;
    const raw = (max - min) / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const ratio = raw / pow;
    const step = pow * (ratio >= 7.5 ? 10 : ratio >= 3.5 ? 5 : ratio >= 1.5 ? 2 : 1);
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
    return { lo, hi, ticks };
}

// Throws an Error with a message for the author of the chart when the data cannot be drawn.
function normalise(data, type) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.series) || !data.series.length) throw new Error('chart data needs "series": [{ "name": …, "data": […] }]');
    const series = data.series.map((s, k) => {
        if (!s || !Array.isArray(s.data)) throw new Error(`series ${k + 1} needs a "data" array`);
        return { name: s.name == null ? `Series ${k + 1}` : String(s.name), data: s.data };
    });
    const points = type === 'scatter' && series.some((s) => s.data.some(Array.isArray));
    const size = Math.max(...series.map((s) => s.data.length));
    if (!size) throw new Error('chart data is empty');
    const labels = Array.from({ length: size }, (_, k) => (data.labels?.[k] == null ? String(k + 1) : String(data.labels[k])));
    return { labels, series, points, unit: data.unit ? String(data.unit) : '', stacked: !!data.stacked };
}

function legend(names, y) {
    const widths = names.map((name) => 26 + clip(name, 28).length * 6.6);
    let x = Math.max(8, (W - widths.reduce((a, b) => a + b, 0)) / 2);
    return names.map((name, k) => {
        const item = `<g class="${color(k)}"><rect class="sv-chart-fill" x="${r1(x)}" y="${y - 9}" width="10" height="10" rx="2"/><text x="${r1(x + 15)}" y="${y}">${esc(clip(name, 28))}</text></g>`;
        x += widths[k];
        return item;
    }).join('');
}

function smoothPath(points) {
    if (points.length < 3) return points.map(([x, y], k) => `${k ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');
    let d = `M${r1(points[0][0])} ${r1(points[0][1])}`;
    for (let k = 0; k < points.length - 1; k++) {
        const p0 = points[Math.max(0, k - 1)];
        const p1 = points[k];
        const p2 = points[k + 1];
        const p3 = points[Math.min(points.length - 1, k + 2)];
        d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
    }
    return d;
}

function pie({ labels, series }, bottom) {
    const values = labels.map((_, k) => (isNum(series[0].data[k]) && series[0].data[k] > 0 ? series[0].data[k] : 0));
    const total = values.reduce((a, b) => a + b, 0);
    if (!total) throw new Error('a pie chart needs positive values');
    const cx = W / 2;
    const cy = (bottom + 8) / 2;
    const r = Math.min(cy - 8, 120);
    const hole = r * 0.56;
    let angle = -Math.PI / 2;
    const at = (a, radius) => `${r1(cx + radius * Math.cos(a))} ${r1(cy + radius * Math.sin(a))}`;
    const slices = values.map((value, k) => {
        if (!value) return '';
        const title = `<title>${esc(labels[k])}: ${fmt(value)} (${Math.round((value / total) * 100)}%)</title>`;
        if (value === total) return `<g class="${color(k)}"><circle class="sv-chart-ring" cx="${cx}" cy="${r1(cy)}" r="${r1((r + hole) / 2)}" stroke-width="${r1(r - hole)}">${title}</circle></g>`;
        const sweep = (value / total) * Math.PI * 2;
        const end = angle + sweep;
        const large = sweep > Math.PI ? 1 : 0;
        const d = `M${at(angle, r)}A${r1(r)} ${r1(r)} 0 ${large} 1 ${at(end, r)}L${at(end, hole)}A${r1(hole)} ${r1(hole)} 0 ${large} 0 ${at(angle, hole)}Z`;
        angle = end;
        return `<g class="${color(k)}"><path class="sv-chart-fill" d="${d}">${title}</path></g>`;
    }).join('');
    const names = labels.map((label, k) => `${label} — ${fmt(values[k])}`);
    return `${slices}<text class="sv-chart-total" x="${cx}" y="${r1(cy + 5)}" text-anchor="middle">${fmt(total)}</text>${legend(names, H - 10)}`;
}

function horizontalBars({ labels, series, unit, stacked }, bottom) {
    const left = Math.min(180, 16 + Math.max(...labels.map((l) => clip(l, 24).length)) * 6.6);
    const [x0, x1, y0, y1] = [left, W - 20, 12, bottom - 22];
    const sums = labels.map((_, k) => series.reduce((sum, s) => sum + (isNum(s.data[k]) ? Math.max(0, s.data[k]) : 0), 0));
    const all = series.flatMap((s) => s.data.filter(isNum));
    const { lo, hi, ticks } = niceTicks(Math.min(0, ...all), stacked ? Math.max(...sums) : Math.max(0, ...all));
    const x = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
    const band = (y1 - y0) / labels.length;
    const inner = band * 0.7;
    const grid = ticks.map((t) => `<line class="sv-chart-grid" x1="${r1(x(t))}" x2="${r1(x(t))}" y1="${y0}" y2="${y1}"/><text x="${r1(x(t))}" y="${y1 + 15}" text-anchor="middle">${fmt(t)}</text>`).join('');
    const names = labels.map((label, k) => `<text x="${left - 8}" y="${r1(y0 + band * k + band / 2 + 4)}" text-anchor="end">${esc(clip(label, 24))}</text>`).join('');
    const bars = series.map((s, sk) => `<g class="${color(sk)}">${labels.map((label, k) => {
        const value = isNum(s.data[k]) ? s.data[k] : 0;
        const from = stacked ? series.slice(0, sk).reduce((sum, p) => sum + (isNum(p.data[k]) ? Math.max(0, p.data[k]) : 0), 0) : 0;
        const height = stacked ? inner : inner / series.length;
        const y = y0 + band * k + (band - inner) / 2 + (stacked ? 0 : height * sk);
        const [a, b] = [x(from), x(from + value)];
        return `<rect class="sv-chart-fill" x="${r1(Math.min(a, b))}" y="${r1(y)}" width="${r1(Math.abs(b - a))}" height="${r1(Math.max(1, height - 1))}" rx="2"><title>${esc(label)} · ${esc(s.name)}: ${fmt(value)}${unit ? ` ${esc(unit)}` : ''}</title></rect>`;
    }).join('')}</g>`).join('');
    return `${grid}${names}${bars}<line class="sv-chart-axis" x1="${r1(x(Math.max(lo, 0)))}" x2="${r1(x(Math.max(lo, 0)))}" y1="${y0}" y2="${y1}"/>${unit ? `<text x="${x1}" y="${y1 + 15}" text-anchor="end" dx="16">${esc(unit)}</text>` : ''}`;
}

function cartesian({ labels, series, points, unit, stacked }, type, bottom) {
    const [x0, x1, y0, y1] = [52, W - 16, 14, bottom - 26];
    const bars = type === 'column';
    const ys = points ? series.flatMap((s) => s.data.filter(Array.isArray).map((p) => p[1]).filter(isNum)) : series.flatMap((s) => s.data.filter(isNum));
    const sums = labels.map((_, k) => series.reduce((sum, s) => sum + (isNum(s.data[k]) ? Math.max(0, s.data[k]) : 0), 0));
    const top = stacked && (bars || type === 'area') ? Math.max(...sums) : Math.max(0, ...ys);
    const { lo, hi, ticks } = niceTicks(Math.min(0, ...ys), top);
    const y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    const grid = ticks.map((t) => `<line class="sv-chart-grid" x1="${x0}" x2="${x1}" y1="${r1(y(t))}" y2="${r1(y(t))}"/><text x="${x0 - 8}" y="${r1(y(t) + 4)}" text-anchor="end">${fmt(t)}</text>`).join('');
    const axis = `<line class="sv-chart-axis" x1="${x0}" x2="${x1}" y1="${r1(y(Math.max(lo, 0)))}" y2="${r1(y(Math.max(lo, 0)))}"/>${unit ? `<text x="${x0 - 8}" y="${y0 - 2}" text-anchor="end">${esc(unit)}</text>` : ''}`;

    if (points) {
        const xs = series.flatMap((s) => s.data.filter(Array.isArray).map((p) => p[0]).filter(isNum));
        const xt = niceTicks(Math.min(...xs), Math.max(...xs));
        const x = (v) => x0 + ((v - xt.lo) / (xt.hi - xt.lo)) * (x1 - x0);
        const xLabels = xt.ticks.map((t) => `<text x="${r1(x(t))}" y="${y1 + 16}" text-anchor="middle">${fmt(t)}</text>`).join('');
        const dots = series.map((s, sk) => `<g class="${color(sk)}">${s.data.filter((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1])).map((p) => `<circle class="sv-chart-fill" cx="${r1(x(p[0]))}" cy="${r1(y(p[1]))}" r="4"><title>${esc(s.name)}: ${fmt(p[0])}, ${fmt(p[1])}</title></circle>`).join('')}</g>`).join('');
        return `${grid}${xLabels}${axis}${dots}`;
    }

    const band = (x1 - x0) / labels.length;
    const every = Math.ceil(labels.length / 12);
    const width = Math.max(4, Math.floor((band * every) / 6.6));
    const xLabels = labels.map((label, k) => (k % every ? '' : `<text x="${r1(x0 + band * k + band / 2)}" y="${y1 + 16}" text-anchor="middle">${esc(clip(label, width))}</text>`)).join('');
    const below = (sk, k) => (stacked ? series.slice(0, sk).reduce((sum, p) => sum + (isNum(p.data[k]) ? Math.max(0, p.data[k]) : 0), 0) : 0);
    const title = (s, k) => `<title>${esc(labels[k])} · ${esc(s.name)}: ${fmt(s.data[k])}${unit ? ` ${esc(unit)}` : ''}</title>`;

    const marks = series.map((s, sk) => {
        if (bars) {
            const inner = band * 0.7;
            const w = stacked ? inner : inner / series.length;
            return `<g class="${color(sk)}">${labels.map((_, k) => {
                if (!isNum(s.data[k])) return '';
                const from = below(sk, k);
                const [a, b] = [y(from), y(from + s.data[k])];
                const x = x0 + band * k + (band - inner) / 2 + (stacked ? 0 : w * sk);
                return `<rect class="sv-chart-fill" x="${r1(x)}" y="${r1(Math.min(a, b))}" width="${r1(Math.max(1, w - 1))}" height="${r1(Math.abs(b - a))}" rx="2">${title(s, k)}</rect>`;
            }).join('')}</g>`;
        }
        const stack = stacked && type === 'area';
        const pts = labels.map((_, k) => (isNum(s.data[k]) ? [x0 + band * k + band / 2, y((stack ? below(sk, k) : 0) + s.data[k]), k] : null)).filter(Boolean);
        if (!pts.length) return '';
        const line = type === 'spline' ? smoothPath(pts) : pts.map(([px, py], k) => `${k ? 'L' : 'M'}${r1(px)} ${r1(py)}`).join('');
        const dots = type === 'scatter' || pts.length <= 24 ? pts.map(([px, py, k]) => `<circle class="sv-chart-fill" cx="${r1(px)}" cy="${r1(py)}" r="${type === 'scatter' ? 4 : 3}">${title(s, k)}</circle>`).join('') : '';
        if (type === 'scatter') return `<g class="${color(sk)}">${dots}</g>`;
        const base = stack ? pts.map(([px, , k]) => [px, y(below(sk, k))]).reverse() : [[pts.at(-1)[0], y(Math.max(lo, 0))], [pts[0][0], y(Math.max(lo, 0))]];
        const area = type === 'area' ? `<path class="sv-chart-area" d="${line}${base.map(([px, py]) => `L${r1(px)} ${r1(py)}`).join('')}Z"/>` : '';
        return `<g class="${color(sk)}">${area}<path class="sv-chart-line" d="${line}"/>${dots}</g>`;
    }).join('');
    return `${grid}${xLabels}${axis}${marks}`;
}

// An <svg> string for the chart. `name` becomes its accessible label.
export function chartSvg(data, type = 'column', { name = '' } = {}) {
    const kind = CHART_TYPES.includes(type) ? type : 'column';
    const chart = normalise(data, kind);
    const withLegend = kind !== 'pie' && chart.series.length > 1;
    const bottom = H - (withLegend || kind === 'pie' ? 26 : 0);
    const body = kind === 'pie' ? pie(chart, bottom)
        : kind === 'bar' ? horizontalBars(chart, bottom)
            : cartesian(chart, kind, bottom);
    const label = name || chart.series.map((s) => s.name).join(', ');
    return `<svg class="sv-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${body}${withLegend ? legend(chart.series.map((s) => s.name), H - 10) : ''}</svg>`;
}

// The numbers behind a chart as an HTML table: the accessible, copyable twin shown under every chart.
export function chartTable(data) {
    const chart = normalise(data, 'column');
    const cell = (v) => (Array.isArray(v) ? v.map(fmt).join(', ') : v == null ? '' : isNum(v) ? fmt(v) : String(v));
    const head = `<tr><th></th>${chart.series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr>`;
    const rows = chart.labels.map((label, k) => `<tr><th>${esc(label)}</th>${chart.series.map((s) => `<td>${esc(cell(s.data[k]))}</td>`).join('')}</tr>`).join('');
    return `<div class="sv-table"><table>${head}${rows}</table></div>`;
}
