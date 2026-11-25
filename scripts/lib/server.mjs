// The specview HTTP server, bound to 127.0.0.1. One per main checkout: it sees the features of every worktree
// and keeps state in <main>/.specview. It serves the kit (vendored libraries included) and writes only through
// state operations. Nothing is read from the project's node_modules and nothing leaves the machine.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, watch as fsWatch } from 'node:fs';
import { dirname, extname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pendingFor } from '../../kit/src/core/state.js';
import { buildPrompt, problemsOf, shortPrompt } from '../../kit/src/core/prompt.js';
import { loadFeature, promptContext, viewsOf } from './commands.mjs';
import { applyCommand, listFeatures, repoInfo } from './repo.mjs';
import { cachePaths, cacheRoot, DEFAULT_PORT, ensureCache, readConfig, readJson, readState, resetFeatureState, updateState, writeJson } from './store.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'kit');
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
};
// mermaid is the one library that is not vendored (several megabytes): the browser loads it from jsDelivr on
// the first diagram, unless the project turns that off. The version is pinned; only the library is fetched.
export const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.esm.min.mjs';
const CDN_ORIGIN = new URL(MERMAID_URL).origin;
const SESSION_TTL_MS = 20_000;
const IGNORED = /\.(lock|tmp)$/;
// Feature and batch names from a request become part of a path in the cache — only ones that cannot leave it.
const validFeature = (f) => typeof f === 'string' && /^\w[\w.-]*$/.test(f) && !f.includes('..');
const validBatch = (b) => typeof b === 'string' && /^B-\d{6}-\d{6}(?:-\d+)?$/.test(b);

function batchId(state, now) {
    const stamp = now.replace(/[-:T]/g, '').slice(2, 15); // YYMMDDHHMMSS
    let id = `B-${stamp.slice(0, 6)}-${stamp.slice(6, 12)}`;
    for (let k = 2; state.batches.some((b) => b.id === id); k++) id = `B-${stamp.slice(0, 6)}-${stamp.slice(6, 12)}-${k}`;
    return id;
}

