# Prompt Studio

`@decaf-ts/harness-prompt-studio`: write prompts inside a project, run them against a chosen
model and read the stored answer with its tokens, time and cost. The plugin owns the stored
prompts, versions, completions (with rating, archive and frozen fragments), datasets, items and
evaluators, the `prompt-studio` routes and the `PromptStudio` update source.

## UI (`@decaf-ts/harness-prompt-studio/ui`)

The screen lives in `src/ui`: `PromptStudioPlugin` (`/ui/shell`) declares the id `prompt-studio`,
its `en`/`pt` texts and the selectors of its components. `PromptStudioPage`
(`src/frontend/src/app/pages/prompt-studio`) places the workspace with `@uislot`; the routes
`/studio/prompts` and `/studio/prompts/:promptId` carry `promptStudioGuard` and the side menu entry
`menu.promptStudio`, and `PLUGIN_PATHS` maps `studio/prompts` to `prompt-studio`.

Components under `src/ui/components/` (each folder has its README and contract spec):

- `workspace` (`ngx-decaf-harness-prompt-studio-workspace`): projects, prompts, datasets, editor,
  completions and the `PromptStudio` update source; opens project `default` when none is chosen,
  creates prompts in it, reloads on a `409` keeping typed text.
- `side-menu` (`...-side-menu`): project select, search, lists with counts, rename, duplicate and
  delete with confirmation (only the confirmed delete sends `DELETE`).
- `row` (`...-row`): side-menu row drawn by the library list.
- `editor` (`...-editor`): library tabs with the prompt tab and the Details tab.
- `details` (`...-details`): created on, total completions, inference cost per currency and notes.
- `model-bar` (`...-model-bar`): chat model selector with shared favourites (CLI providers left
  out), the input and output price per 1M tokens of the chosen model (or "Price unknown"), the
  hosted cost estimate, parameter chips with ranges and defaults, stored-not-sent marking and JSON
  mode notice.
- `cost-estimate` (`...-cost-estimate`): range and breakdown of the estimated cost per completion
  from `estimateContent` (4 characters per token) and the model price; nothing without a known
  price.
- `completion-card` (`...-completion-card`): output (Text raw, Markdown through the markdown
  reader, JSON as a code block), model, sent parameters, duration, tokens/s, tokens in/out, cost
  and relative time; Minimal/Details/Details + Fragments modes, collapse, copy, Completion prompt,
  rating edge, archive/restore and delete; one status icon per evaluation result with a tooltip
  showing type, name, rule, PASSED/FAILED/ERROR and reason.
- `evaluator-list` (`ngx-decaf-harness-evaluator-list`): evaluators of the prompt on the
  Evaluators tab; empty state with explanation and Add New, one row per evaluator with kind icon,
  name, "Version (vN)", translated one-line rule, description, on/off switch (`PATCH enabled`) and
  edit, which reloads the stored row before opening the form; turning an external evaluator on
  asks confirmation with its URL, turning a code evaluator on asks confirmation showing its code
  (confirming sends `confirmCode: true` and the confirmed row's `baseUpdatedAt`; a stale `409`
  reloads the row and shows the other tab's code before turning on); hosts the evaluator form
  and reports changes with `changedEvent`.
- `evaluator-form` (`ngx-decaf-harness-evaluator-form`): add/edit form of an evaluator; asks
  name, type and description, offers the thirteen kinds (Length, Regex, Boolean, Text, Number,
  JSON, Format, LLM, Time, External, Schema, Cost, Code) and only the chosen type's fields (each
  length bound keeps its own unit; the judge chooses configured provider/model through the chat
  model picker; Code shows `ngx-decaf-harness-text-editor` with the starting example of
  `function evaluate({ output, variables, sent })`);
  shows the config version and EXECUTED / NOT EXECUTED on edit; sends `baseVersion` and
  `baseUpdatedAt` so a stale tab gets `409` and reloads the head keeping typed text; asks before
  discarding unsaved input (only the explicit Discard button discards; closing the question any
  other way keeps editing and cancels a pending navigation), re-binds the fields after a
  cancelled navigation and guards route changes and reload with the form open.
