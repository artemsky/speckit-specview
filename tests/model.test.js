// The page model from the server response and the HTML of a document: blocks, references across documents,
// findings, inserts, the delta.
import { describe, expect, it } from 'vitest';
import { buildModel, docLabel, docLinkTarget, outlineOf, READONLY } from '../kit/src/ui/model.js';
import { buildBlocks } from '../kit/src/core/blocks.js';
import { docHtml } from '../kit/src/ui/render-doc.js';
import { readEntry } from '../kit/src/core/delta.js';
import { emptyState } from '../kit/src/core/state.js';
import { docHash } from '../scripts/lib/docs.mjs';

const FEATURE = '001-team-invites';
const SPEC = '# Team invites\n\n## Requirements\n\n- **FR-001**: System MUST let an admin invite a teammate [NEEDS CLARIFICATION: by email only?].\n\n### User Story 1 - Invite a teammate (Priority: P1)\n\nThe story.\n';
const PLAN = '# Plan\n\n## Decisions\n\nSee FR-001 and FR-404.\n';

function payload(over = {}) {
    return {
        feature: FEATURE, worktree: 'main', branch: 'feat', missing: false, mode: 'html',
        docs: [
            { doc: 'spec.md', key: 'spec', source: 'feature', reviewable: true, hash: docHash(SPEC), text: SPEC },
            { doc: 'plan.md', key: 'plan', source: 'feature', reviewable: true, hash: 'old', text: PLAN },
        ],
        views: [{ file: 'views/spec.view.html', doc: 'spec.md', errors: [], html: '<sv-insert after="US1"><sv-callout type="info">Enrichment</sv-callout></sv-insert><sv-insert top><p>At the top</p></sv-insert>' }],
        findings: { v: 1, docs: { 'spec.md': { docHash: docHash(SPEC), tldr: 'The gist of the feature', gists: { 'spec:us1': 'US1 in short' }, findings: [{ id: 'ambiguous:FR-001', flag: 'ambiguous', sev: 'high', at: 'FR-001', text: 'Invite how?' }] } } },
        state: emptyState(FEATURE),
        ...over,
    };
}

describe('buildModel', () => {
    const model = buildModel(payload());

    it('labels the well-known documents and names the rest by their file', () => {
        expect(model.docs.map((d) => d.label)).toEqual(['Spec', 'Plan']);
        expect(['tasks.md', 'research.md', 'data-model.md', 'quickstart.md', 'analysis.md'].map(docLabel)).toEqual(['Tasks', 'Research', 'Data model', 'Quickstart', 'Analysis']);
        expect(docLabel('contracts/api.md')).toBe('contracts / api');
        expect(docLabel('checklists/requirements.md')).toBe('checklists / requirements');
        expect(docLabel('release-notes.md')).toBe('release-notes');
    });

    it('keeps only the analysis report read-only', () => {
        expect([...READONLY]).toEqual(['analysis.md']);
        const p = payload();
        p.docs.push({ doc: 'release-notes.md', key: 'release-notes', source: 'feature', reviewable: false, hash: 'n', text: '# Notes\n\nText.\n' });
        p.docs.push({ doc: 'analysis.md', key: 'analysis', source: 'cache', reviewable: false, hash: 'y', text: '# Report\n\nText.\n' });
        expect(buildModel(p).docs.map((d) => [d.doc, d.readonly])).toEqual([['spec.md', false], ['plan.md', false], ['release-notes.md', false], ['analysis.md', true]]);
    });

    it('indexes references across documents', () => {
        expect(model.allRefs['FR-001']).toMatchObject({ doc: 'spec.md', block: 'spec:requirements' });
        expect(model.allRefs.US1).toMatchObject({ doc: 'spec.md', block: 'spec:us1' });
    });

    it('puts review and lint findings on their blocks', () => {
        const spec = model.findings['spec.md'];
        expect(spec.map((f) => [f.id, f.block, f.source])).toEqual([
            ['ambiguous:FR-001', 'spec:requirements', 'review'],
            ['lint:open-question:spec:requirements:1', 'spec:requirements', 'lint'],
        ]);
        expect(model.findings['plan.md'].map((f) => f.id)).toEqual(['lint:undefined-ref:FR-404']);
    });

    it('keeps the tldr and gists of a reviewed document and marks a stale review', () => {
        expect(model.tldr['spec.md']).toEqual({ text: 'The gist of the feature', stale: false });
        expect(model.gists['spec.md']['spec:us1']).toBe('US1 in short');
        const p = payload();
        p.docs[0].hash = 'changed';
        const stale = buildModel(p);
        expect(stale.tldr['spec.md']).toEqual({ text: 'The gist of the feature', stale: true });
        expect(stale.gists['spec.md']).toEqual({});
        expect(stale.findings['spec.md'][0]).toMatchObject({ id: 'ambiguous:FR-001', stale: true });
    });

    it('places inserts at their blocks', () => {
        expect(model.views['spec.md'].map((i) => [i.position, i.block])).toEqual([['after', 'spec:us1'], ['top', null]]);
    });
});

