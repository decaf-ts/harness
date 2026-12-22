---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The Save button text of the integrations form is almost invisible in dark mode

Found on 2026-12-21 during BUG-22-12-2026-04. Seen in
`workdocs/ai/tasks/BUG-22-12-2026-04-checkbox-indeterminate-state-is-invisibl/evidence/after-form-wide-dark.png`, and in the `before-` screenshot too.

`theme.button` in `src/ui/harness/projects/harness-scoped-integrations/theme.ts` pairs `bg-primary-500`
with `text-white`, and the harness dark primary is a pale fill. `src/frontend/src/global.scss` already
corrects this pair, but only for `.dcf-button`.

Start by using the primary contrast token in that theme, and check other `unstyled` buttons with the same pair.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
