// The CLI commands as functions: they return data; printing and exit codes belong to specview.mjs.
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analysisFindings } from '../../kit/src/core/analysis.js';
import { findQuote, reanchor } from '../../kit/src/core/anchors.js';
import { buildBlocks, indexRefs, refAt } from '../../kit/src/core/blocks.js';
import { checklistItems, parseCheckRef } from '../../kit/src/core/checks.js';
import { ingestDoc, locateFinding, validateReview } from '../../kit/src/core/findings.js';
import { lintDoc } from '../../kit/src/core/lint.js';
import { buildPrompt } from '../../kit/src/core/prompt.js';
import { lintView } from '../../kit/src/core/views.js';
import { chartSvg, chartTable } from '../../kit/src/render/chart.js';
import { escapeHtml } from '../../kit/src/render/md.js';
import { buildModel } from '../../kit/src/ui/model.js';
import { docHtml } from '../../kit/src/ui/render-doc.js';
import { ANALYSIS, docHash, listDocs, readDoc, viewFile } from './docs.mjs';
import { applyCommand, locateFeature, repoInfo } from './repo.mjs';
import { cachePaths, ensureCache, readConfig, readJson, readState, resetFeatureState, SETTING_KEYS, updateJson, updateState, writeSetting } from './store.mjs';

export const featureUrl = (feature, worktree, port, session = '') => `http://127.0.0.1:${port}/f/${encodeURIComponent(feature)}/?wt=${encodeURIComponent(worktree)}${session ? `&session=${encodeURIComponent(session)}` : ''}`;

const EMPTY_FINDINGS = () => ({ v: 1, docs: {} });

// Everything about a feature that both the CLI and the server need.
export function loadFeature(featureDir) {
    const where = locateFeature(featureDir);
    const paths = cachePaths(where.main, where.feature);
    const docs = listDocs(where.dir, paths.dir).map((d) => {
        const text = readDoc(d.path);
        return { ...d, text, hash: docHash(text), blocks: buildBlocks(text, d.key) };
    });
    for (const d of docs) d.refs = indexRefs(d.blocks);
    return { ...where, paths, docs };
}

const allRefsOf = (docs) => Object.assign({}, ...docs.map((d) => d.refs).reverse());

// Enrichment files of the feature with their lint errors: [{file, doc, errors}].
export function viewsOf(feature) {
    const out = [];
    const allRefs = allRefsOf(feature.docs);
    const files = [...feature.docs.map((d) => ({ file: viewFile(d.doc), doc: d })), { file: 'views/overview.view.html', doc: null }];
    for (const { file, doc } of files) {
        const path = join(feature.dir, file);
        if (!existsSync(path)) continue;
        const html = readFileSync(path, 'utf8');
        const errors = doc ? lintView(html, { blocks: doc.blocks, refs: doc.refs, allRefs }) : lintView(html, { blocks: [], refs: {}, allRefs });
        out.push({ file, doc: doc ? doc.doc : null, errors });
    }
    return out;
}

export function statusCommand(featureDir) {
    const feature = loadFeature(featureDir);
    ensureCache(feature.main, feature.feature);
    const findings = readJson(feature.paths.findings, EMPTY_FINDINGS());
    const state = readState(feature.main, feature.feature);
    const config = readConfig(feature.main);
    const stale = feature.docs.filter((d) => d.reviewable && findings.docs[d.doc]?.docHash !== d.hash).map((d) => d.doc);
    const previous = Object.fromEntries(stale.filter((doc) => findings.docs[doc]).map((doc) => [doc,
        findings.docs[doc].findings.map((f) => ({ id: f.id, flag: f.flag, at: f.at, text: f.text, decision: state.findings[f.id]?.decision ?? null }))]));
    return {
        feature: feature.feature,
        featureDir: feature.dir,
        worktree: feature.worktree?.id ?? 'main',
        mode: config.mode,
        url: featureUrl(feature.feature, feature.worktree?.id ?? 'main', config.port),
        applyCommand: applyCommand(feature.worktree?.path ?? feature.main),
        docs: feature.docs.map((d) => ({ doc: d.doc, hash: d.hash, reviewable: d.reviewable, reviewed: findings.docs[d.doc]?.docHash === d.hash, blocks: d.blocks.length })),
        stale,
        previous,
        incoming: feature.paths.incoming,
        analysis: feature.paths.analysis,
        views: viewsOf(feature),
    };
}

