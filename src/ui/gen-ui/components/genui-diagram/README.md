# GenuiDiagramComponent (`ngx-decaf-genui-diagram`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `diagram` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
It draws a validated `GenuiDiagram` node as an SVG architecture diagram: background zones,
routed connectors with optional labels, and node boxes with fitted label lines, sub lines and a
corner tag. Geometry is delegated to `layoutDiagram` (`src/gen-ui/diagram-layout.ts`). The
component takes its Tailwind class slots from `genuiDiagramTheme` (`theme.ts`), implements
`IDecafComponent`, carries `@Dynamic()` and follows the media service's dark palette; its
stylesheet keeps only the host geometry and compiles the entry's `_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-diagram [node]="node" />
```

| Member                                         | Default                         | Contract                                                                                                                    |
| ---------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `node`                                         | required                        | Input `GenuiNode`; the `diagram` payload.                                                                                   |
| `emptyText`                                    | Localized `diagram.empty`       | Public field rendered when there are no nodes.                                                                              |
| `title`                                        | `undefined`                     | Computed; the optional heading (figcaption) and the svg accessible name.                                                    |
| `variant`                                      | `'light'`                       | Computed; the `data-variant` attribute value.                                                                               |
| `layout`, `boxes`, `edges`, `viewBox`, `zones` | Computed                        | The `layoutDiagram` result, its boxes and routed edges, the viewBox string and the positioned zones.                        |
| `styleFor(type)`                               | -                               | Public method; resolves `{ fill, stroke }` palette utility classes for a category, defaulting unknown types to `backend`. |
| `paintClass(type)` / `edgeClass(kind)`         | -                               | Public helpers; join a category's fill/stroke classes or resolve the connector classes for an edge kind. |
| `className`                                    | `''`                            | Caller classes appended to the root slot.                                                                                   |
| `uid`                                          | `dcf-genui-diagram-<generated>` | `IDecafComponent` instance id.                                                                                              |
| `locale`                                       | `''`                            | Shared `IDecafComponent` locale model.                                                                                      |
| `refreshing`                                   | `false`                         | Shared `IDecafComponent` refresh model.                                                                                     |
| `enableDarkMode`                               | `true`                          | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                                           |
| `elementClass`                                 | Computed                        | Root slot plus caller classes.                                                                                              |

## Layout delegation

`layoutDiagram(nodes, edges)` owns every geometric decision: it fits each node to its text
(CJK/full-width aware), keeps explicit `x`/`y`/`w`/`h`, auto-places coordinate-less nodes without
overlap, and routes each connector around occupied boxes (straight or orthogonal with rounded
corners) with a label anchor on the longest segment. The component never computes a coordinate;
it only slices the payload, styles categories and renders the result.

## Category types and `styleFor`

Seven categories: `focal` (accent), `backend` (tint + accent), `store` (success), `external`
(warning), `input` (primary), `optional` (neutral) and `security` (danger). Every `styleFor`
entry is a pair of palette utility classes (`fill-*`/`stroke-*`) with `dark:` counterparts; a type
outside the map resolves exactly like `backend`. Node fills stay light pastel tints in both
palettes with dark ink; the focal node flips its label/sub/tag ink to the dark contrast step over
the accent fill.

## Variant, limits and i18n

- `variant` is a free-form model string rendered as `data-variant`; it defaults to `light` and
  does not change the palette by itself (the dark palette follows the media service).
- Nodes are sliced to `GENUI_LIMITS.maxDiagramNodes` (9), edges to `maxDiagramEdges` (12) and
  zones to `maxDiagramZones` (3); an oversized payload is clamped, never rejected.
- Zones render only when they declare explicit `x` and `y`; `w`/`h` default to 100/60.
- The only visible chrome string is the empty state, `diagram.empty`; the svg accessible name is
  the node title or the literal `diagram`.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-diagram` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`)  | Hook / data attribute      | Element                                                       |
| ------------------ | -------------------------- | ------------------------------------------------------------- |
| `root`             | `dcf-genui-diagram` + `data-slot="root"` | Figure root, joined with `className`; carries `data-variant`. |
| `title`            | `data-slot="title"`        | Optional `figcaption`.                                        |
| `empty`            | `data-slot="empty"`        | Localized empty-state paragraph.                              |
| `canvas`           | `data-slot="canvas"`       | SVG canvas surface.                                           |
| `zone` / `zoneLabel` | `data-slot="zone"`       | Background zone group (`rect` + `text`).                      |
| `edgeKinds` / `edgeLabel` | `data-slot="edge"`  | Routed connector (`data-kind`) and its label (`data-slot="edge-label"`). |
| `types` / `label*` / `sub*` / `tag*` | `data-slot="node"` | Node group (`data-type`) with label, sub and tag text.     |

Data hooks: `data-variant` (figure), `data-kind` (edge), `data-type` (node). The svg carries
`role="img"` with the title-based `aria-label`.

## Gotchas

- **Keep the root hook and the data attributes stable.** Specs and consumers select on
  `dcf-genui-diagram` and `data-slot` / `data-variant` / `data-kind` / `data-type`.
- **Colors live as palette utilities in `theme.ts`.** `styleFor(type)` returns the fill/stroke
  utility class strings with `dark:` pairs; a literal hex in the theme or component is a palette
  violation. The stylesheet keeps only host geometry and compiles `_genui-palette.scss`.
- **`styleFor`, `paintClass` and `edgeClass` stay public.** The template and the spec call them.
- **The diagram is not part of `GenuiModule`.** It is exported by the entry point and imported
  directly by `DcfHarnessGenUiNodeComponent`; adding it to the NgModule is an unrequested public API change.
- **No `ChangeDetectionStrategy` is added** (program policy). The renderer does not fetch,
  persist or seed anything; `node` is caller supplied.

## Spec

```bash
npm run test:fast -- --include='**/genui-diagram*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-diagram.component.spec.ts` proves the empty state and variant attribute, the svg accessible
name, zones, edges with their kinds and labels, every node category with label/sub/tag lines, the
`styleFor` palette utility classes and `backend` fallback, the render caps, every theme slot through
the DOM, the `IDecafComponent` surface, the dark palette reaction and the minimal host-geometry stylesheet.
`genui-palette.spec.ts` proves this component's compiled stylesheet defines all 12 dark
`--decaf-*` tokens under `.dcf-palette-dark` and none outside it.
