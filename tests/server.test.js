// The specview HTTP server: kit statics, the feature and state API, sending a batch, the outbox for a bridge,
// sessions, server-sent events and the request guards.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { request } from 'node:http';
import { join } from 'node:path';
import { MERMAID_URL, startServer } from '../scripts/lib/server.mjs';
import { cachePaths } from '../scripts/lib/store.mjs';

let repo;
let server;
let base;

beforeAll(async () => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'specview-srv-')));
    execFileSync('git', ['init', '-q'], { cwd: repo });
    mkdirSync(join(repo, 'specs', '001-demo', 'views'), { recursive: true });
    writeFileSync(join(repo, 'specs', '001-demo', 'spec.md'), '# Team invites\n\n## Requirements\n\n- **FR-001**: System MUST send an invite.\n');
    writeFileSync(join(repo, 'specs', '001-demo', 'views', 'spec.view.html'), '<sv-insert top><sv-callout type="info">Hello</sv-callout></sv-insert>');
    // A dependency of the project itself: the server must never serve it.
    mkdirSync(join(repo, 'node_modules', 'secret'), { recursive: true });
    writeFileSync(join(repo, 'node_modules', 'secret', 'index.js'), 'x');
    server = await startServer({ main: repo, port: 0 });
    base = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
    await server.close();
    rmSync(repo, { recursive: true, force: true });
});

const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, ...headers }, body: JSON.stringify(body) });

describe('static', () => {
    it('serves the kit shell for a feature page', async () => {
        const res = await fetch(`${base}/f/001-demo/?wt=main`);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toContain('text/html');
        expect(await res.text()).toContain('specview');
    });

    it('serves the vendored libraries from the kit and nothing from the project node_modules', async () => {
        for (const lib of ['marked.js', 'dompurify.js', 'alpine.js', 'highlight.js']) {
            const res = await fetch(`${base}/kit/vendor/${lib}`);
            expect(res.status, lib).toBe(200);
            expect(res.headers.get('content-type')).toContain('text/javascript');
        }
        expect((await fetch(`${base}/node_modules/secret/index.js`)).status).toBe(404);
        expect(await (await fetch(`${base}/kit/index.html`)).text()).not.toContain('/node_modules/');
    });

    it('locks the page down with a content security policy', async () => {
        const csp = (await fetch(`${base}/f/001-demo/?wt=main`)).headers.get('content-security-policy');
        expect(csp).toContain("default-src 'self'");
        expect(csp).toContain("frame-ancestors 'none'");
        expect(csp).toContain('https://cdn.jsdelivr.net');
    });

    // mermaid is the one library that is not vendored: the kit imports this module, which re-exports the pinned
    // CDN build — or null when the project turned diagrams off, and then the CDN leaves the policy too.
    it('hands out the mermaid module by the project setting', async () => {
        const lib = async () => (await fetch(`${base}/api/lib/mermaid.js`)).text();
        expect(await lib()).toBe(`export { default } from ${JSON.stringify(MERMAID_URL)};\n`);
        mkdirSync(join(repo, '.specview'), { recursive: true });
        writeFileSync(join(repo, '.specview', 'config.json'), JSON.stringify({ mermaid: 'off' }));
        try {
            expect(await lib()).toBe('export default null;\n');
            expect((await fetch(`${base}/`)).headers.get('content-security-policy')).not.toContain('jsdelivr');
        } finally {
            rmSync(join(repo, '.specview', 'config.json'));
        }
    });

    it('does not leave the root', async () => {
        expect((await fetch(`${base}/kit/..%2F..%2F..%2Fpackage.json`)).status).toBe(404);
        expect((await fetch(`${base}/kit/..%252F..%252F..%252Fpackage.json`)).status).toBe(404);
        // A spec.md outside specs/: a feature name with `..` (or a doubly encoded `/`) must not reach it.
        mkdirSync(join(repo, 'leak'), { recursive: true });
        writeFileSync(join(repo, 'leak', 'spec.md'), '# Not yours\n\nSECRET\n');
        for (const feature of ['..%252Fleak', '..%2Fleak']) {
            const res = await fetch(`${base}/api/feature/${feature}?wt=main`);
            expect(res.status, feature).toBe(400);
            expect(await res.text()).not.toContain('SECRET');
        }
    });
});

