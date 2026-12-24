# DcfHarnessGenUiPlotComponent (`ngx-decaf-harness-gen-ui-plot`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `plot` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`). A `plot` node carries math-expression series; the component samples each expression in a sandboxed evaluator (`sampleExpr`, no engine and no network), projects the samples into an SVG box and paints line/area paths and scatter circles with an explicit color or the default token palette. No template or style is inline.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-plot [node]="node" />
```

| Member           | Default       | Contract                                                                                                            |
| ---------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `node`           | required      | Input `GenuiNode`; the `plot` payload (`series`, optional `xMin`/`xMax`/`yMin`/`yMax`, `title`).                    |
| `fallback`       | `plot.failed` | Public field; localized message when no series can be sampled.                                                      |
| `title`          | Computed      | `node.title`, rendered as `figcaption` and as the SVG accessible name.                                              |
| `series`         | Computed      | Rendered series: `label` (falls back to `expr`), `color`, `kind` (default `'line'`), `path` and projected `points`. |
| `uid`            | Generated     | `IDecafComponent` instance id, `dcf-genui-plot-<value>`.                                                            |
| `className`      | `''`          | Caller classes appended to the root slot.                                                                           |
| `elementClass`   | Computed      | Root slot plus caller classes.                                                                                      |
| `locale`         | `''`          | Shared `IDecafComponent` locale model.                                                                              |
| `refreshing`     | `false`       | Shared `IDecafComponent` refresh model.                                                                             |
| `enableDarkMode` | `true`        | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                                   |

## Sampling and projection (behavior contract)

- Default x bounds are `-2 * Math.PI` … `2 * Math.PI`; each expression is sampled into **160**
  points (`sampleExpr(expr, xMin, xMax, 160, params)`), with the series `params` bound by name.
- y bounds come from the node (`yMin`/`yMax`) or from the min/max of every sampled point; the
  span falls back to `1` when flat.
- Points project into x `0..100` and y `2..58`:
  `x = ((x - xMin) / (xMax - xMin || 1)) * 100` and `y = 58 - ((y - yMin) / span) * 56`.
- Paths are `M`/`L` commands with two decimals. An expression that does not compile, or a node
  with no sampleable series, renders the localized `plot.failed` fallback.

## Series kinds and colors

- `line` and `area` both render as open `fill="none"` SVG paths with `stroke-width="1.2"` and
  `vector-effect="non-scaling-stroke"`; `scatter` renders one `circle` (`r="0.7"`) per point.
  The area path stays open — do not fill it.
- Series colors paint through `[ngStyle]` bindings on the svg elements and the swatch so CSS
  `var()` token expressions resolve without `[style.*]` bindings.
- An explicit `entry.color` always wins.

## Accessibility

The `svg` carries `role="img"` and `[attr.aria-label]="title() ?? 'plot'"`; the visible title is
the `figcaption`. Keep both bindings — the story play asserts the `Waveforms` label.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-plot` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                               |
| ----------------- | --------------------- | ------------------------------------- |
| `root`            | `dcf-genui-plot` + `data-slot="root"` | Figure root, joined with `className`. |
| `chart`           | `data-slot="chart"`   | Chart SVG sizing and overflow.         |
| `title`           | `data-slot="title"`   | Optional figcaption title.             |
| `empty`           | `data-slot="empty"`   | Localized fallback paragraph.          |
| `legend`          | `data-slot="legend"`  | Legend `ul`.                           |
| `legendItem`      | `data-slot="legend-item"` | Legend row.                       |
| `swatch`          | `data-slot="swatch"`  | Legend color `span`.                   |

The component's presentation lives as palette utilities in `theme.ts` (muted step
`text-gray-600 dark:text-gray-400`, surfaces `bg-gray-50 dark:bg-white/[0.06]`), so the hosting
`DcfHarnessGenUiNodeComponent` stylesheet cannot interfere. Series colours stay in the component's palette
token chains and the stylesheet keeps only the dark chart-4 custom-property override plus the
palette mixin.

## Gotchas

- **Keep the root hook and `data-slot` attributes stable.** Consumers and specs select on
  `dcf-genui-plot` and the `data-slot` values.
- **Layout colours live as palette utilities in `theme.ts`; series colours stay in the token
  chains.** A literal hex in `theme.ts` is a palette violation; the component spec scans the
  stylesheet for literals and asserts the rendered series values.
- **`GENUI_LIMITS` caps are not applied here.** The current renderer does not clamp `series` or
  `params`; the schema/guard side owns the caps. Adding a clamp is a behavior change, not a port.
- **`genui.module.ts` does not list this component.** The entry export and `DcfHarnessGenUiNodeComponent`
  import are its consumers; `@Dynamic()` registers the tag for the engine registry.

## Spec

```bash
npm run test:fast -- --include='**/plot*.spec.ts'
```
