# specview components

This file is for the coding agent (and for anyone curious what the page understands). The HTML view of a
feature has two layers:

1. **The base view.** The kit builds it from the markdown, using the conventions of the Spec Kit templates.
   You keep writing ordinary markdown.
2. **Enrichments.** `specs/<feature>/views/<doc>.view.html` — only what markdown cannot do: a flowchart, a
   chart, a comparison of options, a dashboard. Kit tags only, no styles and no scripts.

## 1. What the kit recognises in markdown

| Write in markdown | Shown as |
|---|---|
| `### User Story 3 - Title (Priority: P2)` | a story card with a priority chip |
| `**Why this priority**: …`, `**Independent Test**: …`, any `**Key**: value` | key–value fields |
| `**Acceptance Scenarios**:` (a bold line on its own) | a group heading |
| `1. **Given** …, **When** …, **Then** …` | a scenario with steps; id `US3·AS1` |
| `- **FR-001**: System MUST …` (also NFR, SC) | a requirement row with an id chip and MUST / SHOULD / MAY |
| `- Q: … → A: …` (under `## Clarifications`) | a question-and-answer card |
| `- [ ] CHK001 Question? [Gap, Spec §FR-024]` in `checklists/*.md` | an item with a tick button, an id chip and tags; a click queues the tick for the agent — the page never writes markdown |
| `- [ ] T012 [P] [US1] Description with path` in `tasks.md` | a task row with its id, parallel marker and story link |
| `[NEEDS CLARIFICATION: …]` | a red open-question chip and a lint finding |
| `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]` | a callout: info / tip / decision / warning / risk |
| a ` ```mermaid ` fence | a diagram |
| a ` ```text ` fence with `├──` / `└──` | a file tree |
| a table with ✅ ❌ ⚠️ PASS FAIL N/A | gates with statuses |
| the findings table of the analysis report | findings the human can decide on |
| `FR-031`, `SC-002`, `US3`, `US3·AS2`, `T012`, `CHK007` in running text | a link with a popover ("definition + document") that jumps across documents |

## 2. Enrichments: `views/<doc>.view.html`

The file name follows the document: `spec.md` → `views/spec.view.html`, `contracts/api.md` →
`views/contracts-api.view.html`. The feature dashboard is `views/overview.view.html`.

Every piece sits in an `<sv-insert>` that says where it goes:

```html
<sv-insert after="US2">…</sv-insert>           <!-- after the block with this id: a story, a requirement -->
<sv-insert before="plan:key-decisions">…</sv-insert>
<sv-insert top>…</sv-insert>                    <!-- at the start of the document -->
<sv-insert bottom>…</sv-insert>
```

The target is a reference id (`US2`, `FR-031`) or a block id (`spec:us2`, `us2`).

**Rules**

- **Nothing new.** An enrichment visualises what the markdown says. It introduces no requirement, decision or
  number that the markdown does not have. If they disagree, the markdown wins.
- **Do not copy markdown text.** Refer to it with `<sv-embed ref="FR-031">`.
- **Forbidden:** `<style>`, `style=`, `<script>`, `on*=`, `<iframe>`, `<img>`, unknown tags. Plain text HTML is
  allowed: `p ul ol li strong em code a table tr th td h3 h4 blockquote`.
- **Language:** the language of the document. Ids and paths are never translated.
- **Check:** `specview.mjs status` → `views[].errors`. Fix what it reports; a fragment with errors is not shown.

### Catalogue

| Tag | Attributes | Shows |
|---|---|---|
| `sv-insert` | `after` / `before` / `top` / `bottom` | the position container |
| `sv-embed` | `ref` | a markdown block by id (a requirement, a story, a scenario) |
| `sv-diagram` | `name` (caption) | mermaid: flowchart, sequence, state, ER — the diagram text goes inside |
| `sv-chart` | `type`: column / bar / line / spline / area / scatter / pie; `name` | a chart; the data is JSON inside |
| `sv-stats` › `sv-stat` | `label`, `value`, `tone`: good / bad | number tiles |
| `sv-matrix` | — | a heat map or risk matrix; JSON inside |
| `sv-compare` › `sv-option` | `name`, `verdict`: chosen / rejected | options side by side, pros and cons |
| `sv-steps` › `sv-step` | `name` | a flow or a sequence of steps |
| `sv-timeline` › `sv-event` | `date` | events in time |
| `sv-tabs` › `sv-tab` | `name` | tabs |
| `sv-grid` › `sv-card` | `name` | a grid of cards |
| `sv-kv` | `k` | a key–value row (the text is the value) |
| `sv-tree` | — | a file tree (text with `├──`) |
| `sv-callout` | `type`: info / tip / warn / risk / decision; `name` | a callout |
| `sv-badge` | `tone`: good / bad / warn / info | an inline label |
| `sv-section` | `name` | a dashboard section with a heading |

### Examples

A flowchart after a story:

```html
<sv-insert after="US2">
  <sv-diagram name="Accepting an invite">flowchart LR
    A[Invitee opens the link] --> B{Invite still valid?}
    B -- yes --> C[Account joins the workspace]
    B -- no --> D[Expired page with a request-new-invite action]</sv-diagram>
</sv-insert>
```

Options of a decision, side by side:

```html
<sv-insert after="plan:key-decisions">
  <sv-compare>
    <sv-option name="Signed token in the link" verdict="chosen"><ul><li>no lookup before the page renders</li><li>expiry is part of the token (D-02)</li></ul></sv-option>
    <sv-option name="Random id + database lookup" verdict="rejected"><ul><li>one more query on every open</li></ul></sv-option>
  </sv-compare>
</sv-insert>
```

A chart (JSON: `labels`, `series[{name, data}]`, optional `unit` and `stacked`; a scatter series may hold
`[x, y]` pairs):

```html
<sv-insert bottom>
  <sv-chart type="column" name="Requirements per story">{"labels":["US1","US2","US3"],"series":[{"name":"FR","data":[8,5,3]}]}</sv-chart>
</sv-insert>
```

A heat map (JSON: `rows`, `cols`, `cells`, optional `scale`: `"risk"`):

```html
<sv-matrix>{"rows":["Permissions","Migration"],"cols":["Likelihood","Impact"],"cells":[[2,3],[1,3]],"scale":"risk"}</sv-matrix>
```

The feature dashboard (`views/overview.view.html`, position `top`):

```html
<sv-insert top>
  <sv-section name="At a glance">
    <sv-stats><sv-stat label="Stories" value="3"></sv-stat><sv-stat label="Requirements" value="12"></sv-stat><sv-stat label="Open questions" value="2" tone="bad"></sv-stat></sv-stats>
    <sv-embed ref="US1"></sv-embed>
  </sv-section>
</sv-insert>
```

## 3. When to enrich

Enrich when a picture explains better than the text:

- a flow or a set of states (flowchart, state diagram);
- services talking to each other (sequence diagram);
- a data model (ER diagram);
- a comparison of options;
- numbers and coverage.

Do not enrich when the markdown is already clear. At most three inserts per document per run, unless the human
asks for more. Update an insert only when the block it shows has changed.
