// The feature viewer: routes, server data, document rendering, notes, decisions, read marks, sending.
// The model lives outside Alpine's reactivity (documents are large); Alpine refreshes the chrome through the rev counter.
// Only the canvas (.sv-scroll) scrolls: the header, the outline and the notes stay in place.
import Alpine from '../../vendor/alpine.js';
import DOMPurify from '../../vendor/dompurify.js';
import { classify, readEntry } from '../core/delta.js';
import { FLAGS } from '../core/findings.js';
import { plural, problemsOf } from '../core/prompt.js';
import { pickSessions } from '../core/sessions.js';
import { checklistItems, isChecklistDoc, settledChecks } from '../core/checks.js';
import { OPEN_STATUSES, pendingFor, stateCounts } from '../core/state.js';
import { COMPONENTS } from '../core/views.js';
import { refPreview, renderBlockBody } from '../render/adapters.js';
import { escapeHtml, renderInline } from '../render/md.js';
import { applyHighlights, currentSelection, flash, noteAt, noteRange } from './annotate.js';
import { defineComponents, setEmbedResolver } from './components.js';
import { scrollTarget } from './dom.js';
import { icon } from './icons.js';
import { buildModel, docLinkTarget, outlineOf, sortFindings } from './model.js';
import { KIND_LABELS, notePreviewHtml, STATUS_LABELS } from './note-preview.js';
import { docHtml } from './render-doc.js';

const SEV_LABELS = { high: 'High', med: 'Medium', low: 'Low' };
const DECISIONS = { fix: 'Fix', dismiss: 'Not a problem', later: 'Later' };
const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'changed', label: 'New and changed' },
    { key: 'unread', label: 'Unread' },
    { key: 'findings', label: 'With findings' },
];
const GAP = 8;

DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (/^(x-|@|:|on)/i.test(data.attrName)) data.keepAttr = false;
});
const sanitize = (html) => DOMPurify.sanitize(html, {
    CUSTOM_ELEMENT_HANDLING: { tagNameCheck: (tag) => COMPONENTS.has(tag), attributeNameCheck: /^[a-z][a-z0-9-]*$/, allowCustomizedBuiltInElements: false },
    FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input', 'img', 'video', 'audio', 'object', 'embed'],
    FORBID_ATTR: ['style'],
});

