// Deterministic findings (no tokens spent): open questions, placeholders, undefined and duplicate IDs, vague wording.
import { describe, expect, it } from 'vitest';
import { buildBlocks, indexRefs } from '../kit/src/core/blocks.js';
import { lintDoc } from '../kit/src/core/lint.js';

const lint = (text, extraRefs = {}) => {
    const blocks = buildBlocks(text, 'spec');
    const refs = indexRefs(blocks);
    return lintDoc({ doc: 'spec.md', blocks, allRefs: { ...refs, ...extraRefs } });
};

describe('lintDoc', () => {
    it('raises every open clarification as unanswered and high', () => {
        const found = lint('## Requirements\n\n- **FR-001**: System MUST keep audit entries for [NEEDS CLARIFICATION: retention period?].\n');
        expect(found).toEqual([expect.objectContaining({ id: 'lint:open-question:spec:requirements:1', flag: 'unanswered', sev: 'high', block: 'spec:requirements', source: 'lint' })]);
        expect(found[0].text).toBe('Open question: retention period?');
    });

    it('raises placeholders', () => {
        const found = lint('## Plan\n\nTODO: describe the rate limit. The window is TBD, see TODO above.\n');
        expect(found.map((f) => f.flag)).toEqual(['missing-criteria']);
        expect(found[0].text).toBe('Placeholder in the text: TODO, TBD');
    });

    it('does not take a placeholder inside a longer word for one', () => {
        expect(lint('## Plan\n\nThe TODOLIST service and the XXXL plan.\n')).toEqual([]);
    });

    it('raises references to requirements nobody defined', () => {
        const found = lint('## Requirements\n\n- **FR-001**: See FR-002 and SC-009.\n', { 'SC-009': { block: 'x' } });
        expect(found.map((f) => f.id)).toEqual(['lint:undefined-ref:FR-002']);
        expect(found[0]).toMatchObject({ flag: 'mismatch', sev: 'med' });
    });

    it('raises a requirement defined twice', () => {
        const found = lint('## A\n\n- **FR-001**: first.\n\n## B\n\n- **FR-001**: second.\n');
        expect(found.map((f) => f.id)).toEqual(['lint:duplicate-id:FR-001']);
        expect(found[0]).toMatchObject({ flag: 'mismatch', sev: 'high', text: 'FR-001 is defined twice' });
    });

    it('gives the markdown line where each finding sits', () => {
        const text = '# Feature\n\n## Requirements\n\n- **FR-001**: See FR-002.\n- **FR-003**: The role [NEEDS CLARIFICATION: a?] and [NEEDS CLARIFICATION: b?].\n\n## Assumptions\n\nFirst line.\nSecond — TBD.\n\n## More\n\n- **FR-001**: a duplicate.\n- **FR-004**: System MUST respond fast.\n';
        const lines = Object.fromEntries(lint(text).map((f) => [f.id, f.line]));
        expect(lines).toEqual({
            'lint:undefined-ref:FR-002': 5,
            'lint:open-question:spec:requirements:1': 6,
            'lint:open-question:spec:requirements:2': 6,
            'lint:placeholder:spec:assumptions': 11,
            'lint:duplicate-id:FR-001': 15,
            'lint:vague:FR-004': 16,
        });
    });

    it('raises vague words only inside requirements', () => {
        const found = lint('## Requirements\n\n- **FR-001**: System MUST respond fast and be easy to use.\n\nHere fast is not a requirement.\n');
        expect(found).toEqual([expect.objectContaining({ id: 'lint:vague:FR-001', flag: 'ambiguous', sev: 'low' })]);
        expect(found[0].text).toBe('Vague wording in FR-001: fast, easy — how is it measured?');
    });

    it('knows vague phrases, whatever their case and even when wrapped across lines', () => {
        const [found] = lint('## Requirements\n\n- **SC-001**: The page is User-Friendly and loads Quickly for many people, with support for SSO, LDAP, etc. where\n  applicable and/or as\n  needed.\n');
        expect(found.id).toBe('lint:vague:SC-001');
        expect(found.text).toBe('Vague wording in SC-001: user-friendly, quickly, many, support for, etc, where applicable, and/or, as needed — how is it measured?');
    });

    it('does not take a vague word inside another word for one', () => {
        expect(lint('## Requirements\n\n- **FR-001**: System MUST send something awesome at breakfast, simply because.\n')).toEqual([]);
    });

    it('names each vague word of a requirement once', () => {
        const [found] = lint('## Requirements\n\n- **FR-001**: A fast list, a Fast form and some fast pages.\n');
        expect(found.text).toBe('Vague wording in FR-001: fast, some — how is it measured?');
    });
});
