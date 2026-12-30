# HarnessBlockInspector (`ngx-decaf-harness-block-inspector`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

It is the right region (`workflow-inspector-region`) of the workflow page, next to the list and
runs at the left and the canvas in the middle.

The kind-specific editor of one workflow block (`plugins/studio-workflows/src/ui/components/harness-block-inspector`, entry
`@decaf-ts/harness-studio-workflows/ui`). It renders only the fields the bound block needs and emits
patch and remove events; it never fetches or persists. Styling comes from
`harnessBlockInspectorTheme` (`theme.ts`); the component implements `IDecafComponent`, carries
`@Dynamic()` and OnPush, and follows the media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-block-inspector
  [block]="block"             <!-- WorkflowBlock | undefined; default undefined -->
  [agents]="agents"           <!-- AgentProfileView[]; default [] -->
  (change)="applyPatch($event)"  <!-- { id: string; patch: Partial<WorkflowBlock> } -->
  (remove)="deleteBlock($event)" <!-- string: the block id -->
  [className]="extra"         <!-- appended to the root slot -->
  [enableDarkMode]="true"     <!-- follows NgxMediaService.isDarkModeSignal() when true -->
/>
```

| Member | Default | Contract |
| --- | --- | --- |
| `block` | `undefined` | Input; the block being inspected. Without it the inspector renders the empty state and emits nothing. |
| `agents` | `[]` | Input; agent profiles feeding the routing agent name and the `agent` picker. |
| `change` | - | Output; `{ id, patch }` for every edit. |
| `remove` | - | Output; `block.id` when the remove button is clicked. |
| `routing` | Computed | `{ block, cheap, fallback, agent }` display values; `agent` resolves the name from `agents`, falling back to the raw id. |
| `agentOptions` | Computed | Select options: the `pickAgent` placeholder entry plus one entry per `agents` profile. |
| `fieldId(key)` | - | Builds a uid-derived control id (`<uid>-<key>`), unique per instance. |
| `valueOf(value)` | - | Reads the string from a library field event detail (`{ value }`) or bare value. |
| `exec` | Computed | `{ maxOut, exit, cap, tools, runner, persona }` strings from `config`; array tools join with `, `. |
| `patch(patch)` | - | Emits `{ id, patch }` for the bound block. |
| `patchConfig(patch)` | - | Merges into the current config and drops empty keys (see below). |
| `patchTools(value)` | - | Splits the comma list, trims and filters, then patches `config.tools` as an array. |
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
| `llm`, `agent` | Prompt textarea, model input, routing summary (only non-empty rows), execution & governance group. |
| `agent` | Additional `ngx-decaf-select` with the `pickAgent` placeholder entry and one option per `agents` entry. |
| `command` | Command input. |
| `branch` | Condition input. |
| `human` | Options input (`block.options.join(', ')`). |
| `notify` | Message input. |

## Config merge and comma parsing

- `patchConfig` copies the current `config`, applies the patch keys, and **deletes** a key whose new
  value is `''`, `null` or `undefined` — clearing a field drops the key instead of storing an empty
  string. Siblings keep their values until the parent applies the emitted patch.
- `patchTools` and `patchOptions` split on `,`, trim each entry and filter empties, so
  `"search, calc, "` emits `['search', 'calc']`.

## i18n keys

Every string renders through `DcfTranslatePipe`; the 24 keys live in both
`src/lib/i18n/data/en.json` and `pt.json`:

`harness.workflow.inspector.{title, empty, label, prompt, model, agent, pickAgent, command,
condition, options, message, remove, routing.label, routing.block, routing.cheap,
routing.fallback, routing.agent, exec.label, exec.maxOut, exec.exit, exec.cap, exec.tools,
exec.runner, exec.persona}`.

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
| `inspector-exec` | Execution & governance group (`role="group"`, labelled by its visible legend span) (`llm`/`agent`). |
| `inspector-exec-max-out`, `inspector-exec-exit`, `inspector-exec-cap`, `inspector-exec-tools`, `inspector-exec-runner`, `inspector-exec-persona` | The six execution `ngx-decaf-input` hosts. |
| `inspector-agent-select` | Agent `ngx-decaf-select` host (`agent`). |
| `inspector-command-input`, `inspector-condition-input`, `inspector-options-input`, `inspector-message-input` | Kind-specific `ngx-decaf-input` hosts. |
| `inspector-remove` | Remove `ngx-decaf-button` host; the inner `<button>` owns the click. |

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

## Spec

```bash
npm run test:fast -- --include='**/harness-block-inspector*.spec.ts' --include='**/harness-workflow-canvas*.spec.ts'
```

`harness-block-inspector.component.spec.ts` proves the empty state, the label patch, the
llm/agent fields, the routing summary, the execution group and config merge, the comma parsing,
the kind-specific fields, `remove.emit`, every theme slot through the DOM, the `IDecafComponent`
surface and the dark palette reaction.
