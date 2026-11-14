// Enrichments of a document: specs/<feature>/views/<doc>.view.html — fragments the agent writes with kit
// components only. Every piece sits in <sv-insert after|before="ID"> or <sv-insert top|bottom>; styles, scripts
// and event handlers are forbidden because look and behaviour live in the kit, not in the artifact. The data of
// a chart or a matrix is the JSON text of its element.

// The kit's authoring components (see references/components.md).
export const COMPONENTS = new Set([
    'sv-insert', 'sv-embed', 'sv-diagram', 'sv-chart', 'sv-stats', 'sv-stat', 'sv-matrix', 'sv-compare', 'sv-option',
    'sv-steps', 'sv-step', 'sv-timeline', 'sv-event', 'sv-tabs', 'sv-tab', 'sv-grid', 'sv-card', 'sv-kv', 'sv-tree',
    'sv-callout', 'sv-badge', 'sv-section',
]);
const PLAIN = new Set(['p', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'code', 'pre', 'a', 'br', 'h3', 'h4', 'table',
    'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'span', 'small', 'del', 'ins', 'dl', 'dt', 'dd']);
const DATA_HOSTS = new Set(['sv-chart', 'sv-matrix']);
const POSITIONS = ['after', 'before', 'top', 'bottom'];
const VOID = new Set(['br']);

const TAG_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const ATTR_RE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function attrsOf(source) {
    const attrs = {};
    for (const m of source.matchAll(ATTR_RE)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
    return attrs;
}

const lineAt = (html, index) => html.slice(0, index).split('\n').length;

// The stream of tags and text: {type: open|close|text, name, attrs, index, end}. The content of <script> is not parsed.
function tokens(html) {
    const out = [];
    let last = 0;
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(html))) {
        if (m.index > last) out.push({ type: 'text', text: html.slice(last, m.index), index: last });
        last = TAG_RE.lastIndex;
        if (m[0].startsWith('<!--')) continue;
        const name = m[2].toLowerCase();
        if (m[1]) {
            out.push({ type: 'close', name, index: m.index, end: last });
            continue;
        }
        const token = { type: 'open', name, attrs: attrsOf(m[3] || ''), index: m.index, end: last, selfClosing: !!m[4] || VOID.has(name) };
        out.push(token);
        if (name === 'script') {
            const close = html.toLowerCase().indexOf('</script>', last);
            const stop = close < 0 ? html.length : close;
            token.content = html.slice(last, stop);
            if (close >= 0) out.push({ type: 'close', name: 'script', index: close, end: close + 9 });
            last = close < 0 ? html.length : close + 9;
            TAG_RE.lastIndex = last;
        }
    }
    if (last < html.length) out.push({ type: 'text', text: html.slice(last), index: last });
    return out;
}

function positionOf(attrs) {
    const found = POSITIONS.find((p) => p in attrs);
    if (!found) return { position: null, target: null };
    return { position: found, target: found === 'after' || found === 'before' ? attrs[found] : null };
}

// The top-level inserts: [{position, target, html, line, attrs}].
export function parseView(html) {
    const inserts = [];
    let depth = 0;
    let current = null;
    for (const token of tokens(html)) {
        if (token.type === 'open' && token.name === 'sv-insert' && depth === 0) {
            current = { ...positionOf(token.attrs), attrs: token.attrs, line: lineAt(html, token.index), start: token.end };
            depth = 1;
            continue;
        }
        if (!current) continue;
        if (token.type === 'open' && token.name === 'sv-insert' && !token.selfClosing) depth++;
        if (token.type === 'close' && token.name === 'sv-insert' && --depth === 0) {
            inserts.push({ position: current.position, target: current.target, attrs: current.attrs, line: current.line, html: html.slice(current.start, token.index) });
            current = null;
        }
    }
    return inserts;
}

// Where to insert: a reference ID (FR-031, US3), or a block ID with or without the document prefix.
export function resolveTarget(target, blocks, refs) {
    if (!target) return null;
    if (refs[target]) return refs[target].block;
    if (blocks.some((b) => b.id === target)) return target;
    const short = blocks.find((b) => b.id.split(':').slice(1).join(':') === target);
    return short ? short.id : null;
}

// The problems of a fragment; empty means it is fine. allRefs holds the references of all the feature's documents (for sv-embed).
export function lintView(html, { blocks, refs, allRefs = refs } = {}) {
    const errors = [];
    const at = (token) => `line ${lineAt(html, token.index)}`;
    const stack = [];
    const dataOpen = new Map();
    for (const token of tokens(html)) {
        if (token.type === 'text') {
            if (!stack.length && token.text.trim()) errors.push(`${at(token)}: text outside <sv-insert> will not be shown`);
            continue;
        }
        if (token.type === 'close') {
            const k = stack.lastIndexOf(token.name);
            if (k >= 0) stack.length = k;
            const open = dataOpen.get(token.name);
            if (open) {
                dataOpen.delete(token.name);
                try {
                    JSON.parse(html.slice(open.end, token.index));
                } catch (e) {
                    errors.push(`${at(open)}: the data of <${token.name}> is not JSON (${e.message})`);
                }
            }
            continue;
        }
        const { name, attrs } = token;
        if (name === 'style') errors.push(`${at(token)}: <style> is not allowed — styles live in the kit`);
        else if (name === 'script') errors.push(`${at(token)}: <script> is not allowed — write chart data as JSON text right inside <sv-chart>`);
        else if (name.startsWith('sv-') && !COMPONENTS.has(name)) errors.push(`${at(token)}: <${name}> is not a kit component`);
        else if (!name.startsWith('sv-') && !PLAIN.has(name)) errors.push(`${at(token)}: <${name}> is not allowed`);
        if (!stack.length && name !== 'sv-insert') errors.push(`${at(token)}: <${name}> outside <sv-insert> will not be shown`);
        for (const attr of Object.keys(attrs)) {
            if (attr === 'style') errors.push(`${at(token)}: the style= attribute is not allowed`);
            if (attr.startsWith('on')) errors.push(`${at(token)}: the ${attr}= handler is not allowed`);
        }
        if (name === 'a' && /^\s*javascript:/i.test(attrs.href || '')) errors.push(`${at(token)}: javascript: links are not allowed`);
        if (name === 'sv-insert') {
            const { position, target } = positionOf(attrs);
            if (!position) errors.push(`${at(token)}: <sv-insert> has no position — it needs one of after|before|top|bottom`);
            else if (target !== null && !resolveTarget(target, blocks, refs)) errors.push(`${at(token)}: <sv-insert ${position}="${target}"> — the document has no such place`);
        }
        if (name === 'sv-embed') {
            if (!attrs.ref) errors.push(`${at(token)}: <sv-embed> has no ref`);
            else if (!allRefs[attrs.ref]) errors.push(`${at(token)}: <sv-embed ref="${attrs.ref}"> — the feature has no such ID`);
        }
        if (DATA_HOSTS.has(name) && !token.selfClosing) dataOpen.set(name, token);
        if (!token.selfClosing && name !== 'script') stack.push(name);
    }
    return errors;
}
