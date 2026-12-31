# HarnessBlockInspector (`ngx-decaf-harness-block-inspector`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

It is the right region (`workflow-inspector-region`) of the workflow page, next to the list and
runs at the left and the canvas in the middle.

The kind-specific editor of one workflow block (`plugins/studio-workflows/src/ui/components/harness-block-inspector`, entry
`@decaf-ts/harness-studio-workflows/ui`). It renders only the fields the bound block needs and emits
patch and remove events; the trigger branch also edits the trigger configuration, reads the
received-events pages through `HarnessUiApi` when the events window opens, and emits the limits to
store and the run to open. Styling comes from
`harnessBlockInspectorTheme` (`theme.ts`); the component implements `IDecafComponent`, carries
`@Dynamic()` and OnPush, and follows the media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-block-inspector
  [block]="block"             <!-- WorkflowBlock | undefined; default undefined -->
  [agents]="agents"           <!-- AgentProfileView[]; default [] -->
  [columns]="columns"         <!-- BoardColumnView[]; default [] -->
  [sources]="sources"         <!-- { id: string; title: string }[]; default [] -->
  [trigger]="trigger"         <!-- WorkflowTriggerView | undefined; default undefined -->
  [published]="published"     <!-- boolean; default false -->
  [listsFailed]="listsFailed" <!-- boolean; default false -->
  [result]="result"           <!-- WorkflowBlockResult | undefined; block result of the open run -->
  [projectName]="projectName" <!-- string; name of the workflow's project, '' when none -->
  (change)="applyPatch($event)"  <!-- { id: string; patch: Partial<WorkflowBlock> } -->
  (remove)="deleteBlock($event)" <!-- string: the block id -->
  (limits)="saveLimits($event)"  <!-- { atOnce: number; perHour: number } -->
  (openRun)="openRun($event)"    <!-- run id of a received event -->
  [className]="extra"         <!-- appended to the root slot -->
  [enableDarkMode]="true"     <!-- follows NgxMediaService.isDarkModeSignal() when true -->
