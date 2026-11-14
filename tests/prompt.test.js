// The prompt of a batch: plain text for the agent plus a JSON block with the IDs, and the list of what will not be sent.
import { describe, expect, it } from 'vitest';
import { buildPrompt, plural, problemsOf, shortPrompt } from '../kit/src/core/prompt.js';
import { applyOps, emptyState, pendingFor } from '../kit/src/core/state.js';

const T = '2026-03-05T10:00:00.000Z';
const FEATURE = '001-team-invites';
const note = (id, kind, over = {}) => ({ id, doc: 'spec.md', block: 'spec:us3', kind, anchor: { exact: 'old quote', prefix: '', suffix: '' }, ...over });

function sentState() {
    return applyOps(emptyState(FEATURE), [
        { op: 'upsertNote', note: note('N-1', 'replace', { replacement: 'new text' }) },
        { op: 'upsertNote', note: note('N-2', 'comment', { text: 'Unclear who sees this' }) },
        { op: 'upsertNote', note: note('N-3', 'question', { doc: 'plan.md', block: 'plan:decisions', text: 'Why 7 days?' }) },
        { op: 'upsertNote', note: note('N-4', 'delete') },
        { op: 'upsertNote', note: note('N-5', 'insert', { text: 'Add an edge case' }) },
        { op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'give a number' },
        { op: 'decide', finding: 'uncovered:FR-040', decision: 'dismiss', text: 'Covered by T012' },
        { op: 'decide', finding: 'risk:plan:decisions:abcdef', decision: 'later' },
        { op: 'send', batch: 'B-1' },
    ], T);
}

const context = {
    titles: { 'spec:us3': 'US3 · Revoke a pending invite', 'plan:decisions': 'Decisions' },
    findings: { 'ambiguous:FR-031': { text: 'What does "fast" mean?', doc: 'spec.md' } },
};

describe('buildPrompt', () => {
    const state = sentState();
    const { text, payload } = buildPrompt(state, 'B-1', context);

    it('starts with the apply command for the feature and batch', () => {
        expect(text.split('\n')[0]).toBe('/speckit.specview.apply 001-team-invites B-1');
    });

    it('says what the batch holds and where the exact quote boundaries come from', () => {
        const [, blank, summary, places] = text.split('\n');
        expect(blank).toBe('');
        expect(summary).toBe('Batch B-1 from the specview viewer for feature 001-team-invites: 5 notes and 3 decisions on findings.');
        expect(places).toContain('`file:line · ID · section`');
        expect(places).toContain('`node .specify/extensions/specview/scripts/specview.mjs batch 001-team-invites B-1`');
    });

    it('groups notes by document: id, kind, place, quote and the human text on their own lines', () => {
        expect(text).toContain('## spec.md');
        expect(text).toContain('## plan.md');
        expect(text).toContain('- N-1 [Replace · changes intent] spec.md · US3 · Revoke a pending invite\n  Quote: "old quote"\n  Replace with: "new text"');
        expect(text).toContain('- N-2 [Comment · changes intent] spec.md · US3 · Revoke a pending invite\n  Quote: "old quote"\n  Comment: Unclear who sees this');
        expect(text).toContain('- N-3 [Question] plan.md · Decisions\n  Quote: "old quote"\n  Question: Why 7 days?');
        expect(text).toContain('- N-4 [Delete · changes intent] spec.md · US3 · Revoke a pending invite\n  Delete: "old quote"');
        expect(text).toContain('- N-5 [Insert · changes intent] spec.md · US3 · Revoke a pending invite\n  After: "old quote"\n  Insert: Add an edge case');
        expect(text).not.toContain('spec:us3');
    });

    it('explains the intent mark once and names no other command', () => {
        expect(text.match(/"changes intent" marks/g)).toHaveLength(1);
        expect(text.split('\n')[4]).toBe('"changes intent" marks an item that touches a requirement, a user story, an acceptance scenario, an edge case, a success criterion or the scope of spec.md.');
        expect(text.match(/\/speckit[.-][\w.-]+/g)).toEqual(['/speckit.specview.apply']);
    });

    it('lists the finding decisions with what is wrong and how to fix it', () => {
        expect(text).toContain('## Findings');
        expect(text).toContain('### Fix\n- ambiguous:FR-031 [changes intent] spec.md · FR-031\n  Problem: What does "fast" mean?\n  Fix (from the human): give a number');
        expect(text).toContain('### Not a problem\n- uncovered:FR-040 — reason: "Covered by T012"');
        expect(text).toContain('### Later\n- risk:plan:decisions:abcdef');
    });

    it('ends with a parseable payload of ids', () => {
        const json = JSON.parse(text.match(/```json\n(.*)\n```$/s)[1]);
        expect(json).toEqual(payload);
        expect(payload).toEqual({
            specview: 1, feature: FEATURE, batch: 'B-1',
            notes: ['N-1', 'N-2', 'N-3', 'N-4', 'N-5'],
            findings: { fix: ['ambiguous:FR-031'], dismiss: ['uncovered:FR-040'], later: ['risk:plan:decisions:abcdef'] },
        });
    });

    it('has a short form for the session bridge', () => {
        expect(shortPrompt(state, 'B-1')).toBe('/speckit.specview.apply 001-team-invites B-1 — 5 notes, 3 decisions on findings');
    });

    it('names the apply command it is given', () => {
        const command = '$speckit-specview-apply'; // how a skills-mode agent spells the command
        expect(buildPrompt(state, 'B-1', { ...context, command }).text.split('\n')[0]).toBe('$speckit-specview-apply 001-team-invites B-1');
        expect(shortPrompt(state, 'B-1', { command })).toBe('$speckit-specview-apply 001-team-invites B-1 — 5 notes, 3 decisions on findings');
    });

    it('refuses a batch that does not exist', () => {
        expect(() => buildPrompt(state, 'B-404', context)).toThrow(/B-404/);
        expect(() => shortPrompt(state, 'B-404')).toThrow(/B-404/);
    });

    it('is free of Cyrillic and of typographic quotes around quotes', () => {
        expect(text).not.toMatch(/[\u0400-\u04FF«»]/);
    });
});