export function ingestCommand(featureDir, { now = new Date().toISOString() } = {}) {
    const feature = loadFeature(featureDir);
    const { incoming, findings } = feature.paths;
    const files = existsSync(incoming) ? readdirSync(incoming).filter((f) => f.endsWith('.json')) : [];
    const result = { ok: true, docs: {}, errors: {} };
    const accepted = [];
    for (const file of files) {
        const path = join(incoming, file);
        let review;
        try {
            review = JSON.parse(readFileSync(path, 'utf8'));
        } catch (e) {
            result.errors[file] = [`not JSON: ${e.message}`];
            continue;
        }
        const doc = feature.docs.find((d) => d.doc === review.doc);
        const errors = validateReview(review);
        if (!errors.length && !doc) errors.push(`doc: the feature has no "${review.doc}"`);
        if (errors.length) {
            result.errors[review.doc || file] = errors;
            continue;
        }
        accepted.push({ path, review, doc });
    }
    if (accepted.length) {
        updateJson(findings, EMPTY_FINDINGS(), (data) => {
            for (const { review, doc } of accepted) data.docs[doc.doc] = ingestDoc(data.docs[doc.doc], review, { docHash: doc.hash, now });
            return data;
        });
        for (const { path, review } of accepted) {
            unlinkSync(path);
            const items = review.findings;
            result.docs[review.doc] = { findings: new Set(items.map((f) => JSON.stringify([f.flag, f.at]))).size, high: items.filter((f) => f.sev === 'high').length };
        }
    }
    result.ok = Object.keys(result.errors).length === 0;
    return result;
}

const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;

// Where a note is in the source now: file, lines, and whether its quote is gone.
function placeNote(feature, note) {
    const doc = feature.docs.find((d) => d.doc === note.doc);
    const base = { id: note.id, kind: note.kind, status: note.status, doc: note.doc, block: note.block, quote: note.anchor?.exact ?? '', text: note.text ?? null, replacement: note.replacement ?? null };
    if (!doc) {
        const path = join(feature.dir, note.doc);
        return { ...base, file: path, line: null, endLine: null, orphaned: !existsSync(path) };
    }
    const spans = doc.blocks.map((b) => {
        const lines = doc.text.split('\n');
        const offset = lines.slice(0, b.start - 1).join('\n').length + (b.start > 1 ? 1 : 0);
        return { id: b.id, text: lines.slice(b.start - 1, b.end).join('\n'), offset };
    });
    const at = reanchor(note.anchor || {}, note.block, spans, { markdown: true });
    if (!at) return { ...base, file: doc.path, line: null, endLine: null, orphaned: true };
    const span = spans.find((s) => s.id === at.block);
    const line = lineOf(doc.text, span.offset + at.start);
    const block = doc.blocks.find((b) => b.id === at.block);
    return { ...base, file: doc.path, block: at.block, line, endLine: lineOf(doc.text, span.offset + at.end), orphaned: false, ref: refAt(block, line), title: block?.title ?? null };
}

// Where a finding is in the markdown: the requirement's line (`at` is an ID), the quote's line (`at` is
// {block, quote}) or the line the lint reported; plus its ref and section.
function placeFinding(feature, info) {
    const doc = feature.docs.find((d) => d.doc === info?.doc);
    if (!doc) return null;
    const blockId = info.block ?? (info.at ? locateFinding(info.at, doc.blocks, doc.refs) : null);
    const block = doc.blocks.find((b) => b.id === blockId);
    let line = info.line ?? (typeof info.at === 'string' ? doc.refs[info.at]?.line : null) ?? null;
    if (!line && block && info.at?.quote) {
        const first = block.units[0].start;
        const found = findQuote({ exact: info.at.quote }, block.text, { markdown: true });
        if (found) line = first + block.text.slice(0, found.start).split('\n').length - 1;
    }
    if (!line && block) {
        // The report-table row that carries the finding's ID (`| C2 |` in analysis.md), else the block start.
        const tail = String(info.id ?? '').split(':').at(-1);
        const row = block.units.flatMap((u) => u.text.split('\n').map((text, k) => [u.start + k, text])).find(([, text]) => tail && text.startsWith(`| ${tail} |`));
        line = row?.[0] ?? block.units[0].start;
    }
    const ref = typeof info.at === 'string' && !info.at.includes(':') ? info.at : (block && line ? refAt(block, line) : null);
    return { line, ref, block: blockId, title: block?.title ?? null };
}

