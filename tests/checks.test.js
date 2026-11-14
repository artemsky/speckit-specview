// Checklist items: the key (CHK### or a hash of the text), the state of the checkbox in the markdown and the line — for ticks made in the viewer.
import { describe, expect, it } from 'vitest';
import { checkKey, checklistItems, checkRef, isChecklistDoc, parseCheckRef, settledChecks } from '../kit/src/core/checks.js';

const MD = '# Security Checklist: Team invites\n\n## Permissions\n\n- [x] CHK001 Is it specified who may send invites? [Gap, Spec §FR-001]\n- [ ] CHK002 Is the refusal for members specified?\n\n```md\n- [ ] CHK999 inside a code fence\n```\n\n## Content Quality\n\n- [X] No implementation details\n- [ ] Focused on user value\n';

describe('checklistItems', () => {
    it('keys an item by its CHK id and keeps the line, the state and the text', () => {
        expect(checklistItems(MD).slice(0, 2)).toEqual([
            { key: 'CHK001', id: 'CHK001', checked: true, line: 5, text: 'Is it specified who may send invites? [Gap, Spec §FR-001]' },
            { key: 'CHK002', id: 'CHK002', checked: false, line: 6, text: 'Is the refusal for members specified?' },
        ]);
    });

    it('keys an item without an id by its text, whatever its mark', () => {
        const [a, b] = checklistItems(MD).slice(2);
        expect(a).toMatchObject({ id: null, checked: true, line: 14, text: 'No implementation details' });
        expect(a.key).toMatch(/^t:[0-9a-f]{10}$/);
        expect(checkKey('- [ ] No implementation details')).toBe(a.key);
        expect(b.key).not.toBe(a.key);
    });

    it('skips checkboxes inside code', () => {
        expect(checklistItems(MD).map((i) => i.key)).not.toContain('CHK999');
    });

    it('joins the continuation lines of a wrapped item into its text', () => {
        const [item] = checklistItems('- [ ] CHK010 Is the expiry of an invite\n  stated in days? [Clarity]\n');
        expect(item).toMatchObject({ key: 'CHK010', line: 1, text: 'Is the expiry of an invite stated in days? [Clarity]' });
    });

    it('is not a checklist item without a checkbox', () => {
        expect(checkKey('- CHK001 no checkbox')).toBeNull();
    });
});

describe('isChecklistDoc', () => {
    it('is true only for files of checklists/', () => {
        expect(isChecklistDoc('checklists/security.md')).toBe(true);
        expect(isChecklistDoc('spec.md')).toBe(false);
        expect(isChecklistDoc('tasks.md')).toBe(false);
    });
});

describe('checkRef', () => {
    it('round-trips a document and an item key', () => {
        expect(parseCheckRef(checkRef('checklists/security.md', 'CHK003'))).toEqual({ doc: 'checklists/security.md', item: 'CHK003' });
        expect(parseCheckRef(checkRef('checklists/requirements.md', 't:0123456789'))).toEqual({ doc: 'checklists/requirements.md', item: 't:0123456789' });
    });
});

describe('settledChecks', () => {
    it('finds the ticks the markdown already agrees with, so the viewer can drop them', () => {
        const checks = { 'checklists/security.md': { CHK001: { checked: true }, CHK002: { checked: true }, CHK404: { checked: true } }, 'checklists/gone.md': { CHK001: { checked: true } } };
        const docs = [{ doc: 'checklists/security.md', text: MD }];
        expect(settledChecks(checks, docs)).toEqual([{ doc: 'checklists/security.md', item: 'CHK001' }]);
    });
});
