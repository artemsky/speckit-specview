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
