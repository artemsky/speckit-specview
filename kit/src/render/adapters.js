// Block body → HTML of the kit's components. The structure is recognised by the conventions of the Spec Kit
// templates, so the agent writes plain markdown and the components appear on their own: requirements,
// Given/When/Then scenarios, "**Key**: value" fields, clarification questions and answers, GFM callouts, mermaid,
// file trees, constitution gates. Whatever is not recognised stays ordinary markdown — nothing is lost.
import hljs from '../../vendor/highlight.js';
import { CHECK_RE, checkKey } from '../core/checks.js';
import { escapeHtml, renderInline, renderMd } from './md.js';

const REQ_RE = /^\s*[-*+]\s+\*\*((FR|NFR|SC)-\d{3}[a-z]?)\*\*:?\s*/;
const TASK_RE = /^\s*[-*+]\s+\[([ xX])\]\s+(T\d{3}[a-z]?)\s+((?:\[[^\]]+\]\s*)*)/;
const TAGS = { P: 'Parallel' }; // `[P]` of the tasks template; a story tag `[US1]` renders as a reference
const SCENARIO_RE = /\*\*(Given|When|Then|And|But)\*\*/;
const STEP_SPLIT_RE = new RegExp(SCENARIO_RE.source, 'g');
const QA_RE = /^\s*[-*+]\s+Q:\s*([\s\S]*?)\s*(?:→|->)\s*A:\s*([\s\S]*)$/;
const FIELD_RE = /^\*\*([^*]+?)\*\*:\s*(.*)$/;
const ALERT_RE = /^\s{0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const ITEM_MARKER_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
const ALERTS = { note: 'info', tip: 'tip', important: 'decision', warning: 'warn', caution: 'risk' };

const isRequirement = (u) => u.kind === 'item' && REQ_RE.test(u.text);
const isTask = (u) => u.kind === 'item' && TASK_RE.test(u.text);
const isScenario = (u) => u.kind === 'item' && SCENARIO_RE.test(u.text);
const isQa = (u) => u.kind === 'item' && QA_RE.test(u.text);
const isCheck = (u) => u.kind === 'item' && CHECK_RE.test(u.text);
const CHECK_ID_RE = /^(CHK\d+)\s*/;
const CHECK_TAGS_RE = /\s*\[(?!NEEDS CLARIFICATION)([^\][]+)\]\s*$/; // the `[Gap, Spec §FR-024]` tail of a checklist item

// The continuation indent of an item is removed so that marked sees the nested lists.
function dedent(text) {
    const lines = text.split('\n');
    const indents = lines.slice(1).filter((l) => l.trim()).map((l) => l.length - l.trimStart().length);
    const cut = indents.length ? Math.min(...indents) : 0;
    return [lines[0], ...lines.slice(1).map((l) => l.slice(cut))].join('\n');
}

function requirement(unit) {
    const m = REQ_RE.exec(unit.text);
    const id = m[1];
    const rest = dedent(unit.text.slice(m[0].length));
    return `<div class="sv-req" id="ref-${escapeHtml(id)}" data-ref="${escapeHtml(id)}">`
        + `<span class="sv-chip" data-kind="${m[2].toLowerCase()}">${escapeHtml(id)}</span>`
        + `<div class="sv-req-text">${renderMd(rest)}</div></div>`;
}

function task(unit) {
    const m = TASK_RE.exec(unit.text);
    const id = m[2];
    const done = m[1] !== ' ';
    const tags = [...m[3].matchAll(/\[([^\]]+)\]/g)].map((t) => t[1].trim());
    const rest = dedent(unit.text.slice(m[0].length));
    const tagHtml = tags.map((t) => (TAGS[t] ? `<span class="sv-tag" data-tag="${t}">${TAGS[t]}</span>` : renderInline(t))).join('');
    return `<div class="sv-task" id="ref-${escapeHtml(id)}" data-ref="${escapeHtml(id)}" data-done="${done}">`
        + `<span class="sv-task-box" role="img" aria-label="${done ? 'done' : 'not done'}"></span>`
        + `<span class="sv-chip" data-kind="task">${escapeHtml(id)}</span>`
        + `<div class="sv-task-main"><div class="sv-task-tags">${tagHtml}</div><div class="sv-task-text">${renderMd(rest)}</div></div></div>`;
}

