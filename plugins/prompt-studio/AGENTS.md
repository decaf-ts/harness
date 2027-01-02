# AGENTS.md - prompt-studio

`@decaf-ts/harness-prompt-studio`: prompts, versions, datasets, completions and evaluators of
Prompt Studio (v2 plugin, id `prompt-studio`).

## Boundaries

- `src/shared/` holds the decorated models, constants, contracts, parameter rules and errors.
- `src/backend/` holds `PromptStudioService` (`harness-prompt-studio`), `PromptRunService`
  (`harness-prompt-studio-runs`), the `prompt-studio` controller, the `PromptStudio` update
  source and the bundle. A backend never imports `@decaf-ts/harness` at runtime.
- `src/ui/` holds the components, the transport (`transport/client.ts`, `PROMPT_STUDIO_TRANSPORT`),
  the formatting helpers, the texts (`i18n/{en,pt}.json`), the testing fake transport and the plugin
  class (`plugin.ts`, shell entry `shell.ts`, `public-api.ts`).
- The page belongs to the application: `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.ts`
  places `DcfHarnessPromptStudioWorkspaceComponent` with `@uislot`; the guard lives in
  `src/frontend/src/app/guards/prompt-studio.guard.ts` and `PLUGIN_PATHS` maps `studio/prompts` to
  `prompt-studio`.
- Every model applies `expose("never")` from the bundle: no generated CRUD route reaches a row.
- A used version never changes: saving unchanged text reuses the current version; saving changed
  text for an owner whose head version has `usedAt` creates the next version instead of rewriting
  it. Removing a variant or block on `PATCH` deletes only the unused versions of the dropped
  variants (a used version stays); deleting a prompt removes the versions of its variants
  (including dropped ones used by its completions), its completions and its evaluators, keeping
  dataset item versions and cost rows. A blank prompt name answers `400`.
- `GET /prompt-studio/prompts/:id/completions` returns `costs` ({ currency, cost }[]) summed over
  every completion of the prompt, not only the page; an unknown price adds nothing. It also
  returns `unpricedCount`, the finished (`done`) completions of the whole prompt with no known
  price, not only of the page.
- A completion freezes `params` as only the sendable parameters of the chosen model (protocol
  `supportedParameters`, a stored `reasoningEffort` the model offers, and a temperature no higher
  than the protocol takes: 1 on `anthropic-messages`, 2 otherwise; a stored higher temperature
  stays on the prompt as not sent). `PATCH` answers `422` for a newly set parameter the model does
  not take or a value out of range, keeps a previously stored untaken value unchanged, and
  refuses a provider that runs tools of its own (`ownTools`: the CLI providers) on `PATCH` and on
  generate. `answeredModel` is the model the answer stream reports, else the requested one.
- The run queue resets when the plugin registers; stopping the plugin or server aborts running
  calls and marks live `queued`/`running` completions `interrupted`. `PROMPT_STUDIO__RUNS_AT_ONCE`
  sets how many calls one server runs at once (whole number of at least 1, default 4).
  Completions take their cost from `CostService` (`record`, or `quote` with cost collection off or
  when `record` refuses); an answer that reports no usage (all-zero counts) stores no usage and
  `priceKnown: false` with no amount, never a zero cost.
