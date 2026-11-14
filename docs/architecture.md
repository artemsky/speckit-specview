# Architecture

specview is three small things that share one cache directory.

```text
            writes markdown, reviews (JSON), enrichments
 ┌────────────┐      CLI: status · ingest · batch · reply · resolve · outcome · done
 │coding agent│─────────────────────────────────────────────┐
 └────────────┘                                             ▼
       ▲                                     ┌──────────────────────────────┐
       │ "Copy prompt" / "Send to session"   │ .specview/<feature>/         │
       │                                     │  state.json    (the human's) │
 ┌────────────┐   HTTP on 127.0.0.1          │  findings.json (the agent's) │
 │  browser   │◀──────────────▶ server ─────▶│  incoming/ outbox/ export/   │
 │  (the kit) │   SSE: "something changed"   └──────────────────────────────┘
 └────────────┘                     │ reads
                                    ▼
                        specs/<feature>/*.md, views/*.view.html
```

## Principles

1. **Markdown is the source of truth.** The page is a rendering. The viewer never writes a spec; only the
   agent does, and only from notes a human sent.
2. **The agent writes data, not presentation.** A review is a small JSON; an enrichment is a handful of
   component tags. HTML, styles and scripts belong to the kit, so every feature looks the same and the agent
   spends tokens on substance.
3. **State survives everything.** Notes are anchored to quoted text, not to line numbers, and are re-anchored
   when the markdown changes. Finding ids are derived from *what* and *where* (`<flag>:<at>`), so a decision
   sticks across reviews.
4. **No install, no build.** The server and CLI use the Node standard library. Browser libraries are vendored
   as single ES modules in `kit/vendor/` and imported by relative path — the same files run in Node for the
   export and the tests.

## Layout

```text
extension.yml            the Spec Kit manifest: two commands, seven optional hooks, one config file
commands/                the two slash commands (instructions for the agent)
references/              what the agent reads on demand: the review rubric, the component catalogue
scripts/
├── specview.mjs         CLI entry point
└── lib/
    ├── repo.mjs         project root, git worktrees, features
    ├── docs.mjs         which documents a feature has, in reading order
    ├── store.mjs        the cache: atomic, locked JSON writes; settings
    ├── commands.mjs     the CLI commands as functions
    └── server.mjs       HTTP server, server-sent events, guards
kit/
├── index.html           the only page
├── kit.css              all styles; light and dark from the same tokens
├── vendor/              marked, DOMPurify, Alpine.js, highlight.js (+ licences)
└── src/
    ├── core/            pure logic, no DOM: blocks, anchors, state, findings, lint, prompt, delta, views
    ├── render/          markdown and blocks → HTML strings; charts → SVG strings
    └── ui/              the Alpine app, custom elements, selection and highlights
```

`core/` and `render/` have no DOM dependency, which is why the same code powers the page, the static export,
the CLI and the unit tests.

## How a document becomes a page

1. `core/blocks.js` splits the markdown into **blocks** (a heading and what is under it, a user story, a
   requirement list…) made of **units** (a paragraph, a list item, a table, a fence). Each block gets a stable
   id from its document and heading — `spec:us1`, `plan:key-decisions` — and an index of the
   reference ids defined in it (`FR-001`, `US1·AS2`, `T014`).
2. `render/adapters.js` turns each block into HTML by its kind: story card, scenario, requirement row,
   clarification card, checklist item, status table, file tree, callout, diagram, code.
3. `render/md.js` renders the remaining markdown with marked, turning ids into links and escaping raw HTML.
4. `ui/model.js` assembles everything the page shows: documents, blocks, findings from three sources (agent
   review, kit lint, analysis report), enrichments in their positions, notes.
5. In the browser the result goes through DOMPurify before it reaches the DOM.

## State

`state.json` changes only through **operations** (`core/state.js`): `upsertNote`, `decide`, `check`,
`markRead`, `send`, `reply`, `resolve`, `outcome`, `done`, `ack`… Both the page (over HTTP) and the agent's CLI
apply operations to the same file, under a file lock, with atomic replace. Unknown operations are rejected.

A **batch** (`B-YYMMDD-HHMMSS`) is what "send" creates: the notes, decisions and ticks that were pending at
that moment. The prompt built for it (`core/prompt.js`) is self-contained — ids, `file:line`, the quote, the
human's text — so any agent can act on it even without the CLI.

## HTTP API

All on `127.0.0.1`, JSON unless noted. `Host` is checked on every request, `Origin` on every write.

| Method and path | Purpose |
|---|---|
| `GET /api/health` | `{ ok, app: "specview", pid, main }` |
| `GET /api/features` | features of every worktree, newest first |
| `GET /api/feature/<feature>?wt=<worktree>` | documents (markdown text), enrichments, findings, state |
| `GET /api/events?feature=&wt=` | server-sent events: `change` when a document or the cache changes |
| `POST /api/state/<feature>/ops` | `{ ops: [...] }` → the new state |
| `POST /api/send/<feature>` | `{ wt, session? }` → `{ batch, prompt, short, state }`; with `session`, also queues the batch for a bridge |
| `POST /api/reset/<feature>` | "Reset my work" |
| `GET /api/lib/mermaid.js` | an ES module: the pinned CDN build re-exported, or `null` when `mermaid: off` |
| `POST /api/sessions`, `GET /api/sessions` | a bridge registers a live agent session; the page lists them |
| `GET /api/outbox?session=<id>`, `POST /api/outbox/ack` | a bridge collects and acknowledges its batches |

### The bridge protocol

A bridge lets "Send to session" start a turn in a running agent session. It is three calls, repeated every few
seconds from inside the session:

1. `POST /api/sessions` `{ id, cwd, title }` — "I am alive" (the server forgets a session after 20 seconds).
2. `GET /api/outbox?session=<id>` → `[{ feature, wt, batch, text, target, createdAt }]`.
3. For each item: `POST /api/outbox/ack` `{ feature, batch, session }`, then run `text` — the apply command
   with its arguments — as the session's next turn.

`bridges/claude-code/` is a reference implementation.
