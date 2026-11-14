// Review findings: stable IDs, validation of the agent's JSON, merging with the previous review, locating the block.
import { describe, expect, it } from 'vitest';
import { buildBlocks, indexRefs } from '../kit/src/core/blocks.js';
import { findingId, FLAGS, ingestDoc, locateFinding, validateReview } from '../kit/src/core/findings.js';

describe('FLAGS', () => {
    it('lists the review flags with a label each', () => {
        expect(Object.keys(FLAGS)).toEqual([
            'ambiguous', 'untestable', 'missing-criteria', 'unanswered', 'mismatch', 'uncovered', 'constitution',
            'dependency-gap', 'implementation-leak', 'untraced', 'risk',
        ]);
        expect(Object.values(FLAGS).every((label) => /^[A-Z][a-z ]+$/.test(label))).toBe(true);
    });
});

describe('findingId', () => {
    it('is the flag and the referenced id', () => {
        expect(findingId({ flag: 'ambiguous', at: 'FR-031' })).toBe('ambiguous:FR-031');
    });

    it('hashes a quote so that rewrapping does not change the id', () => {
        const one = findingId({ flag: 'mismatch', at: { block: 'plan:decisions', quote: 'Cache for  5 min' } });
        const two = findingId({ flag: 'mismatch', at: { block: 'plan:decisions', quote: 'Cache for\n5 min' } });
        expect(one).toBe(two);
        expect(one).toMatch(/^mismatch:plan:decisions:[0-9a-f]{6}$/);
    });
});

describe('validateReview', () => {
    const good = { doc: 'spec.md', tldr: 'The gist', findings: [{ flag: 'ambiguous', sev: 'high', at: 'FR-031', text: 'What does "fast" mean?' }] };

    it('accepts a well-formed review', () => {
        expect(validateReview(good)).toEqual([]);
        expect(validateReview({ ...good, gists: { 'spec:us1': 'In short' }, findings: [{ flag: 'risk', sev: 'low', at: { block: 'plan:decisions', quote: 'Cache for 5 min' }, text: 'Stale roles' }] })).toEqual([]);
    });

    it('names every problem with its position', () => {
        const errors = validateReview({ doc: '', findings: [{ flag: 'weird', sev: 'urgent', at: '', text: '' }] });
        expect(errors).toEqual(expect.arrayContaining([
            expect.stringContaining('doc'),
            expect.stringContaining('findings[0].flag'),
            expect.stringContaining('findings[0].sev'),
            expect.stringContaining('findings[0].at'),
            expect.stringContaining('findings[0].text'),
        ]));
        expect(errors).toHaveLength(5);
    });

    it('rejects a flag that is not in the list, even one that names an inherited property', () => {
        const errors = (flag) => validateReview({ ...good, findings: [{ ...good.findings[0], flag }] });
        expect(errors('not-a-flag')).toEqual([expect.stringContaining('findings[0].flag')]);
        expect(errors('toString')).toEqual([expect.stringContaining('findings[0].flag')]);
        expect(errors('risk')).toEqual([]);
    });

    it('checks the shape of the summary, the gists and the findings list', () => {
        expect(validateReview({ doc: 'spec.md', tldr: 1, gists: [], findings: {} })).toEqual([
            expect.stringContaining('tldr'), expect.stringContaining('gists'), expect.stringContaining('findings'),
        ]);
    });
});

describe('ingestDoc', () => {
    const NOW = '2026-03-05T10:00:00.000Z';
    const LATER = '2026-03-06T10:00:00.000Z';
    const review = { doc: 'spec.md', tldr: 'The gist', gists: { 'spec:us1': 'In short' }, findings: [
        { flag: 'ambiguous', sev: 'high', at: 'FR-031', text: 'What does "fast" mean?', ask: 'Give a number' },
        { flag: 'ambiguous', sev: 'med', at: 'FR-031', text: 'A duplicate' },
    ] };

    it('stamps ids, the document hash and the time, and drops duplicates', () => {
        const doc = ingestDoc(null, review, { docHash: 'abc', now: NOW });
        expect(doc).toMatchObject({ docHash: 'abc', at: NOW, tldr: 'The gist', gists: { 'spec:us1': 'In short' } });
        expect(doc.findings).toEqual([{ id: 'ambiguous:FR-031', flag: 'ambiguous', sev: 'high', at: 'FR-031', text: 'What does "fast" mean?', ask: 'Give a number', firstSeen: NOW }]);
    });

    it('keeps when a finding was first seen', () => {
        const first = ingestDoc(null, review, { docHash: 'abc', now: NOW });
        const second = ingestDoc(first, { ...review, findings: [{ ...review.findings[0], text: 'Reworded' }] }, { docHash: 'def', now: LATER });
        expect(second.findings[0]).toMatchObject({ text: 'Reworded', firstSeen: NOW });
    });
});

describe('locateFinding', () => {
    const text = '## Requirements\n\n- **FR-031**: System MUST respond fast.\n\n### User Story 3 - Roles (Priority: P2)\n\nThe text of the story about roles.\n';
    const blocks = buildBlocks(text, 'spec');
    const refs = indexRefs(blocks);

    it('finds a requirement through the reference index', () => {
        expect(locateFinding('FR-031', blocks, refs)).toBe('spec:requirements');
    });

    it('takes a block id as is', () => {
        expect(locateFinding('spec:us3', blocks, refs)).toBe('spec:us3');
    });

    it('finds a quote when its block is gone', () => {
        expect(locateFinding({ block: 'spec:old', quote: 'story about roles' }, blocks, refs)).toBe('spec:us3');
    });

    it('keeps the named block when the quote is nowhere', () => {
        expect(locateFinding({ block: 'spec:us3', quote: 'no such words' }, blocks, refs)).toBe('spec:us3');
    });

    it('is null for an unknown reference', () => {
        expect(locateFinding('FR-999', blocks, refs)).toBeNull();
    });
});
