# Changelog

All notable changes to specview are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-13

First public release.

### Added

- **One linked page per feature.** spec, plan, tasks, research, data model, quickstart, contracts, checklists,
  the analysis report and any other markdown in the feature directory, rendered from the markdown with the
  Spec Kit conventions understood: story cards, Given / When / Then scenarios, requirement rows, clarification
  cards, status tables, file trees, callouts, diagrams.
- **Cross-document references.** `FR-031`, `SC-002`, `US3·AS2`, `T012`, `CHK007` become links with a preview
  of the definition, across documents.
- **Inline comments.** Select text, write a note; notes survive edits of the markdown by re-anchoring to the
  quote, and are flagged when the quote is gone.
- **Agent review.** The coding agent leaves a short JSON review per changed document — a summary and findings
  with severities — and the human decides on each finding: fix, not a problem, later. Dismissed findings are
  not raised again.
- **Built-in lint.** Open `[NEEDS CLARIFICATION]` markers, TODO / TBD, undefined and duplicate ids, vague
  words in requirements — found without an agent.
- **Round trip.** "Copy prompt" produces a self-contained prompt for any agent; `/speckit.specview.apply`
  edits the markdown, answers questions and reports every outcome back to the page.
- **Read tracking.** Blocks changed since you last read them are marked, with a diff.
- **Checklists.** Tick items on the page; the agent writes the marks into the markdown.
- **Enrichments.** Optional, component-only inserts next to the markdown: diagrams, charts, comparisons, stat
  tiles, matrices, timelines, a feature dashboard. Linted; never a second source of truth.
- **Static export.** One self-contained HTML file per feature, charts included, no JavaScript.
- **Worktree-aware.** One server per repository shows the features of every git worktree; notes and read marks
  are shared across them. Works without git too.
- **Zero install.** Node standard library only; browser libraries are vendored. No `npm install`, no build.
- **Hooks** after specify, clarify, plan, tasks, analyze, checklist and converge — all optional.
- **Experimental:** a Claude Code bridge that delivers "Send to session" straight into a running session.
