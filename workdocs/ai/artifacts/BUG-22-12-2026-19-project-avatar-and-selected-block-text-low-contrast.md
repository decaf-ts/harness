---
author: claude/claude-sonnet-5-6 (reviewer)
date: 2026-12-21
---

# Project avatar initials and the selected block label are below 4.5:1 in dark mode

Found on 2026-12-21 while reviewing BUG-22-12-2026-09 and BUG-22-12-2026-10. Neither fix touches these
elements. Measured at commit c2cf0a6 with the real components mounted in the running app (`/projects` and
`/studio/workflows` are not routed in this client).

- `HarnessProjectsPage` cards, dark: the white initials on `bg-error-500` measure 3.44:1 and on
  `bg-warning-500` 3.18:1. The class strings are `... text-white dark:text-white bg-error-600 dark:bg-error-500`
  and the warning equivalent, in `src/ui/harness/projects/harness-projects-page/theme.ts`.
- `HarnessWorkflowCanvas`, dark: the muted kind label (`command`, 10px) of the selected block measures 4.09:1
  on the selected tint. See `nodeActive` and `nodeKind` in
  `src/ui/harness/workflow/harness-workflow-canvas/theme.ts`.

Required: 4.5:1 for both.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it;
in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