describe('buildPrompt with places', () => {
    const long = `${'An invite that the signed-in person cannot accept, or one that was revoked, MUST be shown as "no longer valid". '.repeat(3)}End.`;
    const same = 'when an admin resends an invite that has expired, the list must show the new expiry date right away';
    const state = applyOps(emptyState(FEATURE), [
        { op: 'upsertNote', note: note('N-1', 'comment', { block: 'spec:edge-cases', text: same }) },
        { op: 'upsertNote', note: note('N-2', 'comment', { block: 'spec:functional-requirements~fr-013', anchor: { exact: long }, text: `${same}.` }) },
        { op: 'upsertNote', note: note('N-3', 'question', { block: 'spec:edge-cases', text: 'Why so?' }) },
        { op: 'upsertNote', note: note('N-4', 'comment', { block: 'spec:assumptions', text: 'Is this still true?' }) },
        { op: 'decide', finding: 'ambiguous:FR-014', decision: 'fix', text: same },
        { op: 'decide', finding: 'risk:FR-015', decision: 'fix' },
        { op: 'decide', finding: 'dependency-gap:FR-016', decision: 'fix' },
        { op: 'decide', finding: 'lint:placeholder:spec:assumptions', decision: 'fix', text: 'Suggest a wording' },
        { op: 'decide', finding: 'lint:open-question:spec:key-entities:1', decision: 'fix', text: 'Suggest a wording' },
        { op: 'decide', finding: 'untraced:T012', decision: 'fix', text: 'Link it to US2' },
        { op: 'decide', finding: 'mismatch:FR-002', decision: 'fix' },
        { op: 'decide', finding: 'lint:vague:SC-001', decision: 'dismiss', text: 'Measured by a test' },
        { op: 'decide', finding: 'dependency-gap:FR-017', decision: 'later' },
        { op: 'send', batch: 'B-9' },
    ], T);
    const { text } = buildPrompt(state, 'B-9', {
        titles: { 'spec:edge-cases': 'Edge Cases', 'spec:functional-requirements~fr-013': 'Functional Requirements', 'spec:assumptions': 'Assumptions' },
        findings: {
            'ambiguous:FR-014': { doc: 'spec.md', text: 'It is not said what a resend does to an expired invite.' },
            'risk:FR-015': { doc: 'spec.md', text: 'The limit is new behaviour for existing workspaces.', ask: 'Check it against the bulk import and write the rule down.' },
            'dependency-gap:FR-016': { doc: 'spec.md', text: 'The audit entry depends on a storage decision.' },
            'lint:placeholder:spec:assumptions': { doc: 'spec.md', source: 'lint', block: 'spec:assumptions', text: 'Placeholder in the text: TBD' },
            'lint:open-question:spec:key-entities:1': { doc: 'spec.md', source: 'lint', block: 'spec:key-entities', text: 'Open question: retention period?' },
            'untraced:T012': { doc: 'tasks.md', text: 'The task names no user story.' },
            'mismatch:FR-002': { doc: 'spec.md', gone: true },
            'lint:vague:SC-001': { doc: 'spec.md', source: 'lint', text: 'Vague wording in SC-001: fast — how is it measured?' },
            'dependency-gap:FR-017': { doc: 'spec.md', text: 'Waits for a decision on roles.' },
        },
        places: {
            notes: {
                'N-1': { line: 104, endLine: 104, title: 'Edge Cases' },
                'N-2': { line: 126, endLine: 128, ref: 'FR-013', title: 'Functional Requirements' },
                'N-3': { line: 106, endLine: 106, title: 'Edge Cases' },
                'N-4': { orphaned: true, title: 'Assumptions' },
            },
            findings: {
                'ambiguous:FR-014': { line: 127, ref: 'FR-014', block: 'spec:functional-requirements~fr-013' },
                'risk:FR-015': { line: 128, ref: 'FR-015', block: 'spec:functional-requirements~fr-013' },
                'dependency-gap:FR-016': { line: 129, ref: 'FR-016', block: 'spec:functional-requirements~fr-013' },
                'lint:placeholder:spec:assumptions': { line: 152, block: 'spec:assumptions', title: 'Assumptions' },
                'lint:open-question:spec:key-entities:1': { line: 135, block: 'spec:key-entities', title: 'Key Entities' },
                'lint:vague:SC-001': { line: 143, ref: 'SC-001', block: 'spec:measurable-outcomes' },
                'dependency-gap:FR-017': { line: 130, ref: 'FR-017', block: 'spec:functional-requirements~fr-013' },
            },
        },
    });

    it('names the file line and the requirement of each note instead of the block id', () => {
        expect(text).toContain('- N-2 [Comment · changes intent] spec.md:126-128 · FR-013 · Functional Requirements');
        expect(text).not.toContain('spec:functional-requirements');
    });

    it('keeps notes in the order of the file, the ones without a line last', () => {
        const at = (id) => text.indexOf(`- ${id} `);
        expect(at('N-1')).toBeLessThan(at('N-3'));
        expect(at('N-3')).toBeLessThan(at('N-2'));
        expect(at('N-2')).toBeLessThan(at('N-4'));
    });

    it('does not cut a quote of a few hundred characters', () => {
        expect(long.length).toBeGreaterThan(160);
        expect(text).toContain(`Quote: "${long}"`);
    });

    it('marks a question as no intent change even in a requirement section', () => {
        expect(text).toContain('- N-3 [Question] spec.md:106 · Edge Cases');
    });

    it('marks intent by the section or by the requirement, and leaves other sections and documents unmarked', () => {
        expect(text).toContain('- N-1 [Comment · changes intent] spec.md:104 · Edge Cases');
        expect(text).toContain('- mismatch:FR-002 [changes intent] spec.md · FR-002');
        expect(text).toContain('- lint:open-question:spec:key-entities:1 spec.md:135 · Key Entities\n');
        expect(text).toContain('- untraced:T012 tasks.md · T012\n');
    });

    it('says when the quote of a note is no longer in the document', () => {
        expect(text).toContain('- N-4 [Comment] spec.md · quote not found · Assumptions\n  Quote: "old quote"\n  Comment: Is this still true?');
    });

    it('says the same text once and points at its first place after that', () => {
        expect(text).toContain(`  Comment: ${same}`);
        expect(text).toContain('  Comment: same as N-1');
        expect(text).toContain('  Fix (from the human): same as N-1');
    });

    it('repeats a short text in full', () => {
        expect(text.match(/Fix \(from the human\): Suggest a wording/g)).toHaveLength(2);
    });

    it('takes the review proposal or asks for one in chat when the human gave no how', () => {
        expect(text).toContain('- risk:FR-015 [changes intent] spec.md:128 · FR-015\n  Problem: The limit is new behaviour for existing workspaces.\n  Fix (suggested by the review): Check it against the bulk import and write the rule down.');
        expect(text).toContain('- dependency-gap:FR-016 [changes intent] spec.md:129 · FR-016\n  Problem: The audit entry depends on a storage decision.\n  Fix: not specified — propose a wording in the chat and wait for approval before editing');
    });

    it('says what a kit finding found and where', () => {
        expect(text).toContain('- lint:placeholder:spec:assumptions spec.md:152 · Assumptions\n  Problem: Placeholder in the text: TBD\n  Fix (from the human): Suggest a wording');
    });

    it('says when a finding is no longer in the review', () => {
        expect(text).toContain('- mismatch:FR-002 [changes intent] spec.md · FR-002\n  Problem: the finding is no longer in the review (the document has changed) — check whether it is already fixed');
    });

    it('names the requirement a finding id ends with when no place is known', () => {
        const state = applyOps(emptyState(FEATURE), [
            { op: 'decide', finding: 'lint:duplicate-id:FR-003', decision: 'later' },
            { op: 'decide', finding: 'analysis:A1', decision: 'later' },
            { op: 'send', batch: 'B-1' },
        ], T);
        const findings = { 'lint:duplicate-id:FR-003': { doc: 'spec.md', text: 'FR-003 is defined twice' }, 'analysis:A1': { doc: 'analysis.md', text: 'Two similar requirements' } };
        const { text } = buildPrompt(state, 'B-1', { findings });
        expect(text).toContain('- lint:duplicate-id:FR-003 spec.md · FR-003 — FR-003 is defined twice');
        expect(text).toContain('- analysis:A1 analysis.md — Two similar requirements');
    });

    it('describes dismissed and later findings too', () => {
        expect(text).toContain('- lint:vague:SC-001 spec.md:143 · SC-001 — Vague wording in SC-001: fast — how is it measured?; reason: "Measured by a test"');
        expect(text).toContain('- dependency-gap:FR-017 spec.md:130 · FR-017 — Waits for a decision on roles.');
    });

    it('orders the findings of a section by document and line', () => {
        const at = (id) => text.indexOf(`- ${id}`);
        expect(at('ambiguous:FR-014')).toBeLessThan(at('risk:FR-015'));
        expect(at('lint:open-question:spec:key-entities:1')).toBeLessThan(at('lint:placeholder:spec:assumptions'));
        expect(at('lint:placeholder:spec:assumptions')).toBeLessThan(at('untraced:T012'));
    });
});

