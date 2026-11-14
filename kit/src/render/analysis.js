// The /speckit.analyze report (analysis.md): its findings table is shown compactly rather than as a generic
// table, which with six columns already turned into cards at ~900 px. ID, severity badge, category, the summary
// with the recommendation under it, location. The cell text is the same as in the markdown (the "→" arrow is
// drawn by CSS), so notes still anchor to their quotes.
import { analysisRows } from '../core/analysis.js';
import { renderBlockBody } from './adapters.js';
import { escapeHtml, renderInline } from './md.js';

function rowHtml(row) {
    const ask = row.recommendation ? `<div class="sv-an-ask">${renderInline(row.recommendation)}</div>` : '';
    return `<tr data-sev="${row.sev}">`
        + `<td class="sv-an-id">${escapeHtml(row.id)}</td>`
        + `<td class="sv-an-sev"><span class="sv-sev" data-sev="${row.sev}">${escapeHtml(row.severity)}</span></td>`
        + `<td class="sv-an-cat">${renderInline(row.category)}</td>`
        + `<td class="sv-an-sum"><div>${renderInline(row.summary)}</div>${ask}</td>`
        + `<td class="sv-an-loc">${renderInline(row.location)}</td></tr>`;
}

export function analysisTable(unit) {
    const rows = analysisRows(unit.text);
    if (!rows) return null;
    const head = ['ID', 'Severity', 'Category', 'Summary', 'Location'].map((h) => `<th>${h}</th>`).join('');
    return `<div class="sv-table sv-table--analysis"><table><thead><tr>${head}</tr></thead><tbody>${rows.map(rowHtml).join('')}</tbody></table></div>`;
}

export const analysisBody = (block) => renderBlockBody(block, { table: analysisTable });
