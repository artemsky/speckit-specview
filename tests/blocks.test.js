// markdown → units → blocks with stable IDs, hashes and full line coverage.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildBlocks, indexRefs, parseUnits, refAt, SPLIT_CAP } from '../kit/src/core/blocks.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const kinds = (units) => units.map((u) => u.kind);
const lineCount = (text) => text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length;
const paragraphs = (count, words = 40, lead = 'Paragraph') =>
    Array.from({ length: count }, (_, k) => `${lead} ${k + 1} ` + Array(words - 2).fill('word').join(' ')).join('\n\n');

describe('units', () => {
    it('keeps the continuation lines of a hard-wrapped item', () => {
        const first = parseUnits(fixture('spec-invites-requirements.md')).find((u) => u.kind === 'item');
        expect([first.start, first.end]).toEqual([7, 10]);
        expect(first.text.startsWith('- **FR-001**: System MUST')).toBe(true);
        expect(first.text.endsWith('the request is rejected).')).toBe(true);
    });

    it('makes one-line items separate units', () => {
        const units = parseUnits('- **FR-001**: first.\n- **FR-002**: second.\n');
        expect(units.map((u) => [u.start, u.end])).toEqual([[1, 1], [2, 2]]);
    });

    it('gives a numbered item its number', () => {
        expect(parseUnits('1. **Given** a, **When** b\n2. **Given** c\n').map((u) => u.n)).toEqual([1, 2]);
    });

    it('treats a bold-only line as a pseudo heading', () => {
        const units = parseUnits('**Sending invites**\n\n**Why this priority**: because.\n\n**Acceptance Scenarios**:\n');
        expect(kinds(units)).toEqual(['pseudo', 'para', 'pseudo']);
        expect(units[0].title).toBe('Sending invites');
    });

    it('keeps a table as one unit', () => {
        const units = parseUnits('Lead\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nAfter\n');
        expect(kinds(units)).toEqual(['para', 'table', 'para']);
        expect([units[1].start, units[1].end]).toEqual([3, 5]);
    });

    it('does not take a hash inside a fence for a heading', () => {
        const units = parseUnits('```text\n# not a heading\nspecs/\n```\n## Heading\n');
        expect(kinds(units)).toEqual(['code', 'heading']);
        expect(units[1].level).toBe(2);
        expect(units[1].title).toBe('Heading');
    });

    it('knows rules and comments', () => {
        expect(kinds(parseUnits('Text\n\n---\n\n<!-- a note\ncontinued -->\n'))).toEqual(['para', 'hr', 'comment']);
    });

    it('continues an item after a blank line only when indented', () => {
        const units = parseUnits('- item\n\n  continuation\n- second\n\nparagraph\n');
        expect(kinds(units)).toEqual(['item', 'item', 'para']);
        expect([units[0].start, units[0].end]).toEqual([1, 3]);
    });

    it('keeps nested bullets inside their item', () => {
        const units = parseUnits('- item:\n  - nested\n  - one more\n- next\n');
        expect(units.map((u) => [u.start, u.end])).toEqual([[1, 3], [4, 4]]);
    });
});

const SPEC_IDS = [
    'intro', 'session-2026-03-02', 'session-2026-03-04',
    'us1', 'us2', 'us3', 'us4', 'edge-cases',
    'functional-requirements', 'key-entities', 'measurable-outcomes', 'assumptions',
];