- Completions (spec 4): `src/backend/services/completions.ts` is the owner of the completion
  routes and their helpers (`listCompletions`, `ratingsForPrompt`, `getCompletion`,
  `patchCompletion`, `deleteCompletion`, `deletePromptCompletions`, `variantVersions`), called by
  `PromptStudioService` and the controller. Every completion write (the run queue, start, finish,
  cancel and the person's rating, archive and delete patches) runs in the per-completion queue
  `PromptStudioService.withCompletionQueue`, so a rating or archive pressed on a running completion
  never overwrites the run's final write and the run never drops the person's fields. `GET /prompt-studio/prompts/:id/completions` takes
  `page`, `limit` (1..100), `rating[]` (the four grades), `search` (output contains, ignoring
  case), `ref` (matches a `refs` segment) and `archived` (`true`/`false`); it returns the matching
  `rows`, `total` (matching), `allTotal` (every completion, archived included), `costs` and
  `unpricedCount` (both over every completion of the prompt). `GET /prompt-studio/prompts/:id/ratings`
  counts the stored grades by `fragments[].refId` across every completion of the prompt, archived
  included. `PATCH /prompt-studio/completions/:id` accepts `rating` (grade or `null`) and `archived`
  (boolean); clearing stores `null` in the row and `completionView`/`isArchived` treat `null` as
  absent (decaf update with `undefined` does not clear a stored optional field). `DELETE` of one
  completion answers `204`, of all of a prompt answers `{ deleted }`; both answer `409` while a
  completion is `queued` or `running` and delete nothing then. `GET /prompt-studio/variants/:id/versions`
  lists a variant's versions newest first (`{ id, number, body, usedAt? }`), `404` when unknown.
  Deleting completions never touches version rows (`usedAt` stays) and keeps cost rows.
  `PromptStudioSource.emitPromptStudioChanged(promptId)` publishes a changed update with no piece;
  the open workspace re-reads completions and ratings on it.
- UI (spec 4): `rating` (grade control; `rating/theme.ts` owns grade colours, card-edge tokens and
  icons), `fragments` (frozen trail; popover role, text and marked variable values from the frozen
  fragment `template` at their composed positions, unnamed blocks and variants frozen with the
  editor's default names `Block#<short id>`, `Variant N`, `Item N`), `prompt-dialog` (hash, frozen
  texts, output, counts, tokens, copy controls; texts wrap with no sideways scroll),
  `version-history` (newest first, head current, copy, library artifact diff; loaded on open,
  stale answers dropped). `completion-card` takes `mode` (`minimal | details | details-fragments`)
  and `format` (`text | markdown`), applies the rating edge colour, draws JSON as a code block in
  both formats, collapses its body and emits `ratedEvent`, `archiveEvent`, `restoreEvent`,
  `deleteEvent`; its header, rating and footer wrap at 390 px. `variant-bar`
  receives `ratings` and shows a bar under each variant chip; History opens `version-history`.
  `block` receives `ratings` and `highlightRef`, emits `highlightEvent` with its active ref and
  shows item rating bars. `workspace` owns the filters (search, grades, highlight, archive view,
  clear), the mode/format choice in `localStorage` (`dcf-harness.prompt-studio.completion-mode`,
  `-format`), the matching/all totals, delete confirmations (cancel sends nothing; a `409` keeps
  the rows and shows the error in `prompt-studio-action-error`), archive/restore and rating
  reloads. List answers are kept in request order (late answers dropped) and an emptied last page
  reloads the last page with rows. Empty states: "No completions yet" with no completion at all,
  "Every completion is archived." with a Show archived control when the active list is empty only
  because everything is archived, no-match message plus clear-filters control when filters match
  nothing. Changing a block's active ref clears a highlight on the old ref.
- Dashboard, exports and project file (spec 6): `src/backend/services/dashboard.ts` (`dashboardView`)
  owns the project dashboard sums (`PromptStudioService.ensureProject`; archived completions
  counted, deleted absent; spend only from `priceKnown === true` rows with a currency, never
  summed across currencies; days zero-filled for the last 30 local days).
  `PromptExportService` (`harness-prompt-studio-export`, `services/PromptExportService.ts`) owns
  `GET /prompt-studio/prompts/:id/export`, `GET /prompt-studio/prompts/:id/completions/export`,
  `GET /prompt-studio/projects/:projectId/export` and `POST /prompt-studio/projects/:projectId/import`.
  The plugin gateway does not stream `StreamableFile`, so export routes write the response
  directly (`@Res()` without passthrough, `Content-Disposition: attachment; filename="<name>"`,
  `Content-Length`, `Cache-Control: no-store`). File names use `promptStudioExportFileName`:
  characters outside `A-Za-z0-9._-` become `-` one per character, then the local `YYYY-MM-DD`.
  CSV and XLSX cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'`
  (`shared/spreadsheet.ts`); CSV starts with a UTF-8 BOM and quotes fields holding `;`, XLSX
  drops characters XML 1.0 forbids and cuts cells at 32767 characters with a trailing `…`; XLSX
  is the minimal sheet XML zipped with the optional `fflate` loaded on demand
  (`services/xlsx.ts`, `501` when missing; `archiveWriter` on the service is the test seam).
  Completions export applies filters only with `apply`; at most 10000 selected (`413` asks to
  filter); `completionId` exports one completion of the prompt (`404` otherwise). The project
  file is door 1 (`shared/project-file.ts`: `{ format:"prompt-studio", version:1, variables,
  datasets, prompts }`, completions only with `completions=1`, at most 20 MB, never cost
  rows/API keys/tokens/provider addresses; exported external evaluator URLs lose user info,
  fragment and sensitive query parameters); import is validated whole before any write
  (`422` for wrong format/version or any invalid record, `413` over 20 MB, `400` non-object, `404`
  unknown project), runs in `PromptStudioService.withProjectQueue`, writes every record under
  fresh ids (rolling back every created row and restoring project variables when a write fails)
  and remaps block/variant/item/dataset/version/evaluator ids inside messages, fragments, refs
  and evaluations; kept project variables are returned in `keptVariables`; external evaluators
  are stored `enabled: false`; imported completions create no cost row. Validation rejects days
  outside the JavaScript date range, negative tokens or cost, a priced completion without cost
  and currency, and files nested deeper than 64 levels; a completion still `queued`/`running` is
  imported as `interrupted`; data blocks must name a dataset and items the file defines, and
  `PATCH /prompt-studio/prompts/:id` refuses a data block naming a dataset or item of another
  project with `400`; prompt duplication cuts the base name so `<name> copy` stays within 200
  characters. `src/backend/server/bootstrap.ts` parses import bodies up to 21 MB after the
  attachment-style host/origin/auth pre-check so the service can answer `413` over 20 MB, and
  exposes `Content-Disposition` in CORS so cross-origin downloads keep the file name.
- Forge project import (spec 6, AC 24): the same import route accepts a Promptmetheus Forge
  export (`info.exportVersion` 4, `data.prompts.promptList`, `data.variables.variableList`,
  `data.datasets.datasetList`, `data.outputs.outputList`), recognised by having no `format` and
  `info` and `data` objects (`isForgeExport`). `services/forgeFile.ts`
  (`convertForgeProject`, `forgeHtmlToText`) turns it into the native project file before the same
  whole-file validation and write: HTML content becomes plain text through a single-pass linear
  scanner (no backtracking regex over content) that never renders or executes it (scripts, styles
  and comments dropped, block tags to line breaks, tags stripped before entities are decoded,
  entities decoded in a linear pass leaving invalid character references — control characters and
  lone surrogates — as written, each content string capped at `PROMPT_STUDIO_LIMITS.itemTextMax`
  characters with `422` over it, no in-band placeholder so private-use characters stay text),
  `<variable id>` becomes `{{name}}` (an unusable variable name removes its reference instead of
  creating a placeholder), text blocks keep their variants, `active: false` becomes muted,
  system/user actors become messages, data blocks name their dataset (`optionSet` snapshot) and
  active item, datasets keep name, prefix, suffix and items with item ids made unique across
  every dataset and each data block resolved to its own dataset's item (the native project file
  validation likewise refuses an item id repeated across datasets with `422`), local variables
  (`prompt` and `fragment` set) become prompt variables and project variables become project
  variables, model options map to Prompt Studio params (stop sequences capped at 4). Any invalid
  Forge record answers `422` and writes nothing. What the model cannot hold is answered in
  `notices` (codes `PromptStudioImportNoticeCode`: outputs and unknown output references,
  dataset descriptions, inactive dataset items, unsupported/unknown/conflicting variables,
  local variables of an unknown prompt, unknown ids listed by variant `variables`, unsupported
  options, extra stop sequences, shortened names, missing active choices).