describe('docHtml', () => {
    it('renders the head, tldr, read-first, blocks and inserts in order', () => {
        const model = buildModel(payload());
        const html = docHtml(model, 'spec.md', {});
        const order = ['sv-doc-head', 'sv-tldr', 'sv-first', 'At the top', 'data-block="spec:requirements"', 'data-block="spec:us1"', 'Enrichment'];
        const positions = order.map((needle) => html.indexOf(needle));
        expect(positions.every((p) => p >= 0)).toBe(true);
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
        expect(html).toContain('US1 in short');
        expect(html).toContain('<span class="sv-prio" data-prio="P1">P1</span>');
    });

    it('sums the document up under its title', () => {
        const model = buildModel(payload());
        expect(docHtml(model, 'spec.md')).toContain('<h1 class="sv-doc-title">Team invites</h1><div class="sv-doc-sub">Spec · spec.md · 2 blocks · 2 open findings</div>');
        expect(docHtml(model, 'plan.md')).toContain('<div class="sv-doc-sub">Plan · plan.md · 1 block · 1 open finding</div>');
        const state = { ...emptyState(FEATURE), findings: { 'lint:undefined-ref:FR-404': { decision: 'dismiss' } } };
        expect(docHtml(buildModel(payload({ state })), 'plan.md')).toContain('1 block · no findings</div>');
    });

    it('says so when there is no such document or no overview yet', () => {
        const model = buildModel(payload());
        expect(docHtml(model, 'tasks.md')).toBe('<p class="sv-empty">No such document.</p>');
        expect(docHtml(model, 'overview')).toContain('<p class="sv-empty">No overview yet.</p>');
    });

    it('shows the delta state and the read toggle', () => {
        const base = buildModel(payload());
        const us1 = base.docs[0].blocks.find((b) => b.id === 'spec:us1');
        const state = { ...emptyState(FEATURE), reads: { 'spec.md': { 'spec:us1': readEntry(us1) } }, known: { 'spec.md': ['spec:us1', 'spec:requirements'] } };
        const html = docHtml(buildModel(payload({ state })), 'spec.md', {});
        expect(html).toMatch(/data-block="spec:us1" data-state="seen"/);
        expect(html).toMatch(/data-block="spec:requirements" data-state="unread"/);
        expect(html).toContain('aria-pressed="true"');
    });

    // The read button sits under the body of its section and is always visible; the head has only a
    // non-interactive state check.
    it('puts the read button under the block body and only a state check into the head', () => {
        const base = buildModel(payload());
        const us1 = base.docs[0].blocks.find((b) => b.id === 'spec:us1');
        const state = { ...emptyState(FEATURE), reads: { 'spec.md': { 'spec:us1': readEntry(us1) } } };
        const html = docHtml(buildModel(payload({ state })), 'spec.md', {});
        const article = (id) => html.slice(html.indexOf(`data-block="${id}" data-state`), html.indexOf('</article>', html.indexOf(`data-block="${id}" data-state`)));
        const read = article('spec:us1');
        const head = read.slice(0, read.indexOf('</header>'));
        expect(head).not.toContain('data-action="read"');
        expect(head).toContain('<span class="sv-read-mark" role="img" aria-label="Read"');
        expect(read.indexOf('class="sv-block-body"')).toBeLessThan(read.indexOf('<footer class="sv-block-foot">'));
        expect(read).toMatch(/<footer class="sv-block-foot"><button class="sv-read" type="button" data-action="read" aria-pressed="true"[^>]*>.*<span>Read<\/span><\/button><\/footer>$/);
        const unread = article('spec:requirements');
        expect(unread).not.toContain('sv-read-mark');
        expect(unread).toMatch(/data-action="read" aria-pressed="false".*<span>Mark as read<\/span>/);
    });

    it('marks references nobody defined', () => {
        const html = docHtml(buildModel(payload()), 'plan.md', {});
        expect(html).toContain('data-ref="FR-404"');
        expect(html).toContain('sv-ref is-missing');
    });

    it('shows the progress of a tasks block', () => {
        const tasks = '# Tasks\n\n## Phase 1: Setup\n\n- [X] T001 Create the project structure.\n- [ ] T002 [P] Configure linting.\n';
        const p = payload();
        p.docs.push({ doc: 'tasks.md', key: 'tasks', source: 'feature', reviewable: true, hash: 'x', text: tasks });
        const html = docHtml(buildModel(p), 'tasks.md', {});
        expect(html).toContain('<span class="sv-progress-chip" data-full="false">1/2 done</span>');
    });

    it('turns the analysis report into findings', () => {
        const report = '# Specification Analysis Report\n\n## Findings\n\n| ID | Category | Severity | Location(s) | Summary | Recommendation |\n|---|---|---|---|---|---|\n| C2 | Coverage | CRITICAL | tasks.md | FR-001 has no task | Add one |\n';
        const p = payload();
        p.docs.push({ doc: 'analysis.md', key: 'analysis', source: 'cache', reviewable: false, hash: 'y', text: report });
        const model = buildModel(p);
        expect(model.findings['analysis.md'].map((f) => [f.id, f.sev, f.source])).toEqual([['analysis:C2', 'high', 'analysis']]);
        // The Analysis tab shows the findings table compactly; references to missing IDs are marked as everywhere else.
        const html = docHtml(model, 'analysis.md', {});
        expect(html).toContain('<div class="sv-table sv-table--analysis">');
        expect(html).toContain('<th>ID</th><th>Severity</th><th>Category</th><th>Summary</th><th>Location</th>');
        expect(html).toContain('<span class="sv-sev" data-sev="high">CRITICAL</span>');
        expect(html).not.toContain('data-cols="6"');
        expect(html).toContain('sv-first');
    });

    it('builds the outline: chapters from H2 and from template group headings, parts beneath them', () => {
        const text = '# Team invites\n\nIntro.\n\n## User Scenarios & Testing\n\n### User Story 1 - Invite a teammate (Priority: P1)\n\nText.\n\n### User Story 2 - Revoke an invite (Priority: P2)\n\nText.\n\n## Requirements\n\n### Functional Requirements\n\n- **FR-001**: Invite.\n\n## Assumptions\n\nAn assumption.\n';
        const tree = outlineOf(buildBlocks(text, 'spec'), {});
        expect(tree.map((c) => [c.title, c.children.map((p) => p.title)])).toEqual([
            ['Team invites', []],
            ['User Scenarios & Testing', ['US1 · Invite a teammate', 'US2 · Revoke an invite']],
            ['Requirements', ['Functional Requirements']],
            ['Assumptions', []],
        ]);
        expect(tree[1].id).toBe('spec:us1');
        expect(tree[1].group).toBe(true);
    });

    it('marks read items and folds the parts of a split block into one item', () => {
        const long = '## Section\n\n' + Array.from({ length: 30 }, (_, k) => `Paragraph ${k + 1} ` + Array(38).fill('word').join(' ')).join('\n\n');
        const blocks = buildBlocks(long, 'plan');
        const reads = { [blocks[0].id]: { hash: blocks[0].hash } };
        const tree = outlineOf(blocks, reads);
        expect(tree).toHaveLength(1);
        expect(tree[0]).toMatchObject({ id: 'plan:section', parts: blocks.length, read: false, readParts: 1 });
    });
});


