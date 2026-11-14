# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting on this
repository (Security → Report a vulnerability). You will get an answer within a week.

## What specview does and does not do

specview runs a small HTTP server on your machine and shows your specs in your browser. The design goals:

- **Local only.** The server binds to `127.0.0.1`. It checks the `Host` header on every request and the
  `Origin` header on every write, so a page of another site cannot read or change your specs through your
  browser (DNS rebinding, cross-site requests).
- **No path escapes.** Feature and batch names from a request are validated before they touch the file system;
  static files are served from the kit directory only.
- **Markdown is not trusted.** Raw HTML in markdown is shown as text. Link and image targets are limited to
  `http`, `https`, `mailto` and relative paths. Rendered HTML is sanitised with DOMPurify. Enrichment files are
  restricted to a fixed tag list — no scripts, styles, event handlers, iframes or images.
- **Content Security Policy.** The page may load code from itself only, plus the pinned mermaid build on
  jsDelivr. `mermaid: off` removes that exception and every network request with it.
- **No telemetry.** Nothing about you, your repository or your specs is sent anywhere.
- **The viewer never writes your markdown.** Only your coding agent does, through the apply command, from notes
  you sent.

The state — notes, decisions, read marks, agent reviews — is plain JSON in `.specview/` at the repository root,
ignored by git.

## Supported versions

The latest release.
