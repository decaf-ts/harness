---
author: claude/claude-code
date: 2026-12-26
---
# A cancelled navigation takes away the conversations and the panel of the page that stays

**Symptom.** Something leaves the Workspace and the navigation is cancelled. The Workspace stays on screen, but the side menu shows the items of the routes in place of the conversations, and the top bar, the right panel and the bottom part are gone until the next navigation.

**Where.** `src/frontend/src/app/services/page-slots.service.ts`, constructor: on `NavigationStart` to another path it calls `clear()`, which disposes every region of the page; only `NavigationEnd` calls `registerActivePage()`. `NavigationCancel` and `NavigationError` are not handled.

**Cause.** The regions are taken out when the navigation starts, not when it ends. A guard that answers no gives no `NavigationEnd`. `leaveWorkspaceGuard` (`src/ui/harness/right-panel/leave-workspace.guard.ts`) does that when the user cancels the question about unsaved work.

**Seen.** In a test of the mock application, 2026-12-26: a navigation to `/settings/general` was replaced by one to the address already on screen; the address stayed `/workspace/ws-ops` and the menu had only the Home item. The Cancel of the guard was read in the code, not tried. Present before the spec `shell-wrap`, which does not change it.

**Check.** Open the Workspace with an unsaved file in the panel, use the Back button of the browser and answer Cancel: the conversations and the panel must still be there.

**Idea.** Clear and register at `NavigationEnd`, when the path changed; nothing at `NavigationStart`.
