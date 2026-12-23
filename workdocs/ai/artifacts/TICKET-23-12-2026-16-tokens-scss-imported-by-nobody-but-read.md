---
author: claude/fable-5
session: css-variables-slice-4b
date: 2026-12-23
---

# `src/ui/harness/theme/_tokens.scss` is imported by nobody but a spec reads it

## Context

Found on 2026-12-23 while deleting the harness-view alias block of
`src/ui/harness/styles/variables.css` (slice 4b of TICKET-23-12-2026-01). The SCSS twin of that
block, `src/ui/harness/theme/_tokens.scss`, is imported by no stylesheet in the repository — the
compiled app never loads it. `src/ui/harness/projects/harness-scoped-panel-contrast.spec.ts`
still reads the file as a text contract (SAA-3707 regression coverage), so deleting it would
break a spec that guards a real fix.

## Symptom

- `grep -r "_tokens.scss" src/` finds no `@use`/`@import` of the file; the alias `--dcf-alias-*`
  declarations it holds exist in the build only through the (now removed) `variables.css` block.
- `harness-scoped-panel-contrast.spec.ts` parses `../theme/_tokens.scss` and asserts the
  `*-strong` alias formulas against it.

## Where to start

Either move the `*-strong` colour-mix formulas the spec needs into the spec itself (or into the
component `theme.ts` files it already reads) and delete `_tokens.scss`, or re-document the file
as the source-of-truth record of the old alias layer and note in its header that nothing
imports it. The spec's own header describes the contract it pins; the theme.ts readers are the
living half.

## Closing

Move the file (or the spec) when the scoped-panel themes change next; today both stay as they
are, per the slice 4b decision.
