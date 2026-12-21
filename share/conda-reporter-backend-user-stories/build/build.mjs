// Generates index.html (a single, self-contained page) from the Markdown source.
//
//   node build/build.mjs
//
// No dependencies beyond Node.js. The Markdown file is the single source of
// truth for the stories. Fonts and logos are vendored from reveal.js-conda-theme
// (https://github.com/travishathaway/conda-revealjs-template) in build/assets.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderPage } from './page-template.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const mdPath = join(root, 'event-reporter-user-stories.md');
const assetsDir = join(here, 'assets');

// Linked from the page wherever the C4 model is mentioned.
export const DSL_HREF = 'reporter-system.dsl';

// ---------------------------------------------------------------------------
// Inline Markdown -> HTML (only what the stories use: code, bold, italic, links)
// ---------------------------------------------------------------------------

export function esc(s) {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function inline(md) {
	return md
		.split(/(`[^`]+`)/)
		.map((part) => {
			if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
				const code = `<code>${esc(part.slice(1, -1))}</code>`;
				return part === '`reporter-system.dsl`' ? `<a href="${DSL_HREF}">${code}</a>` : code;
			}
			return esc(part)
				.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
				.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
				.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
				.replace(/#(\d{4,5})\b/g, '<a href="https://github.com/conda/conda/issues/$1">#$1</a>');
		})
		.join('');
}

// ---------------------------------------------------------------------------
// Parse personas and stories from the Markdown
// ---------------------------------------------------------------------------

const md = readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');

const PERSONA_META = {
	EU: { short: 'End user', key: 'eu' },
	CD: { short: 'Core developer', key: 'cd' },
	RB: { short: 'Backend author', key: 'rb' },
	API: { short: 'API consumer', key: 'api' },
};

function parsePersonaTable() {
	const section = md.split('## 2. Personas')[1].split('\n---')[0];
	const rows = section
		.split('\n')
		.filter((l) => /^\| \*\*[A-Z]+\*\*/.test(l))
		.map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
	return rows.map(([id, name, who, cares]) => {
		const pid = id.replace(/\*/g, '');
		return {
			id: pid,
			name: name.replace(/\*/g, ''),
			who,
			cares,
			...PERSONA_META[pid],
		};
	});
}

function parseStories() {
	const section = md.split('## 3. User stories')[1].split('\n## 4.')[0];
	const stories = [];
	const blocks = section.split(/\n(?=#### )/).filter((b) => b.startsWith('#### '));
	for (const block of blocks) {
		const lines = block.split('\n');
		const head = lines[0].match(/^#### (\S+) · (.+) · (MVP|Next|Future)\s*$/);
		if (!head) throw new Error(`Cannot parse story header: ${lines[0]}`);
		const [, id, title, priority] = head;
		const persona = id.split('-')[0];

		const quote = lines
			.filter((l) => l.startsWith('> '))
			.map((l) => l.slice(2).trim())
			.join(' ');
		const st = quote.match(/^\*\*(As an?|As the)\*\* (.+?),\s*\*\*I want\*\* (.+?),\s*\*\*so that\*\* (.+)$/);
		if (!st) throw new Error(`Cannot parse statement for ${id}: ${quote}`);

		const ac = [];
		let inAc = false;
		let sees = null;
		let issues = '';
		for (const l of lines) {
			if (l.startsWith('**Acceptance criteria**')) {
				inAc = true;
				continue;
			}
			if (l.startsWith('**End user sees:**')) {
				sees = l.replace('**End user sees:**', '').trim();
				inAc = false;
				continue;
			}
			if (l.startsWith('**Issues:**')) {
				issues = l.replace('**Issues:**', '').trim();
				inAc = false;
				continue;
			}
			if (!inAc) continue;
			if (/^- /.test(l)) ac.push({ text: l.slice(2).trim(), sub: [] });
			else if (/^\s{2,}- /.test(l) && ac.length) ac[ac.length - 1].sub.push(l.trim().slice(2));
		}

		const issueNums = [...issues.matchAll(/#(\d{4,5})/g)].map((m) => m[1]);
		const epicGoal = /epic goal/i.test(issues);

		stories.push({
			id,
			persona,
			title,
			priority,
			asA: st[1],
			who: st[2],
			want: st[3],
			soThat: st[4],
			ac,
			sees,
			issues,
			issueNums,
			epicGoal,
		});
	}
	return stories;
}

function parseIssues() {
	const section = md.split('### Issues in this epic')[1].split('\n---')[0];
	return section
		.split('\n')
		.filter((l) => /^\| \[#\d+\]/.test(l))
		.map((l) => {
			const [link, title] = l.split('|').slice(1, -1).map((c) => c.trim());
			return { num: link.match(/#(\d+)/)[1], title };
		});
}

function parseOpenQuestions() {
	const section = md.split('## 7. Open questions')[1];
	return section
		.split('\n')
		.filter((l) => /^\| Q\d/.test(l))
		.map((l) => {
			const [id, q, affects] = l.split('|').slice(1, -1).map((c) => c.trim());
			return { id, q, affects };
		});
}

const personas = parsePersonaTable();
const stories = parseStories();
const issues = parseIssues();
const questions = parseOpenQuestions();

// Short column labels for the traceability matrix.
const ISSUE_SHORT = {
	16408: 'Dispatch',
	16409: 'Console',
	16410: 'JSON',
	16411: 'Core',
	16412: 'Spike',
	17075: 'Docs',
	15944: 'Accessible',
	16179: 'Colors',
	14915: 'Progress',
};
for (const i of issues) i.short = ISSUE_SHORT[i.num] ?? `#${i.num}`;

// ---------------------------------------------------------------------------
// GitHub Flavored Markdown for the "Copy as Markdown" buttons
// ---------------------------------------------------------------------------

// Fully qualified issue refs so links work when pasted into any repository.
const ghRefs = (s) => s.replace(/(^|[^\w/])#(\d{4,5})\b/g, '$1conda/conda#$2');

function storyMarkdown(s) {
	const persona = personas.find((p) => p.id === s.persona);
	const out = [
		`### ${s.id} · ${s.title}`,
		'',
		`**Persona:** ${persona.name} · **Priority:** ${s.priority}`,
		'',
		// GitHub alerts have no INFO type; NOTE is the blue, info-styled one.
		'> [!NOTE]',
		`> **${s.asA}** ${s.who},\\`,
		`> **I want** ${s.want},\\`,
		`> **so that** ${s.soThat}`,
		'',
		'**Acceptance criteria**',
		'',
	];
	for (const a of s.ac) {
		out.push(`- [ ] ${ghRefs(a.text)}`);
		for (const sub of a.sub) out.push(`  - ${ghRefs(sub)}`);
	}
	if (s.sees) out.push('', `**End user sees:** ${ghRefs(s.sees)}`);
	out.push('', `**Issues:** ${ghRefs(s.issues)}`);
	return out.join('\n');
}

for (const s of stories) s.markdown = storyMarkdown(s);

const allMarkdown = [
	'# User stories: Event-based reporter backend',
	'',
	'Epic: conda/conda#16403',
	...personas.flatMap((p) => [
		'',
		`## ${p.name}`,
		...stories.filter((s) => s.persona === p.id).flatMap((s) => ['', s.markdown]),
	]),
].join('\n') + '\n';

const data = { personas, stories, issues, questions, inline, esc, allMarkdown, dslHref: DSL_HREF };

// ---------------------------------------------------------------------------
// Assets for the single page: inline fonts and logos as data URIs
// ---------------------------------------------------------------------------

function inlineFontCss(rel) {
	const cssPath = join(assetsDir, 'fonts', rel);
	const dir = dirname(cssPath);
	return readFileSync(cssPath, 'utf8').replace(/url\('\.\/([^']+\.woff2)'\)/g, (_, file) => {
		const b64 = readFileSync(join(dir, file)).toString('base64');
		return `url(data:font/woff2;base64,${b64})`;
	});
}

const fontsCss = ['nunito/nunito.css', 'open-sans/open-sans.css', 'jetbrains-mono/jetbrains-mono.css']
	.map(inlineFontCss)
	.join('\n');

const svgUri = (file) =>
	`data:image/svg+xml;base64,${readFileSync(join(assetsDir, file)).toString('base64')}`;

const assets = { fontsCss, logoUri: svgUri('conda_logo.svg'), markUri: svgUri('conda_c.svg') };

// ---------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------

const pageOut = join(root, 'index.html');
writeFileSync(pageOut, renderPage(data, assets));
console.log(`wrote ${pageOut}`);

console.log(`${personas.length} personas, ${stories.length} stories, ${issues.length} issues, ${questions.length} open questions`);
