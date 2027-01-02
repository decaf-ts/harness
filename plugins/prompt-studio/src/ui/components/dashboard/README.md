# Prompt Studio dashboard (`ngx-decaf-harness-prompt-studio-dashboard`)

Project dashboard shown by the workspace when no prompt is selected: totals, completions by
model and provider as two bar charts with legends, input/output tokens and spend per local day
for the last 30 days, the latest completion and the unpriced note. When the project has no
prompt it shows the empty view with "New Prompt" and "Import Project".

## Consumer API

- Inputs: `projectId` (string), `hasPrompts` (boolean; `false` draws the empty view), `revision`
  (number; bumped by the workspace after an import or another change to reload the sums), plus
  the component contract inputs (`theme`, `className`, `uid`, `locale`, `refreshing`,
  `enableDarkMode`).
- Outputs: `newPromptEvent` (New Prompt pressed), `changedEvent` (a project file was imported;
  carries `{ result, kept }`).
- Uses `PROMPT_STUDIO_TRANSPORT`: `dashboard(projectId)`, `importProject(projectId, file)` and
  `getProjectVariables(projectId)` for the stored values of kept variables.

## Behaviour contracts

- Loads `GET /prompt-studio/projects/:projectId/dashboard` whenever `projectId`, `revision` or
  `hasPrompts` changes; a late answer of another project is dropped.
- Completions by model and by provider are two `ngx-decaf-apex-bar-chart` charts; each has a
  rendered legend (`prompt-studio-dashboard-models-legend`, `-providers-legend`) with one row per
  name and its count (`<name>: <count>`).
- Input and output tokens per local day are one `ngx-decaf-apex-line-chart` with two series
  (`Input tokens`, `Output tokens`, translated) over the 30 days.
- Spend per local day is one `ngx-decaf-apex-line-chart` per currency (`prompt-studio-dashboard-spend-chart-<currency>`);
  currencies are never added: the total spend tile renders one amount per currency
  (`prompt-studio-dashboard-total-spend-<currency>`), each in a no-wrap span, separated by
  `, ` so two amounts never glue together or wrap inside one amount.
- Totals tiles: completions, input tokens, output tokens, total spend (per currency), latest
  completion time. With `unpricedCount > 0` the note `prompt-studio-dashboard-unpriced` says how
  many completions have no known price and are not counted in spend; `unpricedOne` is used for
  exactly one completion.
- Empty view (`hasPrompts === false`): buttons `prompt-studio-dashboard-new-prompt`,
  `prompt-studio-dashboard-import` and `prompt-studio-dashboard-import-forge` (a Forge export
  goes through the same picker and import route); no charts or totals. Import picks a JSON file
  through a hidden native input built in script (`helpers/project-import.ts`), validates the text
  is JSON before sending it, and renders the counts, the kept variable names with their stored
  values (`prompt-studio-import-result`, `prompt-studio-import-kept-<name>`) and one
  `prompt-studio-import-notice` line per import notice (`result.notices`).
- The import result and notices render outside the empty/dashboard branches, so they stay
  visible when the import adds prompts and the workspace switches to the dashboard view.

## Gotchas (do not regress)

- The file picker is created in script on purpose: a native `<input type="file">` in the template
  would add to the `harness-ui` pending native-element table (the test ceiling only goes down).
- `hasPrompts` comes from the workspace's prompt list; after an import the workspace refreshes
  its lists and bumps `revision`, which reloads the dashboard.

## Contract spec

`dashboard.component.spec.ts` proves C10–C15; the empty view import is proven by the project
panel spec (C65, C66). Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`.