// What the batch prompt needs to know about the feature: block titles, findings, where notes and findings are
// now, and how this project spells the apply command.
export function promptContext(feature, state, batchId) {
    const batch = state.batches.find((b) => b.id === batchId);
    const findings = findingInfoOf(feature);
    // A decided finding the review has since dropped (the document changed and was reviewed again) still gets a
    // place, by the ID in its `at`.
    for (const id of batch?.findings ?? []) {
        const tail = id.split(':').slice(1).join(':');
        const doc = findings[id] ? null : feature.docs.find((d) => d.refs[tail]);
        if (doc) findings[id] = { id, doc: doc.doc, at: tail, gone: true };
    }
    const notes = (batch?.notes ?? []).map((id) => state.notes.find((n) => n.id === id)).filter(Boolean).map((n) => placeNote(feature, n));
    const places = {
        notes: Object.fromEntries(notes.map((n) => [n.id, n])),
        findings: Object.fromEntries((batch?.findings ?? []).filter((id) => findings[id]).map((id) => [id, placeFinding(feature, findings[id])])),
    };
    const titles = Object.fromEntries(feature.docs.flatMap((d) => d.blocks.map((b) => [b.id, b.title])));
    return { titles, findings, places, notes, command: applyCommand(feature.worktree?.path ?? feature.main) };
}

// A checklist tick with the item's current line and mark in the markdown: the agent sets or clears `[x]` only
// where `already` is false.
function placeCheck(feature, state, ref) {
    const { doc, item } = parseCheckRef(ref);
    const mark = state.checks?.[doc]?.[item] ?? {};
    const source = feature.docs.find((d) => d.doc === doc);
    const found = source ? checklistItems(source.text).find((i) => i.key === item) : null;
    const base = { doc, item, id: item.startsWith('t:') ? null : item, checked: !!mark.checked, text: mark.text ?? '', file: source?.path ?? join(feature.dir, doc) };
    if (!found) return { ...base, line: null, current: null, already: false, missing: true };
    return { ...base, line: found.line, current: found.checked, already: found.checked === !!mark.checked };
}

// What is known about the feature's findings: the agent's reviews (findings.json), the kit's own lint and the
// rows of the /speckit.analyze report.
export function findingInfoOf(feature) {
    const info = {};
    const findingsData = readJson(feature.paths.findings, EMPTY_FINDINGS());
    for (const [doc, data] of Object.entries(findingsData.docs)) for (const f of data.findings) info[f.id] = { ...f, doc };
    // The viewer runs the same lint (ui/model.js); here it tells the prompt what was found and on which line.
    const allRefs = allRefsOf(feature.docs);
    for (const d of feature.docs) for (const f of lintDoc({ doc: d.doc, blocks: d.blocks, allRefs })) info[f.id] = { ...f, doc: d.doc };
    const analysis = feature.docs.find((d) => d.doc === ANALYSIS);
    if (analysis) for (const f of analysisFindings(analysis.blocks)) info[f.id] = { ...f, doc: ANALYSIS };
    return info;
}

export function batchCommand(featureDir, batchId) {
    const feature = loadFeature(featureDir);
    const state = readState(feature.main, feature.feature);
    const batch = state.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error(`feature ${feature.feature} has no batch ${batchId}`);
    const context = promptContext(feature, state, batchId);
    const decisions = batch.findings.map((id) => ({ id, ...state.findings[id], finding: context.findings[id] ?? null }));
    const checks = (batch.checks || []).map((ref) => placeCheck(feature, state, ref));
    return { feature: feature.feature, batch: batchId, notes: context.notes, findings: decisions, checks, prompt: buildPrompt(state, batchId, context).text };
}

export function replyCommand(featureDir, noteId, text, { where, now = new Date().toISOString() } = {}) {
    const { main, feature } = locateFeature(featureDir);
    return updateState(main, feature, [{ op: 'reply', id: noteId, by: 'agent', text, where }], now);
}

export function resolveCommand(featureDir, ids, status, { text, where, now = new Date().toISOString() } = {}) {
    const { main, feature } = locateFeature(featureDir);
    return updateState(main, feature, [{ op: 'resolve', ids, status, by: 'agent', text, where }], now);
}

export function outcomeCommand(featureDir, ids, status, { text, where, now = new Date().toISOString() } = {}) {
    const { main, feature } = locateFeature(featureDir);
    return updateState(main, feature, [{ op: 'outcome', ids, status, by: 'agent', text, where }], now);
}

// Closes a batch with a summary — only once every note has a status and every "fix" decision has an outcome;
// otherwise writes nothing and says what is missing.
export function doneCommand(featureDir, batchId, summary, { now = new Date().toISOString() } = {}) {
    const { main, feature } = locateFeature(featureDir);
    const state = readState(main, feature);
    const batch = state.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error(`feature ${feature} has no batch ${batchId}`);
    const missing = [
        ...batch.notes.filter((id) => state.notes.find((n) => n.id === id)?.status === 'sent'),
        ...batch.findings.filter((id) => state.findings[id]?.decision === 'fix' && !state.findings[id].outcome),
    ];
    if (!missing.length) updateState(main, feature, [{ op: 'done', batch: batchId, summary }], now);
    return { ok: !missing.length, missing };
}