describe('blocks of the spec', () => {
    const text = fixture('spec-invites.md');
    const blocks = buildBlocks(text, 'spec');
    const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));

    it('gives the expected blocks in order', () => {
        expect(blocks.map((b) => b.id)).toEqual(SPEC_IDS.map((id) => `spec:${id}`));
    });

    it('puts every line into exactly one block', () => {
        expect(blocks[0].start).toBe(1);
        blocks.slice(1).forEach((next, k) => expect(next.start, next.id).toBe(blocks[k].end + 1));
        expect(blocks.at(-1).end).toBe(lineCount(text));
    });

    it('absorbs an empty section as a breadcrumb', () => {
        const requirements = byId['spec:functional-requirements'];
        expect(requirements.start).toBe(110);
        expect(requirements.text.startsWith('## Requirements *(mandatory)*')).toBe(true);
        expect(requirements.crumbs).toEqual(['Requirements']);
        expect(byId['spec:session-2026-03-02'].crumbs).toEqual(['Clarifications']);
        expect(byId['spec:measurable-outcomes'].crumbs).toEqual(['Success Criteria']);
        expect(byId['spec:assumptions'].crumbs).toEqual([]);
    });

    it('does not count a template comment as the body of a section', () => {
        expect(kinds(byId['spec:us1'].units).slice(0, 3)).toEqual(['heading', 'comment', 'heading']);
        expect(byId['spec:us1'].crumbs).toEqual(['User Scenarios & Testing']);
    });

    it('reads the user story title and priority', () => {
        expect(byId['spec:us3'].title).toBe('US3 · Revoke a pending invite');
        expect(byId['spec:us3'].prio).toBe('P2');
        expect(blocks.filter((b) => b.prio).map((b) => [b.id, b.prio])).toEqual([['spec:us1', 'P1'], ['spec:us2', 'P1'], ['spec:us3', 'P2'], ['spec:us4', 'P2']]);
    });

    it('keeps the verbatim slice as block text', () => {
        const us1 = byId['spec:us1'];
        const lines = text.split('\n');
        expect(us1.text.startsWith('## User Scenarios & Testing *(mandatory)*')).toBe(true);
        expect(us1.text.endsWith(lines[46])).toBe(true);
        expect(us1.words).toBeGreaterThan(100);
    });

    it('leaves the rule after a story out of its text but inside its lines', () => {
        const us1 = byId['spec:us1'];
        expect(text.split('\n')[48]).toBe('---');
        expect([us1.textEnd, us1.end]).toEqual([47, 50]);
    });

    it('keeps a section under the split limit whole', () => {
        expect(blocks.every((b) => b.part[0] === 1 && b.part[1] === 1)).toBe(true);
        expect(byId['spec:functional-requirements'].units.filter((u) => u.kind === 'item')).toHaveLength(18);
    });
});

describe('blocks of the plan', () => {
    const text = fixture('plan-invites.md');
    const blocks = buildBlocks(text, 'plan');
    const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));

    it('gives the expected blocks in order', () => {
        expect(blocks.map((b) => b.id)).toEqual([
            'intro', 'summary', 'technical-context', 'constitution-check', 'documentation-this-feature',
            'source-code-repository-root', 'decisions', 'risks', 'progress', 'complexity-tracking',
        ].map((id) => `plan:${id}`));
    });

    it('puts every line into exactly one block', () => {
        expect(blocks[0].start).toBe(1);
        blocks.slice(1).forEach((next, k) => expect(next.start, next.id).toBe(blocks[k].end + 1));
        expect(blocks.at(-1).end).toBe(lineCount(text));
    });

    it('keeps the labelled lines of the technical context as paragraphs, not pseudo headings', () => {
        const context = byId['plan:technical-context'];
        expect(kinds(context.units)).toEqual(['heading', ...Array(9).fill('para')]);
        expect(context.units[1].text.startsWith('**Language/Version**: TypeScript')).toBe(true);
    });

    it('keeps the gate table and each tree as one unit', () => {
        const gates = byId['plan:constitution-check'].units.filter((u) => u.kind === 'table');
        expect(gates.map((u) => [u.start, u.end])).toEqual([[38, 44]]);
        const docs = byId['plan:documentation-this-feature'];
        expect(kinds(docs.units)).toEqual(['heading', 'heading', 'code']);
        expect(docs.crumbs).toEqual(['Project Structure']);
        expect(docs.text.startsWith('## Project Structure')).toBe(true);
        const tree = byId['plan:source-code-repository-root'].units.find((u) => u.kind === 'code');
        expect([tree.start, tree.end]).toEqual([70, 96]);
        expect(tree.text).toContain('│   │   ├── invite.service.ts');
    });

    it('reads the status table and the quote of the last sections', () => {
        expect(kinds(byId['plan:progress'].units)).toEqual(['heading', 'table']);
        expect(kinds(byId['plan:complexity-tracking'].units)).toEqual(['heading', 'quote', 'table']);
    });

    it('names the decision a table row belongs to', () => {
        const decisions = byId['plan:decisions'];
        expect(refAt(decisions, 106)).toBe('D-02');
        expect(refAt(decisions, 103)).toBeNull();
        expect(refAt(byId['plan:progress'], 128)).toBeNull();
    });
});

