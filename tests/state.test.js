// The state of a feature: notes, decisions on findings, reads, batches. It changes only through operations, one at a time.
import { describe, expect, it } from 'vitest';
import { applyOps, emptyState, OPEN_STATUSES, pendingFor, resetState, stateCounts } from '../kit/src/core/state.js';

const T1 = '2026-03-05T10:00:00.000Z';
const T2 = '2026-03-05T10:05:00.000Z';
const T3 = '2026-03-05T10:10:00.000Z';

const note = (over = {}) => ({
    id: 'N-1', doc: 'spec.md', block: 'spec:us1', kind: 'comment', text: 'Clarify this', anchor: { exact: 'role', prefix: '', suffix: '' },
    updatedAt: T1, ...over,
});

describe('notes', () => {
    it('creates a draft note', () => {
        const state = applyOps(emptyState('001-team-invites'), [{ op: 'upsertNote', note: note() }], T1);
        expect(state.notes).toHaveLength(1);
        expect(state.notes[0]).toMatchObject({ id: 'N-1', status: 'draft', replies: [], batch: null });
        expect(state.updatedAt).toBe(T1);
    });

    it('updates the content of a note but keeps its status and replies', () => {
        let state = applyOps(emptyState('001-team-invites'), [{ op: 'upsertNote', note: note() }], T1);
        state = applyOps(state, [{ op: 'resolve', ids: ['N-1'], status: 'applied', by: 'agent', text: 'Done' }], T2);
        state = applyOps(state, [{ op: 'upsertNote', note: note({ text: 'Another text', status: 'draft', replies: [] }) }], T3);
        expect(state.notes[0]).toMatchObject({ text: 'Another text', status: 'applied' });
        expect(state.notes[0].replies).toEqual([{ by: 'agent', text: 'Done', at: T2 }]);
    });

    it('deletes only a draft', () => {
        let state = applyOps(emptyState('f'), [{ op: 'upsertNote', note: note() }, { op: 'upsertNote', note: note({ id: 'N-2' }) }], T1);
        state = applyOps(state, [{ op: 'send', batch: 'B-1' }], T2);
        state = applyOps(state, [{ op: 'upsertNote', note: note({ id: 'N-3' }) }, { op: 'deleteNote', id: 'N-3' }, { op: 'deleteNote', id: 'N-1' }], T3);
        expect(state.notes.map((n) => n.id)).toEqual(['N-1', 'N-2']);
    });

    it('reopens a note when I reply to it', () => {
        let state = applyOps(emptyState('f'), [{ op: 'upsertNote', note: note({ kind: 'question' }) }, { op: 'send', batch: 'B-1' }], T1);
        state = applyOps(state, [{ op: 'reply', id: 'N-1', by: 'agent', text: 'Yes' }, { op: 'resolve', ids: ['N-1'], status: 'answered' }], T2);
        state = applyOps(state, [{ op: 'reply', id: 'N-1', by: 'me', text: 'And if not?' }], T3);
        expect(state.notes[0].status).toBe('draft');
        expect(state.notes[0].replies.map((r) => r.by)).toEqual(['agent', 'me']);
    });

    // A comment with an unclear intent: the agent asks back (asked); my reply makes the note a draft again, ready for a batch.
    it('keeps a note the agent asked about open until I answer, then makes it a draft again', () => {
        let state = applyOps(emptyState('f'), [{ op: 'upsertNote', note: note() }, { op: 'send', batch: 'B-1' }], T1);
        state = applyOps(state, [{ op: 'reply', id: 'N-1', by: 'agent', text: 'Replace it, or add next to it?' }, { op: 'resolve', ids: ['N-1'], status: 'asked' }], T2);
        expect(state.notes[0]).toMatchObject({ status: 'asked', batch: 'B-1' });
        expect(OPEN_STATUSES.has('asked')).toBe(true);
        expect(pendingFor(state).notes).toEqual([]);
        state = applyOps(state, [{ op: 'reply', id: 'N-1', by: 'me', text: 'Replace it' }], T3);
        expect(state.notes[0]).toMatchObject({ status: 'draft', batch: null });
        expect(pendingFor(state).notes).toEqual(['N-1']);
    });

    it('still accepts old notes of every kind', () => {
        const kinds = ['comment', 'question', 'replace', 'insert', 'delete'];
        const state = applyOps(emptyState('f'), kinds.map((kind, k) => ({ op: 'upsertNote', note: note({ id: `N-${k}`, kind, replacement: 'new' }) })), T1);
        expect(state.notes.map((n) => n.kind)).toEqual(kinds);
    });
});