// "Reset my work" from the CLI: the same as the viewer's button (state backup, empty state, no outbox).
export function resetCommand(featureDir, { now = new Date().toISOString() } = {}) {
    const { main, feature } = locateFeature(featureDir);
    const { backup, reset, outbox } = resetFeatureState(main, feature, now);
    return { feature, backup, reset, outbox };
}

// `config` prints the effective settings; `config <key> <value>` stores a personal override in .specview/config.json.
export function configCommand(cwd, key, value) {
    const { main } = repoInfo(cwd);
    if (key === undefined) return readConfig(main);
    if (!SETTING_KEYS.includes(key)) throw new Error(`unknown setting: ${key} (known: ${SETTING_KEYS.join(', ')})`);
    if (value === undefined) return { [key]: readConfig(main)[key] };
    return { [key]: writeSetting(main, key, value) };
}

// Without JavaScript the <sv-chart> element never upgrades, so the export draws each chart itself — the same
// SVG the live page shows — and keeps the numbers as a table under it. A chart that cannot be drawn stays as it is.
const unescapeHtml = (text) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function staticCharts(html) {
    return html.replace(/<sv-chart\b([^>]*)>([\s\S]*?)<\/sv-chart>/g, (whole, attrs, body) => {
        try {
            const data = JSON.parse(unescapeHtml(body));
            const type = /\btype="([^"]*)"/.exec(attrs)?.[1];
            const name = unescapeHtml(/\bname="([^"]*)"/.exec(attrs)?.[1] ?? '');
            const title = name ? `<p class="sv-chart-title">${escapeHtml(name)}</p>` : '';
            return `<sv-chart${attrs} data-ready>${title}<div class="sv-chart-box">${chartSvg(data, type, { name })}</div>${chartTable(data)}</sv-chart>`;
        } catch {
            return whole;
        }
    });
}

const KIT_CSS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'kit', 'kit.css');

// A self-contained static page of the feature (for a pull request or to share): every document, the findings
// and the error-free enrichments; styles inlined, no JavaScript — diagrams and charts stay as text and tables.
export function exportCommand(featureDir, { now = new Date().toISOString(), out = null } = {}) {
    const feature = loadFeature(featureDir);
    const views = viewsOf(feature).filter((v) => !v.errors.length).map((v) => ({ ...v, html: readFileSync(join(feature.dir, v.file), 'utf8') }));
    const model = buildModel({
        feature: feature.feature, worktree: feature.worktree?.id ?? 'main', branch: feature.worktree?.branch ?? null, mode: 'html',
        docs: feature.docs.map((d) => ({ doc: d.doc, key: d.key, source: d.source, reviewable: d.reviewable, hash: d.hash, text: d.text })),
        views,
        findings: readJson(feature.paths.findings, EMPTY_FINDINGS()),
        state: readState(feature.main, feature.feature),
    });
    const docs = [...(model.views.overview?.length ? [{ doc: 'overview', label: 'Overview' }] : []), ...model.docs];
    const nav = docs.map((d) => `<a href="#doc-${escapeHtml(d.doc)}">${escapeHtml(d.label)}</a>`).join('');
    const body = docs.map((d) => `<section class="sv-export-doc" id="doc-${escapeHtml(d.doc)}"><div class="sv-doc">${staticCharts(docHtml(model, d.doc))}</div></section>`).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
        + `<title>${escapeHtml(feature.feature)} · specview</title><style>${readFileSync(KIT_CSS, 'utf8')}</style></head>`
        + `<body class="sv-export"><header class="sv-top"><span class="sv-brand">specview</span><div class="sv-feature"><span class="sv-feature-name">${escapeHtml(feature.feature)}</span>`
        + `<span class="sv-feature-meta">snapshot ${escapeHtml(now.slice(0, 16).replace('T', ' '))} UTC · static, without notes</span></div></header>`
        + `<div class="sv-layout sv-export-layout"><nav class="sv-nav"><div class="sv-nav-group">${nav}</div></nav><main class="sv-main">${body}</main></div></body></html>`;
    const path = out ? resolve(out) : join(feature.paths.dir, 'export', `${feature.feature}.html`);
    if (!out) ensureCache(feature.main);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, html);
    return { path, bytes: Buffer.byteLength(html) };
}