describe('docLinkTarget', () => {
    const p = payload();
    p.docs.push({ doc: 'contracts/api.md', key: 'contracts-api', source: 'feature', reviewable: false, hash: 'z', text: '# API\n\n## Réponse\n\nText.\n' });
    const { docs } = buildModel(p);
    const to = (href, from = 'spec.md') => docLinkTarget(href, from, FEATURE, docs);

    it('resolves a relative md link against the folder of the current document', () => {
        expect(to('./plan.md')).toEqual({ doc: 'plan.md', block: null });
        expect(to('plan.md')).toEqual({ doc: 'plan.md', block: null });
        expect(to('contracts/api.md')).toEqual({ doc: 'contracts/api.md', block: null });
        expect(to('../spec.md', 'contracts/api.md')).toEqual({ doc: 'spec.md', block: null });
        expect(to('./api.md', 'contracts/api.md')).toEqual({ doc: 'contracts/api.md', block: null });
        expect(to(`../${FEATURE}/plan.md`)).toEqual({ doc: 'plan.md', block: null });
        expect(to('plan.md', 'overview')).toEqual({ doc: 'plan.md', block: null });
        expect(to('plan.md', null)).toEqual({ doc: 'plan.md', block: null });
    });

    // A heading in any language is a fragment, written as it is or percent-encoded.
    it('takes the block from the fragment when there is such a block', () => {
        expect(to('./plan.md#decisions')).toEqual({ doc: 'plan.md', block: 'plan:decisions' });
        expect(to('contracts/api.md#réponse')).toEqual({ doc: 'contracts/api.md', block: 'contracts-api:réponse' });
        expect(to(encodeURI('contracts/api.md#réponse'))).toEqual({ doc: 'contracts/api.md', block: 'contracts-api:réponse' });
        expect(to('./plan.md#missing')).toEqual({ doc: 'plan.md', block: null });
    });

    // The path of the document `from` becomes the base URL: without encoding, a `?` or `#` would cut the folder
    // off and a `%` would be decoded a second time.
    it('resolves from a document whose path has ?, # or % in it', () => {
        const dirs = ['a?b', 'c%20d', 'e#f', '100%'];
        const odd = dirs.flatMap((dir) => ['one', 'two'].map((name) => ({ doc: `${dir}/${name}.md`, key: `${dir}-${name}`, blocks: [] })));
        for (const dir of dirs) {
            expect(docLinkTarget('./two.md', `${dir}/one.md`, FEATURE, odd), dir).toEqual({ doc: `${dir}/two.md`, block: null });
        }
        expect(docLinkTarget('../a%3Fb/two.md', 'c%20d/one.md', FEATURE, odd)).toEqual({ doc: 'a?b/two.md', block: null });
    });

    it('says which document the feature does not have', () => {
        expect(to('./tasks.md')).toEqual({ doc: null, path: './tasks.md' });
        expect(to('../002-billing/spec.md')).toEqual({ doc: null, path: '../002-billing/spec.md' });
    });

    it('leaves other links to the browser', () => {
        for (const href of ['https://x.dev/plan.md', 'mailto:a@b.c', 'javascript:x.md', '#frag', '/abs/plan.md', 'assets/a.png', 'plan.md?x=1', '', undefined, '%E0%A4%A.md', '../x/%E0.md']) {
            expect(to(href), String(href)).toBeNull();
        }
    });
});
