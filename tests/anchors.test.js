// Note anchors: a quote with context, the search after the document changed, the search in markdown source through markup.
import { describe, expect, it } from 'vitest';
import { findQuote, makeAnchor, reanchor } from '../kit/src/core/anchors.js';

const TEXT = "The inviter's role is required. The admin sees the invite. The owner sees the invite in the list.";

describe('makeAnchor', () => {
    it('keeps the quote with up to 32 characters around it', () => {
        const start = TEXT.indexOf('The owner');
        const anchor = makeAnchor(TEXT, start, start + 'The owner sees the invite'.length);
        expect(anchor.exact).toBe('The owner sees the invite');
        expect(anchor.prefix).toBe(TEXT.slice(Math.max(0, start - 32), start));
        expect(anchor.prefix).toHaveLength(32);
        expect(anchor.suffix).toBe(' in the list.');
    });
});

describe('findQuote', () => {
    it('finds a single occurrence', () => {
        const at = findQuote({ exact: 'The admin sees' }, TEXT);
        expect(TEXT.slice(at.start, at.end)).toBe('The admin sees');
    });

    it('picks the occurrence whose context matches', () => {
        const second = TEXT.lastIndexOf('sees the invite');
        const anchor = makeAnchor(TEXT, second, second + 'sees the invite'.length);
        const at = findQuote(anchor, TEXT);
        expect(at.start).toBe(second);
    });

    it('survives rewrapping and extra spaces', () => {
        const wrapped = "The inviter's role is required.\nThe admin   sees\nthe invite.";
        const at = findQuote({ exact: 'The admin sees the invite' }, wrapped);
        expect(wrapped.slice(at.start, at.end)).toBe('The admin   sees\nthe invite');
    });

    it('takes typographic and plain apostrophes for the same character', () => {
        const curly = TEXT.replace("inviter's", 'inviter’s');
        const at = findQuote({ exact: "inviter's role" }, curly);
        expect(curly.slice(at.start, at.end)).toBe('inviter’s role');
        expect(findQuote({ exact: 'inviter’s role' }, TEXT)).toEqual(at);
    });

    it('finds rendered text inside markdown source through the markup', () => {
        const md = '- **FR-001**: System MUST show the `email` of the invited person.';
        const at = findQuote({ exact: 'FR-001: System MUST show the email' }, md, { markdown: true });
        expect(md.slice(at.start, at.end)).toBe('FR-001**: System MUST show the `email');
    });

    it('looks through link syntax in markdown source', () => {
        const md = 'See the [invite contract](contracts/invites-api.md) for the endpoints.';
        const at = findQuote({ exact: 'invite contract for the endpoints' }, md, { markdown: true });
        expect(md.slice(at.start, at.end)).toBe('invite contract](contracts/invites-api.md) for the endpoints');
    });

    it('returns null when the quote is gone', () => {
        expect(findQuote({ exact: 'The member sees' }, TEXT)).toBeNull();
        expect(findQuote({ exact: '   ' }, TEXT)).toBeNull();
    });
});

describe('reanchor', () => {
    const blocks = [
        { id: 'spec:a', text: 'First block. The role is required.' },
        { id: 'spec:b', text: 'Second block. The role is required here too.' },
    ];

    it('prefers the block the note was made in', () => {
        const at = reanchor({ exact: 'The role is required' }, 'spec:b', blocks);
        expect([at.block, at.how]).toEqual(['spec:b', 'block']);
    });

    it('falls back to the whole document when the block is gone', () => {
        const at = reanchor({ exact: 'here too' }, 'spec:zzz', blocks);
        expect([at.block, at.how]).toEqual(['spec:b', 'doc']);
    });

    it('is null when the quote is nowhere', () => {
        expect(reanchor({ exact: 'vanished' }, 'spec:a', blocks)).toBeNull();
    });
});
