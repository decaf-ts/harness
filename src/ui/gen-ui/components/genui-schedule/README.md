# GenuiScheduleComponent (`ngx-decaf-genui-schedule`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `schedule` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
It draws a validated `GenuiSchedule` node as a week board (one column per row, the
default) or as a shared-clock timeline, packing overlapping events into tracks and
choosing clock ticks that do not collide. The component takes its Tailwind class slots from
`genuiScheduleTheme` (`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()`
and follows the media service's dark palette; its stylesheet keeps the host geometry, the
event container-query rules and compiles the entry's `_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-schedule [node]="node" [state]="state" />
```

| Member                                                                                                  | Default                          | Contract                                                                           |
| ------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| `node`                                                                                                  | required                         | Input `GenuiNode` narrowed to `GenuiSchedule`.                                     |
| `state`                                                                                                 | required                         | Input `GenuiBlockState`; event actions fire through `state.fire(action, payload)`. |
| `openEvent`                                                                                             | `null`                           | Public signal; key (`row:event`) of the expanded detail.                           |
| `hoveredEvent`                                                                                          | `null`                           | Public signal; key of the hovered event.                                           |
| `schedule`                                                                                              | Computed                         | The node narrowed to `GenuiSchedule`.                                              |
| `timeline`                                                                                              | Computed                         | Whether `view: "timeline"` is active.                                              |
| `axis`                                                                                                  | Computed                         | Clock bounds, span, ticks and interior guides.                                     |
| `rows`                                                                                                  | Computed                         | Rows with events positioned into non-overlapping tracks.                           |
| `columns`                                                                                               | Computed                         | Grid template columns matching each row's track count.                             |
| `isEmpty`                                                                                               | Computed                         | Whether there are no rows to draw.                                                 |
| `t(key, params?)`                                                                                       | -                                | Localizes a gen-ui chrome key.                                                     |
| `at`, `tickLabel`                                                                                       | -                                | Axis percentage and clock label helpers used by the template.                      |
| `eventColor`, `eventKey`, `toneOf`, `eventClass`, `eventStyle`, `tickClass`, `startPct`, `lengthPct`, `trackStart`, `trackWidth`, `showLabel`, `eventName` | -                                | Per-event geometry, validated colour, class/state selection and accessible name helpers. |
| `isOpen`, `isHovered`, `activate`, `hover`, `clearHover`                                                | -                                | Event interaction helpers.                                                         |
| `className`                                                                                             | `''`                             | Caller classes appended to the root slot.                                          |
| `uid`                                                                                                   | `dcf-genui-schedule-<generated>` | `IDecafComponent` instance id.                                                     |
| `locale`                                                                                                | `''`                             | Shared `IDecafComponent` locale model.                                             |
| `refreshing`                                                                                            | `false`                          | Shared `IDecafComponent` refresh model.                                            |
| `enableDarkMode`                                                                                        | `true`                           | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.  |
| `elementClass`                                                                                          | Computed                         | Root slot plus caller classes.                                                     |

## Week board, timeline and track packing

- Week mode draws one board column per row plus a sticky axis column; each grouped
  row is one column holding its events, and a bare row is a single-event column.
- Timeline mode draws every row as a lane on one shared clock, with a left heading
  column and the events positioned horizontally.
- `positionEvents` sorts events by start then by longest-first, assigns the first
  free track and gives every event in the cluster the cluster's track count, so
  overlapping events never collide. `columns` sizes each column from that count.

## Action versus detail

An event with an `action` fires
`state.fire(action, { type: 'schedule', label, start, end, group? })` and clears the
open detail. An event without an action toggles its tooltip (`role="tooltip"`) and
binds `aria-expanded`; events with an action do not bind `aria-expanded`.

## Limits and i18n

- Rows are sliced to `GENUI_LIMITS.maxScheduleRows` and group items to
  `GENUI_LIMITS.maxScheduleItemsPerGroup`; an oversized payload is clamped, never
  rejected.
- Model-supplied `color` values pass `safeScheduleColor`; an invalid value produces
  no `--event-color` and the default tone paints the event.
- Every visible string resolves through the existing `block.schedule.*` keys
  (`block.schedule`, `block.schedule.time`, `block.schedule.empty`). No new key.

## Theme and data hook contract (do not regress)

`theme.ts` holds Tailwind class slots (palette utilities with `dark:` pairs); week and
timeline views select complete view slots (`axisTimeline`, `rowTimeline`, `tickTimeline*`,
`eventTimeline`, `tooltipTimeline`, ...) so no two competing utilities meet on one element.
The component stylesheet keeps the host geometry, the event container-query rules and the
dark palette mixin. The short-event container rule (`max-height: 35px`) hides only the
labelled time line (`eventTime`); the standalone time line (`eventTimeOnly`) carries the
`dcf-genui-schedule-time-only` hook and is hidden only by the narrow-block rule
(`max-width: 6rem`). Stable data hooks: `data-genui-schedule` and `data-view`
(`week`/`timeline`) on the figure; `data-genui-schedule-track` on tracks;
`data-genui-schedule-event` on event controls; `data-slot` hooks for `schedule-title`,
`schedule-heading`, `schedule-tick`, `schedule-row` and `schedule-empty`.

| Slot group (`theme.ts`)                    | Element                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `root` / `title` / `empty`                 | Figure root (`dcf-genui-schedule` hook), figcaption title and empty state.  |
| `shell` / `viewport` / `board`             | Scroll shell, region and grid board.                                        |
| `axis*` / `ruler*` / `tick*` / `guide*`    | Clock axis, ruler, edge-pinned tick labels and position guides per view.    |
| `row*` / `heading*` / `track*`             | Row, sticky heading cell and event track per view.                          |
| `event*` / `tones` / `eventCustom`         | Event control (`border-s-2` tone or model colour), content, label, time/hint.|
| `tooltip*`                                 | Detail popover (`role="tooltip"`) and its time line.                        |

Event controls carry `data-tone` and the `--start`/`--length`/`--track*`/`--event-color`
custom properties bound with `[ngStyle]`; the event block is `ngx-decaf-button` with its
ARIA name and expanded state forwarded to the inner native button.

## Gotchas

- **Never rename the stable slots and data hooks.** The component spec, the palette spec
  and consumers select on the theme slots and `data-genui-schedule*` / `data-slot` hooks.
- **Colours live in the palette utilities of `theme.ts`.** Every slot is a Tailwind class
  string with its `dark:` pair; a literal hex/rgb/oklch in a slot is a palette violation.
  The stylesheet keeps host geometry, the event container-query rules and
  `_genui-palette.scss`.
- **The clock axis must be a clock axis.** Schedule events use `HH:mm` values; a date
  range belongs to the gantt renderer. `24:00` is accepted only as an end bound.
- **No `ChangeDetectionStrategy` is added** (program policy); the component relies on
  signal reads in the template.

## Spec

```bash
npm run test:fast -- --include='**/genui-schedule*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-schedule.component.spec.ts` proves the week board and timeline geometry, the
action payload and the actionless tooltip, the colour allowlist and fallback, the row
and item limits, the empty state, the block dispatch, every theme slot through the
DOM, the `IDecafComponent` surface and the dark palette reaction.
