import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSession } from '../examples/demo/pages/session.js';
import { checklistItems } from '../kit/src/core/checks.js';
import { digest, norm } from '../kit/src/core/hash.js';
import { ingestDoc } from '../kit/src/core/findings.js';

const feature = '001-team-invites';
const root = new URL('../examples/demo/', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const checkDoc = 'checklists/requirements.md';
const fix = 'untestable:FR-009';
const docs = ['spec.md', checkDoc].map((doc) => {
    const text = read(`specs/${feature}/${doc}`);
    return { doc, key: doc.split('.')[0], text, hash: digest(norm(text)) };
});
const review = ingestDoc(null, JSON.parse(read('seed/spec.md.json')), { docHash: docs[0].hash, now: '2026-03-05' });
const seed = { feature, docs, findings: { docs: { 'spec.md': review } } };
const newVisit = (saved, persist = () => {}) => createSession(seed, saved, persist);

describe('GitHub Pages demo session', () => {
    it('delivers the selected items once, edits both anchors and the checked line, and restores the whole visit', () => {
        let saved;
        const session = newVisit(null, (next) => { saved = JSON.parse(JSON.stringify(next)); });
        const item = checklistItems(docs[1].text).find((c) => !c.checked);
        session.update([
            { op: 'decide', finding: fix, decision: 'fix' },
            { op: 'check', doc: checkDoc, item: item.key, text: item.text, checked: true },
            { op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:us1', kind: 'comment', text: 'Please review invite roles.', anchor: { exact: 'picks a role' } } },
        ]);
        const { state, prompt } = session.send(true);
        expect(state.findings[fix].outcome.status).toBe('applied');
        expect(state.notes[0].status).toBe('answered');
        expect(state.batches[0].ackAt).toBeTruthy();
        expect(prompt).toContain('Please review invite roles.');
        expect(prompt).toContain(item.text);
        expect(prompt).toContain('FR-009');
        expect(session.messages[0].prompt).toBe(prompt);
        const restored = newVisit(saved);
        expect(restored.messages).toEqual(session.messages);
        expect(restored.payload().docs[0].text.match(/within one minute/g)).toHaveLength(2);
        expect(checklistItems(restored.payload().docs[1].text).find((c) => c.key === item.key).checked).toBe(true);
        expect(() => restored.send(true)).toThrow('Nothing to send');
        expect(newVisit().payload().docs).toEqual(docs);
    });

    it('handles a copied prompt on paste and never applies the scripted edit for a custom instruction', () => {
        const session = newVisit();
        session.update([{ op: 'decide', finding: fix, decision: 'fix', text: 'Use 24 hours instead' }]);
        const { prompt } = session.send(false);
        expect(session.messages).toHaveLength(0);
        session.chat(prompt);
        expect(session.messages).toHaveLength(2);
        expect(session.payload().docs[0].text).toBe(docs[0].text);
        expect(session.payload().state.findings[fix].outcome.status).toBe('rejected');
    });
});