describe('api', () => {
    it('reports health and features', async () => {
        expect(await (await fetch(`${base}/api/health`)).json()).toMatchObject({ ok: true, app: 'specview' });
        const features = await (await fetch(`${base}/api/features`)).json();
        expect(features.map((f) => f.feature)).toEqual(['001-demo']);
    });

    it('gives a feature with its documents, views, findings and state', async () => {
        const data = await (await fetch(`${base}/api/feature/001-demo?wt=main`)).json();
        expect(data.docs.map((d) => d.doc)).toEqual(['spec.md']);
        expect(data.worktreePath).toBe(repo);
        expect(typeof data.userName).toBe('string');
        expect(data.docs[0].text).toContain('FR-001');
        expect(data.views[0]).toMatchObject({ file: 'views/spec.view.html', doc: 'spec.md', errors: [] });
        expect(data.views[0].html).toContain('sv-callout');
        expect(data.state.notes).toEqual([]);
        expect(data.findings.docs).toEqual({});
    });

    it('says when the feature is not in that checkout but keeps the state', async () => {
        const res = await fetch(`${base}/api/feature/002-gone?wt=main`);
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ missing: true, docs: [], state: { notes: [] } });
    });

    it('applies state operations', async () => {
        const res = await post('/api/state/001-demo/ops', { ops: [{ op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:requirements', kind: 'comment', text: 'Who sends it?', anchor: { exact: 'System' } } }] });
        expect(res.status).toBe(200);
        expect((await res.json()).notes[0]).toMatchObject({ id: 'N-1', status: 'draft' });
    });

    it('sends a batch: prompt back, outbox for the chosen session', async () => {
        const res = await post('/api/send/001-demo', { wt: 'main', session: 'S-1' });
        const body = await res.json();
        expect(body.batch).toMatch(/^B-\d{6}-\d{6}/);
        expect(body.prompt).toContain(`/speckit.specview.apply 001-demo ${body.batch}`);
        expect(body.short).toContain('1 note');
        const outbox = await (await fetch(`${base}/api/outbox?session=S-1`)).json();
        expect(outbox).toEqual([expect.objectContaining({ feature: '001-demo', batch: body.batch, text: body.short })]);
        expect(await (await fetch(`${base}/api/outbox?session=S-2`)).json()).toEqual([]);
        await post('/api/outbox/ack', { feature: '001-demo', batch: body.batch, session: 'S-1' });
        expect(await (await fetch(`${base}/api/outbox?session=S-1`)).json()).toEqual([]);
        expect(readdirSync(cachePaths(repo, '001-demo').outbox)).toEqual([]);
    });

    it('answers 409 when nothing is pending', async () => {
        expect((await post('/api/send/001-demo', { wt: 'main' })).status).toBe(409);
    });

    it('sends a batch of checklist checks only', async () => {
        await post('/api/state/001-demo/ops', { ops: [{ op: 'check', doc: 'checklists/risk.md', item: 'CHK001', checked: true, text: 'Is the admin defined?' }] });
        const res = await post('/api/send/001-demo', { wt: 'main' });
        expect(res.status).toBe(200);
        expect((await res.json()).short).toContain('1 checklist tick');
    });

    it('keeps a list of live sessions', async () => {
        await post('/api/sessions', { id: 'S-9', cwd: repo, title: 'Session' });
        const sessions = await (await fetch(`${base}/api/sessions`)).json();
        expect(sessions).toEqual([expect.objectContaining({ id: 'S-9', cwd: repo, title: 'Session' })]);
    });
});

describe('guards', () => {
    it('refuses a foreign Origin on writes', async () => {
        expect((await post('/api/state/001-demo/ops', { ops: [] }, { origin: 'https://evil.example' })).status).toBe(403);
    });

    it('refuses a foreign Host', async () => {
        // fetch does not let the caller set Host, so this request goes through http.request.
        const status = await new Promise((resolve, reject) => {
            const req = request({ host: '127.0.0.1', port: server.port, path: '/api/health', headers: { host: 'evil.example' } }, (res) => {
                res.resume();
                resolve(res.statusCode);
            });
            req.on('error', reject);
            req.end();
        });
        expect(status).toBe(403);
    });
});

describe('names from the request', () => {
    // The status without waiting for the body: an event stream would otherwise hold the connection open.
    const status = async (path) => {
        const controller = new AbortController();
        const res = await fetch(base + path, { signal: controller.signal });
        controller.abort();
        return res.status;
    };

    it('refuses a feature name that leaves the cache in state ops and send', async () => {
        for (const feature of ['..%252F..%252Fevil', '..%2F..%2Fevil', 'a%2Fb', '.hidden', '%2E%2E%252Fevil']) {
            expect((await post(`/api/state/${feature}/ops`, { ops: [] })).status, feature).toBe(400);
            expect((await post(`/api/send/${feature}`, { wt: 'main' })).status, feature).toBe(400);
        }
        expect(existsSync(join(repo, 'evil'))).toBe(false);
    });

    it('refuses a foreign feature or batch on ack and deletes nothing', async () => {
        writeFileSync(join(repo, 'victim.json'), '{}');
        const ack = (feature, batch) => post('/api/outbox/ack', { feature, batch, session: 'S-1' });
        expect((await ack('001-demo', '../../../../victim')).status).toBe(400);
        expect((await ack('../../victim-dir', 'B-261021-101500')).status).toBe(400);
        expect((await ack(undefined, 'B-261021-101500')).status).toBe(400);
        expect((await ack('001-demo', 'B-261021-101500-2')).status).toBe(200);
        expect(existsSync(join(repo, 'victim.json'))).toBe(true);
        expect(existsSync(join(repo, 'victim-dir'))).toBe(false);
    });

    it('refuses events for a foreign feature before it opens the stream', async () => {
        expect(await status('/api/events?feature=../../escaped&wt=main')).toBe(400);
        expect(existsSync(join(repo, 'escaped'))).toBe(false);
    });

    // An item that ack cannot remove (a foreign feature or batch, or a file in the wrong place) would be handed
    // to the bridge every three seconds.
    it('gives the bridge only outbox items that ack can remove', async () => {
        const outbox = cachePaths(repo, '001-demo').outbox;
        const hidden = join(repo, '.specview', '.hidden', 'outbox');
        mkdirSync(outbox, { recursive: true });
        mkdirSync(hidden, { recursive: true });
        const item = (feature, batch) => JSON.stringify({ feature, wt: 'main', batch, text: `/speckit.specview.apply ${feature} ${batch}`, target: 'S-OUT' });
        const files = [
            [outbox, 'B-261021-110000.json', item('../../x', 'B-261021-110000')],
            [outbox, 'B-261021-110001.json', item('001-demo', '../../../victim')],
            [outbox, 'B-261021-110002.json', item('001-demo', 'B-261021-110009')],
            [outbox, 'B-261021-110003.json', item('002-other', 'B-261021-110003')],
            [hidden, 'B-261021-110004.json', item('.hidden', 'B-261021-110004')],
            [outbox, 'B-261021-110005.json', item('001-demo', 'B-261021-110005')],
        ];
        try {
            for (const [dir, file, body] of files) writeFileSync(join(dir, file), body);
            const items = await (await fetch(`${base}/api/outbox?session=S-OUT`)).json();
            expect(items.map((i) => i.batch)).toEqual(['B-261021-110005']);
            expect((await post('/api/outbox/ack', { feature: '001-demo', batch: 'B-261021-110005', session: 'S-OUT' })).status).toBe(200);
            expect(await (await fetch(`${base}/api/outbox?session=S-OUT`)).json()).toEqual([]);
        } finally {
            for (const [dir, file] of files) rmSync(join(dir, file), { force: true });
            rmSync(join(repo, '.specview', '.hidden'), { recursive: true, force: true });
        }
    });

    // A foreign site can point an EventSource or an <img> at any name — the cache directory is created only
    // for a known feature.
    it('opens events only for a feature that is in specs or in the cache', async () => {
        expect(await status('/api/events?feature=999-nope&wt=main')).toBe(404);
        expect(existsSync(cachePaths(repo, '999-nope').dir)).toBe(false);
        mkdirSync(join(repo, 'specs', '004-fresh'), { recursive: true });
        writeFileSync(join(repo, 'specs', '004-fresh', 'spec.md'), '# Fresh\n');
        expect(await status('/api/events?feature=004-fresh&wt=main')).toBe(200);
        expect(existsSync(cachePaths(repo, '004-fresh').dir)).toBe(true);
        mkdirSync(cachePaths(repo, '005-cached').dir, { recursive: true });
        expect(await status('/api/events?feature=005-cached&wt=main')).toBe(200);
    });

    it('survives events without a feature or with a broken cache', async () => {
        expect(await status('/api/events')).toBe(400);
        mkdirSync(join(repo, '.specview'), { recursive: true });
        writeFileSync(cachePaths(repo, '003-file').dir, 'not a directory');
        expect(await status('/api/events?feature=003-file&wt=main')).toBe(500);
        expect((await fetch(`${base}/api/health`)).status).toBe(200);
    });
});

describe('watchers', () => {
    // A failing watcher (EPERM, the directory is gone) emits 'error': with no listener that is an exception
    // that takes the process down.
    it('closes a failing watcher and keeps serving', async () => {
        const made = [];
        const watch = () => {
            const w = new EventEmitter();
            w.closed = 0;
            w.close = () => { w.closed += 1; };
            made.push(w);
            return w;
        };
        const other = await startServer({ main: repo, port: 0, watch });
        const at = `http://127.0.0.1:${other.port}`;
        const controller = new AbortController();
        try {
            expect((await fetch(`${at}/api/events?feature=001-demo&wt=main`, { signal: controller.signal })).status).toBe(200);
            expect(made.length).toBeGreaterThan(0);
            for (const w of made) w.emit('error', new Error('EPERM'));
            expect(made.map((w) => w.closed > 0)).toEqual(made.map(() => true));
            expect((await fetch(`${at}/api/health`)).status).toBe(200);
        } finally {
            controller.abort();
            await other.close();
        }
    });
});

describe('events', () => {
    it('pushes a change when a document changes', async () => {
        const controller = new AbortController();
        const res = await fetch(`${base}/api/events?feature=001-demo&wt=main`, { signal: controller.signal });
        const reader = res.body.getReader();
        await new Promise((r) => setTimeout(r, 100));
        writeFileSync(join(repo, 'specs', '001-demo', 'spec.md'), '# Team invites\n\nChanged.\n');
        const decoder = new TextDecoder();
        let text = '';
        const deadline = Date.now() + 3000;
        while (!text.includes('event: change') && Date.now() < deadline) {
            const { value, done } = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ value: null }), 500))]);
            if (done) break;
            if (value) text += decoder.decode(value);
        }
        controller.abort();
        expect(text).toContain('event: change');
        expect(existsSync(join(repo, '.specview'))).toBe(true);
        // The cache ignores itself: nobody has to touch the project's .gitignore.
        expect(readFileSync(join(repo, '.specview', '.gitignore'), 'utf8')).toContain('*');
    });
});

