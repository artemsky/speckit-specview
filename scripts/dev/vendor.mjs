#!/usr/bin/env node
// Rebuilds kit/vendor/ from the pinned devDependencies. The vendored files are committed, so an installed
// extension needs neither `npm install` nor a build step: the kit imports them by relative path, in the browser
// and in Node alike. Run after bumping a version in package.json: `npm run vendor`.
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = join(root, 'kit', 'vendor');
const version = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;

// Languages a spec, plan or contract is likely to quote. Add one here and re-run `npm run vendor`.
const LANGUAGES = [
    'bash', 'c', 'cpp', 'csharp', 'css', 'diff', 'dockerfile', 'go', 'graphql', 'http', 'ini', 'java', 'javascript', 'json',
    'kotlin', 'markdown', 'php', 'python', 'ruby', 'rust', 'shell', 'sql', 'swift', 'typescript', 'xml', 'yaml',
];
const highlightEntry = [
    "import hljs from 'highlight.js/lib/core';",
    ...LANGUAGES.map((lang, k) => `import l${k} from 'highlight.js/lib/languages/${lang}';`),
    ...LANGUAGES.map((lang, k) => `hljs.registerLanguage('${lang}', l${k});`),
    'export default hljs;',
].join('\n');

const MIT = (holder) => `MIT License

${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const LIBS = [
    { file: 'marked.js', pkg: 'marked', license: 'MIT', entry: "export * from 'marked';" },
    { file: 'dompurify.js', pkg: 'dompurify', license: 'Apache-2.0 OR MPL-2.0', entry: "export { default } from 'dompurify';" },
    { file: 'alpine.js', pkg: 'alpinejs', license: 'MIT', entry: "export { default } from 'alpinejs';", licenseText: MIT('Copyright © 2019-2021 Caleb Porzio and contributors') },
    { file: 'highlight.js', pkg: 'highlight.js', license: 'BSD-3-Clause', entry: highlightEntry },
];

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'licenses'), { recursive: true });
const manifest = {};
for (const lib of LIBS) {
    await build({
        stdin: { contents: lib.entry, resolveDir: root, loader: 'js' },
        outfile: join(out, lib.file),
        bundle: true,
        format: 'esm',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        target: 'es2022',
        minify: true,
        legalComments: 'none',
        banner: { js: `/*! ${lib.pkg} ${version(lib.pkg)} | ${lib.license} | vendored by scripts/dev/vendor.mjs — do not edit */` },
        logLevel: 'warning',
    });
    // Every licence asks for its text to travel with the code. A package that ships no licence file gets the
    // standard text of its declared licence with the copyright line from its repository.
    const pkgDir = join(root, 'node_modules', lib.pkg);
    const shipped = readdirSync(pkgDir).filter((f) => /^licen[cs]e/i.test(f)).sort();
    const text = shipped.length ? shipped.map((f) => readFileSync(join(pkgDir, f), 'utf8').trim()).join('\n\n' + '-'.repeat(78) + '\n\n') : lib.licenseText;
    if (!text) throw new Error(`${lib.pkg}: no licence file in the package and no licenseText in LIBS`);
    const licenceFile = `licenses/${lib.pkg}.txt`;
    writeFileSync(join(out, licenceFile), `${text}\n`);
    manifest[lib.pkg] = { version: version(lib.pkg), license: lib.license, file: `kit/vendor/${lib.file}`, licenseText: `kit/vendor/${licenceFile}` };
}
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