describe('batches', () => {
    it('sends every draft and every unsent decision in one batch', () => {
        let state = applyOps(emptyState('f'), [
            { op: 'upsertNote', note: note() },
            { op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'Add units' },
            { op: 'decide', finding: 'uncovered:FR-040', decision: 'dismiss', text: 'Covered by T012' },
        ], T1);
        state = applyOps(state, [{ op: 'send', batch: 'B-1' }], T2);
        expect(state.batches).toEqual([{ id: 'B-1', at: T2, notes: ['N-1'], findings: ['ambiguous:FR-031', 'uncovered:FR-040'], via: null, ackAt: null }]);
        expect(state.notes[0]).toMatchObject({ status: 'sent', batch: 'B-1' });
        expect(state.findings['ambiguous:FR-031'].batch).toBe('B-1');
        expect(pendingFor(state)).toEqual({ notes: [], findings: [], checks: [] });
    });

    it('sends nothing when nothing is pending', () => {
        const state = applyOps(emptyState('f'), [{ op: 'send', batch: 'B-1' }], T1);
        expect(state.batches).toEqual([]);
    });

    it('records who took the batch', () => {
        let state = applyOps(emptyState('f'), [{ op: 'upsertNote', note: note() }, { op: 'send', batch: 'B-1' }], T1);
        state = applyOps(state, [{ op: 'ack', batch: 'B-1', via: 'session:abc' }], T2);
        expect(state.batches[0]).toMatchObject({ via: 'session:abc', ackAt: T2 });
    });

    it('a later decision on the same finding replaces the earlier one and waits for the next batch', () => {
        let state = applyOps(emptyState('f'), [{ op: 'decide', finding: 'x:1', decision: 'later' }, { op: 'send', batch: 'B-1' }], T1);
        state = applyOps(state, [{ op: 'decide', finding: 'x:1', decision: 'fix', text: 'Fix it after all' }], T2);
        expect(state.findings['x:1']).toMatchObject({ decision: 'fix', batch: null });
        expect(pendingFor(state).findings).toEqual(['x:1']);
        state = applyOps(state, [{ op: 'decide', finding: 'x:1', decision: null }], T3);
        expect(state.findings['x:1']).toBeUndefined();
    });
});

describe('agent report', () => {
    const sent = () => applyOps(emptyState('f'), [
        { op: 'upsertNote', note: note() },
        { op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'Add units' },
        { op: 'send', batch: 'B-1' },
    ], T1);

    it('keeps the places the agent names in its answer', () => {
        let state = applyOps(sent(), [{ op: 'reply', id: 'N-1', by: 'agent', text: 'Changed', where: ['FR-021', 'D-03'] }], T2);
        state = applyOps(state, [{ op: 'resolve', ids: ['N-1'], status: 'applied', by: 'agent', text: 'Edge Cases too', where: ['Edge Cases'] }], T3);
        expect(state.notes[0].replies).toEqual([
            { by: 'agent', text: 'Changed', at: T2, where: ['FR-021', 'D-03'] },
            { by: 'agent', text: 'Edge Cases too', at: T3, where: ['Edge Cases'] },
        ]);
    });

    it('records what the agent did with a fixed finding', () => {
        const state = applyOps(sent(), [{ op: 'outcome', ids: ['ambiguous:FR-031', 'x:none'], status: 'applied', text: 'Added "within 200 ms"', where: ['FR-031'] }], T2);
        expect(state.findings['ambiguous:FR-031']).toMatchObject({ decision: 'fix', batch: 'B-1', outcome: { status: 'applied', by: 'agent', text: 'Added "within 200 ms"', where: ['FR-031'], at: T2 } });
        expect(state.findings['x:none']).toBeUndefined();
        expect(() => applyOps(sent(), [{ op: 'outcome', ids: ['ambiguous:FR-031'], status: 'sent' }], T2)).toThrow(/unknown finding status: sent/);
    });

    it('refuses a note status it does not know', () => {
        expect(() => applyOps(sent(), [{ op: 'resolve', ids: ['N-1'], status: 'closed' }], T2)).toThrow(/unknown note status: closed/);
    });

    it('closes the batch with the agent summary', () => {
        const state = applyOps(sent(), [{ op: 'done', batch: 'B-1', summary: 'Edge Cases and FR-021 changed' }], T2);
        expect(state.batches[0].done).toEqual({ at: T2, summary: 'Edge Cases and FR-021 changed' });
    });
});

