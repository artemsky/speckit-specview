// The /speckit.analyze report (analysis.md in the feature cache) → findings. The report is a review in itself, so
// the agent writes no separate JSON for it: the rows of its findings table become cards with the same decisions
// (fix / not a problem / later).

const COLUMNS = {
    id: /^id$/i,
    category: /^category$/i,
    severity: /^severity$/i,
    location: /^(location\(s\)|locations?)$/i,
    summary: /^summary$/i,
    recommendation: /^recommendation$/i,
};
const SEVERITY = { critical: 'high', high: 'high', medium: 'med', med: 'med', low: 'low' };

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());

// The rows of the report's findings table (the table's markdown) or null when it is some other table (no ID or
// severity column). The renderer shows the table compactly with the same parser (render/analysis.js).
export function analysisRows(tableText) {
    const [head, , ...rows] = tableText.split('\n');
    const header = cells(head);
    const col = Object.fromEntries(Object.entries(COLUMNS).map(([key, re]) => [key, header.findIndex((h) => re.test(h))]));
    if (col.severity < 0 || col.id < 0) return null;
    return rows.map(cells).filter((c) => c[col.id]).map((c) => {
        const pick = (key) => (col[key] >= 0 ? c[col[key]] || '' : '');
        return {
            id: pick('id'),
            category: pick('category'),
            severity: pick('severity'),
            sev: SEVERITY[pick('severity').toLowerCase()] || 'med',
            location: pick('location'),
            summary: pick('summary'),
            recommendation: pick('recommendation'),
        };
    });
}

export function analysisFindings(blocks) {
    const out = [];
    for (const block of blocks) {
        for (const unit of block.units) {
            if (unit.kind !== 'table') continue;
            for (const row of analysisRows(unit.text) ?? []) {
                out.push({
                    id: `analysis:${row.id}`,
                    flag: row.category || 'analysis',
                    sev: row.sev,
                    location: row.location,
                    text: row.summary,
                    ask: row.recommendation,
                    source: 'analysis',
                    block: block.id,
                });
            }
        }
    }
    return out;
}
