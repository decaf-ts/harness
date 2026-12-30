---
author: claude/claude-code
session: not available
date: 2026-12-25
resolved_by: "claude/sonnet-5.6"
resolved_at: "2026-12-26"
resolution: "fixed"
resolution_note: "Open with is a box of ngx-decaf-harness-menu, with its own keys"
---
# Files tab Open with submenu loses keyboard focus

**Found while.** Reviewing the Files tab fix that removed the Open split button from the header (commits `e0741667`, `36ddcf43`, `32237d82`), 2026-12-25. The owner asked to leave the context menu as it is for now; this report records the defect without changing it.

**Bug.** In the workspace files tab (`plugins/files/src/ui/components/tab/`), choosing `Open with` in the row context menu by keyboard (Enter on the `workspace-files-menu-open-with` item) replaces the menu content with the application list (`showApps()` in `tab.component.ts:2400`, template `tab.component.html:649`) and moves focus to `document.body`. Arrow keys do nothing; Tab closes the menu; the application rows are plain `ngx-decaf-button`s inside `div` wrappers with no `role="menuitem"`, and the menu keyboard handler (`handleMenuKeydown`, `tab.component.ts:2036`) only handles Escape. The same happens for the root row menu. The Open split button that used to cover the root folder hid this path; the context menu was the same before.

**Where to start.** `tab.component.ts` `handleMenuItem` / `showApps` (around lines 2390-2403), `handleMenuKeydown` (line 2036), and the `@if (menu.apps)` block in `tab.component.html` (lines 649-675). Restore focus to the first application after `showApps()`, handle ArrowUp/ArrowDown/ArrowLeft/Escape, and give application rows `role="menuitem"` (pinned toggle included or separated as its own control), keeping the existing visual layout.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
