---
description: "Review what changed in the feature's artifacts and open them as one linked HTML view"
scripts:
  sh: ../../scripts/bash/check-prerequisites.sh --json --paths-only
  ps: ../../scripts/powershell/check-prerequisites.ps1 -Json -PathsOnly
---

# specview — review and open the feature

Shows the current feature's artifacts (spec, plan, tasks, research, data model, contracts, checklists, the
analysis report) as one linked HTML document in the browser. Before opening it, you review the documents that
changed since your last review and leave the result as a short JSON; the kit renders everything else from the
markdown. **Markdown stays the source of truth**: this command never edits a spec, a plan or code, and never
commits.

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). The argument is optional: a document
name (`spec`, `plan`, `tasks`…) to mention in your answer, or a feature directory to open instead of the
current one.

## Find the feature

Run `{SCRIPT}` from the repository root and take `FEATURE_DIR` from its JSON. If there is no feature, stop and
say: "No active Spec Kit feature — run the specify command first."

Below, `SV` stands for `node .specify/extensions/specview/scripts/specview.mjs` and `<feature>` for `FEATURE_DIR`.

## Steps

1. **Status.** Run `SV status <feature>`. The JSON tells you:
   - `mode` — `html` or `markdown`;
   - `stale` — the documents to review (changed since the last review);
   - `previous` — the findings of the last review with the human's decisions;
   - `incoming` — the directory for your review files; `analysis` — where the analysis report goes;
   - `views` — enrichment files and their errors; `docs[].blocks` — block counts; `applyCommand` — how this
     project invokes the apply command.

2. **`mode` is `markdown`** → name the markdown paths in one line and stop. Do not start the server.

3. **Came here from the analyze command?** Spec Kit prints that report to the chat and does not save it. Write
   the report you just produced — the findings table and the summary, as markdown, unchanged — to the `analysis`
   path from step 1. The kit turns its rows into findings the human can decide on. Skip this step otherwise.

4. **Review each document in `stale`.** Read `.specify/extensions/specview/references/review.md` once — it is
   the rubric and the exact JSON format — then write one file per document into `incoming`
   (`spec.md.json`, `plan.md.json`, `tasks.md.json`).
   - A document you have just written is already in your context: do not read it again.
   - Do not raise a finding again when `previous` shows the human dismissed it (`decision: "dismiss"`).
   - Only spec, plan and tasks are reviewed; the kit renders and lints every other document on its own.
   - Write the review in the language of the document.

5. **Enrichments (optional).** If a diagram, a chart or a side-by-side comparison would explain a part better
   than its prose, create or update `<feature>/views/<doc>.view.html` following
   `.specify/extensions/specview/references/components.md`. Component tags only — no styles, no scripts, and
   nothing the markdown does not already say. At most three inserts per document.

6. **Ingest.** Run `SV ingest <feature>`. Exit code 2 means a review file is invalid: fix it using the errors in
   the output and run it again.

7. **Enrichment errors.** If step 1 (or a fresh `SV status <feature>`) lists `views[].errors`, fix the fragments
   and check again.

8. **Open.** Run `SV ensure` (starts the local server in the background on 127.0.0.1 if it is not running), then
   `SV url <feature>` and open the `url` it prints:
   - an agent with a built-in browser or preview pane — open the URL there;
   - macOS — `open "<url>"`; Linux — `xdg-open "<url>"`; Windows — `start "" "<url>"`;
   - otherwise just give the link.

   Use the URL from `SV url`, not the one from `status`: it carries the session that the viewer's
   "Send to session" button will deliver notes to (when a bridge is installed).

9. **Answer in one or two lines:** the link; how many `high` findings you raised; and that notes come back with
   the viewer's "Send to session" button (straight into this chat, when a bridge is installed) or, failing
   that, "Copy prompt" (paste it here).

The human's notes are applied by `__SPECKIT_COMMAND_SPECVIEW_APPLY__`.
