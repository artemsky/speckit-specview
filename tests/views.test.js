// Enrichment fragments views/<doc>.view.html: parsing, linting, where to insert.
import { describe, expect, it } from 'vitest';
import { buildBlocks, indexRefs } from '../kit/src/core/blocks.js';
import { COMPONENTS, lintView, parseView, resolveTarget } from '../kit/src/core/views.js';

const SPEC = '## Requirements\n\n- **FR-031**: System MUST respond.\n\n### User Story 3 - Roles (Priority: P2)\n\nText.\n';
const blocks = buildBlocks(SPEC, 'spec');
const refs = indexRefs(blocks);

describe('COMPONENTS', () => {
    it('lists every authoring tag of the kit', () => {
        expect([...COMPONENTS].sort()).toEqual([
            'sv-badge', 'sv-callout', 'sv-card', 'sv-chart', 'sv-compare', 'sv-diagram', 'sv-embed', 'sv-event', 'sv-grid',
            'sv-insert', 'sv-kv', 'sv-matrix', 'sv-option', 'sv-section', 'sv-stat', 'sv-stats', 'sv-step', 'sv-steps',
            'sv-tab', 'sv-tabs', 'sv-timeline', 'sv-tree',
        ]);
    });
});

describe('parseView', () => {
    it('returns the inserts with their target, position and inner html', () => {
        const html = '<sv-insert after="US3">\n  <sv-diagram>flowchart LR; A-->B</sv-diagram>\n</sv-insert>\n<sv-insert top><sv-callout type="info">Hello</sv-callout></sv-insert>';
        const inserts = parseView(html);
        expect(inserts.map((i) => [i.position, i.target])).toEqual([['after', 'US3'], ['top', null]]);
        expect(inserts[0].html.trim()).toBe('<sv-diagram>flowchart LR; A-->B</sv-diagram>');
        expect(inserts[0].line).toBe(1);
        expect(inserts[1].line).toBe(4);
    });
});

describe('resolveTarget', () => {
    it('resolves a reference id, a block id and a short block id', () => {
        expect(resolveTarget('FR-031', blocks, refs)).toBe('spec:requirements');
        expect(resolveTarget('spec:us3', blocks, refs)).toBe('spec:us3');
        expect(resolveTarget('us3', blocks, refs)).toBe('spec:us3');
        expect(resolveTarget('US9', blocks, refs)).toBeNull();
    });
});

describe('lintView', () => {
    const lint = (html) => lintView(html, { blocks, refs });

    it('accepts kit components and plain text markup', () => {
        expect(lint('<sv-insert after="FR-031"><sv-callout type="risk"><p>The risk is <strong>here</strong>.</p></sv-callout></sv-insert>')).toEqual([]);
    });

    it('takes chart data as JSON text and forbids scripts', () => {
        expect(lint('<sv-insert bottom><sv-chart type="bar">{"labels":["a"],"series":[]}</sv-chart></sv-insert>')).toEqual([]);
        expect(lint('<sv-insert bottom><sv-chart type="bar">{labels: oops}</sv-chart></sv-insert>')).toEqual([expect.stringContaining('JSON')]);
        expect(lint('<sv-insert bottom><script type="application/json">{}</script></sv-insert>')).toEqual([expect.stringContaining('<script>')]);
    });

    it('rejects styles, inline handlers and foreign tags', () => {
        const errors = lint('<sv-insert top><style>p{}</style><p style="color:red" onclick="x()">a</p><iframe src="x"></iframe><sv-unknown></sv-unknown></sv-insert>');
        expect(errors).toEqual(expect.arrayContaining([
            expect.stringContaining('<style>'),
            expect.stringContaining('style='),
            expect.stringContaining('onclick='),
            expect.stringContaining('<iframe>'),
            expect.stringContaining('<sv-unknown>'),
        ]));
    });

    it('rejects javascript: links', () => {
        expect(lint('<sv-insert top><p><a href=" JavaScript:alert(1)">a</a></p></sv-insert>')).toEqual([expect.stringContaining('javascript:')]);
        expect(lint('<sv-insert top><p><a href="https://example.com">a</a></p></sv-insert>')).toEqual([]);
    });

    it('reports an insert whose target is gone and content outside any insert', () => {
        const errors = lint('<p>outside an insert</p><sv-insert after="US9"><p>a</p></sv-insert>');
        expect(errors).toEqual(expect.arrayContaining([
            expect.stringContaining('outside <sv-insert>'),
            expect.stringContaining('US9'),
        ]));
    });

    it('requires a position on every insert and a ref on every embed', () => {
        const errors = lint('<sv-insert><sv-embed></sv-embed><sv-embed ref="FR-999"></sv-embed></sv-insert>');
        expect(errors).toEqual(expect.arrayContaining([
            expect.stringContaining('after|before|top|bottom'),
            expect.stringContaining('ref'),
            expect.stringContaining('FR-999'),
        ]));
    });

    it('says on which line each problem sits', () => {
        const errors = lint('<sv-insert top>\n  <p>fine</p>\n  <style>p{}</style>\n</sv-insert>\nstray text');
        expect(errors).toEqual(['line 3: <style> is not allowed — styles live in the kit', 'line 4: text outside <sv-insert> will not be shown']);
    });
});
