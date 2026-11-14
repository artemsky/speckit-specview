// Offsets in the root's textContent ↔ DOM Range. The root is the body of a block or of an insert
// (data-anchor-root): note anchors are counted from its text, so the markup inside (bold, links, chips) does not
// affect them.

function textNodes(root) {
    const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    return nodes;
}

// The offset of the position (node, offset) in the root's text.
export function offsetIn(root, node, offset) {
    if (node.nodeType !== 3) {
        // A position between the children of an element: count the text of all children before it.
        let total = 0;
        const before = [...node.childNodes].slice(0, offset);
        for (const child of before) total += child.textContent.length;
        return node === root ? total : offsetIn(root, node.parentNode, [...node.parentNode.childNodes].indexOf(node)) + total;
    }
    let total = 0;
    for (const text of textNodes(root)) {
        if (text === node) return total + offset;
        total += text.data.length;
    }
    return total;
}

export function rangeOffsets(root, range) {
    return { start: offsetIn(root, range.startContainer, range.startOffset), end: offsetIn(root, range.endContainer, range.endOffset) };
}

// The DOM position for an offset: [text node, offset in it].
function positionAt(nodes, offset, preferNext) {
    let total = 0;
    for (let k = 0; k < nodes.length; k++) {
        const length = nodes[k].data.length;
        if (offset < total + length || (offset === total + length && (!preferNext || k === nodes.length - 1))) return [nodes[k], offset - total];
        total += length;
    }
    const last = nodes.at(-1);
    return last ? [last, last.data.length] : null;
}

export function rangeFromOffsets(root, start, end) {
    const nodes = textNodes(root);
    const range = root.ownerDocument.createRange();
    const from = positionAt(nodes, start, true);
    const to = positionAt(nodes, Math.max(start, end), false);
    if (!from || !to) {
        range.selectNodeContents(root);
        range.collapse(true);
        return range;
    }
    range.setStart(...from);
    range.setEnd(...to);
    return range;
}

const MARGIN = 12;

// The container's new scrollTop that puts the fragment at the reading position (a third of the height) or, in
// nearest mode, only nudges it into view when it is off screen. box is the container's {top, height, scrollTop},
// rect is the fragment's.
export function scrollTarget(box, rect, mode = 'reading') {
    const top = rect.top - box.top;
    const bottom = top + rect.height;
    let next = box.scrollTop;
    if (mode === 'nearest') {
        if (top < MARGIN) next += top - MARGIN;
        else if (bottom > box.height - MARGIN) next += bottom - box.height + MARGIN;
    } else next += top - box.height / 3;
    return Math.max(0, Math.round(next));
}