/>
```

| Member | Default | Contract |
| --- | --- | --- |
| `block` | `undefined` | Input; the block being inspected. Without it the inspector renders the empty state and emits nothing. |
| `agents` | `[]` | Input; agent profiles feeding the routing agent name and the `agent` picker. |
| `columns` | `[]` | Input; board columns of the workflow's project for the card trigger column select. |
| `sources` | `[]` | Input; board sources (`id`, `title`) for the card and ticket trigger source selects. |
| `trigger` | `undefined` | Input; the workflow's trigger view (state, limits, `nextAt`, `paused`, `note`, published trigger). |
| `published` | `false` | Input; whether the workflow has a published version. Gates the events button and the publish-first notice. |
| `listsFailed` | `false` | Input; whether `columns`/`sources` could not be read. Shows `trigger.listsFailed` and keeps the document's named values selectable. |
| `change` | - | Output; `{ id, patch }` for every edit. |
| `remove` | - | Output; `block.id` when the remove button is clicked. |
| `limits` | - | Output; `{ atOnce, perHour }` when a limits field is left with a changed valid value. |
| `openRun` | - | Output; the event's `runId` when the events window's run button is clicked (after closing the window). |
| `routing` | Computed | `{ block, cheap, fallback, agent }` display values; `agent` resolves the name from `agents`, falling back to the raw id. |
| `agentOptions` | Computed | Select options: the `pickAgent` placeholder entry plus one entry per `agents` profile. |
| `fieldId(key)` | - | Builds a uid-derived control id (`<uid>-<key>`), unique per instance. |
| `valueOf(value)` | - | Reads the string from a library field event detail (`{ value }`) or bare value. |
| `exec` | Computed | `{ maxOut, exit, cap, retries, retrySeconds, timeout, atOnce }` display strings from `config` (numeric fields read as text too, `"2,000"`, `"$0.05"`; defaults `retries` `0`, `retrySeconds` `30`, `atOnce` `4`). Tools, runner and persona are not offered; a document's existing `config` values stay and are kept by `patchConfig`. |
| `failureTarget` | `undefined` | Input; label or id of the block the edge `failed` from this block leads to; absent shows `exec.onFailureEnds`. |
| `patch(patch)` | - | Emits `{ id, patch }` for the bound block. |
| `patchConfig(patch)` | - | Merges into the current config and drops empty keys (see below). |
| `patchOptions(value)` | - | Splits the comma list, trims and filters, then patches `options`. |
| `uid` | Generated | Unique `IDecafComponent` instance identifier (`dcf-harness-block-inspector-*`). |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Kind branches

| Block kind | Rendered fields |
| --- | --- |
| every kind | Kind token, block id, label input, remove button. |
| `trigger` | How it starts (`ngx-decaf-select`, five kinds); by time `ngx-decaf-cron-builder` with `describeCron` and `compact` plus the browser zone; by card event/column (required for `moved`)/source/label; by ticket source/event/status (for `moved`); by GitHub event (required)/action/repository/branch; the sentence (`trigger.says.*`); next time for an on schedule; stop note alert; `listsFailed` hint; events button and window when published; at-once/per-hour number inputs saved on blur; publish-first hint when the draft differs from the published trigger. |
| `llm`, `agent` | Prompt textarea, model input, routing summary (only non-empty rows), execution & governance group (`inspector-exec`): max output, block cost cap (`exec.cap`) and the `exec.onCap` note, exit condition with `exec.exitHelp`, tries (`exec.retries`), seconds between tries (`exec.retrySeconds`), time limit (`timeoutMinutes`), failure route text (`exec.onFailure` with the target, or `exec.onFailureEnds`). Tools, runner and persona are not drawn: they belong to the agent, by its page. |
| `agent` | Additional `ngx-decaf-select` with the `pickAgent` placeholder entry and one option per `agents` entry, then `ngx-decaf-checkbox [switcher]="true"` labelled `makesCards` (`inspector-makes-cards`, checked when `config.makesCards === true`) with the `makesCardsHelp` hint under it (`inspector-makes-cards-help`). Toggling writes `config.makesCards: true` or deletes the key; turning it off keeps the other `config` keys. |
| `command` | Command textarea (`ngx-decaf-text-area [rows]="4"`), help under it (`commandHelp` with `{ example: "{{last}}" }`, in the `empty` theme slot), shared execution & governance group (`inspector-exec`) with time limit (`config.timeoutMinutes`, facts `inspector-command-facts`), tries, seconds between tries, failure route text, facts line (`commandFacts`, in the `empty` theme slot), folder line (`folder` with `{ name }`, or `noFolder` when `projectName` is empty), and the block's result in the open run (`lastResult`: status, and its output or error) when `result` is set. |
| `branch` | Condition input. |
| `human` | Options input (`block.options.join(', ')`). |
| `parallel` | Blocks at the same time (`ngx-decaf-input type="number"`, `inspector-parallel-at-once`) writing `config.atOnce` (whole number 1 to 8, 4 when absent), with its help (`inspector-parallel-at-once-help`). |
| `notify` | Message input. |

## Config merge and comma parsing

- `patchConfig` copies the current `config`, applies the patch keys, and **deletes** a key whose new
  value is `''`, `null` or `undefined` — clearing a field drops the key instead of storing an empty
  string. Siblings keep their values until the parent applies the emitted patch.
- `patchOptions` splits on `,`, trims each entry and filters empties, so `"approve, reject, "`
  emits `['approve', 'reject']`.
- `setLimit(field, value)` writes a finite number when the text parses (also `"2,000"` and `"$0.05"`), keeps the raw string otherwise and deletes the key when empty; it serves `maxOutputTokens`, `cap`, `timeoutMinutes`, `retries`, `retrySeconds` and `atOnce`; `setTimeoutMinutes` delegates to it.
- `setMakesCards` reads `{ value }` (`'true'` / `'false'`) or a boolean, sets
  `config.makesCards: true` when on and deletes the key when off, emitting
  `{ config }` with the sibling keys preserved.

## i18n keys

Every string renders through `DcfTranslatePipe`; the keys live in both
`src/frontend/src/assets/i18n/en.json` and `pt.json`:

`harness.workflow.inspector.{title, empty, label, prompt, model, agent, pickAgent, makesCards,
makesCardsHelp, command, commandHelp, commandFacts, timeoutMinutes, lastResult, folder, noFolder,
condition, options, message, remove, routing.label, routing.block, routing.cheap,
routing.fallback, routing.agent, exec.label, exec.maxOut, exec.exit, exec.cap, exec.onCap,
exec.exitHelp, exec.retries, exec.retrySeconds, exec.onFailure, exec.onFailureEnds, atOnce, atOnceHelp}` and `harness.workflow.trigger.{kind.label, kind.<kind>, zone,
task.*, ticket.*, github.*, says.*, next, listsFailed, events.*, atOnce, perHour, perHourHelp,
publishFirst, any}`.

## data-testid contract (do not regress)

| testid | Element |
| --- | --- |
| `inspector-title` | Heading `<h2>`. |
| `inspector-empty` | Empty paragraph with `role="status"` and `aria-live="polite"`. |
| `inspector-kind`, `inspector-id` | Kind token and block id. |
| `inspector-label-input` | Label `ngx-decaf-input` host (every kind). |
| `inspector-prompt-input`, `inspector-model-input` | Prompt `ngx-decaf-text-area` and model `ngx-decaf-input` hosts (`llm`/`agent`). |
| `inspector-routes` | Routing `<dl>`. |
| `inspector-route-block`, `inspector-route-cheap`, `inspector-route-fallback`, `inspector-route-agent` | One row per non-empty route. |
| `inspector-exec` | Execution & governance group (`role="group"`, labelled by its visible legend span) (`llm`/`agent`/`command`). |
| `inspector-exec-max-out`, `inspector-exec-cap`, `inspector-exec-exit`, `inspector-exec-retries`, `inspector-exec-retry-seconds`, `inspector-timeout-minutes` | Execution `ngx-decaf-input` hosts: max output and cap (`llm`/`agent`), exit (`llm`/`agent`/`command`), tries and seconds between tries (`llm`/`agent`/`command`), time limit (`llm`/`agent`/`command`). Tools, runner and persona are not offered. |
| `inspector-exec-on-cap`, `inspector-exec-exit-help`, `inspector-exec-on-failure` | Notes of the execution group: the stops-at-cap sentence, the exit condition help and where a failure goes. |
| `inspector-agent-select` | Agent `ngx-decaf-select` host (`agent`). |
| `inspector-makes-cards`, `inspector-makes-cards-help` | Agent `ngx-decaf-checkbox` host (switcher, label `makesCards`) and its help text (`agent`). |
| `inspector-command-input` | Command `ngx-decaf-text-area` host (`command`), inner `<textarea rows="4">`. |
| `inspector-command-help`, `inspector-command-facts`, `inspector-command-folder` | Command help, facts and folder lines (`command`). |
| `inspector-last-result`, `inspector-last-status`, `inspector-last-output`, `inspector-last-error` | Block result of the open run: container, status, output and error (`command`, when `result` is set). |
| `inspector-condition-input`, `inspector-options-input`, `inspector-message-input` | Kind-specific `ngx-decaf-input` hosts. |
| `inspector-remove` | Remove `ngx-decaf-button` host; the inner `<button>` owns the click. |
| `inspector-trigger-kind` | Trigger kind `ngx-decaf-select` host. |
| `inspector-trigger-schedule`, `inspector-trigger-zone` | Cron builder wrapper and browser-zone hint (`schedule`). |
| `inspector-trigger-task-event`, `-column`, `-source`, `-label` | Card trigger selects/input (`task`; column only for `moved`). |
| `inspector-trigger-ticket-source`, `-event`, `-status`, `inspector-trigger-github-event`, `-action`, `-repository`, `-branch` | Ticket and GitHub trigger controls. |
| `inspector-trigger-says`, `-next`, `-stop`, `-lists-failed`, `-publish-first` | Sentence, next time, stop note alert, lists failure hint, publish-first hint. |
| `inspector-events-open`, `inspector-events-modal`, `inspector-events-list`, `inspector-events-empty`, `inspector-events-retry` | Events button, modal, rows list, empty state and first-page retry. |
| `inspector-trigger-at-once`, `inspector-trigger-per-hour`, `inspector-trigger-per-hour-help` | Limits inputs and helper text (shown when `trigger` is set). |
| `inspector-parallel-at-once`, `inspector-parallel-at-once-help` | Parallel `ngx-decaf-input` host writing `config.atOnce` and its helper text (`parallel`). |
| `inspector-event-<id>`, `inspector-event-run-<id>` | One received-event row and its run button when `runId` exists. |
| `inspector-trigger-badge` | Not on the inspector; the bar badge on the canvas shares the trigger keys. |

The component spec, the workflow canvas spec, the canvas story `play`s and the app
`workflow-canvas.page.spec.ts` select these hooks; only the root keeps the non-BEM
`dcf-harness-block-inspector` class hook, the other theme slots are styling only.

## Gotchas

- **The dark palette comes from the media service, not from CSS alone.** Without the
  `IDecafComponent` effect the `dark:` utilities never match; the effect toggles
  `dcf-palette-dark` on the host (asserted by the spec).
- **Keep the execution group (`role="group"` + `aria-labelledby` to its visible legend) and the
  translated section `aria-label`.** They are part of the accessibility contract; the empty
  state keeps `role="status"` with `aria-live="polite"`.
- **Every field is a library control with a linked `ngx-decaf-label`.** Control ids derive from
  `uid` through `fieldId`; the inputs and the select emit through `(inputEvent)`/`(changeEvent)`
  and read string values through `valueOf`.
- **The routing summary lists only non-empty values.** A block without models or an agent renders
  no route rows at all.
- **`patchConfig` drops empty keys.** Re-adding the key requires a non-empty value; do not change
  the drop rule to store empty strings.
- **No off-palette hex.** Colours come from the Tailwind palette utilities in `theme.ts`, each with
  its `dark:` counterpart. Only the root keeps a non-BEM `dcf-harness-block-inspector` hook;
  state uses `data-*`/ARIA attributes.
- **Trigger edits write only `trigger` of the block, never `config`**, and keep the kind's own
  fields only (empty optional strings are dropped: card `columnId` only for `moved`, task
  `source`/`label`, ticket `status`, GitHub `action`/`repository`/`branch`). Switching kind builds
  the kind's defaults; switching back to `manual` writes `{ kind: 'manual' }`.
- **The sentence is built by `triggerSentence` (`block-mix.ts`).** Do not inline key logic in the
  template; columns/sources that failed to load fall back to `trigger.listsFailed` and the
  selects keep the document's named value as an option instead of dropping it.
- **The events modal loads inside the inspector through `HarnessUiApi`** (`workflowTriggerEvents`
  with `HARNESS_SETTINGS_ROWS_PAGE`), appends pages on `moreEvent`, and only emits `openRun` (the
  canvas opens the run). It is gated by `published`; the limits inputs are gated by `trigger`.
- **Limits save on blur** and only when both parsed numbers differ from the view; invalid or empty
  drafts emit nothing. The `stopMessage` alert shows `note ?? paused`, so a paused project's note
  reaches the person unchanged.
- **Outcome badge colours map `started → success`, `waiting → primary`, `skipped → warning`,
  `failed → error`** (`ngx-decaf-badge` has no `danger` colour; `error` is the danger slot of the
  kit, matching the prompt's intent).

## Spec

```bash
npm run test:fast -- --include='**/harness-block-inspector*.spec.ts' --include='**/harness-workflow-canvas*.spec.ts'
```

`harness-block-inspector.component.spec.ts` proves the empty state, the label patch, the
llm/agent fields, the routing summary, the execution group and config merge, the comma parsing,
the kind-specific fields, the five trigger kinds with their fields/sentence/emitted trigger, the
first block's variables staying intact, the blur-saved limits and next time, the failed lists
fallback and document-name preservation, `remove.emit`/`limits`/`openRun`, every theme slot
through the DOM, the `IDecafComponent` surface and the dark palette reaction.
