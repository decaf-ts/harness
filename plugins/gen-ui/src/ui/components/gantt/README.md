# DcfHarnessGenUiGanttComponent (`ngx-decaf-harness-gen-ui-gantt`)

Draws the `gantt` node of a generated block with the library Gantt (`ngx-decaf-gantt`), read-only.

```html
<ngx-decaf-harness-gen-ui-gantt [node]="node" [state]="state" />
```

| Input | |
|:--|:--|
| `node` | the `gantt` node |
| `state` | block state that sends the task actions |

- Rows and scale come from the pure `ganttRows` of `../../helpers/gantt-rows`.
- No toolbar, no visible help, height by rows (the library maximum, then inner scroll).
- Selecting a task with `action` sends `{ type: 'gantt', label, start, end, group? }`; a task without one shows its
  `hint` under the chart.
- With no row holding a valid date the library empty state shows.
- The library Gantt has no tone, no `now` marker and no own axis per group: `tone`, `now`, `nowLabel` and a group
  `axis` are accepted and not drawn.
