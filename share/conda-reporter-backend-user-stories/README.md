# Event-based reporter backend: user stories

User stories for [conda/conda#16403](https://github.com/conda/conda/issues/16403).

| File | What it is |
|---|---|
| `index.html` | The report: a single, self-contained page (fonts and logo inlined; works offline) |
| `event-reporter-user-stories.md` | Markdown, the **source of truth** for `index.html` |
| `reporter-system.dsl` | C4 model (Structurizr DSL) of the reporter system; the API design follows it |
| `build/` | Generator script, page template and vendored theme assets |

Each story in the report has a **Copy Markdown** button, and the Stories section has
**Copy all as Markdown**. The copied text is GitHub Flavored Markdown: the story statement
is a `> [!NOTE]` alert and acceptance criteria are task-list checkboxes.

## Editing

Edit the Markdown, then regenerate the page (Node.js only, no `npm install`):

```bash
node build/build.mjs   # writes index.html
```

Fonts and the conda logo are vendored from
[reveal.js-conda-theme](https://github.com/travishathaway/conda-revealjs-template)
(MIT; fonts are SIL OFL 1.1, see `build/assets/`).
