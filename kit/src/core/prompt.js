// The prompt of a batch for the coding agent: the first line is the apply command, then the notes by document and
// the decisions on findings in plain words, and a JSON block with the IDs at the end. Every item carries its ID,
// its place as `file:line · requirement ID · section`, the quote and the human's text on separate lines, so the
// agent knows what to change and where. The exact boundaries of the quotes come from `specview.mjs batch`.
import { parseCheckRef } from './checks.js';
import { decisionReady, noteReady } from './state.js';

const DEFAULT_COMMAND = '/speckit.specview.apply';
const CLI = 'node .specify/extensions/specview/scripts/specview.mjs';
const LABELS = { replace: 'Replace', comment: 'Comment', question: 'Question', delete: 'Delete', insert: 'Insert' };
const INTENT = 'changes intent';
const QUOTE_MAX = 400;
const SAME_MIN = 60; // a short "Suggest a wording" repeats legitimately; a long identical text is one change in several places

function short(text, size = QUOTE_MAX) {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= size) return clean;
    const head = Math.round(size * 0.7);
    return `${clean.slice(0, head).trim()} … ${clean.slice(clean.length - (size - head)).trim()}`;
}

export function plural(n, one, many) {
    return n === 1 ? one : many;
}

const count = (n, one, many) => `${n} ${plural(n, one, many)}`;

// Sections of spec.md whose edits change what the feature is meant to do: user stories with their acceptance
// scenarios, edge cases, requirements, success criteria and scope. So does any place that carries the ID of a
// requirement, a success criterion or a story. The prompt only marks such items; the apply command decides what
// the mark entails.
const INTENT_SECTION_RE = /^(us\d+|edge-cases|requirements|functional-requirements|non-functional-requirements|success-criteria|measurable-outcomes|scope|in-scope|(?:out-of-scope|non-goals)(?:-.*)?)$/;
const INTENT_REF_RE = /^(?:FR|NFR|SC)-\d|^US\d/;
const REF_ID_RE = /^(?:[A-Z][A-Z0-9]{0,4}-\d+[a-z]?|US\d+(?:·AS\d+)?|T\d{3}[a-z]?)$/;

function changesIntent(doc, block, ref) {
    if (doc !== 'spec.md') return false;
    return INTENT_SECTION_RE.test(block?.split(':')[1]?.split('~')[0] ?? '') || INTENT_REF_RE.test(ref ?? '');
}

