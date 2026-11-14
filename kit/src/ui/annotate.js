// Notes on top of the text: highlighting (CSS Custom Highlight API — the DOM is not changed), selection → anchor,
// click on a highlight → note. An anchor is a quote with its context in the root's text (the body of a block or
// of an insert).
import { findQuote, makeAnchor } from '../core/anchors.js';
import { OPEN_STATUSES } from '../core/state.js';
import { offsetIn, rangeFromOffsets, rangeOffsets } from './dom.js';

const KINDS = ['comment', 'question', 'replace', 'insert', 'delete'];
let placed = []; // [{id, root, start, end}]
let flashTimer = null;

const roots = (container) => [...container.querySelectorAll('[data-anchor-root]')];

// Highlights the notes of the current document; returns the IDs of orphans (the quote is found nowhere).
export function applyHighlights(container, notes, docs) {
    if (!('highlights' in CSS)) return [];
    const byKind = Object.fromEntries(KINDS.map((k) => [k, []]));
    const all = roots(container);
    const orphans = [];
    placed = [];
    for (const note of notes) {
        if (!OPEN_STATUSES.has(note.status) || !docs.includes(note.doc)) continue;
        const sameDoc = all.filter((r) => r.dataset.doc === note.doc);
        const own = sameDoc.find((r) => r.dataset.block === note.block);
        const candidates = own ? [own, ...sameDoc.filter((r) => r !== own)] : sameDoc;
        let hit = null;
        for (const root of candidates) {
            const at = findQuote(note.anchor || {}, root.textContent);
            if (at) {
                hit = { root, ...at };
                break;
            }
        }
        if (!hit) {
            orphans.push(note.id);
            continue;
        }
        byKind[note.kind]?.push(rangeFromOffsets(hit.root, hit.start, hit.end));
        placed.push({ id: note.id, root: hit.root, start: hit.start, end: hit.end });
    }
    for (const kind of KINDS) CSS.highlights.set(`sv-${kind}`, new Highlight(...byKind[kind]));
    return orphans;
}

// The Range of a note's highlighted quote, or null when the note is not placed.
export function noteRange(noteId) {
    const spot = placed.find((p) => p.id === noteId);
    return spot ? rangeFromOffsets(spot.root, spot.start, spot.end) : null;
}

export function flash(noteId) {
    const range = noteRange(noteId);
    if (!range || !('highlights' in CSS)) return null;
    CSS.highlights.set('sv-flash', new Highlight(range));
    clearTimeout(flashTimer); // otherwise the timer of the previous flash puts out the new one
    flashTimer = setTimeout(() => CSS.highlights.delete('sv-flash'), 1600);
    return range;
}

function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
        const pos = document.caretPositionFromPoint(x, y);
        return pos ? { node: pos.offsetNode, offset: pos.offset } : null;
    }
    const range = document.caretRangeFromPoint?.(x, y);
    return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

// The ID of the note under the pointer when a click or a hover lands on a highlight.
export function noteAt(event) {
    const caret = caretAt(event.clientX, event.clientY);
    if (!caret) return null;
    const root = (caret.node.nodeType === 3 ? caret.node.parentElement : caret.node)?.closest('[data-anchor-root]');
    if (!root) return null;
    const offset = offsetIn(root, caret.node, caret.offset);
    const hits = placed.filter((p) => p.root === root && p.start <= offset && offset < p.end);
    hits.sort((a, b) => (a.end - a.start) - (b.end - b.start));
    return hits[0]?.id ?? null;
}

// The current selection as the draft of a note: {doc, block, anchor, rect} or null.
export function currentSelection(container) {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return null;
    const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const root = startEl?.closest('[data-anchor-root]');
    if (!root) return null;
    const clipped = range.cloneRange();
    if (!root.contains(range.endContainer)) clipped.setEndAfter(root.lastChild);
    const { start, end } = rangeOffsets(root, clipped);
    const text = root.textContent;
    let s = start;
    let e = end;
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e - s < 1) return null;
    return { doc: root.dataset.doc, block: root.dataset.block, anchor: makeAnchor(text, s, e), rect: clipped.getBoundingClientRect() };
}
