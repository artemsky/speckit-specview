// The specview CLI: feature status for the agent, taking reviews in, a batch of notes, replies and statuses,
// reset, export and settings.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { batchCommand, configCommand, doneCommand, exportCommand, ingestCommand, outcomeCommand, replyCommand, resetCommand, resolveCommand, statusCommand } from '../scripts/lib/commands.mjs';
import { cachePaths, readConfig, updateState } from '../scripts/lib/store.mjs';
import { applyCommand, listFeatures, repoInfo, resolveFeatureArg } from '../scripts/lib/repo.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NOW = '2026-10-15T10:00:00.000Z';
const SPEC = '# Team invites\n\n## Requirements\n\n- **FR-031**: System MUST respond quickly.\n\n### User Story 3 - Sections (Priority: P2)\n\nStory text.\n';

let repo;
let featureDir;

beforeEach(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'specview-')));
    execFileSync('git', ['init', '-q'], { cwd: repo });
    featureDir = join(repo, 'specs', '001-demo');
    mkdirSync(featureDir, { recursive: true });
    writeFileSync(join(featureDir, 'spec.md'), SPEC);
    writeFileSync(join(featureDir, 'plan.md'), '# Plan\n\n## Summary\n\nCache for 5 minutes.\n');
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

const writeReview = (doc, review) => {
    const { incoming } = cachePaths(repo, '001-demo');
    mkdirSync(incoming, { recursive: true });
    writeFileSync(join(incoming, `${doc}.json`), JSON.stringify(review));
};

describe('repo', () => {
    it('finds the main checkout and itself as a worktree', () => {
        const info = repoInfo(featureDir);
        expect(info.main).toBe(repo);
        expect(info.git).toBe(true);
        expect(info.worktrees[0]).toMatchObject({ id: 'main', path: repo });
    });
});

describe('feature argument', () => {
    it('takes a feature directory or a feature name', () => {
        expect(resolveFeatureArg(featureDir, repo)).toBe(featureDir);
        expect(resolveFeatureArg('001-demo', repo)).toBe(featureDir);
        expect(() => resolveFeatureArg('999-none', repo)).toThrow(/999-none/);
    });
});

describe('entry point', () => {
    const cli = fileURLToPath(new URL('../scripts/specview.mjs', import.meta.url));

    it('prints status as JSON', () => {
        const run = spawnSync(process.execPath, [cli, 'status', featureDir], { encoding: 'utf8' });
        expect(run.status).toBe(0);
        expect(JSON.parse(run.stdout)).toMatchObject({ feature: '001-demo', stale: ['spec.md', 'plan.md'] });
    });

    it('exits 2 with the errors when a review is broken', () => {
        writeReview('plan.md', { doc: 'plan.md', findings: [{ flag: 'oops', sev: 'high', at: 'x', text: 'y' }] });
        const run = spawnSync(process.execPath, [cli, 'ingest', featureDir], { encoding: 'utf8' });
        expect(run.status).toBe(2);
        expect(run.stdout).toContain('flag');
    });

    it('puts the calling session into the URL so the viewer sends notes back to it', () => {
        const url = (args, env) => JSON.parse(spawnSync(process.execPath, [cli, 'url', featureDir, ...args], {
            encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_SESSION_ID: '', ...env },
        }).stdout).url;
        expect(url([], { CLAUDE_CODE_SESSION_ID: 'sess-1' })).toMatch(/\?wt=main&session=sess-1$/);
        expect(url(['--session', 'sess-2'], { CLAUDE_CODE_SESSION_ID: 'sess-1' })).toMatch(/&session=sess-2$/);
        expect(url([], {})).toMatch(/\?wt=main$/);
    });

    it('explains its usage on an unknown command', () => {
        const run = spawnSync(process.execPath, [cli, 'nope'], { encoding: 'utf8' });
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('unknown command: nope');
        expect(run.stderr).toContain('status  <feature>');
        const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
        expect(help.status).toBe(0);
        expect(help.stdout).toContain('For the coding agent');
        expect(spawnSync(process.execPath, [cli, '--version'], { encoding: 'utf8' }).stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
    });
});

