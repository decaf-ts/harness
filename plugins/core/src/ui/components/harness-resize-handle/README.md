# ShellResizeHandleComponent

`ngx-decaf-harness-resize-handle`: the bar between two regions that changes the size of one of them, by drag or by keyboard. Used by the shell's
right and footer regions, the panes of the right panel and the lower pane of the git diff preview.

Put it inside a `relative` region, on the edge it moves:

```html
<ngx-decaf-harness-resize-handle edge="end" [min]="200" [max]="600" [(value)]="width" (commitEvent)="save($event)" />
```

| Binding | Kind | Meaning |
|:--|:--|:--|
| `edge` | input | `start`, `end`, `top`, `bottom`, or `corner` (two axes) |
| `value` | model | size in pixels: width for `start`, `end` and `corner`, height for `top` and `bottom` |
| `min`, `max`, `step` | inputs | bounds, and the size of one key press (16) |
| `scale` | input | size change per pixel dragged (1); 2 for a centred region |
| `crossValue`, `crossMin`, `crossMax` | model, inputs | the height, only for `corner` |
| `label` | input | accessible name, already translated |
| `glow` | input | `start`/`end` only: a short soft primary glow on hover, drag and focus; it stays at the pointer height, in the middle without a pointer |
| `commitEvent` | output | the final size, once per drag or key press: save here, not on `value` |

Keyboard: the arrows of its axis step, Home and End go to the bounds. The change follows the edge: a handle on `end` or `bottom` grows its
region to the right or down, one on `start` or `top` to the left or up.

Spec: ``resize-handle.component.spec.ts`.

## When to use it

The bar between two regions that resizes one of them by drag or keyboard: shell regions, the panes
of the right panel and the diff preview. Place it inside a `relative` region, on the edge it moves.

## Words

redimensionar, divisor, barra de redimensionamento, puxador, resize, splitter, drag handle, resize bar

## Not for

- The split view of conversations: `DcfHarnessWorkspacesPanesComponent`.
- A scrollable box: native overflow or the library scroll utilities.
- A draggable dialog: the modal has its own resize.

## Example

```html
<ngx-decaf-harness-resize-handle edge="end" label="Resize" [min]="200" [max]="600" [(value)]="width" (commitEvent)="save($event)" />
```

## Common mistakes

- Save on `commitEvent`, not on `value`, so a drag stores once.
- Place the handle inside a `relative` parent on the edge it moves; a `corner` handle moves both axes.
- Use `[scale]="2"` for a centred region, since the handle moves half the pointer distance.
- Give `label` already translated text.
- The handle draws no mark: give its parent a border and `shellResizeBorder`. The handle must be a direct child.

## Accessibility

**Built in:** `role="separator"`, `tabindex="0"`, `aria-orientation`, `aria-valuenow`,
`aria-valuemin`, `aria-valuemax`, `aria-valuetext` for a corner handle and an `aria-label` from
`label`; the arrows step by `step`, Home and End go to the bounds. **You must
provide:** a translated `label` and its bounds (`min`, `max`).

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `crossMax` | `number` | `Number.MAX_SAFE_INTEGER` | no |
| `crossMin` | `number` | `0` | no |
| `crossValue` | `number` | `0` | no |
| `edge` | `ShellResizeEdge` | `"end"` | no |
| `glow` | `boolean` | `false` | no |
| `label` | `string` | `"Resize"` | no |
| `max` | `number` | `Number.MAX_SAFE_INTEGER` | no |
| `min` | `number` | `0` | no |
| `scale` | `number` | `1` | no |
| `step` | `number` | `16` | no |
| `value` | `number` | `0` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `commitEvent` | `number` |
| `crossValueChange` | `number` |
| `valueChange` | `number` |

<!-- api:end -->
