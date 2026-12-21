// Single-page, self-contained HTML using the conda reveal.js theme's tokens,
// fonts and logo. Rendered to ../event-reporter-user-stories.html by build.mjs.

const BEFORE = `# Before: business logic builds widgets
with get_spinner("Solving environment"):
    solve()

with get_progress_bar_context_manager() as pbar_context:
    for prec in precs:
        bar = get_progress_bar(_progress_bar_description(prec), context_manager=pbar_context)
        bar.update_to(fraction)
        bar.finish()`;

const AFTER = `# After: business logic uses helpers and sends semantic events
with spinner("Solving environment"):
    solve()

reporter = get_reporter()
reporter.send(FetchSectionStartEvent())
for prec in precs:
    reporter.send(FetchTaskStartEvent(task_id=id(prec), name=prec.name, version=prec.version, size=prec.size))
    reporter.send(FetchTaskProgressEvent(task_id=id(prec), fraction=fraction))
    reporter.send(FetchTaskEndEvent(task_id=id(prec), success=True))
reporter.send(FetchSectionEndEvent(success=True))`;

const BACKEND = `from conda.plugins import hookimpl
from conda.plugins.reporter_backends.events import (
    Event,
    FetchTaskEndEvent,
    SpinnerEndEvent,
    SpinnerStartEvent,
)
from conda.plugins.types import CondaReporterBackend, ReporterRendererBase


class PlainRenderer(ReporterRendererBase):
    def handle(self, event: Event) -> None:
        match event:
            case SpinnerStartEvent(message=message):
                print(f"{message}: started")
            case SpinnerEndEvent(message=message, success=success):
                print(f"{message}: {'done' if success else 'failed'}")
            case FetchTaskEndEvent(task_id=task_id, success=success):
                print(f"fetched task {task_id}: {'ok' if success else 'failed'}")
            case _:
                pass  # ignore everything else, including future events

    def prompt(self, message="Proceed", choices=("yes", "no"), default="yes"):
        return input(f"{message} ({'/'.join(choices)}) [{default}]: ") or default


@hookimpl
def conda_reporter_backends():
    yield CondaReporterBackend(name="plain", description="Plain text, no animation", renderer=PlainRenderer)`;

// [legacy, replacement, status]
const MIGRATION = [
	['conda.reporters.get_spinner(msg)', '`conda.reporters.spinner(msg)` (sends `SpinnerStartEvent` / `SpinnerEndEvent`)', 'dep'],
	['conda.reporters.render(data, style=...)', '`conda.reporters.render_data(data, style)` (`RenderDataEvent` / `DetailViewEvent` / `EnvsListEvent`)', 'dep'],
	['conda.reporters.get_progress_bar(desc)', '`get_reporter().send(...)` with `FetchTaskStartEvent` / `FetchTaskProgressEvent` / `FetchTaskEndEvent`', 'dep'],
	['conda.reporters.get_progress_bar_context_manager()', '`get_reporter().send(...)` with `FetchSectionStartEvent` / `FetchSectionEndEvent`', 'dep'],
	['conda.reporters.confirm_yn()', 'Unchanged', 'kept'],
	['(none)', '`conda.reporters.prompt()` calls `renderer.prompt()`', 'new'],
	['ReporterRendererBase.render()', '`handle()` matching `RenderDataEvent`', 'dep'],
	['ReporterRendererBase.detail_view()', '`handle()` matching `DetailViewEvent`', 'dep'],
	['ReporterRendererBase.envs_list()', '`handle()` matching `EnvsListEvent`', 'dep'],
	['ReporterRendererBase.spinner()', '`handle()` matching `SpinnerStartEvent` / `SpinnerEndEvent`', 'dep'],
	['ReporterRendererBase.progress_bar()', '`handle()` matching `FetchTaskStartEvent` / `FetchTaskProgressEvent` / `FetchTaskEndEvent`', 'dep'],
	['ReporterRendererBase.progress_bar_context_manager()', '`handle()` matching `FetchSectionStartEvent` / `FetchSectionEndEvent`', 'dep'],
];

// C4 component view, condensed from reporter-system.dsl.
const C4 = [
	{
		name: 'Reporter API',
		mod: 'conda.reporters',
		accent: true,
		items: [
			['get_reporter() / reset_reporter()', 'Lazily builds and caches the `CondaReporter` from the backend in `context.console`. `reset_reporter()` discards it so it is rebuilt on next use.'],
			['CondaReporter', 'Holds the active renderer. `send(event)` forwards to `renderer.handle(event)`. No routing table, no locking.'],
			['spinner() / render_data()', '`spinner()` sends `SpinnerStartEvent` on entry and `SpinnerEndEvent(success)` on exit. `render_data(data, style)` maps `None`, `"detail_view"`, `"envs_list"` to the output events; unknown styles raise `AttributeError`.'],
			['prompt() / confirm_yn()', 'Synchronous request/response, not events. `confirm_yn()` adds dry-run, `--yes` and "no" handling.'],
			['Legacy API', '`render()`, `get_progress_bar()`, `get_progress_bar_context_manager()`, `get_spinner()`. Deprecated 27.3, removed 27.9.', true],
		],
	},
	{
		name: 'ReporterRendererBase',
		mod: 'conda.plugins.types',
		items: [
			['handle(event)', 'Single entry point for all output events. The default ignores every event, so existing renderers keep working. Subclasses dispatch on type, typically with `match`.'],
			['prompt()', 'Abstract. Returns the chosen answer; may return `None` in non-interactive renderers.'],
			['Legacy methods', '`render()`, `detail_view()`, `envs_list()`, `progress_bar()`, `progress_bar_context_manager()`, `spinner()`. Deprecated 27.3, removed 27.9.', true],
		],
	},
	{
		name: 'Event registry',
		mod: 'conda.plugins.reporter_backends.events',
		items: [
			['Event', 'Frozen dataclass base class: immutable and safe to pass between threads.'],
			['Output events', '`RenderDataEvent(data, style)` · `DetailViewEvent(data)` · `EnvsListEvent(prefixes, show_size)`'],
			['Spinner events', '`SpinnerStartEvent(message, fail_message)` · `SpinnerEndEvent(message, success)`'],
			['Fetch events', '`FetchSectionStartEvent` · `FetchTaskStartEvent(task_id, name, version, size)` · `FetchTaskProgressEvent(task_id, fraction)` · `FetchTaskEndEvent(task_id, success)` · `FetchSectionEndEvent(success)`'],
		],
	},
	{
		name: 'Renderers',
		mod: 'conda_reporter_backends hook',
		items: [
			['ConsoleReporterRenderer', '`classic`, the default. tqdm bars and animated spinners; falls back to quiet, non-animated output.'],
			['JSONReporterRenderer', '`json`, selected by `--json`. Ignores spinner events; prompts are no-ops.'],
			['RichReporterRenderer', '`rich`, opt-in with `console: rich`. Third-party plugin (`conda_rich`).'],
		],
	},
];

