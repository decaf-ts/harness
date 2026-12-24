# DcfHarnessGenUiPopoverComponent (`ngx-decaf-harness-gen-ui-popover`)

Draws the `popover` node of Gen UI: a text that opens a panel with an explanation.

```html
<ngx-decaf-harness-gen-ui-popover label="Help" content="More about it" trigger="hover" placement="right" />
```

| Member | Default | Contract |
|:--|:--|:--|
| `label` | required | Text of the trigger and accessible name of the panel. |
| `content` | required | Text of the panel, plain. |
| `trigger` | `click` | `click`, or `hover`, which also opens by keyboard focus and by a tap. |
| `placement` | `top` | `top`, `right`, `bottom` or `left`, centred or with `-start` or `-end`. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | as in the sibling renderers | `IDecafComponent` surface. |

## Behaviour (do not regress)

- **Click:** the trigger opens and closes the panel; the focus goes into the panel.
- **Hover:** the panel opens under the pointer without taking the focus, and closes 150 ms after the pointer leaves the
  trigger and the panel. Opened by keyboard focus, it stays until the focus leaves. A click only opens, so that the tap of a
  touch screen does not close what its own focus opened.
- **Closing:** Escape, the close button, a click outside, or the focus going elsewhere. Escape closes only the last opened panel:
  the event goes no further. The focus returns to the trigger, unless the user has it out of the popover, as in the composer.
- **Placement** (`position.ts`): the asked side when the panel fits, else the opposite one; at the sides of a narrow screen,
  over or under. It stays 12 px inside the viewport, and a panel that fits nowhere is cut and scrolls.
- The panel follows its trigger on every frame while it is open: scroll inside shadow roots and text that streams above send
  no event.
- `open` is local and no input resets it, so the panel stays open while the answer streams.
- `aria-haspopup="dialog"`, `aria-expanded`, and `aria-controls` only while the panel exists.

Why not `dcfOverlayPanel` of the library: it opens only over and under its trigger, at its start or end; the schema has
twelve placements. The top layer comes from the same Popover API.

Hooks: `data-slot` `root`, `trigger`, `panel` (with `data-side`), `content` and `close`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/gen-ui/src/ui/components/popover/*.spec.ts'
```
