# specview

**Review Spec Kit features in the browser — and send your notes straight back to the agent.**

specview is a [Spec Kit](https://github.com/github/spec-kit) extension. It turns a feature's `spec.md`,
`plan.md`, `tasks.md` and everything around them into one linked page you can actually read: select any text
to comment, decide on the problems your agent found, tick checklists — then hand the whole batch back with one
click. The agent edits the markdown and reports, item by item, what it did.

**[Live demo on GitHub Pages](https://artemsky.github.io/speckit-specview/)** · Review Team invites, send a finding to the simulated Claude Code session, and see the spec change.

[![Select “quickly” in FR-009, add a comment, and send the fix to the demo agent. The updated requirement specifies a one-minute deadline.](docs/assets/review-loop.gif)](https://artemsky.github.io/speckit-specview/)

No build, no `npm install`, no account, no telemetry. A local page on `127.0.0.1`, and your markdown stays the
source of truth.

## Why

Spec-driven development moves the hard thinking into documents — and then asks you to review a thousand lines
of markdown in a diff view, and type your feedback into a chat from memory.

- **Specs get skimmed.** A wall of markdown hides the one requirement that says "quickly" with no number.
- **Feedback loses its place.** "In the second scenario of story 3, change…" is slow to write and easy to
  misapply.
- **Nothing remembers.** Which parts did you already read? Which finding did you dismiss last time? What did
  the agent change since?

specview is the review surface that was missing between `/speckit.specify` and `/speckit.implement`.

## What you get

**The documents, readable.** User stories become cards with priorities, acceptance scenarios become
Given / When / Then steps, requirements become rows with MUST / SHOULD chips, clarifications become Q&A cards,
tasks get their ids and `[P]` markers. Diagrams render. `FR-009`, `US1·AS2`, `T014` are links with a preview —
across documents.

**Comments where the problem is.** Select text, write what you think: an edit, a question, a doubt. Notes are
anchored to the quote, not to a line number, so they survive the agent rewriting the paragraph above.

**An agent review you can act on.** After each Spec Kit command the agent leaves a short review per changed
document: a summary and findings with severities — ambiguous, untestable, uncovered, contradicts the
constitution… You decide on each: **Fix**, **Not a problem**, **Later**. A dismissed finding does not come back.

![Findings in the side panel with Fix / Not a problem / Later and the agent's outcome](docs/assets/findings.png)

**A real round trip.** *Send to session* delivers your notes straight into the agent chat that opened the
page — no copy-paste. Where the agent cannot be reached that way, *Copy prompt* gives you a self-contained prompt
with every note's file, line and quote to paste into any agent. The agent applies it and answers each item:
applied, answered, asked back, or rejected with a reason. The page updates live.

**Memory.** What you have read is remembered per block; when a block changes, you see it marked, with a diff.
All of it is shared across git worktrees and survives closing the session.

**More than text, when it helps.** The agent can add diagrams, charts, option comparisons and a feature
dashboard next to the markdown — as a handful of component tags, never as a second source of truth.

![A plan with a decision rendered as a side-by-side comparison](docs/assets/plan.png)

| | |
|---|---|
| ![A feature dashboard with stat tiles and a chart](docs/assets/overview.png) | ![Tasks with ids, parallel markers and story links](docs/assets/tasks.png) |
| ![A checklist you can tick on the page](docs/assets/checklist.png) | ![The analyze report with findings to decide on](docs/assets/analysis.png) |

Light and dark, from the same tokens:

![The same spec in the dark theme](docs/assets/spec-dark.png)

## Quick start

You need a project initialised with Spec Kit and Node 20 or newer.

```bash
specify extension add specview --from https://github.com/artemsky/speckit-specview/archive/refs/tags/v1.0.0.zip
```

Spec Kit asks you to confirm an install from a URL; look at the source first if you like — it is small.

That one command is the whole install. It copies the extension into `.specify/extensions/specview/` and
registers its two commands for the project's agent, in that agent's own format — nothing else to copy by
hand. For example:

| Agent | What appears |
|---|---|
| Claude Code | `.claude/skills/speckit-specview-open/`, `…-apply/` (skills) |
| GitHub Copilot | `.github/skills/speckit-specview-open/`, `…-apply/` (skills) |
| Cursor | `.cursor/skills/speckit-specview-open/`, `…-apply/` (skills) |
| Codex CLI, Antigravity, Amp, Zed | `.agents/skills/…` or `.agents/commands/…` |
| Gemini CLI | `.gemini/commands/speckit.specview.open.toml`, `….apply.toml` |
| opencode, Qwen Code, Kilo Code, Auggie | `.<agent>/commands/speckit.specview.open.md`, `….apply.md` |
| Cline | `.clinerules/workflows/speckit-specview-open.md`, `…-apply.md` |
| Goose, Kiro CLI, Pi | recipes / prompts in the agent's directory |

Checked with Spec Kit 1.2.0 on all 44 built-in integrations (Hermes Agent keeps its skills in
`~/.hermes/skills/`).

> **Several agents in one project.** Spec Kit registers extension commands only for the *default*
> integration. `specify integration use <agent>` moves them to that agent; the others keep the core
> `speckit` commands but not specview's.

Every agent also gets the after-command hooks in `.specify/extensions.yml`; settings live in
`.specify/extensions/specview/specview-config.yml`.

Remove it the same way: `specify extension remove specview`.

Then work as usual. After `/speckit.specify`, `/speckit.plan`, `/speckit.tasks` (and clarify, analyze,
checklist, converge) your agent offers to open the feature in specview. Or ask for it any time:

```text
/speckit.specview.open
```

Read, comment, decide. When you are done, press **Send to session**: the notes go straight into the agent chat
that opened the page, and the agent applies them as soon as it is free. The button appears when the agent session
is connected to the page — today that is Claude Code with the [bridge](bridges/claude-code/README.md). Otherwise
the button is **Copy prompt**: press it and paste the prompt into the agent chat. Either way the agent runs:

```text
/speckit.specview.apply <feature> <batch>
```

> Skill-based integrations such as Claude Code spell commands with dashes: `/speckit-specview-open`,
> `/speckit-specview-apply`. specview detects this and writes the right form into the prompt.

Prefer to look around first? Open any feature without an agent:

```bash
node .specify/extensions/specview/scripts/specview.mjs open
```

### Try the demo

No Spec Kit project at hand? The repository ships one small feature with everything filled in.

```bash
git clone https://github.com/artemsky/speckit-specview && cd speckit-specview
```

```bash
node scripts/dev/demo.mjs
```

## How it works

```text
 1. agent runs a Spec Kit command      ──▶  spec.md / plan.md / tasks.md change
 2. /speckit.specview.open             ──▶  agent writes a small JSON review, the page opens
 3. you read, comment, decide          ──▶  notes and decisions are saved locally
 4. Send to session (or Copy prompt → paste) → /speckit.specview.apply
                                       ──▶  agent edits the markdown, answers, reports each outcome
 5. the page updates; changed blocks are marked "changed since you read it"
```

- **Markdown is the source of truth.** The page renders it and never writes it. Only the agent edits your
  spec, and only from notes you sent.
- **The agent writes data, not HTML.** A review is a few dozen lines of JSON; the kit does the rest. Every
  feature looks the same, and tokens go into substance instead of markup.
- **State is plain JSON** in `.specview/` at the repository root. The directory ignores itself in git.

Details: [architecture](docs/architecture.md).

## Works with

specview is two slash commands and a Node script, so it works wherever Spec Kit does. The commands are
registered for every agent integration your project has installed.

| | |
|---|---|
| **Send to session** — notes go straight into the agent chat | Claude Code, with the [experimental bridge](bridges/claude-code/README.md) |
| Copy prompt → paste (fallback) | every agent |
| Agent opens the page itself | agents that can run shell commands (all the usual ones) |
| Without git, or with git worktrees | yes — one server shows the features of every worktree |

It reads the standard Spec Kit artifacts — spec, plan, tasks, research, data model, quickstart, `contracts/`,
`checklists/` — plus the `/speckit.analyze` report and any other markdown file another extension puts into the
feature directory.

## Private by construction

- The server binds to `127.0.0.1`, checks `Host` on every request and `Origin` on every write.
- Markdown is not trusted: raw HTML is shown as text, the rendered page is sanitised, enrichments are limited
  to a fixed tag list.
- A strict Content Security Policy. The single network request specview can make is loading the pinned
  [mermaid](https://github.com/mermaid-js/mermaid) build from jsDelivr when a page has a diagram —
  `mermaid: off` removes it.
- No telemetry, no accounts, nothing uploaded.

More in [SECURITY.md](SECURITY.md).

## Documentation

- [Getting started](docs/getting-started.md) — install, first review, the round trip
- [Reviewing a feature](docs/reviewing.md) — everything the page can do
- [Configuration](docs/configuration.md) — mode, port, diagrams, hooks, the cache
- [CLI reference](docs/cli.md) — open, export, reset, and the agent's commands
- [Enrichments](references/components.md) — the component catalogue
- [The review rubric](references/review.md) — what the agent looks for
- [Architecture](docs/architecture.md) — how it is built, the HTTP API, writing a bridge
- [FAQ](docs/faq.md)

## Export

```bash
node .specify/extensions/specview/scripts/specview.mjs export 001-team-invites --out review.html
```

One self-contained HTML file — every document, the findings, the charts — with no JavaScript. Attach it to a
pull request or send it to someone who does not have the repository.

## Roadmap

Ideas that are not built yet — issues and pull requests welcome:

- bridges for more agents ("Send to session" without copy-paste);
- a pull-request comment with the review summary;
- threaded discussion between several reviewers;
- localised interface.

## Contributing

`npm install && npm test` — see [CONTRIBUTING.md](CONTRIBUTING.md). The installed extension has no runtime
dependencies, and pull requests keep it that way.

## License

[MIT](LICENSE). Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The review rubric is
adapted from [speckit-tldr](https://github.com/qurore/speckit-tldr).