describe('buildPrompt without intent changes', () => {
    it('does not explain a mark it never uses', () => {
        const state = applyOps(emptyState(FEATURE), [
            { op: 'upsertNote', note: note('N-1', 'comment', { doc: 'plan.md', block: 'plan:functional-requirements', text: 'Name the library' }) },
            { op: 'upsertNote', note: note('N-2', 'question', { text: 'Who revokes?' }) },
            { op: 'send', batch: 'B-1' },
        ], T);
        const { text } = buildPrompt(state, 'B-1');
        expect(text).not.toContain('changes intent');
        expect(text).toContain(': 2 notes and 0 decisions on findings.');
        expect(text).toContain('- N-1 [Comment] plan.md\n');
    });
});

describe('plural', () => {
    it('picks the form for one and the form for everything else', () => {
        expect([0, 1, 2, 11, 21].map((n) => plural(n, 'note', 'notes'))).toEqual(['notes', 'note', 'notes', 'notes', 'notes']);
    });

    it('counts a single note, decision and tick in the singular', () => {
        const state = applyOps(emptyState(FEATURE), [
            { op: 'upsertNote', note: note('N-1', 'comment', { text: 'Unclear' }) },
            { op: 'decide', finding: 'risk:FR-001', decision: 'later' },
            { op: 'check', doc: 'checklists/security.md', item: 'CHK001', checked: true, text: 'a' },
            { op: 'send', batch: 'B-1' },
        ], T);
        expect(shortPrompt(state, 'B-1')).toBe('/speckit.specview.apply 001-team-invites B-1 — 1 note, 1 decision on findings, 1 checklist tick');
        expect(buildPrompt(state, 'B-1').text).toContain(': 1 note, 1 decision on findings and 1 checklist tick.');
    });
});

