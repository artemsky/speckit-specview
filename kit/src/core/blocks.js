// A Spec Kit markdown document → blocks. Runs both in the browser and in Node.
//
// Two levels. A UNIT is the smallest piece of markdown the kit never cuts: a heading, a paragraph, a list item
// with its continuation lines and nested items, a table, a code fence, a quote. A BLOCK is a heading with its
// units up to the next heading; an oversized block is split at unit boundaries. Every line of the file belongs to
// exactly one block, so a finding or a note that points at a line has exactly one place.
//
// Block IDs come from the structure (the story number, the session date, the heading text), not from the
// position, so a block keeps its ID when something above it changes. The hash is taken from the normalized
// text: a rewrapped paragraph is the same paragraph.
import { digest, norm } from './hash.js';

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM_RE = /^(\s{0,3})([-*+]|(\d+)[.)])\s+/;
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const PSEUDO_RE = /^\*\*([^*]+?)\*\*:?\s*$/;
const TABLE_RE = /^\s{0,3}\|/;
const QUOTE_RE = /^\s{0,3}>/;
const WORD_RE = /[\p{L}\p{N}_]+/gu;

const isBlank = (line) => !line.trim();
const indentOf = (line) => line.length - line.replace(/^ +/, '').length;
const splitLines = (text) => text.replace(/\r\n?/g, '\n').split('\n');

function startsBlock(line) {
    return HEADING_RE.test(line) || FENCE_RE.test(line) || HR_RE.test(line) || TABLE_RE.test(line)
        || QUOTE_RE.test(line) || ITEM_RE.test(line) || line.trimStart().startsWith('<!--');
}

// Lines i..j (0-based, inclusive) as a unit with 1-based line numbers.
function unit(kind, lines, i, j, extra = {}) {
    const text = lines.slice(i, j + 1).join('\n');
    return { kind, start: i + 1, end: j + 1, text, hash: digest(norm(text)), ...extra };
}

// The last line of the item that starts at line i: continuation lines, nested items and indented paragraphs
// after a blank line belong to it; a sibling item, a heading or unindented text after a blank line does not.
function itemEnd(lines, i) {
    const n = lines.length;
    let j = i;
    let k = i + 1;
    while (k < n) {
        const line = lines[k];
        if (isBlank(line)) {
            let next = k + 1;
            while (next < n && isBlank(lines[next])) next++;
            if (next < n && indentOf(lines[next]) >= 2) {
                k = next;
                continue;
            }
            break;
        }
        if (indentOf(line) < 2 && (ITEM_RE.test(line) || HEADING_RE.test(line) || FENCE_RE.test(line)
            || HR_RE.test(line) || TABLE_RE.test(line))) {
            break;
        }
        j = k;
        k++;
    }
    return j;
}

export function parseUnits(text) {
    const lines = splitLines(text);
    const units = [];
    const n = lines.length;
    let i = 0;
    while (i < n) {
        const line = lines[i];
        if (isBlank(line)) {
            i++;
            continue;
        }
        const fence = FENCE_RE.exec(line);
        if (fence) {
            const mark = fence[1][0].repeat(fence[1].length);
            let j = i + 1;
            while (j < n && !lines[j].trim().startsWith(mark)) j++;
            j = Math.min(j, n - 1);
            units.push(unit('code', lines, i, j));
            i = j + 1;
            continue;
        }
        if (line.trimStart().startsWith('<!--')) {
            let j = i;
            while (j < n - 1 && !lines[j].includes('-->')) j++;
            units.push(unit('comment', lines, i, j));
            i = j + 1;
            continue;
        }
        const heading = HEADING_RE.exec(line);
        if (heading) {
            units.push(unit('heading', lines, i, i, { level: heading[1].length, title: heading[2] }));
            i++;
            continue;
        }
        if (HR_RE.test(line)) {
            units.push(unit('hr', lines, i, i));
            i++;
            continue;
        }
        const grouped = [['table', TABLE_RE], ['quote', QUOTE_RE]].find(([, re]) => re.test(line));
        if (grouped) {
            const [kind, re] = grouped;
            let j = i;
            while (j + 1 < n && re.test(lines[j + 1])) j++;
            units.push(unit(kind, lines, i, j));
            i = j + 1;
            continue;
        }
        const item = ITEM_RE.exec(line);
        if (item) {
            const j = itemEnd(lines, i);
            const extra = { marker: item[2] };
            if (item[3]) extra.n = Number(item[3]);
            units.push(unit('item', lines, i, j, extra));
            i = j + 1;
            continue;
        }
        let j = i;
        while (j + 1 < n && !isBlank(lines[j + 1]) && !startsBlock(lines[j + 1])) j++;
        const pseudo = i === j ? PSEUDO_RE.exec(line) : null;
        units.push(pseudo ? unit('pseudo', lines, i, j, { title: pseudo[1].trim() }) : unit('para', lines, i, j));
        i = j + 1;
    }
    return units;
}

