---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# The library select box loses its error border while focused

Found on 2026-12-21 while reviewing BUG-22-12-2026-13. The behaviour is the same before and after that fix.

In `src/frontend/src/global.scss` the shared field rule repaints the box border on `:focus-within`. Its
error exclusion reads the box's own class, but the error class sits on the inner `role="combobox"`, so
the focus colour beats the `:has([role="combobox"][class*="border-error"])` rule.

Measured in the running app on a synthetic box with the workspace picker theme classes: border
`rgb(157, 0, 6)` at rest, `oklch(0.64 0 0)` focused (light); `rgb(251, 73, 52)` to
`oklch(0.62 0.002 250)` (dark). Not measured on a real invalid picker.

Start by focusing an invalid workspace picker on the project settings page and reading the box border.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