describe('problemsOf', () => {
    it('keeps notes without the required text and reasonless dismissals out of the batch', () => {
        const state = applyOps(emptyState('f'), [
            { op: 'upsertNote', note: note('N-1', 'comment', { text: ' ' }) },
            { op: 'upsertNote', note: note('N-2', 'replace') },
            { op: 'upsertNote', note: note('N-3', 'delete') },
            { op: 'decide', finding: 'x:1', decision: 'dismiss' },
            { op: 'decide', finding: 'x:2', decision: 'dismiss', text: 'By design' },
        ], T);
        expect(problemsOf(state)).toEqual([
            { id: 'N-1', text: 'Comment without a text — will not be sent' },
            { id: 'N-2', text: 'Replace without the new text — will not be sent' },
            { id: 'x:1', text: '"Not a problem" without a reason — will not be sent' },
        ]);
        expect(pendingFor(state)).toEqual({ notes: ['N-3'], findings: ['x:2'], checks: [] });
    });

    it('forgets a problem once it was sent or fixed', () => {
        let state = applyOps(emptyState('f'), [{ op: 'upsertNote', note: note('N-1', 'comment', { text: '' }) }], T);
        expect(problemsOf(state)).toHaveLength(1);
        state = applyOps(state, [{ op: 'upsertNote', note: note('N-1', 'comment', { text: 'Now it has a text' }) }, { op: 'send', batch: 'B-1' }], T);
        expect(problemsOf(state)).toEqual([]);
    });
});