function highlightPython(code, esc) {
	const re =
		/(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(def|class|return|for|in|with|as|from|import|yield|if|else|or|not|None|True|False)\b|(@\w+)/g;
	let out = '';
	let last = 0;
	for (const m of code.matchAll(re)) {
		out += esc(code.slice(last, m.index));
		if (m[1]) out += `<span class="t-com">${esc(m[1])}</span>`;
		else if (m[2]) out += `<span class="t-str">${esc(m[2])}</span>`;
		else if (m[3]) out += `<span class="t-kw">${m[3]}</span>`;
		else if (m[4]) out += `<span class="t-dec">${esc(m[4])}</span>`;
		last = m.index + m[0].length;
	}
	return out + esc(code.slice(last));
}

const prio = (p) => `<span class="prio prio-${p.toLowerCase()}">${p}</span>`;

function storyCard(s, persona, inline, esc) {
	const issueChips = [
		...s.issueNums.map((n) => `<a class="chip" href="https://github.com/conda/conda/issues/${n}">#${n}</a>`),
		...(s.epicGoal ? ['<span class="chip chip-muted">epic goal</span>'] : []),
	].join('');
	const ac = s.ac
		.map(
			(a) =>
				`<li>${inline(a.text)}${a.sub.length ? `<ul>${a.sub.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`,
		)
		.join('\n');
	const search = esc(
		[s.id, s.title, s.who, s.want, s.soThat, s.sees ?? '', s.issues, ...s.ac.map((a) => a.text)].join(' ').toLowerCase(),
	);
	return `
<article class="story" id="${s.id}" data-persona="${s.persona}" data-priority="${s.priority}" data-search="${search}">
	<header>
		<a class="story-id" href="#${s.id}" title="Link to ${s.id}">${s.id}</a>
		<h4>${inline(s.title)}</h4>
		${prio(s.priority)}
		<button type="button" class="copy-btn" data-copy="${s.id}" title="Copy ${s.id} as GitHub Flavored Markdown">Copy Markdown</button>
	</header>
	<div class="statement">
		<div><b>${s.asA}</b> ${inline(s.who)},</div>
		<div><b>I want</b> ${inline(s.want)},</div>
		<div><b>so that</b> ${inline(s.soThat)}</div>
	</div>
	<details open>
		<summary>Acceptance criteria <span class="count">${s.ac.length}</span></summary>
		<ul class="ac">
${ac}
		</ul>
	</details>
	<footer>
		${s.sees ? `<p class="sees"><span>End user sees</span>${inline(s.sees)}</p>` : ''}
		<div class="chips">${issueChips}</div>
	</footer>
</article>`;
}

export function renderPage({ personas, stories, issues, questions, inline, esc, allMarkdown, dslHref }, { fontsCss, logoUri, markUri }) {
	// Markdown for the copy buttons, embedded as JSON. Escaping "<" keeps "</script>" out of the payload.
	const markdownJson = JSON.stringify({
		all: allMarkdown,
		stories: Object.fromEntries(stories.map((s) => [s.id, s.markdown])),
	}).replace(/</g, '\\u003c');
	const mvp = stories.filter((s) => s.priority === 'MVP').length;
	const next = stories.filter((s) => s.priority === 'Next').length;

	const personaCards = personas
		.map((p) => {
			const n = stories.filter((s) => s.persona === p.id).length;
			return `
<a class="persona" href="#persona-${p.key}">
	<span class="persona-id">${p.id}</span>
	<h3>${p.name}</h3>
	<p class="who">${inline(p.who)}</p>
	<p class="cares"><span>Cares about</span>${inline(p.cares)}</p>
	<span class="persona-count">${n} stories &rarr;</span>
</a>`;
		})
		.join('\n');

	const storyGroups = personas
		.map((p) => {
			const mine = stories.filter((s) => s.persona === p.id);
			return `
<section class="persona-group" id="persona-${p.key}" data-persona="${p.id}">
	<div class="group-head">
		<span class="persona-id">${p.id}</span>
		<h3>${p.name}</h3>
		<span class="group-count">${mine.length} stories</span>
	</div>
	<div class="stories">
${mine.map((s) => storyCard(s, p, inline, esc)).join('\n')}
	</div>
</section>`;
		})
		.join('\n');

	const matrixHead = `<tr><th class="sticky-col">Story</th>${issues
		.map((i) => `<th title="${esc(i.title)}"><a href="https://github.com/conda/conda/issues/${i.num}">#${i.num}</a><span>${i.short}</span></th>`)
		.join('')}<th><span class="th-plain">Epic</span><span>goal</span></th></tr>`;
	const matrixRows = stories
		.map(
			(s) =>
				`<tr><td class="sticky-col"><a href="#${s.id}">${s.id}</a> <span class="mt">${inline(s.title)}</span></td>${issues
					.map((i) => `<td>${s.issueNums.includes(i.num) ? '<span class="dot" aria-label="linked"></span>' : ''}</td>`)
					.join('')}<td>${s.epicGoal ? '<span class="dot" aria-label="linked"></span>' : ''}</td></tr>`,
		)
		.join('\n');

	return `<!DOCTYPE html>
<!-- Generated by build/build.mjs from event-reporter-user-stories.md. Edit the Markdown, then rebuild. -->
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>User stories: event-based reporter backends (conda#16403)</title>
<link rel="icon" href="${markUri}" />
<style>
${fontsCss}

/* ---- conda theme tokens (from reveal.js-conda-theme) ---- */
:root {
	--conda-green-50: #ebf7e9; --conda-green-100: #d6eed1; --conda-green-200: #bfe4b6;
	--conda-green-300: #a5d999; --conda-green-400: #43b02a; --conda-green-500: #379022;
	--conda-green-600: #2a6f1b; --conda-green-700: #1e5013; --conda-green-800: #112d0b;
	--conda-green-900: #0b1e07; --conda-green-950: #071204;
	--conda-teal-400: #1eb59a;
	--gradient-primary: linear-gradient(94.57deg, #43b02a 2.23%, #1eb59a 66.08%);
	--neutral-0: #ffffff; --neutral-50: #f7f8f7; --neutral-100: #eef0ee; --neutral-200: #dde1dd;
	--neutral-300: #c2c8c1; --neutral-400: #98a196; --neutral-500: #71796f; --neutral-600: #545c52;
	--neutral-700: #3d443b; --neutral-800: #262b25; --neutral-900: #181c17; --neutral-950: #0d0f0c;
	--font-heading: 'Nunito', system-ui, sans-serif;
	--font-body: 'Open Sans', system-ui, sans-serif;
	--font-code: 'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
	--mark-url: url("${markUri}");
}
:root, [data-theme='light'] {
	--surface-app: var(--neutral-0); --surface-sunken: var(--neutral-50); --surface-code: var(--neutral-50);
	--border-default: var(--neutral-200); --border-strong: var(--neutral-300);
	--text-primary: var(--neutral-900); --text-secondary: var(--neutral-600); --text-muted: var(--neutral-500);
	--accent: var(--conda-green-600); --accent-bright: var(--conda-green-400);
	--accent-subtle: var(--conda-green-50); --accent-subtle-border: var(--conda-green-200);
	--on-accent: #ffffff; --link: var(--conda-green-600); --link-hover: var(--conda-green-700);
	--callout-bg: var(--conda-green-50); --callout-border: var(--conda-green-300);
	--section-bg: var(--conda-green-800); --section-text: var(--neutral-0); --section-kicker: var(--conda-green-300);
	--code-text: var(--neutral-800); --code-keyword: var(--conda-green-600); --code-string: #1e5013;
	--code-comment: var(--neutral-500); --code-number: #8a5a00;
	--shadow: 0 1px 2px rgba(13, 15, 12, 0.05), 0 4px 16px rgba(13, 15, 12, 0.04);
}
[data-theme='dark'] {
	--surface-app: var(--neutral-950); --surface-sunken: var(--neutral-900); --surface-code: #10140f;
	--border-default: var(--neutral-800); --border-strong: var(--neutral-700);
	--text-primary: var(--neutral-50); --text-secondary: var(--neutral-300); --text-muted: var(--neutral-400);
	--accent: var(--conda-green-400); --accent-bright: var(--conda-green-300);
	--accent-subtle: rgba(67, 176, 42, 0.12); --accent-subtle-border: rgba(67, 176, 42, 0.35);
	--on-accent: var(--conda-green-950); --link: var(--conda-green-400); --link-hover: var(--conda-green-300);
	--callout-bg: rgba(67, 176, 42, 0.12); --callout-border: rgba(67, 176, 42, 0.4);
	--section-bg: var(--conda-green-400); --section-text: var(--conda-green-950); --section-kicker: var(--conda-green-800);
	--code-text: var(--neutral-200); --code-keyword: var(--conda-green-300); --code-string: #8fd97c;
	--code-comment: var(--neutral-500); --code-number: #e0b062;
	--shadow: none;
}

/* ---- base ---- */
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 76px; }
body {
	margin: 0; background: var(--surface-app); color: var(--text-primary);
	font: 400 16px/1.65 var(--font-body); -webkit-font-smoothing: antialiased;
}
h1, h2, h3, h4 { font-family: var(--font-heading); font-weight: 800; line-height: 1.15; letter-spacing: -0.01em; margin: 0 0 16px; text-wrap: pretty; }
h1 { font-size: clamp(2.2rem, 5vw, 3.4rem); }
h2 { font-size: clamp(1.6rem, 3vw, 2.1rem); }
h3 { font-size: 1.3rem; }
h4 { font-size: 1.08rem; }
p { margin: 0 0 14px; text-wrap: pretty; }
a { color: var(--link); text-underline-offset: 3px; }
a:hover { color: var(--link-hover); }
code {
	font-family: var(--font-code); font-size: 0.86em; background: var(--surface-code);
	border: 1px solid var(--border-default); border-radius: 4px; padding: 0.08em 0.35em; color: var(--code-keyword);
	overflow-wrap: anywhere;
}
pre { margin: 0 0 18px; }
pre code {
	display: block; padding: 20px 24px; border-radius: 8px; color: var(--code-text); overflow-x: auto;
	white-space: pre; font-size: 0.82rem; line-height: 1.6; overflow-wrap: normal;
}
.t-kw { color: var(--code-keyword); font-weight: 600; }
.t-str { color: var(--code-string); }
.t-com { color: var(--code-comment); font-style: italic; }
.t-dec { color: var(--code-number); }
.wrap { max-width: 1160px; margin: 0 auto; padding: 0 28px; }

/* ---- top bar ---- */
.topbar {
	position: sticky; top: 0; z-index: 30; background: color-mix(in srgb, var(--surface-app) 88%, transparent);
	backdrop-filter: saturate(1.4) blur(10px); border-bottom: 1px solid var(--border-default);
}
.topbar .wrap { display: flex; align-items: center; gap: 22px; height: 60px; }
.brand { display: flex; align-items: center; gap: 10px; font: 800 15px var(--font-heading); color: var(--text-primary); text-decoration: none; white-space: nowrap; }
.brand::before { content: ''; width: 22px; height: 25px; background: var(--mark-url) no-repeat center / contain; }
.topnav { display: flex; gap: 18px; margin-left: auto; overflow-x: auto; scrollbar-width: none; }
.topnav a { font: 700 12px var(--font-heading); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); text-decoration: none; white-space: nowrap; }
.topnav a:hover { color: var(--accent); }
.theme-switch {
	font: 700 11px/1 var(--font-heading); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted);
	border: 1px solid var(--border-default); border-radius: 999px; padding: 8px 13px; background: var(--surface-app); cursor: pointer; white-space: nowrap;
}
.theme-switch:hover { color: var(--accent); border-color: var(--accent); }

/* ---- hero ---- */
.hero { padding-top: 72px; padding-bottom: 56px; }
.hero .logo { width: 220px; height: auto; display: block; margin-bottom: 40px; }
.rule { width: 132px; height: 6px; border: 0; border-radius: 3px; background: var(--gradient-primary); margin: 0 0 28px; }
.kicker { font: 700 13px var(--font-heading); letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent); margin: 0 0 12px; }
.subtitle { font-size: 1.25rem; color: var(--text-secondary); max-width: 46ch; margin-bottom: 28px; }
.meta { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 44px; }
.meta span, .meta a {
	font: 700 12px var(--font-heading); letter-spacing: 0.06em; padding: 7px 13px; border-radius: 999px;
	border: 1px solid var(--border-default); color: var(--text-secondary); text-decoration: none; background: var(--surface-sunken);
}
.meta a:hover { border-color: var(--accent); color: var(--accent); }
.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 28px; border-top: 1px solid var(--border-default); padding-top: 32px; }
.stat b { display: block; font: 800 3rem/1 var(--font-heading); letter-spacing: -0.03em; color: var(--accent); margin-bottom: 8px; }
.stat span { font-size: 0.92rem; color: var(--text-secondary); }

/* ---- sections ---- */
section.block { padding: 64px 0; border-top: 1px solid var(--border-default); }
section.block.sunken { background: var(--surface-sunken); }
.lede { font-size: 1.1rem; color: var(--text-secondary); max-width: 68ch; margin-bottom: 32px; }

.flow { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; gap: 16px; align-items: stretch; margin-bottom: 28px; }
.flow .box { border: 1px solid var(--border-strong); border-radius: 10px; padding: 20px 22px; background: var(--surface-app); color: var(--text-secondary); font-size: 0.94rem; }
.flow .box.accent { border-color: var(--accent); background: var(--callout-bg); }
.flow .box h3 { font-size: 1.05rem; margin-bottom: 6px; color: var(--text-primary); }
.flow .arrow { align-self: center; text-align: center; font: 12px/1.3 var(--font-code); color: var(--accent); }
.flow .arrow b { display: block; font-size: 1.8rem; line-height: 1; }

.callout {
	display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 16px; align-items: start;
	background: var(--callout-bg); border: 1px solid var(--callout-border); border-radius: 8px; padding: 20px 24px; margin-bottom: 18px;
}
.callout .badge { width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--on-accent); font: 800 1rem var(--font-heading); }
.callout .title { font: 700 1rem var(--font-heading); margin-bottom: 4px; }
.callout p:last-child { margin: 0; }

