// A feature's documents in reading order: the well-known Spec Kit artifacts first, then contracts/ and
// checklists/, then any other markdown in the feature directory (other extensions write their reports there),
// and last the /speckit.analyze report, which lives in the cache because Spec Kit does not save it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, norm } from '../../kit/src/core/hash.js';

const MAIN = ['spec.md', 'plan.md', 'tasks.md', 'research.md', 'data-model.md', 'quickstart.md'];
const FOLDERS = ['contracts', 'checklists'];
export const ANALYSIS = 'analysis.md';
export const REVIEWABLE = new Set(['spec.md', 'plan.md', 'tasks.md']);

// Block-id prefix and enrichment file name: spec.md → spec, contracts/api.md → contracts-api.
export const docKey = (doc) => doc.replace(/\.md$/, '').replace(/\//g, '-');
export const viewFile = (doc) => `views/${docKey(doc)}.view.html`;

const listMd = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md') && !f.startsWith('.')).sort() : []);

// [{doc, path, key, source: feature|cache, reviewable}]
export function listDocs(featureDir, cacheDir) {
    const docs = [];
    const add = (doc, path, source = 'feature') => docs.push({ doc, path, key: docKey(doc), source, reviewable: REVIEWABLE.has(doc) });
    for (const doc of MAIN) if (existsSync(join(featureDir, doc))) add(doc, join(featureDir, doc));
    for (const folder of FOLDERS) for (const file of listMd(join(featureDir, folder))) add(`${folder}/${file}`, join(featureDir, folder, file));
    // analysis.md in the feature directory would collide with the cached report: the cached one wins.
    for (const file of listMd(featureDir)) if (!MAIN.includes(file) && file !== ANALYSIS) add(file, join(featureDir, file));
    if (cacheDir && existsSync(join(cacheDir, ANALYSIS))) add(ANALYSIS, join(cacheDir, ANALYSIS), 'cache');
    return docs;
}

export const readDoc = (path) => readFileSync(path, 'utf8');
export const docHash = (text) => digest(norm(text));
