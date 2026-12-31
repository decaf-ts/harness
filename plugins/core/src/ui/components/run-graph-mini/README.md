# RunGraphMini (`ngx-decaf-harness-run-graph-mini`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Compact, read-only task-graph miniatures of the harness screens (`plugins/core/src/ui/components/run-graph-mini`, entry `@decaf-ts/harness-core/ui`). It renders a supplied `graph` or loads one for a `projectId`, narrows it to an optional `rootTaskId` subtree, lays it out through the unchanged `undrawn/graph-layout.ts` helpers, or draws a ready `drawing` without reading or laying out anything (the workflow canvas small map), and draws the result as an SVG. It never edits and never fetches anything else when a `drawing` is given.
Styling comes from `harnessRunGraphMiniTheme` (`theme.ts`); the component implements
`IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media service's dark
palette.

## Consumer API

```html
<ngx-decaf-harness-run-graph-mini
  [graph]="graph"             <!-- TaskGraphView | null; default null -->
  [projectId]="projectId"     <!-- project whose graph loads when no graph is supplied; default null -->
  [rootTaskId]="rootTaskId"   <!-- optional subtree root; default null -->
  [label]="label"             <!-- visible title override; default '' -->
  [drawing]="drawing"         <!-- GraphLayout | null; ready drawing, nothing read or laid out; default null -->
  [plain]="false"             <!-- no title, no text, no own border; blocks filled; default false -->
  [frame]="frame"             <!-- { x, y, width, height } | null in drawing measures; default null -->
  [marked]="marked"           <!-- id of the chosen block; default null -->
  (pointEvent)="onPoint($event)" <!-- { x, y } of a click or drag in drawing measures -->
  [className]="extra"         <!-- appended to the root slot -->
  [enableDarkMode]="true"     <!-- follows NgxMediaService.isDarkModeSignal() when true -->
></ngx-decaf-harness-run-graph-mini>
```

| Member | Default | Contract |
| --- | --- | --- |
| `graph` | `null` | Input; a supplied graph wins over loading and clears the error. |
| `projectId` | `null` | Input; passed to `HarnessUiApi.graph(projectId)` when no graph is supplied. |
| `rootTaskId` | `null` | Input; restricts the projection to the `decomposes` subtree, empty graph when absent. |
| `label` | `''` | Input; visible title and viewport `aria-label`; falls back to `harness.graph.miniTitle`. |
| `drawing` | `null` | Input; a ready `GraphLayout`. When present nothing is read from the server and nothing is laid out again; `plain` draws it without title, text or viewport border, with filled blocks (`plainNode`/`plainNodeMarked`) and `plainEdge`; root carries `aria-hidden="true"` and no focus. |
| `plain` | `false` | Input; plain drawing mode. |
| `frame` | `null` | Input; rectangle over the drawing (`data-slot="frame"`, slot `frame`). |
| `marked` | `null` | Input; id of the block rendered with `plainNodeMarked` (or `data-marked="true"` in the full view). |
| `pointEvent` | - | Output; `{ x, y }` of a click or of a pointer drag on the SVG, in drawing measures (the viewBox, respecting `preserveAspectRatio="xMidYMid meet"`). |
| `view` | `null` | Signal; last loaded graph. |
| `loading` | `false` | Signal; a graph read is in flight. |
| `error` | `null` | Signal; translated failure message. |
| `effectiveView` / `layout` | Computed | Subtree projection and its deterministic layout. |
| `summary` | Computed | Translated `{nodes} nodes, {edges} edges` line. |
| `load(projectId?)` | - | Reloads the graph through the API. |
| `uid` | Generated | `dcf-harness-run-graph-mini-<value>` instance id. |
| `locale` / `refreshing` | `''` / `false` | Shared `IDecafComponent` models. |
| `className` / `elementClass` | `''` / computed | Caller classes appended to the root theme slot. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Data flow

`drawing()` wins over everything and is drawn as it is; `graph()` wins over loading; otherwise the constructor effect calls `HarnessUiApi.graph(projectId)`. `effectiveView` applies `subtreeOf` for `rootTaskId`, `layout` is the ready drawing or `layoutGraph` (`plugins/core/src/ui/undrawn/graph-layout.ts`, a shared helper that must stay untouched) and `summary` interpolates `harness.graph.miniSummary`. Node titles longer than 18 characters are truncated with an ellipsis; the untouched title stays in the per-node `<title>`. In plain mode no `<title>`, text or viewport border is drawn; blocks are filled and the chosen block uses `plainNodeMarked`; the frame rectangle uses the `frame` slot. A click or pointer drag emits `pointEvent` with the point in drawing measures.

## Theme slots

`harnessRunGraphMiniTheme` has fifteen slots: `root`, `title`, `state`, `stateError`, `viewport`, `svg`, `edge`, `edgeDepends`, `node`, `nodeTitle`, `nodeStatus`, `plainNode`, `plainNodeMarked`, `plainEdge` and `frame`. The four plain slots are `plainNode: 'fill-gray-300 dark:fill-gray-600'`, `plainNodeMarked: 'fill-primary-500 dark:fill-primary-400'`, `plainEdge: 'fill-none stroke-gray-300 dark:stroke-gray-600'` and `frame: 'fill-primary-500/10 stroke-primary-500 stroke-2 dark:stroke-primary-400'`.

## i18n keys

| Key | Use |
| --- | --- |
| `harness.graph.miniTitle` | Default visible title and viewport label. |
| `harness.graph.miniSummary` | SVG accessible name (`{nodes}`, `{edges}`). |
| `harness.graph.loading` | Loading status line. |
| `harness.graph.empty` | Empty status line. |
| `harness.graph.status.<status>` | Per-node translated status. |

## data-testid contract (do not regress)

| testid | Element |
| --- | --- |
| `run-graph-mini` | Root section with `aria-busy`. |
| `run-graph-mini-title` | Visible `h2` title. |
| `run-graph-mini-state` | Loading and empty status line, `role="status"`. |
| `run-graph-mini-error` | Error line, `role="alert"`. |
| `run-graph-mini-viewport` | Focusable `role="group"` scroll viewport. |
| `run-graph-mini-svg` | `role="img"` SVG with the summary name. |

## Gotchas

- **The dark palette comes from the media service, not from CSS alone.** The
  `IDecafComponent` effect toggles `dcf-palette-dark` on the host; without it the `dark:`
  utilities never match.
- **The dash pattern is an attribute.** Tailwind has no `stroke-dasharray` utility, so the
  `depends` edge binds `[attr.stroke-dasharray]="'5 4'"` and the base edge binds `null`;
  the theme slots only pick the stroke colour.
- **`graph-layout.ts` is shared and byte-identical.** Node sizes, gaps and the 18-character
  wrap come from it; do not change the helper from this component.
- **Keep every data-testid, role and aria wiring.** The workspace-session page spec selects
  `run-graph-mini-svg` and its `title` nodes.
- **No off-palette hex and no `color-mix` literal.** Colours come from the Tailwind palette
  utilities in `theme.ts`, each with its `dark:` counterpart.

## Spec

```bash
npm run test:frontend -- '../../../plugins/core/src/ui/components/run-graph-mini/*.spec.ts'
```

`run-graph-mini.component.spec.ts` proves the loading/error/empty states, the supplied-graph precedence, the summary, the label override, the focusable viewport, the dash attributes, every theme slot through the DOM, the ready drawing without a server read, the plain slots and frame, the point output of click and drag, that no new input changes the old render, the `IDecafComponent` surface, the dark palette reaction and WCAG A/AA.
