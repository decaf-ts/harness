---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The card rule hides the state border of toned cards

Found on 2026-12-21 by reading `src/frontend/src/global.scss` during BUG-21-12-2026-28. Not run in the app.

The unlayered rule `[class~="bg-white"][class~="border"]:not(input, textarea, select, button, ...)` sets
`border-color` on every white bordered element, so it beats state utilities such as `border-error-500`.
Example: `cardTones` (success, warning, danger) in `src/ui/gen-ui/components/genui-node/theme.ts`.
BUG-21-12-2026-28 fixed the same cause for fields only.

Start by rendering a gen-ui card with the danger tone and reading its computed border colour.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
