workspace "conda Reporter System" "Models the conda reporter system across C4 levels: System Context, Container, Component and a Dynamic (runtime) view." {

    model {

        # --- Actors / External elements ---

        user = person "conda User" "A developer or script that runs conda commands (install, update, search, info, ...)."

        # --- Software Systems ---

        condaSystem = softwareSystem "conda Process" "The conda package manager process. Resolves, downloads, and installs packages, and reports progress and results through the reporter system." {

            # --- Containers ---

            businessLogic = container "Business Logic" "Performs core conda operations: solving, downloading/extracting, linking, and driving the CLI. Emits events; never talks to a renderer directly." "Python (conda.cli, conda.core, conda.notices, ...)"

            reporterApi = container "Reporter API" "conda.reporters. The only entry point business logic uses for output. Wraps the active renderer in a CondaReporter and hands every event to renderer.handle(event). Also hosts the deprecated legacy helpers." "Python (conda.reporters)" {

                getReporter = component "get_reporter() / reset_reporter()" "Lazily builds and caches the module-level CondaReporter from context.console's backend. reset_reporter() discards it so it is rebuilt on next use (e.g. after the backend changes)."
                reporterClass = component "CondaReporter" "Holds the active renderer instance. send(event) forwards the event to renderer.handle(event). No routing table and no locking: dispatch on event type is the renderer's job."
                eventHelpers = component "Event helpers: spinner() / render_data()" "spinner(): context manager that sends SpinnerStartEvent on entry and SpinnerEndEvent (success flag) on exit. render_data(data, style): maps style (None, 'detail_view', 'envs_list') to RenderDataEvent, DetailViewEvent or EnvsListEvent; unknown styles raise AttributeError."
                promptHelpers = component "prompt() / confirm_yn()" "Synchronous request/response, so it is not an event. prompt() calls renderer.prompt() directly. confirm_yn() adds dry-run (DryRunExit), --yes and 'no' (CondaSystemExit) handling."
                legacyShims = component "Deprecated legacy API" "render(), get_progress_bar(), get_progress_bar_context_manager(), get_spinner(). Deprecated in 27.3, removal in 27.9. Resolve the old renderer methods via _get_render_func and suppress the duplicate renderer-level warnings." "Deprecated"
            }

            rendererBase = container "ReporterRendererBase" "Abstract base class and plugin contract. Plugins override one non-abstract method, handle(event), and one abstract method, prompt(). The legacy render/detail_view/envs_list/progress_bar/spinner methods are deprecated." "Python (conda.plugins.types)" {

                handleMethod = component "handle(event)" "Single entry point for all output events. Default implementation ignores every event so existing renderers keep working. Subclasses dispatch on event type (typically a match statement)."
                promptMethod = component "prompt()" "Abstract. Asks the user to choose from a set of choices and returns the answer. May return None in non-interactive renderers."
                legacyMethods = component "Deprecated legacy methods" "render(), detail_view(), envs_list(), progress_bar(), progress_bar_context_manager(), spinner(). Deprecated in 27.3, removal in 27.9. Superseded by handle()." "Deprecated"
            }

            eventRegistry = container "Event Registry" "conda.plugins.reporter_backends.events. Frozen dataclasses (immutable, safe to pass between threads), all deriving from Event. Defines every event the system understands." "Python (conda.plugins.reporter_backends.events)" {

                baseEvent = component "Event" "Frozen dataclass base class for all reporter events."
                outputEvents = component "Output Events" "RenderDataEvent(data, style) · DetailViewEvent(data) · EnvsListEvent(prefixes, show_size)"
                spinnerEvents = component "Spinner Events" "SpinnerStartEvent(message, fail_message) · SpinnerEndEvent(message, success)"
                fetchEvents = component "Fetch Events" "FetchSectionStartEvent · FetchTaskStartEvent(task_id, name, version, size) · FetchTaskProgressEvent(task_id, fraction) · FetchTaskEndEvent(task_id, success) · FetchSectionEndEvent(success)"
            }

            consoleRenderer = container "ConsoleReporterRenderer" "Default TTY renderer ('classic' backend). handle() matches on event type; renders with tqdm bars and animated spinners, and degrades to quiet/no-animation output when appropriate." "Python (conda.plugins.reporter_backends.console)"

            jsonRenderer = container "JSONReporterRenderer" "Machine-readable output ('json' backend, selected by --json). handle() matches on event type; spinner events are ignored, prompts are no-ops." "Python (conda.plugins.reporter_backends.json)"

            richRenderer = container "RichReporterRenderer" "Rich terminal UI ('rich' backend, opt-in via .condarc 'console: rich'). Third-party plugin, not part of this repository." "Python (conda_rich.hooks)" "External Plugin"

            pluggyHookspec = container "pluggy Hookspec" "conda_reporter_backends hook. Backends register a CondaReporterBackend (name + renderer class) here; the plugin manager resolves one by name." "Python (conda.plugins.hookspec)"

            stdout = container "stdout / stderr" "Terminal output streams that renderers write to." "OS I/O" "Infrastructure"
        }

        dotCondarc = softwareSystem ".condarc / CLI flags" "User configuration. 'console: rich' selects the Rich backend; '--json' selects JSON; otherwise 'classic' is used." "External"

        # --- Relationships ---

        # Context level
        user -> condaSystem "Runs conda commands"
        dotCondarc -> condaSystem "Configures active reporter backend"

        # Container level
        businessLogic -> reporterApi "Sends events, requests prompts" "Python function call"
        businessLogic -> eventRegistry "Constructs typed events" "dataclass instantiation"
        reporterApi -> eventRegistry "Constructs and sends events"
        reporterApi -> consoleRenderer "handle(event) / prompt()" "Python method call (when backend = classic)"
        reporterApi -> jsonRenderer "handle(event) / prompt()" "Python method call (when backend = json)"
        reporterApi -> richRenderer "handle(event) / prompt()" "Python method call (when backend = rich)"
        reporterApi -> pluggyHookspec "Looks up the configured backend by name"
        consoleRenderer -> rendererBase "Subclasses"
        jsonRenderer -> rendererBase "Subclasses"
        richRenderer -> rendererBase "Subclasses"
        consoleRenderer -> eventRegistry "Matches on event types"
        jsonRenderer -> eventRegistry "Matches on event types"
        consoleRenderer -> stdout "Writes tqdm bars, spinner text, tables"
        jsonRenderer -> stdout "Writes JSON"
        richRenderer -> stdout "Writes Rich panels"
        consoleRenderer -> pluggyHookspec "Registers via conda_reporter_backends"
        jsonRenderer -> pluggyHookspec "Registers via conda_reporter_backends"
        richRenderer -> pluggyHookspec "Registers via conda_reporter_backends"
        dotCondarc -> reporterApi "Selects backend (read from context.console)"

        # Component level: Reporter API
        businessLogic -> eventHelpers "Calls spinner() / render_data()"
        businessLogic -> reporterClass "Calls get_reporter().send(event) for fetch events"
        businessLogic -> promptHelpers "Calls confirm_yn()"
        businessLogic -> legacyShims "Still-supported callers (emit deprecation warnings)"
        eventHelpers -> getReporter "Gets the reporter"
        eventHelpers -> outputEvents "Builds RenderData / DetailView / EnvsList events"
        eventHelpers -> spinnerEvents "Builds spinner start/end events"
        getReporter -> reporterClass "Creates and caches"
        getReporter -> pluggyHookspec "Resolves backend for context.console"
        reporterClass -> handleMethod "send(event) calls renderer.handle(event)"
        promptHelpers -> promptMethod "Calls renderer.prompt()"
        legacyShims -> legacyMethods "Delegates to old renderer methods"

        # Component level: renderers and events
        consoleRenderer -> handleMethod "Overrides"
        jsonRenderer -> handleMethod "Overrides"
        consoleRenderer -> promptMethod "Implements"
        jsonRenderer -> promptMethod "Implements"
        outputEvents -> baseEvent "Extends"
        spinnerEvents -> baseEvent "Extends"
        fetchEvents -> baseEvent "Extends"
        handleMethod -> baseEvent "Receives"
    }

    views {

        systemContext condaSystem "SystemContext" "C4 Level 1: conda and its external actors." {
            include *
            autoLayout lr
        }

        container condaSystem "Containers" "C4 Level 2: containers inside the conda process." {
            include *
            exclude "element.tag==Infrastructure"
            autoLayout lr
        }

        component reporterApi "Components_ReporterApi" "C4 Level 3: internals of the Reporter API (conda.reporters)." {
            include *
            autoLayout lr
        }

        component rendererBase "Components_RendererBase" "C4 Level 3: the plugin contract. handle() replaces the render_* family." {
            include *
            autoLayout lr
        }

        component eventRegistry "Components_EventRegistry" "C4 Level 3: typed event dataclasses." {
            include *
            autoLayout lr
        }

        dynamic condaSystem "Flow_Spinner" "Runtime flow: business logic wraps an operation in reporters.spinner()." {
            businessLogic -> reporterApi "with spinner('Solving environment')"
            reporterApi -> eventRegistry "Build SpinnerStartEvent"
            reporterApi -> consoleRenderer "handle(SpinnerStartEvent)"
            consoleRenderer -> stdout "Start animated spinner"
            reporterApi -> consoleRenderer "handle(SpinnerEndEvent(success))"
            consoleRenderer -> stdout "Stop spinner, print done/failed"
            autoLayout lr
        }

        styles {
            element "Person" {
                shape Person
                background #08427B
                color #ffffff
            }
            element "Software System" {
                background #1168BD
                color #ffffff
            }
            element "Container" {
                background #438DD5
                color #ffffff
            }
            element "Component" {
                background #85BBF0
                color #000000
            }
            element "External" {
                background #999999
                color #ffffff
            }
            element "External Plugin" {
                background #999999
                color #ffffff
                border dashed
            }
            element "Deprecated" {
                background #F2C6C6
                color #000000
                border dashed
            }
            element "Infrastructure" {
                shape Cylinder
            }
        }
    }

}