describe('status', () => {
    it('lists the documents with hashes and says which need a review', () => {
        const status = statusCommand(featureDir, { now: NOW });
        expect(status.feature).toBe('001-demo');
        expect(status.mode).toBe('html');
        expect(status.docs.map((d) => d.doc)).toEqual(['spec.md', 'plan.md']);
        expect(status.stale).toEqual(['spec.md', 'plan.md']);
        expect(status.incoming).toBe(cachePaths(repo, '001-demo').incoming);
        expect(status.docs[0].hash).toMatch(/^[0-9a-f]{12}$/);
    });

    it('reports view problems and orphans', () => {
        mkdirSync(join(featureDir, 'views'));
        writeFileSync(join(featureDir, 'views', 'spec.view.html'), '<sv-insert after="US9"><p>a</p></sv-insert>');
        const status = statusCommand(featureDir, { now: NOW });
        expect(status.views).toEqual([{ file: 'views/spec.view.html', doc: 'spec.md', errors: [expect.stringContaining('US9')] }]);
    });
});

describe('ingest', () => {
    it('takes valid reviews in, stamps the doc hash and clears incoming', () => {
        writeReview('spec.md', { doc: 'spec.md', tldr: 'The gist', findings: [{ flag: 'ambiguous', sev: 'high', at: 'FR-031', text: 'How quick is quickly?' }] });
        const result = ingestCommand(featureDir, { now: NOW });
        expect(result.ok).toBe(true);
        expect(result.docs['spec.md']).toEqual({ findings: 1, high: 1 });
        const { findings, incoming } = cachePaths(repo, '001-demo');
        const stored = JSON.parse(readFileSync(findings, 'utf8'));
        expect(stored.docs['spec.md'].findings[0].id).toBe('ambiguous:FR-031');
        expect(existsSync(join(incoming, 'spec.md.json'))).toBe(false);
        expect(statusCommand(featureDir, { now: NOW }).stale).toEqual(['plan.md']);
    });

    it('rejects a broken review and keeps it for fixing', () => {
        writeReview('plan.md', { doc: 'plan.md', findings: [{ flag: 'oops', sev: 'high', at: 'x', text: 'y' }] });
        const result = ingestCommand(featureDir, { now: NOW });
        expect(result.ok).toBe(false);
        expect(result.errors['plan.md'][0]).toContain('flag');
        expect(existsSync(join(cachePaths(repo, '001-demo').incoming, 'plan.md.json'))).toBe(true);
    });
});

