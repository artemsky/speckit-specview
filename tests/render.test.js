// Markdown blocks → HTML of the kit's components by the conventions of the Spec Kit templates (the agent writes
// nothing for it).
import { describe, expect, it } from 'vitest';
import { buildBlocks } from '../kit/src/core/blocks.js';
import { refPreview, renderBlockBody } from '../kit/src/render/adapters.js';
import { renderInline, renderMd } from '../kit/src/render/md.js';

const body = (text, file = 'spec', k = 0) => renderBlockBody(buildBlocks(text, file)[k]);

describe('inline markdown', () => {
    it('links requirement, story, task, checklist, decision and risk ids but not inside code', () => {
        const html = renderMd('See FR-031, US3·AS2, T012, CHK007, D-06 and R-01; `FR-999` in code.');
        expect(html).toContain('<a class="sv-ref" data-ref="FR-031" href="#ref=FR-031">FR-031</a>');
        expect(html).toContain('data-ref="US3·AS2"');
        expect(html).toContain('data-ref="T012"');
        expect(html).toContain('data-ref="CHK007"');
        expect(html).toContain('data-ref="D-06"');
        expect(html).toContain('data-ref="R-01"');
        expect(html).toContain('<code>FR-999</code>');
        expect(renderMd('Scenario E-02 of UTF-8')).not.toContain('sv-ref');
    });

    it('marks normative words and open questions', () => {
        const html = renderMd('The system MUST NOT send a second invite. [NEEDS CLARIFICATION: who owns the invite?]');
        expect(html).toContain('<span class="sv-rfc" data-level="must-not">MUST NOT</span>');
        expect(html).toContain('<span class="sv-open-q">who owns the invite?</span>');
    });

    // User text is in any language: an id or a normative word glued to a letter of any script is not one.
    it('finds ids and normative words next to non-ASCII text only on a word boundary', () => {
        const html = renderMd('Créé par FR-001, 招待はFR-002。 Größe MUST être ≤ 50; éFR-003, FR-004é, 招待FR-005, MUSTé, ÉMAY.');
        expect([...html.matchAll(/data-ref="([^"]+)"/g)].map((m) => m[1])).toEqual(['FR-001']);
        expect(html.match(/class="sv-rfc"/g)).toHaveLength(1);
        expect(renderMd('招待 FR-002。')).toContain('data-ref="FR-002"');
    });

    it('escapes raw html', () => {
        expect(renderMd('a <script>x</script>')).not.toContain('<script>');
        // Both inline tags and whole HTML blocks, in a document and in an inline fragment.
        const md = '<img src=x onerror=alert(1)>\n\n<div onclick="x">a <b>b</b></div>';
        for (const html of [renderMd(md), renderInline(md)]) {
            expect(html).not.toMatch(/<(?:img|div|b)\b/);
            expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
        }
        // The text of an HTML block stays apart from the next block, as in the markdown.
        expect(renderMd('<div>\nx\n</div>\n\ntext')).toBe('&lt;div&gt;\nx\n&lt;/div&gt;\n<p>text</p>\n');
    });

    // The href as the browser reads it: entities in an attribute are decoded (in one pass).
    const hrefs = (html) => [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map(([, v]) => v.replace(/&(#\d+|#x[\da-f]+|amp|colon|tab);/gi, (_, e) => {
        if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
        return { amp: '&', colon: ':', tab: '\t' }[e.toLowerCase()];
    }));

    it('neutralises links and images with a dangerous scheme', () => {
        const cases = [
            '[x](javascript:alert(1))', '[a](  JaVaScRiPt:alert(1))', '[r]\n\n[r]: javascript:alert(1)', '[d](data:text/html,x)',
            '[v](vbscript:x)', '<javascript:alert(1)>', '[x](<javascript:alert(1)>)', '![i](javascript:alert(1))', '[e](javascript&#58;alert(1))',
            '[e](javascript&colon;alert(1))', '[e](javascript&#58alert(1))', '[e](&#x6A;avascript:alert(1))', '[e](&#106avascript:alert(1))',
            '[e](java&Tab;script:alert(1))', '[e](&NewLine;javascript:alert(1))', '[e](javascript&amp;#58;alert(1))', '[e](&#0;javascript:alert(1))',
            '[e](javascript&#x3A;alert(1))', '<javascript&#58;alert(1)>', '[e](&#1114112;javascript:alert(1))',
        ];
        for (const md of cases) {
            for (const href of [...hrefs(renderMd(md)), ...hrefs(renderInline(md))]) expect(href, md).not.toMatch(/^\s*(?!https?:|mailto:)[a-z][\w+.-]*:/i);
        }
        expect(hrefs(renderMd('[x](javascript:alert(1))'))).toEqual(['#']);
    });

    it('keeps relative, anchor, web and mail links', () => {
        const md = '[a](plan.md) [b](./plan.md) [c](contracts/x.md) [d](#frag) [e](../spec.md#a:b) [f](https://x.dev/?a=1&b=2) [g](mailto:a@b.c) [h](/abs)';
        expect(hrefs(renderMd(md))).toEqual(['plan.md', './plan.md', 'contracts/x.md', '#frag', '../spec.md#a:b', 'https://x.dev/?a=1&b=2', 'mailto:a@b.c', '/abs']);
    });

    // marked escapes all of an autolink (`<…>`, a bare URL) but keeps an entity in a markdown link as it is. It
    // also writes `'` as `&#39;`, which the browser reads from the attribute as the same character.
    it('escapes every & of a link exactly once, whatever marked does with it', () => {
        const raw = (html) => [...html.matchAll(/href="([^"]*)"/g)].map(([, v]) => v);
        const cases = [
            ['<https://f.com/d?node-id=1-2&t=abc>', 'https://f.com/d?node-id=1-2&amp;t=abc'],
            ['<https://x.dev/?a=1&amp;b=2>', 'https://x.dev/?a=1&amp;b=2'],
            ['<https://x.dev/?a=&#58;b>', 'https://x.dev/?a=:b'],
            ["<https://x.dev/it's>", 'https://x.dev/it&#39;s'],
            ['[a](https://x/?a=1&amp;b=2)', 'https://x/?a=1&amp;b=2'],
            ['[a](https://x/?a&b)', 'https://x/?a&amp;b'],
            ['[a](https://x/?q=&#39;a&#39;)', 'https://x/?q=&#39;a&#39;'],
            ['https://x.dev/?a=1&b=2', 'https://x.dev/?a=1&amp;b=2'],
            ['[a](https://x/?a=1&copy=2)', 'https://x/?a=1&amp;copy=2'],
        ];
        for (const [md, href] of cases) expect(raw(renderMd(md)), md).toEqual([href]);
    });
});

describe('block body', () => {
    it('leaves the block heading to the block header', () => {
        expect(body('## Requirements\n\nText.\n')).not.toContain('<h2');
    });

    it('turns requirement items into requirement rows', () => {
        const html = body('## Requirements\n\n- **FR-001**: System MUST let a workspace admin invite a teammate by email.\n- **SC-002**: 95% of invites arrive within 2 minutes.\n');
        expect(html).toContain('<div class="sv-req" id="ref-FR-001" data-ref="FR-001">');
        expect(html).toContain('<span class="sv-chip" data-kind="fr">FR-001</span>');
        expect(html).toContain('data-kind="sc">SC-002</span>');
        expect(html).not.toContain('**FR-001**');
    });

    it('turns Given/When/Then items into scenario steps with their number', () => {
        const html = body('### User Story 3 - Revoke an invite (Priority: P2)\n\n**Acceptance Scenarios**:\n\n1. **Given** a pending invite, **When** the admin revokes it, **Then** its link stops working\n');
        expect(html).toContain('<div class="sv-label">Acceptance Scenarios</div>');
        expect(html).toContain('<li class="sv-scenario" id="ref-US3·AS1" data-n="1">');
        expect(html).toContain('<span class="sv-step" data-step="given">Given</span>');
        expect(html).toContain('<span class="sv-step" data-step="then">Then</span>');
        expect(html.match(/<span class="sv-step-row">/g)).toHaveLength(3);
    });

    it('turns bold-label lines into fields', () => {
        const html = body('## Technical Context\n\n**Language/Version**: TypeScript 5.4\n**Storage**: PostgreSQL\n', 'plan');
        expect(html).toContain('<dl class="sv-kv">');
        expect(html).toContain('<dt>Language/Version</dt><dd>TypeScript 5.4</dd>');
        expect(html).toContain('<dt>Storage</dt><dd>PostgreSQL</dd>');
    });

    it('turns clarification items into question-answer cards', () => {
        const html = body('### Session 2026-10-01\n\n- Q: Who can resend an invite? → A: Owners and admins\n');
        expect(html).toContain('<div class="sv-qa">');
        expect(html).toContain('<div class="sv-qa-q">Who can resend an invite?</div>');
        expect(html).toContain('<div class="sv-qa-a">Owners and admins</div>');
    });

    it('turns alerts, mermaid and file trees into components', () => {
        const html = body('## Notes\n\n> [!WARNING]\n> Mind the rate limit.\n\n```mermaid\nflowchart LR; A-->B\n```\n\n```text\nspecs/\n├── spec.md\n└── plan.md\n```\n', 'plan');
        expect(html).toContain('<sv-callout type="warn">');
        expect(html).toContain('Mind the rate limit.');
        expect(html).toContain('<sv-diagram>flowchart LR; A--&gt;B</sv-diagram>');
        expect(html).toContain('<sv-tree>specs/');
    });

    // The text of a code block without the tags is exactly what the markdown has: note anchors depend on it.
    const codeText = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

    it('highlights code of contracts and keeps its text as in md', () => {
        const source = '{\n  "id": 12,\n  "name": "Zoë",\n  "expired": true // comment\n}';
        const json = body(`## Response\n\n\`\`\`jsonc\n${source}\n\`\`\`\n`, 'contracts-api');
        expect(json).toContain('<pre class="sv-code"><code class="hljs language-json">');
        expect(json).toContain('<span class="hljs-attr">&quot;id&quot;</span>');
        expect(json).toContain('<span class="hljs-number">12</span>');
        expect(codeText(json)).toBe(source);

        const ts = body('## Shape\n\n```ts\ntype Invite = {\n  id: number; // ID\n  email: string;\n};\n```\n', 'contracts-api');
        expect(ts).toContain('<code class="hljs language-typescript">');
        expect(ts).toContain('<span class="hljs-keyword">type</span>');
        expect(codeText(ts)).toBe('type Invite = {\n  id: number; // ID\n  email: string;\n};');
    });

    it('guesses json or a ts shape for a block without a language', () => {
        expect(body('## A\n\n```\n{ "a": [1, 2] }\n```\n')).toContain('language-json');
        expect(body('## A\n\n```\nInviteCard { id: number, email: string }\n```\n')).toContain('language-typescript');
        expect(body('## A\n\n```\njust text\n```\n')).not.toContain('hljs');
    });

    // How contracts get written: a shape under ```text, with comments after it and an object without a name.
    it('guesses a data shape under a text label too', () => {
        const shape = 'InviteRef  { id, email, role_ids: int[] }\n           // comment\nInviteCard { invite_id, roles: [{ role_id }] }   // FR-063';
        const html = body(`## A\n\n\`\`\`text\n${shape}\n\`\`\`\n`);
        expect(html).toContain('language-typescript');
        expect(codeText(html)).toBe(shape);
        expect(body('## A\n\n```text\n{ resend: { ids: int[] } | null }\n```\n')).toContain('language-typescript');
    });

    it('highlights the vendored languages and leaves unknown ones plain', () => {
        for (const lang of ['php', 'sql', 'bash', 'yaml', 'http', 'javascript', 'python', 'go']) expect(body(`## A\n\n\`\`\`${lang}\nx\n\`\`\`\n`)).toContain(`language-${lang}`);
        const text = body('## A\n\n```text\nGET /x\n```\n');
        expect(text).not.toContain('hljs');
        expect(text).toContain('<pre><code class="language-text">GET /x');
        const unknown = body('## A\n\n```brainfuck\n+[>+<-] <b>\n```\n');
        expect(unknown).not.toContain('hljs');
        expect(unknown).toContain('<pre><code class="language-brainfuck">+[&gt;+&lt;-] &lt;b&gt;');
    });

    it('leaves mermaid and file trees to their components', () => {
        const html = body('## A\n\n```mermaid\nflowchart LR; A-->B\n```\n\n```\nspecs/\n├── spec.md\n```\n');
        expect(html).not.toContain('hljs');
        expect(html).toContain('<sv-diagram>');
        expect(html).toContain('<sv-tree>');
    });

    it('hides template comments and keeps ordinary lists as lists', () => {
        const html = body('## Edge Cases\n\n<!-- ACTION REQUIRED -->\n\n- Empty email\n- Duplicate invite\n');
        expect(html).not.toContain('ACTION REQUIRED');
        expect(html.match(/<ul>/g)).toHaveLength(1);
        expect(html).toContain('<li>Empty email</li>');
    });

    it('wraps tables and turns pass/fail cells into chips', () => {
        const html = body('## Constitution Check\n\n| Principle | Status |\n|---|---|\n| I | ✅ PASS |\n| II | ❌ FAIL |\n', 'plan');
        expect(html).toContain('<div class="sv-table" data-cols="2">');
        expect(html).toContain('<span class="sv-gate" data-gate="pass">');
        expect(html).toContain('<span class="sv-gate" data-gate="fail">');
    });

    it('turns task items into task rows with status, the parallel tag and the story', () => {
        const html = body('## Phase 3: User Story 1\n\n- [X] T006 [P] [US1] Create the Invite model in `src/models/invite.ts`.\n- [ ] T007 [US1] Implement the invite endpoint (depends on T006).\n', 'tasks');
        expect(html).toContain('<div class="sv-task" id="ref-T006" data-ref="T006" data-done="true">');
        expect(html).toContain('<div class="sv-task" id="ref-T007" data-ref="T007" data-done="false">');
        expect(html).toContain('<span class="sv-task-box" role="img" aria-label="done"></span>');
        expect(html).toContain('<span class="sv-tag" data-tag="P">Parallel</span>');
        expect(html.match(/<div class="sv-task-tags">.*?<\/div>/g)).toEqual([
            '<div class="sv-task-tags"><span class="sv-tag" data-tag="P">Parallel</span><a class="sv-ref" data-ref="US1" href="#ref=US1">US1</a></div>',
            '<div class="sv-task-tags"><a class="sv-ref" data-ref="US1" href="#ref=US1">US1</a></div>',
        ]);
        expect(html).toContain('<code>src/models/invite.ts</code>');
        expect(html).not.toContain('[X]');
    });

    it('labels every cell with its column for the narrow card layout', () => {
        const html = body('## Roles\n\n| Role | Can invite | Source |\n|---|---|---|\n| Owner | Yes | `src/roles.ts` |\n', 'plan');
        expect(html).toContain('<td data-label="Role">Owner</td>');
        expect(html).toContain('<td data-label="Can invite">Yes</td>');
        expect(html).toContain('data-label="Source"');
        expect(html).toContain('data-cols="3"');
    });
});

describe('refPreview', () => {
    it('drops the checkbox, the id and the tags of a task, keeping them as a status line', () => {
        expect(refPreview('T027', '- [X] T027 [P] [US5] Check the migration of T026 against a fixture.')).toEqual({
            text: 'Check the migration of T026 against a fixture.', meta: 'Done · Parallel · US5',
        });
        expect(refPreview('T030', '- [ ] T030 [US2] Send the invite email.').meta).toBe('Not done · US2');
    });

    it('drops the bold id of a requirement', () => {
        expect(refPreview('FR-001', '- **FR-001**: System MUST expire an invite after 7 days.')).toEqual({ text: 'System MUST expire an invite after 7 days.', meta: '' });
    });

    it('keeps a story title as it is', () => {
        expect(refPreview('US3', 'US3 · Revoke an invite')).toEqual({ text: 'US3 · Revoke an invite', meta: '' });
    });
});

describe('checklists', () => {
    const MD = '# Checklist\n\n## Roles\n\n- [x] CHK001 Is the admin role defined? [Gap, Spec §FR-024]\n- [ ] Focused on user value\n';
    const withItems = (text, file) => buildBlocks(text, file).find((b) => b.units.some((u) => u.kind === 'item'));

    it('renders the items of a checklist as checkable rows keyed by their id', () => {
        const html = renderBlockBody(withItems(MD, 'checklists-risk'));
        expect(html).toContain('<li class="sv-check" data-check="CHK001" data-md="true">');
        expect(html).toContain('role="checkbox" aria-checked="true" data-action="check" aria-label="Check CHK001"');
        expect(html).toContain('<span class="sv-chip" data-kind="check">CHK001</span>');
        expect(html).toContain('<span class="sv-tag">Gap</span>');
        expect(html).toContain('<a class="sv-ref" data-ref="FR-024"');
        expect(html).toMatch(/data-check="t:[0-9a-f]{10}" data-md="false"/);
        expect(html).toContain('aria-checked="false" data-action="check" aria-label="Check item"');
        expect(html).not.toContain('disabled');
    });

    it('keeps checkboxes of other documents a plain list', () => {
        const html = renderBlockBody(withItems('# Team invites\n\n## Scope\n\n- [ ] item\n', 'spec'));
        expect(html).not.toContain('sv-check');
        expect(html).toContain('<input');
    });
});
