---
components:
  - selector: ngx-decaf-dialog
    intent: Shared top-layer dialog frame with header, body and footer regions, focus handling, width presets, fullscreen and resize.
    triggers: [dialog frame, ngx-decaf-dialog, moldura de diálogo, diálogo top-layer]
    notFor:
      - when: a model-driven CRUD modal or confirmation is needed
        use: ngx-decaf-modal
      - when: a non-blocking side panel is needed
        use: ngx-decaf-offcanvas
      - when: a temporary notification is enough
        use: ngx-decaf-toast
---

# dialog

## Example

```html
<ngx-decaf-dialog
  [(open)]="open"
  [title]="'my.title' | translate"
  [description]="'my.description' | translate"
  size="large"
  [fullscreenToggle]="true"
  [resizable]="true"
  (closeEvent)="onDismissed()"
>
  <ngx-decaf-icon dcfDialogTitleIcon name="folder" />
  <ngx-decaf-button dcfDialogActions fill="clear" ariaLabel="Help">?</ngx-decaf-button>
  <p>Body content</p>
  <div dcfDialogFooter>
    <ngx-decaf-button fill="clear" (clickEvent)="open.set(false)">Cancel</ngx-decaf-button>
    <ngx-decaf-button fill="solid" color="primary" (clickEvent)="save()">Save</ngx-decaf-button>
  </div>
</ngx-decaf-dialog>
```

The caller owns the content and the `open` model; the dialog renders nothing while closed.

## Common mistakes

- Setting `open` to `false` from code does not emit `closeEvent`; only the user exits (close button, Escape, mask click) do. Reset caller state in the same place you flip `open`.
- The body region and footer row are absent from the DOM when nothing is projected into them; a caller `@if` around `[dcfDialogFooter]` works, but an empty `<div dcfDialogFooter>` still renders the footer row.
- A `div` in `[dcfDialogFooter]` with a class of its own arranges its own buttons; leave it without a class so the footer row aligns and wraps its items to the end.
- Stacked dialogs must be siblings. One nested inside another dialog's body loses its overlay when the outer one closes, but stays on the dialog stack.
- `ngx-decaf-select` and `ngx-decaf-multi-select` default-prevent the Escape that closes their open panel, so the dialog stays open. Any other projected control that uses Escape must call `preventDefault` too, or the dialog closes with it.
- With `closeOnEscape` off, Escape is left alone and the dialog stays open; with `closeDisabled` on, the close button is disabled and Escape and mask clicks are ignored while a caller action runs.
- Projected content is created with the caller's view even while the dialog is closed and keeps its state across a close and reopen; wrap it in `@if (open)` to start fresh each time.
- The dialog is centred, so while resizing the handle moves half the pointer distance; a resize sets both axes, so a dialog shorter than `theme.minSize` is raised to the minimum height on the first key press or drag.
- Opening and closing are animated through `dcfAnimation` (host `slide-bottom`, surface `animation` preset `slide-bottom`/`fade`/`scale`, `fast` in (0.15s), `animationLeaveSpeed` `slow` out (0.25s)); content you remove together with `open = false` disappears before the exit ends unless it has its own `animate.leave` covering the 0.25s leave.
- `maxHeight` defaults to `"inherit"`: the dialog caps at the `size` preset's width × 1.2 (theme `heightCap`); `"auto"` grows to the screen (`uncapped`), as do fullscreen and a resize. `bodySize="blank"` drops the dialog and body padding (`framedBlank`/`bodyBlank`) so content reaches the edges while header and footer keep theirs.
- The dialog never imports `ion-modal`: an `ion-modal` presented meanwhile (`presentModalConfirm`) is lifted above the overlay and owns Tab and Escape until dismissed.

## Accessibility

**Built in:** `role="dialog"` with `aria-modal="true"`, `aria-label` from `title` and `aria-describedby` pointing at the description; focus moves to `[data-dialog-autofocus]` (or its first focusable control) and returns to the opener on close; Tab and Shift+Tab wrap inside the topmost dialog; Escape closes unless an inner control handled it or `closeOnEscape` is off; the close and fullscreen buttons carry translated or caller labels and `aria-pressed`; the resize handle is a named, focusable `role="separator"` with `aria-valuenow`/`aria-valuemin`/`aria-valuemax`/`aria-valuetext` and arrow-key resizing.

**You must provide:** translated `title` (the accessible name), translated `description` when present, a translated `closeLabel`/`expandLabel`/`collapseLabel` when the defaults are not wanted, an accessible name on any icon-only action projected in `[dcfDialogActions]`, and `data-dialog-autofocus` on the first control the user should reach. See the component README for the full contract.

## API

<!-- api:start -->
### `ngx-decaf-dialog`

Class `DcfDialogComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animation` | `DialogAnimation` | `DIALOG_DEFAULT_ANIMATION` | no |
| `backdropBlur` | `boolean` | `true` | no |
| `bodySize` | `'default' \| 'blank'` | `'default'` | no |
| `className` | `string` | `''` | no |
| `closeDisabled` | `boolean` | `false` | no |
| `closeLabel` | `string \| undefined` | `undefined` | no |
| `closeOnEscape` | `boolean` | `true` | no |
| `collapseLabel` | `string \| undefined` | `undefined` | no |
| `contentClassName` | `string` | `''` | no |
| `description` | `string \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `expandLabel` | `string \| undefined` | `undefined` | no |
| `fullscreenToggle` | `boolean` | `false` | no |
| `headless` | `boolean` | `false` | no |
| `locale` | `string` | `''` | no |
| `maxHeight` | `'inherit' \| 'auto'` | `'inherit'` | no |
| `open` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `resizable` | `boolean` | `false` | no |
| `shortcutModal` | `string \| undefined` | `undefined` | no |
| `size` | `DialogSize` | `'default'` | no |
| `theme` | `Partial<IDialogTheme>` | — | no |
| `title` | `string` | `''` | no |
| `titleClassName` | `string` | `''` | no |
| `uid` | `string` | `'dcf-dialog-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `closeEvent` | `void` |
| `localeChange` | `string` |
| `openChange` | `boolean` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
