// The state of a feature (state.json): notes, decisions on findings, what was read, batches, small UI settings.
// It changes only through operations: the browser sends them to the server, the agent sends them through the
// CLI, and the server applies them one by one to the state on disk. So an edit from the browser never overwrites
// the agent's answer, and the agent's answer never overwrites an edit from the browser.
//
// A note: draft → sent (in a batch) → applied | answered | asked | rejected. asked means the agent did not
// understand the intent and asked back in the thread. My reply in the thread makes the note a draft again.
// A checklist tick (checks[doc][key]) is the wanted state of a checkbox: it goes into a batch, the agent changes
// the markdown, and once the markdown agrees with it the viewer drops it.
import { checkRef, parseCheckRef } from './checks.js';

export function emptyState(feature) {
    return { v: 1, feature, updatedAt: null, notes: [], findings: {}, checks: {}, reads: {}, known: {}, batches: [], ui: {} };
}

// "Reset my work": the human's state (notes, decisions, ticks, reads, batches, UI settings) becomes empty, the
// feature and the version stay. The agent's reviews (findings.json) and the analyze report live elsewhere and
// are kept.
export function resetState(state) {
    return { ...emptyState(state.feature), v: state.v };
}

// What exactly a reset removes: shown by the viewer's dialog and printed by the CLI.
export function stateCounts(state) {
    const count = (obj) => Object.values(obj || {}).reduce((sum, items) => sum + Object.keys(items || {}).length, 0);
    return {
        notes: state.notes?.length ?? 0,
        findings: Object.keys(state.findings || {}).length,
        checks: count(state.checks),
        reads: count(state.reads),
        batches: state.batches?.length ?? 0,
    };
}

const CONTENT_FIELDS = ['doc', 'block', 'kind', 'text', 'replacement', 'anchor'];
const STATUSES = new Set(['draft', 'sent', 'applied', 'answered', 'asked', 'rejected']);
// Notes that are still highlighted in the document and listed as open in the panel; the rest are closed.
export const OPEN_STATUSES = new Set(['draft', 'sent', 'answered', 'asked']);
export const OUTCOMES = ['applied', 'rejected'];

// Places the agent named in its answer (`FR-021`, `D-06`, `Edge Cases`): the viewer turns them into links.
const places = (where) => {
    const list = (Array.isArray(where) ? where : []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim());
    return list.length ? { where: list } : {};
};
const answer = (by, text, at, where) => ({ by, text, at, ...places(where) });

const filled = (value) => typeof value === 'string' && value.trim() !== '';

// Whether the note has everything the agent needs to understand it without me.
export function noteReady(note) {
    if (note.kind === 'delete') return true;
    if (note.kind === 'replace') return filled(note.replacement);
    return filled(note.text);
}

// "Not a problem" without a reason tells the agent nothing the next time the finding comes up.
export function decisionReady(decision) {
    return decision.decision !== 'dismiss' || filled(decision.text);
}

// What goes into the next batch: drafts, new decisions and ticks that are ready to be sent.
export function pendingFor(state) {
    return {
        notes: state.notes.filter((n) => n.status === 'draft' && noteReady(n)).map((n) => n.id),
        findings: Object.entries(state.findings).filter(([, d]) => !d.batch && decisionReady(d)).map(([id]) => id),
        checks: Object.entries(state.checks || {}).flatMap(([doc, items]) => Object.entries(items).filter(([, c]) => !c.batch).map(([item]) => checkRef(doc, item))),
    };
}

