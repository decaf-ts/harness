# DcfHarnessGenUiNodeComponent (`ngx-decaf-harness-gen-ui-node`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The single renderer switch of the genui plugin (`plugins/gen-ui/src/ui`, `@decaf-ts/harness-genui/ui`).
It switches on `node.type` across the whole whitelisted GenUI vocabulary — text, layout, card,
callout, badge, hero, charts, tables, fields, choices, quiz, submit and the engine delegations — and
recurses into child nodes up to `GENUI_LIMITS.maxDepth`. It reads conditions and field values from
the caller-owned `GenuiBlockState`, applies `safeHref`/`safeMediaSrc` to links and media, and fires
model-defined actions through `state.fire`. The component takes its Tailwind class slots from
`genuiNodeTheme` (`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()` and follows the
media service's dark palette; its stylesheet keeps only the `:host` geometry.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-node
  [node]="node"     <!-- required GenuiNode -->
  [state]="state"   <!-- required GenuiBlockState -->
  [depth]="0"       <!-- number; default 0 -->
/>
```

| Member            | Default   | Contract                                                                          |
| ----------------- | --------- | --------------------------------------------------------------------------------- |
| `node`            | -         | Required input; the node to render.                                               |
| `state`           | -         | Required input; the shared block state (fields, answers, multi-answers, locked).  |
| `depth`           | `0`       | Input; current nesting depth, compared against `GENUI_LIMITS.maxDepth`.           |
| `tabIndex`        | `0`       | Signal; active tab/radio index.                                                   |
| `quizChoice`      | `null`    | Signal; selected quiz option index.                                               |
| `grade`           | `null`    | Signal; local quiz grade after submission.                                        |
| `selectedChoices` | `[]`      | Signal; ungrouped choices selection.                                              |
| `openPanels`      | `Set()`   | Signal; open accordion/detail panels by index.                                    |
| `copied`          | `null`    | Signal; key of the most recently copied value.                                    |
| `localRadio`      | `null`    | Signal; ungrouped radio selection.                                                |
| `chartFailed` | `false` | Signal; the chart or ring of the node failed to load or draw and shows `chart.failed`. |
| `chartRows`, `chartColors`, `chartConfig`, `ringRows` | Computed | Inputs of the Apex charts of the node. Series colours are given when the spec colours a datum (`chart-view`, `markColors`); `chartKeys` lists the point colours of a line. With `series` the rows are one by category and series. |
| `uid`             | Generated | `dcf-genui-node-<random>` `IDecafComponent` instance id.                          |
| `className`       | `''`      | Caller classes appended to the root slot.                                         |
| `elementClass`    | Computed  | Root slot plus caller classes, bound on the root `div`.                           |
| `locale`          | `''`      | Shared `IDecafComponent` locale model.                                            |
| `refreshing`      | `false`   | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode`  | `true`    | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

Helpers, grouped by concern: localization (`t`); node inspection (`asNode`, `n`, `children`,
`listItems`, `listText`, `isNodeItem`); conditions (`visible`, `enabled`, `gated`, `withinDepth`);
actions, fields and control ids (`fieldId`, `fire`, `fieldValue`, `numericValue`, `onText`,
`onNumber`, `onSelect`, `onSegmented`, `onToggle`, `onSwitch`, `onRadio`); choices
(`isGroupedMulti`, `hasGroup`, `selectedChoiceLabels`, `selectedChoiceCount`, `toggleChoice`,
`isChosen`, `submittedChoices`, `answerValue`, `selectRadio`, `isLocalRadio`, `chooseLocal`,
`defaultSelected`); panels (`togglePanel`, `isPanelOpen`); tabs (`tabItems`); library-primitive
tone mapping (`calloutColor`, `badgeColor`); links and media (`safeUrl`, `href`, `onLink`);
control values and names (`selectOptions`, `selectValue`, `selectPlaceholder`, `radioOptions`,
`radioValue`, `radioName`, `dateKey`, `dateLabel`, `sliderValue`); class helpers (`textClass`,
`rowClass`, `cardClass`, `statValueClass`, `arrowShaftClass`,
`blockCellClass`, `tableWrapClass`, `stepDotClass`, `quizOptionClass`, `quizResultToneClass`,
`choiceItemClass`, `buttonClass`, `nodeButtonClass`, `segmentedOptionClass`, `segmentedActive`,
`compareClass`); presentation (`initials`, `sparkPoints`, `sparkArea`, `chartData`,
`tableRows`, `tableColumnNum`, `tableCellClass`, `cellText`,
`tableSortState`, `tableAriaSort`, `tableSortMark`, `tableSortButtonClass`, `toggleTableSort`,
`tableSections`, `toggleTableGroup`, `tableGroupLabel`, `detailNodes`, `tableDetailOpen`,
`toggleTableDetail`, `tableDetailLabel`,
`cellBar`, `cellSpark`, `tableTotal`, `copy`, `tableMarkdown`, `tableCsv`, `answerOption`,
`gradeQuiz`, `answeredCount`, `canSubmit`, `submit`, `resetPaper`, `stepState`, `stringify`,
`blockCellText`, `blockCellSub`, `blockCellTone`, `blockCellColor`,
`blockRows`).

## Behavior contracts (do not weaken)

- **Visibility and enablement:** a node whose `when` is unmet renders nothing; a node whose
  `enableWhen` is unmet still renders but is gated — the reason line shows and the root carries
  `inert` and `aria-disabled="true"`.
- **Depth:** child nodes render at `depth + 1`; nothing renders past `GENUI_LIMITS.maxDepth`.
- **Tables:** rows are capped at `GENUI_LIMITS.maxTableRows`. Table body rows and cells carry
  `hover:bg-gray-50 dark:hover:bg-white/5` (from `TABLE_CELL_BASE` and the body `<tr>`), so a
  hovered row paints a token background in both palettes. An empty cell (`null`, `""` or missing)
  stays an empty cell in its own column; the guard keeps `null` cells as empty strings so the cells
  after them never shift.
- **Table sort:** every header cell holds an `ngx-decaf-button` (unstyled, native `<button>` inside); a click cycles
  ascending, descending, then none, and the `<th>` carries `aria-sort` (`ascending`, `descending` or
  `none`) for the active sort, with `▲` / `▼` on the sorted header and an idle marker otherwise.
  Numbers compare by value (`1,234`, `1 234` (spaces, no-break spaces and full-width commas are
  stripped before the reader; an ASCII comma stays so money keeps its decimal comma), `1.2k`, `3M`,
  `2b`, `3.5万`, `2亿`, `0.3%`, money and computed cells; money goes through `numericCell` /
  `moneyCell`, one reader), text compares through the component locale (`locale` input, else the
  GenUI service locale), and empty cells always sort last in both directions. Numbers come before
  text; equal values keep their order.
- **Table `sortField`:** names a column (the `select`/`input` field value, else its preset) sorted
  ascending when no header was clicked; a click on a header wins over it, and clearing the click
  cycle returns to the `sortField` column.
- **Table `details`:** `details[i]` belongs to the original row `i`, not to its place after a filter
  or a sort. A row with detail shows a first-column `ngx-decaf-button` with `aria-expanded`
  and an accessible label (`Show` / `Hide details for {label}`); an open detail renders its nodes
  in a full-width row under it. Rows with `null` or empty details get no toggle. Sort, folds and
  open details survive rows streaming into the same table.
- **Table `group`:** with `types[0] === "group"`, a row whose first cell is filled and whose other
  cells are empty is a group heading over the rows after it; rows before the first heading keep a
  standalone section. The heading spans every column, is an `ngx-decaf-button` with
  `aria-expanded` (fold/unfold), its label, a chevron and the child count. A sort sorts the rows
  inside each group; group heading rows stay in place and are left out of the total.
- **Table column alignment (`tableColumnNum`):** header, values and total share one rule. A declared
  `num` or `delta` type is numeric (right-aligned); any other declared type (`text`, `badge`, `bar`,
  `ring`, `spark`, `index`, `group`) is left-aligned. A column with no declared type is numeric when it
  has at least one non-empty cell and every non-empty cell is numeric (`numericCell`); currency cells
  count as numeric, empty cells are ignored and a column with only empty cells stays left-aligned.
  The decision is taken once for the whole column from every row before any `filter` hides rows,
  never cell by cell and never from the visible rows alone; every cell of a numeric column, including
  an empty one, aligns right.
- **Table `index` column:** an `index` typed cell shows the row number (`1`, `2`, `3`), counted over the
  rows as shown, so a filtered, sorted or folded table renumbers its visible rows from 1.
- **Table total (`tableTotal`):** money cells (`R$ 1.000`, `$1,000.50`, `1.000,50 €`, `USD 10`,
  `BRL 1.000,50`, `(R$ 10)`, `$1.2M`, `1 000,50 €`) are summed and
  the total keeps the column's currency symbol or ISO 4217 code, prefix/suffix spacing,
  thousands/decimal separators and fraction digits. A column with text, a percentage, mixed currencies or formats, or any cell it
  cannot read has an empty total, never 0; plain numbers and computed cells sum as before, empty
  cells are ignored. A single `.` or `,` followed by exactly three digits is a thousands separator
  (`1.000` = 1000) unless the whole part is zero or has a leading zero (`$0.125` = 0.125); otherwise
  a single separator is decimal. Spaces group thousands (`1 000,50`). Parentheses around the cell
  make it negative; a `k`/`M`/`B` suffix scales the value. A cell without separators has an open
  format: the column takes the format of the cells that have separators and guesses it only when
  none has. A total that rounds to zero carries no minus sign. Plain strings without a currency
  symbol or ISO code keep `numericCell`'s rules (comma stripped, dot decimal).
- **Sanitizers:** links go through `safeHref`, media through `safeMediaSrc`; rejected values render
  the localized failure line.
- **Submit:** the persisted payload excludes secret (`inputType: "password"`) field ids; a grouped
  radio/choice question is gradeable only as a single choice.
- **Quiz:** grading is local (`gradeQuiz`), never persisted.
- **Charts:** a non-empty `series` wins over `data` and draws grouped bars, stacked ones with `stacked`, or one line by
  series (`seriesRows` of `chart-view`). Series may have different categories: they are merged in order and a missing
  value is a gap, never a zero. Colour: the one of the series, else of its place in `palette`, else the kit, with three more
  tokens for the sixth to the eighth series. Bars always show the legend, lines from two on. One line has the area under it,
  several have not. A point with a gap at both sides has no line and no marker, so it is listed under the chart
  (`chartKeys`). A donut reads only `data`. With only `data`, `palette` gives a colour by slice, and its first one to the bars
  or the line. The table for screen readers is the one of the library: it stops at 200 rows and its caption says so.
- **Filter:** `filter` of a chart, a table or a list names a field of the block; a control with a preset filters from the start. Only what has its text stays: a category, a
  row (`filterColumn` for one column) or an entry. The total and the copy of a table follow it; tables and lists say how
  many are left in a `role="status"` line.
- **Copy:** the Markdown and CSV buttons copy the rows as displayed: filtered, sorted, group headings
  included, folded group children left out; an `index` column copies the row number shown on screen.
  The upstream table copies its original rows (unfiltered, unsorted); this port copies what the
  reader sees.
- **Icons:** the `icon` node goes to `ngx-decaf-harness-gen-ui-icon`; `button.icon` and `badge.icon` are a text or an
  emoji drawn before the label and hidden from assistive technology.
- **Unknown type:** renders the localized `block.fallback` message carrying the type.

## Library primitives (do not re-implement)

The node reuses the published library components instead of bespoke markup:

| Node      | Library component                                                                                                          | Tone mapping                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `callout` | `ngx-decaf-alert` (`closable`/`animated` off, `borders` on)                                                                | `info`/`success`/`warning`/`error` → `info`/`success`/`warning`/`danger`; `data-tone` keeps the authored tone on the host.   |
| `badge`   | `ngx-decaf-badge` (light fill, small size)                                                                                 | `accent`/`success`/`warn`/`danger` → `primary`/`success`/`warning`/`error`; `data-tone` keeps the authored tone on the host. |
| `card`, `entity-card` | `ngx-decaf-card` (`size="small"`, title padding `p-3` through `theme`) | tone, `flat` and `accent` through `className` |
| `progress` | `ngx-decaf-progress` (bar), `ngx-decaf-apex-radial-chart` (ring) | - |
| `chart`   | `ngx-decaf-apex-bar-chart`, `-line-chart`, `-pie-chart` | - |
| `code`, `json`, `copy` text | `ngx-decaf-harness-chat-code-block` (core) | - |
| `diff`    | `ngx-decaf-harness-git-artifact-diff` (core, with header) | - |
| `tabs`    | `ngx-decaf-tab` (one items entry per authored `label`; the authored node tree of the active tab is projected as the panel) | -                                                                                                                            |

The tab titles go through the translation pipe, which returns the authored label unchanged when no
key exists; the tab component owns the `role="tablist"`/`role="tab"`/`role="tabpanel"` markup and
the keyboard navigation.

The alert and badge hosts carry no styling of their own; the look comes from the library theme.
Every native control the node renders is a library component too: `ngx-decaf-button` (node,
choices, quiz, submit, copy, table export, table sort, group and row-detail toggles and entity-card actions), `ngx-decaf-input`/
`ngx-decaf-password-field` (input and typed date nodes), `ngx-decaf-text-area`
(textarea/editor), `ngx-decaf-select` (select), `ngx-decaf-checkbox` (checkbox and switcher),
`ngx-decaf-radio` (radio), `ngx-decaf-range` (slider), `ngx-decaf-image` (image, image-group,
compare and entity card) and `ngx-decaf-label` (accessible date-picker labels). The tab panel
body stacks through the `theme.tabsPanel` utility slot.

The charts, code blocks and diffs are inside `@defer`: a test that mounts the node calls
`TestBed.compileComponents()` and waits for `whenStable()` before it looks for them.

The rows of `choices` and `quiz` take the option classes of the terminal look
(`ui/helpers/terminal-classes.ts`).

## Class hook contract (do not regress)

| Hook                         | Element                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `dcf-genui-node` class       | Root `div`, joined with `className`; carries the gated state and the a11y bindings. |
| `data-testid="genui-node"`   | Root `div` (observability and specs).                                               |
| `data-testid="genui-node-gate"` | Gated-node reason line.                                                          |
| `data-testid="genui-fallback"` | Unknown-type fallback line.                                                       |

The per-type elements expose `data-testid` hooks (`genui-text`, `genui-card`,
`genui-card-eyebrow`, `genui-card-body`, `genui-row`, `genui-grid`,
`genui-grid-cell`, `genui-table`, `genui-steps`, `genui-keyvalue`, `genui-timeline`,
`genui-quiz`, `genui-button`, `genui-submit`, etc.) instead of CSS class hooks. The root keeps
`data-gated` and `data-genui-type`; every visual rule lives in `theme.ts` as Tailwind utilities
with `dark:` pairs.

## Gotchas

- **The root keeps `data-genui-type`.** Observability and specs depend on it; it is not styling.
- **State travels through `data-*` and ARIA.** Gated nodes carry `data-gated`, `inert` and
  `aria-disabled`; steps carry `data-state`; quiz states use `aria-pressed` and the result tone.
- **Colors live in `theme.ts`.** Every colour comes from the library palette with its `dark:`
  pair in the same class string; the `.scss` keeps only `:host` geometry. A literal hex is a palette violation.
- **Engine nodes stay lazy.** `diagram`/`mermaid`/`scene3d`/`map`/`plot` delegate through
  their own components and lazy asset loaders, and the library ones are deferred; `echart` goes to the chart component, which defers its own; the node never loads an engine itself.
- **The dark palette comes from the media service.** The `IDecafComponent` effect toggles
  `dcf-palette-dark` on the host; the dark utilities react to it.

## Spec

```bash
npm run test:fast -- --include='**/node.component.spec.ts'
```

`node.component.spec.ts` proves the grouped-choices and `stepState` helpers, the text render,
the card recursion, the gate line and `aria-disabled`/`data-gated`, the unknown-type fallback, the
root/gate/fallback hooks through the DOM, the `IDecafComponent` surface and uid default, the
caller-class merge, the dark palette reaction and the engine registration.
