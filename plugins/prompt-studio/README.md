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
  edit, which reloads the stored row before opening the form; hosts the evaluator form and
  reports changes with `changedEvent`.
- `evaluator-form` (`ngx-decaf-harness-evaluator-form`): add/edit form of an evaluator; asks
  name, type and description, offers the twelve kinds (Length, Regex, Boolean, Text, Number, JSON,
  Format, LLM, Time, External, Schema, Cost) and only the chosen type's fields (each length bound
  keeps its own unit; the judge chooses configured provider/model through the chat model picker);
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

Transport: `PromptStudioClient` and `PROMPT_STUDIO_TRANSPORT` in `src/ui/transport/`; formatting
helpers in `src/ui/helpers/format.ts`. The screen texts live in `src/ui/i18n/{en,pt}.json`.

## Backend configuration

`PROMPT_STUDIO__RUNS_AT_ONCE` sets how many completion calls one server runs at once (whole
number of at least 1, default `4`); the rest stay `queued` until a slot frees. Prices come from
`CostService` only; an answer without usage is stored as unknown cost.

