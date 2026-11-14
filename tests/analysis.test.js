// The analyze report → findings with decisions (the same mechanism as a review), without a separate review by the agent.
import { describe, expect, it } from 'vitest';
import { buildBlocks } from '../kit/src/core/blocks.js';
import { analysisFindings, analysisRows } from '../kit/src/core/analysis.js';
import { analysisBody } from '../kit/src/render/analysis.js';

const REPORT = `# Analysis: Team invites

## Specification Analysis Report

| ID | Category | Severity | Location(s) | Summary | Recommendation |
|----|----------|----------|-------------|---------|----------------|
| A1 | Duplication | HIGH | spec.md:L120-134 | Two similar requirements FR-010 and FR-014 | Merge them |
| C2 | Coverage | CRITICAL | tasks.md | FR-020 has no task | Add a task for the audit entry |
| T3 | Terminology | low | plan.md:L40 | "invite" and "invitation" | Use one term |

## Metrics

| Metric | Value |
|---|---|
| Requirements | 25 |
`;

describe('analysisFindings', () => {
    const blocks = buildBlocks(REPORT, 'analysis');
    const found = analysisFindings(blocks);

    it('turns every row of the findings table into a finding', () => {
        expect(found.map((f) => f.id)).toEqual(['analysis:A1', 'analysis:C2', 'analysis:T3']);
    });

    it('maps the severity and keeps the category, location and recommendation', () => {
        expect(found[0]).toMatchObject({ sev: 'high', flag: 'Duplication', location: 'spec.md:L120-134', text: 'Two similar requirements FR-010 and FR-014', ask: 'Merge them', source: 'analysis', block: 'analysis:specification-analysis-report' });
        expect(found[1].sev).toBe('high');
        expect(found[2].sev).toBe('low');
    });

    it('ignores tables without a severity column', () => {
        expect(analysisFindings(buildBlocks('## Metrics\n\n| Metric | Value |\n|---|---|\n| A | 1 |\n', 'analysis'))).toEqual([]);
    });

    it('reads the header in any letter case, with either spelling of the location column and without a recommendation', () => {
        const report = '## Findings\n\n| id | severity | Location | category | summary |\n|---|---|---|---|---|\n| D1 | MEDIUM | spec.md | Ambiguity | Vague |\n';
        const [finding] = analysisFindings(buildBlocks(report, 'analysis'));
        expect(finding).toMatchObject({ id: 'analysis:D1', sev: 'med', flag: 'Ambiguity', location: 'spec.md', text: 'Vague', ask: '' });
    });

    it('takes an unknown severity for medium and skips rows without an id', () => {
        const report = '## Findings\n\n| ID | Severity | Summary |\n|---|---|---|\n| U1 | BLOCKER | x |\n|  | HIGH | no id |\n';
        expect(analysisFindings(buildBlocks(report, 'analysis'))).toEqual([expect.objectContaining({ id: 'analysis:U1', sev: 'med', flag: 'analysis' })]);
    });
});

// The findings table in the analysis tab: compact, with the same columns analysisFindings reads.
describe('analysisBody', () => {
    const blocks = buildBlocks(REPORT, 'analysis');
    const findingsBlock = blocks.find((b) => b.id === 'analysis:specification-analysis-report');
    const html = analysisBody(findingsBlock);
    const text = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

    it('parses the rows with the same parser as the findings', () => {
        const table = findingsBlock.units.find((u) => u.kind === 'table');
        expect(analysisRows(table.text)[1]).toMatchObject({ id: 'C2', category: 'Coverage', severity: 'CRITICAL', sev: 'high', location: 'tasks.md', summary: 'FR-020 has no task', recommendation: 'Add a task for the audit entry' });
        expect(analysisRows('| Metric | Value |\n|---|---|\n| A | 1 |')).toBeNull();
    });

    it('renders the compact table: id, severity badge, category, summary with the recommendation, location', () => {
        expect(html).toContain('class="sv-table sv-table--analysis"');
        expect(html).not.toContain('data-cols'); // fitTables leaves it alone
        expect(html).toContain('<td class="sv-an-id">A1</td>');
        expect(html).toContain('<span class="sv-sev" data-sev="high">HIGH</span>');
        expect(html).toContain('<td class="sv-an-cat">Duplication</td>');
        expect(html).toMatch(/<td class="sv-an-sum"><div>Two similar requirements <a class="sv-ref" data-ref="FR-010"[^>]*>FR-010<\/a> and .*<\/div><div class="sv-an-ask">Merge them<\/div><\/td>/);
        expect(html).toContain('<td class="sv-an-loc">spec.md:L120-134</td>');
        expect(html.indexOf('sv-an-sev')).toBeLessThan(html.indexOf('sv-an-cat'));
    });

    it('keeps the cell text as in the markdown: the arrow is drawn by css, so note anchors still match', () => {
        expect(text(html)).not.toContain('→');
        expect(text(html)).toContain('FR-020 has no taskAdd a task for the audit entry');
    });

    it('keeps refs in the location clickable', () => {
        const block = buildBlocks('## Findings\n\n| ID | Severity | Location | Summary |\n|---|---|---|---|\n| T1 | HIGH | tasks.md:139 (T041) | x |\n', 'analysis')[0];
        expect(analysisBody(block)).toContain('data-ref="T041"');
    });

    it('renders other tables of the report as usual', () => {
        const metrics = blocks.find((b) => b.id === 'analysis:metrics');
        expect(analysisBody(metrics)).toContain('<div class="sv-table" data-cols="2">');
    });
});