- `rating` (`...-rating`): four-level rating control (Great, Good, Neutral, Bad) with the grade
  colour dot, icon, visible name, label and tooltip; pressing a grade sends `PATCH`, pressing the
  set grade sends `{ rating: null }`; `rating/theme.ts` owns the grade colour and card-edge tokens.
- `fragments` (`...-fragments`): frozen fragments trail of a completion (`(vN)` only above 1) with
  a popover showing the message role and resolved text, variable values marked.
- `prompt-dialog` (`...-prompt-dialog`): hash, frozen system and user text, output, character and
  word counts, input/output tokens and a copy control on each text.
- `version-history` (`...-version-history`): every version of a variant newest first, the head
  marked current, a copy control and the library `ngx-decaf-harness-git-artifact-diff` against the
  previous version; opened from History in the variant menu.
- Completion list controls in `workspace`: search, grade filter, block highlight, archive view,
  clear filters, list mode/format kept in `localStorage`, total display, delete confirmations, and
  the rating bar under every variant and item chip (`variant-bar`, `block`).
- `dashboard` (`...-dashboard`): shown by the workspace when no prompt is selected: totals per
  currency, completions by model and by provider as two bar charts with legends, input/output
  tokens and spend per local day for the last 30 days, latest completion, unpriced note and the
  import result with its notices (kept visible after the import adds prompts); with no prompt in
  the project it draws the empty view with "New Prompt", "Import Project" and "Import Forge
  Project".
- `export-prompt` (`...-export-prompt`): "How to display variables?" (Value/Name) and
  txt/csv/xlsx/json; opened from Preview and the workspace completions actions.