describe('checklist ticks in a batch', () => {
    const state = applyOps(emptyState(FEATURE), [
        { op: 'check', doc: 'checklists/security.md', item: 'CHK003', checked: true, text: 'Is the refusal specified at the storage level? [Gap]' },
        { op: 'check', doc: 'checklists/requirements.md', item: 't:0123456789', checked: false, text: 'No implementation details' },
        { op: 'send', batch: 'B-4' },
    ], T);
    const { text, payload } = buildPrompt(state, 'B-4', context);

    it('lists the wanted ticks by checklist', () => {
        expect(text.split('\n')[0]).toBe('/speckit.specview.apply 001-team-invites B-4');
        expect(text).toContain(': 0 notes, 0 decisions on findings and 2 checklist ticks.');
        expect(text).toContain('## Checklist ticks\n\nSet or clear `[x]`');
        expect(text).toContain('### checklists/security.md\n- [x] CHK003 "Is the refusal specified at the storage level? [Gap]"');
        expect(text).toContain('### checklists/requirements.md\n- [ ] "No implementation details"');
        expect(text).not.toContain('## Findings');
        expect(payload.checks).toEqual([
            { doc: 'checklists/security.md', item: 'CHK003', checked: true },
            { doc: 'checklists/requirements.md', item: 't:0123456789', checked: false },
        ]);
    });

    it('counts the ticks in the short form', () => {
        expect(shortPrompt(state, 'B-4')).toBe('/speckit.specview.apply 001-team-invites B-4 — 0 notes, 0 decisions on findings, 2 checklist ticks');
    });

    it('leaves the checks out of the payload of a batch without ticks', () => {
        expect(buildPrompt(sentState(), 'B-1', context).payload).not.toHaveProperty('checks');
    });
});
