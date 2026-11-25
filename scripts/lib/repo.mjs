// Where things live: the main checkout (its .specview cache is shared by every worktree), the worktrees with their
// specs/, and a feature's directory. Works without git too: then the project root is the only "worktree".
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const single = (root) => ({ main: root, worktrees: [{ id: 'main', path: root, branch: null }], git: false });
const SPEC_DOCS = ['spec.md', 'plan.md', 'tasks.md'];
const isFeatureDir = (dir) => SPEC_DOCS.some((doc) => existsSync(join(dir, doc)));

// Two spellings of one directory: symlinks, letter case on Windows, and its 8.3 short names (RUNNER~1) that git
// expands while the temp directory and cwd keep them.
const canonical = (path) => {
    try {
        return realpathSync.native(path);
    } catch {
        return resolve(path);
    }
};

// The nearest ancestor that looks like a Spec Kit project (has .specify/ or specs/); the start itself otherwise.
function projectRoot(start) {
    for (let dir = resolve(start); ; dir = dirname(dir)) {
        if (existsSync(join(dir, '.specify')) || existsSync(join(dir, 'specs'))) return dir;
        if (dirname(dir) === dir) return resolve(start);
    }
}

// {main, worktrees: [{id, path, branch}], git}. The main checkout's id is `main`, every other worktree is named
// after its directory. SPECVIEW_ROOT pins the project root and skips git (demo, tests, vendored checkouts).
export function repoInfo(cwd) {
    if (process.env.SPECVIEW_ROOT) return single(resolve(process.env.SPECVIEW_ROOT));
    const start = existsSync(cwd) ? cwd : dirname(cwd);
    let common;
    let list;
    try {
        common = resolve(start, git(start, ['rev-parse', '--git-common-dir']));
        list = git(start, ['worktree', 'list', '--porcelain']);
    } catch {
        return single(projectRoot(start));
    }
    const main = dirname(common);
    const mainCanonical = canonical(main);
    const worktrees = [];
    for (const chunk of list.split('\n\n')) {
        const path = /^worktree (.+)$/m.exec(chunk)?.[1];
        if (!path) continue;
        const branch = /^branch refs\/heads\/(.+)$/m.exec(chunk)?.[1] ?? null;
        const isMain = canonical(path) === mainCanonical;
        worktrees.push({ id: isMain ? 'main' : basename(path), path: isMain ? main : resolve(path), branch });
    }
    if (!worktrees.some((w) => w.id === 'main')) worktrees.unshift({ id: 'main', path: main, branch: null });
    return { main, worktrees, git: true };
}

// A feature by its directory: {main, worktree, worktrees, feature, dir}.
export function locateFeature(featureDir) {
    const dir = resolve(featureDir);
    const info = repoInfo(dir);
    const worktree = info.worktrees
        .filter((w) => dir === w.path || dir.startsWith(w.path + sep))
        .sort((a, b) => b.path.length - a.path.length)[0];
    return { main: info.main, worktree, worktrees: info.worktrees, feature: basename(dir), dir };
}

// Every feature of every worktree, newest first: [{feature, worktree, branch, dir, mtime}]. A feature is any
// directory under specs/ that holds a spec, a plan or tasks — whatever the branch-naming convention is.
export function listFeatures(worktrees) {
    const features = [];
    for (const worktree of worktrees) {
        const specs = join(worktree.path, 'specs');
        if (!existsSync(specs)) continue;
        for (const name of readdirSync(specs)) {
            const dir = join(specs, name);
            if (name.startsWith('.') || !statSync(dir).isDirectory()) continue;
            const docs = SPEC_DOCS.filter((d) => existsSync(join(dir, d)));
            if (!docs.length) continue;
            const mtime = Math.max(...docs.map((d) => statSync(join(dir, d)).mtimeMs));
            features.push({ feature: name, worktree: worktree.id, branch: worktree.branch, dir, mtime });
        }
    }
    return features.sort((a, b) => b.mtime - a.mtime);
}

// The feature directory from a CLI argument: a path to it, or its name (`001-team-invites`) — then the worktree
// the caller stands in is searched first, the rest after it.
export function resolveFeatureArg(arg, cwd = process.cwd()) {
    const asPath = resolve(cwd, arg);
    if (isFeatureDir(asPath)) return asPath;
    const { worktrees } = repoInfo(cwd);
    const here = resolve(cwd);
    const ordered = [...worktrees].sort((a, b) => Number(here.startsWith(b.path)) - Number(here.startsWith(a.path)) || b.path.length - a.path.length);
    for (const worktree of ordered) {
        const dir = join(worktree.path, 'specs', arg);
        if (existsSync(dir)) return dir;
    }
    throw new Error(`feature ${arg} not found: neither a path to a feature directory nor a name under specs/ of any worktree`);
}

// The slash command that applies a batch, spelled the way the project's agent integration invokes commands:
// `/speckit-specview-apply` for skill-based integrations (invoke_separator "-"), `/speckit.specview.apply` otherwise.
export function applyCommand(root) {
    try {
        const data = JSON.parse(readFileSync(join(root, '.specify', 'integration.json'), 'utf8'));
        const name = data.integration || data.default_integration;
        const separator = data.integration_settings?.[name]?.invoke_separator;
        if (separator === '-') return '/speckit-specview-apply';
    } catch { /* no integration file: the dotted form is the Spec Kit default */ }
    return '/speckit.specview.apply';
}

export const relativeTo = (root, path) => relative(root, path).split(sep).join('/');
