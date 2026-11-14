// Deterministic findings of a document: the kit computes them, so the agent spends no tokens on them. They take
// the same decisions (fix / not a problem / later) as review findings; their IDs start with `lint:`.

const OPEN_Q_RE = /\[NEEDS CLARIFICATION:\s*([^\]]*)\]/g;
const PLACEHOLDER_RE = /(?<![\p{L}])(TODO|TBD|FIXME|XXX)(?![\p{L}])/gu;
const REF_RE = /(?<![\p{L}\p{N}_-])((?:FR|NFR|SC)-\d{3}[a-z]?)(?![\p{L}\p{N}_])/gu;
const REQ_LINE_RE = /^\s*[-*+]\s+\*\*((?:FR|NFR|SC)-\d{3}[a-z]?)\*\*/;

// Words that make a requirement impossible to check as written: qualities without a measure, open-ended lists,
// escape hatches and unbounded quantities.
const VAGUE = [
    'fast', 'quick', 'quickly', 'easy', 'easily', 'simple', 'user-friendly', 'intuitive', 'robust', 'flexible',
    'scalable', 'efficient', 'efficiently', 'seamless', 'seamlessly', 'appropriate', 'appropriately', 'adequate',
    'reasonable', 'reasonably', 'sufficient', 'timely', 'minimal', 'optimal', 'approximately',
    'etc', 'and so on', 'and/or', 'support for',
    'as needed', 'as necessary', 'as appropriate', 'if needed', 'if possible', 'when possible', 'where possible',
    'where applicable',
    'several', 'some', 'many', 'various', 'a few',
];
// Longer phrases first, so `user-friendly` wins over a shorter word at the same position; a phrase may be wrapped
// across lines, so any whitespace separates its words.
const VAGUE_SOURCE = [...VAGUE].sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '\\s+')).join('|');
const VAGUE_RE = new RegExp(`(?<![\\p{L}])(${VAGUE_SOURCE})(?![\\p{L}])`, 'giu');

const finding = (rule, anchor, fields) => ({ id: `lint:${rule}:${anchor}`, source: 'lint', ...fields });

// The markdown line where the nth match of re sits in the block (tells the agent where to look), or null.
function lineOfMatch(block, re, nth = 1) {
    let seen = 0;
    for (const unit of block.units) {
        const lines = unit.text.split('\n');
        for (let k = 0; k < lines.length; k++) {
            seen += [...lines[k].matchAll(new RegExp(re.source, 'gu'))].length;
            if (seen >= nth) return unit.start + k;
        }
    }
    return null;
}

export function lintDoc({ blocks, allRefs }) {
    const out = [];
    const defined = new Map();
    for (const block of blocks) {
        let q = 0;
        for (const m of block.text.matchAll(OPEN_Q_RE)) {
            q++;
            out.push(finding('open-question', `${block.id}:${q}`, { flag: 'unanswered', sev: 'high', block: block.id, line: lineOfMatch(block, OPEN_Q_RE, q), text: `Open question: ${m[1].trim()}` }));
        }
        const placeholders = [...new Set([...block.text.matchAll(PLACEHOLDER_RE)].map((m) => m[1]))];
        if (placeholders.length) {
            out.push(finding('placeholder', block.id, { flag: 'missing-criteria', sev: 'med', block: block.id, line: lineOfMatch(block, PLACEHOLDER_RE), text: `Placeholder in the text: ${placeholders.join(', ')}` }));
        }
        for (const unit of block.units) {
            if (unit.kind !== 'item') continue;
            const req = REQ_LINE_RE.exec(unit.text);
            if (!req) continue;
            if (defined.has(req[1]) && defined.get(req[1]) !== unit.start) {
                out.push(finding('duplicate-id', req[1], { flag: 'mismatch', sev: 'high', block: block.id, line: unit.start, text: `${req[1]} is defined twice` }));
            }
            defined.set(req[1], defined.get(req[1]) ?? unit.start);
            const vague = [...new Set([...unit.text.matchAll(VAGUE_RE)].map((m) => m[1].toLowerCase().replace(/\s+/g, ' ')))];
            if (vague.length) {
                out.push(finding('vague', req[1], { flag: 'ambiguous', sev: 'low', block: block.id, line: unit.start, text: `Vague wording in ${req[1]}: ${vague.join(', ')} — how is it measured?` }));
            }
        }
    }
    const seen = new Set();
    for (const block of blocks) {
        for (const m of block.text.matchAll(REF_RE)) {
            const id = m[1];
            if (allRefs[id] || seen.has(id)) continue;
            seen.add(id);
            out.push(finding('undefined-ref', id, { flag: 'mismatch', sev: 'med', block: block.id, line: lineOfMatch(block, new RegExp(`(?<![\\p{L}\\p{N}_-])${id}(?![\\p{L}\\p{N}_])`)), text: `Reference to ${id}, which no document of the feature defines` }));
        }
    }
    return out;
}
