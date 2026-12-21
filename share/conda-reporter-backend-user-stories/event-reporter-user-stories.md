# User Stories: Event-Based Reporter Backend

**Epic:** [conda/conda#16403 – Event Based Reporter Backend](https://github.com/conda/conda/issues/16403)
**Status:** Draft for discussion (requested in [this comment](https://github.com/conda/conda/issues/16403#issuecomment-7777258212))
**Scope:** `conda install`, `conda create`, `conda update`, `conda remove`
**API design:** follows the C4 model in [`reporter-system.dsl`](reporter-system.dsl)

---

## 1. Context

Today, environment logic in conda (solving, downloading, linking/unlinking) calls display widgets
directly and does its own TTY checks. This epic replaces that with an **event-based architecture**:

```
business logic ──spinner() / render_data() / send(event)──▶ CondaReporter ──handle(event)──▶ active renderer ──▶ stdout
 (solve, fetch, link, CLI)                                   (conda.reporters)                 (classic / json / rich / 3rd-party)
```

- Business logic builds **typed, immutable events** (frozen dataclasses deriving from `Event`) that carry only semantic data, and never talks to a renderer directly.
- **`CondaReporter`** wraps the active renderer and passes every event to `renderer.handle(event)`. It has no routing table and no lock.
- **Renderers** dispatch on the event type themselves, typically with a `match` statement, and decide how (and whether) to present each event.

The plugin *hook* (`conda_reporter_backends`) and registration do **not** change. The renderer
*contract* (`ReporterRendererBase`) becomes one overridable method, `handle(event)`, which ignores every
event by default, plus the abstract `prompt()`. The legacy renderer methods and module helpers are
deprecated in 27.3 and removed in 27.9 (CEP 9).

### API design (from the [C4 model](reporter-system.dsl))

| Container | Component | Role |
|---|---|---|
| **Reporter API** (`conda.reporters`) | `get_reporter()` / `reset_reporter()` | Lazily builds and caches the module-level `CondaReporter` from the backend in `context.console`. `reset_reporter()` discards it so it is rebuilt on next use (e.g. after the backend changes). |
| | `CondaReporter` | Holds the active renderer. `send(event)` forwards the event to `renderer.handle(event)`. No routing table and no locking. |
| | `spinner()` / `render_data()` | `spinner(message)` is a context manager that sends `SpinnerStartEvent` on entry and `SpinnerEndEvent(success=...)` on exit. `render_data(data, style)` maps `style` (`None`, `"detail_view"`, `"envs_list"`) to `RenderDataEvent`, `DetailViewEvent` or `EnvsListEvent`; unknown styles raise `AttributeError`. |
| | `prompt()` / `confirm_yn()` | Synchronous request/response, so not an event. `prompt()` calls `renderer.prompt()` directly. `confirm_yn()` adds dry-run (`DryRunExit`), `--yes`, and "no" (`CondaSystemExit`) handling. |
| | Deprecated legacy API | `render()`, `get_progress_bar()`, `get_progress_bar_context_manager()`, `get_spinner()`. Deprecated in 27.3, removed in 27.9. They call the old renderer methods and suppress the duplicate renderer-level warnings. |
| **ReporterRendererBase** (`conda.plugins.types`) | `handle(event)` | Single entry point for all output events. The default ignores every event, so existing renderers keep working. Subclasses dispatch on event type. |
| | `prompt()` | Abstract. Asks the user to choose from a set of choices and returns the answer. May return `None` in non-interactive renderers. |
| | Deprecated legacy methods | `render()`, `detail_view()`, `envs_list()`, `progress_bar()`, `progress_bar_context_manager()`, `spinner()`. Deprecated in 27.3, removed in 27.9. Superseded by `handle()`. |
| **Event Registry** (`conda.plugins.reporter_backends.events`) | `Event` | Frozen dataclass base class for all reporter events. |
| | Output events | `RenderDataEvent(data, style)` · `DetailViewEvent(data)` · `EnvsListEvent(prefixes, show_size)` |
| | Spinner events | `SpinnerStartEvent(message, fail_message)` · `SpinnerEndEvent(message, success)` |
| | Fetch events | `FetchSectionStartEvent` · `FetchTaskStartEvent(task_id, name, version, size)` · `FetchTaskProgressEvent(task_id, fraction)` · `FetchTaskEndEvent(task_id, success)` · `FetchSectionEndEvent(success)` |
| **Renderers** | `ConsoleReporterRenderer` (`classic`) | Default TTY renderer. Renders tqdm bars and animated spinners, and falls back to quiet, non-animated output when appropriate. |
| | `JSONReporterRenderer` (`json`) | Selected by `--json`. Ignores spinner events; prompts are no-ops. |
| | `RichReporterRenderer` (`rich`) | Third-party plugin (`conda_rich`), opt-in with `console: rich`. Not part of the conda repository. |

Backend selection: `--json` selects `json`, `console: rich` in `.condarc` selects `rich`, and `classic` is used otherwise.

**Runtime flow: spinner**

```mermaid
sequenceDiagram
    participant BL as Business logic
    participant API as Reporter API (conda.reporters)
    participant R as ConsoleReporterRenderer
    participant OUT as stdout
    BL->>API: with spinner("Solving environment")
    API->>R: handle(SpinnerStartEvent)
    R->>OUT: start animated spinner
    BL-->>API: block exits (success or exception)
    API->>R: handle(SpinnerEndEvent(success))
    R->>OUT: stop spinner, print done/failed
```

### Issues in this epic

| Issue | Title |
|---|---|
| [#16408](https://github.com/conda/conda/issues/16408) | Create an event dispatch system for reporter backends |
| [#16409](https://github.com/conda/conda/issues/16409) | Migrate `ConsoleReporter` to use event dispatch system |
| [#16410](https://github.com/conda/conda/issues/16410) | Migrate `JSONReporter` to use event dispatch system |
| [#16411](https://github.com/conda/conda/issues/16411) | Update core conda to use new event based reporter backend API |
| [#16412](https://github.com/conda/conda/issues/16412) | Spike: Convert remaining output rendering in install/create/update/remove to events |
| [#17075](https://github.com/conda/conda/issues/17075) | Expand documentation for reporter backend plugin hook |
| [#15944](https://github.com/conda/conda/issues/15944) | Add accessible reporter backend (no-motion spinner, screen-reader-compatible output) |
| [#16179](https://github.com/conda/conda/issues/16179) | Add `accessible_colors` setting to limit color palette |
| [#14915](https://github.com/conda/conda/issues/14915) | Clarify `--quiet` behaviour and add dedicated progress bar control |

---

## 2. Personas

| ID | Persona | Who they are | What they care about |
|---|---|---|---|
| **EU** | **End user setting up conda** | Data scientists, researchers, students, CI/DevOps engineers running `conda create/install/update/remove` at a terminal or in scripts. | Output that is stable, readable, accessible, and scriptable. Configuration that is easy to set and persists. |
| **CD** | **Core developer** | Maintainers working on existing code in `conda/conda` (solver, fetch, link, CLI). | Changing environment logic without causing output regressions; testing without scraping stdout; a clear, small API. |
| **RB** | **Reporter backend author** | Plugin developers building a *new* reporter backend (e.g. `conda-rich`, an accessible backend, a log/web/IDE backend). | A small, documented, stable contract; owning presentation end to end; not breaking when conda adds events. |
| **API** | **Reporter API consumer** | Plugin developers who *use* the reporter system from their own code: solver plugins (e.g. `conda-libmamba-solver`, `conda-rattler-solver`), subcommand and installer plugins (e.g. `conda-pypi`), env spec plugins, and tools built on conda. | Emitting progress/output that automatically matches whatever backend the user has chosen, without TTY checks or knowing about specific backends. |

---

## 3. User stories

Each story has an ID, a priority (**MVP** = in this epic's MVP, **Next** = planned in or shortly after this
epic, **Future** = listed under "Future iterations"), acceptance criteria, and linked issues.
Developer-facing stories also have an **End user sees** line that describes the visible result.

### 3.1 End users setting up conda (EU)

#### EU-1 · Output does not change when I upgrade · MVP
> **As an** end user upgrading conda,
> **I want** `conda install/create/update/remove` to look and behave the same with the `classic` and `json` backends,
> **so that** my habits, docs, screenshots and scripts keep working.

**Acceptance criteria**
- *Given* the default `classic` console backend, *when* I run `conda create -n demo python`, *then* the solve spinner, package plan, download/extract progress, transaction messages and activation hint appear the same as before the change.
- *Given* `--json`, *when* I run any of the four commands, *then* the JSON documents have the same keys, types and order as before.
- The existing integration suite for these commands passes without changes to expected output.
- Legacy third-party backends that I have installed keep working. Any deprecation warnings target plugin developers and do not appear in normal CLI output by default.

**Issues:** #16409, #16410, #16411

---

#### EU-2 · One setting chooses how conda looks · MVP
> **As an** end user,
> **I want** to pick the look and feel of conda with a single persistent setting,
> **so that** I don't need to pass flags on every command.

**Acceptance criteria**
- `conda config --set console <name>` writes `console: <name>` to `.condarc`, and that backend is used for every later install/create/update/remove.
- `--json` always selects the `json` backend for that command, whatever `console` is set to.
- `conda config --show console` and `conda info` show the active backend.
- Only one backend is active at a time. Selecting a backend fully replaces the previous one; output is never mixed.
- Selecting a backend that is not installed gives a clear error that lists the available backends (for example `classic`, `json`, `rich`).

**Issues:** #17075 (one reporter at a time), hook unchanged per epic non-goals

---

#### EU-3 · Accessible output without animation · Next
> **As an** end user with a vestibular disorder, or who uses a screen reader,
> **I want** a built-in `accessible` backend that never animates or redraws the terminal,
> **so that** I can follow conda's progress in linear text.

**Acceptance criteria**
- `conda config --set console accessible` persists in `.condarc`.
- Spinners become plain text status lines, e.g. `Solving environment: started` / `Solving environment: done`.
- Download/extract progress is reported as discrete text lines, not cursor-positioned progress bars.
- Prompts (e.g. `Proceed ([y]/n)?`) do not use cursor movement or line rewriting.
- Information is never conveyed by color alone.
- The backend is built only on the public `handle(event)` and `prompt()` contract, which proves the event API is complete enough for real backends.

**Issues:** #15944

---

#### EU-4 · Limit the color palette for any backend · Next
> **As an** end user with color vision differences or a low-contrast terminal theme,
> **I want** an `accessible_colors` setting that limits output to the standard 16 ANSI colors,
> **so that** output stays readable whichever backend I use.

**Acceptance criteria**
- `conda config --set accessible_colors true` persists in `.condarc`.
- With it enabled, `classic`, `rich`, `accessible` and third-party backends use only the 4-bit ANSI palette.
- The setting does not depend on `console`. Backends read it from a documented, shared location and do not invent their own flag.
- Behaviour with `NO_COLOR` is documented (see open question Q4).

**Issues:** #16179

---

#### EU-5 · Turn off progress bars without losing other output · Next
> **As an** end user debugging with `pdb` or reading CI logs,
> **I want** a `--no-progress` option (and matching setting) that only hides progress bars and spinners,
> **so that** I keep the transaction summary and messages that `--quiet` hides today.

**Acceptance criteria**
- `--no-progress` hides animated progress bars and spinners and nothing else.
- When stderr is not a TTY, progress animation is disabled automatically.
- It works the same with every backend, because renderers apply it when handling events; business logic does not change.
- The existing `--quiet` behaviour is unchanged in this epic. Restructuring `--quiet` (phase 2 of #14915) is a separate breaking change.

**Issues:** #14915

---

#### EU-6 · Clean, machine-readable output in CI · MVP
> **As a** CI/DevOps engineer scripting conda,
> **I want** `--json` runs to put only valid JSON on stdout,
> **so that** I can pipe the output to `jq` or parse it without stripping stray text.

**Acceptance criteria**
- In the four commands, every write to stdout goes through the reporter backend. No `print()` calls bypass it.
- `conda create -n x --json --yes python | jq .` succeeds for successful runs and for dry runs.
- The JSON renderer ignores spinner events, so no spinner text appears in `--json` output.
- Human-oriented messages such as activation hints or the install summary either appear as JSON fields or do not appear in `--json` mode.

**Issues:** #16412, #16410

---

#### EU-7 · Try the modern look early · Next
> **As an** end user curious about the new conda CLI,
> **I want** to opt into the Rich backend (`conda-rich`),
> **so that** I can try the new progress bars, spinners and summaries and give feedback before they become the default.

**Acceptance criteria**
- With `conda-rich` installed, `conda config --set console rich` shows the new progress bars and spinners for install/create/update/remove.
- Output from the plugins I use (e.g. the `conda-libmamba-solver` solve spinner, or `conda-pypi` downloads) appears in the same Rich style as the rest of the command.
- Switching back to `classic` restores the previous output exactly.

**Issues:** epic goals (conda-rich adoption, plugin ecosystem)

---

### 3.2 Core developers (CD)

#### CD-1 · Emit events instead of calling widgets · MVP
> **As a** core developer working on fetch, solve or link code,
> **I want** to report what is happening through the Reporter API's helpers and typed events,
> **so that** I never have to write TTY checks, build progress bars, or branch on `quiet`/`json` in business logic.

**Acceptance criteria**
- Spinners use `with spinner("Solving environment"):`, data output uses `render_data(data, style)`, and fetch progress uses `get_reporter().send(FetchTaskStartEvent(...))` and the other fetch events.
- No references to `is_tty()`, `term_dumb()`, `context.quiet`, or any renderer/widget type remain in `package_cache_data.py`, `solve.py`, `link.py` or `install.py`.
- Event payloads carry semantic data only (name, version, size, fraction, success). They carry no formatting hints, widths or colors.
- `conda.reporters` and the event registry are the only reporting modules that business logic imports. Business logic never calls a renderer directly.

**End user sees:** no change (EU-1). This story makes EU-3, EU-4 and EU-5 possible without editing business logic.
**Issues:** #16408, #16411

---

#### CD-2 · Test business logic by observing events · MVP
> **As a** core developer,
> **I want** to assert which events a code path emits,
> **so that** I can test behaviour without capturing and parsing terminal output.

**Acceptance criteria**
- A test fixture installs a recording renderer whose `handle(event)` appends every event it receives.
- A test can assert the ordered sequence for a fetch, e.g. `FetchSectionStart → FetchTaskStart(numpy) → FetchTaskProgress… → FetchTaskEnd(success=True) → FetchSectionEnd(success=True)`.
- Events are frozen dataclasses with value equality, so assertions can compare against expected event instances.
- Renderer tests and business-logic tests run independently of each other.

**End user sees:** fewer output regressions in releases.
**Issues:** #16408

---

#### CD-3 · One place to find and add events · MVP
> **As a** core developer,
> **I want** all event types defined in one documented registry,
> **so that** I can see what already exists and add a new event without changing `CondaReporter`, the base class, or every renderer.

**Acceptance criteria**
- All events derive from `Event` and are importable from `conda.plugins.reporter_backends.events`.
- Adding an event takes one step: a new frozen `Event` subclass in the registry. `CondaReporter` and `ReporterRendererBase` do not change, because `send()` passes every event to `handle()`.
- A test-only event added this way is ignored by `classic` and `json`, and neither raises. This is verified in the test suite.
- The built-in renderers' `match` statements end with an explicit catch-all that ignores unknown events.

**End user sees:** new kinds of output (e.g. transaction progress) can arrive in any backend without a coordinated release of every plugin.
**Issues:** #16408, #16409

---

#### CD-4 · Bring the remaining `print()` calls into the event system · MVP
> **As a** core developer,
> **I want** a categorized list of all remaining direct stdout writes in install/create/update/remove, converted into events,
> **so that** no output in these commands bypasses the active backend.

**Acceptance criteria**
- The audit produces categories with call sites, e.g. *install summary / package plan*, *transaction (prepare/verify/execute) progress*, *linking/unlinking*, *activation message*, *dry-run notice*.
- Each category becomes one or more `Event` subclasses with semantic payloads.
- If the change is large, it is split into a stack of PRs that can be reviewed one category at a time.
- Existing tests still pass, and `--json` output stays clean (EU-6).

**End user sees:** consistent output for the whole command (header to activation hint) in every backend, including `rich` and `accessible`.
**Issues:** #16412

---

#### CD-5 · Deprecate legacy API on a predictable schedule · MVP
> **As a** core developer,
> **I want** superseded APIs to keep working and warn under CEP 9,
> **so that** we can refactor without breaking the plugin ecosystem or losing trust.

**Acceptance criteria**
- The module helpers `render()`, `get_progress_bar()`, `get_progress_bar_context_manager()` and `get_spinner()` are deprecated in 27.3 and removed in 27.9. Each warning names its replacement (`render_data()`, fetch events, `spinner()`).
- The renderer methods `render()`, `detail_view()`, `envs_list()`, `progress_bar()`, `progress_bar_context_manager()` and `spinner()` are deprecated on the same schedule and superseded by `handle()`.
- Calling a legacy helper produces one deprecation warning, not a second one from the renderer method it calls.
- `confirm_yn()` keeps its call shape and is **not** deprecated.
- A minimal legacy-only plugin fixture in the test suite still renders output (with warnings) until 27.9.

**End user sees:** installed plugins keep working after upgrades.
**Issues:** #16409

---

#### CD-6 · Thread-safe progress from parallel downloads · MVP
> **As a** core developer working on parallel fetch/extract,
> **I want** a documented rule for who keeps concurrent fetch events safe,
> **so that** progress from many download threads never garbles output or crashes a renderer.

**Acceptance criteria**
- `FetchTask*` events may be sent from several download threads at once, and the renderer contract states that `handle()` can be called concurrently for them.
- `CondaReporter.send()` stays a plain pass-through with no routing table and no lock, so dispatch adds no measurable overhead.
- The built-in renderers (`classic`, `json`) protect their own fetch state. A stress test that sends progress from N threads finishes with no exceptions or deadlocks and with the expected final state.
- The reporter backend docs explain how plugin authors can make `handle()` safe for concurrent fetch events (see Q5).

**End user sees:** progress bars that do not garble or crash during large, parallel installs.
**Issues:** #16408, #16409

---

#### CD-7 · Reporter lifecycle follows context · MVP
> **As a** core developer running conda in-process (tests, `conda.cli.main` callers),
> **I want** the cached reporter to be rebuilt whenever the context or backend changes,
> **so that** changes to `console` or other output settings take effect on the next invocation.

**Acceptance criteria**
- `get_reporter()` builds the `CondaReporter` lazily from `context.console` and caches it.
- `reset_reporter()` discards the cached reporter, and `reset_context()` calls it.
- Two in-process invocations with different `console` values use different renderers.

**End user sees:** nothing directly. Tools that embed conda get correct output.
**Issues:** #16408

---

### 3.3 Plugin developers creating a new reporter backend (RB)

#### RB-1 · Handle only the events I care about · MVP
> **As a** reporter backend author,
> **I want** to subclass `ReporterRendererBase` and override a single `handle(event)` method that matches only the events I need,
> **so that** I can ship a focused backend (e.g. a log-only or web-UI backend) quickly.

**Acceptance criteria**
- `handle(event)` is the only output method I override. The base implementation ignores every event.
- `prompt()` is the only abstract method I must implement.
- The base class docstring shows the recommended `match` pattern, including a catch-all case.
- My backend is registered through the existing `conda_reporter_backends` hook with no changes to the hook or `CondaReporterBackend`.

**End user sees:** more, and more specialised, backends to choose from (EU-2).
**Issues:** #16409, #17075

---

#### RB-2 · Customise one aspect by subclassing a built-in backend · MVP
> **As a** reporter backend author who only wants to change one thing (e.g. the spinner style),
> **I want** to subclass the built-in console renderer, handle the events I care about, and pass everything else to `super().handle(event)`,
> **so that** I keep conda's standard output for everything else.

**Acceptance criteria**
- `ConsoleReporterRenderer` and `JSONReporterRenderer` are documented as supported base classes.
- The documentation gives a short example that handles `SpinnerStartEvent` and `SpinnerEndEvent` and delegates every other event to `super().handle(event)`.
- Helper widgets (tqdm bars, spinners) are private implementation details. Subclasses work at the event level and do not depend on them.

**End user sees:** small, focused themes that otherwise look like standard conda.
**Issues:** #17075

---

#### RB-3 · An event reference that says when each event fires · MVP
> **As a** reporter backend author,
> **I want** a reference page that lists every event, its fields, which commands emit it and in what order,
> **so that** I can build a correct stateful renderer without reading conda's source.

**Acceptance criteria**
- Each event has its fields and types, a description, the commands that emit it, and the command phase in which it fires.
- Lifecycle guarantees are documented, e.g.:
  - `FetchSectionStart` precedes all `FetchTask*` events; `FetchSectionEnd` follows them.
  - Every `FetchTaskStart(task_id)` is followed by exactly one `FetchTaskEnd(task_id)`, including on failure (`success=False`).
  - Every `SpinnerStart(message)` is followed by a `SpinnerEnd(message)`, including when an exception is raised.
- The reference states which events may arrive concurrently from several threads (CD-6).
- The reference is generated from, or tested against, the event registry so it cannot drift.

**End user sees:** backends that clean up correctly (no stuck spinners or orphaned bars) when an operation fails.
**Issues:** #17075

---

#### RB-4 · An end-to-end tutorial · MVP
> **As a** first-time reporter backend author,
> **I want** a tutorial that builds a trivial backend that handles every event,
> **so that** I can go from zero to a working `conda config --set console mybackend` in one sitting.

**Acceptance criteria**
- The reporter backend docs are split into **Index** (introduction plus the event-driven architecture), **Tutorial**, and **Event reference**.
- The tutorial covers packaging, hook registration, writing `handle()` with a `match` statement, `prompt()`, and testing.
- The index page states that only one backend can be active at a time, and recommends subclassing a built-in backend for small changes.

**End user sees:** a healthier ecosystem of backends.
**Issues:** #17075

---

#### RB-5 · I own the presentation, including terminal detection · MVP
> **As a** reporter backend author,
> **I want** events to carry only semantic data, and terminal detection to be my renderer's job,
> **so that** I decide how things look (rich, plain, structured, HTML) without guessing at hints meant for another backend.

**Acceptance criteria**
- Events contain no formatting hints (e.g. no preformatted description strings, widths or colors). For example, `FetchTaskStartEvent` carries `name`, `version` and `size`, and the renderer formats them.
- TTY/dumb-terminal detection and quiet/verbose handling are done in renderers, not in business logic.
- Events are immutable, so my renderer cannot accidentally change state shared with other code.

**End user sees:** each backend shows a consistent style from start to finish.
**Issues:** #16408, #16409

---

#### RB-6 · Stateful renderers get lifecycle events · MVP
> **As the** author of a stateful backend (e.g. `conda-rich` with `rich.progress.Progress`),
> **I want** section start/end events and stable task IDs,
> **so that** my renderer can own its layout objects without them passing through conda.

**Acceptance criteria**
- `FetchSectionStartEvent` lets the renderer create shared layout state, and `FetchSectionEndEvent(success)` lets it tear that state down.
- `task_id` is unique within a fetch section, so the renderer can map it to its own task handles.
- The old pattern of passing a `Progress` object out of the renderer and back in through `context_manager=` kwargs is no longer needed.
- The third-party `conda-rich` plugin is migrated to `handle()`, and its tests call `handle()` directly. This validates the design.

**End user sees:** smooth Rich progress bars in `conda-rich` (EU-7).
**Issues:** epic goals (conda-rich), #16409

---

#### RB-7 · Existing backends keep working while I migrate · MVP
> **As the** author of an existing third-party backend,
> **I want** my legacy implementation to keep working through the deprecation window, with warnings that tell me what to change,
> **so that** I can migrate on my own schedule.

**Acceptance criteria**
- A backend that only implements the legacy methods (`spinner`, `progress_bar`, `render`, …) keeps rendering until 27.9.
- Each deprecation warning says to implement `handle()` instead and names the removal release (27.9).
- A migration guide maps each legacy method to the event that `handle()` should match (see §5).

**End user sees:** plugins don't break on upgrade.
**Issues:** #16409

---

#### RB-8 · New conda versions don't break my backend · MVP
> **As a** reporter backend author,
> **I want** events added in future conda releases to be ignored by my backend until I handle them,
> **so that** I don't need to release a new version every time conda adds an event.

**Acceptance criteria**
- A renderer whose `match` ends with a catch-all (or that calls `super().handle(event)`) ignores unknown events. The docs make this pattern the norm.
- Event classes only gain new fields that have defaults. Removing or renaming a field follows CEP 9.
- The changelog lists new events in each release.

**End user sees:** upgrading conda doesn't require upgrading every plugin at the same time.
**Issues:** #16408 (extensibility NFR)

---

#### RB-9 · Test my backend with synthetic events · MVP
> **As a** reporter backend author,
> **I want** to call my renderer's `handle()` directly with events in unit tests,
> **so that** I can verify output without running a real solve or download.

**Acceptance criteria**
- Events can be constructed in tests without a conda context, solver or network.
- The docs show a pytest example that sends a full fetch lifecycle to `renderer.handle()` and asserts on `capsys` output.
- Optionally, conda provides a public helper or fixture that replays the standard event sequence of `conda create`.

**End user sees:** better-tested backends.
**Issues:** #17075

---

### 3.4 Plugin developers using the reporter backend APIs (API)

#### API-1 · My plugin's output matches the user's chosen backend · MVP
> **As a** plugin developer (e.g. a subcommand or env spec plugin),
> **I want** to emit spinners, progress and data through the public Reporter API,
> **so that** my output automatically matches whatever backend the user selected (`classic`, `json`, `rich`, …).

**Acceptance criteria**
- `conda.reporters` exposes a stable public API: `spinner()`, `render_data()`, `prompt()`, `confirm_yn()`, and `get_reporter().send(event)` for everything else.
- Events are imported from `conda.plugins.reporter_backends.events`.
- With `--json`, my plugin's events are rendered as JSON with no extra work from me.

**End user sees:** plugins that look like part of conda and respect `--json` and accessibility settings.
**Issues:** #16408, #17075

---

#### API-2 · Solver and installer plugins get the progress UI for free · MVP
> **As the** developer of a plugin that does part of conda's work (e.g. a solver plugin such as `conda-libmamba-solver` or `conda-rattler-solver`, or `conda-pypi`),
> **I want** to translate my library's progress callbacks into conda events,
> **so that** users get conda's standard progress UI without me reimplementing any rendering.

**Acceptance criteria**
- Long-running phases such as solving use `spinner()`, and later the transaction events from CD-4.
- Plugins that download packages themselves (e.g. `conda-pypi` fetching wheels) report them with `FetchSectionStart`, `FetchTaskStart`, `FetchTaskProgress`, `FetchTaskEnd` and `FetchSectionEnd`, sent with `get_reporter().send()`.
- At least one real plugin (e.g. `conda-libmamba-solver`) is migrated and produces valid output with the `classic`, `json` and `rich` backends.
- Migrated plugins contain no TTY checks or backend-specific code.

**End user sees:** the same UI whichever solver or plugin does the work (e.g. `solver: libmamba` or `solver: rattler`), so switching plugins doesn't change how conda looks (EU-7).
**Issues:** epic goals (plugin ecosystem)

---

#### API-3 · Don't make me read output settings myself · MVP
> **As a** plugin developer,
> **I want** the reporter system to apply `quiet`, `json`, `--no-progress`, `accessible_colors` and TTY detection for me,
> **so that** my plugin respects user preferences without duplicating conda's logic.

**Acceptance criteria**
- Emitting an event is always safe. The active renderer decides whether and how to show it.
- The docs tell plugin authors not to check `context.quiet`, `context.json` or `isatty()` before emitting events.

**End user sees:** output settings (EU-4, EU-5) apply consistently to plugins as well as to core commands.
**Issues:** #14915, #16179, #17075

---

#### API-4 · Helpers that always clean up · MVP
> **As a** plugin developer,
> **I want** context-manager helpers for spinners and fetch sections that always send their end events,
> **so that** an exception in my code never leaves a spinner or progress bar running.

**Acceptance criteria**
- `with spinner("Doing work"):` sends `SpinnerEndEvent(success=False)` if the block raises, then re-raises the exception.
- An equivalent helper (or documented pattern) exists for fetch sections and tasks, and guarantees `End` events on error.
- Both are covered by tests that raise inside the block.

**End user sees:** clear "failed" status instead of a frozen spinner when something goes wrong.
**Issues:** #16408, #16409

---

#### API-5 · Typed events for IDE and type checker support · MVP
> **As a** plugin developer,
> **I want** events to be typed dataclasses with a common `Event` base class,
> **so that** my IDE autocompletes fields and `mypy`/`pyright` catch mistakes before runtime.

**Acceptance criteria**
- Every event is a `@dataclass(frozen=True)` subclass of `Event`, with type-annotated fields and a docstring.
- `handle(self, event: Event)` and `send(event: Event)` are annotated with the base class.
- `render_data()` with an unknown `style` fails immediately (`AttributeError`) instead of producing silent output.
- conda ships `py.typed` coverage for the events and reporters modules.

**End user sees:** fewer plugin bugs.
**Issues:** #16408

---

#### API-6 · Prompts go through the backend · MVP
> **As a** plugin developer who needs a yes/no confirmation,
> **I want** to call `confirm_yn()` (or `prompt()` for other choices),
> **so that** the prompt follows `--yes`, `--dry-run`, JSON mode and accessible prompt styles.

**Acceptance criteria**
- `confirm_yn()` raises `DryRunExit` in dry-run mode, returns immediately with `--yes`, and raises `CondaSystemExit` when the answer is "no".
- `prompt()` calls the active renderer's `prompt()` directly. It is a synchronous request/response, not an event.
- Non-interactive renderers (e.g. JSON) may return `None` from `prompt()`, and this behaviour is documented (see Q7).

**End user sees:** consistent, accessible confirmation prompts across core and plugins.
**Issues:** #16408, #15944

---

#### API-7 · A clear migration path from the old API · MVP
> **As a** plugin developer who calls `get_spinner()`, `get_progress_bar()` or `render()` today,
> **I want** a migration table and deprecation warnings that point to the replacement,
> **so that** I can update my code in one pass before 27.9.

**Acceptance criteria**
- The migration guide lists every legacy call next to its replacement (see §5).
- Every deprecation warning includes a short "use X instead" message and the removal release.

**End user sees:** nothing. Plugins update without visible changes.
**Issues:** #16409, #17075

---

## 4. Traceability matrix

| Story | #16408 dispatch | #16409 console | #16410 JSON | #16411 core | #16412 spike | #17075 docs | #15944 accessible | #16179 colors | #14915 progress | Epic goal |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| EU-1 | | ● | ● | ● | | | | | | |
| EU-2 | | | | | | ● | | | | |
| EU-3 | | | | | | | ● | | | |
| EU-4 | | | | | | | | ● | | |
| EU-5 | | | | | | | | | ● | |
| EU-6 | | | ● | | ● | | | | | |
| EU-7 | | | | | | | | | | ● |
| CD-1 | ● | | | ● | | | | | | |
| CD-2 | ● | | | | | | | | | |
| CD-3 | ● | ● | | | | | | | | |
| CD-4 | | | | | ● | | | | | |
| CD-5 | | ● | | | | | | | | |
| CD-6 | ● | ● | | | | | | | | |
| CD-7 | ● | | | | | | | | | |
| RB-1 | | ● | | | | ● | | | | |
| RB-2 | | | | | | ● | | | | |
| RB-3 | | | | | | ● | | | | |
| RB-4 | | | | | | ● | | | | |
| RB-5 | ● | ● | | | | | | | | |
| RB-6 | | ● | | | | | | | | ● |
| RB-7 | | ● | | | | | | | | |
| RB-8 | ● | | | | | | | | | |
| RB-9 | | | | | | ● | | | | |
| API-1 | ● | | | | | ● | | | | |
| API-2 | | | | | | | | | | ● |
| API-3 | | | | | | ● | | ● | ● | |
| API-4 | ● | ● | | | | | | | | |
| API-5 | ● | | | | | | | | | |
| API-6 | ● | | | | | | ● | | | |
| API-7 | | ● | | | | ● | | | | |

---

## 5. Migration reference (legacy → event API)

All deprecated symbols are deprecated in **27.3** and removed in **27.9**.

| Legacy API | Replacement | Status |
|---|---|---|
| `conda.reporters.get_spinner(msg)` | `conda.reporters.spinner(msg)` (sends `SpinnerStartEvent` / `SpinnerEndEvent`) | Deprecated |
| `conda.reporters.render(data, style=...)` | `conda.reporters.render_data(data, style)` (`RenderDataEvent` / `DetailViewEvent` / `EnvsListEvent`) | Deprecated |
| `conda.reporters.get_progress_bar(desc)` | `get_reporter().send(FetchTaskStartEvent / FetchTaskProgressEvent / FetchTaskEndEvent)` | Deprecated |
| `conda.reporters.get_progress_bar_context_manager()` | `get_reporter().send(FetchSectionStartEvent / FetchSectionEndEvent)` | Deprecated |
| `conda.reporters.confirm_yn()` | Unchanged | Kept |
| *(new)* | `conda.reporters.prompt()` calls `renderer.prompt()` | New |
| `ReporterRendererBase.render()` | `handle()` matching `RenderDataEvent` | Deprecated |
| `ReporterRendererBase.detail_view()` | `handle()` matching `DetailViewEvent` | Deprecated |
| `ReporterRendererBase.envs_list()` | `handle()` matching `EnvsListEvent` | Deprecated |
| `ReporterRendererBase.spinner()` | `handle()` matching `SpinnerStartEvent` / `SpinnerEndEvent` | Deprecated |
| `ReporterRendererBase.progress_bar()` | `handle()` matching `FetchTaskStartEvent` / `FetchTaskProgressEvent` / `FetchTaskEndEvent` | Deprecated |
| `ReporterRendererBase.progress_bar_context_manager()` | `handle()` matching `FetchSectionStartEvent` / `FetchSectionEndEvent` | Deprecated |

### Example: before and after (business logic)

```python
# Before: business logic builds widgets
with get_spinner("Solving environment"):
    solve()

with get_progress_bar_context_manager() as pbar_context:
    for prec in precs:
        bar = get_progress_bar(_progress_bar_description(prec), context_manager=pbar_context)
        bar.update_to(fraction)
        bar.finish()

# After: business logic uses helpers and sends semantic events
with spinner("Solving environment"):
    solve()

reporter = get_reporter()
reporter.send(FetchSectionStartEvent())
for prec in precs:
    reporter.send(FetchTaskStartEvent(task_id=id(prec), name=prec.name, version=prec.version, size=prec.size))
    reporter.send(FetchTaskProgressEvent(task_id=id(prec), fraction=fraction))
    reporter.send(FetchTaskEndEvent(task_id=id(prec), success=True))
reporter.send(FetchSectionEndEvent(success=True))
```

### Example: a minimal backend

```python
from conda.plugins import hookimpl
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
                pass  # ignore everything else, including events added in later releases

    def prompt(self, message="Proceed", choices=("yes", "no"), default="yes"):
        return input(f"{message} ({'/'.join(choices)}) [{default}]: ") or default


@hookimpl
def conda_reporter_backends():
    yield CondaReporterBackend(name="plain", description="Plain text, no animation", renderer=PlainRenderer)
```

---

## 6. Out of scope (from the epic)

- Changes to conda's logging system.
- Exception handling and stderr rendering.
- Commands other than install/create/update/remove (`conda list`, `conda config`, `conda search`, …).
- Removing legacy symbols before the CEP 9 window closes (27.9).
- Changes to the `conda_reporter_backends` hookspec or plugin registration.
- Migrating every plugin in the ecosystem (this epic migrates at least one real plugin; see API-2).

**Future iterations:** transactions and installation summaries (partly pulled in by CD-4), other commands, a pub/sub notices system built on the same event model, and migrating the remaining first-party plugins (e.g. `conda-libmamba-solver`, `conda-rattler-solver`, `conda-pypi`) to the event API.

---

## 7. Open questions

| # | Question | Affects |
|---|---|---|
| Q1 | Should accessibility features be part of every backend by default rather than a separate `accessible` backend? (Raised by @jezdez on #15944.) | EU-3, RB-1 |
| Q2 | How visible should deprecation warnings from legacy third-party backends be to end users? | EU-1, RB-7 |
| Q3 | Should plugins (not just core) be able to define and send **their own** `Event` subclasses? `send()` would already deliver them to every renderer's `handle()`, so is this supported or only tolerated? | API-1, RB-8 |
| Q4 | How do `accessible_colors`, `NO_COLOR` and `CLICOLOR` interact, and where do backends read these settings? | EU-4, API-3 |
| Q5 | The [C4 model](reporter-system.dsl) has no lock in `CondaReporter`. Should thread safety for concurrent fetch events stay the renderer's job, or should `send()` serialize `FetchTask*` events for every renderer? | CD-6, RB-3 |
| Q6 | Is `task_id: int` from `id(obj)` stable enough, or should it be an opaque string/UUID that is easier for out-of-process backends to use? | RB-6, API-2 |
| Q7 | What should `confirm_yn()` do when a non-interactive renderer's `prompt()` returns `None` (e.g. JSON without `--yes`)? | API-6 |
| Q8 | Do we want to validate assumptions with users who rely on assistive technology before finalizing the accessible backend? (Suggested on #15944.) | EU-3, EU-4 |