// ------------------------------------------------------------------------------------------------ blocks

const US_RE = /^User Story\s+(\d+)\s*[-—–:.]?\s*(.*)$/i;
const SESSION_RE = /^Session\s+(\d{4}-\d{2}-\d{2})/i;
const PRIO_RE = /\(Priority:\s*(P\d)\)/i;
const NOISE_RE = /\*\([^)]*\)\*|\(Priority:\s*P\d\)/gi;
const SKIP_KINDS = new Set(['hr', 'comment']);

// The heading without the template's `*(mandatory)*` notes and the priority tag.
export function cleanTitle(title) {
    return title.replace(NOISE_RE, '').replace(/\s+/g, ' ').trim();
}

export function slug(text) {
    return text.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/^-+|-+$/g, '');
}

function headingId(title, level, file) {
    if (level === 1) return 'intro';
    const us = file === 'spec' ? US_RE.exec(title) : null;
    if (us) return `us${us[1]}`;
    const session = SESSION_RE.exec(title);
    if (session) return `session-${session[1]}`;
    return slug(cleanTitle(title)) || 'section';
}

function displayTitle(title, file) {
    const us = file === 'spec' ? US_RE.exec(title) : null;
    return us ? `US${us[1]} · ${cleanTitle(us[2])}` : cleanTitle(title);
}

// Every heading with its units up to the next one; text before the first heading is a section of its own.
function sections(units) {
    const result = [];
    let stack = [];
    let current = null;
    for (const u of units) {
        if (u.kind === 'heading') {
            if (current) result.push(current);
            stack = stack.filter(([lvl]) => lvl < u.level);
            const crumbs = stack.filter(([lvl]) => lvl > 1).map(([, t]) => t);
            stack.push([u.level, cleanTitle(u.title)]);
            current = { heading: u, units: [u], crumbs };
        } else {
            if (!current) current = { heading: null, units: [], crumbs: [] };
            current.units.push(u);
        }
    }
    if (current) result.push(current);
    return result;
}

export const content = (units) => units.filter((u) => !SKIP_KINDS.has(u.kind));
const countWords = (text) => (text.match(WORD_RE) || []).length;
const unitWords = (u) => (SKIP_KINDS.has(u.kind) || u.kind === 'heading' ? 0 : countWords(u.text));
const sumWords = (units) => units.reduce((acc, u) => acc + unitWords(u), 0);

function makeBlock(file, id, title, crumbs, level, prio, units, lines) {
    const body = content(units);
    const start = units[0].start;
    const end = body.length ? body.at(-1).end : units.at(-1).end;
    return {
        id, file, title, crumbs, level, prio,
        part: [1, 1],
        start, end, textEnd: end,
        units,
        text: lines.slice(start - 1, end).join('\n'),
        words: sumWords(units),
        hash: digest(body.map((u) => u.hash).join('|')),
    };
}

function sectionBlock(file, section, units, lines) {
    const { heading } = section;
    if (!heading) return makeBlock(file, `${file}:intro`, 'Introduction', [], 1, null, units, lines);
    const prio = PRIO_RE.exec(heading.title);
    return makeBlock(file, `${file}:${headingId(heading.title, heading.level, file)}`, displayTitle(heading.title, file),
        section.crumbs, heading.level, prio ? prio[1].toUpperCase() : null, units, lines);
}

