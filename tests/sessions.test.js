// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pickSessions } from '../kit/src/core/sessions.js';

const BASE = '/repo';
const s = (id, cwd = BASE) => ({ id, cwd, title: 'repo' });

describe('pickSessions', () => {
    it('targets the session that opened the viewer, not the first one alive in the checkout', () => {
        const { target, others } = pickSessions([s('a'), s('b'), s('c')], { base: BASE, preferred: 'b' });
        expect(target?.id).toBe('b');
        expect(others.map((x) => x.id)).toEqual(['a', 'c']);
    });

    it('targets the opener even when it runs in a subfolder of the checkout', () => {
        const { target } = pickSessions([s('a'), s('b', `${BASE}/specs`)], { base: BASE, preferred: 'b' });
        expect(target?.id).toBe('b');
    });

    it('falls back to the first session of the checkout when the opener is gone', () => {
        const { target, others } = pickSessions([s('x', '/elsewhere'), s('a'), s('b')], { base: BASE, preferred: 'gone' });
        expect(target?.id).toBe('a');
        expect(others.map((x) => x.id)).toEqual(['b']);
    });

    it('falls back the same way without an opener in the URL', () => {
        expect(pickSessions([s('a'), s('b')], { base: BASE, preferred: null }).target?.id).toBe('a');
    });

    it('offers only sessions of this checkout as alternatives', () => {
        const { others } = pickSessions([s('a'), s('x', '/elsewhere'), s('y', `${BASE}-wt`), s('b')], { base: BASE, preferred: 'a' });
        expect(others.map((x) => x.id)).toEqual(['b']);
    });

    it('has no target when no session runs in the checkout', () => {
        expect(pickSessions([s('x', '/elsewhere')], { base: BASE, preferred: null })).toEqual({ target: null, others: [] });
        expect(pickSessions([s('a')], { base: '', preferred: 'a' })).toEqual({ target: null, others: [] });
    });

    it('does not target an opener from another checkout', () => {
        expect(pickSessions([s('x', '/elsewhere')], { base: BASE, preferred: 'x' }).target).toBeNull();
    });
});
