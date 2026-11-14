// What changed since the last read.
//
// For every document state.json keeps the blocks that were read — the hash, the hashes of the units and the text
// as it was shown — and the list of blocks that have been seen before (known). Each block of the current render
// is compared against that:
//   seen    — read, and every unit has been read before: collapsed;
//   changed — read (matched by ID, or by body when the heading or a part boundary moved), but has a new unit:
//             shown with a word diff against what was read;
//   unread  — existed before but was not marked as read;
//   new     — did not exist before.
import { content, parseUnits } from './blocks.js';
import { norm } from './hash.js';

const SIGNIFICANT_WORDS = 4; // a shorter unit (`**Acceptance Scenarios**:`) repeats across blocks and proves nothing
const WORD_RE = /[\p{L}\p{N}_]+/gu;
const TOKEN_RE = /\s+|[\p{L}\p{N}_'\u2019\u02bc]+(?:-[\p{L}\p{N}_'\u2019\u02bc]+)*|[^\p{L}\p{N}_\s]/gu;

// The record of a read block for state.json.
export function readEntry(block) {
    return { hash: block.hash, file: block.file, title: block.title, text: block.text, units: content(block.units).map((u) => u.hash) };
}

const significant = (units) => content(units).filter((u) => (u.text.match(WORD_RE) || []).length >= SIGNIFICANT_WORDS).map((u) => u.hash);

// The read block that holds at least half of this block's significant units; the largest overlap wins.
function bestMatch(block, read) {
    const mine = significant(block.units);
    if (!mine.length) return null;
    let best = null;
    let score = 0;
    for (const [id, entry] of Object.entries(read)) {
        if ((entry.file ?? block.file) !== block.file) continue;
        const theirs = new Set(entry.units || []);
        const overlap = new Set(mine.filter((h) => theirs.has(h))).size;
        if (overlap > score) {
            best = id;
            score = overlap;
        }
    }
    return score * 2 >= mine.length ? best : null;
}

export function classify(blocks, read = {}, known = []) {
    const result = {};
    const readUnits = new Set(Object.values(read).flatMap((entry) => entry.units || []));
    const knownIds = new Set(known);
    const hasHistory = Object.keys(read).length > 0 || knownIds.size > 0;
    for (const block of blocks) {
        const prev = !hasHistory ? null : (block.id in read ? block.id : bestMatch(block, read));
        if (prev === null) {
            result[block.id] = { state: !hasHistory || knownIds.has(block.id) ? 'unread' : 'new', diffFrom: null, prevText: null };
        } else if (content(block.units).every((u) => readUnits.has(u.hash))) {
            result[block.id] = { state: 'seen', diffFrom: null, prevText: null };
        } else {
            result[block.id] = { state: 'changed', diffFrom: prev, prevText: read[prev].text ?? null };
        }
    }
    return result;
}

// ------------------------------------------------------------------------------------------------ diff

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const display = (text) => norm(text.replace(/\*\*/g, '').replace(/`/g, ''));

// Opcodes of the longest common subsequence: [op, i1, i2, j1, j2], op ∈ equal | change.
export function opcodes(a, b, eq = (x, y) => x === y) {
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const ops = [];
    const push = (op, i1, i2, j1, j2) => {
        const last = ops.at(-1);
        if (last && last[0] === op) {
            last[2] = i2;
            last[4] = j2;
        } else {
            ops.push([op, i1, i2, j1, j2]);
        }
    };
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
        if (i < n && j < m && eq(a[i], b[j])) {
            push('equal', i, i + 1, j, j + 1);
            i++;
            j++;
        } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
            push('change', i, i, j, j + 1);
            j++;
        } else {
            push('change', i, i + 1, j, j);
            i++;
        }
    }
    return ops;
}

function wordDiff(oldText, newText) {
    const a = display(oldText).match(TOKEN_RE) || [];
    const b = display(newText).match(TOKEN_RE) || [];
    return opcodes(a, b).map(([op, i1, i2, j1, j2]) => {
        const gone = escapeHtml(a.slice(i1, i2).join(''));
        if (op === 'equal') return gone;
        const came = escapeHtml(b.slice(j1, j2).join(''));
        return (gone ? `<del>${gone}</del>` : '') + (came ? `<ins>${came}</ins>` : '');
    }).join('');
}

// Unit by unit: unchanged runs collapse into one line, changed units get a word diff.
export function diffHtml(oldText, newText) {
    const old = content(parseUnits(oldText || ''));
    const next = content(parseUnits(newText || ''));
    return opcodes(old.map((u) => u.hash), next.map((u) => u.hash)).map(([op, i1, i2, j1, j2]) => {
        if (op === 'equal') return `<div class="same">… unchanged: ${i2 - i1}</div>`;
        const gone = old.slice(i1, i2).map((u) => u.text).join('\n\n');
        const came = next.slice(j1, j2).map((u) => u.text).join('\n\n');
        return `<div class="chg">${wordDiff(gone, came)}</div>`;
    }).join('');
}
