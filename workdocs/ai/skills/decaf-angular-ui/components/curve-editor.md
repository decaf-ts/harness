---
components:
  - selector: ngx-decaf-curve-editor
    intent: Interactive ECharts curve editor with draggable control points and a two-way LaTeX formula.
    triggers: [editor de curva, curva com pontos arrastáveis, curve editor, ajustar curva no gráfico]
    notFor:
      - when: a read-only trend chart is enough
        use: ngx-decaf-line-chart
      - when: a static area chart in the ApexCharts look is needed
        use: ngx-decaf-apex-line-chart
---

# curve-editor

## Example

```html
<ngx-decaf-curve-editor
  [(points)]="points"
  [(formula)]="formula"
  interpolation="monotonic"
  [xRange]="[0, 10]"
  [yRange]="[0, 100]"
  [lockEndpoints]="true"
  [height]="360"
  (pointMovedEvent)="onPointMoved($event)"
  (curveChangedEvent)="sampled.set($event)"
/>
```

## Common mistakes

- `points` and `formula` are two-way models: writing `formula` samples it over `xRange` and replaces the points; writing `points` regenerates a generated formula.
- Dragging a handle emits `pointMovedEvent`; `pointAddedEvent` and `pointRemovedEvent` fire only from the imperative `addPoint`/`removePoint` methods, not from a canvas gesture.
- `curveChangedEvent` carries 121 sampled points, not the control points; `formulaToPoints` samples 21 points.
- With `lockEndpoints` true the first and last point are pinned to `xRange` and cannot be removed; interior points cannot cross their neighbours.
- A generated formula is regenerated when `interpolation`, `xRange` or `yRange` changes; a formula the caller supplied is kept.
- The compute engine is loaded lazily on the first non-empty formula evaluation.
- `echarts` is an optional peer loaded on demand (`await import()`); install it only in apps that use the ECharts components. Until it arrives nothing is drawn, `resize()` is a no-op and `curveChangedEvent` is not emitted; a failed load leaves the editor inert.

## Accessibility

**Built in:** the chart host is `role="img"` with the translated `component.curve_editor.chart_label`; colors resolve through `--dcf-*` token chains and follow the dark palette when `enableDarkMode` is on.
**You must provide:** a keyboard-operable way to change the curve (for example a formula input bound to `formula`), because the draggable handles are pointer-only; meaningful initial points or a valid formula.

## API

<!-- api:start -->
### `ngx-decaf-curve-editor`

Class `DcfCurveEditorComponent` · entry `@decaf-ts/for-angular/charts`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `formula` | `string` | `''` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `height` | `number` | `320` | no |
| `interpolation` | `CurveInterpolation` | `'monotonic'` | no |
| `locale` | `string` | `'en'` | no |
| `lockEndpoints` | `boolean` | `false` | no |
| `points` | `CurvePoint[]` | `[]` | no |
| `refreshing` | `boolean` | `false` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `xRange` | `[number, number]` | `[0, 1]` | no |
| `yRange` | `[number, number]` | `[0, 1]` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `curveChangedEvent` | `CurvePoint[]` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `formulaChange` | `string` |
| `formulaChangedEvent` | `string` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `interpolationChange` | `CurveInterpolation` |
| `localeChange` | `string` |
| `pointAddedEvent` | `CurvePoint` |
| `pointMovedEvent` | `CurveEditorPointEvent` |
| `pointRemovedEvent` | `CurvePoint` |
| `pointsChange` | `CurvePoint[]` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/charts/components/echarts/curve-editor/README.md).
