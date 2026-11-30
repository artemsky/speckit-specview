// The kit's own components — Custom Elements in the light DOM (their text can be selected and commented on,
// and they share the page styles). Most are CSS only (sv-callout, sv-stat, sv-option, sv-card…); the ones here
// need behaviour. mermaid is the only heavy library and loads lazily, when a diagram is on the page.
import { chartSvg, chartTable, CHART_TYPES } from '../render/chart.js';
import { escapeHtml } from '../render/md.js';

let counter = 0;
let embedResolver = () => null;
export const setEmbedResolver = (fn) => { embedResolver = fn; };

const isDark = () => {
    const theme = document.documentElement.dataset.theme;
    return theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};
const rendered = (el) => {
    el.setAttribute('data-ready', '');
    el.dispatchEvent(new CustomEvent('sv-rendered', { bubbles: true }));
};
const parseJson = (el) => {
    try {
        return JSON.parse(el.textContent);
    } catch (e) {
        el.title = `The data is not JSON: ${e.message}`;
        return null;
    }
};
// What a component shows when it cannot draw: the source, readable, with the reason on top.
const fallback = (el, source, reason) => {
    el.innerHTML = `<p class="sv-fallback-note">${escapeHtml(reason)}</p><pre><code>${escapeHtml(source.trim())}</code></pre>`;
    el.classList.add('is-fallback');
};

// The server answers /api/lib/mermaid.js with a re-export of the pinned build, or `null` when the project
// turned diagrams off. Offline, the import fails — both cases fall back to the diagram source.
let mermaidLoad = null;
const loadMermaid = () => (mermaidLoad ??= import('/api/lib/mermaid.js').then((m) => m.default, () => undefined));

class SvDiagram extends HTMLElement {
    async connectedCallback() {
        if (this.hasAttribute('data-ready') || this._busy) return;
        this._busy = true;
        const source = this._source ??= this.textContent;
        try {
            const mermaid = await loadMermaid();
            if (!mermaid) {
                fallback(this, source, mermaid === null ? 'Diagrams are turned off (mermaid: off) — showing the source.' : 'The diagram library could not be loaded (offline?) — showing the source.');
                return;
            }
            mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark() ? 'dark' : 'neutral', fontFamily: 'ui-sans-serif, system-ui, sans-serif' });
            const { svg } = await mermaid.render(`sv-diagram-${++counter}`, source);
            this.innerHTML = svg;
            this.setAttribute('role', 'img');
            this.setAttribute('aria-label', this.getAttribute('name') || 'Diagram');
            rendered(this);
        } catch (e) {
            fallback(this, source, `The diagram could not be drawn: ${e.message}`);
        } finally {
            this._busy = false;
        }
    }
}

class SvChart extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready')) return;
        const data = parseJson(this);
        if (!data) return;
        const type = CHART_TYPES.includes(this.getAttribute('type')) ? this.getAttribute('type') : 'column';
        const name = this.getAttribute('name') || data.title || '';
        try {
            const title = name ? `<p class="sv-chart-title">${escapeHtml(name)}</p>` : '';
            this.innerHTML = `${title}<div class="sv-chart-box">${chartSvg(data, type, { name })}</div><details><summary>Data</summary>${chartTable(data)}</details>`;
            rendered(this);
        } catch (e) {
            this.title = `The chart could not be drawn: ${e.message}`;
        }
    }
}

class SvMatrix extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready')) return;
        const data = parseJson(this);
        if (!data) return;
        const numbers = data.cells.flat().filter((v) => typeof v === 'number');
        const min = data.min ?? Math.min(...numbers);
        const max = data.max ?? Math.max(...numbers);
        const hot = data.scale === 'risk' ? '--high' : '--accent';
        const cell = (v) => {
            if (typeof v !== 'number') return `<td>${escapeHtml(String(v ?? ''))}</td>`;
            const share = max === min ? 0.5 : (v - min) / (max - min);
            return `<td style="background: color-mix(in srgb, var(${hot}) ${Math.round(12 + share * 60)}%, var(--surface-2))">${v}</td>`;
        };
        const head = `<tr><th></th>${data.cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>`;
        const rows = data.rows.map((r, k) => `<tr><th>${escapeHtml(r)}</th>${(data.cells[k] || []).map(cell).join('')}</tr>`).join('');
        this.innerHTML = `<table>${head}${rows}</table>`;
        rendered(this);
    }
}

class SvTabs extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready')) return;
        const tabs = [...this.querySelectorAll(':scope > sv-tab')];
        const nav = document.createElement('div');
        nav.className = 'sv-tabs-nav';
        nav.setAttribute('role', 'tablist');
        tabs.forEach((tab, k) => {
            const button = document.createElement('button');
            button.className = 'btn';
            button.type = 'button';
            button.textContent = tab.getAttribute('name') || `Tab ${k + 1}`;
            button.setAttribute('role', 'tab');
            button.addEventListener('click', () => this.show(k));
            nav.append(button);
        });
        this.prepend(nav);
        this.show(0);
        rendered(this);
    }

    show(index) {
        const tabs = [...this.querySelectorAll(':scope > sv-tab')];
        const buttons = [...this.querySelectorAll(':scope > .sv-tabs-nav > button')];
        tabs.forEach((tab, k) => { tab.hidden = k !== index; });
        buttons.forEach((b, k) => { b.setAttribute('aria-selected', String(k === index)); b.setAttribute('aria-pressed', String(k === index)); });
    }
}

class SvTree extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready')) return;
        const lines = this.textContent.replace(/^\n+|\s+$/g, '').split('\n');
        this.innerHTML = lines.map((line) => {
            const [path, ...comment] = line.split(/\s+#\s+/);
            const name = path.replace(/^[\s│├└─]+/, '');
            const lead = path.slice(0, path.length - name.length);
            const cls = name.endsWith('/') ? 'sv-tree-dir' : 'sv-tree-file';
            const note = comment.length ? ` <span class="sv-tree-note"># ${escapeHtml(comment.join(' # '))}</span>` : '';
            return `${escapeHtml(lead)}<span class="${cls}">${escapeHtml(name)}</span>${note}`;
        }).join('\n');
        rendered(this);
    }
}

class SvStep extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready') || !this.getAttribute('name')) return;
        const title = document.createElement('span');
        title.className = 'sv-step-title';
        title.textContent = this.getAttribute('name');
        this.prepend(title);
        this.setAttribute('data-ready', '');
    }
}

class SvEmbed extends HTMLElement {
    connectedCallback() {
        if (this.hasAttribute('data-ready')) return;
        const ref = this.getAttribute('ref');
        const found = ref ? embedResolver(ref) : null;
        if (!found) {
            this.classList.add('is-missing');
            this.textContent = `${ref || '(no ref)'} is not in the feature's documents`;
            return;
        }
        this.innerHTML = `${found.html}<a class="sv-embed-src" data-ref="${escapeHtml(ref)}" href="#ref=${encodeURIComponent(ref)}">${escapeHtml(found.label)}</a>`;
        // An embedded copy must leave navigation anchors on the source document.
        for (const anchor of this.querySelectorAll('[id^="ref-"]')) anchor.removeAttribute('id');
        rendered(this);
    }
}

const ELEMENTS = { 'sv-diagram': SvDiagram, 'sv-chart': SvChart, 'sv-matrix': SvMatrix, 'sv-tabs': SvTabs, 'sv-tree': SvTree, 'sv-step': SvStep, 'sv-embed': SvEmbed };

export function defineComponents() {
    for (const [name, element] of Object.entries(ELEMENTS)) if (!customElements.get(name)) customElements.define(name, element);
}