// ------------------------------------------------------------------------------------------------ splitting

const SPLIT_AT = { spec: 500, plan: 300 };
export const SPLIT_CAP = 250;
const FR_LEAD_RE = /^\s*[-*+]\s+\*\*((?:FR|NFR|SC)-\d{3}[a-z]?)\*\*/;
const BOLD_ID_RE = /^\*\*(\p{Lu}{1,3}-\d+)[.:]/u;
const STORY_RE = /^[a-z]+:us\d+$/;
const TASK_LEAD_RE = /^\s*[-*+]\s+\[[ xX]\]\s+(T\d{3}[a-z]?)(?![\p{L}\p{N}])/u;
// Checklist items (`- [ ] CHK007 …`) and the decisions and risks a plan numbers itself (`- **D-02 — …**`, `- **R-01**: …`).
const CHECK_LEAD_RE = /^\s*[-*+]\s+\[[ xX]\]\s+(CHK\d{3})(?![\p{L}\p{N}])/u;
const DECISION_LEAD_RE = /^\s*[-*+]\s+\*\*([DR]-\d{2,3})(?![\p{L}\p{N}])/u;
const splitLimit = (file) => SPLIT_AT[file] ?? SPLIT_AT.spec;

// What a part after the first one is named after: its first requirement, risk or scenario, else its first words.
function anchor(units, story) {
    const first = units.find((u) => !SKIP_KINDS.has(u.kind) && u.kind !== 'heading') || units[0];
    for (const re of [FR_LEAD_RE, BOLD_ID_RE]) {
        const found = re.exec(first.text);
        if (found) return slug(found[1]);
    }
    if (first.kind === 'item' && first.n) return `${story ? 'as' : 'item'}-${first.n}`;
    return slug((first.text.match(WORD_RE) || []).slice(0, 3).join(' ')) || 'part';
}

// Units into parts of roughly equal size; a unit is never cut, and a tiny last part joins the previous one.
function evenChunks(units, total) {
    const count = Math.ceil(total / SPLIT_CAP);
    const target = total / count;
    const chunks = [[]];
    let words = 0;
    for (const u of units) {
        if (words >= target && unitWords(u)) {
            chunks.push([]);
            words = 0;
        }
        chunks.at(-1).push(u);
        words += unitWords(u);
    }
    if (chunks.length > 1 && sumWords(chunks.at(-1)) < target / 3) {
        const tail = chunks.pop();
        chunks.at(-1).push(...tail);
    }
    return chunks;
}

function splitEven(block, lines) {
    const chunks = evenChunks(block.units, block.words);
    if (chunks.length === 1) return [block];
    const story = STORY_RE.test(block.id);
    return chunks.map((chunk, k) => {
        const id = k === 0 ? block.id : `${block.id}~${anchor(chunk, story)}`;
        const part = makeBlock(block.file, id, block.title, block.crumbs, block.level, block.prio, chunk, lines);
        part.part = [k + 1, chunks.length];
        return part;
    });
}

// A (title, units) pair per bold-only line; what precedes the first one joins it unless it has enough text of its own.
function boldGroups(units) {
    const groups = [];
    const lead = [];
    for (const u of units) {
        if (u.kind === 'pseudo') groups.push([u.title, [u]]);
        else if (groups.length) groups.at(-1)[1].push(u);
        else lead.push(u);
    }
    if (groups.length && lead.length) {
        if (sumWords(lead) >= SPLIT_CAP / 3) groups.unshift([null, lead]);
        else groups[0] = [groups[0][0], [...lead, ...groups[0][1]]];
    }
    return groups;
}

function splitBlock(block, lines) {
    if (block.words <= splitLimit(block.file)) return [block];
    const groups = STORY_RE.test(block.id) ? [] : boldGroups(block.units);
    if (!groups.length) return splitEven(block, lines);
    const parts = [];
    for (const [title, units] of groups) {
        if (title === null) {
            const sub = makeBlock(block.file, block.id, block.title, block.crumbs, block.level, block.prio, units, lines);
            parts.push(...splitBlock(sub, lines));
        } else {
            const sub = makeBlock(block.file, `${block.id}~${slug(title)}`, title, [...block.crumbs, block.title],
                block.level, block.prio, units, lines);
            parts.push(...(sub.words > splitLimit(sub.file) ? splitEven(sub, lines) : [sub]));
        }
    }
    return parts;
}

