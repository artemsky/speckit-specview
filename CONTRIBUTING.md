# Contributing

Thanks for looking under the hood. specview is small on purpose; the rules below keep it that way.

## Set up

```bash
git clone https://github.com/OWNER/spec-kit-specview && cd spec-kit-specview
```

```bash
npm install
```

```bash
npm test
```

```bash
npm run demo
```

`npm install` is for development only (vitest, jsdom, esbuild and the libraries that get vendored). The demo
serves `examples/demo/` with a seeded agent review on <http://127.0.0.1:8767/>.

To try your checkout inside a real Spec Kit project:

```bash
specify extension add --dev /path/to/spec-kit-specview
```

## Ground rules

1. **No runtime dependencies.** The installed extension runs on the Node standard library and the files in
   `kit/vendor/`. A new library has to earn its place and be vendored (`scripts/dev/vendor.mjs`, then
   `npm run vendor`); CI checks that `kit/vendor/` matches `package.json`.
2. **The page never writes markdown.** Markdown changes go through the agent, from a batch.
3. **The agent writes data, not presentation.** No HTML, CSS or scripts in reviews; enrichments are component
   tags from the catalogue only.
4. **Follow the stock Spec Kit templates.** Parsing lives in `kit/src/core/blocks.js`; when you teach it a new
   convention, add the fragment to a fixture and a test next to it.
5. **`core/` and `render/` stay DOM-free.** They run in Node for the export, the CLI and the tests.
6. **State is append-friendly and stable.** Identifiers stored in `state.json` do not change meaning; new
   behaviour is a new operation in `kit/src/core/state.js` with a test.
7. **Security checks have tests.** Anything that takes a name or a path from a request gets a test that tries
   to escape with it (`tests/server.test.js` has the pattern).

## Where things are

See [docs/architecture.md](docs/architecture.md). In short: `scripts/` is the CLI and the server, `kit/src/core`
is logic, `kit/src/render` turns blocks into HTML strings, `kit/src/ui` is the browser app, `commands/` and
`references/` are what the agent reads.

## Adding a component

1. Add the tag to `COMPONENTS` in `kit/src/core/views.js` (the lint rejects unknown tags).
2. Style it in `kit/kit.css` with the existing tokens — it must work in light and dark.
3. If it needs behaviour, define the custom element in `kit/src/ui/components.js`; if it can be drawn as a
   string, put the drawing in `kit/src/render/` so the static export gets it too.
4. Document it in `references/components.md` — that file is what the agent reads.
5. Use it in `examples/demo/` and add a test.

## Pull requests

- One change per pull request, with a test.
- `npm test` green; a screenshot for anything visible.
- Update `CHANGELOG.md` under an "Unreleased" heading and the docs that describe the behaviour.
- Design conventions for the interface are in [references/design.md](references/design.md).

## Releasing (maintainers)

1. Set the version in `extension.yml` and `package.json`; move "Unreleased" in `CHANGELOG.md` under it.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` — the release workflow tests, publishes the GitHub release with
   the changelog section and prints the archive URL and its SHA-256.
3. File an [Extension Submission](https://github.com/github/spec-kit/issues/new?template=extension_submission.yml)
   issue in `github/spec-kit` with the new version and download URL (say it is an update).
