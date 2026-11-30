# Demo project

A tiny Spec Kit project with one feature, **Team invites**, used by the specview demo, screenshots and
end-to-end checks. It has every artifact specview understands: spec, plan, tasks, research, data model,
quickstart, a contract, a checklist, three enrichments and — in `seed/` — the agent reviews and the analysis
report that a real session would have produced.

From the repository root:

```bash
npm run demo
```

The demo copies `seed/` into the local cache (`examples/demo/.specview/`, ignored by git), then serves the
project on <http://127.0.0.1:8767/>.

## GitHub Pages demo

The [interactive demo](https://artemsky.github.io/speckit-specview/) opens the feature alongside a simulated
Claude Code session. Choose **Review FR-009**, **Fix**, then **Send to session** to see the change in both
the requirement and its acceptance scenario. **Session history** links to each stage. Changes survive a
refresh in the same browser tab. **Restart demo** restores the original session.

To preview the published version locally, run these commands from the repository root:

```bash
npm ci
npm run demo:build
python3 -m http.server 8080 --directory dist
```

Open <http://localhost:8080/>. The static build includes the viewer, documents and diagram renderer.
Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The Interactive demo workflow
checks pull requests and publishes from `main` after a push or manual run.
