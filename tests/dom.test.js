// @vitest-environment jsdom
// Offsets in the text of a block ↔ DOM Range: selection, highlighting and a click on a note all rest on them.
import { describe, expect, it } from 'vitest';
import { offsetIn, rangeFromOffsets, rangeOffsets, scrollTarget } from '../kit/src/ui/dom.js';

function root(html) {
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.append(el);
    return el;
}

describe('offsets', () => {
    it('counts characters through nested elements', () => {
        const el = root('<p>Zoë\'s <strong>invite can\'t</strong> expire, see <a>FR-001</a>.</p>');
        const strong = el.querySelector('strong').firstChild;
        expect(offsetIn(el, strong, 3)).toBe('Zoë\'s '.length + 3);
    });

    it('turns a range into offsets and back', () => {
        const el = root('<p>Zoë\'s <strong>invite can\'t</strong> expire, see <a>FR-001</a>.</p>');
        const text = el.textContent;
        const start = text.indexOf('invite');
        const end = text.indexOf('FR-001') + 'FR-001'.length;
        const range = rangeFromOffsets(el, start, end);
        expect(range.toString()).toBe('invite can\'t expire, see FR-001');
        expect(rangeOffsets(el, range)).toEqual({ start, end });
    });

    it('clamps offsets past the end', () => {
        const el = root('<p>abc</p>');
        expect(rangeFromOffsets(el, 1, 99).toString()).toBe('bc');
    });
});

describe('scrollTarget', () => {
    const box = { top: 100, height: 600, scrollTop: 1000 };

    it('puts the fragment a third down the container', () => {
        expect(scrollTarget(box, { top: 2100, height: 20 }, 'reading')).toBe(1000 + (2100 - 100) - 200);
    });

    it('leaves the scroll alone when nearest and already visible', () => {
        expect(scrollTarget(box, { top: 300, height: 40 }, 'nearest')).toBe(1000);
    });

    it('scrolls just enough when nearest and below the fold', () => {
        expect(scrollTarget(box, { top: 760, height: 60 }, 'nearest')).toBe(1000 + (760 + 60) - (100 + 600) + 12);
    });

    it('never goes above the top', () => {
        expect(scrollTarget({ top: 0, height: 600, scrollTop: 50 }, { top: -400, height: 20 }, 'reading')).toBe(0);
    });
});

