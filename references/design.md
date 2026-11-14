# specview viewer design

A short guide for contributors: how the viewer is laid out, which tokens it uses and what to avoid. All styles
live in `kit/kit.css`; the agent never writes styles or scripts.

Direction: a document editor — outline on the left, canvas in the centre, a feed of notes on the right. Minimal
and typographic: a 65–75 character line, line height 1.5–1.75, tables that become cards on narrow screens.

## Layout

- **An application, not a page.** The header and the side panels stay put; only the document canvas
  (`.sv-scroll`) scrolls, and the outline and the notes scroll inside their own columns. The window itself never
  scrolls (`.sv-app` is `100dvh` with `overflow: hidden`).
- **Header.** Row 1: the document icon, the feature name, "Saved" (state lives in `.specview/<feature>/`), the
  document tabs with counts of open findings, reading progress and the actions ("Send to session",
  "Copy prompt", theme). Row 2: the reading toolbar — block filter, text size, line width, focus mode,
  "Mark all as read", "Reset my work", then the branch and worktree.
- **Left: the section tree.** H2 headings are chapters with a chevron, deeper headings are parts with a dash.
  The current item uses the accent (scrollspy). Read items get a check mark, new or changed ones a dot.
- **Centre: the canvas.** A white sheet with up to ~760 px of text. Blocks flow as one document, not as cards.
  Block tools (findings, notes, the read mark) sit to the right of the heading; "Mark as read" sits under the
  block body.
- **Right: "Notes" and "Findings"** (a switch). Cards with an avatar ("You" / "Agent"), time, the quote, the
  text, a reply thread and actions.
- **Note preview.** Hovering a highlight (after ~220 ms) shows a card under the line of the quote: kind, status,
  the text or the replacement, the last reply and actions — "Edit" / "Delete" for a draft, "Reply" for a sent
  note, and an "Open in panel" icon. The cursor can move onto the card. Without a mouse, a click opens it.
- **Checklist marks.** In `checklists/*.md` the checkbox is a button. A click does not write the markdown: the
  wanted state goes into the batch for the agent, like a note. While the markdown is unchanged the checkbox has
  an accent ring and the label "Not sent", then "Waiting for the agent" once the batch is sent. When the agent
  updates the markdown the label disappears by itself. The label is drawn by CSS (`::after`), because text in
  the DOM would shift the note anchors.
- **Jumping to a note.** A click on the quote in a card scrolls the canvas to the quote itself, a third of the
  way down. It never scrolls to the centre of the block: a tall block would hide the quote. If a filter hides
  the block, the filter goes back to "All".

## Responsive behaviour

| Width | Layout |
|---|---|
| ≥ 1280 | three columns: outline 280, canvas, notes 360 |
| 900–1279 | outline 248 + canvas; notes become a drawer on the right |
| < 1024 | document tabs get a full-width row of their own (fading at the edge) |
| 768–899 | full-width canvas; the outline and the notes are drawers |
| < 768 | compact header, the filter becomes a select, toolbar buttons become icons, canvas padding 20 px, text 16 px, full-screen drawers |

Inside the canvas use container queries, because the column width is not the window width. As the canvas narrows:

- a table becomes row cards (the column label above each value, `data-label`) when a column gets less than
  ~150 px — `fitTables()` in `app.js` computes this from `data-cols`, since the threshold depends on the number
  of columns;
- key–value pairs, requirements, tasks and scenario steps stack into one column (canvas ≤ 640 px).

## Tokens

- **Fonts.** System stacks only; the kit ships no web fonts. `--font-ui` (text, interface and headings through
  `--font-head`) is `ui-sans-serif, system-ui, …`; `--font-mono` (code) is `ui-monospace, SFMono-Regular, …`.
- **Colours.** A warm monochrome base:
  - surface `#FFFFFF`, canvas `#F7F6F3`, lines `#EAEAEA`;
  - text `#2F3437`, secondary `#787774`;
  - one accent — indigo `#4F46E5`;
  - pastels: red `#FDEBEC` / `#9F2F2D`, yellow `#FBF3DB` / `#956400`, green `#EDF3EC` / `#346538`,
    blue `#E1F3FE` / `#1F6C9F`.

  Every colour is a custom property on `:root` with a dark counterpart (`[data-theme='dark']` and
  `prefers-color-scheme`). Use the tokens, never raw values, so both themes keep working.
- **Shapes.** Radius 8–12 px. Borders 1 px. Shadows only on floating elements, and very soft. No gradients.
- **Typography.**
  - document title 2.35em / 1.12, H2 1.6em, H3 1.28em, H4 1.08em, letter spacing −0.02em;
  - body text 17 px / 1.7;
  - on phones 16 px, document title 1.75em.

## Conventions

- Classes are prefixed `sv-`; states are `is-…` classes or `data-*` / `aria-*` attributes.
- Kit components are custom elements (`sv-callout`, `sv-chart`, `sv-compare`, …) styled by tag name; see
  `references/components.md`.
- Interface copy: sentence case, short and plain, no exclamation marks; buttons are verbs.
- Icons are inline SVG from `kit/src/ui/icons.js`.

## What to avoid

- A shadow under every card.
- Thin frames around every block.
- Uppercase labels above headings.
- Monospace as a "technical voice".
- Emoji as icons.
- Gradients.
- Identical cards with an icon in a square.
