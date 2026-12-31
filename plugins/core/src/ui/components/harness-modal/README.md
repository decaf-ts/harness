# DcfHarnessModalComponent (`ngx-decaf-harness-modal`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

The shared frame of the harness dialogs: top-layer overlay, focus handling, Escape and Tab order
between stacked modals, header, body and footer regions, width presets, fullscreen and resize. The
caller owns the content and the `open` state. Exported from `@decaf-ts/harness-core/ui/common`. Its companion
`ngx-decaf-harness-modal-section` (`../harness-modal-section/README.md`) is a wrapping content block.

## Consumer API

```html
<ngx-decaf-harness-modal
  [(open)]="open"
  [title]="'my.title' | translate"
  size="large"
  [fullscreenToggle]="true"
  (closeEvent)="onDismissed()"
>
  <ngx-decaf-icon dcfModalTitleIcon name="folder" />
  <ngx-decaf-button dcfModalActions>...</ngx-decaf-button>
  <ngx-decaf-harness-modal-section>...</ngx-decaf-harness-modal-section>
  <div dcfModalFooter>...</div>
</ngx-decaf-harness-modal>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `open` | model, `false` | `true` renders the dialog; the modal writes `false` when the user closes it. |
| `title`, `description` | input | Text already translated. `title` is also the accessible name. An empty `description` renders nothing. |
| `titleClassName`, `contentClassName`, `className` | input | Extra classes for the `h2`, the body region and the dialog. |
| `size` | input, `"default"` | `small`, `default`, `large`, `xlarge`, `expand` or `full`. |
| `headless` | input, `false` | Default content alone in the dialog: no header, close button, body region, footer or handle. |
| `fullscreenToggle`, `resizable` | input, `false` | Header toggle and corner resize handle (drag, or arrow keys on it). No handle when headless, fullscreen or `size="full"`. |
| `maxHeight` | input, `"inherit"` | `"inherit"` limits the height by the `size` preset (its width × 1.2, never past the screen); `"auto"` grows with the content up to the screen. Fullscreen and a resize go past the limit. |
| `bodySize` | input, `"default"` | `"blank"` drops the body and side padding, so the content reaches the dialog edges (as the decaf card `blank` size); header and footer keep theirs. The content may shrink to the dialog, so one with its own scroll area scrolls inside itself; otherwise the body scrolls. |
| `backdropBlur` | input, `true` | Blur of the page behind the mask. |
| `shortcutModal` | input | Shortcut scope, written to `data-shortcut-modal`. |
| `closeLabel`, `expandLabel`, `collapseLabel` | input | Replace the translated button labels, as given. |
| `closeOnEscape` | input, `true` | Whether Escape closes the modal. `false` keeps it open on Escape (close button and mask click still close). |
| `closeEvent` | output | Once per user exit (close button, Escape, mask click). Not emitted when the caller sets `open` to `false` or destroys the modal. |
| `[dcfModalTitleIcon]`, `[dcfModalActions]`, `[dcfModalFooter]` | slot | Plain attributes, nothing to import. A `div` in `[dcfModalFooter]` with no class is transparent (`contents`): its buttons are the footer row's items, aligned to the end. |
| `[data-modal-autofocus]` | attribute | Marks the element focused on open; on a kit host its inner control is focused. |
| `uid`, `locale`, `refreshing`, `enableDarkMode` | `IDecafComponent` | Standard surface; the host toggles the dark palette class from `NgxMediaService`. |

## Behaviour contracts (do not regress)

- `role="dialog"`, `aria-modal="true"`, `aria-label` = `title`, `aria-describedby` = the description.
- The overlay is a `popover="manual"` element shown with `showPopover()` after render, so it sits in
  the top layer. Without the Popover API (jsdom) it stays a fixed overlay.
- `modal-layer-stack.ts` holds the open modals. Only the last one opened reacts to Escape and Tab.
  Destroying an open modal takes it off the stack.
- An `ion-modal` presented while the modal is open (`presentModalConfirm`) is made a
  `popover="manual"` too, so it paints above the overlay; Tab and Escape are left to it until
  `ionModalDidDismiss`.
- Escape is heard on the document, ignored when `defaultPrevented`, and default-prevented when used. With `[closeOnEscape]="false"` Escape is left alone and the modal stays open.
- Focus returns to the opener. When a lower modal closes first, the one above inherits its opener.
- A press that starts in the dialog and ends on the mask (text selection, resize drag) does not close.
- The body region and the footer row are absent from the DOM when nothing is projected in them. The
  component reads the projected nodes, so a caller `@if` around the footer works.
- Fullscreen and the dragged size reset on close. Fullscreen ignores both the preset and the drag.
- A drag ends when its handle leaves the DOM (fullscreen by keyboard, `size`, `resizable` or
  `headless` changed mid-drag), because the release never reaches it. The size reached is kept.
- The handle is a focusable `role="separator"`, the last Tab stop, named `harness.modal.resize`, with
  the width as its value and "width × height" as its text. Arrows resize by `theme.resizeStep`,
  Shift+arrow by `theme.resizeLargeStep`; keys with Alt, Ctrl or Meta are left to the browser.
- `modal-resize.ts` clamps a drag or a key press between `theme.minSize` and the overlay without its padding; the
  available space wins when it is smaller than the minimum.

## Gotchas

- `ngx-decaf-select` closes its list on Escape without `preventDefault`, so a modal with an open
  select also closes unless the caller handles the key (see `harness-new-workspace-dialog`).
- Projected content is created with the caller's view, even while the modal is closed, and keeps its
  state across a close and reopen. Wrap it in `@if (open)` to start fresh each time.
- Declare stacked modals as siblings. One nested in another's body loses its overlay when the outer
  one closes, but stays open on the stack.
- The dialog is centred, so while resizing the handle moves half the pointer distance.
- A resize sets both axes: on a dialog shorter than `theme.minSize`, the first key press or drag also
  raises its height to the minimum.

## Testids and translation keys

`modal-dialog`, `modal-header`, `modal-description`, `modal-controls`, `modal-fullscreen`,
`modal-close`, `modal-body`, `modal-footer`, `modal-resize-handle`.
Keys, owned by the app catalogue: `harness.modal.close`, `harness.modal.expand`,
`harness.modal.collapse`, `harness.modal.resize`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/core/src/ui/components/harness-modal*/**/*.spec.ts'
```

