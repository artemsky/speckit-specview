// Review findings. The agent writes only a short JSON per document; the IDs are computed by ingest, not by the
// agent — `<flag>:<what it points at>` — so a "not a problem" decision survives repeated reviews without any
// re-matching.
import { findQuote } from './anchors.js';
import { digest, norm } from './hash.js';

// Flags: the first eight come from the TLDR rubric (qurore/speckit-tldr, MIT), the rest are for plan and tasks.
export const FLAGS = {
    ambiguous: 'Ambiguous',
    untestable: 'Untestable',
    'missing-criteria': 'Missing criteria',
    unanswered: 'Unanswered',
    mismatch: 'Mismatch',
    uncovered: 'Not covered',
    constitution: 'Constitution',
    'dependency-gap': 'Dependency gap',
    'implementation-leak': 'Implementation leak',
    untraced: 'Untraced',
    risk: 'Risk',
};

export const SEVERITIES = ['high', 'med', 'low'];

export function findingId({ flag, at }) {
    if (typeof at === 'string') return `${flag}:${at}`;
    return `${flag}:${at.block}:${digest(norm(at.quote || '')).slice(0, 6)}`;
}

const isBlank = (value) => typeof value !== 'string' || !value.trim();

// The problems of a review JSON; empty means it is fine.
export function validateReview(review) {
    const errors = [];
    if (isBlank(review?.doc)) errors.push('doc: a document name is required (spec.md, plan.md, tasks.md)');
    if (review?.tldr !== undefined && typeof review.tldr !== 'string') errors.push('tldr: must be a string');
    if (review?.gists !== undefined && (typeof review.gists !== 'object' || Array.isArray(review.gists))) errors.push('gists: must be an object {blockId: sentence}');
    if (!Array.isArray(review?.findings)) {
        errors.push('findings: must be an array');
        return errors;
    }
    review.findings.forEach((f, k) => {
        const at = `findings[${k}]`;
        if (!Object.hasOwn(FLAGS, f.flag))errors.push(`${at}.flag: "${f.flag}" is not a flag; use one of ${Object.keys(FLAGS).join(', ')}`);
        if (!SEVERITIES.includes(f.sev)) errors.push(`${at}.sev: "${f.sev}" is not a severity; use one of ${SEVERITIES.join(', ')}`);
        const anchorOk = (typeof f.at === 'string' && f.at.trim()) || (f.at && !isBlank(f.at.block) && !isBlank(f.at.quote));
        if (!anchorOk) errors.push(`${at}.at: an ID (FR-031, US3, spec:us3) or {block, quote} is required`);
        if (isBlank(f.text)) errors.push(`${at}.text: say what is wrong`);
    });
    return errors;
}

// A document's review after ingest: IDs, the document hash, the time; duplicate IDs are dropped, firstSeen is kept.
export function ingestDoc(previous, review, { docHash, now }) {
    const firstSeen = Object.fromEntries((previous?.findings || []).map((f) => [f.id, f.firstSeen]));
    const findings = [];
    const seen = new Set();
    for (const f of review.findings) {
        const id = findingId(f);
        if (seen.has(id)) continue;
        seen.add(id);
        const item = { id, flag: f.flag, sev: f.sev, at: f.at, text: f.text.trim() };
        if (!isBlank(f.ask)) item.ask = f.ask.trim();
        item.firstSeen = firstSeen[id] || now;
        findings.push(item);
    }
    return { docHash, at: now, tldr: review.tldr || '', gists: review.gists || {}, findings };
}

// The ID of the block a finding belongs to, or null.
export function locateFinding(at, blocks, refs) {
    if (typeof at === 'string') {
        if (blocks.some((b) => b.id === at)) return at;
        return refs[at]?.block ?? null;
    }
    const own = blocks.find((b) => b.id === at.block);
    if (own && (!at.quote || findQuote({ exact: at.quote }, own.text, { markdown: true }))) return own.id;
    const found = blocks.find((b) => findQuote({ exact: at.quote }, b.text, { markdown: true }));
    return found ? found.id : (own ? own.id : null);
}
