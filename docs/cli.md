# CLI reference

Everything specview does outside the browser goes through one script. It needs Node 20 or newer and nothing
else — no `npm install`.

```bash
node .specify/extensions/specview/scripts/specview.mjs <command> [arguments]
```

`<feature>` is a feature directory (`specs/001-team-invites`) or just its name (`001-team-invites`). With git
worktrees, the worktree you stand in is searched first.

A shell alias saves typing:

```bash
alias specview='node .specify/extensions/specview/scripts/specview.mjs'
```

## For people

| Command | What it does |
|---|---|
| `open [<feature>]` | starts the server if it is not running and opens the feature (or the feature list) in your browser |
| `serve [--port N]` | runs the server in the foreground — useful to see why it does not start |
| `stop` | stops the background server |
| `export <feature> [--out file.html]` | writes one static, self-contained HTML page: every document, the findings, the enrichments, charts drawn as SVG; no JavaScript. Default path: `.specview/<feature>/export/<feature>.html` |
| `reset <feature>` | resets *your* notes, decisions, ticks and read marks. The old state is kept as `.specview/<feature>/state.<UTC time>.bak.json`; the agent's reviews stay |
| `config` | prints the effective settings |
| `config <key> <value>` | stores a personal setting in `.specview/config.json` — see [configuration](configuration.md) |

## For the coding agent

These print JSON and are what the two slash commands run. You rarely type them yourself, but they are handy
for scripting and for agents without slash commands.

| Command | What it does | Exit code 2 |
|---|---|---|
| `status <feature>` | documents with hashes, which ones need a review (`stale`), the previous findings with your decisions, where to put review files (`incoming`), enrichment errors (`views`) | — |
| `ingest <feature>` | accepts the review files from `incoming/` | a review is invalid; the errors are in the output |
| `ensure` | starts the server in the background if it is not running | — |
| `url <feature> [--session ID]` | the address of the feature page | — |
| `batch <feature> <B-…>` | the notes of a batch with their current file and line, decisions on findings, checklist ticks, and the batch as a readable prompt | — |
| `reply <feature> <N-…> <text> [--where FR-021,US2]` | the agent's answer in a note's thread | — |
| `resolve <feature> applied\|answered\|asked\|rejected <N-…>… [--text …] [--where …]` | sets the status of notes | — |
| `outcome <feature> applied\|rejected <finding id>… [--text …] [--where …]` | reports what happened to a "Fix" decision | — |
| `done <feature> <B-…> <summary>` | closes the batch | notes still without a status or fixes without an outcome; they are listed |

`--where` takes a comma-separated list of ids (`FR-021`, `US2·AS3`, `T014`) or section names
(`Edge Cases`) that were changed; the page turns them into links.

## Global options

| Option | Meaning |
|---|---|
| `--root <dir>` | treat `<dir>` as the project root and skip git detection (also the `SPECVIEW_ROOT` environment variable) |
| `--port <n>` | override the configured port for this call |
| `--help`, `--version` | |

## Without slash commands

The two slash commands are thin: they tell the agent which of the commands above to run. An agent that has no
slash commands can be told the same in plain words —

> Review the feature with specview: follow `.specify/extensions/specview/commands/open.md`.

and, after pasting the prompt from the page —

> Apply this specview batch: follow `.specify/extensions/specview/commands/apply.md`.