## When to use it

A large dialog with a header, body and footer regions, stacking, width presets, fullscreen and
resize. The caller owns the content and the `open` state.

## Words

janela, diálogo, modal, caixa de diálogo, dialog, large popup, modal with a form

## Not for

- A short confirm or alert: `presentModalConfirm` / `presentModalAlert` of the library.
- A tab in the right panel: the side-panel `@panel` contract.
- A content block inside the body: `ngx-decaf-harness-modal-section`.

## Example

```html
<ngx-decaf-harness-modal [(open)]="open" [title]="'settings.title' | translate" size="large" (closeEvent)="onClosed()">
  <ngx-decaf-harness-modal-section>...</ngx-decaf-harness-modal-section>
  <div dcfModalFooter>
    <ngx-decaf-button fill="outline" (clickEvent)="close()">Cancel</ngx-decaf-button>
    <ngx-decaf-button color="primary" (clickEvent)="save()">Save</ngx-decaf-button>
  </div>
</ngx-decaf-harness-modal>
```

## Common mistakes

- Projected content is created even while the modal is closed; wrap it in `@if (open)` to start
  fresh on each opening.
- Stacked modals must be siblings; a modal nested in another body loses its overlay when the
  outer one closes.
- An open `ngx-decaf-select` closes the modal on Escape unless the caller handles the key.
- A resize drag sets both width and height, and a drag ends if the handle leaves the DOM.
- A class on the `<div dcfModalFooter>` footer turns it into an ordinary box that must arrange its
  own buttons. Leave it with no class: the modal aligns the buttons to the end. Cancel goes first,
  the action last; a destructive action is `color="danger"` and last too.

## Accessibility

**Built in:** `role="dialog"`, `aria-modal="true"`, `aria-label` from `title`,
`aria-describedby` from `description`, focus moves in and returns to the opener, Tab stays inside,
Escape closes (unless `closeOnEscape` is false) and the resize handle is a focusable
`role="separator"` named `harness.modal.resize`. **You must provide:** a translated `title` that
names the dialog and meaningful text in the content and footer.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `backdropBlur` | `boolean` | `true` | no |
| `bodySize` | `"default" \| "blank"` | `"default"` | no |
| `className` | `string` | `""` | no |
| `closeDisabled` | `boolean` | `false` | no |
| `closeLabel` | `string \| undefined` | `undefined` | no |
| `closeOnEscape` | `boolean` | `true` | no |
| `collapseLabel` | `string \| undefined` | `undefined` | no |
| `contentClassName` | `string` | `""` | no |
| `description` | `string \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `expandLabel` | `string \| undefined` | `undefined` | no |
| `fullscreenToggle` | `boolean` | `false` | no |
| `headless` | `boolean` | `false` | no |
| `locale` | `string` | `""` | no |
| `maxHeight` | `"inherit" \| "auto"` | `"inherit"` | no |
| `open` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `resizable` | `boolean` | `false` | no |
| `shortcutModal` | `string \| undefined` | `undefined` | no |
| `size` | `HarnessModalSize` | `"default"` | no |
| `title` | `string` | `""` | no |
| `titleClassName` | `string` | `""` | no |
| `uid` | `string` | `'dcf-harness-modal-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `closeEvent` | `void` |
| `localeChange` | `string` |
| `openChange` | `boolean` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