describe('reads', () => {
    it('stores read blocks per document and remembers known blocks', () => {
        const entry = { hash: 'h1', file: 'spec', title: 'A', text: 'a', units: ['u1'] };
        let state = applyOps(emptyState('f'), [{ op: 'markRead', doc: 'spec.md', entries: { 'spec:a': entry } }, { op: 'known', doc: 'spec.md', ids: ['spec:a', 'spec:b'] }], T1);
        state = applyOps(state, [{ op: 'known', doc: 'spec.md', ids: ['spec:b', 'spec:c'] }, { op: 'unread', doc: 'spec.md', ids: ['spec:zzz'] }], T2);
        expect(state.reads['spec.md']).toEqual({ 'spec:a': { ...entry, at: T1 } });
        expect(state.known['spec.md']).toEqual(['spec:a', 'spec:b', 'spec:c']);
    });

    it('rejects an unknown operation', () => {
        expect(() => applyOps(emptyState('f'), [{ op: 'nope' }], T1)).toThrow(/nope/);
    });
});

describe('decisions', () => {
    it('holds a "not a problem" back until it has a reason', () => {
        let state = applyOps(emptyState('f'), [
            { op: 'decide', finding: 'ambiguous:FR-001', decision: 'dismiss', text: ' ' },
            { op: 'decide', finding: 'risk:FR-002', decision: 'dismiss', text: 'Accepted for this version' },
            { op: 'decide', finding: 'lint:vague:FR-003', decision: 'fix' },
            { op: 'decide', finding: 'analysis:A1', decision: 'later' },
        ], T1);
        expect(pendingFor(state).findings).toEqual(['risk:FR-002', 'lint:vague:FR-003', 'analysis:A1']);
        state = applyOps(state, [{ op: 'decide', finding: 'ambiguous:FR-001', decision: 'dismiss', text: 'Defined in the glossary' }], T2);
        expect(pendingFor(state).findings).toContain('ambiguous:FR-001');
    });

    it('stores the decision, its text and the time, and nothing else an operation carries', () => {
        const state = applyOps(emptyState('f'), [{ op: 'decide', finding: 'ambiguous:FR-001', decision: 'dismiss', text: 'Defined in the glossary', why: 'fp', extra: 1 }], T1);
        expect(state.findings['ambiguous:FR-001']).toEqual({ decision: 'dismiss', text: 'Defined in the glossary', at: T1, batch: null });
    });
});

describe('checklist checks', () => {
    const DOC = 'checklists/security.md';

    it('keeps the wanted mark of an item until it is sent and forgets it when cleared', () => {
        let state = applyOps(emptyState('f'), [
            { op: 'check', doc: DOC, item: 'CHK003', checked: true, text: 'Is the refusal specified?' },
            { op: 'check', doc: DOC, item: 'CHK007', checked: false, text: 'Is the list of members defined?' },
        ], T1);
        expect(state.checks[DOC].CHK003).toEqual({ checked: true, text: 'Is the refusal specified?', at: T1, batch: null });
        expect(pendingFor(state).checks).toEqual([`${DOC}#CHK003`, `${DOC}#CHK007`]);
        state = applyOps(state, [{ op: 'check', doc: DOC, item: 'CHK007', checked: null }], T2);
        expect(Object.keys(state.checks[DOC])).toEqual(['CHK003']);
    });

    it('sends the checks in the batch and takes a later change into the next one', () => {
        let state = applyOps(emptyState('f'), [{ op: 'check', doc: DOC, item: 'CHK003', checked: true, text: 'a' }, { op: 'send', batch: 'B-1' }], T1);
        expect(state.batches[0]).toMatchObject({ id: 'B-1', notes: [], findings: [], checks: [`${DOC}#CHK003`] });
        expect(state.checks[DOC].CHK003.batch).toBe('B-1');
        expect(pendingFor(state).checks).toEqual([]);
        state = applyOps(state, [{ op: 'check', doc: DOC, item: 'CHK003', checked: false, text: 'a' }], T2);
        expect(pendingFor(state).checks).toEqual([`${DOC}#CHK003`]);
    });

    it('reads a state saved before checks existed', () => {
        const old = emptyState('f');
        delete old.checks;
        expect(pendingFor(old).checks).toEqual([]);
        expect(applyOps(old, [{ op: 'check', doc: DOC, item: 'CHK001', checked: true, text: 'a' }], T1).checks[DOC].CHK001.checked).toBe(true);
    });
});