describe('splitting', () => {
    it('splits at bold groups first, then evenly inside an oversized group', () => {
        const text = fixture('spec-invites-requirements.md');
        const blocks = buildBlocks(text, 'spec');
        const firsts = blocks.filter((b) => b.part[0] === 1);
        const groups = parseUnits(text).filter((u) => u.kind === 'pseudo').map((u) => u.title);
        expect(groups).toEqual(['Sending invites', 'Accepting invites', 'Managing pending invites', 'Limits and audit']);
        expect(firsts.map((b) => b.title)).toEqual(groups);
        expect(blocks.every((b) => b.id.startsWith('spec:functional-requirements~'))).toBe(true);
        expect(firsts[0].crumbs).toEqual(['Requirements', 'Functional Requirements']);
        expect(blocks.map((b) => [b.id.split('~').slice(1).join('~'), b.part])).toEqual([
            ['sending-invites', [1, 1]],
            ['accepting-invites', [1, 1]],
            ['managing-pending-invites', [1, 3]],
            ['managing-pending-invites~fr-019', [2, 3]],
            ['managing-pending-invites~fr-024', [3, 3]],
            ['limits-and-audit', [1, 1]],
        ]);
        expect(blocks[0].start).toBe(1);
        expect(blocks.at(-1).end).toBe(lineCount(text));
    });

    it('keeps greedy parts within the budget', () => {
        const blocks = buildBlocks('# Plan\n\n## Summary\n\n' + paragraphs(30), 'plan');
        expect(blocks).toHaveLength(5);
        expect(blocks[0].id).toBe('plan:summary');
        expect(blocks[1].id).toBe('plan:summary~paragraph-7-word');
        expect(blocks.map((b) => b.part)).toEqual(blocks.map((_, k) => [k + 1, blocks.length]));
        for (const block of blocks) {
            expect(block.words, block.id).toBeLessThanOrEqual(SPLIT_CAP + 40);
            expect(block.words, block.id).toBeGreaterThanOrEqual(Math.floor(SPLIT_CAP / 3));
        }
    });

    it('merges a small tail into the previous part', () => {
        let text = '## Section\n\n' + paragraphs(2, 150) + '\n\n' + paragraphs(1, 20, 'Tail');
        expect(buildBlocks(text, 'plan').map((b) => b.words)).toEqual([320]);
        text = '## Section\n\n' + paragraphs(3, 150) + '\n\n' + paragraphs(1, 70, 'Tail');
        expect(buildBlocks(text, 'plan').map((b) => b.words)).toEqual([300, 220]);
    });

    it('splits a user story at scenarios, not at its bold labels', () => {
        const scenarios = Array.from({ length: 14 }, (_, k) => `${k + 1}. **Given** ` + Array(38).fill('condition').join(' ')).join('\n');
        const text = "### User Story 2 - Accept a teammate's invite (Priority: P1)\n\n" + paragraphs(2) + '\n\n**Acceptance Scenarios**:\n\n' + scenarios;
        const blocks = buildBlocks(text, 'spec');
        expect(blocks.length).toBeGreaterThan(1);
        expect(blocks[0].id).toBe('spec:us2');
        expect(blocks.every((b) => b.title === "US2 · Accept a teammate's invite")).toBe(true);
        expect(blocks[1].id.startsWith('spec:us2~as-')).toBe(true);
    });

    it('names parts after requirements and risks', () => {
        const items = Array.from({ length: 14 }, (_, k) => `- **FR-${String(k + 1).padStart(3, '0')}**: ` + Array(40).fill('requirement').join(' ')).join('\n');
        expect(buildBlocks('#### Group\n\n' + items, 'spec').map((b) => b.id)).toEqual(['spec:group', 'spec:group~fr-006', 'spec:group~fr-011']);
        const risks = Array.from({ length: 7 }, (_, k) => `**R-${String(k + 1).padStart(2, '0')}. Risk.** ` + Array(60).fill('text').join(' ')).join('\n\n');
        expect(buildBlocks('### Risks\n\n' + risks, 'plan')[1].id).toBe('plan:risks~r-05');
    });

    it('joins a short lead to the first bold group', () => {
        const groups = Array.from({ length: 4 }, (_, k) => `**Group ${k + 1}**\n\n` + paragraphs(3)).join('\n\n');
        const blocks = buildBlocks('### Scenarios\n\nA short lead into the groups.\n\n' + groups, 'plan');
        expect(blocks[0].id).toBe('plan:scenarios~group-1');
        expect(blocks[0].text).toContain('A short lead');
    });

    it('does not take a story heading of the plan for a user story', () => {
        const [block] = buildBlocks('### User Story 8: the invites API\n\nText.\n', 'plan');
        expect(block.id).toBe('plan:user-story-8-the-invites-api');
        expect(block.title).toBe('User Story 8: the invites API');
    });

    it('never cuts a table', () => {
        const rows = Array.from({ length: 30 }, () => '| ' + Array(30).fill('cell').join(' ') + ' | x |').join('\n');
        const text = '## Table\n\n' + paragraphs(2) + '\n\n| a | b |\n|---|---|\n' + rows + '\n\n' + paragraphs(2);
        const tables = buildBlocks(text, 'plan').flatMap((b) => b.units).filter((u) => u.kind === 'table');
        expect(tables).toHaveLength(1);
        expect(tables[0].end - tables[0].start).toBe(31);
    });
});