// `spec.md:118-120 · FR-012 · Functional Requirements`; without a place — the file and the section only.
function whereOf(doc, place, title) {
    const lines = place?.line ? `:${place.line}${place.endLine > place.line ? `-${place.endLine}` : ''}` : '';
    const parts = [`${doc}${lines}`];
    if (place?.orphaned) parts.push('quote not found');
    const name = (place?.title || title || '').replace(/[*`]/g, '').trim();
    if (place?.ref && !name.startsWith(place.ref)) parts.push(place.ref);
    if (name) parts.push(name);
    return parts.join(' · ');
}

// The same text from the human (notes and the "how" of findings) is given in full only the first time; after
// that it is "same as <ID>".
function sameTexts() {
    const first = new Map();
    const key = (text) => text.toLowerCase().replace(/[\s\p{P}]+/gu, ' ').trim();
    return (id, text) => {
        const clean = text.trim();
        if (clean.length < SAME_MIN) return clean;
        const k = key(clean);
        if (first.has(k)) return `same as ${first.get(k)}`;
        first.set(k, id);
        return clean;
    };
}

function noteLines(note, place, title, same) {
    const intent = note.kind !== 'question' && changesIntent(note.doc, place?.block ?? note.block, place?.ref);
    const out = [`- ${note.id} [${LABELS[note.kind] || note.kind}${intent ? ` · ${INTENT}` : ''}] ${whereOf(note.doc, place, title)}`];
    const quote = `"${short(note.anchor?.exact)}"`;
    const why = note.text?.trim() ? [`  Why: ${note.text.trim()}`] : [];
    switch (note.kind) {
        case 'replace': out.push(`  Quote: ${quote}`, `  Replace with: "${note.replacement.trim()}"`, ...why); break;
        case 'delete': out.push(`  Delete: ${quote}`, ...why); break;
        case 'insert': out.push(`  After: ${quote}`, `  Insert: ${note.text.trim()}`); break;
        case 'question': out.push(`  Quote: ${quote}`, `  Question: ${same(note.id, note.text)}`); break;
        default: out.push(`  Quote: ${quote}`, `  Comment: ${same(note.id, note.text)}`);
    }
    return { intent, lines: out };
}

// The place of a finding: from `places`, otherwise at least the ID its own ID ends with (`ambiguous:FR-031` and
// `lint:vague:FR-031` → FR-031).
function findingPlace(id, info, place) {
    const tail = id.split(':').at(-1);
    return { ...place, ref: place?.ref ?? (REF_ID_RE.test(tail) ? tail : undefined), block: place?.block ?? info?.block };
}

const lineOrder = (a, b) => (a.line ?? Infinity) - (b.line ?? Infinity);

function findingLines(ids, decisions, findings, places, same) {
    const items = ids.map((id) => {
        const info = findings[id];
        const place = findingPlace(id, info, places[id]);
        return { id, info, place, line: place.line, doc: info?.doc ?? '' };
    }).sort((a, b) => a.doc.localeCompare(b.doc) || lineOrder(a, b));
    const where = ({ info, place }) => (info?.doc ? ` ${whereOf(info.doc, place, '')}` : '');
    return {
        fix: (item) => {
            const { id, info, place } = item;
            const intent = changesIntent(info?.doc, place.block, place.ref);
            const out = [`- ${id}${intent ? ` [${INTENT}]` : ''}${where(item)}`];
            if (info?.gone) out.push('  Problem: the finding is no longer in the review (the document has changed) — check whether it is already fixed');
            else if (info?.text) out.push(`  Problem: ${short(info.text)}`);
            const how = decisions[id].text?.trim();
            if (how) out.push(`  Fix (from the human): ${same(id, how)}`);
            else if (info?.ask) out.push(`  Fix (suggested by the review): ${short(info.ask)}`);
            else out.push('  Fix: not specified — propose a wording in the chat and wait for approval before editing');
            return { intent, lines: out };
        },
        other: (item, reason) => {
            const text = [item.info?.text ? short(item.info.text) : '', reason ? `reason: "${reason}"` : ''].filter(Boolean).join('; ');
            return `- ${item.id}${where(item)}${text ? ` — ${text}` : ''}`;
        },
        items,
    };
}

const batchOf = (state, batchId) => {
    const batch = state.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error(`batch ${batchId} does not exist`);
    return batch;
};

// titles — {blockId: title}; findings — {id: {doc, text, ask, block, gone}}; places — {notes, findings}: {line,
// endLine, ref, title, block, orphaned} per ID (without them a place is the file and the section only); command —
// the slash command that applies a batch.
export function buildPrompt(state, batchId, { titles = {}, findings = {}, places = {}, command = DEFAULT_COMMAND } = {}) {
    const batch = batchOf(state, batchId);
    const notePlaces = places.notes || {};
    const notes = batch.notes.map((id) => state.notes.find((n) => n.id === id)).filter(Boolean);
    const decided = (kind) => batch.findings.filter((id) => state.findings[id]?.decision === kind);
    const fix = decided('fix');
    const dismiss = decided('dismiss');
    const later = decided('later');
    const same = sameTexts();
    let intent = false;

    const checks = (batch.checks || []).map(parseCheckRef).map((c) => ({ ...c, ...state.checks?.[c.doc]?.[c.item] }));
    const parts = [count(notes.length, 'note', 'notes'), `${count(batch.findings.length, 'decision', 'decisions')} on findings`];
    if (checks.length) parts.push(count(checks.length, 'checklist tick', 'checklist ticks'));
    const lines = [`${command} ${state.feature} ${batchId}`, ''];
    lines.push(`Batch ${batchId} from the specview viewer for feature ${state.feature}: ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}.`);
    lines.push(`Each item gives its place as \`file:line · ID · section\` in the current markdown; \`${CLI} batch ${state.feature} ${batchId}\` returns the exact boundaries of every quote.`);
    const intentAt = lines.length;
    const body = [];
    const docs = [...new Set(notes.map((n) => n.doc))];
    for (const doc of docs) {
        body.push('', `## ${doc}`);
        const own = notes.filter((n) => n.doc === doc).sort((a, b) => lineOrder(notePlaces[a.id] ?? {}, notePlaces[b.id] ?? {}));
        for (const n of own) {
            const entry = noteLines(n, notePlaces[n.id], titles[n.block], same);
            intent ||= entry.intent;
            body.push(...entry.lines);
        }
    }
    if (fix.length + dismiss.length + later.length) {
        const decisions = state.findings;
        const { fix: fixLines, other, items } = findingLines([...fix, ...dismiss, ...later], decisions, findings, places.findings || {}, same);
        body.push('', '## Findings');
        const section = (title, ids, render) => {
            const own = items.filter((i) => ids.includes(i.id));
            if (own.length) body.push('', `### ${title}`, ...own.flatMap(render));
        };
        section('Fix', fix, (item) => {
            const entry = fixLines(item);
            intent ||= entry.intent;
            return entry.lines;
        });
        section('Not a problem', dismiss, (item) => [other(item, decisions[item.id].text.trim())]);
        section('Later', later, (item) => [other(item, '')]);
    }
    if (intent) {
        lines.splice(intentAt, 0, `"${INTENT}" marks an item that touches a requirement, a user story, an acceptance scenario, an edge case, `
            + 'a success criterion or the scope of spec.md.');
    }
    lines.push(...body);
    if (checks.length) {
        lines.push('', '## Checklist ticks', '', 'Set or clear `[x]` on the line of each item; the `batch` command above gives the lines.');
        for (const doc of [...new Set(checks.map((c) => c.doc))]) {
            lines.push('', `### ${doc}`);
            for (const c of checks.filter((x) => x.doc === doc)) lines.push(`- [${c.checked ? 'x' : ' '}] ${c.item.startsWith('t:') ? '' : `${c.item} `}"${short(c.text)}"`);
        }
    }
    const payload = { specview: 1, feature: state.feature, batch: batchId, notes: notes.map((n) => n.id), findings: { fix, dismiss, later } };
    if (checks.length) payload.checks = checks.map(({ doc, item, checked }) => ({ doc, item, checked }));
    lines.push('', '```json', JSON.stringify(payload), '```');
    return { text: lines.join('\n'), payload };
}

// The short form for the bridge into a session: the agent takes the details from `specview.mjs batch`.
export function shortPrompt(state, batchId, { command = DEFAULT_COMMAND } = {}) {
    const batch = batchOf(state, batchId);
    const k = batch.checks?.length || 0;
    const checks = k ? `, ${count(k, 'checklist tick', 'checklist ticks')}` : '';
    return `${command} ${state.feature} ${batchId} — ${count(batch.notes.length, 'note', 'notes')}, ${count(batch.findings.length, 'decision', 'decisions')} on findings${checks}`;
}

// What will not go into the batch, and why.
export function problemsOf(state) {
    const problems = [];
    for (const note of state.notes) {
        if (note.status !== 'draft' || noteReady(note)) continue;
        const need = note.kind === 'replace' ? 'the new text' : 'a text';
        problems.push({ id: note.id, text: `${LABELS[note.kind] || note.kind} without ${need} — will not be sent` });
    }
    for (const [id, decision] of Object.entries(state.findings)) {
        if (decision.batch || decisionReady(decision)) continue;
        problems.push({ id, text: '"Not a problem" without a reason — will not be sent' });
    }
    return problems;
}
