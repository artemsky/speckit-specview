// Note anchors. A note keeps its quote with context ({exact, prefix, suffix}), like a W3C TextQuoteSelector.
// After the document is edited the quote is looked up in its own block first, then in the whole document;
// rewrapped lines, extra spaces and apostrophe variants do not matter. The same search finds rendered text in
// the markdown source through `**`, `*`, backticks and link syntax, which gives the agent the exact lines to edit.

const CONTEXT = 32;
const APOSTROPHES = /[\u2019\u02bc\u2018]/g;

export function makeAnchor(text, start, end) {
    return {
        exact: text.slice(start, end),
        prefix: text.slice(Math.max(0, start - CONTEXT), start),
        suffix: text.slice(end, end + CONTEXT),
    };
}

const normalizeContext = (text) => text.replace(APOSTROPHES, "'").replace(/\s+/g, ' ');
const normalizeQuote = (text) => normalizeContext(text).trim();

// The normalized text and, for each of its characters, the index in the original text.
function normalizeWithMap(text, markdown) {
    let norm = '';
    const map = [];
    let space = false;
    for (let i = 0; i < text.length; i++) {
        let ch = text[i];
        if (markdown) {
            if (ch === '*' || ch === '`' || ch === '[') continue;
            if (ch === ']' && text[i + 1] === '(') {
                const close = text.indexOf(')', i + 2);
                if (close > 0) {
                    i = close;
                    continue;
                }
            }
        }
        if (/\s/.test(ch)) {
            if (!space && norm.length) {
                norm += ' ';
                map.push(i);
            }
            space = true;
            continue;
        }
        space = false;
        if (APOSTROPHES.test(ch)) ch = "'";
        APOSTROPHES.lastIndex = 0;
        norm += ch;
        map.push(i);
    }
    return { norm, map };
}

// How many characters match: the tail of the prefix before the position and the head of the suffix after it.
function contextScore(norm, at, length, anchor) {
    let score = 0;
    const prefix = normalizeContext(anchor.prefix || '');
    for (let k = 1; k <= prefix.length && at - k >= 0; k++) {
        if (prefix[prefix.length - k] !== norm[at - k]) break;
        score++;
    }
    const suffix = normalizeContext(anchor.suffix || '');
    for (let k = 0; k < suffix.length && at + length + k < norm.length; k++) {
        if (suffix[k] !== norm[at + length + k]) break;
        score++;
    }
    return score;
}

// {start, end} in the coordinates of the original text, or null.
export function findQuote(anchor, text, { markdown = false } = {}) {
    const quote = normalizeQuote(anchor.exact || '');
    if (!quote) return null;
    const { norm, map } = normalizeWithMap(text, markdown);
    let best = null;
    let bestScore = -1;
    for (let at = norm.indexOf(quote); at >= 0; at = norm.indexOf(quote, at + 1)) {
        const score = contextScore(norm, at, quote.length, anchor);
        if (score > bestScore) {
            best = at;
            bestScore = score;
        }
    }
    if (best === null) return null;
    return { start: map[best], end: map[best + quote.length - 1] + 1 };
}

// Where the note is now: {block, start, end, how: block | doc}, or null (an orphan).
export function reanchor(anchor, blockId, blocks, options = {}) {
    const own = blocks.find((b) => b.id === blockId);
    const inOwn = own && findQuote(anchor, own.text, options);
    if (inOwn) return { block: own.id, ...inOwn, how: 'block' };
    for (const block of blocks) {
        if (block === own) continue;
        const at = findQuote(anchor, block.text, options);
        if (at) return { block: block.id, ...at, how: 'doc' };
    }
    return null;
}
