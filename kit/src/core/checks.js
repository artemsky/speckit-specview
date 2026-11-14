// Checklist items `- [ ] …` in checklists/*.md: the key, the state of the checkbox in the markdown and the line.
// The viewer never writes markdown: the wanted state of a tick goes into a batch and the agent changes the file —
// `batch` gives it the line and the current state of the item.
import { parseUnits } from './blocks.js';
import { digest, norm } from './hash.js';

export const CHECK_RE = /^\s*[-*+]\s+\[([ xX])\]\s+/;
const ID_RE = /^(CHK\d+)(?![\p{L}\p{N}_])\s*/u;

export const isChecklistDoc = (doc) => doc.startsWith('checklists/');

// A tick in a batch and in pendingFor is `<doc>#<key>`: neither a checklist path nor an item key contains `#`.
export const checkRef = (doc, item) => `${doc}#${item}`;
export function parseCheckRef(ref) {
    const at = ref.lastIndexOf('#');
    return { doc: ref.slice(0, at), item: ref.slice(at + 1) };
}

// {checked, id, first, text}: first is the first line without the marker and the ID (the key of an item without
// an ID is taken from it), text is the whole item.
function partsOf(text) {
    const mark = CHECK_RE.exec(text);
    if (!mark) return null;
    let rest = text.slice(mark[0].length);
    const id = ID_RE.exec(rest);
    if (id) rest = rest.slice(id[0].length);
    return { checked: mark[1] !== ' ', id: id ? id[1] : null, first: rest.split('\n')[0].trim(), text: rest.replace(/\s+/g, ' ').trim() };
}

// CHK###, or for an item without an ID (requirements.md written by /speckit.specify) a hash of its first line:
// ticking the item does not change it.
export function checkKey(text) {
    const parts = partsOf(text);
    if (!parts) return null;
    return parts.id || `t:${digest(norm(parts.first)).slice(0, 10)}`;
}

export function checklistItems(md) {
    return parseUnits(md)
        .filter((u) => u.kind === 'item' && CHECK_RE.test(u.text))
        .map((u) => {
            const parts = partsOf(u.text);
            return { key: checkKey(u.text), id: parts.id, checked: parts.checked, line: u.start, text: parts.text };
        });
}

// Ticks the markdown already agrees with (the agent applied them or someone edited the file by hand): the viewer
// drops them. checks is state.checks, docs is [{doc, text}]. An item missing from the markdown stays: the agent
// will report on it.
export function settledChecks(checks, docs) {
    const settled = [];
    for (const [doc, marks] of Object.entries(checks || {})) {
        const source = docs.find((d) => d.doc === doc);
        if (!source) continue;
        const md = new Map(checklistItems(source.text).map((i) => [i.key, i.checked]));
        for (const [item, mark] of Object.entries(marks)) if (md.get(item) === mark.checked) settled.push({ doc, item });
    }
    return settled;
}
