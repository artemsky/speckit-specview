// The feature cache in the main checkout: <main>/.specview/<feature>/. Shared by every worktree and branch and
// never committed (the directory ignores itself). Writes are atomic (tmp + rename) and locked: the server and the
// agent's CLI write the same state.
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { applyOps, emptyState, resetState, stateCounts } from '../../kit/src/core/state.js';

const STALE_LOCK_MS = 10_000;
const LOCK_WAIT_MS = 3_000;
export const DEFAULT_PORT = 8767;
export const MODES = ['html', 'markdown'];
export const MERMAID = ['cdn', 'off'];

export const cacheRoot = (main) => join(main, '.specview');

export function cachePaths(main, feature) {
    const dir = join(cacheRoot(main), feature);
    return {
        dir,
        state: join(dir, 'state.json'),
        findings: join(dir, 'findings.json'),
        incoming: join(dir, 'incoming'),
        outbox: join(dir, 'outbox'),
        analysis: join(dir, 'analysis.md'),
    };
}

// Creates the cache with a .gitignore of its own, so nobody has to edit the project's ignore rules.
export function ensureCache(main, feature) {
    const root = cacheRoot(main);
    mkdirSync(root, { recursive: true });
    const ignore = join(root, '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, '# specview: notes, read marks and agent reviews — local, never committed\n*\n');
    if (!feature) return root;
    const paths = cachePaths(main, feature);
    mkdirSync(paths.incoming, { recursive: true });
    return paths.dir;
}

export function readJson(path, fallback) {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
        if (e.code === 'ENOENT') return fallback;
        throw new Error(`${path}: ${e.message}`);
    }
}

export function writeJson(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 1));
    renameSync(tmp, path);
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// A synchronous file lock: the critical section is short (read, apply, write).
export function withLock(path, fn) {
    const lock = `${path}.lock`;
    mkdirSync(dirname(lock), { recursive: true });
    const deadline = Date.now() + LOCK_WAIT_MS;
    let fd;
    for (;;) {
        try {
            fd = openSync(lock, 'wx');
            break;
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
            try {
                if (Date.now() - statSync(lock).mtimeMs > STALE_LOCK_MS) unlinkSync(lock);
            } catch { /* someone else removed it */ }
            if (Date.now() > deadline) throw new Error(`${lock}: the state is locked by another process`);
            sleep(25);
        }
    }
    try {
        return fn();
    } finally {
        closeSync(fd);
        try { unlinkSync(lock); } catch { /* already removed */ }
    }
}

export const readState = (main, feature) => readJson(cachePaths(main, feature).state, emptyState(feature));

export function updateState(main, feature, ops, now = new Date().toISOString()) {
    ensureCache(main);
    const { state } = cachePaths(main, feature);
    return withLock(state, () => {
        const next = applyOps(readJson(state, emptyState(feature)), ops, now);
        writeJson(state, next);
        return next;
    });
}

// "Reset my work": state.json → state.<YYYYMMDD-HHMMSS>.bak.json (UTC, from `now`) with an empty state in its
// place; unread outbox batches go away (their notes no longer exist). findings.json, analysis.md, incoming/ and
// export/ stay: that is the agent's work. Returns the backup path (null when there was no state yet), what was
// reset and how many batches were dropped.
export function resetFeatureState(main, feature, now = new Date().toISOString()) {
    const paths = cachePaths(main, feature);
    return withLock(paths.state, () => {
        const before = readJson(paths.state, emptyState(feature));
        let backup = null;
        if (existsSync(paths.state)) {
            const stamp = now.replace(/[-:]/g, '').replace('T', '-').slice(0, 15); // YYYYMMDD-HHMMSS
            backup = join(paths.dir, `state.${stamp}.bak.json`);
            for (let k = 2; existsSync(backup); k++) backup = join(paths.dir, `state.${stamp}-${k}.bak.json`);
            renameSync(paths.state, backup);
        }
        const state = { ...resetState(before), updatedAt: now };
        writeJson(paths.state, state);
        const outbox = existsSync(paths.outbox) ? readdirSync(paths.outbox).filter((f) => f.endsWith('.json')) : [];
        for (const file of outbox) unlinkSync(join(paths.outbox, file));
        return { backup, reset: stateCounts(before), outbox: outbox.length, state };
    });
}

export function updateJson(path, fallback, fn) {
    return withLock(path, () => {
        const next = fn(readJson(path, fallback));
        writeJson(path, next);
        return next;
    });
}

// Settings, weakest first: defaults → the project's specview-config.yml (committed, shared by the team) →
// .specview/config.json (personal, written by `specview.mjs config`). The YAML is flat `key: value` pairs, so a
// regular expression per key is enough and the CLI stays dependency-free.
const SETTINGS = {
    mode: { values: MODES, fallback: 'html' },
    mermaid: { values: MERMAID, fallback: 'cdn' },
    port: { parse: (v) => (/^\d{2,5}$/.test(v) && Number(v) > 0 && Number(v) < 65536 ? Number(v) : null), fallback: DEFAULT_PORT },
};
export const SETTING_KEYS = Object.keys(SETTINGS);

function parseSetting(key, raw) {
    const value = String(raw ?? '').trim();
    const rule = SETTINGS[key];
    if (!rule || !value) return null;
    return rule.parse ? rule.parse(value) : (rule.values.includes(value) ? value : null);
}

export function readConfig(main) {
    const config = Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].fallback]));
    const project = join(main, '.specify', 'extensions', 'specview', 'specview-config.yml');
    const yaml = existsSync(project) ? readFileSync(project, 'utf8') : '';
    const personal = readJson(join(cacheRoot(main), 'config.json'), {});
    for (const key of SETTING_KEYS) {
        const found = new RegExp(`^\\s*${key}:\\s*["']?([^"'#\\s]+)["']?\\s*(?:#.*)?$`, 'm').exec(yaml);
        const value = parseSetting(key, personal[key]) ?? parseSetting(key, found?.[1]);
        if (value !== null) config[key] = value;
    }
    return config;
}

export const readMode = (main) => readConfig(main).mode;

export function writeSetting(main, key, raw) {
    const value = parseSetting(key, raw);
    if (!SETTINGS[key]) throw new Error(`unknown setting: ${key} (known: ${SETTING_KEYS.join(', ')})`);
    if (value === null) throw new Error(`${key}: expected ${SETTINGS[key].values ? SETTINGS[key].values.join(' | ') : 'a port number'}`);
    ensureCache(main);
    const path = join(cacheRoot(main), 'config.json');
    writeJson(path, { ...readJson(path, {}), [key]: value });
    return value;
}