table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
th { font: 800 11.5px var(--font-heading); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); text-align: left; padding: 0 14px 10px; border-bottom: 2px solid var(--accent); }
td { padding: 11px 14px; border-bottom: 1px solid var(--border-default); vertical-align: top; }
th:first-child, td:first-child { padding-left: 0; }
tr:last-child td { border-bottom: 0; }
td code { white-space: nowrap; }
.tag-dep { font: 700 11px var(--font-heading); letter-spacing: 0.06em; text-transform: uppercase; color: var(--code-number); }
.tag-ok { font: 700 11px var(--font-heading); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }

/* ---- personas ---- */
.personas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.persona {
	display: flex; flex-direction: column; text-decoration: none; color: var(--text-secondary); background: var(--surface-app);
	border: 1px solid var(--border-default); border-top: 5px solid var(--accent); border-radius: 10px; padding: 22px 24px; box-shadow: var(--shadow);
	transition: border-color 0.15s, transform 0.15s;
}
.persona:hover { border-color: var(--accent); transform: translateY(-2px); color: var(--text-secondary); }
.persona h3 { color: var(--text-primary); margin: 8px 0 10px; }
.persona .who { font-size: 0.95rem; }
.persona .cares { font-size: 0.9rem; }
.persona .cares span, .sees span {
	display: block; font: 800 11px var(--font-heading); letter-spacing: 0.1em; text-transform: uppercase; color: var(--accent); margin-bottom: 2px;
}
.persona-count { margin-top: auto; font: 800 13px var(--font-heading); color: var(--accent); }
.persona-id {
	display: inline-block; font: 600 12px var(--font-code); color: var(--accent); background: var(--accent-subtle);
	border: 1px solid var(--accent-subtle-border); border-radius: 6px; padding: 2px 8px; align-self: flex-start;
}

