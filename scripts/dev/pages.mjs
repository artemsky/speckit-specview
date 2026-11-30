// Assemble the public demo entirely from checked-in examples (never the local .specview cache).
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildBlocks, indexRefs } from '../../kit/src/core/blocks.js';
import { ingestDoc, validateReview } from '../../kit/src/core/findings.js';
import { viewsOf } from '../lib/commands.mjs';
import { docHash, listDocs } from '../lib/docs.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const demo = join(repo, 'examples/demo');
const pages = join(demo, 'pages');
const out = join(repo, 'dist');
const feature = '001-team-invites';
const dir = join(demo, 'specs', feature);
const seed = join(demo, 'seed');
const read = (file) => readFileSync(file, 'utf8');
const docs = listDocs(dir, seed).map(({ doc, path, key, reviewable }) => {
    const text = read(path);
    return { doc, key, text, reviewable, hash: docHash(text) };
});
const findings = { v: 1, docs: {} };
for (const doc of docs.filter((d) => d.reviewable)) {
    const review = JSON.parse(read(join(seed, doc.doc + '.json')));
    const errors = validateReview(review);
    if (errors.length) throw new Error(errors.join('\n'));
    findings.docs[doc.doc] = ingestDoc(null, review, { docHash: doc.hash, now: '2026-03-05T09:00:00Z' });
}
const indexed = docs.map(({ doc, text, key }) => {
    const blocks = buildBlocks(text, key);
    return { doc, blocks, refs: indexRefs(blocks) };
});
const views = viewsOf({ dir, docs: indexed }).map((view) => {
    if (view.errors.length) throw new Error(`${view.file}: ${view.errors.join(', ')}`);
    return { ...view, html: read(join(dir, view.file)) };
});

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'feature.json'), JSON.stringify({ feature, branch: feature, worktree: 'main', worktreePath: '/demo', docs, views, findings }));
for (const file of ['index.html', 'workspace.css']) cpSync(join(pages, file), join(out, file));
cpSync(join(repo, 'kit/kit.css'), join(out, 'kit.css'));
cpSync(join(repo, 'kit/vendor/licenses'), join(out, 'licenses'), { recursive: true });
cpSync(join(repo, 'node_modules/mermaid/LICENSE'), join(out, 'licenses/mermaid.txt'));
cpSync(join(repo, 'LICENSE'), join(out, 'licenses/specview.txt'));
const mermaid = join(repo, 'node_modules/mermaid/dist');
mkdirSync(join(out, 'mermaid'), { recursive: true });
cpSync(join(mermaid, 'mermaid.esm.min.mjs'), join(out, 'mermaid/mermaid.esm.min.mjs'));
cpSync(join(mermaid, 'chunks/mermaid.esm.min'), join(out, 'mermaid/chunks/mermaid.esm.min'), {
    recursive: true, filter: (path) => !path.endsWith('.map'),
});
const viewer = read(join(repo, 'kit/index.html'))
    .replace('href="/kit/kit.css"', 'href="./kit.css"')
    .replace('<script type="module" src="/kit/src/ui/start.js">', '<script type="importmap">{"imports":{"/api/lib/mermaid.js":"./mermaid/mermaid.esm.min.mjs"}}</script>\n    <script type="module" src="./viewer.js">');
writeFileSync(join(out, 'viewer.html'), viewer);
await build({
    entryPoints: ['workspace', 'viewer'].map((name) => join(pages, name + '.js')),
    outdir: out, bundle: true, format: 'esm', target: 'es2022', external: ['/api/lib/mermaid.js'],
});
console.log('Built the SpecView demo in dist/');