let MODEL = null;
let DELTA = {};
let spy = null;
const viewFileOf = (doc) => `views/${doc.key}.view.html`;
const storage = {
    get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private window */ } },
};
const newId = () => `N-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const baseId = (id) => (id || '').split('~')[0];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = () => matchMedia('(hover: hover)').matches;
const PEEK_DELAY = 220; // without a delay the preview flickers under a cursor that is merely passing over the text
const PEEK_GRACE = 220; // time to move the cursor from the highlight onto the preview itself
let peekShow = null;
let peekHide = null;
let moveFrame = null;

// The line of the quote under the cursor (a quote may span several lines): the preview attaches to it.
function lineRect(range, y) {
    const rects = [...range.getClientRects()].filter((r) => r.width && r.height);
    return rects.find((r) => y >= r.top - 2 && y <= r.bottom + 2) || rects[0] || range.getBoundingClientRect();
}

function parseRoute() {
    const m = /^\/f\/([^/]+)\/?$/.exec(location.pathname);
    const params = new URLSearchParams(location.hash.slice(1));
    return {
        feature: m ? decodeURIComponent(m[1]) : null,
        wt: new URLSearchParams(location.search).get('wt') || 'main',
        session: new URLSearchParams(location.search).get('session'),
        doc: params.get('doc'),
        block: params.get('b'),
        ref: params.get('ref'),
    };
}

function initialsOf(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'Me';
    return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

Alpine.data('specview', () => ({
    rev: 0,
    route: parseRoute(),
    features: [],
    doc: null,
    loading: true,
    error: '',
    panel: 'notes',
    blockFilter: null,
    outlineOpen: false,
    panelOpen: false,
    filter: storage.get('specview:filter') || 'all',
    filters: FILTERS,
    size: Number(storage.get('specview:size') || 0),
    wide: storage.get('specview:wide') === '1',
    collapsed: {},
    activeId: null,
    activeChapter: null,
    initials: 'Me',
    toolbar: { show: false, x: 0, y: 0 },
    selection: null,
    editor: { show: false, x: 0, y: 0, kind: 'comment', quote: '', text: '', replacement: '', id: null, doc: null, block: null, anchor: null },
    pop: { show: false, x: 0, y: 0, html: '' },
    peek: { show: false, x: 0, y: 0, above: false, id: null, html: '' },
    prompt: { text: '', batch: '' },
    toast: '',
    sessions: [],
    sessionMenu: false,
    theme: storage.get('specview:theme') || 'auto',
    focus: false,
    focusId: null,
    orphans: [],
    replies: {},
    reasons: {},
    labels: { KIND_LABELS, STATUS_LABELS, SEV_LABELS, DECISIONS, FLAGS },
    icon,

    async init() {
        defineComponents();
        setEmbedResolver((ref) => this.embed(ref));
        this.applyTheme();
        if (!this.route.feature) {
            this.features = await (await fetch('/api/features')).json();
            this.loading = false;
            return;
        }
        await this.load();
        this.listen();
        this.pollSessions();
    },

    // ------------------------------------------------------------------ data
    async fetchFeature() {
        const res = await fetch(`/api/feature/${encodeURIComponent(this.route.feature)}?wt=${encodeURIComponent(this.route.wt)}`);
        if (!res.ok) throw new Error((await res.json()).error || res.statusText);
        return res.json();
    },

    async load() {
        try {
            MODEL = buildModel(await this.fetchFeature());
            this.initials = initialsOf(MODEL.userName);
            const known = new Set([...MODEL.docs.map((d) => d.doc), 'overview']);
            if (!this.doc || !known.has(this.doc)) this.doc = known.has(this.route.doc) ? this.route.doc : (MODEL.docs[0]?.doc || 'overview');
            this.error = '';
            document.title = `${MODEL.feature} · specview`;
            this.render();
            this.syncChecks();
        } catch (e) {
            this.error = `Could not load the feature: ${e.message}`;
        } finally {
            this.loading = false;
        }
    },

    async reload() {
        try {
            MODEL = buildModel(await this.fetchFeature());
            this.render({ keepScroll: true });
            this.syncChecks();
        } catch { /* the server is restarting; the next event retries */ }
    },

    async ops(list) {
        const res = await fetch(`/api/state/${encodeURIComponent(MODEL.feature)}/ops`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ops: list }),
        });
        if (!res.ok) {
            this.say(`Not saved: ${(await res.json()).error || res.statusText}`);
            return;
        }
        MODEL.state = await res.json();
        this.render({ keepScroll: true });
    },

    listen() {
        let timer = null;
        const source = new EventSource(`/api/events?feature=${encodeURIComponent(this.route.feature)}&wt=${encodeURIComponent(this.route.wt)}`);
        source.addEventListener('change', () => {
            clearTimeout(timer);
            timer = setTimeout(() => this.reload(), 250);
        });
        window.addEventListener('hashchange', () => this.followHash());
        document.addEventListener('keydown', (e) => this.key(e));
        document.addEventListener('selectionchange', () => { if (!this.editor.show && document.getSelection()?.isCollapsed) this.toolbar.show = false; });
        window.addEventListener('resize', () => { this.toolbar.show = false; this.pop.show = false; this.hidePeek(0); });
    },

    async pollSessions() {
        const tick = async () => {
            if (document.visibilityState !== 'visible') return;
            try {
                this.sessions = await (await fetch('/api/sessions')).json();
            } catch { /* the server is restarting */ }
        };
        await tick();
        setInterval(tick, 10_000);
    },

    // ------------------------------------------------------------------ rendering
    get scroller() {
        return this.$refs.scroller;
    },

    render({ keepScroll = false } = {}) {
        const container = this.$refs.doc;
        if (!container || !MODEL) return;
        const anchor = keepScroll ? this.scrollAnchor() : null;
        // A focused checkbox: re-rendering after a click (and the SSE event that follows) must not drop keyboard focus.
        const focusedCheck = container.contains(document.activeElement) ? document.activeElement.closest('.sv-check')?.dataset.check : null;
        this.hidePeek(0); // quote ranges are rebuilt, and the preview is tied to the old ones
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        DELTA = doc ? classify(doc.blocks, MODEL.state.reads?.[doc.doc] || {}, MODEL.state.known?.[doc.doc] || []) : {};
        container.innerHTML = docHtml(MODEL, this.doc, { sanitize });
        this.highlight();
        this.applyChecks();
        if (focusedCheck) container.querySelector(`.sv-check[data-check="${CSS.escape(focusedCheck)}"] .sv-check-box`)?.focus({ preventScroll: true });
        if (anchor) this.restoreScroll(anchor);
        else this.followHash(true);
        if (this.focus) this.setFocus(this.focusId || doc?.blocks[0]?.id);
        this.watchSections();
        this.fitTables();
        this.rev++;
    },

    // A table turns into row cards when each column gets less than ~150 px, so narrow columns do not stretch tall.
    // The analysis findings table is compact by itself (kit.css): only a narrow page column turns it into cards.
    fitTables() {
        const fit = () => {
            for (const table of this.$refs.doc.querySelectorAll('.sv-table:not(.sv-table--analysis)')) {
                const cols = Number(table.dataset.cols) || 1;
                table.classList.toggle('is-cards', cols > 1 && this.$refs.doc.clientWidth / cols < 150);
            }
        };
        fit();
        if (!this._tableObserver) {
            this._tableObserver = new ResizeObserver(() => fit());
            this._tableObserver.observe(this.$refs.doc);
        }
        this._fitTables = fit;
    },

    highlight() {
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        const docs = doc ? [doc.doc, viewFileOf(doc)] : ['views/overview.view.html'];
        this.orphans = applyHighlights(this.$refs.doc, MODEL.state.notes, docs);
    },

    // The current section for the outline: the topmost block in the upper third of the canvas.
    watchSections() {
        spy?.disconnect();
        const visible = new Map();
        spy = new IntersectionObserver((entries) => {
            for (const e of entries) {
                if (e.isIntersecting) visible.set(e.target.dataset.block, e.target);
                else visible.delete(e.target.dataset.block);
            }
            const top = [...visible.values()].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
            if (top) this.setActive(top.dataset.block);
        }, { root: this.scroller, rootMargin: '0px 0px -65% 0px', threshold: 0 });
        this.$refs.doc.querySelectorAll('.sv-block').forEach((el) => spy.observe(el));
    },

    setActive(blockId) {
        const id = baseId(blockId);
        if (this.activeId === id) return;
        this.activeId = id;
        const chapter = this.tree.find((c) => c.id === id || c.children.some((p) => p.id === id));
        this.activeChapter = chapter?.id ?? null;
    },

    scrollAnchor() {
        const box = this.scroller.getBoundingClientRect();
        const blocks = [...this.$refs.doc.querySelectorAll('.sv-block, .sv-insert')];
        const first = blocks.find((el) => el.getBoundingClientRect().bottom > box.top + 16);
        if (!first) return null;
        return { selector: first.id ? `#${CSS.escape(first.id)}` : `[data-insert="${CSS.escape(first.dataset.insert)}"]`, offset: first.getBoundingClientRect().top - box.top };
    },

    restoreScroll(anchor) {
        const el = this.$refs.doc.querySelector(anchor.selector);
        if (!el) return;
        const box = this.scroller.getBoundingClientRect();
        this.scroller.scrollTop += el.getBoundingClientRect().top - box.top - anchor.offset;
    },

    onScroll() {
        if (this.toolbar.show && !this.editor.show) this.toolbar.show = false;
        if (this.pop.show) this.pop.show = false;
        if (this.peek.show) this.hidePeek(0);
    },

    // Scroll the canvas so the fragment lands at reading height (a third of the way down), not at the centre of a tall block.
    scrollToRect(rect, mode = 'reading') {
        const box = this.scroller.getBoundingClientRect();
        const top = scrollTarget({ top: box.top, height: box.height, scrollTop: this.scroller.scrollTop }, rect, mode);
        this.scroller.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
    },

    // ------------------------------------------------------------------ navigation
    get docs() {
        void this.rev;
        if (!MODEL) return [];
        const decisions = MODEL.state.findings || {};
        const list = MODEL.docs.map((d) => ({
            doc: d.doc,
            label: d.label,
            open: (MODEL.findings[d.doc] || []).filter((f) => !decisions[f.id]).length,
        }));
        if (MODEL.views.overview?.length) list.unshift({ doc: 'overview', label: 'Overview', open: 0 });
        return list;
    },

    get tree() {
        void this.rev;
        const doc = MODEL?.docs.find((d) => d.doc === this.doc);
        if (!doc) return [];
        const decorate = (item) => ({ ...item, state: DELTA[item.id]?.state ?? 'unread', children: (item.children || []).map(decorate) });
        return outlineOf(doc.blocks, MODEL.state.reads?.[doc.doc] || {}).map(decorate);
    },

    get docTitle() {
        void this.rev;
        if (this.doc === 'overview') return 'Feature overview';
        return MODEL?.docs.find((d) => d.doc === this.doc)?.label ?? '';
    },

    get progress() {
        void this.rev;
        const doc = MODEL?.docs.find((d) => d.doc === this.doc);
        if (!doc) return { read: 0, total: 0, share: 0 };
        const reads = MODEL.state.reads?.[doc.doc] || {};
        const read = doc.blocks.filter((b) => reads[b.id]?.hash === b.hash).length;
        return { read, total: doc.blocks.length, share: doc.blocks.length ? Math.round((read / doc.blocks.length) * 100) : 0 };
    },

    get meta() {
        void this.rev;
        if (!MODEL) return '';
        return [MODEL.branch, MODEL.worktree !== 'main' ? `worktree ${MODEL.worktree}` : null].filter(Boolean).join(' · ');
    },

    blockTitle(id) {
        const doc = MODEL?.docs.find((d) => d.doc === this.doc);
        return doc?.blocks.find((b) => b.id === id)?.title.replace(/[*`]/g, '') ?? '';
    },

    open(doc, block = null) {
        this.doc = doc;
        this.blockFilter = null;
        this.outlineOpen = false;
        history.replaceState(null, '', `#doc=${encodeURIComponent(doc)}${block ? `&b=${encodeURIComponent(block)}` : ''}`);
        this.render();
        if (block) this.goBlock(block);
        else this.scroller.scrollTop = 0;
    },

    goTree(item) {
        this.outlineOpen = false;
        this.goBlock(item.id);
    },

    goBlock(id, { flashIt = true } = {}) {
        const el = this.$refs.doc.querySelector(`#${CSS.escape(`b-${id}`)}`);
        if (!el) return;
        el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
        this.setActive(id);
        if (flashIt) {
            el.classList.add('is-target');
            setTimeout(() => el.classList.remove('is-target'), 1600);
        }
        if (this.focus) this.setFocus(id);
    },

    goRef(ref) {
        const at = MODEL.allRefs[ref];
        if (!at) return this.say(`${ref} is not in the feature documents`);
        if (at.doc !== this.doc) this.open(at.doc);
        const target = this.$refs.doc.querySelector(`#${CSS.escape(`ref-${ref}`)}`);
        if (target) {
            target.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
            target.classList.add('is-target');
            setTimeout(() => target.classList.remove('is-target'), 1600);
        } else this.goBlock(at.block);
        return undefined;
    },

    // A place from the agent's reply (`--where`): an ID goes to its line; a section name goes to the block (the last
    // one for "Clarifications", where the newest session is at the bottom); otherwise a hint.
    goWhere(where) {
        if (MODEL.allRefs[where]) return this.goRef(where);
        const needle = where.toLowerCase();
        const hits = MODEL.docs.flatMap((d) => d.blocks.map((b) => ({ doc: d.doc, block: b })));
        const named = (b) => b.title.toLowerCase().includes(needle);
        const hit = hits.find(({ block }) => block.title.toLowerCase() === needle) || hits.find(({ block }) => named(block))
            || hits.findLast(({ block }) => block.crumbs?.some((c) => c.toLowerCase().includes(needle)));
        if (!hit) return this.say(`"${where}" was not found in the feature documents`);
        if (hit.doc !== this.doc) this.open(hit.doc);
        return this.goBlock(hit.block.id);
    },

    followHash(initial = false) {
        const params = new URLSearchParams(location.hash.slice(1));
        const ref = params.get('ref');
        const block = params.get('b');
        const doc = params.get('doc');
        if (doc && doc !== this.doc && MODEL && (doc === 'overview' || MODEL.docs.some((d) => d.doc === doc))) {
            this.doc = doc;
            this.render();
        }
        if (ref) this.goRef(ref);
        else if (block) this.goBlock(block, { flashIt: !initial });
    },

    embed(ref) {
        const at = MODEL?.allRefs[ref];
        if (!at) return null;
        const doc = MODEL.docs.find((d) => d.doc === at.doc);
        const block = doc.blocks.find((b) => b.id === at.block);
        const unit = block.units.find((u) => u.start === at.line && u.kind === 'item');
        const html = unit && !/^US\d+$/.test(ref) ? renderBlockBody({ ...block, units: [unit] }) : renderBlockBody(block);
        return { html, label: `${doc.label} · ${block.title}` };
    },

    // ------------------------------------------------------------------ panels and reading modes
    toggleOutline(value = !this.outlineOpen) {
        this.outlineOpen = value;
        if (value) this.panelOpen = false;
    },

    togglePanel(value = !this.panelOpen) {
        this.panelOpen = value;
        if (value) this.outlineOpen = false;
    },

    closeDrawers() {
        this.outlineOpen = false;
        this.panelOpen = false;
    },

    setFilter(key) {
        this.filter = key;
        storage.set('specview:filter', key);
    },

    setSize(delta) {
        this.size = clamp(this.size + delta, -2, 2);
        storage.set('specview:size', String(this.size));
    },

    toggleWide() {
        this.wide = !this.wide;
        storage.set('specview:wide', this.wide ? '1' : '0');
    },

    // ------------------------------------------------------------------ clicks and hover in the document
    docClick(event) {
        const action = event.target.closest('[data-action]');
        if (action) {
            const blockId = action.closest('[data-block]')?.dataset.block;
            const name = action.dataset.action;
            if (name === 'read') this.toggleRead(blockId);
            if (name === 'check') this.toggleCheck(action.closest('.sv-check'));
            if (name === 'findings') this.showPanel('findings', blockId);
            if (name === 'notes') this.showPanel('notes', blockId);
            if (name === 'diff') {
                const diff = action.nextElementSibling;
                diff.hidden = !diff.hidden;
            }
            return;
        }
        const ref = event.target.closest('a.sv-ref');
        if (ref) {
            event.preventDefault();
            this.pop.show = false;
            this.goRef(ref.dataset.ref);
            return;
        }
        const jump = event.target.closest('a[href^="#b="]');
        if (jump) {
            event.preventDefault();
            this.goBlock(decodeURIComponent(jump.getAttribute('href').slice(3)));
            return;
        }
        // Left alone, "./plan.md" would navigate to /f/<feature>/plan.md: an address with no route, no wt and no session.
        const link = event.target.closest('a[href]');
        const target = link && docLinkTarget(link.getAttribute('href'), this.doc, MODEL.feature, MODEL.docs);
        if (target) {
            event.preventDefault();
            if (target.doc) this.open(target.doc, target.block);
            else this.say(`${target.path} is not in the feature documents`);
            return;
        }
        if (!document.getSelection()?.isCollapsed) return;
        const noteId = noteAt(event);
        if (!noteId) return;
        this.showPeek(noteId, event.clientY);
        if (window.innerWidth >= 1280) this.focusNote(noteId);
    },

    // Hovering a highlight shows the note preview with its actions. Without a mouse (touch) a click opens it.
    docMove(event) {
        if (!canHover() || event.buttons || this.editor.show || this.toolbar.show || moveFrame) return;
        const { clientX, clientY } = event;
        moveFrame = requestAnimationFrame(() => {
            moveFrame = null;
            const noteId = noteAt({ clientX, clientY });
            this.$refs.doc.classList.toggle('is-over-note', !!noteId);
            if (noteId && noteId === this.peek.id && this.peek.show) {
                clearTimeout(peekHide);
                return;
            }
            clearTimeout(peekShow);
            if (noteId) peekShow = setTimeout(() => this.showPeek(noteId, clientY), this.peek.show ? 0 : PEEK_DELAY);
            else if (this.peek.show) this.hidePeek();
        });
    },

    docLeave() {
        clearTimeout(peekShow);
        this.$refs.doc.classList.remove('is-over-note');
        if (this.peek.show) this.hidePeek();
    },

    showPeek(noteId, y) {
        const note = MODEL.state.notes.find((n) => n.id === noteId);
        const range = noteRange(noteId);
        if (!note || !range) return;
        clearTimeout(peekHide);
        const rect = lineRect(range, y);
        const width = Math.min(360, window.innerWidth - 24);
        const above = rect.bottom + GAP + 220 > window.innerHeight && rect.top > 240;
        this.peek = {
            show: true, id: noteId, above, html: notePreviewHtml(note),
            x: clamp(rect.left, 12, window.innerWidth - width - 12),
            y: above ? rect.top - GAP : rect.bottom + GAP,
        };
    },

    hidePeek(delay = PEEK_GRACE) {
        clearTimeout(peekShow);
        clearTimeout(peekHide);
        const hide = () => {
            this.peek.show = false;
            this.peek.id = null;
        };
        if (delay) peekHide = setTimeout(hide, delay);
        else hide();
    },

    keepPeek() {
        clearTimeout(peekHide);
    },

    peekAction(event) {
        const button = event.target.closest('[data-note-action]');
        if (!button) return;
        const note = MODEL.state.notes.find((n) => n.id === button.dataset.note);
        const range = noteRange(button.dataset.note);
        this.hidePeek(0);
        if (!note) return;
        const name = button.dataset.noteAction;
        if (name === 'edit') this.editNote(note, range?.getBoundingClientRect());
        if (name === 'delete') this.deleteNote(note.id);
        if (name === 'open' || name === 'reply') this.focusNote(note.id, { reply: name === 'reply' });
    },

    docOver(event) {
        const ref = event.target.closest('a.sv-ref');
        if (!ref || matchMedia('(hover: none)').matches) return;
        const at = MODEL.allRefs[ref.dataset.ref];
        const rect = ref.getBoundingClientRect();
        const { text, meta } = at ? refPreview(ref.dataset.ref, at.text) : { text: 'Not in the feature documents', meta: '' };
        const doc = at ? MODEL.docs.find((d) => d.doc === at.doc)?.label : '';
        const width = Math.min(440, window.innerWidth - 24);
        this.pop = {
            show: true,
            x: clamp(rect.left, 12, window.innerWidth - width - 12),
            y: rect.bottom + 160 > window.innerHeight ? Math.max(12, rect.top - 170) : rect.bottom + 6,
            html: `<div class="sv-pop-title">${escapeHtml(ref.dataset.ref)}${meta ? `<span class="sv-pop-meta">${escapeHtml(meta)}</span>` : ''}</div><div>${renderInline(text.length > 320 ? `${text.slice(0, 320)}…` : text)}</div>${doc ? `<div class="sv-pop-doc">${escapeHtml(doc)}</div>` : ''}`,
        };
    },

    docOut(event) {
        if (event.target.closest('a.sv-ref')) this.pop.show = false;
    },

    docMouseUp() {
        setTimeout(() => {
            if (this.editor.show) return;
            const selection = currentSelection(this.$refs.doc);
            this.selection = selection;
            if (!selection) {
                this.toolbar.show = false;
                return;
            }
            const r = selection.rect;
            const width = 128;
            const y = r.top - 56 < 120 ? r.bottom + GAP : r.top - 52;
            this.toolbar = { show: true, x: clamp(r.left + r.width / 2 - width / 2, 12, window.innerWidth - width - 12), y };
        }, 0);
    },

    // ------------------------------------------------------------------ notes
    placeEditor(rect) {
        const width = Math.min(440, window.innerWidth - 24);
        const height = 300;
        const below = rect.bottom + GAP;
        return {
            x: clamp(rect.left, 12, window.innerWidth - width - 12),
            y: below + height > window.innerHeight ? Math.max(12, rect.top - height - GAP) : below,
        };
    },

    // A note made from a selection is always a comment: the agent reads the intent (edit, question, removal) from the
    // text or asks.
    startNote() {
        const s = this.selection;
        if (!s) return;
        this.toolbar.show = false;
        this.editor = {
            show: true,
            ...this.placeEditor(s.rect),
            kind: 'comment', quote: s.anchor.exact, text: '', replacement: '',
            id: null, doc: s.doc, block: s.block, anchor: s.anchor,
        };
        this.$nextTick(() => this.$refs.editorText?.focus());
    },

    // The editor opens next to the quote when started from the preview, or to the left of the card in the panel.
    editNote(note, quoteRect = null) {
        const card = quoteRect ? null : document.getElementById(`note-${note.id}`)?.getBoundingClientRect();
        const width = Math.min(440, window.innerWidth - 24);
        const place = quoteRect ? this.placeEditor(quoteRect) : null;
        this.editor = {
            show: true,
            x: place?.x ?? (card ? clamp(card.left - width - GAP, 12, window.innerWidth - width - 12) : (window.innerWidth - width) / 2),
            y: place?.y ?? (card ? clamp(card.top, 12, window.innerHeight - 320) : 80),
            kind: note.kind, quote: note.anchor?.exact || '', text: note.text || '', replacement: note.replacement || '',
            id: note.id, doc: note.doc, block: note.block, anchor: note.anchor,
        };
        this.$nextTick(() => this.$refs.editorText?.focus());
    },

    async saveNote() {
        const e = this.editor;
        const note = { id: e.id || newId(), doc: e.doc, block: e.block, kind: e.kind, text: e.text, anchor: e.anchor };
        if (e.kind === 'replace') note.replacement = e.replacement;
        this.editor.show = false;
        document.getSelection()?.removeAllRanges();
        await this.ops([{ op: 'upsertNote', note }]);
        this.panel = 'notes';
    },

    cancelNote() {
        this.editor.show = false;
    },

    async deleteNote(id) {
        await this.ops([{ op: 'deleteNote', id }]);
    },

    async replyNote(id) {
        const text = (this.replies[id] || '').trim();
        if (!text) return;
        this.replies[id] = '';
        await this.ops([{ op: 'reply', id, by: 'me', text }]);
    },

    // The note card in the panel. Only the card list is scrolled: scrollIntoView would also shift the wrappers with
    // overflow: hidden while the panel is a drawer that is still off screen.
    focusNote(id, { reply = false } = {}) {
        this.showPanel('notes');
        this.$nextTick(() => {
            const card = document.getElementById(`note-${id}`);
            const list = card?.closest('.sv-comments');
            if (!card || !list) return;
            const box = list.getBoundingClientRect();
            const rect = card.getBoundingClientRect();
            list.scrollTop = scrollTarget({ top: box.top, height: box.height, scrollTop: list.scrollTop }, { top: rect.top, height: Math.min(rect.height, box.height) }, 'nearest');
            card.classList.add('is-flash');
            setTimeout(() => card.classList.remove('is-flash'), 1600);
            if (reply) card.querySelector('.sv-reply-box textarea')?.focus({ preventScroll: true });
        });
        flash(id);
    },

    // From the card straight to the quote: a block can be taller than the screen, and its centre does not show the quote.
    async jumpToNote(note) {
        if (window.innerWidth < 1280) this.panelOpen = false;
        if (!noteRange(note.id)) {
            this.goBlock(note.block);
            return;
        }
        if (this.focus && baseId(note.block) !== this.focusId) this.setFocus(baseId(note.block));
        if (!noteRange(note.id).getClientRects().length && this.filter !== 'all') {
            this.setFilter('all'); // the quote is in a block the filter hides
            await this.$nextTick();
        }
        this.scrollToRect(noteRange(note.id).getBoundingClientRect());
        this.setActive(note.block);
        flash(note.id);
    },

    get notes() {
        void this.rev;
        if (!MODEL) return { open: [], closed: [] };
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        const docs = doc ? [doc.doc, viewFileOf(doc)] : ['views/overview.view.html'];
        const titles = Object.fromEntries((doc?.blocks || []).map((b) => [b.id, b.title]));
        const all = MODEL.state.notes
            .filter((n) => docs.includes(n.doc) && (!this.blockFilter || n.block === this.blockFilter))
            .map((n) => ({ ...n, where: titles[n.block] || 'Enrichment', orphan: this.orphans.includes(n.id) }));
        return { open: all.filter((n) => OPEN_STATUSES.has(n.status)), closed: all.filter((n) => !OPEN_STATUSES.has(n.status)) };
    },

    // ------------------------------------------------------------------ findings
    get findings() {
        void this.rev;
        if (!MODEL || this.doc === 'overview') return [];
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        const titles = Object.fromEntries(doc.blocks.map((b) => [b.id, b.title]));
        const decisions = MODEL.state.findings || {};
        return sortFindings(MODEL.findings[this.doc] || [])
            .filter((f) => !this.blockFilter || f.block === this.blockFilter)
            .map((f) => ({ ...f, where: (titles[f.block] || 'Document').replace(/[*`]/g, ''), decision: decisions[f.id] || null }));
    },

    // The last batch the agent closed with a summary (`specview.mjs done`), until it is hidden.
    get doneBatch() {
        void this.rev;
        const last = (MODEL?.state.batches || []).filter((b) => b.done).at(-1);
        if (!last || MODEL.state.ui?.doneSeen === last.id) return null;
        const statuses = [
            ...MODEL.state.notes.filter((n) => last.notes.includes(n.id)).map((n) => n.status),
            ...last.findings.map((id) => MODEL.state.findings[id]?.outcome?.status).filter(Boolean),
        ];
        const count = (status) => statuses.filter((s) => s === status).length;
        return { id: last.id, summary: last.done.summary, at: last.done.at, applied: count('applied'), answered: count('answered'), asked: count('asked'), rejected: count('rejected') };
    },

    hideDone(id) {
        return this.ops([{ op: 'ui', patch: { doneSeen: id } }]);
    },

    get openFindings() {
        return this.findings.filter((f) => !f.decision).length;
    },

    async decide(finding, decision) {
        const current = MODEL.state.findings?.[finding.id];
        const text = (this.reasons[finding.id] ?? current?.text ?? '').trim();
        if (current?.decision === decision && !current.batch) return this.ops([{ op: 'decide', finding: finding.id, decision: null }]);
        if (decision === 'dismiss' && !text) {
            this.say('Give a reason for "Not a problem", or the next review will raise the finding again');
            return undefined;
        }
        return this.ops([{ op: 'decide', finding: finding.id, decision, text }]);
    },

    showPanel(name, blockId = null) {
        this.panel = name;
        this.blockFilter = blockId;
        this.togglePanel(true);
    },

    // ------------------------------------------------------------------ read marks
    async toggleRead(blockId) {
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        const block = doc?.blocks.find((b) => b.id === blockId);
        if (!block) return undefined;
        const read = MODEL.state.reads?.[doc.doc]?.[blockId]?.hash === block.hash;
        if (read) return this.ops([{ op: 'unread', doc: doc.doc, ids: [blockId] }]);
        await this.ops([{ op: 'markRead', doc: doc.doc, entries: { [blockId]: readEntry(block) } }, { op: 'known', doc: doc.doc, ids: doc.blocks.map((b) => b.id) }]);
        if (this.focus) this.step(1);
        return undefined;
    },

    async readAll() {
        const doc = MODEL.docs.find((d) => d.doc === this.doc);
        if (!doc) return;
        const entries = Object.fromEntries(doc.blocks.map((b) => [b.id, readEntry(b)]));
        await this.ops([{ op: 'markRead', doc: doc.doc, entries }, { op: 'known', doc: doc.doc, ids: Object.keys(entries) }]);
    },

    // ------------------------------------------------------------------ checklist marks
    // The wanted state of a checkbox on top of the state in the markdown. CSS draws the "Not sent" / "Waiting for the
    // agent" label from data-pending: text in the DOM would shift the note anchors in the block.
    applyChecks() {
        const marks = MODEL.state.checks?.[this.doc] || {};
        for (const row of this.$refs.doc.querySelectorAll('.sv-check[data-check]')) {
            const md = row.dataset.md === 'true';
            const mark = marks[row.dataset.check];
            const pending = !!mark && mark.checked !== md;
            row.querySelector('.sv-check-box')?.setAttribute('aria-checked', String(pending ? mark.checked : md));
            if (pending) row.dataset.pending = mark.batch ? 'sent' : 'draft';
            else delete row.dataset.pending;
        }
    },

    // A click on a checkbox puts a mark into the batch for the agent. Going back to the markdown state removes it.
    async toggleCheck(row) {
        if (!row || !isChecklistDoc(this.doc)) return;
        const box = row.querySelector('.sv-check-box');
        const item = row.dataset.check;
        const md = row.dataset.md === 'true';
        const next = box.getAttribute('aria-checked') !== 'true';
        const source = MODEL.docs.find((d) => d.doc === this.doc);
        const text = checklistItems(source?.text || '').find((i) => i.key === item)?.text ?? '';
        box.setAttribute('aria-checked', String(next)); // right away, without waiting for the server
        await this.ops([{ op: 'check', doc: this.doc, item, checked: next === md ? null : next, text }]);
    },

    // The agent changed the markdown the way the mark asked, so the mark is no longer needed.
    syncChecks() {
        const done = settledChecks(MODEL.state.checks, MODEL.docs).map(({ doc, item }) => ({ op: 'check', doc, item, checked: null }));
        if (done.length) this.ops(done);
    },

    // ------------------------------------------------------------------ sending
    get pending() {
        void this.rev;
        if (!MODEL) return { notes: 0, findings: 0, checks: 0, total: 0, problems: [] };
        const p = pendingFor(MODEL.state);
        const counts = { notes: p.notes.length, findings: p.findings.length, checks: p.checks.length };
        return { ...counts, total: counts.notes + counts.findings + counts.checks, problems: problemsOf(MODEL.state) };
    },

    get pendingText() {
        const { notes, findings, checks, total } = this.pending;
        if (!total) return 'Nothing to send';
        const parts = [];
        if (notes) parts.push(`${notes} ${plural(notes, 'note', 'notes')}`);
        if (findings) parts.push(`${findings} ${plural(findings, 'decision', 'decisions')}`);
        if (checks) parts.push(`${checks} ${plural(checks, 'checklist mark', 'checklist marks')}`);
        return `Copy prompt: ${parts.join(' · ')}`;
    },

    get liveSessions() {
        void this.rev;
        return pickSessions(this.sessions, { base: MODEL?.worktreePath, preferred: this.route.session });
    },

    sessionLabel(s) {
        const own = s.id === this.route.session ? ' · opened this viewer' : '';
        return `${s.title || 'session'} · ${s.id.slice(0, 8)}${own}`;
    },

    async send(session = null) {
        this.sessionMenu = false;
        const res = await fetch(`/api/send/${encodeURIComponent(MODEL.feature)}`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wt: this.route.wt, session }),
        });
        const body = await res.json();
        if (!res.ok) {
            this.say(body.problems?.length ? `Nothing to send: ${body.problems.length} ${plural(body.problems.length, 'item is', 'items are')} not ready` : 'Nothing to send');
            return;
        }
        MODEL.state = body.state;
        this.render({ keepScroll: true });
        if (session) {
            this.say(`Batch ${body.batch} is queued for the session — the agent will pick it up when it is free`);
            return;
        }
        this.prompt = { text: body.prompt, batch: body.batch };
        try {
            await navigator.clipboard.writeText(body.prompt);
            this.say('Prompt copied — paste it into the agent chat');
        } catch {
            this.say('Copy the prompt from the dialog');
        }
        this.$refs.promptDialog.showModal();
    },

    async copyAgain() {
        try {
            await navigator.clipboard.writeText(this.prompt.text);
            this.say('Copied');
        } catch {
            this.say('Clipboard is unavailable — select the text manually');
        }
    },

    // ------------------------------------------------------------------ reset my work
    // Resets only the human's state (a backup stays next to it), not the agent's reviews or the markdown edits it has
    // already made.
    get resetCounts() {
        void this.rev;
        return MODEL ? stateCounts(MODEL.state) : { notes: 0, findings: 0, checks: 0, reads: 0, batches: 0 };
    },

    resetLine(n, one, many) {
        return `${n} ${plural(n, one, many)}`;
    },

    openReset() {
        this.$refs.resetDialog.showModal();
    },

    async confirmReset() {
        this.$refs.resetDialog.close();
        const res = await fetch(`/api/reset/${encodeURIComponent(MODEL.feature)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        const body = await res.json();
        if (!res.ok) {
            this.say(`Not reset: ${body.error || res.statusText}`);
            return;
        }
        MODEL.state = body.state;
        this.replies = {};
        this.reasons = {};
        this.render({ keepScroll: true });
        this.say(body.backup ? `Reset. Backup: ${body.backup}` : 'Reset: there was no saved state yet');
    },

    // ------------------------------------------------------------------ theme, focus, keyboard, odds and ends
    applyTheme() {
        if (this.theme === 'auto') delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = this.theme;
    },

    cycleTheme() {
        this.theme = { auto: 'light', light: 'dark', dark: 'auto' }[this.theme];
        storage.set('specview:theme', this.theme);
        this.applyTheme();
    },

    get themeLabel() {
        return { auto: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' }[this.theme];
    },

    toggleFocus() {
        this.focus = !this.focus;
        if (this.focus) this.$nextTick(() => this.setFocus(this.currentBlockId()));
        else this.$refs.doc.querySelectorAll('.is-focus').forEach((el) => el.classList.remove('is-focus'));
    },

    setFocus(id) {
        if (!id) return;
        this.focusId = id;
        this.$refs.doc.querySelectorAll('.is-focus').forEach((el) => el.classList.remove('is-focus'));
        this.$refs.doc.querySelector(`#${CSS.escape(`b-${id}`)}`)?.classList.add('is-focus');
        this.setActive(id);
        this.scroller.scrollTop = 0;
    },

    currentBlockId() {
        const box = this.scroller.getBoundingClientRect();
        const blocks = [...this.$refs.doc.querySelectorAll('.sv-block')];
        return (blocks.find((el) => el.getBoundingClientRect().bottom > box.top + 24) || blocks[0])?.dataset.block;
    },

    step(delta) {
        const ids = [...this.$refs.doc.querySelectorAll('.sv-block')].map((el) => el.dataset.block);
        const current = this.focus ? this.focusId : this.currentBlockId();
        const next = ids[clamp(ids.indexOf(current) + delta, 0, ids.length - 1)];
        if (this.focus) this.setFocus(next);
        else this.goBlock(next, { flashIt: false });
    },

    key(event) {
        if (event.target.closest('input, textarea, select, [contenteditable]')) {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && this.editor.show) {
                event.preventDefault();
                this.saveNote();
            }
            if (event.key === 'Escape') this.editor.show = false;
            return;
        }
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (this.toolbar.show && event.key === 'c') {
            event.preventDefault();
            this.startNote();
            return;
        }
        if (event.key === 'Escape') {
            this.toolbar.show = false;
            this.editor.show = false;
            this.pop.show = false;
            this.hidePeek(0);
            this.closeDrawers();
            return;
        }
        if (event.key === 'j') this.step(1);
        if (event.key === 'k') this.step(-1);
        if (event.key === 'f') this.toggleFocus();
        if (event.key === 'r') this.toggleRead(this.focus ? this.focusId : this.currentBlockId());
    },

    say(text) {
        this.toast = text;
        clearTimeout(this._toast);
        this._toast = setTimeout(() => { this.toast = ''; }, 3200);
    },

    ago(iso) {
        if (!iso) return '';
        const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
        if (minutes < 1) return 'just now';
        if (minutes < 60) return `${minutes} min ago`;
        const hours = Math.round(minutes / 60);
        if (hours < 24) return `${hours} ${plural(hours, 'hour', 'hours')} ago`;
        const days = Math.round(hours / 24);
        if (days < 7) return `${days} ${plural(days, 'day', 'days')} ago`;
        return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    },

    groupedFeatures() {
        const groups = {};
        for (const f of this.features) (groups[f.worktree] ||= []).push(f);
        return Object.entries(groups).map(([worktree, items]) => ({ worktree, items }));
    },

    when(ms) {
        return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    },
}));

window.Alpine = Alpine;
Alpine.start();