/* ---- toolbar ---- */
.toolbar {
	position: sticky; top: 60px; z-index: 20; display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center;
	background: var(--surface-app); border: 1px solid var(--border-default); border-radius: 10px; padding: 12px 16px; margin-bottom: 32px; box-shadow: var(--shadow);
}
.toolbar input {
	flex: 1 1 220px; min-width: 0; font: 400 15px var(--font-body); color: var(--text-primary); background: var(--surface-sunken);
	border: 1px solid var(--border-default); border-radius: 8px; padding: 9px 12px;
}
.toolbar input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.filter { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.filter > span { font: 800 11px var(--font-heading); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); margin-right: 4px; }
.filter button {
	font: 700 12px var(--font-heading); letter-spacing: 0.04em; color: var(--text-secondary); background: transparent;
	border: 1px solid var(--border-strong); border-radius: 999px; padding: 6px 12px; cursor: pointer;
}
.filter button[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.result-count { font-size: 0.86rem; color: var(--text-muted); margin-left: auto; white-space: nowrap; }
.empty { display: none; padding: 32px; text-align: center; color: var(--text-muted); border: 2px dashed var(--border-strong); border-radius: 10px; }

/* ---- stories ---- */
.tag-new { font: 700 11px var(--font-heading); letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); }
.h-note { font: 400 0.9rem var(--font-body); color: var(--text-muted); margin-left: 8px; }
p.h-note { margin-left: 0; }
.c4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.c4-box { background: var(--surface-app); border: 1px solid var(--border-default); border-top: 5px solid var(--border-strong); border-radius: 10px; padding: 18px 22px; }
.c4-box.accent { border-top-color: var(--accent); }
.c4-box h4 { margin-bottom: 12px; }
.c4-box h4 span { display: block; font: 400 12.5px var(--font-code); color: var(--text-muted); margin-top: 3px; }
.c4-box dl { margin: 0; }
.c4-box dl > div { padding: 9px 0; border-top: 1px solid var(--border-default); }
.c4-box dt { margin-bottom: 3px; }
.c4-box dd { margin: 0; font-size: 0.9rem; color: var(--text-secondary); }
.c4-box .dep dt code { text-decoration: line-through; text-decoration-color: var(--text-muted); }
ol.seq { list-style: none; counter-reset: seq; margin: 0; padding: 8px 24px; display: grid; gap: 0; background: var(--surface-app); border: 1px solid var(--border-default); border-radius: 10px; }
ol.seq li { counter-increment: seq; position: relative; display: grid; grid-template-columns: 30px 170px minmax(0, 1fr); column-gap: 16px; align-items: center; padding: 14px 0; font-size: 0.95rem; }
ol.seq li + li { border-top: 1px dashed var(--border-default); }
ol.seq li::before { content: counter(seq); grid-column: 1; width: 30px; height: 30px; border-radius: 50%; background: var(--accent); color: var(--on-accent); font: 800 13px/30px var(--font-heading); text-align: center; }
ol.seq .who { grid-column: 2; justify-self: start; font: 700 12px/1.2 var(--font-heading); letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); background: var(--accent-subtle); border: 1px solid var(--accent-subtle-border); border-radius: 999px; padding: 6px 11px; white-space: nowrap; }
ol.seq .what { grid-column: 3; color: var(--text-secondary); }
@media (max-width: 860px) { .c4 { grid-template-columns: 1fr; } ol.seq li { grid-template-columns: 30px minmax(0, 1fr); row-gap: 8px; } ol.seq .who { grid-column: 2; } ol.seq .what { grid-column: 2; } }
.persona-group { margin-bottom: 48px; }
.group-head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 2px solid var(--accent); }
.group-head h3 { margin: 0; font-size: 1.35rem; }
.group-count { margin-left: auto; font: 700 13px var(--font-heading); color: var(--text-muted); }
.stories { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
.story {
	display: flex; flex-direction: column; background: var(--surface-app); border: 1px solid var(--border-default);
	border-radius: 10px; padding: 20px 22px 18px; box-shadow: var(--shadow); scroll-margin-top: 150px;
}
.story:target { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle-border); }
.story header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 12px; align-items: start; margin-bottom: 14px; }
.copy-btn {
	font: 700 11.5px/1 var(--font-heading); letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap;
	color: var(--text-muted); background: transparent; border: 1px solid var(--border-strong); border-radius: 999px;
	padding: 6px 11px; cursor: pointer;
}
.copy-btn::before { content: '\\29C9'; margin-right: 6px; font-size: 1.1em; }
.copy-btn:hover { color: var(--accent); border-color: var(--accent); }
.copy-btn.copied { color: var(--on-accent); background: var(--accent); border-color: var(--accent); }
.copy-btn.copied::before { content: '\\2713'; }
.copy-all { padding: 10px 16px; font-size: 12.5px; color: var(--accent); border-color: var(--accent); }
.stories-intro { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px 28px; margin-bottom: 32px; }
.stories-intro .lede { margin-bottom: 0; }
.toast {
	position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 20px); z-index: 50; opacity: 0; pointer-events: none;
	font: 700 13px var(--font-heading); color: var(--on-accent); background: var(--accent); border-radius: 999px; padding: 10px 18px;
	box-shadow: 0 6px 24px rgba(13, 15, 12, 0.2); transition: opacity 0.2s, transform 0.2s;
}
.toast.show { opacity: 1; transform: translate(-50%, 0); }
.story h4 { margin: 0; }
.story-id { font: 600 13px/1.9 var(--font-code); color: var(--accent); text-decoration: none; white-space: nowrap; }
.story-id:hover { text-decoration: underline; }
.prio { font: 800 10.5px/1 var(--font-heading); letter-spacing: 0.1em; text-transform: uppercase; padding: 6px 9px; border-radius: 999px; white-space: nowrap; margin-top: 2px; }
.prio-mvp { background: var(--accent); color: var(--on-accent); }
.prio-next { color: var(--accent); border: 1.5px solid var(--accent); }
.prio-future { color: var(--text-muted); border: 1.5px dashed var(--border-strong); }
.statement {
	background: var(--callout-bg); border: 1px solid var(--callout-border); border-left: 5px solid var(--accent);
	border-radius: 8px; padding: 12px 16px; font-size: 0.95rem; margin-bottom: 14px;
}
.statement b { font-family: var(--font-heading); font-weight: 800; color: var(--accent); }
details { margin-bottom: 10px; }
summary { cursor: pointer; font: 800 11.5px var(--font-heading); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); padding: 4px 0; list-style-position: outside; }
summary .count { display: inline-block; min-width: 20px; text-align: center; margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: var(--surface-sunken); border: 1px solid var(--border-default); letter-spacing: 0; }
ul.ac { list-style: none; margin: 8px 0 0; padding: 0; font-size: 0.92rem; }
ul.ac > li { position: relative; padding-left: 28px; margin-bottom: 8px; }
ul.ac > li::before {
	content: ''; position: absolute; left: 2px; top: 0.3em; width: 15px; height: 15px; border-radius: 4px; border: 2px solid var(--accent);
}
ul.ac > li::after {
	content: ''; position: absolute; left: 7px; top: 0.42em; width: 4px; height: 8px; border: solid var(--accent); border-width: 0 2px 2px 0; transform: rotate(45deg);
}
ul.ac ul { margin: 6px 0 0; padding-left: 18px; }
ul.ac ul li { margin-bottom: 4px; }
.story footer { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border-default); }
.sees { font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 10px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip {
	font: 600 12px var(--font-code); color: var(--accent); background: var(--accent-subtle); border: 1px solid var(--accent-subtle-border);
	border-radius: 999px; padding: 2px 9px; text-decoration: none;
}
a.chip:hover { border-color: var(--accent); }
.chip-muted { color: var(--text-muted); background: var(--surface-sunken); border-color: var(--border-default); font-family: var(--font-heading); font-weight: 700; }

/* ---- matrix ---- */
.matrix-wrap { overflow-x: auto; border: 1px solid var(--border-default); border-radius: 10px; background: var(--surface-app); }
table.matrix { font-size: 0.86rem; min-width: 900px; }
table.matrix th { text-align: center; padding: 14px 8px 10px; vertical-align: bottom; position: sticky; top: 0; background: var(--surface-app); }
table.matrix th a, table.matrix th .th-plain { display: block; font-family: var(--font-code); font-weight: 600; letter-spacing: 0; text-transform: none; color: var(--accent); text-decoration: none; }
table.matrix th span { display: block; font-size: 10.5px; color: var(--text-muted); }
table.matrix td { text-align: center; padding: 8px; }
table.matrix th.sticky-col, table.matrix td.sticky-col { text-align: left; padding-left: 16px; position: sticky; left: 0; background: var(--surface-app); }
table.matrix td.sticky-col a { font: 600 13px var(--font-code); text-decoration: none; }
table.matrix .mt { color: var(--text-secondary); font-size: 0.84rem; }
table.matrix tbody tr:hover td { background: var(--accent-subtle); }
.dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; background: var(--accent); }

.cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 40px; }
.cols h3 { padding-bottom: 12px; border-bottom: 2px solid var(--border-strong); }
.cols .accent h3 { color: var(--accent); border-bottom-color: var(--accent); }
ul.sq { list-style: none; padding: 0; margin: 0; }
ul.sq li { position: relative; padding-left: 26px; margin-bottom: 10px; }
ul.sq li::before { content: ''; position: absolute; left: 4px; top: 0.6em; width: 9px; height: 9px; border-radius: 2px; background: var(--accent); }
.code-label { font: 700 12px var(--font-heading); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); margin: 18px 0 8px; }
.qid { font: 600 13px var(--font-code); color: var(--accent); white-space: nowrap; }

footer.page { padding: 48px 0 64px; border-top: 1px solid var(--border-default); color: var(--text-muted); font-size: 0.9rem; }
footer.page .wrap { display: flex; flex-wrap: wrap; gap: 12px 28px; align-items: center; }
footer.page .wrap::before { content: ''; width: 26px; height: 30px; background: var(--mark-url) no-repeat center / contain; opacity: 0.6; }

@media (max-width: 860px) {
	.stories, .personas, .cols { grid-template-columns: 1fr; }
	.flow { grid-template-columns: 1fr; }
	.flow .arrow b { transform: rotate(90deg); }
	.stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.topnav { display: none; }
	.toolbar { position: static; }
}
@media print {
	.topbar, .toolbar, .theme-switch { display: none; }
	section.block { padding: 28px 0; break-inside: auto; }
	.story { break-inside: avoid; box-shadow: none; }
	.stories { grid-template-columns: 1fr; }
	details:not([open]) > *:not(summary) { display: block; }
	.matrix-wrap { overflow: visible; }
}
</style>
</head>
<body>