- `export-completions` (`...-export-completions`): "Apply search and filters" (disabled with "No
  search or filters active..."), include info/ratings/model settings/prompts, csv/xlsx/json and
  the single-completion export from a completion card or its dialog.
- Project panel: "Export project" asks whether completions go in before downloading; "Import
  Project" imports a project file and "Import Forge Project" a Promptmetheus Forge export
  (converted on the server to the same project file), shows their counts, lists kept variables
  with their stored values, the import notices of what Prompt Studio cannot hold and names
  imported code evaluators stored turned off. The evaluator list asks
  confirmation, showing its URL or its code, before turning an external or code evaluator on, and
  sends `confirmCode` with the confirmed row's `baseUpdatedAt` so the server refuses stale code
  with `409`; the model bar marks an unconfigured imported model as Unavailable.

## Routes (spec 6)

- `GET /prompt-studio/projects/:projectId/dashboard` - totals, 30 local days, spend series per
  currency, models, providers, latest completion and unpriced count.
- `GET /prompt-studio/prompts/:id/export?format=txt|csv|xlsx|json&variables=value|name` - prompt
  file; XLSX needs the optional `fflate` (`501` when absent).
- `GET /prompt-studio/prompts/:id/completions/export` - completions CSV/XLSX/JSON with `apply`,
  include flags and `completionId`; at most 10000 selected (`413` asks to filter).
- `GET /prompt-studio/projects/:projectId/export?completions=1` - project file (door 1), at most
  20 MB; completions only when asked; never cost rows, keys, tokens or provider addresses.
- `POST /prompt-studio/projects/:projectId/import` - accepts a Prompt Studio project file or a
  Forge export (converted through `backend/services/forgeFile.ts`: HTML content to plain text
  through a single-pass linear scanner capped per content string, variables to `{{name}}`, item
  ids unique across datasets, blocks, datasets, variables and model options mapped, every
  dropped datum returned in `notices`); validates the whole file before writing (`422` invalid,
  `413` over 20 MB, `400` non-object, `404` unknown project) and writes every record under new
  ids; kept project variables listed; external evaluators stored off; imported completions
  create no cost row.

Transport: `PromptStudioClient` and `PROMPT_STUDIO_TRANSPORT` in `src/ui/transport/`; formatting
helpers in `src/ui/helpers/format.ts`. The screen texts live in `src/ui/i18n/{en,pt}.json`.

## Code evaluator sandbox

A `code` evaluator runs in `CodeEvaluatorRunner` (`backend/services/CodeEvaluatorRunner.ts`),
door 1 of spec `prompt-studio-code-evaluator`: the body of `function evaluate({ output,
variables, sent })` runs inside one `isolated-vm` V8 isolate of a separate child process
(`backend/services/CodeEvaluatorChild.ts`). The isolate is the security boundary for user code:
only JSON strings cross into it (`ExternalCopy`), it has no host objects, `process`, `require`,
dynamic `import`, `fetch`, module loader or file system, its heap limit is 60 MB (user
allocations stop at 64 MB, typed arrays included), the script has a 2 s timeout, the parent kills
the child after 2 s wall time, and the evaluate parameters stay mutable bindings (`output = ...`,
`var output = ...`). No `node:vm` is used anywhere.

`isolated-vm@6.2.0` and its only dependency `node-gyp-build@4.8.4` are pinned npm tarballs
checked by SHA-512 in `backend/install/plans.ts` (`prompt-studio.code-sandbox`, folder
`prompt-studio/code-sandbox` inside `externals`). They are installed by the host installer
(`ctx.installer`) when the Prompt Studio plugin is turned on and never while it is off. Only
the platforms the tarball ships a prebuilt binary for (`linux-x64`, `linux-arm64`,
`darwin-arm64`, `win32-x64`) start an install; any other platform (`darwin-x64`, `win32-arm64`,
...) answers `error` with the platform reason and never downloads or builds. A failed install is
not retried by a run (no download storm); `activate()`, when the plugin is turned on again,
retries it once. While the install is not ready or after it failed, `run` answers `error` with
the reason and never falls back to `node:vm` or the server process.

### What runs where, and what each path protects

- **Linux with Bubblewrap available (the normal path).** The child runs inside Bubblewrap
  (`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM`, else `SANDBOX_BWRAP__PROGRAM`, else `bwrap`) with
  read-only mounts of Node, its libraries (`/lib`, `/lib64`, `/usr/lib`), the real sandbox
  package folder, `--remount-ro /`, `--clearenv`, `--chdir /`,
  `--die-with-parent`, `--new-session`; no `/proc` or `/dev` is mounted. Bubblewrap creates
  user, PID, IPC, UTS and cgroup namespaces and, first, a network namespace (`--unshare-net`).
  Inside, `prlimit --data=120 MB --nofile=64` bounds the whole Node process. Node itself runs
  with `--no-warnings --no-node-snapshot --jitless --permission --allow-addons
  --allow-fs-read=<real sandbox folder>` (plus `/etc/alpine-release` for `node-gyp-build`'s
  Alpine probe). Because `--allow-fs-read` uses the resolved real path, a symlinked sandbox
  folder still runs.
- **Network cut fails on a host.** Bubblewrap's network namespace set-up needs
  `capability net_admin,` in the `decaf-harness-bwrap` AppArmor program profile of the packaged
  deb (the stacked `decaf-harness-bwrap-child` profile keeps `deny capability`, so commands inside
  keep no network-admin power). Without that grant the packaged app fails the set-up with
  `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`. The runner then retries
  Bubblewrap **without** the network namespace (`--unshare-net` dropped): filesystem and process
  confinement, `prlimit` and the isolate still hold, the network is **not** isolated at the OS
  level, and `GET /prompt-studio/code-sandbox` reports `networkIsolated: false`; the evaluator
  form and evaluator list show the English/Portuguese notice
  `harness.promptStudio.evaluators.codeNetworkNotice` ("Network is not isolated..." / "A rede não
  está isolada..."). `activate()` clears the failed-cut mark so the network namespace is tried
  again after the plugin is re-activated, and `isolation()` reports only what a run proved:
  before the first run it answers `{ bwrap: false, networkIsolated: false }`. The AppArmor rule
  change is a deduction from that deb error and has not been tested against an installed deb.
- **Bubblewrap unavailable or cannot start (other platforms, or a failed start).** The child runs
  as isolated-vm alone: directly with the same Node flags (empty environment, `--permission`,
  `--allow-addons`, real sandbox folder allowed), through `prlimit` on Linux when present. The
  isolate and the parent watchdog still confine user code; there is no Bubblewrap filesystem/PID
  namespace and no network namespace, and `GET /prompt-studio/code-sandbox` reports
  `{ bwrap: false, networkIsolated: false }`.
- **Memory cap in every path.** The isolate `memoryLimit` (60 MB) bounds the JavaScript heap and
  typed-array allocations (user allocations stop at 64 MB); `--jitless` removes WebAssembly. It
  does not count resizable `ArrayBuffer` (`maxByteLength` + `resize`), growable
  `SharedArrayBuffer` (`grow`) or transferred backing stores, so the 64 MB budget is on memory
  actually used (resident), enforced by the host: reserved untouched pages cost no RAM and are
  not counted. After the check the child prints its answer and waits for standard input to end;
  on Linux the parent reads the child's high-water resident memory (`VmHWM` in
  `/proc/<pid>/status`) before letting it exit and fails the run when that peak exceeds its
  pre-run `VmRSS` baseline by more than 64 MB, independent of watchdog sampling; where the host
  cannot read `VmHWM` the child's own `process.resourceUsage().maxRSS` readings before and after
  the check (getrusage without `/proc`) are compared the same way. `prlimit --data=120 MB
  --nofile=64` remains on Linux. The parent also runs a resident-memory watchdog: the child
  prints a readiness line after preparing the isolate and waits for the parent's go line; the
  parent reads the child's RSS as the baseline and kills it past 64 MB while the check runs
  (`/proc/<pid>/status` on Linux, `ps` on macOS/BSD, `powershell` on Windows). When that parent
  probe fails, the run answers `error` (`could not measure its memory`) and never starts or
  continues the check without the bound. There is no in-isolate constructor guard: a filled
  allocation past 64 MB through resize, grow, transfer/`transferToFixedLength`,
  `prototype.constructor` or accessor/Proxy options answers `error` on both the
  Bubblewrap+`prlimit` and the watchdog-only paths. 40 MB typed arrays pass; 64 MB typed arrays,
  64/80 MB `ArrayBuffer`s, resizable and growable fills and WebAssembly attempts answer `error`.

The probe route `GET /prompt-studio/code-sandbox` returns `{ bwrap, networkIsolated }` for the
screen; it reports only what a run proved, so before the first run it answers
`{ bwrap: false, networkIsolated: false }`, and the evaluator list re-reads it whenever its
evaluators change so the notice follows a later code run.

### Tests and what is not verified

Tests use the real `isolated-vm` installed by the real installer into a temporary harness home;
without network the install ends `failed` and the code evaluator tests fail with that install
error (nothing is skipped or faked). `plugins/prompt-studio/tests/unit/code-evaluator.test.ts`
covers both sandbox paths, the network-cut fallback and its retry after `activate()`, the
unproven isolation before the first run, the watchdog-only path, probe failure, the symlinked
folder, the memory allocation kinds (the report's resizable/growable bypass shapes filled at
100 MB and 65 MB failing by the host check with the watchdog blind, on both paths), parameter
reassignment, the `import('x').catch(...)`
escape (which fails under `node:vm`), install retry rules and the platform guard; the
integration suites cover the runner route and completion flow. Not verified: the packed desktop
`deb` build and run (not run this round and no earlier packed result exists), the AppArmor
`capability net_admin,` grant in the real package, Node 24.24.0 itself, and the macOS/Windows
watchdog probes.

## Backend configuration

`PROMPT_STUDIO__RUNS_AT_ONCE` sets how many completion calls one server runs at once (whole
number of at least 1, default `4`); the rest stay `queued` until a slot frees.
`PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default `4`) bounds concurrent sandbox child processes.
Prices come from `CostService` only; an answer without usage is stored as unknown cost.

