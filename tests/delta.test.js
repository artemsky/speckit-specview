// What changed since the last read: the state of blocks against what was read, and the word diff.
import { describe, expect, it } from 'vitest';
import { buildBlocks } from '../kit/src/core/blocks.js';
import { classify, diffHtml, readEntry } from '../kit/src/core/delta.js';

const paragraphs = (count, words = 40, lead = 'Paragraph') =>
    Array.from({ length: count }, (_, k) => `${lead} ${k + 1} ` + Array(words - 2).fill('word').join(' ')).join('\n\n');

// What was read, the way state.json keeps it: { [blockId]: readEntry(block) }.
const readAll = (text, file = 'spec', ids = null) => Object.fromEntries(
    buildBlocks(text, file).filter((b) => !ids || ids.includes(b.id)).map((b) => [b.id, readEntry(b)]));
const known = (text, file = 'spec') => buildBlocks(text, file).map((b) => b.id);
const states = (result) => Object.fromEntries(Object.entries(result).map(([id, r]) => [id, r.state]));

const SPEC = "## First\n\nThe inviter's role is required on the form.\n\n## Second\n\nThe second section stays unchanged and has a long text.\n";

describe('classify', () => {
    it('marks everything unread without a read history', () => {
        expect(new Set(Object.values(states(classify(buildBlocks(SPEC, 'spec'), {}, []))))).toEqual(new Set(['unread']));
    });

    it('marks unchanged read blocks as seen', () => {
        const result = classify(buildBlocks(SPEC, 'spec'), readAll(SPEC), known(SPEC));
        expect(states(result)).toEqual({ 'spec:first': 'seen', 'spec:second': 'seen' });
    });

    it('marks a block with one changed word as changed and keeps what was read', () => {
        const result = classify(buildBlocks(SPEC.replace('required', 'optional'), 'spec'), readAll(SPEC), known(SPEC));
        expect(states(result)).toEqual({ 'spec:first': 'changed', 'spec:second': 'seen' });
        expect(result['spec:first'].diffFrom).toBe('spec:first');
        expect(result['spec:first'].prevText).toContain("The inviter's role is required");
    });

    it('matches a renamed heading by its body', () => {
        const blocks = buildBlocks(SPEC.replace('## First', '## Renamed'), 'spec');
        const result = classify(blocks, readAll(SPEC), known(SPEC));
        expect(blocks[0].id).toBe('spec:renamed');
        expect([result['spec:renamed'].state, result['spec:renamed'].diffFrom]).toEqual(['changed', 'spec:first']);
    });

    it('tells a new block from an unread one', () => {
        const blocks = buildBlocks(SPEC + '\n## Third\n\nA completely new section with some text.\n', 'spec');
        const result = classify(blocks, readAll(SPEC, 'spec', ['spec:first']), known(SPEC));
        expect(states(result)).toEqual({ 'spec:first': 'seen', 'spec:second': 'unread', 'spec:third': 'new' });
    });

    it('does not let shared bold labels make an unread story changed', () => {
        const story = (n, body) => `### User Story ${n} - Story ${n}\n\n${body}\n\n**Acceptance Scenarios**:\n\n1. **Given** condition ${n} and a few more words\n`;
        const text = story(1, 'The first story is about invites.') + '\n' + story(2, 'The second story is about roles.');
        const result = classify(buildBlocks(text, 'spec'), readAll(text, 'spec', ['spec:us1']), known(text));
        expect(states(result)).toEqual({ 'spec:us1': 'seen', 'spec:us2': 'unread' });
    });

    it('keeps parts that only moved as seen', () => {
        const old = '## Section\n\n' + paragraphs(30);
        const third = Array(38).fill('word').join(' ');
        const next = old.replace(`Paragraph 3 ${third}`, `Paragraph 3 ${third}\n\n` + paragraphs(3, 40, 'New'));
        const blocks = buildBlocks(next, 'plan');
        const result = classify(blocks, readAll(old, 'plan'), known(old, 'plan'));
        expect(blocks.map((b) => b.id)).not.toEqual(buildBlocks(old, 'plan').map((b) => b.id));
        expect(blocks.map((b) => result[b.id].state)).toEqual(['changed', ...Array(blocks.length - 1).fill('seen')]);
    });
});

describe('diffHtml', () => {
    it('shows a changed word', () => {
        expect(diffHtml('The role is required on the form.', 'The role is optional on the form.')).toContain('<del>required</del><ins>optional</ins>');
    });

    it('treats a word with an apostrophe as one token', () => {
        expect(diffHtml("The inviter's role is fixed.", "The invitee's role is fixed.")).toContain("<del>inviter's</del><ins>invitee's</ins>");
    });

    it('treats a requirement id as one token', () => {
        expect(diffHtml('see FR-047.', 'see FR-048.')).toContain('<del>FR-047</del><ins>FR-048</ins>');
    });

    it('escapes markup', () => {
        const html = diffHtml('a <b>', 'c <b>');
        expect(html).toContain('&lt;b&gt;');
        expect(html).not.toContain('<b>');
    });

    it('collapses unchanged paragraphs', () => {
        const old = paragraphs(4);
        const html = diffHtml(old, old.replace('Paragraph 4 word', 'Paragraph 4 other'));
        expect(html).toContain('unchanged: 3');
        expect(html.match(/class="chg"/g)).toHaveLength(1);
    });
});