describe('ids and hashes', () => {
    it('reads a user story heading whatever separates the number from the title', () => {
        const [dash] = buildBlocks('### User Story 4 — See pending invites (Priority: P1)\n\nText.\n', 'spec');
        expect([dash.id, dash.title, dash.prio]).toEqual(['spec:us4', 'US4 · See pending invites', 'P1']);
        const [colon] = buildBlocks('### user story 5: Audit trail (priority: p3)\n\nText.\n', 'spec');
        expect([colon.id, colon.title, colon.prio]).toEqual(['spec:us5', 'US5 · Audit trail', 'P3']);
    });

    it('slugs a heading written in any script', () => {
        const ids = buildBlocks('## Übersicht für Gäste\n\nText.\n\n## 招待の概要\n\nText.\n', 'spec').map((b) => b.id);
        expect(ids).toEqual(['spec:übersicht-für-gäste', 'spec:招待の概要']);
    });

    it('leaves template notes out of the id', () => {
        const [block] = buildBlocks('### Key Entities *(include if feature involves data)*\n\nText.\n', 'spec');
        expect([block.id, block.title]).toEqual(['spec:key-entities', 'Key Entities']);
    });

    it('absorbs nested empty sections and keeps both as breadcrumbs', () => {
        const text = '## Requirements *(mandatory)*\n\n### Functional Requirements\n\n#### Sending invites\n\n- **FR-001**: a.\n\n#### Accepting invites\n\n- **FR-002**: b.\n';
        const blocks = buildBlocks(text, 'spec');
        expect(blocks.map((b) => b.id)).toEqual(['spec:sending-invites', 'spec:accepting-invites']);
        expect(blocks.map((b) => b.crumbs)).toEqual([['Requirements', 'Functional Requirements'], ['Requirements', 'Functional Requirements']]);
        expect(blocks[0].text.startsWith('## Requirements *(mandatory)*')).toBe(true);
    });

    it('names the text before the first heading', () => {
        const [lead, section] = buildBlocks('Some lead text.\n\n## Section\n\nText.\n', 'research');
        expect([lead.id, lead.title]).toEqual(['research:intro', 'Introduction']);
        expect(section.id).toBe('research:section');
    });

    it('tells the same heading twice apart by the parent slug', () => {
        const text = '## Members\n\na\n\n### Analytics\n\nb\n\n## Invites\n\nc\n\n### Analytics\n\nd\n';
        expect(buildBlocks(text, 'spec').map((b) => b.id)).toEqual(['spec:members', 'spec:analytics', 'spec:invites', 'spec:invites-analytics']);
    });

    it('ignores wrapping, line endings and apostrophes in the unit hash', () => {
        const [one] = parseUnits("- **FR-001**: The inviter's role\n  cannot be granted.\n");
        const [two] = parseUnits('- **FR-001**: The inviter’s role cannot\r\n  be granted.\r\n');
        const [three] = parseUnits("- **FR-001**: The inviter's role can be granted.\n");
        expect(one.hash).toBe(two.hash);
        expect(one.hash).not.toBe(three.hash);
        expect(one.hash).toHaveLength(12);
    });

    it('lets the block hash follow its units', () => {
        const base = '## Section\n\nFirst paragraph.\n\nSecond paragraph.\n';
        const [block] = buildBlocks(base, 'spec');
        expect(buildBlocks(base.replace('First paragraph.', 'First\nparagraph.'), 'spec')[0].hash).toBe(block.hash);
        expect(buildBlocks(base.replace('Second', 'Third'), 'spec')[0].hash).not.toBe(block.hash);
    });
});

