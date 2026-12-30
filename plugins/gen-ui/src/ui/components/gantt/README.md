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
- The scale of each chart comes from what it spans: its tasks together with the root `axis` (main chart) or with the
  axes of its groups (any other chart).
- No toolbar, no visible help, height by rows (the library maximum, then inner scroll).
- Selecting a task with `action` sends `{ type: 'gantt', label, start, end, group? }`; a task without one shows its
  `hint` under the chart.
- With no row holding a valid date the library empty state shows.
- `color` paints a task, else its `tone` does with the palette colour of that tone.
- One chart per time format (`HH:mm`, date, date and time): a group whose format differs from the main one is drawn
  apart, with its own scale, and named after its groups.
- `now`/`nowLabel` are text lines under the charts, `<label>: <instant>`; the today marks of the browser are then off
  (the library takes no authored instant).
- Dates spanning more than 100 years (`GENUI_LIMITS.maxGanttSpanYears`) show a message and mount no chart.
- So does a task date in `GENUI_LIMITS.ganttMisreadDays` (1966-10-24 to 2001-09-16): the library reads it as seconds
  and freezes the page (`BUG-24-12-2026-01-gantt-misreads-instants-before-september-2001`). Goes when it is fixed.
- And a task date before `GENUI_LIMITS.ganttMinDay` (0100-01-01): the library freezes or draws another century.
