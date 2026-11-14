// The preview of a note on hovering its highlight: the kind, what was written, the agent's last reply, the
// status and the actions (edit or delete a draft, reply to a sent note; open any note in the panel).
import { escapeHtml } from '../render/md.js';
import { icon } from './icons.js';

export const KIND_LABELS = { comment: 'Comment', question: 'Question', replace: 'Replace', insert: 'Insert', delete: 'Delete' };
export const STATUS_LABELS = { draft: 'Draft', sent: 'Sent', applied: 'Applied', answered: 'Answered', asked: 'Question for you', rejected: 'Rejected', orphaned: 'Quote not found' };

const TEXT_MAX = 600;
const short = (text) => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX).trim()}…` : text);
const paragraph = (html) => `<p class="sv-peek-text">${html}</p>`;

function bodyOf(note) {
    const text = (note.text || '').trim();
    const parts = [];
    if (note.kind === 'replace') parts.push(paragraph(`<span class="sv-arrow">→</span> ${escapeHtml(short((note.replacement || '').trim()))}`));
    if (note.kind === 'delete' && !text) parts.push(paragraph('Remove this fragment'));
    if (text) parts.push(paragraph(escapeHtml(short(text))));
    return parts.join('');
}

function replyOf(note) {
    const last = note.replies?.at(-1);
    if (!last) return '';
    const more = note.replies.length > 1 ? ` <span class="sv-peek-more">${note.replies.length - 1} more in the thread</span>` : '';
    const where = last.where?.length ? `<span class="sv-peek-more">${escapeHtml(last.where.join(', '))}</span>` : '';
    return `<div class="sv-peek-reply" data-by="${last.by === 'agent' ? 'agent' : 'me'}"><span class="sv-card-name">${last.by === 'agent' ? 'Agent' : 'You'}</span>${more}${paragraph(escapeHtml(short(last.text || '')))}${where}</div>`;
}

const action = (name, id, label, glyph, extra = '') => `<button type="button" class="sv-btn sv-btn-sm${extra}" data-note-action="${name}" data-note="${escapeHtml(id)}">${icon(glyph)}<span>${label}</span></button>`;

export function notePreviewHtml(note) {
    const draft = note.status === 'draft';
    const actions = draft
        ? action('edit', note.id, 'Edit', 'edit') + action('delete', note.id, 'Delete', 'delete', ' sv-danger')
        : action('reply', note.id, 'Reply', 'comment');
    return `<header class="sv-peek-head"><span class="sv-kind" data-kind="${escapeHtml(note.kind)}">${KIND_LABELS[note.kind] || escapeHtml(note.kind)}</span>`
        + `<span class="sv-status" data-status="${escapeHtml(note.status)}">${STATUS_LABELS[note.status] || escapeHtml(note.status)}</span>`
        + `<button type="button" class="sv-iconbtn sv-iconbtn--sm" data-note-action="open" data-note="${escapeHtml(note.id)}" aria-label="Open in the panel" title="Open in the panel">${icon('panel')}</button></header>`
        + bodyOf(note) + replyOf(note)
        + `<footer class="sv-peek-actions">${actions}</footer>`;
}
