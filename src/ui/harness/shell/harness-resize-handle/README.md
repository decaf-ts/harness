# ShellResizeHandleComponent

`app-shell-resize-handle`: the bar between two regions that changes the size of one of them, by drag or by keyboard. Used by the shell's
right and footer regions, the panes of the right panel and the lower pane of the git diff preview.

Put it inside a `relative` region, on the edge it moves:

```html
<app-shell-resize-handle edge="end" [min]="200" [max]="600" [(value)]="width" (commitEvent)="save($event)" />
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

Spec: `src/frontend/src/app/components/shell/resize-handle/resize-handle.component.spec.ts`, beside the entry the shell imports it from.
