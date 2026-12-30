---
author: claude/sonnet-5.5
session: for-angular BUG-22-12-2026-12 follow-up
date: 2026-12-22
resolved_by: "claude/claude-opus-5-6"
resolved_at: "2026-12-22"
resolution: "fixed"
---

# The harness maps the library's `primary-tint` to a 16% fill, so dark chevrons and focus outlines fade

**Symptom.**
- On `/settings/workspace`, field "Collapsed sidebar" (`src/frontend/src/app/models/WorkspacePreferencesSettings.ts`),
  the chevron of the select is nearly invisible in the dark palette: 1.53:1 against the field. WCAG 2.2 SC 1.4.11 asks 3:1.
- All 20 harness palettes fail in dark, from 1.14:1 to 1.55:1. None fails in light. The library demo gives 15.14:1 for the
  same element.
- The element is `ngx-decaf-select` in its default mode (`role="combobox"` trigger with its own panel), not `ion-select`.
  No Ionic colour reaches it.

**Cause.**
- The library paints dark icons and focus outlines with `primary-tint`, an opaque light colour (`#f0eaff`, library
  `src/assets/theme/variables.scss:22`). The select chevron is library `src/lib/components/form-elements/select/theme.ts:108`.
- The harness maps that variable to its soft fill: `src/ui/harness/styles/variables.css:131,327,586` read
  `--dcf-harness-color-primary-tint`, which is the primary at 16% (`src/ui/harness/styles/tokens.css:866`, and
  `src/ui/harness/theme/theme-palette.service.ts:99` for the other palettes).
- Scope is wider than the select: the library themes hold 15 `dark:text-primary-tint` and 25
  `dark:focus-visible:outline-primary-tint`, so clear buttons and keyboard focus outlines read the same faded value.

**Proposed fix.** In dark, give the two library variables the opaque harness primary, with a `.dcf-palette-dark` rule in
`src/frontend/src/global.scss`. Library change: none.

**Acceptance.**
- Select chevron contrast in dark is at least 3:1 in every one of the 20 harness palettes.
- Clear buttons and keyboard focus outlines in dark are at least 3:1 too.
- Light palettes and the soft-fill uses of `--dcf-harness-color-primary-tint` are unchanged.

**Notes for the owner.**
- Source analysis, rejected options and reproduction steps live in the `for-angular` repository:
  `workdocs/ai/artifacts/BUG-22-12-2026-12-harness-primary-tint-fades-the-select-chevron.md`.
- The green border seen in the same screenshot is not this bug: it is the library's success state, tracked in the
  `for-angular` repository as `TICKET-22-12-2026-06`.
- Line numbers were taken against harness working tree over `30a90baa`, branch `refactoring`; re-check before editing.
