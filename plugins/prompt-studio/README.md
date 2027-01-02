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
  tokens and spend per local day for the last 30 days, latest completion, unpriced note; with no
  prompt in the project it draws the empty view with "New Prompt" and "Import Project".
- `export-prompt` (`...-export-prompt`): "How to display variables?" (Value/Name) and
  txt/csv/xlsx/json; opened from Preview and the workspace completions actions.
- `export-completions` (`...-export-completions`): "Apply search and filters" (disabled with "No
  search or filters active..."), include info/ratings/model settings/prompts, csv/xlsx/json and
  the single-completion export from a completion card or its dialog.
- Project panel: "Export project" asks whether completions go in before downloading; "Import
  Project" imports a project file, shows its counts, lists kept variables with their stored
  values and names imported code evaluators stored turned off. The evaluator list asks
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
- `POST /prompt-studio/projects/:projectId/import` - validates the whole file before writing
  (`422` invalid, `413` over 20 MB, `400` non-object, `404` unknown project) and writes every
  record under new ids; kept project variables listed; external evaluators stored off; imported
  completions create no cost row.

Transport: `PromptStudioClient` and `PROMPT_STUDIO_TRANSPORT` in `src/ui/transport/`; formatting
helpers in `src/ui/helpers/format.ts`. The screen texts live in `src/ui/i18n/{en,pt}.json`.

## Code evaluator sandbox

A `code` evaluator runs in `CodeEvaluatorRunner` (`backend/services/CodeEvaluatorRunner.ts`):
a child `node` process (`--no-node-snapshot`, `--permission --allow-addons` and an empty
environment) holds one `isolated-vm` isolate per run, bounded to the 64 MB and 2 s wall time of
door 1; only JSON strings cross into the isolate. `isolated-vm@6.2.0` and `node-gyp-build@4.8.4`
are pinned npm tarballs in `backend/install/plans.ts` and are installed into `externals` by the
host installer when the plugin is turned on (never while it is off). While the install is not
ready or after it failed, the evaluator answers `error` with the reason and never falls back to
`node:vm` or the server process.

## Backend configuration

`PROMPT_STUDIO__RUNS_AT_ONCE` sets how many completion calls one server runs at once (whole
number of at least 1, default `4`); the rest stay `queued` until a slot frees.
`PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default `4`) bounds concurrent sandbox child processes.
Prices come from `CostService` only; an answer without usage is stored as unknown cost.

