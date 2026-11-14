// The HTML of a document from the model: the head, the review summary, "Read first", the blocks with their state
// and findings, enrichment inserts in their places. A plain string, no DOM; actions go through data-action and
// are handled by app.js.
import { classify, diffHtml } from '../core/delta.js';
import { plural } from '../core/prompt.js';
import { OPEN_STATUSES } from '../core/state.js';
import { renderBlockBody } from '../render/adapters.js';
import { analysisBody } from '../render/analysis.js';
import { escapeHtml, renderInline } from '../render/md.js';
import { icon } from './icons.js';
import { sortFindings } from './model.js';

const ANALYSIS_REPORT = 'analysis.md';
const STATE_LABELS = { new: 'new', changed: 'changed' };
const CHECKED_REFS = /^(?:(?:FR|NFR|SC)-\d{3}[a-z]?|US\d+(?:·AS\d+)?)$/;
const TASK_ITEM_RE = /^\s*[-*+]\s+\[([ xX])\]\s+T\d{3}/;

const identity = (html) => html;
const count = (n, one, many) => `${n} ${plural(n, one, many)}`;

function markMissingRefs(html, allRefs) {
    return html.replace(/<a class="sv-ref" data-ref="([^"]+)"/g, (whole, ref) => {
        const id = ref.replace(/&amp;/g, '&');
        return CHECKED_REFS.test(id) && !allRefs[id] ? `<a class="sv-ref is-missing" title="No document of the feature defines it" data-ref="${ref}"` : whole;
    });
}

function insertHtml(insert, sanitize) {
    return `<section class="sv-insert" data-insert="${escapeHtml(insert.key)}">`
        + `<div class="sv-insert-inner" data-anchor-root data-doc="${escapeHtml(insert.file)}" data-block="${escapeHtml(insert.key)}">${sanitize(insert.html)}</div>`
        + `</section>`;
}

function marksHtml(blockFindings, notes) {
    const open = blockFindings.filter((f) => !f.decision);
    const parts = [];
    if (open.length) {
        const top = sortFindings(open)[0].sev;
        parts.push(`<button class="sv-mark" data-sev="${top}" data-action="findings" title="Findings of the block">${icon('flag')}${open.length}</button>`);
    }
    if (notes) parts.push(`<button class="sv-mark" data-kind="notes" data-action="notes" title="Notes of the block">${icon('comment')}${notes}</button>`);
    return `<div class="sv-marks">${parts.join('')}</div>`;
}

// The headings at the start of a block: all but the last are empty template sections ("User Scenarios & Testing")
// that the block absorbed; in the continuous document they show as section headings. The last one is the heading
// of the block itself.
function leadingHeadings(block) {
    const heads = [];
    for (const u of block.units) {
        if (u.kind !== 'heading') break;
        heads.push(u);
    }
    return { carried: heads.slice(0, -1), own: heads.at(-1) ?? null };
}

const headingTag = (level) => (level <= 2 ? 'h2' : level === 3 ? 'h3' : 'h4');

function blockHtml(doc, block, ctx) {
    const { delta, findings, notes, gists, allRefs } = ctx;
    const state = delta[block.id]?.state || 'unread';
    const blockFindings = findings.filter((f) => f.block === block.id);
    const noteCount = notes.filter((n) => n.block === block.id).length;
    const prio = block.prio ? `<span class="sv-prio" data-prio="${block.prio}">${block.prio}</span>` : '';
    const badge = STATE_LABELS[state] ? `<span class="sv-badge-state" data-state="${state}">${STATE_LABELS[state]}</span>` : '';
    const tasks = block.units.map((u) => TASK_ITEM_RE.exec(u.text)).filter(Boolean);
    const doneCount = tasks.filter((m) => m[1] !== ' ').length;
    const progress = tasks.length ? `<span class="sv-progress-chip" data-full="${doneCount === tasks.length}">${doneCount}/${tasks.length} done</span>` : '';
    const gist = gists[block.id] ? `<p class="sv-gist">${escapeHtml(gists[block.id])}</p>` : '';
    const read = state === 'seen';
    const body = ctx.bodyOf?.(block) ?? markMissingRefs(renderBlockBody(block), allRefs);
    const diff = state === 'changed' && delta[block.id].prevText !== null
        ? `<button class="sv-diff-toggle" type="button" data-action="diff">${icon('diff')}Changed since you read it</button><div class="sv-diff" hidden>${diffHtml(delta[block.id].prevText, block.text)}</div>`
        : '';
    const { carried, own } = leadingHeadings(block);
    const isTitle = own && own.level === 1;
    const titled = own && !isTitle;
    // The head carries only the state (a check mark); the button that marks the block as read sits under the body,
    // where it is clear which section it belongs to.
    const readMark = read && titled ? `<span class="sv-read-mark" role="img" aria-label="Read" title="Read">${icon('check')}</span>` : '';
    const tools = `<div class="sv-block-tools">${marksHtml(blockFindings, noteCount)}${readMark}</div>`;
    const foot = `<footer class="sv-block-foot"><button class="sv-read" type="button" data-action="read" aria-pressed="${read}" title="${read ? 'Mark as unread (r)' : 'Mark as read (r)'}">`
        + `${icon('check')}<span>${read ? 'Read' : 'Mark as read'}</span></button></footer>`;
    const carriedHtml = carried.filter((h) => h.level > 1).map((h) => `<${headingTag(h.level)} class="sv-carried sv-h${Math.min(4, h.level)}">${renderInline(h.title.replace(/\s*\*\([^)]*\)\*/g, ''))}</${headingTag(h.level)}>`).join('');
    const tag = headingTag(block.level);
    const title = titled
        ? `<${tag} class="sv-block-title sv-h${Math.min(4, block.level)}">${renderInline(block.title)}${prio}${progress}${badge}</${tag}>`
        : `<div class="sv-block-title sv-block-title--quiet">${badge}${progress}</div>`;
    return carriedHtml
        + `<article class="sv-block${titled ? '' : ' sv-block--flow'}" id="b-${escapeHtml(block.id)}" data-block="${escapeHtml(block.id)}" data-state="${state}" data-doc="${escapeHtml(doc.doc)}" data-level="${block.level}">`
        + `<header class="sv-block-head">${title}${tools}${gist}</header>`
        + `<div class="sv-block-body" data-anchor-root data-doc="${escapeHtml(doc.doc)}" data-block="${escapeHtml(block.id)}">${body}</div>`
        + diff
        + foot
        + `</article>`;
}

