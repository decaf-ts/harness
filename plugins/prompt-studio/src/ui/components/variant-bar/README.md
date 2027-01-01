# Prompt Studio variant bar (`ngx-decaf-harness-prompt-studio-variant-bar`)

One chip per variant of a block: active chip marked, `(vN)` when the head version is above 1, a
per-chip menu (History, Rename, Clear, Duplicate, Delete), `+` to add a variant and, under every
chip, the rating bar of its ref id split by grade share (archived completions included).

## Consumer API

- Inputs: `block` (required), `versions` (head version by variant id), `ratings`
  (`PromptStudioRatingCounts` by ref id, default `{}`), `disabled`, plus the component contract
  inputs.
- Outputs: `selectEvent` (variant id), `addEvent`, `renameEvent` `{ variantId, name }`, `clearEvent`
  (variant id), `duplicateEvent` (variant id), `deleteEvent` (variant id).

## Behaviour contracts

- An unnamed variant is numbered by its place (`Variant N`); renaming opens a small modal.
- Delete is disabled while the block has one variant; History opens
  `ngx-decaf-harness-prompt-studio-version-history` for that variant (spec 4).
- The menu emits its close before its select, so the component remembers the variant opened last.
- A rating bar (`role="img"`, label `harness.promptStudio.rating.barLabel` with the four counts)
  shows only when the ref id has rated completions; one segment per grade with a count above
  zero, width = share of the rated total, in the grade colour of `rating/theme.ts`.

## Contract spec

`variant-bar.component.spec.ts` proves C8, C14, C15, C16 (History opens the dialog), C17, C19,
C20 and C25. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'`.

- The active chip uses the accent-weak token (`bg-[var(--dcf-harness-accent-weak)]`) in light and
  dark, never the opaque `--dcf-harness-color-primary-tint` surface.