// A checklist item. The box is a button: a click puts the wanted state into the batch for the agent (the viewer
// never writes markdown), and data-md is the state in the markdown, from which app.js shows "not sent" /
// "waiting for the agent".
function checkItem(unit) {
    const key = checkKey(unit.text);
    const mark = CHECK_RE.exec(unit.text);
    const done = mark[1] !== ' ';
    let rest = dedent(unit.text.slice(mark[0].length));
    const id = CHECK_ID_RE.exec(rest)?.[1] ?? null;
    if (id) rest = rest.slice(CHECK_ID_RE.exec(rest)[0].length);
    const [first, ...more] = rest.split('\n');
    const tail = CHECK_TAGS_RE.exec(first);
    const lead = tail ? first.slice(0, tail.index) : first;
    const tags = tail ? tail[1].split(',').map((t) => t.trim()).filter(Boolean) : [];
    const text = more.length ? renderMd([lead, ...more].join('\n')) : renderInline(lead);
    const tagHtml = tags.length ? ` <span class="sv-check-tags">${tags.map((t) => `<span class="sv-tag">${renderInline(t)}</span>`).join('')}</span>` : '';
    return `<li class="sv-check" data-check="${escapeHtml(key)}" data-md="${done}">`
        + `<button type="button" class="sv-check-box" role="checkbox" aria-checked="${done}" data-action="check" aria-label="${escapeHtml(id ? `Check ${id}` : 'Check item')}"></button>`
        + (id ? `<span class="sv-chip" data-kind="check">${escapeHtml(id)}</span>` : '')
        + `<div class="sv-check-main"><div class="sv-check-text">${text}${tagHtml}</div><span class="sv-check-state"></span></div></li>`;
}

function scenario(unit, story) {
    const text = unit.text.replace(ITEM_MARKER_RE, '');
    const ref = story && unit.n ? `${story}·AS${unit.n}` : null;
    const parts = text.split(STEP_SPLIT_RE);
    let html = parts[0].trim() ? `<span class="sv-step-lead">${renderInline(parts[0].trim())}</span>` : '';
    for (let k = 1; k < parts.length; k += 2) {
        const word = parts[k];
        const segment = parts[k + 1].trim().replace(/,\s*$/, '');
        html += `<span class="sv-step-row"><span class="sv-step" data-step="${word.toLowerCase()}">${escapeHtml(word)}</span> <span class="sv-step-text">${renderInline(segment)}</span></span>`;
    }
    const attrs = `${ref ? ` id="ref-${escapeHtml(ref)}"` : ''}${unit.n ? ` data-n="${unit.n}"` : ''}`;
    return `<li class="sv-scenario"${attrs}>${html}</li>`;
}

function qa(unit) {
    const m = QA_RE.exec(unit.text);
    return `<div class="sv-qa"><div class="sv-qa-q">${renderInline(m[1].trim())}</div><div class="sv-qa-a">${renderInline(m[2].trim())}</div></div>`;
}

// A "**Key**: value" paragraph: several lines in a row are several fields, a line without a key continues the
// value above it.
function fields(unit) {
    const lines = unit.text.split('\n');
    if (!FIELD_RE.test(lines[0])) return null;
    const pairs = [];
    for (const line of lines) {
        const m = FIELD_RE.exec(line);
        if (m) pairs.push([m[1].trim(), m[2]]);
        else pairs.at(-1)[1] += `\n${line}`;
    }
    return `<dl class="sv-kv">${pairs.map(([k, v]) => `<dt>${renderInline(k)}</dt><dd>${renderInline(v.trim())}</dd>`).join('')}</dl>`;
}

