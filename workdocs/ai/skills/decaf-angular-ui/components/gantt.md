---
components:
  - selector: ngx-decaf-gantt
    intent: Controlled project timeline that renders typed tasks, groups and milestones and reports edits to the host.
    triggers: [cronograma de tarefas, gráfico de gantt, linha do tempo de projeto, gantt chart, project timeline]
    notFor:
      - when: a month grid or date picker rather than a task timeline
        use: ngx-decaf-calendar
      - when: tasks move through status columns instead of dates
        use: ngx-decaf-kanban-board
      - when: tasks are scoped to one scrum sprint
        use: ngx-decaf-scrum-sprint-board
---

# gantt

## Example

```html
<ngx-decaf-gantt
  [items]="tasks()"
  [config]="config"
  [(viewType)]="scale"
  (taskDateChangedEvent)="commitDates($event)"
  (taskProgressChangedEvent)="commitProgress($event)"
  (taskSelectedEvent)="selectTask($event.taskId)"
/>
```

## Common mistakes

- The host owns the task collection: the component never mutates an item or writes a change itself. Apply an accepted output to host state and feed the updated `items` back.
- A refused date or progress request emits its rejection output (`taskDateChangeRejectedEvent`, `taskProgressChangeRejectedEvent`) and no accepted-change output.
- The read-only binding is `readonly` (the `readOnly` signal exposes that alias); `disabled` suppresses interaction.
- `config` is required and supplies the id, title, start, end, optional progress and group accessors.
- Task `start`/`end` accept `Date`, epoch seconds or milliseconds, `yyyy-MM-dd` (local midnight) and other parseable strings; the vendor receives ISO instants, so pre-2001 dates render correctly.
- `GanttConfig.group(task)` switches the timeline to flat groups; the `parent` hierarchy applies only to the ungrouped tree.
- `[showTodayMarker]="false"` only hides the axis underline; the today tick date stays readable.
- `autoHeight` sizes the canvas to its visible rows; the fixed height remains the maximum and taller content scrolls inside.
- Empty copy inputs fall back to translated `component.gantt.*` values; a non-empty input overrides them, and `viewTypeLabels` overrides individual scale labels.
- The built-in task detail panel is a model-driven `ngx-decaf-crud-form` inside `ngx-decaf-offcanvas`; a projected `[ngx-decaf-gantt-task-detail]` renders after the built-in fields.
- Consumers of the `/gantt` entry install `@worktile/gantt`, `date-fns`, `@date-fns/tz` and `html2canvas`.

## Accessibility

**Built in:** Labelled region from `label` with the keyboard help as its description; focusable bars with button role, translated name, selected and busy state; roving-tabindex scale toolbar with `aria-pressed`; keyboard actions for select (`Enter`/`Space`), edit (`E`), move and resize (`Alt`+arrows), progress (`[`/`]`), scale keys (`Alt`+arrows) and close (`Escape`); one polite live region; status and alert semantics; the detail offcanvas moves focus inside and returns it to the bar; rejected values render in the field error slot with `role="alert"`, `aria-invalid` and `aria-describedby`.

**You must provide:** Meaningful task titles and dates through `config`, a `label` that names the board, translated overrides for the column and keyboard labels when the defaults do not fit, and host-side persistence that applies the emitted changes.

## API

<!-- api:start -->
### `ngx-decaf-gantt`

Class `DcfGanttComponent` · entry `@decaf-ts/for-angular/gantt`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `autoHeight` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `config` | `GanttConfig<T>` | — | yes |
| `disabled` | `boolean` | `false` | no |
| `draggable` | `boolean` | `true` | no |
| `emptyLabel` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `end` | `GanttDateInput \| null` | `null` | no |
| `error` | `string \| null` | `null` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `instanceId` | `string \| null` | `null` | no |
| `items` | `readonly T[]` | `[]` | no |
| `keyboardHelp` | `string` | `''` | no |
| `label` | `string` | `''` | no |
| `loading` | `boolean` | `false` | no |
| `loadingLabel` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `progressColumnLabel` | `string` | `''` | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `retryLabel` | `string` | `''` | no |
| `selectable` | `boolean` | `true` | no |
| `selectedId` | `string \| null` | `null` | no |
| `showHelp` | `boolean` | `true` | no |
| `showTodayLine` | `boolean` | `true` | no |
| `showTodayMarker` | `boolean` | `true` | no |
| `showToolbar` | `boolean` | `true` | no |
| `sideWidth` | `number` | `280` | no |
| `start` | `GanttDateInput \| null` | `null` | no |
| `taskColumnLabel` | `string` | `''` | no |
| `theme` | `Partial<IGanttTheme>` | — | no |
| `toolbarLabel` | `string` | `''` | no |
| `uid` | `string` | `'dcf-gantt-${generateRandomValue()}'` | no |
| `viewType` | `GanttViewScale` | `'week'` | no |
| `viewTypeLabels` | `Partial<Record<GanttViewScale, string>>` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `itemsChange` | `readonly T[]` |
| `localeChange` | `string` |
| `modelIssuesChangeEvent` | `readonly GanttModelIssue[]` |
| `refreshingChange` | `boolean` |
| `retryRequestedEvent` | `void` |
| `selectedIdChange` | `string \| null` |
| `taskDateChangeRejectedEvent` | `GanttTaskDateChangeRejectedEvent<T>` |
| `taskDateChangedEvent` | `GanttTaskDateChangeEvent<T>` |
| `taskEditRequestedEvent` | `GanttTaskSelectionEvent<T>` |
| `taskProgressChangeRejectedEvent` | `GanttTaskProgressChangeRejectedEvent<T>` |
| `taskProgressChangedEvent` | `GanttTaskProgressChangeEvent<T>` |
| `taskSelectedEvent` | `GanttTaskSelectionEvent<T>` |
| `viewTypeChange` | `GanttViewScale` |

<!-- api:end -->

## More

See the [component README](../../../src/gantt/components/gantt/README.md).