<header class="topbar">
	<div class="wrap">
		<a class="brand" href="#top">Event-based reporter backends</a>
		<nav class="topnav" aria-label="Sections">
			<a href="#context">Context</a>
			<a href="#api-design">API design</a>
			<a href="#personas">Personas</a>
			<a href="#stories">Stories</a>
			<a href="#traceability">Traceability</a>
			<a href="#migration">Migration</a>
			<a href="#questions">Open questions</a>
		</nav>
		<button class="theme-switch" type="button">Dark theme</button>
	</div>
</header>

<main id="top">
	<div class="wrap hero">
		<img class="logo" src="${logoUri}" alt="conda" />
		<hr class="rule" />
		<p class="kicker">User stories &middot; Draft for discussion</p>
		<h1>Event-based reporter backends</h1>
		<p class="subtitle">What the new reporter backend API means for end users, core developers and plugin developers.</p>
		<div class="meta">
			<a href="https://github.com/conda/conda/issues/16403">Epic conda/conda#16403</a>
			<span>Scope: install &middot; create &middot; update &middot; remove</span>
			<a href="${dslHref}">C4 model: reporter-system.dsl</a>
			<a href="https://github.com/conda/conda/issues/16403#issuecomment-7777258212">Add your stories &rarr;</a>
		</div>
		<div class="stats">
			<div class="stat"><b>${stories.length}</b><span>user stories</span></div>
			<div class="stat"><b>${mvp}</b><span>in the MVP, ${next} next</span></div>
			<div class="stat"><b>${personas.length}</b><span>personas</span></div>
			<div class="stat"><b>${issues.length}</b><span>linked issues</span></div>
		</div>
	</div>

	<section class="block sunken" id="context">
		<div class="wrap">
			<p class="kicker">Context</p>
			<h2>From widgets to events</h2>
			<p class="lede">Today, business logic calls display widgets directly and does its own TTY checks. This epic replaces that with typed, immutable events. The Reporter API hands each event to the active renderer, and the renderer decides how to present it.</p>
			<div class="flow">
				<div class="box"><h3>Business logic</h3>Solve, fetch, link, CLI. Builds typed events and never talks to a renderer directly.</div>
				<div class="arrow"><b>&rarr;</b>spinner()<br />render_data()<br />send(event)</div>
				<div class="box accent"><h3>Reporter API</h3><code>conda.reporters</code>. <code>CondaReporter</code> wraps the active renderer and forwards every event. No routing table, no lock.</div>
				<div class="arrow"><b>&rarr;</b>handle(event)<br />prompt()</div>
				<div class="box"><h3>Active renderer</h3><code>classic</code>, <code>json</code>, <code>rich</code> or third-party. Dispatches on event type, typically with <code>match</code>.</div>
			</div>
			<div class="callout">
				<div class="badge">i</div>
				<div>
					<div class="title">The hook stays the same. The contract shrinks to two methods.</div>
					<p><code>conda_reporter_backends</code> registration is unchanged. Renderers override <code>handle(event)</code>, which ignores every event by default, and implement the abstract <code>prompt()</code>. The legacy renderer methods and module helpers are deprecated in 27.3 and removed in 27.9.</p>
				</div>
			</div>

			<h3 id="api-design" style="margin-top: 40px">API design <span class="h-note">C4 component view, from <a href="${dslHref}"><code>reporter-system.dsl</code></a></span></h3>
			<div class="c4">
				${C4.map(
					(c) => `<div class="c4-box${c.accent ? ' accent' : ''}">
					<h4>${c.name}<span>${esc(c.mod)}</span></h4>
					<dl>${c.items
						.map(([k, v, dep]) => `<div${dep ? ' class="dep"' : ''}><dt><code>${esc(k)}</code>${dep ? ' <span class="tag-dep">Deprecated</span>' : ''}</dt><dd>${inline(v)}</dd></div>`)
						.join('')}</dl>
				</div>`,
				).join('\n')}
			</div>
			<p class="h-note" style="margin-top: 14px">Backend selection: <code>--json</code> selects <code>json</code>; <code>console: rich</code> selects <code>rich</code>; otherwise <code>classic</code>.</p>

			<h3 style="margin-top: 40px">Runtime flow: spinner</h3>
			<ol class="seq">
				<li><span class="who">Business logic</span><span class="what">calls <code>with spinner("Solving environment"):</code></span></li>
				<li><span class="who">Reporter API</span><span class="what">builds <code>SpinnerStartEvent</code> and calls <code>renderer.handle(event)</code></span></li>
				<li><span class="who">Console renderer</span><span class="what">starts an animated spinner on stdout</span></li>
				<li><span class="who">Reporter API</span><span class="what">on block exit (success or exception) sends <code>SpinnerEndEvent(success)</code> to <code>renderer.handle()</code></span></li>
				<li><span class="who">Console renderer</span><span class="what">stops the spinner and prints done or failed</span></li>
			</ol>

			<h3 style="margin-top: 40px">Issues in this epic</h3>
			<table>
				<thead><tr><th>Issue</th><th>Title</th><th>Stories</th></tr></thead>
				<tbody>
					${issues
						.map(
							(i) =>
								`<tr><td><a href="https://github.com/conda/conda/issues/${i.num}">#${i.num}</a></td><td>${inline(i.title)}</td><td><div class="chips">${stories
									.filter((s) => s.issueNums.includes(i.num))
									.map((s) => `<a class="chip" href="#${s.id}">${s.id}</a>`)
									.join('')}</div></td></tr>`,
						)
						.join('\n')}
				</tbody>
			</table>
		</div>
	</section>

	<section class="block" id="personas">
		<div class="wrap">
			<p class="kicker">Who we are writing for</p>
			<h2>Four personas</h2>
			<p class="lede">The change is to a plugin API, so three of the four personas are developers. Each developer story also says what the end user will see.</p>
			<div class="personas">
