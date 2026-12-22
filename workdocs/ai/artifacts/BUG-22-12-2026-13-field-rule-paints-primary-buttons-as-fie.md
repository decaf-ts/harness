---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The field rule paints some primary buttons as fields

Found on 2026-12-21 during BUG-22-12-2026-10. Seen with the real theme class strings on plain buttons, in
`workdocs/ai/tasks/BUG-22-12-2026-10-integration-form-save-text-is-unreadable/evidence/after-buttons-wide-light.png` (`harness-project-settings`, `harness-projects-page`). The two
screens were not opened.

The selector `[class~="cursor-pointer"][class~="min-h-9"][class~="border"]` in
`src/frontend/src/global.scss` is meant for select triggers. It also matches the primary buttons of
`src/ui/harness/projects/harness-project-settings/theme.ts` and
`src/ui/harness/projects/harness-projects-page/theme.ts`, so they lose the solid primary fill and look like
an input. The text stays readable.

Start by limiting that selector to `[role="combobox"]` or excluding `button`, then check every select trigger.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
