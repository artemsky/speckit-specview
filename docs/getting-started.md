# Getting started

## Requirements

- A project initialised with [Spec Kit](https://github.com/github/spec-kit) 1.0 or newer (`specify init`).
- Node.js 20 or newer on your `PATH`. Nothing is installed from npm.
- git is optional. With git worktrees, one specview server shows the features of every worktree.

## Install

```bash
specify extension add specview --from https://github.com/artemsky/speckit-specview/archive/refs/tags/v1.0.0.zip
```

Spec Kit asks you to confirm an install from a URL; look at the source first if you like — it is small.

This copies the extension into `.specify/extensions/specview/`, registers two commands for your agent
integrations and adds optional hooks after the Spec Kit commands that change artifacts. Commit
`.specify/extensions/specview/` like the rest of `.specify/`.

From a local clone (to try a branch or your own changes):

```bash
specify extension add --dev /path/to/speckit-specview
```

Check it:

```bash
node .specify/extensions/specview/scripts/specview.mjs --version
```

## Your first review

1. **Write a spec as usual** — `/speckit.specify …`. When it finishes, the agent asks *"Review the new spec in
   specview?"*. Say yes. (Or run `/speckit.specview.open` yourself at any time.)

   The agent reviews the changed documents, saves a short JSON, starts the local server if needed and opens the
   page — in its own browser pane when it has one, otherwise in your default browser.

2. **Read.** The top of each document has the agent's summary and a *Read first* box with the most severe
   findings. The outline is on the left, notes and findings on the right.

3. **Comment.** Select any text and press **Comment** (or `c`). Write what you want changed, asked or checked —
   in your own words. You do not need to say whether it is an edit or a question; the agent works that out,
   and asks back when it cannot.

4. **Decide on findings.** Each one has **Fix**, **Not a problem** and **Later**. For *Fix* you can type how;
   leave it empty to accept the agent's own suggestion. *Not a problem* needs a short reason — the next review
   will not raise the finding again.

5. **Send.** Press **Send to session**: the notes go straight into the agent chat that opened the page, and the
   agent applies them as soon as it is free. This needs the agent session to be connected to the page — today
   Claude Code with the [bridge](../bridges/claude-code/README.md). When it is not, the button is **Copy
   prompt**: press it and paste the prompt into the agent chat. The prompt names the apply command, the feature
   and the batch, and carries every note with its file, line and quote.

6. **Watch it land.** The agent edits the markdown and reports each item: *Applied* with links to what
   changed, *Answered*, *Question for you* (answer in the thread — it goes out with your next batch), or
   *Rejected* with a reason. Blocks the agent changed are marked *Changed since you read it*, with a diff.

Repeat after `/speckit.plan` and `/speckit.tasks`. Notes and read marks carry over.

## Command names in your agent

Spec Kit registers extension commands the way each agent expects them:

| Agent style | Commands |
|---|---|
| dotted (most agents) | `/speckit.specview.open`, `/speckit.specview.apply` |
| skills with dashes (e.g. Claude Code) | `/speckit-specview-open`, `/speckit-specview-apply` |

specview reads `.specify/integration.json` and puts the right spelling into the prompt it generates.

## Without an agent

The page is useful on its own — to read a feature, or to prepare notes before a session:

```bash
node .specify/extensions/specview/scripts/specview.mjs open 001-team-invites
```

Without an agent review you still get the rendered documents, cross-links, the built-in lint findings, notes,
read tracking and the export.

## Update and remove

```bash
specify extension update specview
```

```bash
specify extension remove specview
```

Your notes live in `.specview/`, outside the extension directory: updating keeps them, and so does removing —
delete that directory yourself when you no longer want them.

## Trouble?

See the [FAQ](faq.md). The quickest diagnostic is to run the server in the foreground:

```bash
node .specify/extensions/specview/scripts/specview.mjs serve
```