describe('reference index', () => {
    const index = indexRefs(buildBlocks(fixture('spec-invites.md'), 'spec'));

    it('points requirements at their line', () => {
        expect([index['FR-012'].block, index['FR-012'].line]).toEqual(['spec:functional-requirements', 125]);
        expect([index['SC-003'].block, index['SC-003'].line]).toEqual(['spec:measurable-outcomes', 145]);
        expect(index['FR-012'].text.startsWith('- **FR-012**: System MUST refuse')).toBe(true);
    });

    it('indexes stories and their scenarios', () => {
        expect(index.US2.block).toBe('spec:us2');
        expect(index.US2.text).toBe('US2 · Accept an invite');
        expect([index['US2·AS3'].block, index['US2·AS3'].line]).toEqual(['spec:us2', 63]);
        expect([index['US1·AS5'].block, index['US1·AS5'].line]).toEqual(['spec:us1', 46]);
        expect(index['US4·AS4']).toBeUndefined();
    });

    it('does not index the questions of a clarifications session or plain bullets', () => {
        expect(Object.keys(index).filter((key) => !/^(FR|SC)-\d{3}$|^US\d(·AS\d)?$/.test(key))).toEqual([]);
        expect(Object.keys(index).filter((key) => key.startsWith('FR-'))).toHaveLength(18);
        expect(Object.keys(index).filter((key) => key.startsWith('SC-'))).toHaveLength(5);
    });

    it('keeps counting scenarios across parts', () => {
        const scenarios = Array.from({ length: 14 }, (_, k) => `${k + 1}. **Given** ` + Array(38).fill('condition').join(' ')).join('\n');
        const blocks = buildBlocks('### User Story 2 - Accept an invite\n\n' + scenarios, 'spec');
        const idx = indexRefs(blocks);
        expect(blocks.length).toBeGreaterThan(1);
        expect(idx['US2·AS14'].block).toBe(blocks.at(-1).id);
        expect(idx.US2.block).toBe('spec:us2');
    });

    it('names the requirement, scenario or table row a line belongs to', () => {
        const text = '# Feature\n\n### User Story 2 - Accept an invite (Priority: P1)\n\n1. **Given** a pending invite, **When** I open the link,\n   **Then** I join the workspace.\n\n## Requirements\n\n- **FR-012**: The invite MUST be\n  refused for another address.\n\n## Decisions\n\n| ID | What |\n|---|---|\n| D-02 | expiry is derived at read time |\n\nJust a paragraph.\n';
        const blocks = buildBlocks(text, 'spec');
        const at = (line) => refAt(blocks.find((b) => b.units.some((u) => u.start <= line && line <= u.end)), line);
        expect(at(6)).toBe('US2·AS1');
        expect(at(3)).toBe('US2');
        expect(at(11)).toBe('FR-012');
        expect(at(17)).toBe('D-02');
        expect(at(19)).toBeNull();
    });

    it('indexes tasks by their id', () => {
        const idx = indexRefs(buildBlocks('## Phase 1: Setup\n\n- [ ] T001 [P] Create the invites module.\n- [X] T002 [P] [US1] Contract test for creating an invite.\n- [ ] T002a [US1] A task added later.\n', 'tasks'));
        expect(idx.T001).toMatchObject({ block: 'tasks:phase-1-setup', line: 3 });
        expect(idx.T002.text).toContain('Contract test');
        expect(idx.T002a.line).toBe(5);
    });
});

describe('references a document defines beyond requirements and tasks', () => {
    it('indexes checklist items, decisions and risks by their ids', () => {
        const checklist = buildBlocks('# Checklist\n\n## Coverage\n\n- [ ] CHK001 Is the admin role defined? [Gap]\n- [x] CHK002 Is expiry stated with a unit?\n', 'checklists-requirements');
        expect(indexRefs(checklist)).toMatchObject({ CHK001: { line: 5 }, CHK002: { line: 6 } });
        const plan = buildBlocks('# Plan\n\n## Key Decisions\n\n- **D-01 — Expiry is computed.** No scheduler.\n- **R-02**: The mail service may be down.\n- A line that mentions D-01 defines nothing.\n', 'plan');
        const refs = indexRefs(plan);
        expect(Object.keys(refs)).toEqual(['D-01', 'R-02']);
        expect(refs['D-01']).toMatchObject({ block: 'plan:key-decisions', line: 5 });
    });
});