export function buildBlocks(text, file) {
    const lines = splitLines(text);
    const lineCount = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length;
    const blocks = [];
    let carry = [];
    for (const section of sections(parseUnits(text))) {
        const body = content(section.heading ? section.units.slice(1) : section.units);
        if (section.heading && !body.length) {
            carry.push(...section.units);
            continue;
        }
        blocks.push(...splitBlock(sectionBlock(file, section, [...carry, ...section.units], lines), lines));
        carry = [];
    }
    if (carry.length && blocks.length) blocks.at(-1).units.push(...carry);
    const seen = new Set();
    for (const block of blocks) {
        let id = block.id;
        if (seen.has(id) && block.crumbs.length) id = `${file}:${slug(block.crumbs.at(-1))}-${id.split(':').slice(1).join(':')}`;
        const base = id;
        let k = 2;
        while (seen.has(id)) id = `${base}-${k++}`;
        block.id = id;
        seen.add(id);
    }
    blocks.slice(1).forEach((next, k) => { blocks[k].end = next.start - 1; });
    if (blocks.length) {
        blocks[0].start = 1;
        blocks.at(-1).end = Math.max(lineCount, blocks.at(-1).textEnd);
    }
    return blocks;
}

// ------------------------------------------------------------------------------------------------ references

const ROW_ID_RE = /^\|\s*\**([A-Z][A-Z0-9]{0,4}-\d+[a-z]?)\**\s*\|/;
const BOLD_LEAD_RE = /^\s*(?:[-*+]\s+)?\*\*([A-Z][A-Z0-9]{0,4}-\d+[a-z]?)\*\*/;

// The ID a markdown line of the block belongs to: the requirement or task of its item, a scenario of the story,
// a table row (`D-06`); otherwise the story itself (`US3`) or null.
export function refAt(block, line) {
    const unit = block?.units.find((u) => u.start <= line && line <= u.end);
    if (!unit) return null;
    const story = STORY_RE.test(block.id.split('~')[0]) ? block.id.split('~')[0].split(':us').at(-1) : null;
    if (unit.kind === 'table') return ROW_ID_RE.exec(unit.text.split('\n')[line - unit.start] ?? '')?.[1] ?? (story ? `US${story}` : null);
    const lead = FR_LEAD_RE.exec(unit.text) || TASK_LEAD_RE.exec(unit.text) || BOLD_LEAD_RE.exec(unit.text);
    if (lead) return lead[1];
    if (story) return unit.kind === 'item' && unit.n ? `US${story}·AS${unit.n}` : `US${story}`;
    return null;
}

// What a reference can point at: `FR-012` / `SC-003` (the requirement's line), `T012` (the task's line), `US2`
// (the story), `US2·AS3` (its third numbered scenario). The first definition wins.
export function indexRefs(blocks) {
    const index = {};
    const put = (key, block, line, text) => {
        if (!(key in index)) index[key] = { block: block.id, line, text };
    };
    for (const block of blocks) {
        const baseId = block.id.split('~')[0];
        const story = STORY_RE.test(baseId);
        const number = story ? baseId.split(':us').at(-1) : null;
        if (story) put(`US${number}`, block, block.start, block.title);
        for (const u of block.units) {
            if (u.kind !== 'item') continue;
            const requirement = FR_LEAD_RE.exec(u.text);
            const task = TASK_LEAD_RE.exec(u.text) || CHECK_LEAD_RE.exec(u.text) || DECISION_LEAD_RE.exec(u.text);
            if (requirement) put(requirement[1], block, u.start, u.text);
            else if (task) put(task[1], block, u.start, u.text);
            else if (story && u.n) put(`US${number}·AS${u.n}`, block, u.start, u.text);
        }
    }
    return index;
}
