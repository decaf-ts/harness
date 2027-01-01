# Prompt Studio variant bar (`ngx-decaf-harness-prompt-studio-variant-bar`)

One chip per variant of a block: active chip marked, `(vN)` when the head version is above 1, a
per-chip menu (History until spec 4, Rename, Clear, Duplicate, Delete) and `+` to add a variant.

## Consumer API

- Inputs: `block` (required), `versions` (head version by variant id), `disabled`, plus the
  component contract inputs.
- Outputs: `selectEvent` (variant id), `addEvent`, `renameEvent` `{ variantId, name }`, `clearEvent`
  (variant id), `duplicateEvent` (variant id), `deleteEvent` (variant id).

## Behaviour contracts

- An unnamed variant is numbered by its place (`Variant N`); renaming opens a small modal.
- Delete is disabled while the block has one variant; History is disabled until spec 4.
- The menu emits its close before its select, so the component remembers the variant opened last.

## Contract spec

`variant-bar.component.spec.ts` proves C14, C15, C16, C17, C19, C20 and C25. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'`.

- The active chip uses the accent-weak token (`bg-[var(--dcf-harness-accent-weak)]`) in light and
  dark, never the opaque `--dcf-harness-color-primary-tint` surface.
