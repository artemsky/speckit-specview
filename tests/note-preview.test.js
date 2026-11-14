// The preview of a note on hovering highlighted text: what it is, what was written, what the agent replied, what
// can be done.
import { describe, expect, it } from 'vitest';
import { notePreviewHtml } from '../kit/src/ui/note-preview.js';

const base = { id: 'N-1', kind: 'question', text: 'Who can <resend> it?', anchor: { exact: 'resend' }, status: 'draft', replies: [], updatedAt: '2026-10-15T10:00:00Z' };

describe('notePreviewHtml', () => {
    it('shows the kind, the escaped text and edit/delete for a draft', () => {
        const html = notePreviewHtml(base);
        expect(html).toContain('<span class="sv-kind" data-kind="question">Question</span>');
        expect(html).toContain('Who can &lt;resend&gt; it?');
        expect(html).toContain('data-note-action="edit" data-note="N-1"');
        expect(html).toContain('data-note-action="delete" data-note="N-1"');
        expect(html).toContain('<span class="sv-status" data-status="draft">Draft</span>');
        expect(html).toContain('data-note-action="open" data-note="N-1" aria-label="Open in the panel"');
    });

    it('shows the replacement of a replace note', () => {
        expect(notePreviewHtml({ ...base, kind: 'replace', text: '', replacement: 'within 7 days' })).toContain('<span class="sv-arrow">→</span> within 7 days');
    });

    it('shows the last reply of the agent and offers to answer instead of editing a sent note', () => {
        const html = notePreviewHtml({ ...base, status: 'answered', replies: [{ by: 'agent', text: 'Owners and admins', at: '2026-10-15T11:00:00Z' }] });
        expect(html).toContain('<span class="sv-card-name">Agent</span>');
        expect(html).toContain('Owners and admins');
        expect(html).toContain('data-note-action="reply" data-note="N-1"');
        expect(html).not.toContain('data-note-action="edit"');
        expect(html).toContain('<span class="sv-status" data-status="answered">Answered</span>');
    });

    it('names the places the agent changed under its reply', () => {
        const html = notePreviewHtml({ ...base, status: 'applied', replies: [{ by: 'agent', text: 'Changed', at: '2026-10-15T11:00:00Z', where: ['FR-021', 'UI-<30>'] }] });
        expect(html).toContain('FR-021, UI-&lt;30&gt;');
    });

    it('says the agent asks and offers to answer', () => {
        const html = notePreviewHtml({ ...base, kind: 'comment', status: 'asked', replies: [{ by: 'agent', text: 'Replace or add?', at: '2026-10-15T11:00:00Z' }] });
        expect(html).toContain('<span class="sv-status" data-status="asked">Question for you</span>');
        expect(html).toContain('data-note-action="reply" data-note="N-1"');
    });
});
