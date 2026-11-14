---
description: "Apply a batch of notes from the HTML view: edit the markdown, answer questions, report back"
---

# specview — apply the notes

Takes a batch of notes the human sent from the specview page — pasted with "Copy prompt" or delivered by
"Send to session" — and applies it: edits go into the markdown, questions get answers, and every item gets a
status the human sees on the page. Only the documents the notes point at are edited. No commits.

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding. The argument is `<feature> <B-…>` (the first line of
the prompt), or the whole pasted prompt — then take the feature and the batch from the JSON block with
`"specview": 1` at its end. If there is no batch id, stop and ask the human to send the notes from the page
again.

Below, `SV` stands for `node .specify/extensions/specview/scripts/specview.mjs`.

## Steps

1. **Load the batch.** Run `SV batch <feature> <B-…>`. The JSON has:
   - `notes[]` — each with its current place: `file`, `line`, `endLine`, `quote`, `orphaned`, `ref`
     (the requirement, scenario or task id), `title` (section), and the human's `text`;
   - `findings[]` — the human's decisions on findings: `decision` (`fix` / `dismiss` / `later`), their own
     instruction if any, and `finding` (what was found; `finding.gone` — the finding is no longer in the review);
   - `checks[]` — checklist items the human ticked or cleared;
   - `prompt` — the same batch as readable text.

2. **Handle every note.** The viewer creates `comment` notes: the human selects text and writes anything — an
   edit, a question, a remark. Work out the intent from the comment and the quote; when you cannot, ask instead
   of guessing. Edit the markdown in `file` near `line`. `quote` is the text as displayed: in the markdown it
   may be wrapped in `**`, backticks or a link.

   | The comment is… | Do | Then |
   |---|---|---|
   | an edit of any kind: replace, insert, delete, rewrite | make it in the markdown at the quote; remove a whole item or sentence when the quote covers nearly all of it; put an insertion where it belongs by meaning | `SV resolve <feature> applied <N-…> --where "<ids, sections>" --text "<what changed>"` |
   | a question or remark that needs no edit | `SV reply <feature> <N-…> "<answer>"`, referring to ids | `SV resolve <feature> answered <N-…>` |
   | unclear: what to change, into what, where | `SV reply` with one specific question (offer options when you see them) | `SV resolve <feature> asked <N-…>` — the human's answer returns the note in the next batch |
   | something you disagree with | `SV reply` with the reason | `SV resolve <feature> rejected <N-…>` |
   | `orphaned: true` (the quote is gone) | `SV reply` "the quoted text is no longer there — what did you mean?" | `SV resolve <feature> rejected <N-…>` |

   Notes of other kinds (`replace`, `insert`, `delete`, `question`) state their intent themselves: replace the
   quote with `replacement`, insert `text` after the quote, remove the quote, answer the question.

   **A note that changes intent** — it touches a requirement, a user story, an acceptance scenario, an edge
   case, a success criterion or the scope of `spec.md` (the prompt marks these "changes intent") — is more than
   a wording fix:
   - record the decision in `## Clarifications` under `### Session YYYY-MM-DD` (today) as
     `- Q: <what was unclear or changed> → A: <the decision> (specview note <N-…>)`, creating the section in the
     place the spec template puts it if it is missing;
   - never renumber or reuse ids; to drop a requirement, keep its line and mark it
     `~~…~~ (withdrawn YYYY-MM-DD, see Clarifications)`;
   - if `plan.md` or `tasks.md` already exist, do not silently rewrite them: say in the note's reply and in
     your final answer which of them are now out of date and that the plan / tasks / analyze commands should be
     re-run.

   Enrichment files (`views/*.view.html`) are edited by the same rules. `analysis.md` is a report — never edit
   it; answer notes on it with `SV reply`.

3. **Handle every finding decision.**
   - `fix` — fix the markdown following the human's instruction when they gave one, otherwise the review's
     suggestion. If neither tells you how, propose the wording in the chat and wait for a yes. When
     `finding.gone` is true, check whether it is already fixed and do not reinvent the problem. Then report:
     `SV outcome <feature> applied <finding id> --where "<ids, sections>" --text "<what changed>"`, or
     `SV outcome <feature> rejected <finding id> --text "<why not>"`. Every `fix` needs an outcome.
   - `dismiss` and `later` — change nothing: the decision is stored and the next review respects it.

4. **Handle checklist ticks (`checks[]`).** The viewer never writes markdown; you do. For each item with
   `already: false`, in `file` at `line` change `[ ]` to `[x]` when `checked` is true, or `[x]` to `[ ]` when it
   is false — after confirming the line still matches `id` or `text`. Leave the rest of the line alone.
   `missing: true` means the item is gone: say so in your answer. No `reply` or `resolve` is needed.

5. **Close the batch.** Run `SV done <feature> <B-…> "<summary: what changed in intent and where>"` last.
   Exit code 2 lists notes still `sent` or `fix` decisions without an outcome: finish them and run it again.
   A note you resolved as `asked` does not block closing.

6. **Refresh the review.** Run the steps of `__SPECKIT_COMMAND_SPECVIEW_OPEN__` for the documents you changed
   (status → review the `stale` ones → ingest), so the findings on the page are current. There is no need to
   open the page again: it updates itself.

## Answer

A short table — `id → what changed → where` — with the same content you passed to `--where`, `--text` and
`done`, plus any question you asked back and any downstream artifact that now needs a re-run.

`--where` takes ids (`FR-021`, `US2·AS3`, `T014`) or section names (`Edge Cases`, `Clarifications`) you
changed; the page turns them into links. It is required for `applied`.