- UI (spec 6): `dashboard`, `export-prompt`, `export-completions` in `src/ui/components`; the
  workspace draws the dashboard when no prompt is selected, offers "Export prompt" and "Export
  completions" in the completions actions and hosts both dialogs; Preview hosts the export prompt
  dialog; completion-card and prompt-dialog emit an export event for one completion; project
  panel exports (asking whether completions go in) and imports (counts plus kept variables with
  stored values) through `helpers/project-import.ts` (the file picker is built in script, no
  native input in templates) and `helpers/download.ts`; both the project panel and the empty
  project view offer "Import Forge Project" beside "Import Project" (same picker and route) and
  list the import notices through `promptStudioImportNoticeText`, and the dashboard's import
  result and notices stay visible after the import adds prompts; the Variables tab wraps the
  input in a shrinking wrapper and puts its wrap classes on the label and text span so long
  variable names wrap without pushing Save off screen; model-bar shows an unconfigured stored
  model as unavailable; evaluator-list asks confirmation showing the URL before turning an
  external evaluator on.
- The model bar reads model info (`supportedParameters`, `efforts`, `maxTemperature`, `protocol`,
  `priceKnown`, `inputPerMillion`, `outputPerMillion`, `currency`) from
  `GET /prompt-studio/models/info` and never renders a key or address field; the picker is
  `ngx-decaf-harness-chat-model-selector` with the chat favourites. It shows the input and output
  price per 1M tokens or "Price unknown" (never `0`) and hosts `cost-estimate`, whose input tokens
  come from `estimateContent` (4 characters per token) over the active non-muted blocks; without a
  known price it renders nothing.
