# Configuration

specview works with no configuration. Three settings exist.

| Key | Values | Default | What it changes |
|---|---|---|---|
| `mode` | `html`, `markdown` | `html` | `markdown` turns the view off without uninstalling: the open command prints the markdown paths and stops, no review, no server |
| `port` | a port number | `8767` | where the local server listens (always on `127.0.0.1`) |
| `mermaid` | `cdn`, `off` | `cdn` | `cdn` loads the mermaid library from jsDelivr (pinned version) the first time a page shows a diagram; `off` never touches the network and shows diagrams as their source |

## Where settings live

From weakest to strongest:

1. **Defaults.**
2. **The project file**, shared by the team — commit it:
   `.specify/extensions/specview/specview-config.yml` (created on install from `config-template.yml`).
3. **Your personal override**, never committed — `.specview/config.json`, written by:

   ```bash
   node .specify/extensions/specview/scripts/specview.mjs config mode markdown
   ```

   ```bash
   node .specify/extensions/specview/scripts/specview.mjs config
   ```

   The second form prints what is in effect.

## Hooks

After `specify`, `clarify`, `plan`, `tasks`, `analyze`, `checklist` and `converge`, Spec Kit offers to run
`/speckit.specview.open`. Every hook is optional — the agent asks first.

- **Always open, never ask:** in `.specify/extensions.yml` set `optional: false` on the specview entries you want
  automatic.
- **Never offer:** set `enabled: false` on an entry, or switch the whole extension off with `mode: markdown`.
- **Disable temporarily:** `specify extension disable specview`.

## The cache

Notes, decisions, read marks, checklist ticks, the agent's reviews and exports live in `.specview/` at the
root of the repository — of the *main checkout* when you use git worktrees, so every worktree and branch sees
the same notes. The directory contains its own `.gitignore`; you do not have to touch the project's.

```text
.specview/
├── config.json                 personal settings
└── 001-team-invites/
    ├── state.json              your notes, decisions, ticks, read marks, batches
    ├── state.<time>.bak.json   kept by "Reset my work"
    ├── findings.json           the agent's accepted reviews
    ├── incoming/               review files waiting for `ingest`
    ├── outbox/                 batches waiting for a session bridge
    ├── analysis.md             the saved /speckit.analyze report
    └── export/                 static pages
```

Deleting `.specview/` is always safe: your specs are untouched; you lose notes and read marks.

## Two projects at once

One server serves one repository. If you work in two repositories at the same time, give the second another
port — in its `specview-config.yml` or personally with `config port 8768`. `ensure` tells you when the port is
taken by another project's server.
