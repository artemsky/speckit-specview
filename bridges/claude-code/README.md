# specview bridge for Claude Code (experimental)

Without a bridge, notes travel from the page to your agent with **Copy prompt** → paste. That works with every
agent and needs nothing installed.

With this bridge, the page's **Send to session** button delivers the batch straight into a running Claude Code
session: the session picks it up within a few seconds and runs `/speckit-specview-apply` as soon as it is idle.

> [!WARNING]
> Experimental. The bridge is a Claude Code plugin that uses the session hooks module API (`session.start`,
> `clock.every`, `http.fetch`, `command.run`), which needs a recent Claude Code and may change. If the button
> does nothing, use Copy prompt — nothing is lost, the batch stays on the page.

## Install

From a clone of this repository, inside Claude Code:

```text
/plugin marketplace add /path/to/spec-kit-specview/bridges/claude-code
/plugin install specview-bridge@specview
```

Restart the session. Open a feature with `/speckit-specview-open`: the page now lists the session next to the
Send button.

## How it works

```text
page ──POST /api/send──▶ specview server ──writes──▶ .specview/<feature>/outbox/<batch>.json
                                                              ▲
session ──every 3 s: POST /api/sessions, GET /api/outbox?session=<id>, POST /api/outbox/ack
        └─ runs /speckit-specview-apply <feature> <batch>
```

The session only ever talks to `127.0.0.1`. The server keeps a session in the list for 20 seconds after its
last check-in. The bridge assumes the default port, 8767 — edit `BASE` in `hooks/register.ts` if your project
uses another.

## Writing a bridge for another agent

The protocol is three HTTP calls, shown above; `docs/architecture.md` in the repository describes the payloads.
Any agent harness that can poll a local URL and start a turn can implement it. Pull requests are welcome.