const OPS = {
    upsertNote(state, { note }, now) {
        const existing = state.notes.find((n) => n.id === note.id);
        if (!existing) {
            const fresh = { replies: [], batch: null, createdAt: now, ...pick(note, ['id', ...CONTENT_FIELDS]) };
            state.notes.push({ ...fresh, status: 'draft', updatedAt: now });
            return;
        }
        Object.assign(existing, pick(note, CONTENT_FIELDS), { updatedAt: now });
    },

    deleteNote(state, { id }) {
        state.notes = state.notes.filter((n) => n.id !== id || n.status !== 'draft');
    },

    reply(state, { id, by, text, where }, now) {
        const target = state.notes.find((n) => n.id === id);
        if (!target || !text) return;
        target.replies.push(answer(by, text, now, where));
        if (by === 'me') {
            target.status = 'draft';
            target.batch = null;
        }
        target.updatedAt = now;
    },

    resolve(state, { ids, status, by, text, where }, now) {
        if (!STATUSES.has(status)) throw new Error(`unknown note status: ${status}`);
        for (const target of state.notes.filter((n) => ids.includes(n.id))) {
            target.status = status;
            if (text) target.replies.push(answer(by || 'agent', text, now, where));
            target.updatedAt = now;
        }
    },

    // What the agent did with a "fix" decision: applied it (where) or rejected it (why).
    outcome(state, { ids, status, by, text, where }, now) {
        if (!OUTCOMES.includes(status)) throw new Error(`unknown finding status: ${status} (use ${OUTCOMES.join(' or ')})`);
        for (const id of ids.filter((x) => Object.hasOwn(state.findings, x))) {
            state.findings[id].outcome = { status, by: by || 'agent', text: text || '', ...places(where), at: now };
        }
    },

    // The agent's summary after it applied the batch.
    done(state, { batch, summary }, now) {
        const target = state.batches.find((b) => b.id === batch);
        if (target) target.done = { at: now, summary: summary || '' };
    },

    decide(state, { finding, decision, text }, now) {
        if (!decision) {
            delete state.findings[finding];
            return;
        }
        state.findings[finding] = { decision, text: text || '', at: now, batch: null };
    },

    // checked: null — the tick is taken back to the state of the markdown (or the markdown already agrees with it).
    check(state, { doc, item, checked, text }, now) {
        const checks = (state.checks ||= {});
        if (checked === null || checked === undefined) {
            delete checks[doc]?.[item];
            if (checks[doc] && !Object.keys(checks[doc]).length) delete checks[doc];
            return;
        }
        (checks[doc] ||= {})[item] = { checked: !!checked, text: text || '', at: now, batch: null };
    },

    send(state, { batch }, now) {
        const pending = pendingFor(state);
        if (!pending.notes.length && !pending.findings.length && !pending.checks.length) return;
        for (const target of state.notes.filter((n) => pending.notes.includes(n.id))) {
            target.status = 'sent';
            target.batch = batch;
        }
        for (const id of pending.findings) state.findings[id].batch = batch;
        for (const ref of pending.checks) {
            const { doc, item } = parseCheckRef(ref);
            state.checks[doc][item].batch = batch;
        }
        state.batches.push({ id: batch, at: now, notes: pending.notes, findings: pending.findings, ...(pending.checks.length ? { checks: pending.checks } : {}), via: null, ackAt: null });
    },

    ack(state, { batch, via }, now) {
        const target = state.batches.find((b) => b.id === batch);
        if (target) Object.assign(target, { via, ackAt: now });
    },

    markRead(state, { doc, entries }, now) {
        const read = (state.reads[doc] ||= {});
        for (const [id, entry] of Object.entries(entries)) read[id] = { ...entry, at: now };
    },

    unread(state, { doc, ids }) {
        for (const id of ids) delete state.reads[doc]?.[id];
    },

    known(state, { doc, ids }) {
        state.known[doc] = [...new Set([...(state.known[doc] || []), ...ids])];
    },

    ui(state, { patch }) {
        Object.assign(state.ui, patch);
    },
};

// Operation fields that become keys of state objects: `__proto__` and its neighbours would reach the prototypes
// of the server process, and for an inherited name (`hasOwnProperty`, `toString`…) `reads[doc] ||= {}` would take
// the inherited value instead of an own one and write into it.
const forbiddenKey = (key) => key != null && (String(key) in Object.prototype || String(key) === 'prototype');
const keysOf = (op) => [op.doc, op.item, op.finding, op.batch, ...(Array.isArray(op.ids) ? op.ids : []), ...Object.keys(op.entries || {}), ...Object.keys(op.patch || {})];

function pick(source, fields) {
    return Object.fromEntries(fields.filter((f) => source[f] !== undefined).map((f) => [f, source[f]]));
}

// The new state after the operations; the input state is not changed.
export function applyOps(state, ops, now) {
    const next = structuredClone(state);
    for (const op of ops) {
        if (!Object.hasOwn(OPS, op.op)) throw new Error(`unknown operation: ${op.op}`);
        const bad = keysOf(op).find(forbiddenKey);
        if (bad != null) throw new Error(`forbidden key: ${bad}`);
        OPS[op.op](next, op, now);
    }
    next.updatedAt = now;
    return next;
}