describe('batch, reply, resolve', () => {
    beforeEach(() => {
        updateState(repo, '001-demo', [
            { op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:requirements', kind: 'replace', replacement: 'within 200 ms', anchor: { exact: 'quickly', prefix: 'respond ', suffix: '.' } } },
            { op: 'upsertNote', note: { id: 'N-2', doc: 'spec.md', block: 'spec:us3', kind: 'question', text: 'Why P2?', anchor: { exact: 'Story text', prefix: '', suffix: '.' } } },
            { op: 'send', batch: 'B-1' },
        ], NOW);
    });

    it('describes analysis findings in the batch from the cached report', () => {
        const { analysis } = cachePaths(repo, '001-demo');
        mkdirSync(join(analysis, '..'), { recursive: true });
        writeFileSync(analysis, '# Analysis\n\n## Findings\n\n| ID | Category | Severity | Location(s) | Summary | Recommendation |\n|---|---|---|---|---|---|\n| C2 | Coverage | HIGH | tasks.md | FR-031 has no task | Add one |\n');
        updateState(repo, '001-demo', [{ op: 'decide', finding: 'analysis:C2', decision: 'fix', text: 'add T040' }, { op: 'send', batch: 'B-2' }], NOW);
        const result = batchCommand(featureDir, 'B-2');
        expect(result.findings[0]).toMatchObject({ id: 'analysis:C2', decision: 'fix', finding: { text: 'FR-031 has no task', doc: 'analysis.md' } });
        expect(result.prompt).toContain('- analysis:C2 analysis.md:7 · Findings\n  Problem: FR-031 has no task\n  Fix (from the human): add T040');
        expect(statusCommand(featureDir).analysis).toBe(analysis);
    });

    it('gives every note of the batch with its current place in the markdown', () => {
        const result = batchCommand(featureDir, 'B-1');
        expect(result.notes[0]).toMatchObject({ id: 'N-1', kind: 'replace', replacement: 'within 200 ms', file: join(featureDir, 'spec.md'), line: 5, quote: 'quickly' });
        expect(result.notes[1]).toMatchObject({ id: 'N-2', line: 9 });
        expect(result.prompt).toContain('/speckit.specview.apply 001-demo B-1');
    });

    it('gives every check of the batch with its current line and mark in the checklist', () => {
        mkdirSync(join(featureDir, 'checklists'), { recursive: true });
        writeFileSync(join(featureDir, 'checklists', 'risk.md'), '# Risks\n\n## Permissions\n\n- [ ] CHK001 Is the admin role defined?\n- [x] CHK002 Is the refusal described?\n');
        updateState(repo, '001-demo', [
            { op: 'check', doc: 'checklists/risk.md', item: 'CHK001', checked: true, text: 'Is the admin role defined?' },
            { op: 'check', doc: 'checklists/risk.md', item: 'CHK002', checked: true, text: 'Is the refusal described?' },
            { op: 'check', doc: 'checklists/risk.md', item: 'CHK009', checked: true, text: 'A removed item' },
            { op: 'send', batch: 'B-3' },
        ], NOW);
        const { checks, prompt } = batchCommand(featureDir, 'B-3');
        expect(checks).toEqual([
            { doc: 'checklists/risk.md', item: 'CHK001', id: 'CHK001', checked: true, text: 'Is the admin role defined?', file: join(featureDir, 'checklists', 'risk.md'), line: 5, current: false, already: false },
            { doc: 'checklists/risk.md', item: 'CHK002', id: 'CHK002', checked: true, text: 'Is the refusal described?', file: join(featureDir, 'checklists', 'risk.md'), line: 6, current: true, already: true },
            { doc: 'checklists/risk.md', item: 'CHK009', id: 'CHK009', checked: true, text: 'A removed item', file: join(featureDir, 'checklists', 'risk.md'), line: null, current: null, already: false, missing: true },
        ]);
        expect(prompt).toContain('## Checklist ticks');
    });

    it('puts the file line and the requirement of each note into the prompt', () => {
        const { prompt } = batchCommand(featureDir, 'B-1');
        expect(prompt).toContain('- N-1 [Replace · changes intent] spec.md:5 · FR-031 · Requirements\n  Quote: "quickly"\n  Replace with: "within 200 ms"');
        expect(prompt).toContain('- N-2 [Question] spec.md:9 · US3 · Sections');
    });

    it('describes kit findings in the batch: what the lint found and on which line', () => {
        updateState(repo, '001-demo', [{ op: 'decide', finding: 'lint:vague:FR-031', decision: 'fix', text: 'give a number' }, { op: 'send', batch: 'B-4' }], NOW);
        const result = batchCommand(featureDir, 'B-4');
        expect(result.findings[0].finding).toMatchObject({ source: 'lint', line: 5, text: expect.stringContaining('quickly') });
        expect(result.prompt).toContain('- lint:vague:FR-031 [changes intent] spec.md:5 · FR-031 · Requirements\n  Problem: Vague wording in FR-031: quickly');
    });

    it('still places a decided finding the review dropped after the document changed', () => {
        updateState(repo, '001-demo', [{ op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'give a number' }, { op: 'send', batch: 'B-5' }], NOW);
        expect(batchCommand(featureDir, 'B-5').prompt).toContain('- ambiguous:FR-031 [changes intent] spec.md:5 · FR-031 · Requirements\n  Problem: the finding is no longer in the review (the document has changed) — check whether it is already fixed\n  Fix (from the human): give a number');
    });

    it('marks a note orphaned when its quote is gone', () => {
        writeFileSync(join(featureDir, 'spec.md'), SPEC.replace('quickly', 'within 200 ms'));
        expect(batchCommand(featureDir, 'B-1').notes[0]).toMatchObject({ id: 'N-1', orphaned: true, line: null });
    });

    it('records the agent answer and the status', () => {
        replyCommand(featureDir, 'N-2', 'Because it depends on US1', { now: NOW });
        resolveCommand(featureDir, ['N-1'], 'applied', { now: NOW });
        resolveCommand(featureDir, ['N-2'], 'answered', { now: NOW });
        const state = JSON.parse(readFileSync(cachePaths(repo, '001-demo').state, 'utf8'));
        expect(state.notes.map((n) => n.status)).toEqual(['applied', 'answered']);
        expect(state.notes[1].replies).toEqual([{ by: 'agent', text: 'Because it depends on US1', at: NOW }]);
    });
});

describe('agent report', () => {
    const cli = fileURLToPath(new URL('../scripts/specview.mjs', import.meta.url));
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    const state = () => JSON.parse(readFileSync(cachePaths(repo, '001-demo').state, 'utf8'));

    beforeEach(() => {
        updateState(repo, '001-demo', [
            { op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:requirements', kind: 'comment', text: 'Give a number', anchor: { exact: 'quickly', prefix: '', suffix: '' } } },
            { op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'within 200 ms' },
            { op: 'decide', finding: 'risk:FR-031', decision: 'later' },
            { op: 'send', batch: 'B-1' },
        ], NOW);
    });

    it('refuses to close a batch while a note or a fixed finding has no answer', () => {
        expect(doneCommand(featureDir, 'B-1', 'Done', { now: NOW })).toEqual({ ok: false, missing: ['N-1', 'ambiguous:FR-031'] });
        expect(state().batches[0].done).toBeUndefined();
        resolveCommand(featureDir, ['N-1'], 'applied', { now: NOW, text: 'Changed', where: ['FR-031'] });
        outcomeCommand(featureDir, ['ambiguous:FR-031'], 'applied', { now: NOW, text: '"within 200 ms"', where: ['FR-031'] });
        expect(doneCommand(featureDir, 'B-1', 'FR-031 has a number', { now: NOW })).toEqual({ ok: true, missing: [] });
        expect(state().batches[0].done).toEqual({ at: NOW, summary: 'FR-031 has a number' });
        expect(state().findings['ambiguous:FR-031'].outcome).toMatchObject({ status: 'applied', where: ['FR-031'] });
    });

    it('takes the places from --where and exits 2 on an unfinished batch', () => {
        expect(run('reply', featureDir, 'N-1', 'Changed', 'FR-031', '--where', 'FR-031, Edge Cases').status).toBe(0);
        expect(state().notes[0].replies.at(-1)).toMatchObject({ text: 'Changed FR-031', where: ['FR-031', 'Edge Cases'] });
        const unfinished = run('done', featureDir, 'B-1', 'Done');
        expect(unfinished.status).toBe(2);
        expect(unfinished.stdout).toContain('N-1');
        expect(run('resolve', featureDir, 'applied', 'N-1').status).toBe(0);
        expect(run('outcome', featureDir, 'rejected', 'ambiguous:FR-031', '--text', 'Already there', '--where', 'FR-031').status).toBe(0);
        expect(state().findings['ambiguous:FR-031'].outcome).toMatchObject({ status: 'rejected', text: 'Already there', where: ['FR-031'] });
        expect(run('done', featureDir, 'B-1', 'Done').status).toBe(0);
    });

    // The intent of a comment is unclear: the agent asks in the thread and closes the batch; the note waits for
    // the human's answer.
    it('lets the agent ask back with resolve asked and still close the batch', () => {
        expect(run('reply', featureDir, 'N-1', 'Which number — 200 ms or 1 s?').status).toBe(0);
        expect(run('resolve', featureDir, 'asked', 'N-1').status).toBe(0);
        expect(state().notes[0]).toMatchObject({ status: 'asked' });
        outcomeCommand(featureDir, ['ambiguous:FR-031'], 'applied', { now: NOW, where: ['FR-031'] });
        expect(doneCommand(featureDir, 'B-1', 'Asked back about N-1', { now: NOW })).toEqual({ ok: true, missing: [] });
        expect(run('resolve', featureDir, 'oops', 'N-1').status).toBe(1);
    });
});

// Resetting the human's state from the CLI: a state.<time>.bak.json copy next to it, an empty state, no outbox;
// the agent's work stays.
describe('reset', () => {
    const cli = fileURLToPath(new URL('../scripts/specview.mjs', import.meta.url));

    it('backs up the state under a timestamped name and leaves the agent files alone', () => {
        const paths = cachePaths(repo, '001-demo');
        updateState(repo, '001-demo', [
            { op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:requirements', kind: 'comment', text: 'x', anchor: { exact: 'quickly' } } },
            { op: 'decide', finding: 'ambiguous:FR-031', decision: 'fix', text: 'y' },
            { op: 'send', batch: 'B-1' },
        ], NOW);
        mkdirSync(paths.outbox, { recursive: true });
        writeFileSync(join(paths.outbox, 'B-1.json'), '{}');
        writeFileSync(paths.findings, '{"v":1,"docs":{}}');
        writeFileSync(paths.analysis, '# Analysis\n');
        mkdirSync(join(paths.dir, 'export'), { recursive: true });
        writeFileSync(join(paths.dir, 'export', '001-demo.html'), '<html>');
        const before = readFileSync(paths.state, 'utf8');

        const result = resetCommand(featureDir, { now: '2026-10-26T14:05:09.123Z' });
        expect(result).toEqual({ feature: '001-demo', backup: join(paths.dir, 'state.20261026-140509.bak.json'), reset: { notes: 1, findings: 1, checks: 0, reads: 0, batches: 1 }, outbox: 1 });
        expect(readFileSync(result.backup, 'utf8')).toBe(before);
        expect(JSON.parse(readFileSync(paths.state, 'utf8'))).toMatchObject({ feature: '001-demo', notes: [], findings: {}, batches: [], updatedAt: '2026-10-26T14:05:09.123Z' });
        expect(readdirSync(paths.outbox)).toEqual([]);
        expect(existsSync(paths.findings) && existsSync(paths.analysis) && existsSync(join(paths.dir, 'export', '001-demo.html'))).toBe(true);

        // The same moment again: the second backup does not overwrite the first.
        expect(resetCommand(featureDir, { now: '2026-10-26T14:05:09.500Z' }).backup).toBe(join(paths.dir, 'state.20261026-140509-2.bak.json'));
    });

    it('has nothing to back up before the first note, and runs from the entry point', () => {
        expect(resetCommand(featureDir, { now: NOW }).backup).toBeNull();
        const run = spawnSync(process.execPath, [cli, 'reset', featureDir], { encoding: 'utf8' });
        expect(run.status).toBe(0);
        expect(JSON.parse(run.stdout)).toMatchObject({ feature: '001-demo', backup: expect.stringMatching(/state\.\d{8}-\d{6}\.bak\.json$/) });
    });
});

describe('export', () => {
    it('writes one self-contained page with every document and no scripts', () => {
        mkdirSync(join(featureDir, 'views'));
        writeFileSync(join(featureDir, 'views', 'spec.view.html'), '<sv-insert after="US3"><sv-callout type="info">An enrichment</sv-callout></sv-insert>');
        writeFileSync(join(featureDir, 'views', 'plan.view.html'), '<sv-insert top><script>alert(1)</script></sv-insert>');
        const { path } = exportCommand(featureDir, { now: NOW });
        const html = readFileSync(path, 'utf8');
        expect(path).toBe(join(cachePaths(repo, '001-demo').dir, 'export', '001-demo.html'));
        expect(html).toContain('<style>');
        expect(html).toContain('id="doc-spec.md"');
        expect(html).toContain('id="doc-plan.md"');
        expect(html).toContain('An enrichment');
        expect(html).not.toContain('<script');
        expect(html).toContain('FR-031');
    });
});

describe('export', () => {
    it('draws charts in the static page and takes a path to write to', () => {
        mkdirSync(join(featureDir, 'views'));
        writeFileSync(join(featureDir, 'views', 'spec.view.html'), '<sv-insert top><sv-chart type="column" name="Tasks">{"labels":["US1"],"series":[{"name":"Done","data":[3]}]}</sv-chart></sv-insert>');
        const out = join(repo, 'out', 'feature.html');
        const { path, bytes } = exportCommand(featureDir, { now: NOW, out });
        const html = readFileSync(path, 'utf8');
        expect(path).toBe(out);
        expect(bytes).toBe(Buffer.byteLength(html));
        expect(html).toContain('<svg class="sv-chart-svg"');
        expect(html).toContain('<title>US1 · Done: 3</title>');
        expect(html).not.toContain('<script');
    });
});

describe('config', () => {
    it('switches the personal mode to markdown and back', () => {
        configCommand(featureDir, 'mode', 'markdown');
        expect(statusCommand(featureDir).mode).toBe('markdown');
        configCommand(featureDir, 'mode', 'html');
        expect(statusCommand(featureDir).mode).toBe('html');
        expect(() => configCommand(featureDir, 'mode', 'pdf')).toThrow(/html \| markdown/);
        expect(() => configCommand(featureDir, 'theme', 'dark')).toThrow(/unknown setting: theme/);
    });

    it('reads the project file and lets the personal setting win', () => {
        expect(configCommand(repo)).toEqual({ mode: 'html', mermaid: 'cdn', port: 8767 });
        const project = join(repo, '.specify', 'extensions', 'specview');
        mkdirSync(project, { recursive: true });
        writeFileSync(join(project, 'specview-config.yml'), '# team settings\nmode: markdown\nport: 9100   # the other project has 8767\nmermaid: "off"\n');
        expect(readConfig(repo)).toEqual({ mode: 'markdown', mermaid: 'off', port: 9100 });
        expect(configCommand(repo, 'port', '9200')).toEqual({ port: 9200 });
        expect(configCommand(repo, 'port')).toEqual({ port: 9200 });
        expect(statusCommand(featureDir).url).toBe('http://127.0.0.1:9200/f/001-demo/?wt=main');
        expect(() => configCommand(repo, 'port', 'eighty')).toThrow(/port number/);
    });

    it('keeps the cache out of git without touching the project ignore rules', () => {
        statusCommand(featureDir);
        expect(readFileSync(join(repo, '.specview', '.gitignore'), 'utf8')).toContain('\n*\n');
        expect(execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: repo, encoding: 'utf8' })).not.toContain('.specview');
    });
});

describe('project without git', () => {
    let plain;
    beforeEach(() => {
        plain = realpathSync(mkdtempSync(join(tmpdir(), 'specview-plain-')));
        mkdirSync(join(plain, '.specify'));
        mkdirSync(join(plain, 'specs', '20260302-team-invites'), { recursive: true });
        writeFileSync(join(plain, 'specs', '20260302-team-invites', 'spec.md'), SPEC);
        mkdirSync(join(plain, 'specs', 'notes'));
    });
    afterEach(() => rmSync(plain, { recursive: true, force: true }));

    // GIT_CEILING_DIRECTORIES keeps git from finding a repository above the temp directory.
    const noGit = (fn) => {
        const before = process.env.GIT_CEILING_DIRECTORIES;
        process.env.GIT_CEILING_DIRECTORIES = plain;
        try { return fn(); } finally {
            if (before === undefined) delete process.env.GIT_CEILING_DIRECTORIES; else process.env.GIT_CEILING_DIRECTORIES = before;
        }
    };

    it('takes the directory with .specify as the root and the only worktree', () => {
        const dir = join(plain, 'specs', '20260302-team-invites');
        const info = noGit(() => repoInfo(dir));
        expect(info).toEqual({ main: plain, worktrees: [{ id: 'main', path: plain, branch: null }], git: false });
        expect(noGit(() => statusCommand(dir))).toMatchObject({ feature: '20260302-team-invites', worktree: 'main', stale: ['spec.md'] });
    });

    it('lists a feature whatever its directory is called, and skips directories without a spec', () => {
        expect(listFeatures([{ id: 'main', path: plain, branch: null }]).map((f) => f.feature)).toEqual(['20260302-team-invites']);
    });

    it('pins the root with SPECVIEW_ROOT', () => {
        process.env.SPECVIEW_ROOT = plain;
        try {
            expect(repoInfo(repo).main).toBe(plain);
        } finally {
            delete process.env.SPECVIEW_ROOT;
        }
    });
});

describe('apply command name', () => {
    it('follows the invocation style of the project integration', () => {
        expect(applyCommand(repo)).toBe('/speckit.specview.apply');
        mkdirSync(join(repo, '.specify'), { recursive: true });
        writeFileSync(join(repo, '.specify', 'integration.json'), JSON.stringify({ integration: 'claude', integration_settings: { claude: { invoke_separator: '-' } } }));
        expect(applyCommand(repo)).toBe('/speckit-specview-apply');
        expect(statusCommand(featureDir).applyCommand).toBe('/speckit-specview-apply');
        updateState(repo, '001-demo', [{ op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:requirements', kind: 'comment', text: 'x', anchor: { exact: 'quickly' } } }, { op: 'send', batch: 'B-1' }], NOW);
        expect(batchCommand(featureDir, 'B-1').prompt).toMatch(/^\/speckit-specview-apply 001-demo B-1\n/);
    });
});

describe('documents', () => {
    it('shows the well-known artifacts in reading order, then folders, then any other markdown', () => {
        for (const file of ['tasks.md', 'research.md', 'quickstart.md', 'data-model.md', 'retro.md', 'notes.txt']) writeFileSync(join(featureDir, file), `# ${file}\n`);
        mkdirSync(join(featureDir, 'contracts'));
        mkdirSync(join(featureDir, 'checklists'));
        writeFileSync(join(featureDir, 'contracts', 'api.md'), '# API\n');
        writeFileSync(join(featureDir, 'checklists', 'ux.md'), '# UX\n');
        const status = statusCommand(featureDir);
        expect(status.docs.map((d) => d.doc)).toEqual(['spec.md', 'plan.md', 'tasks.md', 'research.md', 'data-model.md', 'quickstart.md', 'contracts/api.md', 'checklists/ux.md', 'retro.md']);
        expect(status.docs.filter((d) => d.reviewable).map((d) => d.doc)).toEqual(['spec.md', 'plan.md', 'tasks.md']);
    });
});
