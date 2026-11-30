import { checklistItems, parseCheckRef } from '../../../kit/src/core/checks.js';
import { digest, norm } from '../../../kit/src/core/hash.js';
import { buildPrompt } from '../../../kit/src/core/prompt.js';
import { applyOps, emptyState } from '../../../kit/src/core/state.js';
import { buildModel } from '../../../kit/src/ui/model.js';

const fixId = 'untestable:FR-009';
const command = '/speckit-specview-apply';
const fixedSummary = 'I updated FR-009 and US3·AS2. Both now give admins a one-minute notification deadline.';

function deliveryMessage(state, batch, prompt) {
    const items = [];
    for (const id of batch.notes) {
        const n = state.notes.find((note) => note.id === id);
        const comment = n.replies.filter((reply) => reply.by === 'me').at(-1)?.text || n.text || n.anchor?.exact;
        items.push(`${n.doc} · ${comment}${n.replacement ? ' → ' + n.replacement : ''}`);
    }
    const labels = { fix: 'Fix', dismiss: 'Not a problem', later: 'Later' };
    for (const id of batch.findings) {
        const { decision, text } = state.findings[id];
        items.push(`${labels[decision]} · ${id}${text ? ' · ' + text : ''}`);
    }
    for (const ref of batch.checks || []) {
        const { doc, item } = parseCheckRef(ref);
        const mark = state.checks[doc][item];
        items.push(`${mark.checked ? 'Check' : 'Uncheck'} · ${mark.text}`);
    }
    return { by: 'user', text: items.join('\n'), prompt, batch: batch.id };
}

function answerBatch(data, batch, docs, now) {
    const ops = [{ op: 'ack', batch: batch.id, via: 'session:demo-session' }];
    const replies = [];
    const links = [];
    for (const id of batch.notes) {
        const note = data.state.notes.find((n) => n.id === id);
        if (note?.batch !== batch.id) continue;
        const text = note.replies.filter((r) => r.by === 'me').at(-1)?.text || note.text || note.replacement || note.anchor?.exact;
        const reply = `Received your ${note.kind} on ${note.doc}: “${text}”.`;
        replies.push(reply);
        ops.push({ op: 'resolve', ids: [id], status: 'answered', text: reply });
    }
    for (const id of batch.findings) {
        const decision = data.state.findings[id];
        if (decision?.batch !== batch.id) continue;
        if (decision.decision !== 'fix') {
            replies.push(`${id} recorded as ${decision.decision === 'later' ? 'Later' : 'Not a problem'}.`);
            continue;
        }
        const doc = docs.find((d) => d.doc === 'spec.md');
        if (id === fixId && !decision.text && doc.text.includes('notify workspace admins quickly') && doc.text.includes('workspace admins are notified quickly')) {
            data.edits[doc.doc] = doc.text.replace('notify workspace admins quickly', 'notify workspace admins within one minute')
                .replace('workspace admins are notified quickly', 'workspace admins are notified within one minute');
            ops.push({ op: 'outcome', ids: [id], status: 'applied', text: fixedSummary, where: ['FR-009', 'US3·AS2'] });
            replies.unshift(fixedSummary);
            links.push(['Read FR-009', '#doc=spec.md&ref=FR-009'], ['Read US3·AS2', '#doc=spec.md&ref=US3%C2%B7AS2']);
        } else {
            const reason = 'This simulated agent can apply the suggested one-minute fix to FR-009. This request needs a separate review.';
            ops.push({ op: 'outcome', ids: [id], status: 'rejected', text: reason });
            replies.push(`${id}: ${reason}`);
        }
    }
    for (const ref of batch.checks || []) {
        const { doc, item } = parseCheckRef(ref);
        const mark = data.state.checks[doc]?.[item];
        if (mark?.batch !== batch.id) continue;
        const source = data.edits[doc] ?? docs.find((d) => d.doc === doc).text;
        const row = checklistItems(source).find((c) => c.key === item);
        if (!row) continue;
        const lines = source.split('\n');
        lines[row.line - 1] = lines[row.line - 1].replace(/\[[ xX]\]/, mark.checked ? '[x]' : '[ ]');
        data.edits[doc] = lines.join('\n');
        replies.push(`${mark.checked ? 'Checked' : 'Unchecked'} “${row.text}” in ${doc}.`);
        ops.push({ op: 'check', doc, item, checked: null });
    }
    const summary = replies.join('\n\n') || 'Received your review.';
    ops.push({ op: 'done', batch: batch.id, summary });
    data.state = applyOps(data.state, ops, now);
    data.messages.push({ by: 'agent', text: summary, links });
}

// All state for a visit is committed together, including the exact chat transcript and edited markdown.
export function createSession(seed, saved, persist) {
    let data = saved || { state: emptyState(seed.feature), edits: {}, messages: [], copied: {} };
    const commit = (next) => { persist(next); data = next; };
    function payload() {
        const docs = seed.docs.map((doc) => {
            const text = data.edits[doc.doc];
            return text === undefined ? doc : { ...doc, text, hash: digest(norm(text)) };
        });
        return { ...seed, docs, state: data.state };
    }

    return {
        feature: seed.feature, payload,
        get messages() { return data.messages; },
        update(ops) {
            const state = applyOps(data.state, ops, new Date().toISOString());
            commit({ ...data, state });
            return state;
        },
        send(deliver) {
            const now = new Date().toISOString();
            const next = structuredClone(data);
            const id = `B-${now.replace(/\D/g, '').slice(2, 8)}-${String(data.state.batches.length + 1).padStart(6, '0')}`;
            next.state = applyOps(next.state, [{ op: 'send', batch: id }], now);
            const batch = next.state.batches.find((b) => b.id === id);
            if (!batch) throw new Error('Nothing to send');
            const model = buildModel(payload());
            const findings = Object.fromEntries(Object.values(model.findings).flat().map((f) => [f.id, f]));
            const titles = Object.fromEntries(model.docs.flatMap((d) => d.blocks.map((b) => [b.id, b.title])));
            const { text: prompt } = buildPrompt(next.state, id, { command, findings, titles });
            const message = deliveryMessage(next.state, batch, prompt);
            if (deliver) {
                next.messages.push(message);
                answerBatch(next, batch, model.docs, now);
            } else {
                next.copied[id] = message;
            }
            commit(next);
            return { state: next.state, prompt, batch: id, documentsChanged: deliver, receipt: 'Review delivered to the demo chat' };
        },
        chat(text) {
            const next = structuredClone(data);
            const copied = Object.entries(next.copied).find(([, message]) => text === message.prompt);
            if (copied) {
                const [id, message] = copied;
                next.messages.push(message);
                answerBatch(next, next.state.batches.find((b) => b.id === id), payload().docs, new Date().toISOString());
                delete next.copied[id];
            } else {
                next.messages.push({ by: 'user', text }, { by: 'agent', text: 'I can walk you through the Team invites review. Open the finding, choose Fix, then send it to this session.', links: [['Review FR-009', '#doc=spec.md&ref=FR-009&panel=findings']] });
            }
            commit(next);
        },
    };
}
