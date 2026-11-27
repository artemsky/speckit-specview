# Reviewing a feature

Everything the page can do, in the order you meet it.

## The feature list

`http://127.0.0.1:8767/` lists the features of the repository — of every git worktree — newest first. A
feature is any directory under `specs/` that has a spec, a plan or tasks, whatever your branch-naming
convention is.

## Documents

Tabs across the top, in reading order: **Overview** (when the feature has a dashboard), **Spec**, **Plan**,
**Tasks**, **Research**, **Data model**, **Quickstart**, each file of `contracts/` and `checklists/`, any other
markdown in the feature directory, and **Analysis** (the saved `/speckit.analyze` report). A red count on a
tab is its open findings.

What the kit recognises in Spec Kit markdown is listed in
[the component reference](../references/components.md#1-what-the-kit-recognises-in-markdown). Anything it does
not recognise is rendered as ordinary markdown.

## Reading

- **Outline** on the left follows your position; click to jump.
- **References** such as `FR-009` or `US1·AS2` show a preview on hover and jump on click — also across
  documents.
- **Filters**: *All*, *New and changed*, *Unread*, *With findings* — to see only what needs you.
- **Text size** (A− / A+), **line width**, and **Focus** mode — one block at a time.
- **Theme** follows your system; the sun/moon button overrides it.

### Read tracking

Each block has *Mark as read*; the ring in the header shows how far you are. When the markdown of a block you
have read changes, the block is marked **Changed since you read it** and offers a diff against the version you
read. *Mark all as read* does what it says.

### Keyboard

| Key | Action |
|---|---|
| `j` / `k` | next / previous block |
| `f` | focus mode on / off |
| `r` | mark the current block read / unread |
| `c` | comment on the selected text |
| `⌘`/`Ctrl` + `Enter` | save the note you are writing |
| `Esc` | close what is open |

## Notes

Select text → **Comment**. Write anything: "replace with …", "why P2?", "this contradicts FR-004". One kind of
note covers edits, questions and remarks; the agent reads the intent from your words and the quote.

A note is a small thread. Its statuses:

| Status | Meaning |
|---|---|
| **Draft** | written, not sent yet — goes out with the next batch |
| **Sent** | in a batch the agent has not finished |
| **Applied** | the agent changed the markdown; the reply links to what changed |
| **Answered** | the agent replied without changing anything |
| **Question for you** | the agent needs to know more; reply in the thread and send again |
| **Rejected** | the agent disagreed, or the quoted text is gone; the reply says why |

Notes are anchored to the quoted text with a little context on both sides. When the markdown changes, a note
finds its quote again; if the quote no longer exists, the note is flagged rather than silently misplaced.

Notes on the analysis report are answered but never edit it: the report is a snapshot.

## Findings

Three sources, one list:

- **Review** — the agent's review of spec, plan and tasks ([the rubric](../references/review.md)).
- **Kit** — the built-in lint, no agent needed: open `[NEEDS CLARIFICATION]` markers, TODO / TBD
  placeholders, undefined and duplicate ids, vague words in requirements.
- **Analysis** — the rows of the `/speckit.analyze` report.

Each finding has a severity (high / medium / low), a place, and three decisions:

| Decision | What happens |
|---|---|
| **Fix** | goes to the agent with your instruction, or — if you leave the field empty — with the review's own suggestion. The agent reports the outcome. |
| **Not a problem** | needs a short reason. The finding is closed and the next review does not raise it again. |
| **Later** | parked. It stays visible and comes back while the problem exists. |

Finding ids are derived from *what* and *where* (`untestable:FR-009`), so your decision sticks when the agent
reviews the document again.

## Checklists

Items of `checklists/*.md` have a tick box. Ticking does not write the file — the page never writes markdown.
The tick is queued, goes out with the next batch, and the agent sets `[x]` in the file.

## Sending

The button in the header shows how many items are pending.

- **Send to session** — the main way. The batch goes straight into the agent chat that opened the page (the
  session named in the page's `?session=` link); if that session is gone, into another live session working in
  the same checkout — the arrow next to the button lets you pick one. The agent picks the batch up and runs the
  apply command as soon as it is idle. The button appears when a [bridge](../bridges/claude-code/README.md) has
  connected a live agent session to the page; today a bridge exists for Claude Code.
- **Copy prompt** — the fallback when no session is connected (another agent, no bridge, or the session has
  ended). Copies a self-contained prompt; paste it into the agent chat. Works with every agent, and stays
  available next to *Send to session*.

Either way a **batch** is created (`B-YYMMDD-HHMMSS`). When the agent closes it, the batch card shows its
summary and how many items were applied, answered and rejected.

## Enrichments

The agent may add diagrams, charts, comparisons or a feature dashboard next to the markdown
(`views/*.view.html`). They are restricted to a fixed set of components, are linted, and never introduce facts
the markdown does not have. Ask for one in plain words — "add a sequence diagram of the accept flow to the
plan view" — or remove the file to drop it.

## Reset my work

Clears *your* side for this feature — notes, decisions, ticks, read marks — and keeps a backup next to the
state. The agent's reviews and the markdown are untouched. Edits the agent already made from your notes live
in git; reset does not roll them back.

## Export

```bash
node .specify/extensions/specview/scripts/specview.mjs export <feature> --out review.html
```

A single static file for a pull request or a colleague: every document, the findings, enrichments with charts
drawn as SVG. No JavaScript, so diagrams appear as their source.
