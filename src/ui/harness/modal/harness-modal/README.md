# DcfHarnessModalComponent (`ngx-decaf-harness-modal`)

Shared frame of the harness dialogs. The caller binds `[(open)]` and projects content.

## Behaviour contracts (do not regress)

- `role="dialog"`, `aria-modal="true"`, `aria-label` = `title`.
- The overlay is a `popover="manual"` element shown with `showPopover()` (top layer).
- Close button, Escape and a mask click close it and emit `closeEvent` once.
- `modal-layer-stack.ts` holds the open modals: only the last one opened reacts to Escape and Tab.
- Focus moves to `[data-modal-autofocus]` or the dialog, and returns to the opener on close.