function gitUserName(main) {
    try {
        return execFileSync('git', ['config', 'user.name'], { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
        return '';
    }
}

// `watch` is the watcher factory (fs.watch); tests pass their own to reproduce a failing watcher.
export function startServer({ main, port = DEFAULT_PORT, host = '127.0.0.1', watch = fsWatch }) {
    const sessions = new Map();
    const userName = gitUserName(main);
    let worktreeCache = { at: 0, value: null };
    const worktrees = () => {
        if (Date.now() - worktreeCache.at > 5000) worktreeCache = { at: Date.now(), value: repoInfo(main).worktrees };
        return worktreeCache.value;
    };
    const worktreeOf = (wt) => worktrees().find((w) => w.id === (wt || 'main')) || worktrees()[0];
    const featureDir = (feature, wt) => join(worktreeOf(wt).path, 'specs', feature);
    const mermaid = () => readConfig(main).mermaid;

    // The page may load scripts and styles from itself only — plus the pinned CDN when mermaid is on.
    const csp = () => {
        const cdn = mermaid() === 'cdn' ? ` ${CDN_ORIGIN}` : '';
        return `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'${cdn}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'${cdn}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
    };
    const send = (res, status, body, type = 'application/json; charset=utf-8') => {
        const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
        if (type.startsWith('text/html')) headers['Content-Security-Policy'] = csp();
        res.writeHead(status, headers);
        res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    const notFound = (res) => send(res, 404, { error: 'not found' });
    const sendFile = (res, root, rel) => {
        const file = normalize(join(root, rel));
        if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return notFound(res);
        return send(res, 200, readFileSync(file), TYPES[extname(file)] || 'application/octet-stream');
    };
    const readBody = (req) => new Promise((resolve, reject) => {
        let data = '';
        req.on('data', (chunk) => { data += chunk; if (data.length > 2e6) reject(new Error('request body too large')); });
        req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    });

    function featurePayload(feature, wt) {
        const dir = featureDir(feature, wt);
        const state = readState(main, feature);
        const findings = readJson(cachePaths(main, feature).findings, { v: 1, docs: {} });
        const mode = readConfig(main).mode;
        if (!existsSync(dir)) return { feature, worktree: wt, userName, missing: true, docs: [], views: [], findings, state, mode };
        const loaded = loadFeature(dir);
        const views = viewsOf(loaded).map((v) => ({ ...v, html: readFileSync(join(dir, v.file), 'utf8') }));
        return {
            feature, worktree: wt, userName, worktreePath: loaded.worktree?.path ?? main, branch: loaded.worktree?.branch ?? null, missing: false, mode,
            docs: loaded.docs.map((d) => ({ doc: d.doc, key: d.key, source: d.source, reviewable: d.reviewable, hash: d.hash, text: d.text })),
            views, findings, state, problems: problemsOf(state),
        };
    }

    // Only what ack can remove: feature and batch are valid and match the file's place. Anything else the bridge
    // would be handed again every few seconds.
    function outboxItems(session) {
        const root = cacheRoot(main);
        if (!existsSync(root)) return [];
        const items = [];
        for (const feature of readdirSync(root).filter(validFeature)) {
            const dir = join(root, feature, 'outbox');
            if (!existsSync(dir)) continue;
            for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
                const item = readJson(join(dir, file), null);
                if (item?.target !== session || item.feature !== feature || !validBatch(item.batch) || file !== `${item.batch}.json`) continue;
                items.push(item);
            }
        }
        return items;
    }

    // Watchers are set up before the headers: a failure here is a plain 500, not an exception in an open stream.
    // The cache directory is created only for a feature that exists in some worktree's specs/ or already has a
    // cache: the request may come from a foreign page.
    function events(req, res, feature, wt) {
        const cache = cachePaths(main, feature).dir;
        if (!existsSync(cache) && !worktrees().some((w) => existsSync(join(w.path, 'specs', feature)))) return send(res, 404, { error: 'no such feature' });
        ensureCache(main, feature);
        let timer = null;
        const fire = (what) => (name) => {
            if (name && IGNORED.test(String(name))) return;
            clearTimeout(timer);
            timer = setTimeout(() => res.write(`event: change\ndata: ${JSON.stringify({ what })}\n\n`), 150);
        };
        const watchers = [];
        const keep = (w) => watchers.push(w.on('error', () => w.close())); // without an 'error' listener FSWatcher throws
        try {
            keep(watch(cache, fire('cache')));
            const dir = featureDir(feature, wt);
            if (existsSync(dir)) keep(watch(dir, { recursive: true }, fire('docs')));
        } catch (e) {
            watchers.forEach((w) => w.close());
            throw e;
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write(': ok\n\n');
        const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
        req.on('close', () => {
            clearInterval(ping);
            clearTimeout(timer);
            watchers.forEach((w) => w.close());
        });
    }

    async function api(req, res, url, parts) {
        const now = new Date().toISOString();
        const badFeature = () => send(res, 400, { error: 'feature: expected a feature name' });
        if (req.method === 'GET' && parts[1] === 'health') return send(res, 200, { ok: true, app: 'specview', pid: process.pid, main });
        if (req.method === 'GET' && parts[1] === 'features') {
            return send(res, 200, listFeatures(worktrees()).map(({ feature, worktree, branch, mtime }) => ({ feature, worktree, branch, mtime })));
        }
        if (req.method === 'GET' && parts[1] === 'feature' && parts[2]) {
            if (!validFeature(parts[2])) return badFeature();
            return send(res, 200, featurePayload(parts[2], url.searchParams.get('wt') || 'main'));
        }
        if (req.method === 'GET' && parts[1] === 'events') {
            const feature = url.searchParams.get('feature');
            if (!validFeature(feature)) return badFeature();
            return events(req, res, feature, url.searchParams.get('wt') || 'main');
        }
        if (req.method === 'GET' && parts[1] === 'outbox') return send(res, 200, outboxItems(url.searchParams.get('session')));
        if (req.method === 'GET' && parts[1] === 'sessions') {
            const alive = [...sessions.values()].filter((s) => Date.now() - s.seen < SESSION_TTL_MS);
            return send(res, 200, alive.map(({ id, cwd, title, seen }) => ({ id, cwd, title, lastSeen: new Date(seen).toISOString() })));
        }
        // The mermaid module the kit imports: a re-export of the pinned CDN build, or `null` when diagrams are off
        // (the kit then shows the diagram source as code).
        if (req.method === 'GET' && parts[1] === 'lib' && parts[2] === 'mermaid.js') {
            const code = mermaid() === 'cdn' ? `export { default } from ${JSON.stringify(MERMAID_URL)};\n` : 'export default null;\n';
            return send(res, 200, code, TYPES['.js']);
        }
        if (req.method !== 'POST') return notFound(res);
        const body = await readBody(req);
        if (parts[1] === 'state' && parts[2] && parts[3] === 'ops') {
            if (!validFeature(parts[2])) return badFeature();
            if (!Array.isArray(body.ops)) return send(res, 400, { error: 'ops: expected an array of operations' });
            return send(res, 200, updateState(main, parts[2], body.ops, now));
        }
        if (parts[1] === 'send' && parts[2]) {
            const feature = parts[2];
            if (!validFeature(feature)) return badFeature();
            const before = readState(main, feature);
            const pending = pendingFor(before);
            if (!pending.notes.length && !pending.findings.length && !pending.checks.length) return send(res, 409, { error: 'nothing to send', problems: problemsOf(before) });
            const id = batchId(before, now);
            const state = updateState(main, feature, [{ op: 'send', batch: id }], now);
            const dir = featureDir(feature, body.wt || 'main');
            const command = applyCommand(worktreeOf(body.wt).path);
            let prompt;
            try {
                prompt = buildPrompt(state, id, promptContext(loadFeature(dir), state, id)).text;
            } catch {
                prompt = buildPrompt(state, id, { command }).text;
            }
            const short = shortPrompt(state, id, { command });
            if (body.session) writeJson(join(cachePaths(main, feature).outbox, `${id}.json`), { feature, wt: body.wt || 'main', batch: id, text: short, target: body.session, createdAt: now });
            return send(res, 200, { batch: id, prompt, short, state });
        }
        // "Reset my work": the cache watcher tells the open pages (state.json was rewritten).
        if (parts[1] === 'reset' && parts[2]) {
            if (!validFeature(parts[2])) return badFeature();
            if (!existsSync(cachePaths(main, parts[2]).dir)) return send(res, 404, { error: 'the feature has no state' });
            const { backup, reset, outbox, state } = resetFeatureState(main, parts[2], now);
            return send(res, 200, { backup: backup && relative(main, backup).split(sep).join('/'), reset, outbox, state });
        }
        if (parts[1] === 'outbox' && parts[2] === 'ack') {
            const { feature, batch, session } = body;
            if (!validFeature(feature)) return badFeature();
            if (!validBatch(batch)) return send(res, 400, { error: 'batch: expected a batch id' });
            const file = join(cachePaths(main, feature).outbox, `${batch}.json`);
            if (existsSync(file)) unlinkSync(file);
            updateState(main, feature, [{ op: 'ack', batch, via: `session:${session}` }], now);
            return send(res, 200, { ok: true });
        }
        if (parts[1] === 'sessions') {
            if (!body.id) return send(res, 400, { error: 'id: expected a session id' });
            sessions.set(body.id, { id: body.id, cwd: body.cwd || '', title: body.title || '', seen: Date.now() });
            return send(res, 200, { ok: true });
        }
        return notFound(res);
    }

    const server = createServer(async (req, res) => {
        // Host and Origin are checked on every request: a page of another site must not read or write the specs
        // through the visitor's browser (DNS rebinding, cross-site requests).
        const actual = server.address().port;
        const hosts = new Set([`127.0.0.1:${actual}`, `localhost:${actual}`]);
        if (!hosts.has(req.headers.host)) return send(res, 403, { error: 'foreign Host' });
        const origin = req.headers.origin;
        if (req.method !== 'GET' && origin && !hosts.has(origin.replace(/^https?:\/\//, ''))) return send(res, 403, { error: 'foreign Origin' });
        let url;
        let path;
        let parts;
        try {
            url = new URL(req.url, `http://${req.headers.host}`);
            // Decoded once: a second decoding would turn `%252F` into a `/` separator.
            path = decodeURIComponent(url.pathname);
            parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); // ['api', …]
        } catch {
            return send(res, 400, { error: 'bad URL' });
        }
        try {
            if (url.pathname.startsWith('/api/')) return await api(req, res, url, parts);
            if (path.startsWith('/kit/')) return sendFile(res, KIT, path.slice(5));
            if (path === '/' || path.startsWith('/f/')) return sendFile(res, KIT, 'index.html');
            return notFound(res);
        } catch (e) {
            // The event stream has already answered 200: a second writeHead would throw from the async handler
            // and take the process down.
            if (res.headersSent) return res.destroy();
            return send(res, 500, { error: e.message });
        }
    });

    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve({
            port: server.address().port,
            close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(() => done()); }),
        }));
    });
}
