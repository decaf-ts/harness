# GenuiGanttComponent (`ngx-decaf-genui-gantt`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `gantt` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
It draws a validated `GenuiGantt` node as clock (`HH:mm`), date (`YYYY-MM-DD`) or
datetime (`YYYY-MM-DD HH:mm`) bars, with progress overlays, milestones, collapsible
groups (each optionally carrying its own axis and now marker) and an optional root
"now" marker. The component takes its Tailwind class slots from `genuiGanttTheme`
(`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()` and follows the
media service's dark palette; its stylesheet keeps the host geometry, the cell/bar
container-query rules and compiles the entry's `_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-gantt [node]="node" [state]="state" />
```

| Member                                                                                                                                                                                                                                                                                                                                                                           | Default                       | Contract                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------- |
| `node`                                                                                                                                                                                                                                                                                                                                                                           | required                      | Input `GenuiNode` narrowed to `GenuiGantt`.                                       |
| `state`                                                                                                                                                                                                                                                                                                                                                                          | required                      | Input `GenuiBlockState`; task actions fire through `state.fire(action, payload)`. |
| `collapsed`                                                                                                                                                                                                                                                                                                                                                                      | `{}`                          | Public signal; group collapse keyed by row index.                                 |
| `scrolled`                                                                                                                                                                                                                                                                                                                                                                       | `false`                       | Public signal; whether the viewport is scrolled sideways.                         |
| `openTask`                                                                                                                                                                                                                                                                                                                                                                       | `null`                        | Public signal; key of the expanded detail.                                        |
| `hoveredTask`                                                                                                                                                                                                                                                                                                                                                                    | `null`                        | Public signal; key of the hovered task.                                           |
| `gantt`, `rows`, `rootAxis`, `rootNow`, `sharedAxis`, `view`                                                                                                                                                                                                                                                                                                                     | Computed                      | Node shape, rows, resolved axes, now position and the full template view model.   |
| `t(key, params?)`                                                                                                                                                                                                                                                                                                                                                                | -                             | Localizes a gen-ui chrome key.                                                    |
| `formatAxisRange`, `startPct`, `endPct`, `lengthPct`, `timeText`, `durationText`, `fullDurationText`, `barTag`, `nearEnd`, `canFitProgressInside`, `eventColor`, `ink`, `ariaLabel`, `taskKey`, `isOpen`, `isHovered`, `activate`, `hover`, `clearHover`, `toggleGroup`, `onScroll`, `isToday`, `dayColumnStyle`, `tickStyle`, `nowStyle`, `boardStyle`, `eventColorStyle`, `toneOf`, `fillClass`, `partialProgress`, `longTag`, `barClass`, `barBodyClass`, `groupClass`, `taskStyle`, `summaryStyle`, `rowKey` | -                             | Axis, geometry, accessible-name, style-map and interaction helpers.               |
| `className`                                                                                                                                                                                                                                                                                                                                                                      | `''`                          | Caller classes appended to the root slot.                                         |
| `uid`                                                                                                                                                                                                                                                                                                                                                                            | `dcf-genui-gantt-<generated>` | `IDecafComponent` instance id.                                                    |
| `locale`                                                                                                                                                                                                                                                                                                                                                                         | `''`                          | Shared `IDecafComponent` locale model.                                            |
| `refreshing`                                                                                                                                                                                                                                                                                                                                                                     | `false`                       | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode`                                                                                                                                                                                                                                                                                                                                                                 | `true`                        | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |
| `elementClass`                                                                                                                                                                                                                                                                                                                                                                   | Computed                      | Root slot plus caller classes.                                                    |

## Axis scales, day columns and groups

- The scale is detected per value and never mixed inside one axis. A date axis
  renders one inclusive day column per day (`dayColumns`) with weekend bands; a
  clock/datetime axis renders ruler ticks. `MAX_AXIS_TICKS` caps generation and a
  span the coarsest ladder step cannot fit degrades to a two-tick start/end axis.
- The root `axis` is optional: it is inferred from the rows, falling back to
  `00:00–24:00`. A group may carry its own `axis` and `now`/`nowLabel`; a group
  `now` is only valid together with a group `axis`.
- A group without a custom axis collapses into a summary bracket spanning its
  tasks (rendered when it has at least two tasks or when collapsed). A custom-axis
  group renders its own ruler instead and never a bracket.
- `isToday` highlights the day column holding the now marker; the root and each
  custom-axis group may render their own now dot (ruler) or now line (track).

## Milestones, progress and tooltip

- A `milestone` task renders the diamond `ngx-decaf-button` control instead of a bar; its
  label side flips to `start` when the marker is near the right edge (`nearEnd`).
- `progress` renders `data-partial-progress` plus a `barProgress` overlay below
  100 and a `✓` tag at 100. `canFitProgressInside` moves the label inside only
  when the filled segment is wide enough. Partial bars paint a tinted body with primary
  ink and a ring in the tone colour; they do not brighten on hover or focus
  (`barBodyPartial`), and the container-query rules choose between the inside and
  outside label.
- Task bar and milestone controls are focusable `ngx-decaf-button`s; the inner
  focusable button carries the `group` hook and the accent focus-visible ring, and the
  group toggle host fills the group heading (`w-full` on the host and its wrapper).
- Hover or an actionless click opens the `role="tooltip"` popover with the task
  label, group, range, full duration, progress and hint. A task with an `action`
  fires `state.fire(action, { type: 'gantt', label, start, end, group? })` and
  clears the open detail.

## Limits, colour and ink

- Rows are sliced to `GENUI_LIMITS.maxScheduleRows` and group items to
  `GENUI_LIMITS.maxScheduleItemsPerGroup`; an oversized payload is clamped.
- Model-supplied `color` values pass `safeScheduleColor`; an invalid value
  produces no `--event-color` and the default accent tone paints the bar.
- Tone fills, inks and partial tints are full state strings in `theme.ts`
  (`barBodyTones`, `fills`): light fills use the 700/500 tone steps with white ink and
  dark fills use the 400/500 steps with `dark:text-gray-950`, all passed through
  `contrast_checker.py` (>= 4.5:1 in both palettes).
- `ink()` computes WCAG relative luminance over a literal hex fill and returns
  `var(--dcf-color-contrast-black)` above the `0.179` threshold or
  `var(--dcf-color-contrast-white)` below it for the model-colour override (`--bar-ink`).
  Non-literal fills (tokens, functions) get no `--bar-ink` override and keep the
  `var(--dcf-color-contrast-white)` fallback in `barBodyCustom`.
  Never reintroduce a hex ink here (palette rule).

## Theme and data hook contract (do not regress)

`theme.ts` holds Tailwind class slots (palette utilities with `dark:` pairs); state and
tone variants are full replacement strings (`barBodyTones`, `fills`, `barBodyCustom`,
`chevronCollapsed`, `dayLabelWeekend`). The component stylesheet keeps the host geometry,
the cell/bar container-query rules (with the hook comment) and the dark palette mixin.
Stable data hooks: `data-genui-gantt` on the figure; `data-genui-schedule-track` and
`data-genui-schedule-event` (reused from the schedule family) on tracks and task controls;
`data-genui-gantt-task` (plus `data-child`), `data-genui-gantt-bar`,
`data-genui-gantt-milestone`, `data-genui-gantt-group-toggle`, `data-custom-axis`, and the
`data-slot` hooks `gantt-tick`, `gantt-day-label` (with `data-weekend`), `gantt-board`,
`gantt-bar-body`, `gantt-bar-progress`, `gantt-swatch`, `gantt-diamond`, `gantt-weekend`,
`gantt-guide`, `gantt-now-line`, `gantt-now-dot`, `gantt-summary-bracket`,
`gantt-group-count`, `gantt-empty` and `summary-now`.

| Slot group (`theme.ts`)                  | Element                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `root` / `header` / `title` / `summary*` | Figure root (`dcf-genui-gantt` hook), header, title, summary and now chip.     |
| `empty`                                  | Empty-state paragraph.                                                        |
| `shell` / `viewport` / `board`           | Scroll shell (scrolled shadow group), region and runtime-sized board.          |
| `axisRow` / `axisHeading` / `ruler*`     | Shared axis header, sticky heading, ruler and tick/day labels per state.       |
| `group*` / `chevron*` / `summaryBracket` | Group container (flush rule on the first group), headings and summary bracket. |
| `taskRow` / `taskCell*` / `swatch*`      | Task row grid, sticky cell (container hook) and tone swatch.                   |
| `track*` / `weekend` / `guide` / `now*`  | Track, weekend band, tick guides and now markers.                              |
| `bar*` / `fills` / `barBody*`            | Bar control (`data-genui-schedule-event`), body, progress fill and labels.     |
| `milestone*` / `diamond`                 | Milestone control and diamond.                                                 |
| `tooltip*`                               | Detail popover (`role="tooltip"`) and its pieces.                              |

Task controls carry the `--start`/`--length`/`--progress`/`--event-color`/`--bar-ink`
custom properties bound with `[ngStyle]`.

## i18n keys

Every visible string resolves through the existing `block.gantt.*` keys
(`block.gantt`, `tasks`, `empty`, `duration`, `days`, `taskCount`, `progress`,
`milestone`, `now`, `toggleGroup`, `clickAction`). No new key, no raw enum.

## Gotchas

- **Never rename the stable slots and data hooks.** The component spec, the palette spec
  and consumers select on the theme slots and the `data-genui-gantt*` /
  `data-genui-schedule-*` / `data-slot` hooks above.
- **Colours live in the palette utilities of `theme.ts`.** Every slot is a Tailwind class
  string with its `dark:` pair; a literal hex/rgb/oklch in a slot is a palette violation.
  The stylesheet keeps host geometry, the cell/bar container-query rules and
  `_genui-palette.scss`.
- **Date-axis ends are inclusive.** `endPct` adds one day for the date scale, so
  a task ending on the same day as it starts still has one column of width.
- **No `ChangeDetectionStrategy` is added** (program policy).
- **The chart does not read the backend.** `node` and `state` are caller
  supplied; nothing is fetched or persisted.

## Spec

```bash
npm run test:fast -- --include='**/genui-gantt*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-gantt.component.spec.ts` proves the clock/date/datetime axes, milestones
and progress, group collapse with the summary bracket, the custom-axis group, the
action payload, the colour allowlist and fallback, the limits, the empty state,
every theme slot through the DOM, the `IDecafComponent` surface and the dark
palette reaction.
