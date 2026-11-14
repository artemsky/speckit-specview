# Reviewing a document — the rubric

This file is for the coding agent. A review is **one short JSON file per changed document**: what the document
is about in two to four sentences, one-line gists of its long blocks, and findings — the things in the
document that would break implementation or human review. You do not retell the document and you do not write
HTML: the kit renders the markdown itself and finds the mechanical problems (lint) on its own.

The flags and most of the rules are adapted from the rubric of
[qurore/speckit-tldr](https://github.com/qurore/speckit-tldr) (MIT).

## Format

Write `<incoming>/<doc>.json`. `specview.mjs status` prints the `incoming` path; the file is named after the
document: `spec.md.json`, `plan.md.json`, `tasks.md.json`.

```json
{
  "doc": "spec.md",
  "tldr": "What is being built and why — 2–4 sentences, no implementation detail.",
  "gists": { "spec:us3": "One sentence on what the block says — only for blocks longer than ~150 words." },
  "findings": [
    { "flag": "ambiguous", "sev": "high", "at": "FR-031", "text": "What is wrong — one or two sentences.", "ask": "What to clarify or how to fix it." },
    { "flag": "mismatch", "sev": "high", "at": { "block": "plan:key-decisions", "quote": "cache for 5 minutes" }, "text": "…" }
  ]
}
```

- **`at`** — an id from the document (`FR-031`, `SC-002`, `US3`, `US3·AS2`, `T014`) or a block id
  (`spec:us3`; block ids are in the page URL and in `status`). When nothing more precise fits, use
  `{ "block": "…", "quote": "a verbatim excerpt" }`.
- **`ingest` computes the finding id**, not you: `<flag>:<at>`. The same problem in the same place therefore
  keeps its id between runs — and with it the human's decision.
- **`status` → `previous`** lists the last review's findings with the human's decisions. Do **not** raise a
  finding again when its decision is `dismiss` ("not a problem"). Leave out what has been fixed. Keep a `later`
  finding while the problem is still there.
- **`sev`**: `high` — blocks implementation or review; `med` — worth fixing before tasks are generated;
  `low` — cosmetic.
- **`ask`** is optional: your suggestion. The human may accept it with one click ("Fix") or write their own.
- Do not duplicate the mechanical checks. The kit's lint already finds `[NEEDS CLARIFICATION]`, TODO and TBD,
  undefined and duplicate ids, and vague words in requirements.
- Aim for at most ~15 findings per document, the most important first. A review, not a retelling.
- Write `tldr`, `gists` and findings in the language of the document.

## Flags

| flag | When | Usual sev |
|---|---|---|
| `ambiguous` | the wording allows more than one reading; an undefined term; a number without a unit; a threshold without an operator; a list ending in "etc." | med |
| `untestable` | there is no objective way to check it was done | med–high |
| `missing-criteria` | a requirement or a story without acceptance criteria | high |
| `unanswered` | an open question the lint cannot see (for example, clarification answers that contradict each other) | high |
| `mismatch` | spec ↔ plan ↔ tasks disagree: the plan does what the spec does not ask for, or skips what it needs | high |
| `uncovered` | a requirement with no task (once tasks exist) | med–high |
| `constitution` | contradicts `.specify/memory/constitution.md`, or the Constitution Check is failed or missing | high |
| `dependency-gap` | relies on something undefined or not yet decided | med |
| `implementation-leak` | "how" in the spec instead of "what": a library, a schema, an endpoint | low–med |
| `untraced` | a task with no user story or requirement behind it | med |
| `risk` | a new external dependency, a new data store, a new network boundary, security — even when the prose is short | med–high |

## What to look at in each document

**spec.md** — "what" and "why": a mistake here spreads into the plan, the tasks and the code.

- Every functional requirement and success criterion is verifiable. Numbers have units and operators.
- Every user story has an independent test and Given / When / Then scenarios.
- Roles: every named role has a requirement, and every requirement names who it is for.
- Scope: what is out of scope does not contradict the requirements.
- "How" instead of "what" → `implementation-leak`.

**plan.md** — "how".

- Every significant decision has a rationale. A decision without a "why" → `ambiguous`.
- Compare it with the spec when the spec is in your context: extra or missing work → `mismatch`.
- The Constitution Check is filled in; a failure or its absence → `constitution`.
- New dependencies, data stores and network boundaries → `risk`.

**tasks.md**

- Every functional requirement has a task → otherwise `uncovered`.
- Every task traces to a story or a requirement → otherwise `untraced`.
- Tasks marked `[P]` (parallel) do not touch the same file.
- Tasks name file paths.

## What not to do

- Do not retell the document in `tldr` — two to four sentences of substance, no "this document describes…".
- Do not invent requirements, decisions or facts: a finding rests only on the text of the documents and the
  constitution.
- Do not write HTML, styles or scripts in a review: the kit shows everything.
