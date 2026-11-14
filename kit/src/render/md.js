// Markdown → HTML for the kit: marked with extensions for reference IDs, normative words (MUST/SHOULD/MAY) and
// open questions [NEEDS CLARIFICATION: …]. Raw HTML in markdown is never executed — it is shown as text.
import { Marked } from '../../vendor/marked.js';

export const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// FR-031, NFR-002, SC-003, US3, US3·AS2, T012, CHK007, D-06 (decision), R-01 (risk). A requirement or a task
// may carry a letter suffix (FR-031a, T012a).
export const REF_SOURCE = '(?:(?:FR|NFR|SC)-\\d{3}[a-z]?|US\\d+(?:·AS\\d+)?|T\\d{3}[a-z]?|CHK\\d{3}|[DR]-\\d{2,3})';
const REF_START = new RegExp(`(?<![\\p{L}\\p{N}_-])${REF_SOURCE}(?![\\p{L}\\p{N}_])`, 'u');
const REF_HEAD = new RegExp(`^${REF_SOURCE}(?![\\p{L}\\p{N}_])`, 'u');
const RFC_START = /(?<![\p{L}])(?:MUST NOT|SHOULD NOT|MUST|SHOULD|MAY)(?![\p{L}])/u;
const RFC_HEAD = /^(MUST NOT|SHOULD NOT|MUST|SHOULD|MAY)(?![\p{L}])/u;
const OPEN_Q_HEAD = /^\[NEEDS CLARIFICATION:\s*([^\]]*)\]/;

export const refLink = (id, label = id) => `<a class="sv-ref" data-ref="${escapeHtml(id)}" href="#ref=${encodeURIComponent(id)}">${escapeHtml(label)}</a>`;

const extensions = [
    {
        name: 'svRef',
        level: 'inline',
        start: (src) => src.match(REF_START)?.index,
        tokenizer(src) {
            const m = REF_HEAD.exec(src);
            if (m) return { type: 'svRef', raw: m[0], id: m[0] };
            return undefined;
        },
        renderer: (token) => refLink(token.id),
    },
    {
        name: 'svRfc',
        level: 'inline',
        start: (src) => src.match(RFC_START)?.index,
        tokenizer(src) {
            const m = RFC_HEAD.exec(src);
            if (m) return { type: 'svRfc', raw: m[0], word: m[1] };
            return undefined;
        },
        renderer: (token) => `<span class="sv-rfc" data-level="${token.word.toLowerCase().replace(' ', '-')}">${token.word}</span>`,
    },
    {
        name: 'svOpenQ',
        level: 'inline',
        start: (src) => src.indexOf('[NEEDS CLARIFICATION:') >= 0 ? src.indexOf('[NEEDS CLARIFICATION:') : undefined,
        tokenizer(src) {
            const m = OPEN_Q_HEAD.exec(src);
            if (m) return { type: 'svOpenQ', raw: m[0], text: m[1].trim() };
            return undefined;
        },
        renderer: (token) => `<span class="sv-open-q">${escapeHtml(token.text)}</span>`,
    },
];

// Links and images: the scheme must be http(s) or mailto; no scheme means a relative path or "#…"; anything
// else becomes "#". marked hands over the URL as written in the markdown, entities included (`&amp;`, `&#58;`).
// So entities are decoded once, the way a browser decodes an attribute, and the scheme is looked for in the
// decoded value with whitespace and control characters removed. On the way out every `&` must end up escaped
// exactly once, so that the browser reads back the very URL that was checked and an entity that was not decoded
// stays literal for it too. Who escapes depends on marked: it escapes all of an autolink (`<https://…>`, a bare
// URL), but in `[text](url)`, `![alt](url)` and reference links it keeps whatever looks like an entity — there
// the `&` is escaped here.
const SAFE_SCHEME = /^(?:https?|mailto)$/i;
const NAMED = { amp: '&', AMP: '&', lt: '<', LT: '<', gt: '>', GT: '>', quot: '"', QUOT: '"', apos: "'", colon: ':', Tab: '\t', NewLine: '\n', nbsp: '\u00a0' };
const ENTITY = /&(?:#(\d+)|#[xX]([\da-fA-F]+));?|&([A-Za-z]+);/g;
const codePoint = (n) => (n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '\ufffd');
const decodeEntities = (text) => text.replace(ENTITY, (whole, dec, hex, name) => (name ? NAMED[name] ?? whole : codePoint(dec ? Number(dec) : parseInt(hex, 16))));
const safeHref = (href, autolink) => {
    const url = decodeEntities(href);
    const scheme = /^([a-z][a-z\d+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f]/g, ''));
    if (scheme && !SAFE_SCHEME.test(scheme[1])) return '#';
    return autolink ? url : url.replace(/&/g, '&amp;');
};

const marked = new Marked({ gfm: true, breaks: false });
marked.use({
    extensions,
    renderer: {
        // A block of raw HTML no longer carries the blank lines after it: the newline keeps its text apart from
        // the next block, as it is in the markdown, so a quote across the two still matches the source.
        html: (token) => escapeHtml(token.text) + (token.block ? '\n' : ''),
    },
    walkTokens(token) {
        if (token.type === 'link' || token.type === 'image') token.href = safeHref(token.href, token.autolink);
    },
});

export const renderMd = (text) => marked.parse(text);
export const renderInline = (text) => marked.parseInline(text);
