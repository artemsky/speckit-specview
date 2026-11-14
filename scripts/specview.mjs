#!/usr/bin/env node
// specview — the HTML view of Spec Kit artifacts: the local server and the CLI the coding agent drives.
// Node standard library only; no install step.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { batchCommand, configCommand, doneCommand, exportCommand, featureUrl, ingestCommand, outcomeCommand, replyCommand, resetCommand, resolveCommand, statusCommand } from './lib/commands.mjs';
import { locateFeature, repoInfo, resolveFeatureArg } from './lib/repo.mjs';
import { startServer } from './lib/server.mjs';
import { readConfig } from './lib/store.mjs';

const USAGE = `specview — review Spec Kit features in the browser

Usage: node specview.mjs <command> [arguments]     <feature> is a feature directory or its name under specs/

For people
  open    <feature>                     start the server if needed and open the feature in the browser
  serve   [--port N]                    run the server in the foreground
  stop                                  stop the background server
  export  <feature> [--out file.html]   write one static, self-contained HTML page of the feature
  reset   <feature>                     reset my notes, decisions and read marks (a backup is kept)
  config  [key [value]]                 show settings, or set a personal one: mode html|markdown, port N, mermaid cdn|off

For the coding agent (all print JSON)
  status  <feature>                     documents, hashes, what to review, enrichment problems
  ingest  <feature>                     accept the reviews from incoming/ (exit 2: errors to fix)
  ensure                                start the server in the background if it is not running
  url     <feature> [--session ID]      the address of the feature page
  batch   <feature> <B-…>               the notes of a batch with their places in the markdown, plus the prompt
  reply   <feature> <N-…> <text> [--where FR-021,US2]
  resolve <feature> applied|answered|asked|rejected <N-…>… [--text …] [--where …]
  outcome <feature> applied|rejected <finding id>… [--text …] [--where …]
  done    <feature> <B-…> <summary>     close the batch (exit 2: notes or fixes still without an answer)

Global options
  --root <dir>    treat <dir> as the project root and skip git detection (also: SPECVIEW_ROOT)
  --port <n>      override the configured port (default 8767)
  --help, --version`;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const k = args.indexOf(name);
    if (k < 0) return fallback;
    const value = args[k + 1];
    args.splice(k, 2);
    return value;
};
const root = flag('--root', undefined);
if (root) process.env.SPECVIEW_ROOT = resolve(root);
const portFlag = flag('--port', undefined);
const [command, ...rest] = args;

// --where "FR-021, US2, Edge Cases" → ['FR-021', 'US2', 'Edge Cases']: the places the agent changed.
const where = () => (flag('--where', '') || '').split(',').map((w) => w.trim()).filter(Boolean);
const print = (data) => process.stdout.write(`${JSON.stringify(data, null, 1)}\n`);
const fail = (message, code = 1) => {
    process.stderr.write(`${message}\n`);
    process.exit(code);
};
const version = () => /^\s*version:\s*["']?([^"'\s]+)/m.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'extension.yml'), 'utf8'))?.[1] ?? 'unknown';

async function health(port) {
    try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(800) });
        const body = res.ok ? await res.json() : null;
        return body?.app === 'specview' ? body : null;
    } catch {
        return null;
    }
}

async function ensure(port) {
    const { main } = repoInfo(process.cwd());
    const running = await health(port);
    if (running && running.main !== main) {
        fail(`port ${port} is taken by the specview server of another project (${running.main}). Stop it there (specview.mjs stop) or pick a port: specview.mjs config port <n>`);
    }
    if (!running) {
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve', '--port', String(port)], { cwd: main, detached: true, stdio: 'ignore', env: process.env });
        child.unref();
        const deadline = Date.now() + 5000;
        while (!(await health(port))) {
            if (Date.now() > deadline) fail(`the server did not start on port ${port} — run "specview.mjs serve" to see why`);
            await new Promise((r) => setTimeout(r, 100));
        }
    }
    return { url: `http://127.0.0.1:${port}/`, started: !running };
}

function openInBrowser(url) {
    const [bin, binArgs] = process.platform === 'darwin' ? ['open', [url]]
        : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
            : ['xdg-open', [url]];
    try {
        spawn(bin, binArgs, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    } catch { /* no opener: the caller still prints the URL */ }
}

try {
    if (!command || command === 'help' || command === '--help' || command === '-h') {
        process.stdout.write(`${USAGE}\n`);
        process.exit(command ? 0 : 1);
    }
    if (command === '--version' || command === 'version') {
        process.stdout.write(`${version()}\n`);
        process.exit(0);
    }
    const main = () => repoInfo(process.cwd()).main;
    const port = () => Number(portFlag ?? readConfig(main()).port);
    const feature = () => resolveFeatureArg(rest[0] ?? fail('a feature is required: its directory or its name under specs/'));
    const pageUrl = (session = '') => {
        const at = locateFeature(feature());
        return featureUrl(at.feature, at.worktree?.id ?? 'main', port(), session);
    };
    switch (command) {
        case 'serve': {
            const server = await startServer({ main: main(), port: port() });
            process.stdout.write(`specview is serving ${main()}\n  http://127.0.0.1:${server.port}/\n`);
            break;
        }
        case 'ensure':
            print(await ensure(port()));
            break;
        case 'stop': {
            const running = await health(port());
            if (running) process.kill(running.pid);
            print({ stopped: !!running });
            break;
        }
        case 'open': {
            const url = rest[0] ? pageUrl() : `http://127.0.0.1:${port()}/`;
            await ensure(port());
            openInBrowser(url);
            print({ url });
            break;
        }
        case 'status':
            print(statusCommand(feature()));
            break;
        case 'ingest': {
            const result = ingestCommand(feature());
            print(result);
            if (!result.ok) process.exit(2);
            break;
        }
        case 'batch':
            print(batchCommand(feature(), rest[1] ?? fail('a batch id is required (B-…)')));
            break;
        case 'reply': {
            const places = where();
            replyCommand(feature(), rest[1] ?? fail('a note id is required (N-…)'), args.slice(3).join(' '), { where: places });
            print({ ok: true });
            break;
        }
        case 'resolve':
        case 'outcome': {
            const text = flag('--text', undefined);
            const places = where();
            (command === 'resolve' ? resolveCommand : outcomeCommand)(feature(), args.slice(3), rest[1], { text, where: places });
            print({ ok: true });
            break;
        }
        case 'done': {
            const result = doneCommand(feature(), rest[1] ?? fail('a batch id is required (B-…)'), args.slice(3).join(' '));
            print(result);
            if (!result.ok) process.exit(2);
            break;
        }
        case 'reset':
            print(resetCommand(feature()));
            break;
        case 'url':
            // The session that opens the viewer: "Send to session" delivers the batch to it.
            print({ url: pageUrl(flag('--session', process.env.CLAUDE_CODE_SESSION_ID || '')) });
            break;
        case 'export': {
            const out = flag('--out', null);
            print(exportCommand(feature(), { out }));
            break;
        }
        case 'config':
            print(configCommand(process.cwd(), rest[0], rest[1]));
            break;
        default:
            fail(`unknown command: ${command}\n\n${USAGE}`);
    }
} catch (e) {
    fail(e.message);
}