${personaCards}
			</div>
		</div>
	</section>

	<section class="block sunken" id="stories">
		<div class="wrap">
			<p class="kicker">User stories</p>
			<h2>Stories by persona</h2>
			<div class="stories-intro">
				<p class="lede"><b>MVP</b> = in this epic's MVP. <b>Next</b> = planned in or right after this epic. Each story links to its issues and can be copied as GitHub Flavored Markdown.</p>
				<button type="button" class="copy-btn copy-all" data-copy="all" title="Copy every story as GitHub Flavored Markdown">Copy all as Markdown</button>
			</div>

			<div class="toolbar" role="search">
				<input id="q" type="search" placeholder="Search stories, e.g. json, spinner, deprecation…" aria-label="Search stories" />
				<div class="filter" data-filter="priority">
					<span>Priority</span>
					<button type="button" data-value="all" aria-pressed="true">All</button>
					<button type="button" data-value="MVP" aria-pressed="false">MVP</button>
					<button type="button" data-value="Next" aria-pressed="false">Next</button>
				</div>
				<div class="filter" data-filter="persona">
					<span>Persona</span>
					<button type="button" data-value="all" aria-pressed="true">All</button>
					${personas.map((p) => `<button type="button" data-value="${p.id}" aria-pressed="false" title="${esc(p.name)}">${p.id}</button>`).join('')}
				</div>
				<span class="result-count" id="count"></span>
			</div>
			<p class="empty" id="empty">No stories match these filters.</p>
${storyGroups}
		</div>
	</section>

	<section class="block" id="traceability">
		<div class="wrap">
			<p class="kicker">Traceability</p>
			<h2>Stories &times; issues</h2>
			<p class="lede">Each dot links a story to an issue in the epic, or to an epic-level goal (conda-rich adoption, plugin ecosystem).</p>
			<div class="matrix-wrap">
				<table class="matrix">
					<thead>${matrixHead}</thead>
					<tbody>
${matrixRows}
					</tbody>
				</table>
			</div>
		</div>
	</section>

	<section class="block sunken" id="migration">
		<div class="wrap">
			<p class="kicker">Migration reference</p>
			<h2>Legacy API to event API</h2>
			<p class="lede">Deprecated in 27.3 and removed in 27.9 (CEP 9). Legacy helpers emit one warning, not a second one from the renderer method they call.</p>
			<table>
				<thead><tr><th>Legacy API</th><th>Replacement</th><th>Status</th></tr></thead>
				<tbody>
					${MIGRATION.map(
						([legacy, repl, dep]) =>
							`<tr><td><code>${esc(legacy)}</code></td><td>${inline(repl)}</td><td>${dep === 'dep' ? '<span class="tag-dep">Deprecated</span>' : dep === 'new' ? '<span class="tag-new">New</span>' : '<span class="tag-ok">Kept</span>'}</td></tr>`,
					).join('\n')}
				</tbody>
			</table>

			<div class="cols" style="margin-top: 40px">
				<div>
					<p class="code-label">Business logic: before and after</p>
					<pre><code>${highlightPython(BEFORE, esc)}</code></pre>
					<pre><code>${highlightPython(AFTER, esc)}</code></pre>
				</div>
				<div>
					<p class="code-label">A minimal reporter backend</p>
					<pre><code>${highlightPython(BACKEND, esc)}</code></pre>
				</div>
			</div>
		</div>
	</section>

	<section class="block" id="scope">
		<div class="wrap">
			<p class="kicker">Boundaries</p>
			<h2>What this epic does not do</h2>
			<div class="cols">
				<div>
					<h3>Out of scope</h3>
					<ul class="sq">
						<li>Changes to conda's logging system</li>
						<li>Exception handling and stderr rendering</li>
						<li>Commands other than install/create/update/remove (<code>conda list</code>, <code>conda config</code>, <code>conda search</code>, …)</li>
						<li>Removing legacy symbols before the CEP 9 window closes</li>
						<li>Changes to the <code>conda_reporter_backends</code> hookspec or plugin registration</li>
						<li>Migrating every plugin in the ecosystem (at least one real plugin is migrated; see <a href="#API-2">API-2</a>)</li>
					</ul>
				</div>
				<div class="accent">
					<h3>Future iterations</h3>
					<ul class="sq">
						<li>Transactions and installation summaries (partly pulled in by <a href="#CD-4">CD-4</a>)</li>
						<li>Events for commands beyond the four in scope</li>
						<li>A pub/sub notices system built on the same event model</li>
						<li>Migrating the remaining first-party plugins (<code>conda-libmamba-solver</code>, <code>conda-rattler-solver</code>, <code>conda-pypi</code>) to the event API</li>
					</ul>
				</div>
			</div>
		</div>
	</section>

	<section class="block sunken" id="questions">
		<div class="wrap">
			<p class="kicker">Discussion</p>
			<h2>Open questions</h2>
			<table>
				<thead><tr><th>#</th><th>Question</th><th>Affects</th></tr></thead>
				<tbody>
					${questions
						.map(
							(q) =>
								`<tr><td class="qid">${q.id}</td><td>${inline(q.q)}</td><td><div class="chips">${q.affects
									.split(',')
									.map((a) => a.trim())
									.map((a) => `<a class="chip" href="#${a}">${a}</a>`)
									.join('')}</div></td></tr>`,
						)
						.join('\n')}
				</tbody>
			</table>
		</div>
	</section>
