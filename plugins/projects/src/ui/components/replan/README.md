# replan (`ngx-decaf-harness-projects-replan`)

## What it is

The window "Plan again" of the graph view: the list of subtasks to change and the
difference before anything is stored. It draws inside `ngx-decaf-harness-modal`
(`size="large"`) and composes kit fields and `ngx-decaf-harness-settings-card`.
Class `DcfHarnessProjectsReplanComponent`, exported from
`@decaf-ts/harness-projects/ui`. Files: `replan.component.ts` (logic only),
`.component.html`, `.component.scss` (host block only), `theme.ts` (class slots and
`ReplanAgent`) and `replan.component.spec.ts`.

## Consumer API

| Member | Type | Default | Behavior |
| --- | --- | --- | --- |
| `open` | `model<boolean>` | `false` | Whether the window is open; opening resets the pages and fills the rows |
| `task` | `TaskView \| null` | `null` | Main task of the orchestration; its thread is read on open for an open proposal of the lead |
| `agents` | `ReplanAgent[]` | `[]` | Agents the agent select offers (`{ id, name }`) |
| `current` | `PlanTask[]` | `[]` | Present changeable subtasks, the fill when no proposal is open |
| `kept` | `string[]` | `[]` | Titles of the subtasks that may not change, shown under "Not changed" |
| `closeEvent` (output) | `void` | - | Emitted when the window closes without applying |
| `appliedEvent` (output) | `void` | - | Emitted when the plan was applied |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`, `theme` | as the `IDecafComponent` surface | - | - |

## Behaviour

- **Opening.** Reads `HarnessUiApi.taskThread(task.id)`; when the last row with
  `facts.plan` has no row with `facts.step === "plan"` after it, that plan fills
  the rows (kept titles left out) and Apply is offered; else `current` fills them.
  A failed read falls back to `current`.
- **Page one.** One `ngx-decaf-harness-settings-card` per row, titled with its
  title: title (`ngx-decaf-input`), agent (`ngx-decaf-select`), what has to be
  done (`ngx-decaf-text-area`), starts after (`ngx-decaf-multi-select` with the
  other titles and the kept ones) and Remove (`ngx-decaf-button fill="clear"
  size="small"`, at the right). The fields the window does not edit (`priority`,
  `estimateMinutes`, `acceptance`, `writes`, `kind`) stay on the row and travel
  untouched from the proposal or the present task into the sent `PlanTask[]`.
  Then the kept titles under "Not changed", and
  "Add task" (`fill="outline" size="small"`). Footer (`dcfModalFooter`, no
  class): Cancel, "See the difference" (`color="primary"`).
- **Difference.** "See the difference" calls `HarnessUiApi.previewTaskPlan(task.id,
  tasks)` and stores nothing; a refusal shows its reason in the window.
- **Page two.** Lists added, changed and cancelled, each only when non-empty,
  with title, agent and needs, and for a change the before and after of each
  field that differs; with all three empty it says "Nothing changes." Footer:
  Back, then Apply (`color="primary"`), offered when something changes or to
  close an open proposal of the lead.
- **Apply.** Calls `HarnessUiApi.applyTaskPlan(task.id, tasks, token)`. A `409`
  goes back to page one with the stale notice and keeps what was written; any
  other refusal shows its reason. Success closes the window and emits
  `appliedEvent`.

## data-testid contract

In document order, page one: `replan-task-<n>`, `replan-kept`, `replan-add`,
`replan-cancel`, `replan-difference`; page two: `replan-added`, `replan-changed`,
`replan-cancelled`, `replan-back`, `replan-apply`. Also `replan-stale`,
`replan-error`, `replan-nothing` and `projects-replan-modal`.

## i18n

All copy comes from `harness.projects.graph.*` in
`plugins/projects/src/ui/i18n/{en,pt}.json`: `replan`, `name`, `agent`,
`description`, `needs`, `remove`, `add`, `kept`, `cancel`, `difference`,
`back`, `apply`, `added`, `changed`, `cancelled`, `nothing`, `stale`.

## Gotchas

- The Remove button names its row (`aria-label` includes the row title or its
  number): never a bare "Remove" on every row.
- `kept` titles are left out of the proposal rows; the server still keeps those
  tasks whatever the proposal says.
- A changed row always sends `needs` (possibly empty) so clearing the needs is
  possible; an absent description keeps what it was.
- A field of the proposal the window does not edit must stay in the sent
  `PlanTask`: `diffPlan` skips an absent field, so dropping it would hide the
  change from the difference and lose it at Apply.
- The footer container carries no class: the modal draws the right-aligned row.

## Spec

`replan.component.spec.ts`: shows the difference before applying, a conflict asks
to look again and keeps what was written, opens with the plan of the lead, keeps
the fields of the proposal that the window does not edit, and the two pages have
their parts in order. Run:

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/components/replan/replan.component.spec.ts'
```