// "Reset my work": the human's state goes into a backup next to it and becomes empty, the outbox is dropped,
// the agent's work stays; open pages learn about it from a change event.
describe('reset', () => {
    const readSse = async (reader, until, ms = 3000) => {
        const decoder = new TextDecoder();
        let text = '';
        const deadline = Date.now() + ms;
        while (!text.includes(until) && Date.now() < deadline) {
            const { value, done } = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ value: null }), 300))]);
            if (done) break;
            if (value) text += decoder.decode(value);
        }
        return text;
    };

    it('backs up the state, empties it, drops the outbox and keeps the agent work', async () => {
        const paths = cachePaths(repo, '001-demo');
        await post('/api/state/001-demo/ops', { ops: [
            { op: 'upsertNote', note: { id: 'N-R', doc: 'spec.md', block: 'spec:requirements', kind: 'comment', text: 'Reset me', anchor: { exact: 'System' } } },
            { op: 'decide', finding: 'ambiguous:FR-001', decision: 'later' },
            { op: 'markRead', doc: 'spec.md', entries: { 'spec:requirements': { hash: 'x' } } },
        ] });
        expect((await post('/api/send/001-demo', { wt: 'main', session: 'S-9' })).status).toBe(200);
        expect(readdirSync(paths.outbox)).toHaveLength(1);
        writeFileSync(paths.findings, JSON.stringify({ v: 1, docs: { 'spec.md': { findings: [] } } }));
        mkdirSync(paths.incoming, { recursive: true });
        writeFileSync(join(paths.incoming, 'spec.md.json'), '{}');
        const before = readFileSync(paths.state, 'utf8');

        const controller = new AbortController();
        const events = await fetch(`${base}/api/events?feature=001-demo&wt=main`, { signal: controller.signal });
        const reader = events.body.getReader();
        await new Promise((r) => setTimeout(r, 100));
        const res = await post('/api/reset/001-demo', {});
        const body = await res.json();
        const sse = await readSse(reader, 'event: change');
        controller.abort();

        expect(res.status).toBe(200);
        expect(body.backup).toMatch(/^\.specview\/001-demo\/state\.\d{8}-\d{6}(?:-\d+)?\.bak\.json$/);
        expect(readFileSync(join(repo, body.backup), 'utf8')).toBe(before);
        expect(body.reset).toMatchObject({ notes: expect.any(Number), findings: 1, reads: 1 });
        expect(body.reset.notes).toBeGreaterThan(0);
        expect(body.outbox).toBe(1);
        expect(body.state).toMatchObject({ feature: '001-demo', notes: [], findings: {}, checks: {}, reads: {}, known: {}, batches: [], ui: {} });
        expect(JSON.parse(readFileSync(paths.state, 'utf8')).notes).toEqual([]);
        expect(readdirSync(paths.outbox)).toEqual([]);
        expect(existsSync(paths.findings)).toBe(true);
        expect(existsSync(join(paths.incoming, 'spec.md.json'))).toBe(true);
        expect(sse).toContain('event: change');
    });

    it('refuses an unknown feature and a foreign page', async () => {
        expect((await post('/api/reset/404-none', {})).status).toBe(404);
        expect((await post('/api/reset/..%2Fx', {})).status).toBe(400);
        expect((await post('/api/reset/001-demo', {}, { origin: 'https://evil.example' })).status).toBe(403);
    });
});