</main>

<footer class="page">
	<div class="wrap">
		<span>Generated from <a href="event-reporter-user-stories.md"><code>event-reporter-user-stories.md</code></a> and <a href="${dslHref}"><code>reporter-system.dsl</code></a></span>
		<a href="https://github.com/conda/conda/issues/16403">Epic #16403</a>
		<a href="https://docs.conda.io/projects/conda/en/latest/dev-guide/plugins/reporter_backends.html">Reporter backends plugin guide</a>
		<a href="https://conda.org/style-guide">conda style guide</a>
	</div>
</footer>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script type="application/json" id="story-markdown">${markdownJson}</script>
<script>
(() => {
	// Copy as GitHub Flavored Markdown.
	const md = JSON.parse(document.getElementById('story-markdown').textContent);
	const toast = document.getElementById('toast');
	let toastTimer;
	function notify(text) {
		toast.textContent = text;
		toast.classList.add('show');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
	}
	async function copyText(text) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			// Fallback for contexts without the async Clipboard API.
			const ta = document.createElement('textarea');
			ta.value = text;
			ta.setAttribute('readonly', '');
			ta.style.position = 'fixed';
			ta.style.opacity = '0';
			document.body.appendChild(ta);
			ta.select();
			const ok = document.execCommand('copy');
			ta.remove();
			return ok;
		}
	}
	document.addEventListener('click', async (e) => {
		const b = e.target.closest('.copy-btn');
		if (!b) return;
		const key = b.dataset.copy;
		const text = key === 'all' ? md.all : md.stories[key];
		const ok = await copyText(text);
		const label = b.textContent;
		b.textContent = ok ? 'Copied' : 'Copy failed';
		b.classList.toggle('copied', ok);
		setTimeout(() => {
			b.textContent = label;
			b.classList.remove('copied');
		}, 1500);
		notify(ok ? (key === 'all' ? 'Copied all ' + Object.keys(md.stories).length + ' stories as Markdown' : 'Copied ' + key + ' as Markdown') : 'Could not access the clipboard');
	});

	// Theme: follows the OS preference until the user toggles it.
	const root = document.documentElement;
	const btn = document.querySelector('.theme-switch');
	const saved = localStorage.getItem('us-theme');
	const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
	const apply = (t) => {
		root.dataset.theme = t;
		btn.textContent = t === 'dark' ? 'Light theme' : 'Dark theme';
	};
	apply(saved || (prefersDark ? 'dark' : 'light'));
	btn.addEventListener('click', () => {
		const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
		localStorage.setItem('us-theme', next);
		apply(next);
	});

	// Story filters.
	const state = { priority: 'all', persona: 'all', q: '' };
	const stories = [...document.querySelectorAll('.story')];
	const groups = [...document.querySelectorAll('.persona-group')];
	const count = document.getElementById('count');
	const empty = document.getElementById('empty');

	function update() {
		let shown = 0;
		for (const el of stories) {
			const ok =
				(state.priority === 'all' || el.dataset.priority === state.priority) &&
				(state.persona === 'all' || el.dataset.persona === state.persona) &&
				(!state.q || el.dataset.search.includes(state.q));
			el.hidden = !ok;
			if (ok) shown++;
		}
		for (const g of groups) g.hidden = !g.querySelector('.story:not([hidden])');
		count.textContent = 'Showing ' + shown + ' of ' + stories.length;
		empty.style.display = shown ? 'none' : 'block';
	}

	for (const f of document.querySelectorAll('.filter')) {
		f.addEventListener('click', (e) => {
			const b = e.target.closest('button');
			if (!b) return;
			for (const x of f.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
			state[f.dataset.filter] = b.dataset.value;
			update();
		});
	}
	document.getElementById('q').addEventListener('input', (e) => {
		state.q = e.target.value.trim().toLowerCase();
		update();
	});

	// Persona cards jump to their group and apply the persona filter.
	for (const a of document.querySelectorAll('a.persona')) {
		a.addEventListener('click', () => {
			const id = a.querySelector('.persona-id').textContent;
			document.querySelector('.filter[data-filter="persona"] button[data-value="' + id + '"]').click();
		});
	}
	// Deep links to a story should never be hidden by filters.
	window.addEventListener('hashchange', () => {
		const el = document.getElementById(location.hash.slice(1));
		if (el && el.classList.contains('story') && el.hidden) {
			for (const f of document.querySelectorAll('.filter')) f.querySelector('button[data-value="all"]').click();
			document.getElementById('q').value = '';
			state.q = '';
			update();
			el.scrollIntoView();
		}
	});
	update();
})();
</script>
</body>
</html>
`;
}