function quote(unit) {
    const lines = unit.text.split('\n');
    const alert = ALERT_RE.exec(lines[0]);
    if (!alert) return renderMd(unit.text);
    const inner = lines.slice(1).map((l) => l.replace(/^\s{0,3}>\s?/, '')).join('\n');
    return `<sv-callout type="${ALERTS[alert[1].toLowerCase()]}">${renderMd(inner)}</sv-callout>`;
}

// A label alias (`ts`, `yml`, `sh`) → the registered language name, which gives the `language-…` class.
const CANONICAL = new Map(hljs.listLanguages().map((name) => [hljs.getLanguage(name), name]));
const LANG_ALIASES = { jsonc: 'json', json5: 'json' };
// Data shapes in contracts are often written under ```text — such a block is guessed like one without a label.
const GUESSED = new Set(['', 'text', 'txt', 'plaintext']);

// The language of a block without a label: text that parses as JSON is json; a `Name { a: b }` or `{ a: T }`
// shape, `interface` or `type` is ts; anything else is not highlighted.
function guessLanguage(content) {
    try {
        if (/^\s*[[{]/.test(content)) {
            JSON.parse(content);
            return 'json';
        }
    } catch { /* not JSON */ }
    if (/^\s*(?:export\s+)?(?:interface|type)\s+[A-Za-z_$]/.test(content)) return 'typescript';
    if (/^\s*[A-Za-z_$][\w$<>,. ]*\s*\{[^}]*:/.test(content)) return 'typescript';
    if (/^\s*\{\s*[A-Za-z_$][\w$]*\??\s*:/.test(content)) return 'typescript';
    return null;
}

// Highlighting only wraps the text in spans: textContent stays what the markdown has, so notes anchor as before.
function highlighted(lang, content) {
    const label = lang.split(/\s+/)[0];
    const name = GUESSED.has(label) ? guessLanguage(content) : LANG_ALIASES[label] ?? label;
    const language = name ? CANONICAL.get(hljs.getLanguage(name)) : null;
    if (!language) return null;
    const html = hljs.highlight(content, { language, ignoreIllegals: true }).value;
    return `<pre class="sv-code"><code class="hljs language-${escapeHtml(language)}">${html}</code></pre>`;
}

function code(unit) {
    const lines = unit.text.split('\n');
    const lang = lines[0].replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase();
    const closed = lines.length > 1 && /^\s*(`{3,}|~{3,})\s*$/.test(lines.at(-1));
    const content = lines.slice(1, closed ? -1 : undefined).join('\n');
    if (lang === 'mermaid') return `<sv-diagram>${escapeHtml(content)}</sv-diagram>`;
    if (/[├└]──/.test(content)) return `<sv-tree>${escapeHtml(content)}</sv-tree>`;
    return highlighted(lang, content) ?? renderMd(unit.text);
}

const GATE_CELL_RE = /<td([^>]*)>([^<]*?(✅|❌|⚠️|\bPASS\b|\bFAIL\b|\bN\/A\b)[^<]*?)<\/td>/g;

function gateOf(text) {
    if (/❌|\bFAIL\b/.test(text)) return 'fail';
    if (/⚠️/.test(text)) return 'warn';
    if (/✅|\bPASS\b/.test(text)) return 'pass';
    return 'na';
}

const stripTags = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();

// The column label in every cell: on a narrow canvas a table row becomes a "label — value" card.
function labelCells(html) {
    const labels = [...(/<thead>([\s\S]*?)<\/thead>/.exec(html)?.[1] ?? '').matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1]));
    const withLabels = html.replace(/<tr>([\s\S]*?)<\/tr>/g, (row, cells) => {
        let k = 0;
        return `<tr>${cells.replace(/<td([^>]*)>/g, (_, attrs) => `<td data-label="${escapeHtml(labels[k++] ?? '')}"${attrs}>`)}</tr>`;
    });
    return { html: withLabels, cols: labels.length };
}

function table(unit) {
    const rendered = renderMd(unit.text).replace(GATE_CELL_RE, (_, attrs, text) => `<td${attrs}><span class="sv-gate" data-gate="${gateOf(text)}">${text}</span></td>`);
    const { html, cols } = labelCells(rendered);
    return `<div class="sv-table" data-cols="${cols}">${html}</div>`;
}

// The story number for scenario IDs: spec:us3 → US3.
const storyOf = (block) => {
    const m = /:us(\d+)(?:~|$)/.exec(block.id);
    return m ? `US${m[1]}` : null;
};

// options.table — a custom table renderer (null falls back to the usual one): this is how the analysis report
// shows its findings table compactly.
export function renderBlockBody(block, options = {}) {
    const units = block.units;
    const story = storyOf(block);
    const checklist = block.file?.startsWith('checklists-');
    const out = [];
    let k = 0;
    while (k < units.length && units[k].kind === 'heading') k++; // the block heading goes to the block header
    while (k < units.length) {
        const unit = units[k];
        if (checklist && isCheck(unit)) {
            const run = [];
            while (k < units.length && isCheck(units[k])) run.push(checkItem(units[k++]));
            out.push(`<ul class="sv-checks">${run.join('')}</ul>`);
            continue;
        }
        if (isRequirement(unit)) {
            const run = [];
            while (k < units.length && isRequirement(units[k])) run.push(requirement(units[k++]));
            out.push(`<div class="sv-reqs">${run.join('')}</div>`);
            continue;
        }
        if (isTask(unit)) {
            const run = [];
            while (k < units.length && isTask(units[k])) run.push(task(units[k++]));
            out.push(`<div class="sv-tasks">${run.join('')}</div>`);
            continue;
        }
        if (isScenario(unit)) {
            const run = [];
            while (k < units.length && isScenario(units[k])) run.push(scenario(units[k++], story));
            out.push(`<ol class="sv-scenarios">${run.join('')}</ol>`);
            continue;
        }
        if (isQa(unit)) {
            const run = [];
            while (k < units.length && isQa(units[k])) run.push(qa(units[k++]));
            out.push(`<div class="sv-qas">${run.join('')}</div>`);
            continue;
        }
        if (unit.kind === 'item') {
            const run = [];
            while (k < units.length && units[k].kind === 'item' && !isRequirement(units[k]) && !isTask(units[k]) && !isScenario(units[k]) && !isQa(units[k])) run.push(units[k++].text);
            out.push(renderMd(run.join('\n')));
            continue;
        }
        k++;
        switch (unit.kind) {
            case 'heading': out.push(`<h${Math.min(6, unit.level + 1)} class="sv-subhead">${renderInline(unit.title)}</h${Math.min(6, unit.level + 1)}>`); break;
            case 'pseudo': out.push(`<div class="sv-label">${renderInline(unit.title)}</div>`); break;
            case 'para': out.push(fields(unit) ?? renderMd(unit.text)); break;
            case 'quote': out.push(quote(unit)); break;
            case 'code': out.push(code(unit)); break;
            case 'table': out.push(options.table?.(unit) ?? table(unit)); break;
            default: break; // hr and template comments are not shown
        }
    }
    return out.join('\n');
}

// The text of a reference popover: without the list marker, the checkbox, the ID and the tags — those show in
// the status line.
export function refPreview(id, text) {
    const task = TASK_RE.exec(text);
    if (task) {
        const tags = [...task[3].matchAll(/\[([^\]]+)\]/g)].map((t) => t[1].trim());
        const meta = [task[1] === ' ' ? 'Not done' : 'Done', ...tags.map((t) => TAGS[t] || t)];
        return { text: text.slice(task[0].length).replace(/\s+/g, ' ').trim(), meta: meta.join(' · ') };
    }
    const req = REQ_RE.exec(text);
    if (req) return { text: text.slice(req[0].length).replace(/\s+/g, ' ').trim(), meta: '' };
    return { text: text.replace(ITEM_MARKER_RE, '').replace(/\s+/g, ' ').trim(), meta: '' };
}
