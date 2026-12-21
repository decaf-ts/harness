---
author: claude/sonnet-5.5
session: 067afaa3
date: 2026-12-21
---

# Tooltip directive forces the button role on its host

Found on 2026-12-21 while adding the icon-only approval selector (commit 4a97672).

**Missing:** `DcfTooltipDirective` (`@decaf-ts/for-angular`, `lib/directives/tooltip`) always sets
`role="button"` and `aria-label` on its host, so it cannot decorate a non-interactive element.

**Current stand-in:** the host is a `span` inside the selector button
(`src/ui/harness/workspaces/harness-workspace-approval-selector`), which leaves a nested button role.
The bubble also renders only above `limit` characters (default 30), so callers pass `limit: 0`.

**Suggested fix:** in the library, set the role and label only on hosts that are not already inside
an interactive element, or add an option to skip them.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
