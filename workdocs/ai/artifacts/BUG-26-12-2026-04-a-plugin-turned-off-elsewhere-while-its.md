---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
---

# A plugin turned off elsewhere while its settings are read leaves the switch on

Severity: low. Found on 2026-12-26 by the review of the plugin switch (note N1 of
`workdocs/ai/reports/REVIEW-26-12-2026-plugin-switch.md`). It is older than the commits reviewed.

## Symptom

In Settings, the switch of a plugin shows on while the server says off, until the section is opened again.

## Reproduce

1. Open `/settings/browser` with the plugin off and turn it on, with a slow `GET /browser/settings`.
2. Before that read answers, turn the plugin off from another tab or from the agent.
3. The read answers: the switch shows on.

The reviewer proved it with a probe spec, with and without the shared read of `339a9258`.

## Root cause

`SettingsMenuService` in `src/frontend/src/app/components/settings-menu/settings-menu.component.ts`. When the plugin
goes off, `followPlugin` compares it with the status on the page, which still says off, and returns
(`if (!plugin || plugin.enabled === enabled) return;`). Then `loadSection` publishes the status it read before its
settings, which says on, and nothing runs `followPlugin` again.

## Suggested fix

Once `loadSection` has published a section, compare it again with the active plugins (`followPlugin` does it), with
the case above as a failing test first.

## Closing

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