- A stale `409` save reloads the prompt and keeps only the variants typed since the last save or
  reload; the side menu's selected prompt survives the menu `closeEvent` that precedes `selectEvent`.

- The editor (spec 2) draws a message as a list of blocks with variants (`message`, `block`,
  `block-menu`, `variant-bar`): mutes, renames, collapses, copies, inserts and drags blocks, keeps
  one active variant per block, shows `(vN)` when the head version is above 1, refuses deleting the
  only variant, and saves on Ctrl/Cmd+Enter, on leaving a dirty editor and on Save
  (Ctrl/Cmd+Shift+Enter also adds a text block after it; both shortcuts are bound in the editor
  keymap, never inserting a newline). Text, message and prompt-variable PATCHes carry the prompt
  `revision`; the workspace keeps one draft per prompt id that owns the whole document (messages,
  texts, variables) and its last server-confirmed copy: every structural edit autosaves in the
  same serialized queue and a server answer or reload never drops a local change; a document save
  refused with `409` is retried once at the merged revision, duplicate waits for the pending saves
  (notes, provider/model and params included), and the last clicked prompt wins. Leaving always
  saves the dirty draft and first writes a synchronous local backup (`localStorage`:
  `dcf-harness.prompt-studio.backup.<promptId>.<writerId>` with prompt id, writer id, base revision,
  base document and local draft): back to the list, switching prompt or project, history navigation
  and destroy flush and retry a stale save after the merge, and a page unload sends the pending
  draft with a keepalive PATCH or blocks while a save is in flight or when the backup cannot be
  stored (quota). Each editor instance is its own writer and writes and removes only its own entry
  in normal operation (only a deleted prompt removes every entry of that prompt); a successful save
  of that prompt by the instance removes its entry when the saved content covers the draft, else
  rewrites it. Opening a prompt replays every entry of that prompt: server content equal to the
  entry's draft removes the entry; the server at the entry's base revision takes the draft, saves
  and removes the entry after acceptance; any other revision never replaces the active server text
  and adds only the draft's changed texts (relative to the entry's base) as non-active recovery
  variants (skipping a text already among the block's variants, re-adding a block the server no
  longer has) with a notice, saving and removing the entry after acceptance; a failed replay save
  keeps the entry, and a foreign prompt id is never applied. Merging is by block identity across both
  messages; when both tabs edit the same variant text the local text stays in the variant and the
  server text becomes a new non-active variant (skipped when that text already exists among the
  block's variants), and an edit or move against a delete keeps the block with the edit, each
  reported by a notice that stays until dismissed. A server view older than the known revision is
  ignored; the stale notice clears once nothing is unsaved or on a successful save, and a retry
  that 409s again says the changes were not stored. A `{{name}}` the project defines does not
  create a prompt variable (an explicit non-empty prompt value still wins; the variable popover
  offers "Override in prompt" for it); variables named `__proto__` stay own entries everywhere.
- `src/shared/template.ts` is the one variable scanner (`{{name}}`, `[A-Za-z_][A-Za-z0-9_]{0,63}`,
  `\{{name}}` literal, unclosed group ends at a newline, own properties only) used by highlight
  (`variable-popover`, CodeMirror extensions loaded lazily), completion, composition
  (`src/shared/compose.ts`, also served to Preview) and version variable sync. Composition is
  one pass, values never rescanned, prompt value wins over project, unset is `""`, blocks joined by
  one blank line, hash is SHA-256 of `JSON.stringify(sent)`.
- `GET`/`PUT /prompt-studio/projects/:projectId/variables` read and replace the project variables
  (name/value pairs; `400` for a bad name, non-string, duplicate or malformed body; `404` unknown
  project; `401`/`403` default-deny). The screen applies only its intended change on top of the
  current server list before the `PUT` (workspace popover edit and project panel), so a variable
  another tab added meanwhile is kept. The project panel (`project-settings`, opened from the side
  menu or the Variables tab link) shows name, id, creation date and variables and saves the name
  with `PATCH /projects/:id`. Preview (`preview` + `fingerprint`) composes with the same function
  Generate uses.

- Datasets and data blocks (spec 3): `Dataset` and `DatasetItem` rows live in the plugin tables
  (`PromptStudioService` exposes `repo`/`select`/`readRow`/`saveVersionRow` to `services/datasets.ts`,
  the only owner of dataset routes): `POST /prompt-studio/projects/:projectId/datasets` (generated
  `Dataset N` name), `GET`/`PATCH`/`DELETE /prompt-studio/datasets/:id`, `DELETE
  /prompt-studio/datasets/:id/items`, `POST /prompt-studio/datasets/:id/items`, `PATCH`/`DELETE
  /prompt-studio/items/:id`, `POST /prompt-studio/prompts/:id/batches` (`202`),
  `POST /prompt-studio/batches/:id/cancel`. Limits: 500 items and 200000 characters per item text
  (`413`); dataset name at most 200; deleting a dataset used by a data block answers `409` naming
  the prompts; deleting an item held by a live batch completion answers `409`; deleting the active
  item makes the first remaining item active in every prompt and bumps its revision. Item texts
  follow the same versioning rule as variants (a used head gets version + 1, an unused head is
  overwritten); `PATCH /prompt-studio/items/:id` accepts optional `baseVersion` so a stale tab
  creates a new version keeping both edits. Composition (`shared/compose.ts`) treats a data block
  as literal `prefix + latest item text + suffix`, with no `{{name}}` scan inside the item; a
  missing dataset/item or empty dataset composes empty. `PromptRunService.createBatch` queues one
  completion per variant (text) or item (data), keeps other blocks at their active choice,
  serializes starts (order) and runs `PROMPT_STUDIO__RUNS_AT_ONCE` at a time; `cancelBatch` cancels
  queued and running completions of that batch only. UI: `dataset` page (`DcfHarnessPromptStudioDatasetComponent`),
  `affix-templates`, the select dataset modal of the workspace, data block support in `block`,
  `message`, `editor`, `preview` and `workspace/datasets.ts` (`PromptStudioDatasetDesk`), the single
  dataset draft/save/backup owner `workspace/dataset-drafts.ts` (`PromptStudioDatasetDrafts`, shared
  with the dataset page through its `draftStore` input), and the `+` beside Datasets in the side
  menu; routes `studio/prompts/datasets/:datasetId`. Dataset drafts save on blur, leave, unload
  keepalive (only bodies under the browser limit) and replay local backups (`workspace/backup.ts`,
  key `dcf-harness.prompt-studio.dataset-backup.<datasetId>.<writerId>`, dirty items and affix
  only) against the fresh server view; conflict notices use `PromptStudioMergeNoticeKind`
  `item-conflict`, `affix-conflict`, `item-deleted` and `item-backup-kept` (with the kept `text`
  when a draft could not be stored). Drafts compare with the value being saved while its request is
  in flight (reverting to the last stored text stays dirty); an item answered `404` drops its draft
  with a notice showing the text; a replay over a server moved past the backup's base keeps the
  server text and shows the draft text, and another writer's backup entry is never deleted without
  being used; opening a prompt or dataset address loads that item's project.

## Evaluators (spec `prompt-studio-evaluators`)

Evaluators are checks of a prompt run automatically when a completion reaches `done`: each
completion keeps one frozen result per enabled evaluator (`evaluatorId`, `versionId`, `status`
`running`/`passed`/`failed`/`error`, `evaluatorName`, `kind`, `configVersion`, `config`, `rule`,
`reason?`, `score?`), so results read after an evaluator is edited or deleted. The thirteen kinds
(`shared/evaluators.ts`, `PROMPT_STUDIO_EVALUATOR_KINDS`, picker order) are length, regex,
boolean, text, number, json, format, judge (LLM), time, external, schema, cost and code.
`validateEvaluatorConfig` (shared, door 2) accepts only each kind's own fields; the routes refuse
`400` for an invalid body/config, an unsafe or invalid regex (core guard reasons `regex pattern
exceeds`, `regex pattern is unsafe`, `invalid regex`), an unconfigured judge provider/model, a
blocked external URL and code over 20000 characters or that does not parse as the body of the
evaluate function; a prompt keeps at most six evaluators (`409`).

- Routes (owned by `PromptStudioService` through `backend/services/evaluators.ts`):
  `GET`/`POST /prompt-studio/prompts/:id/evaluators`, `PATCH`/`DELETE /prompt-studio/evaluators/:id`.
  Each evaluator's config is a `PromptStudioVersion` row owned by the evaluator, sharing the
  prompt's version rule: changing an executed config creates version + 1, an unused head updates
  in place, unchanged body reuses the version; `PATCH` accepts `baseVersion` and
  `baseUpdatedAt`, bumps `updatedAt` on every save and answers `409` to a stale tab also when
  only name, description or enabled changed on an unexecuted evaluator. Deleting removes the
  evaluator and its versions.
- Evaluation seam: core `EvalService.scoreOutput(grader, actual, expected, context, ...)` is the
  one grader entry (`exact`, `contains`, `regex`, `schema`, `llm-judge`) returning
  `{ score, passed, status, reason? }`; the judge prompt and answer parser live in core
  `backend/core/eval/judge.ts`, the judge call goes through `harness-llm-call-gate` and its usage
  is recorded in `harness-cost`. The plugin (`backend/services/evaluator-types.ts`) runs the
  other kinds (yaml/fast-xml-parser for format, duration and cost checks on the completion) and
  routes regex/schema/judge through `EvalService`. External evaluators
  (`ExternalEvaluatorClient`) validate the URL at save with `assertEgressUrl`, re-check it at
  run time through `egressFetchOnce` (a host resolving to a blocked address sends nothing), check
  the project is not stopped, POST `{version, output, variables, sent}` once with no redirects
  (`3xx` is an error), a 64 kB answer cap, timeout 1–30 s and require JSON
  `{ passed: boolean }`.
- Run: `PromptRunService` starts `runCompletionEvaluations` after the completion is stored: it
  writes all `running` entries, marks the evaluator versions used, runs the non-judge evaluators
  at once (`Promise.all`) and the judge (LLM) evaluators of one completion one after another so
  each judge's cost is recorded before the next asks `harness-llm-call-gate`; each finishes on
  its own, updates its entry through the completion queue and emits `PromptStudio` `changed()`
  per update (`emitPromptStudioChanged`); none enabled writes nothing. `interruptLive` turns
  running evaluations into `error` with reason `interrupted`.
- UI: `evaluator-list` (Evaluators tab: empty explanation, Add New, rows with kind icon, name,
  "Version (vN)", rule in words, description, switcher sending `PATCH enabled`, edit, which asks
  the transport for the stored row before opening the form so a stale `409` followed by closing
  and reopening shows the other tab's values) and
  `evaluator-form` (shared `ngx-decaf-dialog`: name, type (13 kinds, Code included;
  choosing Code shows `ngx-decaf-harness-text-editor` with the starting example of
  `function evaluate({ output, variables, sent })`),
  description, only the chosen type's fields with one unit per length bound, judge provider and
  model through `ngx-decaf-harness-chat-model-selector` over configured providers, edit version
  and EXECUTED/NOT EXECUTED, `baseVersion`/`baseUpdatedAt` on save with `409` reload keeping
  typed text, limit `409` message on create, discard confirmation on unsaved close where only
  the explicit Discard button discards and closing the question any other way keeps editing and
  cancels a pending navigation; the library clears field values on every navigation start, so the
  workspace provides a Router without `NavigationStart` for its subtree (`services/field-values.ts`,
  `PROMPT_STUDIO_FIELD_VALUE_ROUTER`) that keeps every Prompt Studio field bound to its state on a
  cancelled navigation, and the form also re-binds its fields (`fieldCycles`) on cancel and Keep
  editing; translated dialog titles, visible
  switch labels, `leavePromptStudioGuard` on the route and `beforeunload`). `editor` renders the
  list on tab 2
  and emits `evaluatorsChangedEvent`; `workspace` loads `listEvaluators` on open and on updates.
  `completion-card` draws one status icon per evaluation result with tooltip type, name,
  translated rule, status and reason; `evaluatorRule` accepts a translator for the UI keys
  (`rules.*`, `options.units.*`, `options.timeUnits.*`) while the stored result keeps English.

## Code evaluator and sandbox (spec `prompt-studio-code-evaluator`)

A `code` evaluator stores `{ code }`, the body of `function evaluate({ output, variables, sent })`
returning `boolean` or `{ passed, score?, reason? }`. The runner is `CodeEvaluatorRunner`
(`backend/services/CodeEvaluatorRunner.ts`, service `harness-code-evaluator-runner`, door 1),
the one owner of the sandbox: `run(code, input)` starts a separate child process
(`backend/services/CodeEvaluatorChild.ts`) that calls `isolated-vm` directly, with an empty
environment, `--no-warnings`, `--no-node-snapshot`, `--jitless`, `--permission --allow-addons
--allow-fs-read=<real sandbox folder>` (plus `/etc/alpine-release` on Linux). The isolate is the
security boundary for user code: only JSON strings cross into it, no host objects, `process`,
`require`, `import`, `fetch`, module loader or file system, `memoryLimit` 60 MB (the isolate
heap and typed-array allocations stop at 64 MB; the evaluate parameters stay mutable bindings),
and the parent kills the child after 2 s wall time. Resizable `ArrayBuffer` and growable
`SharedArrayBuffer` backing stores are not counted by the isolate limit: the 64 MB budget is on
memory actually used (resident), enforced by the host, so reserved untouched pages cost no RAM
and are not counted, while a filled allocation past 64 MB is failed by the host checks below.
`node:vm` is never used.

On Linux the child runs inside Bubblewrap (`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` >
`SANDBOX_BWRAP__PROGRAM` > `bwrap`) when available: read-only mounts of Node, its libraries, the
real sandbox folder, user/pid/ipc/uts/cgroup namespaces, `--unshare-net`
network namespace attempted first, and `prlimit --data=120 MB --nofile=64`. When the network
namespace set-up fails (the packaged deb AppArmor rule needs `capability net_admin,` in the
`decaf-harness-bwrap` program profile; the stacked child profile keeps `deny capability`), the
runner retries Bubblewrap without the network namespace and `GET /prompt-studio/code-sandbox`
reports `networkIsolated: false`, which `evaluator-form` and `evaluator-list` show with
`harness.promptStudio.evaluators.codeNetworkNotice` in English and Portuguese; `activate()`
forgets a failed network cut so it is tried again. `isolation()` reports only what a run proved:
before the first run it answers `{ bwrap: false, networkIsolated: false }`. Where
Bubblewrap is unavailable or cannot start (other platforms, or a failed start), the child runs
as isolated-vm alone (through `prlimit` on Linux when present). Every path runs a parent
resident-memory watchdog (baseline read after the readiness handshake, before the check starts,
kills past baseline + 64 MB); when that probe fails the run answers `error` without sending the
go line (or kills the child if it fails mid-run), never silently without the bound. After the
check the child prints its answer and waits for standard input to end; on Linux the parent reads
the child's high-water resident memory (`VmHWM` in `/proc/<pid>/status`) before letting it exit
and rejects growth past 64 MB over its pre-run `VmRSS` baseline, independent of watchdog
sampling; where the host cannot read `VmHWM` the child's own `process.resourceUsage().maxRSS`
readings before and after the check are compared the same way. A filled resizable or growable
buffer past 64 MB (resize, grow, transfer/transferToFixedLength, prototype.constructor, accessor
or Proxy options) fails on both the Bubblewrap+prlimit and the watchdog-only paths. There is no
in-isolate constructor guard. Limits: 2 s wall time, 64 MB of memory a check may allocate, 1 MB
input JSON, 4096-byte reason (cut byte-wise); `true`/`false` or `{ passed }` map to
`passed`/`failed`; a throw, another shape, a limit or a sandbox that cannot start is `error` and
never runs in the server process.

`isolated-vm@6.2.0` and its only dependency `node-gyp-build@4.8.4` are pinned npm tarballs
checked by SHA-512 in `backend/install/plans.ts` (`prompt-studio.code-sandbox`, folder
`prompt-studio/code-sandbox` inside `externals`). `CodeEvaluatorRunner.attach(ctx.installer)`
registers the plan and starts the install when the plugin is turned on; nothing is installed
while the plugin is off, platforms without a prebuilt binary (`linux-x64`, `linux-arm64`,
`darwin-arm64`, `win32-x64` only) never start an install, a failed install retries only on
`activate()` and never on every run, and while the install is not ready or after it failed
`run` answers `error` with a clear reason and never falls back to `node:vm` or the server
process. At most `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at
once, also across `stop()`/`activate()` (each run releases the slot it acquired). The bundle
calls `activate()` and stops the runner with the plugin or server. `codeEvaluatorSyntaxError`
parses the wrapped function with `new Function` (no execution) and is the one parse check used
by the routes (`400`) and the project-file validation (`422`). Tests use the real `isolated-vm`
installed by the real installer into a temporary harness home; without network the install ends
`failed` and the code evaluator tests fail with that install error (nothing is skipped or
faked). A project file import stores a code evaluator with `enabled: false`, returns its name in
`codeEvaluatorsOff` and the project panel says so; turning a code evaluator on in
`evaluator-list` first shows a confirmation with its code, and
`PATCH /prompt-studio/evaluators/:id { enabled: true }` of a code evaluator requires
`confirmCode: true` and the confirmed row's `baseUpdatedAt` (`400` without them; stale code
answers `409` and stays off), which the list sends; a stale `409` reloads the row so the next
confirmation shows the other tab's code. Cancelling a completion while its evaluations run
answers `409` (`done`), and the running evaluation finishes and stores its result; deleting the
completion or the prompt stays allowed and the server stays up.
