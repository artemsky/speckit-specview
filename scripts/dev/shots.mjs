#!/usr/bin/env node
// Regenerates the README screenshots in docs/assets/ from the demo project.
//   node scripts/dev/shots.mjs            (CHROME=/path/to/chrome to pick the browser)
// Drives a headless Chrome over the DevTools protocol with Node's built-in WebSocket — no dependencies. A page
// with an open event stream never finishes "loading", so the script waits for the app to render instead.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = join(repo, 'examples', 'demo');
const out = join(repo, 'docs', 'assets');
const FEATURE = '001-team-invites';
const PORT = 8799;
const DEBUG_PORT = 9339;
process.env.SPECVIEW_ROOT = root;
// The reviewer shown in the screenshots: git reads this instead of the maintainer's own user.name.
Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Sam Rivera' });

const chrome = process.env.CHROME || [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((bin) => existsSync(bin));
if (!chrome) throw new Error('No Chrome found — set CHROME=/path/to/chrome');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (args) => new Promise((resolve, reject) => spawn(process.execPath, args, { stdio: 'inherit' }).on('exit', (code) => (code ? reject(new Error(`exit ${code}`)) : resolve())));

await run([join(repo, 'scripts', 'dev', 'demo.mjs'), '--seed-only', '--showcase']);
const { startServer } = await import('../lib/server.mjs');
const server = await startServer({ main: root, port: PORT });
const profile = mkdtempSync(join(tmpdir(), 'specview-shots-'));
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

async function connect() {
    for (let k = 0; k < 50; k++) {
        try {
            const pages = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
            const page = pages.find((p) => p.type === 'page');
            if (page) return page.webSocketDebuggerUrl;
        } catch { /* Chrome is still starting */ }
        await sleep(200);
    }
    throw new Error('Chrome did not open its debugging port');
}

const socket = new WebSocket(await connect());
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let seq = 0;
const waiting = new Map();
socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
        const { resolve, reject } = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
};
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;

const base = `http://127.0.0.1:${PORT}/f/${FEATURE}/?wt=main`;
// [file, url, width, height, colour scheme, script to run once the page has rendered]
const SHOTS = [
    ['spec', `${base}#ref=US1`, 1440, 900, 'light', ''],
    ['spec-dark', `${base}#ref=US1`, 1440, 900, 'dark', ''],
    ['findings', `${base}#doc=spec.md`, 1440, 900, 'light', "[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('Findings'))?.click()"],
    ['overview', `${base}#doc=overview`, 1440, 900, 'light', ''],
    ['plan', `${base}#doc=plan.md`, 1440, 900, 'light', "document.querySelector('sv-compare')?.scrollIntoView({ block: 'center' })"],
    ['tasks', `${base}#doc=tasks.md`, 1440, 900, 'light', ''],
    ['checklist', `${base}#doc=checklists/requirements.md`, 1440, 900, 'light', ''],
    ['analysis', `${base}#doc=analysis.md`, 1440, 900, 'light', ''],
];

mkdirSync(out, { recursive: true });
try {
    for (const [name, url, width, height, scheme, script] of SHOTS) {
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false });
        await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
        await cdp('Page.navigate', { url: 'about:blank' });
        await cdp('Page.navigate', { url });
        for (let k = 0; k < 60 && !(await evaluate("!!document.querySelector('.sv-doc') && !document.querySelector('sv-diagram:not([data-ready]):not(.is-fallback)')")); k++) await sleep(250);
        await sleep(900);
        if (script) {
            await evaluate(script);
            await sleep(700);
        }
        const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
        process.stdout.write(`docs/assets/${name}.png\n`);
    }
} finally {
    socket.close();
    browser.kill();
    await server.close();
    await run([join(repo, 'scripts', 'dev', 'demo.mjs'), '--seed-only', '--showcase']);
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
}