function headHtml(model, doc, findings) {
    const open = findings.filter((f) => !f.decision).length;
    const first = doc.blocks[0];
    const titleUnit = first?.units.find((u) => u.kind === 'heading' && u.level === 1);
    const title = titleUnit ? renderInline(titleUnit.title) : escapeHtml(doc.label);
    const sub = [doc.label, doc.doc, count(doc.blocks.length, 'block', 'blocks'), open ? count(open, 'open finding', 'open findings') : 'no findings'];
    return `<header class="sv-doc-head"><h1 class="sv-doc-title">${title}</h1><div class="sv-doc-sub">${sub.map(escapeHtml).join(' · ')}</div></header>`;
}

function tldrHtml(tldr) {
    if (!tldr) return '';
    const stale = tldr.stale ? ' <span class="sv-hint">— the review is out of date: the document has changed since</span>' : '';
    return `<section class="sv-tldr"><h2>Summary${stale}</h2><p>${renderInline(tldr.text)}</p></section>`;
}

function firstHtml(findings, titles) {
    const high = findings.filter((f) => f.sev === 'high' && !f.decision);
    if (!high.length) return '';
    const items = high.map((f) => `<li><a href="#b=${encodeURIComponent(f.block || '')}" data-finding="${escapeHtml(f.id)}">${escapeHtml(titles[f.block] || 'Document')}</a> — ${escapeHtml(f.text)}</li>`);
    return `<section class="sv-first"><h2>${icon('flag')}Read first</h2><ul>${items.join('')}</ul></section>`;
}

// sanitize cleans the HTML of enrichment inserts (DOMPurify in the browser).
export function docHtml(model, docName, { sanitize = identity } = {}) {
    if (docName === 'overview') {
        const inserts = model.views.overview || [];
        return `<header class="sv-doc-head"><h1 class="sv-doc-title">Feature overview</h1><div class="sv-doc-sub">views/overview.view.html</div></header>`
            + (inserts.length ? inserts.map((i) => insertHtml(i, sanitize)).join('') : '<p class="sv-empty">No overview yet.</p>');
    }
    const doc = model.docs.find((d) => d.doc === docName);
    if (!doc) return '<p class="sv-empty">No such document.</p>';
    const state = model.state;
    const decisions = state.findings || {};
    const findings = (model.findings[doc.doc] || []).map((f) => ({ ...f, decision: decisions[f.id]?.decision || null }));
    const notes = state.notes.filter((n) => n.doc === doc.doc && OPEN_STATUSES.has(n.status));
    const delta = classify(doc.blocks, state.reads?.[doc.doc] || {}, state.known?.[doc.doc] || []);
    const titles = Object.fromEntries(doc.blocks.map((b) => [b.id, b.title]));
    const ctx = { delta, findings, notes, gists: model.gists[doc.doc] || {}, allRefs: model.allRefs };
    if (doc.doc === ANALYSIS_REPORT) ctx.bodyOf = (block) => markMissingRefs(analysisBody(block), model.allRefs);
    const inserts = model.views[doc.doc] || [];
    const at = (position, block) => inserts.filter((i) => i.position === position && i.block === block).map((i) => insertHtml(i, sanitize)).join('');
    const orphans = inserts.filter((i) => (i.position === 'after' || i.position === 'before') && !i.block);

    let html = headHtml(model, doc, findings) + tldrHtml(model.tldr[doc.doc]) + firstHtml(findings, titles);
    html += inserts.filter((i) => i.position === 'top').map((i) => insertHtml(i, sanitize)).join('');
    for (const block of doc.blocks) html += at('before', block.id) + blockHtml(doc, block, ctx) + at('after', block.id);
    html += inserts.filter((i) => i.position === 'bottom').map((i) => insertHtml(i, sanitize)).join('');
    if (orphans.length) {
        html += `<div class="sv-banner">Enrichments without a place (their target is gone from the document): ${orphans.map((o) => escapeHtml(o.target)).join(', ')}</div>`;
        html += orphans.map((i) => insertHtml(i, sanitize)).join('');
    }
    return html;
}
