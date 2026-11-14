#!/usr/bin/env node
// `npm run demo`: serves examples/demo with the reviews and the analysis report a real agent session would have
// left behind, so the page shows findings, enrichments and a checklist straight away.
//   node scripts/dev/demo.mjs [--port 8767] [--seed-only] [--showcase]
// --showcase also resets the demo notes and seeds a finished round trip (a note the agent applied, a draft note,
// two decisions) — the state the README screenshots are taken from.
import { copyFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'examples', 'demo');
process.env.SPECVIEW_ROOT = root;

const { ingestCommand } = await import('../lib/commands.mjs');
const { startServer } = await import('../lib/server.mjs');
const { cachePaths, ensureCache, resetFeatureState, updateState } = await import('../lib/store.mjs');

const FEATURE = '001-team-invites';
const featureDir = join(root, 'specs', FEATURE);
const seed = join(root, 'seed');
const paths = cachePaths(root, FEATURE);

ensureCache(root, FEATURE);
for (const file of readdirSync(seed).filter((f) => f.endsWith('.json'))) copyFileSync(join(seed, file), join(paths.incoming, file));
copyFileSync(join(seed, 'analysis.md'), paths.analysis);
const ingested = ingestCommand(featureDir);
if (!ingested.ok) {
    process.stderr.write(`${JSON.stringify(ingested.errors, null, 1)}\n`);
    process.exit(2);
}

if (process.argv.includes('--showcase')) {
    const { backup } = resetFeatureState(root, FEATURE);
    if (backup) rmSync(backup);
    const at = (minute) => `2026-03-05T09:${String(minute).padStart(2, '0')}:00.000Z`;
    updateState(root, FEATURE, [
        { op: 'upsertNote', note: { id: 'N-1', doc: 'spec.md', block: 'spec:us1', kind: 'comment', text: 'What if the invitee already has an account? Say "signs up or signs in".', anchor: { exact: 'the invitee opens the link and signs up', prefix: '', suffix: '' } } },
        { op: 'decide', finding: 'untestable:FR-009', decision: 'fix', text: '' },
        { op: 'send', batch: 'B-260305-090100' },
    ], at(1));
    updateState(root, FEATURE, [
        { op: 'reply', id: 'N-1', by: 'agent', text: 'Scenario 2 now covers both: an existing account signs in and gets the workspace added (FR-008).', where: ['US1·AS2', 'FR-008'] },
        { op: 'resolve', ids: ['N-1'], status: 'applied', by: 'agent', where: ['US1·AS2'] },
        { op: 'outcome', ids: ['untestable:FR-009'], status: 'applied', by: 'agent', text: 'FR-009: admins are notified within 1 minute.', where: ['FR-009'] },
        { op: 'done', batch: 'B-260305-090100', summary: 'US1·AS2 covers existing accounts; FR-009 has a 1-minute bound.' },
    ], at(4));
    updateState(root, FEATURE, [
        { op: 'upsertNote', note: { id: 'N-2', doc: 'spec.md', block: 'spec:us1', kind: 'comment', text: 'Which roles can be chosen here — is "admin" allowed for a first invite?', anchor: { exact: 'picks a role', prefix: '', suffix: '' } } },
        { op: 'decide', finding: 'implementation-leak:FR-002', decision: 'dismiss', text: 'Single-use is a product requirement, not a mechanism.' },
    ], at(9));
}

if (!process.argv.includes('--seed-only')) {
    const k = process.argv.indexOf('--port');
    const server = await startServer({ main: root, port: k > 0 ? Number(process.argv[k + 1]) : 8767 });
    process.stdout.write(`specview demo\n  http://127.0.0.1:${server.port}/f/${FEATURE}/?wt=main\n`);
}
