---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: composer backgrounds are not checked for contrast in the theme presets

Found in the review of the plan table (commit `01cc5c20`); not changed there.

`plugins/chat/src/ui/components/composer/theme.ts`, slot `background`. These choices pair a fill with an ink made for
another fill, so nothing guarantees 4.5:1:

- `secondary`, `warning` and `info` use `--dcf-harness-alias-text-on-danger`, which
  `src/ui/harness/theme/theme-palette.service.ts` calculates for the danger colour only.
- `medium` puts `--dcf-harness-bg` on `--dcf-harness-fg-muted`, two raw colours of the preset.

No screen uses them: the chat keeps the default. `tests/unit/frontend/harness-ui/success-text-contrast.test.ts` checks
only `success`, and only in the default theme.

Expected: either the unused choices are removed, or each fill gets an ink calculated for it and a test covers every
preset in light and dark.
