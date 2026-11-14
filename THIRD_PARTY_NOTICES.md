# Third-party notices

specview is MIT-licensed. It ships and uses the following third-party work.

## Vendored in `kit/vendor/` (shipped with the extension)

Built from the pinned versions in `package.json` by `npm run vendor`; exact versions are recorded in
`kit/vendor/manifest.json`, full licence texts in `kit/vendor/licenses/`.

| Library | Licence | Used for |
|---|---|---|
| [marked](https://github.com/markedjs/marked) | MIT | markdown → HTML |
| [DOMPurify](https://github.com/cure53/DOMPurify) | Apache-2.0 OR MPL-2.0 | sanitising rendered HTML in the browser |
| [Alpine.js](https://github.com/alpinejs/alpine) | MIT | the viewer's reactivity |
| [highlight.js](https://github.com/highlightjs/highlight.js) | BSD-3-Clause | code highlighting |

## Loaded at run time (not shipped)

| Library | Licence | When |
|---|---|---|
| [mermaid](https://github.com/mermaid-js/mermaid) | MIT | fetched from jsDelivr, pinned version, the first time a page shows a diagram; disabled with `mermaid: off` |

## Adapted text

The review flags and most of the review rubric (`references/review.md`, `FLAGS` in `kit/src/core/findings.js`)
are adapted from the `speckit.tldr.generate` command of [speckit-tldr](https://github.com/qurore/speckit-tldr)
v0.3.0.

```text
MIT License

Copyright (c) 2026 Qurore

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