describe('keys from operations', () => {
    it('refuses __proto__, constructor and prototype as keys of the state and leaves the prototypes alone', () => {
        const ops = [
            { op: 'markRead', doc: '__proto__', entries: { polluted: { hash: 'x' } } },
            { op: 'markRead', doc: 'constructor', entries: { polluted: { hash: 'x' } } },
            { op: 'markRead', doc: 'spec.md', entries: JSON.parse('{"__proto__": {"hash": "x"}}') },
            { op: 'check', doc: '__proto__', item: 'polluted', checked: true },
            { op: 'check', doc: 'x.md', item: 'prototype', checked: true },
            { op: 'decide', finding: '__proto__', decision: 'fix' },
            { op: 'known', doc: '__proto__', ids: ['a'] },
            { op: 'unread', doc: '__proto__', ids: ['polluted'] },
            { op: 'ui', patch: JSON.parse('{"__proto__": {"polluted": 1}}') },
        ];
        try {
            const accepted = ops.filter((op) => {
                try {
                    applyOps(emptyState('f'), [op], T1);
                    return true;
                } catch (e) {
                    return !/forbidden key/.test(e.message);
                }
            });
            expect(accepted).toEqual([]);
            expect({}.polluted).toBeUndefined();
            expect(Object.polluted).toBeUndefined();
        } finally {
            delete Object.prototype.polluted;
            delete Object.polluted;
        }
    });

    // With doc = 'hasOwnProperty', `reads[doc] ||= {}` would take the inherited function and write into it.
    it('refuses any key inherited from Object.prototype and leaves its functions alone', () => {
        const ops = [
            { op: 'markRead', doc: 'hasOwnProperty', entries: { polluted: { hash: 'x' } } },
            { op: 'markRead', doc: ['toString'], entries: { polluted: { hash: 'x' } } },
            { op: 'check', doc: 'toString', item: 'polluted', checked: true },
            { op: 'check', doc: 'x.md', item: 'valueOf', checked: true },
            { op: 'known', doc: 'isPrototypeOf', ids: ['a'] },
            { op: 'unread', doc: 'propertyIsEnumerable', ids: ['polluted'] },
            { op: 'decide', finding: 'toLocaleString', decision: 'fix' },
            { op: 'ui', patch: { hasOwnProperty: 1 } },
            { op: 'markRead', doc: 'spec.md', entries: { __defineGetter__: { hash: 'x' } } },
        ];
        try {
            const accepted = ops.filter((op) => {
                try {
                    applyOps(emptyState('f'), [op], T1);
                    return true;
                } catch (e) {
                    return !/forbidden key/.test(e.message);
                }
            });
            expect(accepted).toEqual([]);
            expect(Object.prototype.hasOwnProperty.polluted).toBeUndefined();
            expect(Object.prototype.toString.polluted).toBeUndefined();
        } finally {
            delete Object.prototype.hasOwnProperty.polluted;
            delete Object.prototype.toString.polluted;
        }
    });

    it('knows only its own operations, not the ones inherited from Object.prototype', () => {
        for (const op of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
            expect(() => applyOps(emptyState('f'), [{ op }], T1), op).toThrow(/unknown operation/);
        }
    });

    it('keeps ordinary keys', () => {
        const state = applyOps(emptyState('f'), [
            { op: 'markRead', doc: 'spec.md', entries: { 'spec:us1': { hash: 'x' } } },
            { op: 'check', doc: 'checklists/a.md', item: 'CHK001', checked: true },
            { op: 'decide', finding: 'lint:vague:FR-001', decision: 'fix' },
        ], T1);
        expect(Object.keys(state.reads['spec.md'])).toEqual(['spec:us1']);
        expect(state.checks['checklists/a.md'].CHK001.checked).toBe(true);
        expect(state.findings['lint:vague:FR-001'].decision).toBe('fix');
    });
});

describe('reset', () => {
    it('empties my work but keeps the feature and the version', () => {
        const state = applyOps(emptyState('f'), [
            { op: 'upsertNote', note: note() },
            { op: 'decide', finding: 'x:1', decision: 'later' },
            { op: 'check', doc: 'checklists/a.md', item: 'CHK001', checked: true },
            { op: 'markRead', doc: 'spec.md', entries: { a: { hash: '1' }, b: { hash: '2' } } },
            { op: 'known', doc: 'spec.md', ids: ['a'] },
            { op: 'send', batch: 'B-1' },
            { op: 'ui', patch: { doneSeen: 'B-1' } },
        ], T1);
        expect(stateCounts(state)).toEqual({ notes: 1, findings: 1, checks: 1, reads: 2, batches: 1 });
        const empty = resetState(state);
        expect(empty).toEqual({ ...emptyState('f'), v: state.v });
        expect(stateCounts(empty)).toEqual({ notes: 0, findings: 0, checks: 0, reads: 0, batches: 0 });
        expect(state.notes).toHaveLength(1); // the input state is not changed
    });
});
